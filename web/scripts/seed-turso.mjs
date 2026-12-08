#!/usr/bin/env node
/**
 * Seed a Turso (or local libSQL) database directly from a Google Contacts CSV export
 * for a specific Clerk userId (`--owner-id`).
 *
 * Usage (from web/):
 *   TURSO_DATABASE_URL=libsql://... TURSO_AUTH_TOKEN=... \
 *     node scripts/seed-turso.mjs ../data/contacts_merged.csv --owner-id user_2... [--replace]
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createClient } from "@libsql/client";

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
];

function parseArgs(argv) {
  const args = { csvPath: "../data/contacts_merged.csv", ownerId: "", replace: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--owner-id") args.ownerId = argv[++i] ?? "";
    else if (a === "--replace") args.replace = true;
    else if (!a.startsWith("-")) args.csvPath = a;
  }
  if (!args.ownerId) {
    console.error("Error: --owner-id <clerk_user_id> is required.");
    process.exit(1);
  }
  return args;
}

function parseCsv(text) {
  const cleaned = text.replace(/^\uFEFF/, "");
  const records = [];
  let field = "";
  let row = [];
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && cleaned[i + 1] === "\n") i++;
      row.push(field);
      records.push(row);
      field = "";
      row = [];
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    records.push(row);
  }
  const headers = records[0] ?? [];
  const rows = [];
  for (let r = 1; r < records.length; r++) {
    if (records[r].length === 1 && records[r][0] === "") continue;
    const obj = {};
    for (let c = 0; c < headers.length; c++) obj[headers[c]] = records[r][c] ?? "";
    rows.push(obj);
  }
  return { headers, rows };
}

const cleanStr = (v) => (v && v.trim() ? v.trim() : null);
const splitMulti = (v) =>
  v && v.trim() ? v.split(MULTI_SEP).map((s) => s.trim()).filter(Boolean) : [];

function pairLabeled(rawLabel, rawValue) {
  const vals = splitMulti(rawValue);
  if (!vals.length) return [];
  const labels = splitMulti(rawLabel);
  if (!labels.length) return vals.map((v) => [null, v]);
  if (labels.length === vals.length) return vals.map((v, i) => [labels[i], v]);
  if (labels.length === 1) return vals.map((v) => [labels[0], v]);
  return vals.map((v, i) => [i < labels.length ? labels[i] : labels[0], v]);
}

function slotIndices(headers, prefix) {
  const re = new RegExp(`^${prefix} (\\d+) - `);
  const set = new Set();
  for (const h of headers) {
    const m = h.match(re);
    if (m) set.add(Number(m[1]));
  }
  return [...set].sort((a, b) => a - b);
}

function normEmail(e) {
  return e.trim().toLowerCase();
}

function normPhone(p) {
  const s = p.trim();
  const d = s.replace(/\D/g, "");
  if (!d) return s;
  return s.startsWith("+") ? `+${d}` : d;
}

async function main() {
  const { csvPath, ownerId, replace } = parseArgs(process.argv.slice(2));
  const url = process.env.TURSO_DATABASE_URL || "file:../data/contacts.db";
  const authToken = process.env.TURSO_AUTH_TOKEN || undefined;

  const client = createClient({ url, authToken });
  const schemaPath = path.resolve(process.cwd(), "../db/schema.sql");
  const schemaSql = fs.readFileSync(schemaPath, "utf8");
  const statements = schemaSql
    .split(";")
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith("--") && !s.toUpperCase().startsWith("PRAGMA"));
  await client.batch(statements, "write");

  const csvText = fs.readFileSync(path.resolve(process.cwd(), csvPath), "utf8");
  const { headers, rows } = parseCsv(csvText);

  const emailSlots = slotIndices(headers, "E-mail");
  const phoneSlots = slotIndices(headers, "Phone");
  const addressSlots = slotIndices(headers, "Address");
  const websiteSlots = slotIndices(headers, "Website");
  const eventSlots = slotIndices(headers, "Event");

  if (replace) {
    await client.batch(
      [
        {
          sql: `DELETE FROM contact_emails WHERE contact_id IN (SELECT id FROM contacts WHERE owner_id = ? AND source = 'csv')`,
          args: [ownerId],
        },
        {
          sql: `DELETE FROM contact_phones WHERE contact_id IN (SELECT id FROM contacts WHERE owner_id = ? AND source = 'csv')`,
          args: [ownerId],
        },
        {
          sql: `DELETE FROM contact_addresses WHERE contact_id IN (SELECT id FROM contacts WHERE owner_id = ? AND source = 'csv')`,
          args: [ownerId],
        },
        {
          sql: `DELETE FROM contact_websites WHERE contact_id IN (SELECT id FROM contacts WHERE owner_id = ? AND source = 'csv')`,
          args: [ownerId],
        },
        {
          sql: `DELETE FROM contact_events WHERE contact_id IN (SELECT id FROM contacts WHERE owner_id = ? AND source = 'csv')`,
          args: [ownerId],
        },
        {
          sql: `DELETE FROM contact_group_memberships WHERE contact_id IN (SELECT id FROM contacts WHERE owner_id = ? AND source = 'csv')`,
          args: [ownerId],
        },
        {
          sql: `DELETE FROM contacts WHERE owner_id = ? AND source = 'csv'`,
          args: [ownerId],
        },
      ],
      "write"
    );
  }

  const [hashesRes, groupsRes] = await Promise.all([
    client.execute({
      sql: `SELECT source_hash FROM contacts WHERE owner_id = ? AND source_hash IS NOT NULL`,
      args: [ownerId],
    }),
    client.execute({
      sql: `SELECT id, name FROM groups WHERE owner_id = ?`,
      args: [ownerId],
    }),
  ]);

  const seenHashes = new Set(hashesRes.rows.map((r) => String(r.source_hash)));
  const groupCache = new Map(groupsRes.rows.map((r) => [String(r.name), Number(r.id)]));
  const allLabels = new Set();
  const prepared = [];
  let skipped = 0;

  for (const row of rows) {
    const hash = crypto
      .createHash("sha256")
      .update(JSON.stringify(headers.map((h) => row[h] ?? "")))
      .digest("hex");
    if (seenHashes.has(hash)) {
      skipped++;
      continue;
    }
    seenHashes.add(hash);

    const emails = emailSlots.flatMap((i) =>
      pairLabeled(row[`E-mail ${i} - Label`], row[`E-mail ${i} - Value`])
    );
    const phones = phoneSlots.flatMap((i) =>
      pairLabeled(row[`Phone ${i} - Label`], row[`Phone ${i} - Value`])
    );
    const websites = websiteSlots.flatMap((i) =>
      pairLabeled(row[`Website ${i} - Label`], row[`Website ${i} - Value`])
    );
    const events = eventSlots.flatMap((i) =>
      pairLabeled(row[`Event ${i} - Label`], row[`Event ${i} - Value`])
    );
    const addresses = [];
    for (const idx of addressSlots) {
      const labels = splitMulti(row[`Address ${idx} - Label`]);
      const cols = {};
      let maxParts = 0;
      for (const [csvSuffix, dbCol] of ADDRESS_FIELDS) {
        const raw = row[`Address ${idx} - ${csvSuffix}`] ?? "";
        const parts = raw.trim() ? raw.split(MULTI_SEP).map((s) => s.trim()) : [];
        cols[dbCol] = parts;
        if (parts.length > maxParts) maxParts = parts.length;
      }
      for (let i = 0; i < maxParts; i++) {
        const entry = {};
        let hasContent = false;
        for (const [, dbCol] of ADDRESS_FIELDS) {
          const v = cleanStr(cols[dbCol][i]);
          entry[dbCol] = v;
          if (v) hasContent = true;
        }
        if (!hasContent) continue;
        entry.label =
          labels.length === 0
            ? null
            : labels.length === maxParts
              ? labels[i]
              : labels.length === 1
                ? labels[0]
                : (labels[i] ?? labels[0]);
        addresses.push(entry);
      }
    }

    const labels = splitMulti(row["Labels"]);
    for (const l of labels) allLabels.add(l);
    const nicknames = splitMulti(row["Nickname"]);
    const nickname = nicknames.length ? nicknames.join(", ") : null;
    const displayName =
      [
        cleanStr(row["Name Prefix"]),
        cleanStr(row["First Name"]),
        cleanStr(row["Middle Name"]),
        cleanStr(row["Last Name"]),
        cleanStr(row["Name Suffix"]),
      ]
        .filter(Boolean)
        .join(" ") ||
      nickname ||
      cleanStr(row["Organization Name"]) ||
      emails[0]?.[1] ||
      phones[0]?.[1] ||
      null;

    prepared.push({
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

  const missingLabels = [...allLabels].filter((name) => !groupCache.has(name));
  if (missingLabels.length) {
    const resList = await client.batch(
      missingLabels.map((name) => ({
        sql: `INSERT INTO groups (owner_id, name, group_type) VALUES (?, ?, ?) RETURNING id, name`,
        args: [
          ownerId,
          name,
          name.startsWith("* ") ? "SYSTEM_CONTACT_GROUP" : "USER_CONTACT_GROUP",
        ],
      })),
      "write"
    );
    for (const r of resList) {
      if (r.rows[0]) groupCache.set(String(r.rows[0].name), Number(r.rows[0].id));
    }
  }

  for (let i = 0; i < prepared.length; i += 100) {
    const chunk = prepared.slice(i, i + 100);
    const resList = await client.batch(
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
          ownerId,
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

    const childStmts = [];
    chunk.forEach((item, idx) => {
      const contactId = Number(resList[idx].rows[0]?.id);
      item.emails.forEach(([lbl, val], pos) =>
        childStmts.push({
          sql: `INSERT INTO contact_emails (contact_id, label, value, normalized_value, position) VALUES (?, ?, ?, ?, ?)`,
          args: [contactId, lbl, val, normEmail(val), pos],
        })
      );
      item.phones.forEach(([lbl, val], pos) =>
        childStmts.push({
          sql: `INSERT INTO contact_phones (contact_id, label, value, normalized_value, position) VALUES (?, ?, ?, ?, ?)`,
          args: [contactId, lbl, val, normPhone(val), pos],
        })
      );
      item.addresses.forEach((addr, pos) =>
        childStmts.push({
          sql: `INSERT INTO contact_addresses (contact_id, label, formatted, street, city, po_box, region, postal_code, country, extended_address, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
        })
      );
      item.websites.forEach(([lbl, val], pos) =>
        childStmts.push({
          sql: `INSERT INTO contact_websites (contact_id, label, value, position) VALUES (?, ?, ?, ?)`,
          args: [contactId, lbl, val, pos],
        })
      );
      item.events.forEach(([lbl, val], pos) =>
        childStmts.push({
          sql: `INSERT INTO contact_events (contact_id, label, value, position) VALUES (?, ?, ?, ?)`,
          args: [contactId, lbl, val, pos],
        })
      );
      const seenGids = new Set();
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
      await client.batch(childStmts.slice(j, j + 250), "write");
    }
  }

  console.log(
    `Seeded ${url} for owner_id=${ownerId}: read=${rows.length}, inserted=${prepared.length}, skipped=${skipped}, labels=${groupCache.size}`
  );
  client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
