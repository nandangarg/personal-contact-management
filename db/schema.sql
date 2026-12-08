-- Multi-user SQLite / Turso (libSQL) schema for personal contact management.
-- Every top-level entity is scoped by owner_id (Clerk userId) for strict isolation.
-- Also includes google_resource_name, etag, and sync_state for People API sync.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS contacts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id TEXT NOT NULL DEFAULT 'local', -- Clerk userId (e.g. 'user_2...')
    google_resource_name TEXT,              -- e.g. 'people/c1234567890'
    etag TEXT,                              -- People API entity tag
    source TEXT NOT NULL DEFAULT 'csv',     -- 'csv' | 'manual' | 'google_api'
    source_hash TEXT,                       -- SHA-256 of normalized CSV row

    display_name TEXT,
    first_name TEXT,
    middle_name TEXT,
    last_name TEXT,
    phonetic_first_name TEXT,
    phonetic_middle_name TEXT,
    phonetic_last_name TEXT,
    name_prefix TEXT,
    name_suffix TEXT,
    nickname TEXT,
    file_as TEXT,

    organization_name TEXT,
    organization_title TEXT,
    organization_department TEXT,

    birthday TEXT,                          -- 'YYYY-MM-DD' or '--MM-DD'
    notes TEXT,
    photo_url TEXT,

    is_deleted INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    last_synced_at TEXT,

    UNIQUE(owner_id, google_resource_name)
);

CREATE INDEX IF NOT EXISTS idx_contacts_owner_deleted_name
    ON contacts(owner_id, is_deleted, display_name);
CREATE INDEX IF NOT EXISTS idx_contacts_owner_last_name
    ON contacts(owner_id, last_name, first_name);
CREATE INDEX IF NOT EXISTS idx_contacts_owner_source_hash
    ON contacts(owner_id, source_hash);

CREATE TABLE IF NOT EXISTS contact_emails (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
    label TEXT,
    value TEXT NOT NULL,
    normalized_value TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_contact_emails_contact_id ON contact_emails(contact_id);
CREATE INDEX IF NOT EXISTS idx_contact_emails_normalized ON contact_emails(normalized_value);

CREATE TABLE IF NOT EXISTS contact_phones (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
    label TEXT,
    value TEXT NOT NULL,
    normalized_value TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_contact_phones_contact_id ON contact_phones(contact_id);
CREATE INDEX IF NOT EXISTS idx_contact_phones_normalized ON contact_phones(normalized_value);

CREATE TABLE IF NOT EXISTS contact_addresses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
    label TEXT,
    formatted TEXT,
    street TEXT,
    city TEXT,
    po_box TEXT,
    region TEXT,
    postal_code TEXT,
    country TEXT,
    extended_address TEXT,
    position INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_contact_addresses_contact_id ON contact_addresses(contact_id);

CREATE TABLE IF NOT EXISTS contact_websites (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
    label TEXT,
    value TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_contact_websites_contact_id ON contact_websites(contact_id);

CREATE TABLE IF NOT EXISTS contact_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
    label TEXT,
    value TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_contact_events_contact_id ON contact_events(contact_id);

CREATE TABLE IF NOT EXISTS groups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id TEXT NOT NULL DEFAULT 'local',
    name TEXT NOT NULL,
    google_resource_name TEXT,
    etag TEXT,
    group_type TEXT NOT NULL DEFAULT 'USER_CONTACT_GROUP', -- 'SYSTEM_CONTACT_GROUP' | 'USER_CONTACT_GROUP'
    color TEXT,

    UNIQUE(owner_id, name),
    UNIQUE(owner_id, google_resource_name)
);

CREATE INDEX IF NOT EXISTS idx_groups_owner_name ON groups(owner_id, name);

CREATE TABLE IF NOT EXISTS contact_group_memberships (
    contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
    group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    PRIMARY KEY (contact_id, group_id)
);

CREATE INDEX IF NOT EXISTS idx_cgm_group_id ON contact_group_memberships(group_id);

CREATE TABLE IF NOT EXISTS sync_state (
    owner_id TEXT NOT NULL DEFAULT 'local',
    key TEXT NOT NULL,
    value TEXT,
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (owner_id, key)
);
