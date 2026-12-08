# Personal Contact Management

A multi-user personal contact management workspace built with Next.js (App Router), Clerk authentication, and Turso (libSQL / SQLite). Designed for instant client-side search across thousands of contacts, label-based classification, inline editing, and future Google People API sync.

## Directory Layout

```text
personal-contact-management/
├── data/                    # Local CSV exports and SQLite database (gitignored)
│   ├── contacts.csv
│   ├── contacts_merged.csv
│   └── contacts.db
├── db/
│   └── schema.sql           # Multi-user SQLite / Turso schema
├── docs/
│   ├── architecture.md      # System design, layout, and roadmap
│   ├── deployment.md        # Vercel + Turso + Clerk setup guide
│   └── schema.md            # Tables, multi-user isolation, and example queries
├── scripts/
│   └── import_csv.py        # Local Python Google Contacts CSV importer
└── web/                     # Next.js App Router application (Vercel root)
    ├── scripts/
    │   └── seed-turso.mjs   # CLI CSV seeder for Turso / libSQL
    └── src/
        ├── app/             # Pages, Clerk auth routes, and REST API routes
        ├── components/      # Sidebar, virtualized contact list, detail/editor pane
        ├── lib/             # Turso DB client, repository, types, CSV parser
        └── proxy.ts         # Clerk authentication proxy
```

## Quick Start

### 1. Local Python SQLite Import

```bash
python3 scripts/import_csv.py data/contacts_merged.csv --db data/contacts.db --owner-id local --replace
```

### 2. Web UI (Local or Turso + Clerk)

```bash
cd web
cp .env.example .env.local
# Fill in NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY, CLERK_SECRET_KEY,
# and TURSO_DATABASE_URL (or file:../data/contacts.db)
npm run dev
```

See [docs/deployment.md](docs/deployment.md) for Vercel + Turso + Clerk production setup, [docs/architecture.md](docs/architecture.md) for design details, and [docs/schema.md](docs/schema.md) for the database model.
