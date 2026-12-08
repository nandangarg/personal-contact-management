import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { CalendarImportClient } from "@/components/CalendarImportClient";
import { listWorkspaceData } from "@/lib/contacts-repo";

async function CalendarImportLoader() {
  const { userId } = await auth();
  if (!userId) {
    redirect("/sign-in");
  }

  const { contacts } = await listWorkspaceData(userId);
  const targets = contacts.map((c) => ({
    id: c.id,
    displayName: c.displayName,
    firstName: c.firstName,
    lastName: c.lastName,
    primaryPhone: c.primaryPhone,
    primaryEmail: c.primaryEmail,
  }));

  return <CalendarImportClient contacts={targets} />;
}

export default function CalendarImportPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-[var(--bg-app)] text-sm text-[var(--text-secondary)]">
          Loading calendar importer...
        </div>
      }
    >
      <CalendarImportLoader />
    </Suspense>
  );
}
