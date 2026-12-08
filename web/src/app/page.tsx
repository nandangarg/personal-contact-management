import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { ContactsWorkspace } from "@/components/ContactsWorkspace";
import { getContactDetail, listWorkspaceData } from "@/lib/contacts-repo";

async function WorkspaceLoader() {
  const { userId } = await auth();
  if (!userId) {
    redirect("/sign-in");
  }

  const { contacts, groups } = await listWorkspaceData(userId);
  const initialDetail =
    contacts.length > 0 ? await getContactDetail(userId, contacts[0].id) : null;

  return (
    <ContactsWorkspace
      initialContacts={contacts}
      initialGroups={groups}
      initialDetail={initialDetail}
    />
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-[var(--bg-app)] text-sm text-[var(--text-secondary)]">
          Loading contacts...
        </div>
      }
    >
      <WorkspaceLoader />
    </Suspense>
  );
}
