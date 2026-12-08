# Database Schema

Defined in [`db/schema.sql`](../db/schema.sql) and initialized automatically by `web/src/lib/db.ts` on Turso/libSQL. Foreign keys are enforced (`PRAGMA foreign_keys = ON` on local SQLite, explicit cascaded deletes in batched writes on libSQL).

## Multi-User Scoping

All top-level tables are scoped by `owner_id` (the Clerk `userId`, or `'local'` for standalone CLI imports):
- `contacts`: `UNIQUE(owner_id, google_resource_name)`
- `groups`: `UNIQUE(owner_id, name)` and `UNIQUE(owner_id, google_resource_name)`
- `sync_state`: `PRIMARY KEY (owner_id, key)`

## Tables

### `contacts`
Core contact record.
- Identity & sync metadata: `id`, `owner_id`, `google_resource_name`, `etag`, `source` (`'csv'`, `'manual'`, or `'google_api'`), `source_hash`, `is_deleted`, `created_at`, `updated_at`, `last_synced_at`.
- Name fields: `display_name`, `first_name`, `middle_name`, `last_name`, `phonetic_*`, `name_prefix`, `name_suffix`, `nickname`, `file_as`.
- Organization & personal: `organization_name`, `organization_title`, `organization_department`, `birthday` (`YYYY-MM-DD` or `--MM-DD`), `notes`, `photo_url`.

### Child Tables (`ON DELETE CASCADE`)
- `contact_emails`: `contact_id`, `label`, `value`, `normalized_value` (lowercased), `position`.
- `contact_phones`: `contact_id`, `label`, `value`, `normalized_value` (digits + optional leading `+`), `position`.
- `contact_addresses`: `contact_id`, `label`, `formatted`, `street`, `city`, `po_box`, `region`, `postal_code`, `country`, `extended_address`, `position`.
- `contact_websites`: `contact_id`, `label`, `value`, `position`.
- `contact_events`: `contact_id`, `label`, `value`, `position`.

### Labels / Groups
Google Contacts `Labels` are preserved as a normalized many-to-many relationship:
- `groups`: `id`, `owner_id`, `name`, `google_resource_name`, `etag`, `group_type` (`'SYSTEM_CONTACT_GROUP'` for `* ...` labels such as `* myContacts` or `* starred`, and `'USER_CONTACT_GROUP'` for custom labels), `color`.
- `contact_group_memberships`: `(contact_id, group_id)` primary key.

### `sync_state`
Per-user key/value metadata (`owner_id`, `key`, `value`, `updated_at`) for tracking imports and future People API `syncToken` values.

## Example Queries

List all labels for a user with contact counts:

```sql
SELECT g.name, g.group_type, COUNT(m.contact_id) AS contact_count
FROM groups g
LEFT JOIN contact_group_memberships m ON m.group_id = g.id
LEFT JOIN contacts c ON c.id = m.contact_id AND c.is_deleted = 0
WHERE g.owner_id = 'local'
GROUP BY g.id
ORDER BY contact_count DESC, g.name ASC;
```

Find contacts in a label with primary phone and email:

```sql
SELECT c.id, c.display_name, p.value AS phone, e.value AS email
FROM contacts c
JOIN contact_group_memberships m ON m.contact_id = c.id
JOIN groups g ON g.id = m.group_id
LEFT JOIN contact_phones p ON p.contact_id = c.id AND p.position = 0
LEFT JOIN contact_emails e ON e.contact_id = c.id AND e.position = 0
WHERE c.owner_id = 'local'
  AND g.owner_id = 'local'
  AND g.name = 'BD24'
  AND c.is_deleted = 0
ORDER BY c.display_name;
```
