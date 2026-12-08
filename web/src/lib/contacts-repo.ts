import type { InStatement } from "@libsql/client";
import { getDb } from "./db";
import type {
  AddressValue,
  ContactDetail,
  ContactInput,
  ContactListItem,
  GroupItem,
  GroupType,
  LabeledValue,
  WorkspacePayload,
} from "./types";

function cleanStr(val: string | null | undefined): string | null {
  if (val === null || val === undefined) return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function normalizePhone(phone: string): string {
  const stripped = phone.trim();
  const digits = stripped.replace(/\D/g, "");
  if (!digits) return stripped;
  return stripped.startsWith("+") ? `+${digits}` : digits;
}

function buildDisplayName(input: ContactInput): string {
  const parts = [
    cleanStr(input.namePrefix),
    cleanStr(input.firstName),
    cleanStr(input.middleName),
    cleanStr(input.lastName),
    cleanStr(input.nameSuffix),
  ].filter(Boolean);
  if (parts.length > 0) return parts.join(" ");

  const fallbacks = [
    cleanStr(input.nickname),
    cleanStr(input.organizationName),
    input.emails?.find((e) => cleanStr(e.value))?.value.trim(),
    input.phones?.find((p) => cleanStr(p.value))?.value.trim(),
  ];
  return fallbacks.find((v) => v && v.length > 0) || "Unnamed Contact";
}

function toStr(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  return String(val);
}

export async function listWorkspaceData(userId: string): Promise<WorkspacePayload> {
  const db = await getDb();

  const [contactsRes, emailsRes, phonesRes, membershipsRes, groupsRes] =
    await Promise.all([
      db.execute({
        sql: `SELECT id, display_name, first_name, last_name,
                     organization_name, organization_title, photo_url,
                     (notes IS NOT NULL AND TRIM(notes) != '') AS has_notes,
                     updated_at
              FROM contacts
              WHERE owner_id = ? AND is_deleted = 0
              ORDER BY LOWER(COALESCE(display_name, '')) ASC, id ASC`,
        args: [userId],
      }),
      db.execute({
        sql: `SELECT ce.contact_id, ce.value
              FROM contact_emails ce
              JOIN contacts c ON c.id = ce.contact_id
              WHERE c.owner_id = ? AND c.is_deleted = 0
              ORDER BY ce.position ASC, ce.id ASC`,
        args: [userId],
      }),
      db.execute({
        sql: `SELECT cp.contact_id, cp.value
              FROM contact_phones cp
              JOIN contacts c ON c.id = cp.contact_id
              WHERE c.owner_id = ? AND c.is_deleted = 0
              ORDER BY cp.position ASC, cp.id ASC`,
        args: [userId],
      }),
      db.execute({
        sql: `SELECT cgm.contact_id, cgm.group_id
              FROM contact_group_memberships cgm
              JOIN contacts c ON c.id = cgm.contact_id
              WHERE c.owner_id = ? AND c.is_deleted = 0`,
        args: [userId],
      }),
      db.execute({
        sql: `SELECT g.id, g.name, g.group_type, g.color,
                     COUNT(CASE WHEN c.is_deleted = 0 THEN 1 END) AS contact_count
              FROM groups g
              LEFT JOIN contact_group_memberships cgm ON cgm.group_id = g.id
              LEFT JOIN contacts c ON c.id = cgm.contact_id AND c.owner_id = ?
              WHERE g.owner_id = ?
              GROUP BY g.id
              ORDER BY CASE WHEN g.group_type = 'SYSTEM_CONTACT_GROUP' THEN 0 ELSE 1 END,
                       LOWER(g.name) ASC`,
        args: [userId, userId],
      }),
    ]);

  const emailMap = new Map<number, string[]>();
  for (const row of emailsRes.rows) {
    const cid = Number(row.contact_id);
    const val = String(row.value);
    const list = emailMap.get(cid);
    if (list) list.push(val);
    else emailMap.set(cid, [val]);
  }

  const phoneMap = new Map<number, string[]>();
  for (const row of phonesRes.rows) {
    const cid = Number(row.contact_id);
    const val = String(row.value);
    const list = phoneMap.get(cid);
    if (list) list.push(val);
    else phoneMap.set(cid, [val]);
  }

  const groupMap = new Map<number, number[]>();
  for (const row of membershipsRes.rows) {
    const cid = Number(row.contact_id);
    const gid = Number(row.group_id);
    const list = groupMap.get(cid);
    if (list) list.push(gid);
    else groupMap.set(cid, [gid]);
  }

  const contacts: ContactListItem[] = contactsRes.rows.map((row) => {
    const id = Number(row.id);
    const emails = emailMap.get(id) ?? [];
    const phones = phoneMap.get(id) ?? [];
    return {
      id,
      displayName: toStr(row.display_name) || "Unnamed Contact",
      firstName: toStr(row.first_name),
      lastName: toStr(row.last_name),
      organizationName: toStr(row.organization_name),
      organizationTitle: toStr(row.organization_title),
      photoUrl: toStr(row.photo_url),
      primaryPhone: phones[0] ?? null,
      primaryEmail: emails[0] ?? null,
      phones,
      emails,
      groupIds: groupMap.get(id) ?? [],
      hasNotes: Number(row.has_notes) === 1,
      updatedAt: String(row.updated_at),
    };
  });

  const groups: GroupItem[] = groupsRes.rows.map((row) => ({
    id: Number(row.id),
    name: String(row.name),
    groupType: String(row.group_type) as GroupType,
    color: toStr(row.color),
    contactCount: Number(row.contact_count ?? 0),
  }));

  return { contacts, groups };
}

export async function getContactDetail(
  userId: string,
  contactId: number
): Promise<ContactDetail | null> {
  const db = await getDb();
  const res = await db.execute({
    sql: `SELECT id, google_resource_name, etag, source, display_name,
                 first_name, middle_name, last_name, name_prefix, name_suffix, nickname,
                 organization_name, organization_title, organization_department,
                 birthday, notes, photo_url, created_at, updated_at, last_synced_at
          FROM contacts
          WHERE id = ? AND owner_id = ? AND is_deleted = 0`,
    args: [contactId, userId],
  });
  if (res.rows.length === 0) return null;
  const c = res.rows[0];

  const [emailsRes, phonesRes, addressesRes, websitesRes, eventsRes, groupsRes] =
    await Promise.all([
      db.execute({
        sql: `SELECT id, label, value FROM contact_emails WHERE contact_id = ? ORDER BY position ASC, id ASC`,
        args: [contactId],
      }),
      db.execute({
        sql: `SELECT id, label, value FROM contact_phones WHERE contact_id = ? ORDER BY position ASC, id ASC`,
        args: [contactId],
      }),
      db.execute({
        sql: `SELECT id, label, formatted, street, city, po_box, region, postal_code, country, extended_address
              FROM contact_addresses WHERE contact_id = ? ORDER BY position ASC, id ASC`,
        args: [contactId],
      }),
      db.execute({
        sql: `SELECT id, label, value FROM contact_websites WHERE contact_id = ? ORDER BY position ASC, id ASC`,
        args: [contactId],
      }),
      db.execute({
        sql: `SELECT id, label, value FROM contact_events WHERE contact_id = ? ORDER BY position ASC, id ASC`,
        args: [contactId],
      }),
      db.execute({
        sql: `SELECT cgm.group_id
              FROM contact_group_memberships cgm
              JOIN groups g ON g.id = cgm.group_id
              WHERE cgm.contact_id = ? AND g.owner_id = ?`,
        args: [contactId, userId],
      }),
    ]);

  return {
    id: Number(c.id),
    googleResourceName: toStr(c.google_resource_name),
    etag: toStr(c.etag),
    source: String(c.source),
    displayName: toStr(c.display_name) || "Unnamed Contact",
    firstName: toStr(c.first_name),
    middleName: toStr(c.middle_name),
    lastName: toStr(c.last_name),
    namePrefix: toStr(c.name_prefix),
    nameSuffix: toStr(c.name_suffix),
    nickname: toStr(c.nickname),
    organizationName: toStr(c.organization_name),
    organizationTitle: toStr(c.organization_title),
    organizationDepartment: toStr(c.organization_department),
    birthday: toStr(c.birthday),
    notes: toStr(c.notes),
    photoUrl: toStr(c.photo_url),
    createdAt: String(c.created_at),
    updatedAt: String(c.updated_at),
    lastSyncedAt: toStr(c.last_synced_at),
    emails: emailsRes.rows.map((r) => ({
      id: Number(r.id),
      label: toStr(r.label),
      value: String(r.value),
    })),
    phones: phonesRes.rows.map((r) => ({
      id: Number(r.id),
      label: toStr(r.label),
      value: String(r.value),
    })),
    addresses: addressesRes.rows.map((r) => ({
      id: Number(r.id),
      label: toStr(r.label),
      formatted: toStr(r.formatted),
      street: toStr(r.street),
      city: toStr(r.city),
      poBox: toStr(r.po_box),
      region: toStr(r.region),
      postalCode: toStr(r.postal_code),
      country: toStr(r.country),
      extendedAddress: toStr(r.extended_address),
    })),
    websites: websitesRes.rows.map((r) => ({
      id: Number(r.id),
      label: toStr(r.label),
      value: String(r.value),
    })),
    events: eventsRes.rows.map((r) => ({
      id: Number(r.id),
      label: toStr(r.label),
      value: String(r.value),
    })),
    groupIds: groupsRes.rows.map((r) => Number(r.group_id)),
  };
}

export function toListItem(detail: ContactDetail): ContactListItem {
  const emails = detail.emails.map((e) => e.value);
  const phones = detail.phones.map((p) => p.value);
  return {
    id: detail.id,
    displayName: detail.displayName,
    firstName: detail.firstName,
    lastName: detail.lastName,
    organizationName: detail.organizationName,
    organizationTitle: detail.organizationTitle,
    photoUrl: detail.photoUrl,
    primaryPhone: phones[0] ?? null,
    primaryEmail: emails[0] ?? null,
    phones,
    emails,
    groupIds: detail.groupIds,
    hasNotes: Boolean(detail.notes && detail.notes.trim().length > 0),
    updatedAt: detail.updatedAt,
  };
}

async function filterOwnedGroupIds(userId: string, groupIds: number[]): Promise<number[]> {
  const uniqueIds = [...new Set(groupIds.map((id) => Number(id)).filter(Number.isFinite))];
  if (uniqueIds.length === 0) return [];
  const db = await getDb();
  const placeholders = uniqueIds.map(() => "?").join(", ");
  const res = await db.execute({
    sql: `SELECT id FROM groups WHERE owner_id = ? AND id IN (${placeholders})`,
    args: [userId, ...uniqueIds],
  });
  return res.rows.map((r) => Number(r.id));
}

function buildChildStatements(
  contactId: number,
  input: ContactInput,
  ownedGroupIds: number[] | null
): InStatement[] {
  const stmts: InStatement[] = [];

  if (input.emails !== undefined) {
    stmts.push({ sql: `DELETE FROM contact_emails WHERE contact_id = ?`, args: [contactId] });
    const valid = input.emails.filter((e) => cleanStr(e.value));
    valid.forEach((e, pos) => {
      const val = e.value.trim();
      stmts.push({
        sql: `INSERT INTO contact_emails (contact_id, label, value, normalized_value, position)
              VALUES (?, ?, ?, ?, ?)`,
        args: [contactId, cleanStr(e.label), val, normalizeEmail(val), pos],
      });
    });
  }

  if (input.phones !== undefined) {
    stmts.push({ sql: `DELETE FROM contact_phones WHERE contact_id = ?`, args: [contactId] });
    const valid = input.phones.filter((p) => cleanStr(p.value));
    valid.forEach((p, pos) => {
      const val = p.value.trim();
      stmts.push({
        sql: `INSERT INTO contact_phones (contact_id, label, value, normalized_value, position)
              VALUES (?, ?, ?, ?, ?)`,
        args: [contactId, cleanStr(p.label), val, normalizePhone(val), pos],
      });
    });
  }

  if (input.addresses !== undefined) {
    stmts.push({ sql: `DELETE FROM contact_addresses WHERE contact_id = ?`, args: [contactId] });
    const valid = input.addresses.filter((a) =>
      [a.formatted, a.street, a.city, a.region, a.postalCode, a.country].some((v) =>
        cleanStr(v)
      )
    );
    valid.forEach((a: AddressValue, pos) => {
      const formatted =
        cleanStr(a.formatted) ||
        [a.street, a.city, a.region, a.postalCode, a.country]
          .map((v) => cleanStr(v))
          .filter(Boolean)
          .join(", ") ||
        null;
      stmts.push({
        sql: `INSERT INTO contact_addresses
              (contact_id, label, formatted, street, city, po_box, region, postal_code, country, extended_address, position)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          contactId,
          cleanStr(a.label),
          formatted,
          cleanStr(a.street),
          cleanStr(a.city),
          cleanStr(a.poBox),
          cleanStr(a.region),
          cleanStr(a.postalCode),
          cleanStr(a.country),
          cleanStr(a.extendedAddress),
          pos,
        ],
      });
    });
  }

  if (input.websites !== undefined) {
    stmts.push({ sql: `DELETE FROM contact_websites WHERE contact_id = ?`, args: [contactId] });
    const valid = input.websites.filter((w) => cleanStr(w.value));
    valid.forEach((w: LabeledValue, pos) => {
      stmts.push({
        sql: `INSERT INTO contact_websites (contact_id, label, value, position) VALUES (?, ?, ?, ?)`,
        args: [contactId, cleanStr(w.label), w.value.trim(), pos],
      });
    });
  }

  if (input.events !== undefined) {
    stmts.push({ sql: `DELETE FROM contact_events WHERE contact_id = ?`, args: [contactId] });
    const valid = input.events.filter((ev) => cleanStr(ev.value));
    valid.forEach((ev: LabeledValue, pos) => {
      stmts.push({
        sql: `INSERT INTO contact_events (contact_id, label, value, position) VALUES (?, ?, ?, ?)`,
        args: [contactId, cleanStr(ev.label), ev.value.trim(), pos],
      });
    });
  }

  if (ownedGroupIds !== null) {
    stmts.push({
      sql: `DELETE FROM contact_group_memberships WHERE contact_id = ?`,
      args: [contactId],
    });
    for (const gid of ownedGroupIds) {
      stmts.push({
        sql: `INSERT INTO contact_group_memberships (contact_id, group_id) VALUES (?, ?)`,
        args: [contactId, gid],
      });
    }
  }

  return stmts;
}

export async function createContact(
  userId: string,
  input: ContactInput
): Promise<ContactDetail> {
  const db = await getDb();
  const displayName = buildDisplayName(input);
  const ownedGroupIds = input.groupIds
    ? await filterOwnedGroupIds(userId, input.groupIds)
    : [];

  const insertRes = await db.execute({
    sql: `INSERT INTO contacts (
            owner_id, source, display_name, first_name, middle_name, last_name,
            name_prefix, name_suffix, nickname,
            organization_name, organization_title, organization_department,
            birthday, notes, photo_url
          ) VALUES (?, 'manual', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          RETURNING id`,
    args: [
      userId,
      displayName,
      cleanStr(input.firstName),
      cleanStr(input.middleName),
      cleanStr(input.lastName),
      cleanStr(input.namePrefix),
      cleanStr(input.nameSuffix),
      cleanStr(input.nickname),
      cleanStr(input.organizationName),
      cleanStr(input.organizationTitle),
      cleanStr(input.organizationDepartment),
      cleanStr(input.birthday),
      cleanStr(input.notes),
      cleanStr(input.photoUrl),
    ],
  });

  const contactId = Number(insertRes.rows[0]?.id ?? insertRes.lastInsertRowid);
  const childStmts = buildChildStatements(contactId, input, ownedGroupIds);
  if (childStmts.length > 0) {
    await db.batch(childStmts, "write");
  }

  const detail = await getContactDetail(userId, contactId);
  if (!detail) throw new Error("Failed to read created contact");
  return detail;
}

export async function updateContact(
  userId: string,
  contactId: number,
  input: ContactInput
): Promise<ContactDetail | null> {
  const existing = await getContactDetail(userId, contactId);
  if (!existing) return null;

  const merged: ContactInput = {
    firstName: input.firstName !== undefined ? input.firstName : existing.firstName,
    middleName: input.middleName !== undefined ? input.middleName : existing.middleName,
    lastName: input.lastName !== undefined ? input.lastName : existing.lastName,
    namePrefix: input.namePrefix !== undefined ? input.namePrefix : existing.namePrefix,
    nameSuffix: input.nameSuffix !== undefined ? input.nameSuffix : existing.nameSuffix,
    nickname: input.nickname !== undefined ? input.nickname : existing.nickname,
    organizationName:
      input.organizationName !== undefined
        ? input.organizationName
        : existing.organizationName,
    organizationTitle:
      input.organizationTitle !== undefined
        ? input.organizationTitle
        : existing.organizationTitle,
    organizationDepartment:
      input.organizationDepartment !== undefined
        ? input.organizationDepartment
        : existing.organizationDepartment,
    birthday: input.birthday !== undefined ? input.birthday : existing.birthday,
    notes: input.notes !== undefined ? input.notes : existing.notes,
    photoUrl: input.photoUrl !== undefined ? input.photoUrl : existing.photoUrl,
    emails: input.emails !== undefined ? input.emails : existing.emails,
    phones: input.phones !== undefined ? input.phones : existing.phones,
  };

  const displayName = buildDisplayName(merged);
  const ownedGroupIds =
    input.groupIds !== undefined
      ? await filterOwnedGroupIds(userId, input.groupIds)
      : null;

  const stmts: InStatement[] = [
    {
      sql: `UPDATE contacts
            SET display_name = ?,
                first_name = ?, middle_name = ?, last_name = ?,
                name_prefix = ?, name_suffix = ?, nickname = ?,
                organization_name = ?, organization_title = ?, organization_department = ?,
                birthday = ?, notes = ?, photo_url = ?,
                updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
            WHERE id = ? AND owner_id = ?`,
      args: [
        displayName,
        cleanStr(merged.firstName),
        cleanStr(merged.middleName),
        cleanStr(merged.lastName),
        cleanStr(merged.namePrefix),
        cleanStr(merged.nameSuffix),
        cleanStr(merged.nickname),
        cleanStr(merged.organizationName),
        cleanStr(merged.organizationTitle),
        cleanStr(merged.organizationDepartment),
        cleanStr(merged.birthday),
        cleanStr(merged.notes),
        cleanStr(merged.photoUrl),
        contactId,
        userId,
      ],
    },
    ...buildChildStatements(contactId, input, ownedGroupIds),
  ];

  const db = await getDb();
  await db.batch(stmts, "write");
  return getContactDetail(userId, contactId);
}

export async function deleteContact(userId: string, contactId: number): Promise<boolean> {
  const db = await getDb();
  const res = await db.execute({
    sql: `UPDATE contacts
          SET is_deleted = 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
          WHERE id = ? AND owner_id = ? AND is_deleted = 0`,
    args: [contactId, userId],
  });
  return res.rowsAffected > 0;
}

export async function createGroup(
  userId: string,
  name: string,
  color?: string | null
): Promise<{ group?: GroupItem; conflict?: boolean }> {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error("Label name cannot be empty");
  }
  const db = await getDb();
  const existing = await db.execute({
    sql: `SELECT id FROM groups WHERE owner_id = ? AND LOWER(name) = LOWER(?)`,
    args: [userId, trimmed],
  });
  if (existing.rows.length > 0) {
    return { conflict: true };
  }

  const groupType: GroupType = trimmed.startsWith("* ")
    ? "SYSTEM_CONTACT_GROUP"
    : "USER_CONTACT_GROUP";

  const insertRes = await db.execute({
    sql: `INSERT INTO groups (owner_id, name, group_type, color)
          VALUES (?, ?, ?, ?)
          RETURNING id, name, group_type, color`,
    args: [userId, trimmed, groupType, cleanStr(color)],
  });

  const row = insertRes.rows[0];
  return {
    group: {
      id: Number(row.id),
      name: String(row.name),
      groupType: String(row.group_type) as GroupType,
      color: toStr(row.color),
      contactCount: 0,
    },
  };
}

export async function updateGroup(
  userId: string,
  groupId: number,
  name?: string,
  color?: string | null
): Promise<GroupItem | null> {
  const db = await getDb();
  const existing = await db.execute({
    sql: `SELECT id, name, group_type, color FROM groups WHERE id = ? AND owner_id = ?`,
    args: [groupId, userId],
  });
  if (existing.rows.length === 0) return null;

  const cur = existing.rows[0];
  const nextName = name !== undefined ? name.trim() : String(cur.name);
  if (!nextName) throw new Error("Label name cannot be empty");
  const nextColor = color !== undefined ? cleanStr(color) : toStr(cur.color);

  await db.execute({
    sql: `UPDATE groups SET name = ?, color = ? WHERE id = ? AND owner_id = ?`,
    args: [nextName, nextColor, groupId, userId],
  });

  const countRes = await db.execute({
    sql: `SELECT COUNT(*) AS cnt
          FROM contact_group_memberships cgm
          JOIN contacts c ON c.id = cgm.contact_id
          WHERE cgm.group_id = ? AND c.owner_id = ? AND c.is_deleted = 0`,
    args: [groupId, userId],
  });

  return {
    id: groupId,
    name: nextName,
    groupType: String(cur.group_type) as GroupType,
    color: nextColor,
    contactCount: Number(countRes.rows[0]?.cnt ?? 0),
  };
}

export async function deleteGroup(userId: string, groupId: number): Promise<boolean> {
  const db = await getDb();
  const res = await db.batch(
    [
      {
        sql: `DELETE FROM contact_group_memberships
              WHERE group_id = ? AND EXISTS (SELECT 1 FROM groups g WHERE g.id = ? AND g.owner_id = ?)`,
        args: [groupId, groupId, userId],
      },
      {
        sql: `DELETE FROM groups WHERE id = ? AND owner_id = ?`,
        args: [groupId, userId],
      },
    ],
    "write"
  );
  return res[1].rowsAffected > 0;
}
