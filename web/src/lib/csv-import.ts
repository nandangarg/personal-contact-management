import crypto from "crypto";
import type { InStatement } from "@libsql/client";
import { getDb } from "./db";
import { normalizeEmail, normalizePhone } from "./contacts-repo";
import { parseGoogleCsv, type PreparedCsvContact } from "./csv-parser";

export interface CsvImportStats {
  rowsRead: number;
  inserted: number;
  skippedExisting: number;
  groupsCreated: number;
}

function computeContactHash(item: PreparedCsvContact): string {
  return crypto.createHash("sha256").update(JSON.stringify(item)).digest("hex");
}

/** Clear prior CSV imports (if requested) and ensure all labels exist for userId. */
export async function prepareCsvImportForUser(
  userId: string,
  labels: string[],
  replace: boolean
): Promise<{ groupsCreated: number }> {
  const db = await getDb();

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

  const uniqueLabels = [...new Set(labels.map((l) => l.trim()).filter(Boolean))];
  if (uniqueLabels.length === 0) {
    return { groupsCreated: 0 };
  }

  const existingRes = await db.execute({
    sql: `SELECT name FROM groups WHERE owner_id = ?`,
    args: [userId],
  });
  const existingNames = new Set(existingRes.rows.map((r) => String(r.name)));
  const missing = uniqueLabels.filter((name) => !existingNames.has(name));

  if (missing.length > 0) {
    await db.batch(
      missing.map((name) => ({
        sql: `INSERT INTO groups (owner_id, name, group_type) VALUES (?, ?, ?)`,
        args: [
          userId,
          name,
          name.startsWith("* ") ? "SYSTEM_CONTACT_GROUP" : "USER_CONTACT_GROUP",
        ],
      })),
      "write"
    );
  }

  return { groupsCreated: missing.length };
}

/** Insert one chunk of parsed CSV contacts for userId, skipping duplicate hashes. */
export async function importCsvChunkForUser(
  userId: string,
  contacts: PreparedCsvContact[]
): Promise<{ processed: number; inserted: number; skippedExisting: number }> {
  if (contacts.length === 0) {
    return { processed: 0, inserted: 0, skippedExisting: 0 };
  }

  const db = await getDb();
  const withHashes = contacts.map((item) => ({
    item,
    hash: computeContactHash(item),
  }));

  const chunkHashes = [...new Set(withHashes.map((w) => w.hash))];
  const placeholders = chunkHashes.map(() => "?").join(", ");
  const [existingHashRes, groupsRes] = await Promise.all([
    db.execute({
      sql: `SELECT source_hash FROM contacts WHERE owner_id = ? AND source_hash IN (${placeholders})`,
      args: [userId, ...chunkHashes],
    }),
    db.execute({
      sql: `SELECT id, name FROM groups WHERE owner_id = ?`,
      args: [userId],
    }),
  ]);

  const existingHashes = new Set(existingHashRes.rows.map((r) => String(r.source_hash)));
  const groupCache = new Map<string, number>(
    groupsRes.rows.map((r) => [String(r.name), Number(r.id)])
  );

  // Ensure any labels appearing in this chunk exist (if chunk called without prepare)
  const chunkLabels = new Set<string>();
  for (const c of contacts) {
    for (const lbl of c.labels) chunkLabels.add(lbl);
  }
  const missingLabels = [...chunkLabels].filter((l) => !groupCache.has(l));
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
      if (row) groupCache.set(String(row.name), Number(row.id));
    }
  }

  const toInsert: Array<{ item: PreparedCsvContact; hash: string }> = [];
  let skippedExisting = 0;
  for (const entry of withHashes) {
    if (existingHashes.has(entry.hash)) {
      skippedExisting++;
      continue;
    }
    existingHashes.add(entry.hash);
    toInsert.push(entry);
  }

  if (toInsert.length === 0) {
    return { processed: contacts.length, inserted: 0, skippedExisting };
  }

  const contactResults = await db.batch(
    toInsert.map(({ item, hash }) => ({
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
        hash,
        item.displayName,
        item.firstName,
        item.middleName,
        item.lastName,
        item.phoneticFirstName,
        item.phoneticMiddleName,
        item.phoneticLastName,
        item.namePrefix,
        item.nameSuffix,
        item.nickname,
        item.fileAs,
        item.organizationName,
        item.organizationTitle,
        item.organizationDepartment,
        item.birthday,
        item.notes,
        item.photoUrl,
      ],
    })),
    "write"
  );

  const childStmts: InStatement[] = [];
  toInsert.forEach(({ item }, idx) => {
    const contactId = Number(contactResults[idx].rows[0]?.id);
    item.emails.forEach((email, pos) => {
      childStmts.push({
        sql: `INSERT INTO contact_emails (contact_id, label, value, normalized_value, position)
              VALUES (?, ?, ?, ?, ?)`,
        args: [contactId, email.label, email.value, normalizeEmail(email.value), pos],
      });
    });
    item.phones.forEach((phone, pos) => {
      childStmts.push({
        sql: `INSERT INTO contact_phones (contact_id, label, value, normalized_value, position)
              VALUES (?, ?, ?, ?, ?)`,
        args: [contactId, phone.label, phone.value, normalizePhone(phone.value), pos],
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
          addr.poBox,
          addr.region,
          addr.postalCode,
          addr.country,
          addr.extendedAddress,
          pos,
        ],
      });
    });
    item.websites.forEach((site, pos) => {
      childStmts.push({
        sql: `INSERT INTO contact_websites (contact_id, label, value, position) VALUES (?, ?, ?, ?)`,
        args: [contactId, site.label, site.value, pos],
      });
    });
    item.events.forEach((ev, pos) => {
      childStmts.push({
        sql: `INSERT INTO contact_events (contact_id, label, value, position) VALUES (?, ?, ?, ?)`,
        args: [contactId, ev.label, ev.value, pos],
      });
    });
    for (const lbl of item.labels) {
      const gid = groupCache.get(lbl);
      if (gid) {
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

  return {
    processed: contacts.length,
    inserted: toInsert.length,
    skippedExisting,
  };
}

/** Convenience wrapper for full single-call CSV import. */
export async function importGoogleCsvForUser(
  userId: string,
  csvText: string,
  replace = false
): Promise<CsvImportStats> {
  const parsed = parseGoogleCsv(csvText);
  const { groupsCreated } = await prepareCsvImportForUser(userId, parsed.labels, replace);

  let inserted = 0;
  let skippedExisting = 0;
  for (let i = 0; i < parsed.contacts.length; i += 100) {
    const res = await importCsvChunkForUser(userId, parsed.contacts.slice(i, i + 100));
    inserted += res.inserted;
    skippedExisting += res.skippedExisting;
  }

  return {
    rowsRead: parsed.totalRows,
    inserted,
    skippedExisting,
    groupsCreated,
  };
}
