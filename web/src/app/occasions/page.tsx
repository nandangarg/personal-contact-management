import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { OccasionsClient } from "@/components/OccasionsClient";
import { listOccasions } from "@/lib/contacts-repo";

async function OccasionsLoader() {
  const { userId } = await auth();
  if (!userId) {
    redirect("/sign-in");
  }

  const occasions = await listOccasions(userId);
  return <OccasionsClient occasions={occasions} />;
}

export default function OccasionsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-[var(--bg-app)] text-sm text-[var(--text-secondary)]">
          Loading occasions...
        </div>
      }
    >
      <OccasionsLoader />
    </Suspense>
  );
}
