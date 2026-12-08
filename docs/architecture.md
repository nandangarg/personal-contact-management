# Architecture & Roadmap

## Overview

The project separates local data/ETL tooling from the deployable web workspace while sharing a single SQLite / Turso (libSQL) schema.

## Folder Structure

- `data/`: Local contact CSV exports and `contacts.db` (ignored by git).
- `db/`: Canonical SQL schema (`schema.sql`).
- `scripts/`: Local Python utilities (`import_csv.py`, future `sync_people_api.py`).
- `web/`: Next.js App Router application designed for Vercel deployment with Clerk auth and Turso (`@libsql/client`).
- `docs/`: Architecture, schema, and deployment documentation.

## Multi-User Isolation

- Every top-level table (`contacts`, `groups`, `sync_state`) includes an `owner_id` column storing the Clerk `userId`.
- `web/src/proxy.ts` enforces Clerk authentication for all app and API routes except `/sign-in` and `/sign-up`.
- Every API route and server loader reads `auth().userId` on the server and scopes every query and mutation by `owner_id = userId`.
- Label attachments validate that requested `groupIds` belong to the signed-in `userId` before writing to `contact_group_memberships`.

## UI & Search Architecture

- **Extensible 3-Pane Workspace (`ContactsWorkspace`):**
  1. **Left Sidebar (`Sidebar.tsx`):** Views (`All contacts`, `Starred`, `No custom label`), custom and system labels with inline creation/renaming/deletion, and an extensible `Tools` footer (`Import Google CSV`, ready for future sync/classification modules).
  2. **Middle Contact List (`ContactListPane.tsx`):** Virtualized list (`58px` fixed rows) with instant client-side search across names, all phone numbers, all emails, organizations, and labels. Supports `/` to focus search and arrow keys to navigate.
  3. **Right Detail & Editor (`ContactDetailPane.tsx`):** Contact view with one-click copy, inline label assignment and creation, inline auto-savable notes, and inline full-record editing/creation without modal friction.

## Future Extensions

- **Google People API Sync:** `contacts.google_resource_name`, `contacts.etag`, `groups.google_resource_name`, and `sync_state` are already present in `db/schema.sql` for linking and incremental `syncToken` syncing.
- **Additional Sidebar Tools:** Duplicate resolution, reminders/follow-up queues, and bulk label actions can plug directly into the sidebar `Tools` section and `/api/*` routes.
