import crypto from "crypto";
import type { InStatement } from "@libsql/client";
import { getDb } from "./db";
import { normalizeEmail, normalizePhone } from "./contacts-repo";

const MULTI_SEP = ":::";

const ADDRESS_FIELDS = [
  ["Formatted", "formatted"],
  ["Street", "street"],
  ["City", "city"],
  ["PO Box", "po_box"],
  ["Region", "region"],
  ["Postal Code", "postal_code"],
  ["Country", "country"],
  ["Extended Address", "extended_address"],
] as const;

/** Parse RFC 4180 CSV text handling quoted newlines and escaped quotes. */
export function parseCsv(text: string): { headers: string[]; rows: Record<string, string>[] } {
  const cleaned = text.replace(/^\uFEFF/, "");
  const records: string[][] = [];
  let currentField = "";
  let currentRow: string[] = [];
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      currentRow.push(currentField);
      currentField = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && cleaned[i + 1] === "\n") i++;
      currentRow.push(currentField);
      records.push(currentRow);
      currentField = "";
      currentRow = [];
    } else {
      currentField += ch;
    }
  }
  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    records.push(currentRow);
  }

  if (records.length === 0) {
    throw new Error("CSV file is empty");
  }

  const headers = records[0];
  const rows: Record<string, string>[] = [];
  for (let r = 1; r < records.length; r++) {
    const vals = records[r];
    if (vals.length === 1 && vals[0] === "") continue;
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = vals[c] ?? "";
    }
    rows.push(obj);
  }
  return { headers, rows };
}

function cleanStr(val: string | undefined): string | null {
  if (!val) return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function splitMultivalue(raw: string | undefined): string[] {
  if (!raw || !raw.trim()) return [];
  return raw
    .split(MULTI_SEP)
    .map((p) => p.trim())
    .filter(Boolean);
}

function pairLabeledValues(
  rawLabel: string | undefined,
  rawValue: string | undefined
): Array<[string | null, string]> {
  const values = splitMultivalue(rawValue);
  if (values.length === 0) return [];
  const labels = splitMultivalue(rawLabel);
  if (labels.length === 0) return values.map((v) => [null, v]);
  if (labels.length === values.length) return values.map((v, i) => [labels[i], v]);
  if (labels.length === 1) return values.map((v) => [labels[0], v]);
  return values.map((v, i) => [i < labels.length ? labels[i] : labels[0], v]);
}

function extractSlotIndices(headers: string[], prefix: string): number[] {
  const re = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} (\\d+) - `);
  const indices = new Set<number>();
  for (const h of headers) {
    const m = h.match(re);
    if (m) indices.add(Number(m[1]));
  }
  return [...indices].sort((a, b) => a - b);
}

function extractLabeledSlots(
  row: Record<string, string>,
  prefix: string,
  slots: number[]
): Array<[string | null, string]> {
  const out: Array<[string | null, string]> = [];
  for (const idx of slots) {
    out.push(...pairLabeledValues(row[`${prefix} ${idx} - Label`], row[`${prefix} ${idx} - Value`]));
  }
  return out;
}

function extractAddresses(
  row: Record<string, string>,
  slots: number[]
): Array<Record<string, string | null>> {
  const addresses: Array<Record<string, string | null>> = [];
  for (const idx of slots) {
    const labels = splitMultivalue(row[`Address ${idx} - Label`]);
    const splitCols: Record<string, string[]> = {};
    let maxParts = 0;

    for (const [csvSuffix, dbCol] of ADDRESS_FIELDS) {
      const rawVal = row[`Address ${idx} - ${csvSuffix}`] ?? "";
      const parts = rawVal.trim() ? rawVal.split(MULTI_SEP).map((p) => p.trim()) : [];
      splitCols[dbCol] = parts;
      if (parts.length > maxParts) maxParts = parts.length;
    }

    for (let i = 0; i < maxParts; i++) {
      const entry: Record<string, string | null> = {};
      let hasContent = false;
      for (const [, dbCol] of ADDRESS_FIELDS) {
        const val = cleanStr(splitCols[dbCol][i]);
        entry[dbCol] = val;
        if (val !== null) hasContent = true;
      }
      if (!hasContent) continue;
      if (labels.length === 0) entry.label = null;
      else if (labels.length === maxParts) entry.label = labels[i];
      else if (labels.length === 1) entry.label = labels[0];
      else entry.label = i < labels.length ? labels[i] : labels[0];
      addresses.push(entry);
    }
  }
  return addresses;
}

function computeRowHash(headers: string[], row: Record<string, string>): string {
  const payload = JSON.stringify(headers.map((h) => row[h] ?? ""));
  return crypto.createHash("sha256").update(payload).digest("hex");
}

export interface CsvImportStats {
  rowsRead: number;
  inserted: number;
  skippedExisting: number;
  groupsCreated: number;
}

export async function importGoogleCsvForUser(
  userId: string,
  csvText: string,
  replace = false
): Promise<CsvImportStats> {
  const db = await getDb();
  const { headers, rows } = parseCsv(csvText);

  const emailSlots = extractSlotIndices(headers, "E-mail");
  const phoneSlots = extractSlotIndices(headers, "Phone");
  const addressSlots = extractSlotIndices(headers, "Address");
  const websiteSlots = extractSlotIndices(headers, "Website");
  const eventSlots = extractSlotIndices(headers, "Event");

  if (replace) {
    await db.batch(
      [
        {
          sql: `DELETE FROM contact_emails WHERE contact_id IN (SELECT id FROM contacts WHERE owner_id = ? AND source = 'csv')`,
          args: [userId],
        },
        {
          sql: `DELETE FROM contact_phones WHERE contact_id IN (SELECT id FROM contacts WHERE owner_id = ? AND source = 'csv')`,
          args: [userId],
        },
        {
          sql: `DELETE FROM contact_addresses WHERE contact_id IN (SELECT id FROM contacts WHERE owner_id = ? AND source = 'csv')`,
          args: [userId],
        },
        {
          sql: `DELETE FROM contact_websites WHERE contact_id IN (SELECT id FROM contacts WHERE owner_id = ? AND source = 'csv')`,
          args: [userId],
        },
        {
          sql: `DELETE FROM contact_events WHERE contact_id IN (SELECT id FROM contacts WHERE owner_id = ? AND source = 'csv')`,
          args: [userId],
        },
        {
          sql: `DELETE FROM contact_group_memberships WHERE contact_id IN (SELECT id FROM contacts WHERE owner_id = ? AND source = 'csv')`,
          args: [userId],
        },
        {
          sql: `DELETE FROM contacts WHERE owner_id = ? AND source = 'csv'`,
          args: [userId],
        },
      ],
      "write"
    );
  }

  const [existingHashesRes, existingGroupsRes] = await Promise.all([
    db.execute({
      sql: `SELECT source_hash FROM contacts WHERE owner_id = ? AND source_hash IS NOT NULL`,
      args: [userId],
    }),
    db.execute({
      sql: `SELECT id, name FROM groups WHERE owner_id = ?`,
      args: [userId],
    }),
  ]);

  const existingHashes = new Set(existingHashesRes.rows.map((r) => String(r.source_hash)));
  const groupCache = new Map<string, number>(
    existingGroupsRes.rows.map((r) => [String(r.name), Number(r.id)])
  );

  let groupsCreated = 0;
  const allLabels = new Set<string>();
  const preparedRows: Array<{
    hash: string;
    displayName: string | null;
    row: Record<string, string>;
    nickname: string | null;
    emails: Array<[string | null, string]>;
    phones: Array<[string | null, string]>;
    addresses: Array<Record<string, string | null>>;
    websites: Array<[string | null, string]>;
    events: Array<[string | null, string]>;
    labels: string[];
  }> = [];

  let skippedExisting = 0;
  for (const row of rows) {
    const hash = computeRowHash(headers, row);
    if (existingHashes.has(hash)) {
      skippedExisting++;
      continue;
    }
    existingHashes.add(hash);

    const emails = extractLabeledSlots(row, "E-mail", emailSlots);
    const phones = extractLabeledSlots(row, "Phone", phoneSlots);
    const addresses = extractAddresses(row, addressSlots);
    const websites = extractLabeledSlots(row, "Website", websiteSlots);
    const events = extractLabeledSlots(row, "Event", eventSlots);
    const labels = splitMultivalue(row["Labels"]);
    for (const lbl of labels) allLabels.add(lbl);

    const nicknames = splitMultivalue(row["Nickname"]);
    const nickname = nicknames.length > 0 ? nicknames.join(", ") : null;

    const nameParts = [
      cleanStr(row["Name Prefix"]),
      cleanStr(row["First Name"]),
      cleanStr(row["Middle Name"]),
      cleanStr(row["Last Name"]),
      cleanStr(row["Name Suffix"]),
    ].filter(Boolean);
    const displayName =
      nameParts.join(" ") ||
      nickname ||
      cleanStr(row["Organization Name"]) ||
      emails[0]?.[1] ||
      phones[0]?.[1] ||
      null;

    preparedRows.push({
      hash,
      displayName,
      row,
      nickname,
      emails,
      phones,
      addresses,
      websites,
      events,
      labels,
    });
  }

  // Create missing labels in batch
  const missingLabels = [...allLabels].filter((name) => !groupCache.has(name));
  if (missingLabels.length > 0) {
    const labelResults = await db.batch(
      missingLabels.map((name) => ({
        sql: `INSERT INTO groups (owner_id, name, group_type) VALUES (?, ?, ?) RETURNING id, name`,
        args: [
          userId,
          name,
          name.startsWith("* ") ? "SYSTEM_CONTACT_GROUP" : "USER_CONTACT_GROUP",
        ],
      })),
      "write"
    );
    for (const res of labelResults) {
      const row = res.rows[0];
      if (row) {
        groupCache.set(String(row.name), Number(row.id));
        groupsCreated++;
      }
    }
  }

  // Insert contacts in chunks of 100 to stay comfortably within Turso batch limits
  const CHUNK_SIZE = 100;
  for (let i = 0; i < preparedRows.length; i += CHUNK_SIZE) {
    const chunk = preparedRows.slice(i, i + CHUNK_SIZE);
    const contactResults = await db.batch(
      chunk.map((item) => ({
        sql: `INSERT INTO contacts (
                owner_id, source, source_hash, display_name,
                first_name, middle_name, last_name,
                phonetic_first_name, phonetic_middle_name, phonetic_last_name,
                name_prefix, name_suffix, nickname, file_as,
                organization_name, organization_title, organization_department,
                birthday, notes, photo_url
              ) VALUES (?, 'csv', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
              RETURNING id`,
        args: [
          userId,
          item.hash,
          item.displayName,
          cleanStr(item.row["First Name"]),
          cleanStr(item.row["Middle Name"]),
          cleanStr(item.row["Last Name"]),
          cleanStr(item.row["Phonetic First Name"]),
          cleanStr(item.row["Phonetic Middle Name"]),
          cleanStr(item.row["Phonetic Last Name"]),
          cleanStr(item.row["Name Prefix"]),
          cleanStr(item.row["Name Suffix"]),
          item.nickname,
          cleanStr(item.row["File As"]),
          cleanStr(item.row["Organization Name"]),
          cleanStr(item.row["Organization Title"]),
          cleanStr(item.row["Organization Department"]),
          cleanStr(item.row["Birthday"]),
          cleanStr(item.row["Notes"]),
          cleanStr(item.row["Photo"]),
        ],
      })),
      "write"
    );

    const childStmts: InStatement[] = [];
    chunk.forEach((item, idx) => {
      const contactId = Number(contactResults[idx].rows[0]?.id);
      item.emails.forEach(([lbl, val], pos) => {
        childStmts.push({
          sql: `INSERT INTO contact_emails (contact_id, label, value, normalized_value, position)
                VALUES (?, ?, ?, ?, ?)`,
          args: [contactId, lbl, val, normalizeEmail(val), pos],
        });
      });
      item.phones.forEach(([lbl, val], pos) => {
        childStmts.push({
          sql: `INSERT INTO contact_phones (contact_id, label, value, normalized_value, position)
                VALUES (?, ?, ?, ?, ?)`,
          args: [contactId, lbl, val, normalizePhone(val), pos],
        });
      });
      item.addresses.forEach((addr, pos) => {
        childStmts.push({
          sql: `INSERT INTO contact_addresses
                (contact_id, label, formatted, street, city, po_box, region, postal_code, country, extended_address, position)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            contactId,
            addr.label,
            addr.formatted,
            addr.street,
            addr.city,
            addr.po_box,
            addr.region,
            addr.postal_code,
            addr.country,
            addr.extended_address,
            pos,
          ],
        });
      });
      item.websites.forEach(([lbl, val], pos) => {
        childStmts.push({
          sql: `INSERT INTO contact_websites (contact_id, label, value, position)
                VALUES (?, ?, ?, ?)`,
          args: [contactId, lbl, val, pos],
        });
      });
      item.events.forEach(([lbl, val], pos) => {
        childStmts.push({
          sql: `INSERT INTO contact_events (contact_id, label, value, position)
                VALUES (?, ?, ?, ?)`,
          args: [contactId, lbl, val, pos],
        });
      });
      const seenGids = new Set<number>();
      for (const lbl of item.labels) {
        const gid = groupCache.get(lbl);
        if (gid && !seenGids.has(gid)) {
          seenGids.add(gid);
          childStmts.push({
            sql: `INSERT INTO contact_group_memberships (contact_id, group_id) VALUES (?, ?)`,
            args: [contactId, gid],
          });
        }
      }
    });

    for (let j = 0; j < childStmts.length; j += 250) {
      await db.batch(childStmts.slice(j, j + 250), "write");
    }
  }

  return {
    rowsRead: rows.length,
    inserted: preparedRows.length,
    skippedExisting,
    groupsCreated,
  };
}
