# Deployment Guide (Vercel + Turso + Clerk)

## 1. Create a Turso Database

```bash
turso auth login
turso db create personal-contacts
turso db show personal-contacts --url
turso db tokens create personal-contacts
```

Save the database URL (`libsql://...`) and auth token.

## 2. Configure Clerk

1. Create an application in the [Clerk Dashboard](https://dashboard.clerk.com/).
2. Copy `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`.
3. Sign in once (locally or after deploying) to see your Clerk `user_...` ID in the Clerk Dashboard if you want to seed via CLI, or upload your CSV directly inside the app.

## 3. Environment Variables

Configure these in `web/.env.local` (for local dev) and in Vercel Project Settings -> Environment Variables:

```env
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_...
CLERK_SECRET_KEY=sk_...
NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in
NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up
TURSO_DATABASE_URL=libsql://your-db-name.turso.io
TURSO_AUTH_TOKEN=your-turso-auth-token
```

## 4. Deploy to Vercel

1. Push the repository to GitHub/GitLab/Bitbucket.
2. In Vercel, import the repository and set **Root Directory** to `web`.
3. Add the environment variables above and deploy.

## 5. Import Your Contacts into Turso

You have two options:

- **Option A (In the browser):** Sign in to the deployed app, click **Import Google CSV** in the sidebar Tools section, and upload `contacts_merged.csv`. All 4,700 contacts and 27 labels are imported and scoped to your Clerk account.
- **Option B (From the CLI):** Run the seeder with your Clerk `userId`:

```bash
cd web
TURSO_DATABASE_URL="libsql://your-db-name.turso.io" \
TURSO_AUTH_TOKEN="your-turso-auth-token" \
  node scripts/seed-turso.mjs ../data/contacts_merged.csv --owner-id user_2yourClerkId --replace
```
