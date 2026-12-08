import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { ImportPageClient } from "@/components/ImportPageClient";
import { getDb } from "@/lib/db";

async function ImportLoader() {
  const { userId } = await auth();
  if (!userId) {
    redirect("/sign-in");
  }

  const db = await getDb();
  const res = await db.execute({
    sql: `SELECT COUNT(*) AS cnt FROM contacts WHERE owner_id = ? AND is_deleted = 0`,
    args: [userId],
  });
  const existingCount = Number(res.rows[0]?.cnt ?? 0);

  return <ImportPageClient existingCount={existingCount} />;
}

export default function ImportPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-[var(--bg-app)] text-sm text-[var(--text-secondary)]">
          Loading importer...
        </div>
      }
    >
      <ImportLoader />
    </Suspense>
  );
}
