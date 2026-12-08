#!/usr/bin/env python3
"""Import a Google Contacts CSV export into the local SQLite database."""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
import sqlite3
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_CSV_PATH = REPO_ROOT / "data" / "contacts_merged.csv"
DEFAULT_DB_PATH = REPO_ROOT / "data" / "contacts.db"
DEFAULT_SCHEMA_PATH = REPO_ROOT / "db" / "schema.sql"

MULTI_SEP = ":::"

ADDRESS_FIELDS = (
    ("Formatted", "formatted"),
    ("Street", "street"),
    ("City", "city"),
    ("PO Box", "po_box"),
    ("Region", "region"),
    ("Postal Code", "postal_code"),
    ("Country", "country"),
    ("Extended Address", "extended_address"),
)


def clean_str(value: str | None) -> str | None:
    """Trim whitespace and return None for empty strings."""
    if value is None:
        return None
    stripped = value.strip()
    return stripped if stripped else None


def split_multivalue(raw: str | None) -> list[str]:
    """Split a Google CSV ':::'-delimited value into non-empty trimmed items."""
    if not raw or not raw.strip():
        return []
    return [part.strip() for part in raw.split(MULTI_SEP) if part.strip()]


def pair_labeled_values(
    raw_label: str | None, raw_value: str | None
) -> list[tuple[str | None, str]]:
    """Split a label/value pair that may contain ':::'-delimited entries."""
    values = split_multivalue(raw_value)
    if not values:
        return []
    labels = split_multivalue(raw_label)
    if not labels:
        return [(None, v) for v in values]
    if len(labels) == len(values):
        return list(zip(labels, values))
    if len(labels) == 1:
        return [(labels[0], v) for v in values]
    return [(labels[i] if i < len(labels) else labels[0], v) for i, v in enumerate(values)]


def extract_slot_indices(headers: list[str], prefix: str) -> list[int]:
    """Return sorted numeric slot indices for headers matching '<prefix> <N> - ...'."""
    pattern = re.compile(rf"^{re.escape(prefix)} (\d+) - ")
    indices = {int(m.group(1)) for h in headers if (m := pattern.match(h))}
    return sorted(indices)


def extract_labeled_slots(
    row: dict[str, str], prefix: str, slot_indices: list[int]
) -> list[tuple[str | None, str]]:
    """Collect all (label, value) pairs across numbered Google CSV slots."""
    items: list[tuple[str | None, str]] = []
    for idx in slot_indices:
        raw_label = row.get(f"{prefix} {idx} - Label")
        raw_value = row.get(f"{prefix} {idx} - Value")
        items.extend(pair_labeled_values(raw_label, raw_value))
    return items


def extract_addresses(
    row: dict[str, str], slot_indices: list[int]
) -> list[dict[str, str | None]]:
    """Collect normalized address dicts across Address N slots, handling ':::' splits."""
    addresses: list[dict[str, str | None]] = []
    for idx in slot_indices:
        raw_label = row.get(f"Address {idx} - Label")
        labels = split_multivalue(raw_label)
        split_cols: dict[str, list[str]] = {}
        max_parts = 0
        for csv_suffix, db_col in ADDRESS_FIELDS:
            raw_val = row.get(f"Address {idx} - {csv_suffix}", "")
            parts = [p.strip() for p in raw_val.split(MULTI_SEP)] if raw_val.strip() else []
            split_cols[db_col] = parts
            if len(parts) > max_parts:
                max_parts = len(parts)

        if max_parts == 0:
            continue

        for i in range(max_parts):
            entry: dict[str, str | None] = {}
            has_content = False
            for _, db_col in ADDRESS_FIELDS:
                parts = split_cols[db_col]
                val = clean_str(parts[i]) if i < len(parts) else None
                entry[db_col] = val
                if val is not None:
                    has_content = True
            if not has_content:
                continue

            if not labels:
                entry["label"] = None
            elif len(labels) == max_parts:
                entry["label"] = labels[i]
            elif len(labels) == 1:
                entry["label"] = labels[0]
            else:
                entry["label"] = labels[i] if i < len(labels) else labels[0]
            addresses.append(entry)
    return addresses


def normalize_email(email: str) -> str:
    """Normalize an email address for lookup and matching."""
    return email.strip().lower()


def normalize_phone(phone: str) -> str:
    """Normalize a phone number by keeping digits and an optional leading '+'."""
    stripped = phone.strip()
    digits = re.sub(r"\D", "", stripped)
    if not digits:
        return stripped
    return f"+{digits}" if stripped.startswith("+") else digits


def build_display_name(
    row: dict[str, str],
    emails: list[tuple[str | None, str]],
    phones: list[tuple[str | None, str]],
) -> str | None:
    """Derive a readable display_name from name parts, org, email, or phone."""
    name_parts = [
        clean_str(row.get("Name Prefix")),
        clean_str(row.get("First Name")),
        clean_str(row.get("Middle Name")),
        clean_str(row.get("Last Name")),
        clean_str(row.get("Name Suffix")),
    ]
    joined = " ".join(p for p in name_parts if p)
    if joined:
        return joined
    for fallback in (
        clean_str(row.get("Nickname")),
        clean_str(row.get("Organization Name")),
        emails[0][1] if emails else None,
        phones[0][1] if phones else None,
    ):
        if fallback:
            return fallback
    return None


def compute_row_hash(headers: list[str], row: dict[str, str]) -> str:
    """Compute a deterministic SHA-256 hash of a CSV row."""
    payload = json.dumps([row.get(h, "") for h in headers], ensure_ascii=False)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def ensure_group(
    conn: sqlite3.Connection, cache: dict[str, int], owner_id: str, name: str
) -> int:
    """Return the group id for (owner_id, name), inserting it if needed."""
    if name in cache:
        return cache[name]
    row = conn.execute(
        "SELECT id FROM groups WHERE owner_id = ? AND name = ?",
        (owner_id, name),
    ).fetchone()
    if row is not None:
        cache[name] = row[0]
        return row[0]
    group_type = "SYSTEM_CONTACT_GROUP" if name.startswith("* ") else "USER_CONTACT_GROUP"
    cur = conn.execute(
        "INSERT INTO groups (owner_id, name, group_type) VALUES (?, ?, ?)",
        (owner_id, name, group_type),
    )
    group_id = int(cur.lastrowid)
    cache[name] = group_id
    return group_id


def init_database(conn: sqlite3.Connection, schema_path: Path) -> None:
    """Apply schema.sql and enable foreign keys."""
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.executescript(schema_path.read_text(encoding="utf-8"))


def import_csv(
    csv_path: Path,
    db_path: Path,
    schema_path: Path,
    owner_id: str = "local",
    replace: bool = False,
) -> dict[str, int]:
    """Import contacts from a Google Contacts CSV file into SQLite for owner_id."""
    stats = {
        "rows_read": 0,
        "inserted": 0,
        "skipped_existing": 0,
        "emails": 0,
        "phones": 0,
        "addresses": 0,
        "websites": 0,
        "events": 0,
        "groups": 0,
    }

    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(db_path)
    try:
        init_database(conn, schema_path)

        with conn:
            if replace:
                conn.execute(
                    "DELETE FROM contacts WHERE owner_id = ? AND source = 'csv'",
                    (owner_id,),
                )
                conn.execute(
                    """
                    DELETE FROM groups
                    WHERE owner_id = ?
                      AND id NOT IN (SELECT DISTINCT group_id FROM contact_group_memberships)
                      AND google_resource_name IS NULL
                    """,
                    (owner_id,),
                )

            existing_hashes = {
                r[0]
                for r in conn.execute(
                    "SELECT source_hash FROM contacts WHERE owner_id = ? AND source_hash IS NOT NULL",
                    (owner_id,),
                )
            }
            group_cache: dict[str, int] = {
                name: gid
                for gid, name in conn.execute(
                    "SELECT id, name FROM groups WHERE owner_id = ?",
                    (owner_id,),
                )
            }

            with csv_path.open("r", encoding="utf-8-sig", newline="") as f:
                reader = csv.DictReader(f)
                if reader.fieldnames is None:
                    raise ValueError(f"CSV file has no header row: {csv_path}")
                headers = list(reader.fieldnames)

                email_slots = extract_slot_indices(headers, "E-mail")
                phone_slots = extract_slot_indices(headers, "Phone")
                address_slots = extract_slot_indices(headers, "Address")
                website_slots = extract_slot_indices(headers, "Website")
                event_slots = extract_slot_indices(headers, "Event")

                for row in reader:
                    stats["rows_read"] += 1
                    row_hash = compute_row_hash(headers, row)
                    if row_hash in existing_hashes:
                        stats["skipped_existing"] += 1
                        continue
                    existing_hashes.add(row_hash)

                    emails = extract_labeled_slots(row, "E-mail", email_slots)
                    phones = extract_labeled_slots(row, "Phone", phone_slots)
                    addresses = extract_addresses(row, address_slots)
                    websites = extract_labeled_slots(row, "Website", website_slots)
                    events = extract_labeled_slots(row, "Event", event_slots)
                    labels = split_multivalue(row.get("Labels"))

                    nicknames = split_multivalue(row.get("Nickname"))
                    nickname = ", ".join(nicknames) if nicknames else None
                    display_name = build_display_name(row, emails, phones)

                    cur = conn.execute(
                        """
                        INSERT INTO contacts (
                            owner_id, source, source_hash, display_name,
                            first_name, middle_name, last_name,
                            phonetic_first_name, phonetic_middle_name, phonetic_last_name,
                            name_prefix, name_suffix, nickname, file_as,
                            organization_name, organization_title, organization_department,
                            birthday, notes, photo_url
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            owner_id,
                            "csv",
                            row_hash,
                            display_name,
                            clean_str(row.get("First Name")),
                            clean_str(row.get("Middle Name")),
                            clean_str(row.get("Last Name")),
                            clean_str(row.get("Phonetic First Name")),
                            clean_str(row.get("Phonetic Middle Name")),
                            clean_str(row.get("Phonetic Last Name")),
                            clean_str(row.get("Name Prefix")),
                            clean_str(row.get("Name Suffix")),
                            nickname,
                            clean_str(row.get("File As")),
                            clean_str(row.get("Organization Name")),
                            clean_str(row.get("Organization Title")),
                            clean_str(row.get("Organization Department")),
                            clean_str(row.get("Birthday")),
                            clean_str(row.get("Notes")),
                            clean_str(row.get("Photo")),
                        ),
                    )
                    contact_id = int(cur.lastrowid)
                    stats["inserted"] += 1

                    if emails:
                        conn.executemany(
                            """
                            INSERT INTO contact_emails
                                (contact_id, label, value, normalized_value, position)
                            VALUES (?, ?, ?, ?, ?)
                            """,
                            [
                                (contact_id, lbl, val, normalize_email(val), pos)
                                for pos, (lbl, val) in enumerate(emails)
                            ],
                        )
                        stats["emails"] += len(emails)

                    if phones:
                        conn.executemany(
                            """
                            INSERT INTO contact_phones
                                (contact_id, label, value, normalized_value, position)
                            VALUES (?, ?, ?, ?, ?)
                            """,
                            [
                                (contact_id, lbl, val, normalize_phone(val), pos)
                                for pos, (lbl, val) in enumerate(phones)
                            ],
                        )
                        stats["phones"] += len(phones)

                    if addresses:
                        conn.executemany(
                            """
                            INSERT INTO contact_addresses (
                                contact_id, label, formatted, street, city, po_box,
                                region, postal_code, country, extended_address, position
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            [
                                (
                                    contact_id,
                                    addr["label"],
                                    addr["formatted"],
                                    addr["street"],
                                    addr["city"],
                                    addr["po_box"],
                                    addr["region"],
                                    addr["postal_code"],
                                    addr["country"],
                                    addr["extended_address"],
                                    pos,
                                )
                                for pos, addr in enumerate(addresses)
                            ],
                        )
                        stats["addresses"] += len(addresses)

                    if websites:
                        conn.executemany(
                            """
                            INSERT INTO contact_websites (contact_id, label, value, position)
                            VALUES (?, ?, ?, ?)
                            """,
                            [
                                (contact_id, lbl, val, pos)
                                for pos, (lbl, val) in enumerate(websites)
                            ],
                        )
                        stats["websites"] += len(websites)

                    if events:
                        conn.executemany(
                            """
                            INSERT INTO contact_events (contact_id, label, value, position)
                            VALUES (?, ?, ?, ?)
                            """,
                            [
                                (contact_id, lbl, val, pos)
                                for pos, (lbl, val) in enumerate(events)
                            ],
                        )
                        stats["events"] += len(events)

                    if labels:
                        seen_group_ids: set[int] = set()
                        memberships: list[tuple[int, int]] = []
                        for label_name in labels:
                            gid = ensure_group(conn, group_cache, owner_id, label_name)
                            if gid not in seen_group_ids:
                                seen_group_ids.add(gid)
                                memberships.append((contact_id, gid))
                        conn.executemany(
                            """
                            INSERT INTO contact_group_memberships (contact_id, group_id)
                            VALUES (?, ?)
                            """,
                            memberships,
                        )

            stats["groups"] = len(group_cache)
            conn.execute(
                """
                INSERT INTO sync_state (owner_id, key, value, updated_at)
                VALUES (?, 'last_csv_import', ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
                ON CONFLICT(owner_id, key) DO UPDATE SET
                    value = excluded.value,
                    updated_at = excluded.updated_at
                """,
                (owner_id, json.dumps({"file": csv_path.name, **stats})),
            )
    finally:
        conn.close()

    return stats


def parse_args() -> argparse.Namespace:
    """Parse CLI arguments."""
    parser = argparse.ArgumentParser(
        description="Import a Google Contacts CSV export into SQLite."
    )
    parser.add_argument(
        "csv_path",
        nargs="?",
        default=DEFAULT_CSV_PATH,
        type=Path,
        help=f"Path to Google Contacts CSV file (default: {DEFAULT_CSV_PATH})",
    )
    parser.add_argument(
        "--db",
        default=DEFAULT_DB_PATH,
        type=Path,
        help=f"Path to SQLite database file (default: {DEFAULT_DB_PATH})",
    )
    parser.add_argument(
        "--schema",
        default=DEFAULT_SCHEMA_PATH,
        type=Path,
        help=f"Path to schema.sql (default: {DEFAULT_SCHEMA_PATH})",
    )
    parser.add_argument(
        "--owner-id",
        default="local",
        help="Owner ID (Clerk userId) for multi-user isolation (default: local)",
    )
    parser.add_argument(
        "--replace",
        action="store_true",
        help="Replace previously CSV-imported contacts for this owner before importing",
    )
    return parser.parse_args()


def main() -> None:
    """CLI entrypoint."""
    args = parse_args()
    stats = import_csv(
        csv_path=args.csv_path,
        db_path=args.db,
        schema_path=args.schema,
        owner_id=args.owner_id,
        replace=args.replace,
    )
    print(f"Imported into {args.db} (owner_id={args.owner_id}):")
    for key, val in stats.items():
        print(f"  {key}: {val}")


if __name__ == "__main__":
    main()
