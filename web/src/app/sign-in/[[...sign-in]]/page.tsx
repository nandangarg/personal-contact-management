import { Suspense } from "react";
import { SignIn } from "@clerk/nextjs";

export default function SignInPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--bg-app)] p-6">
      <div className="flex flex-col items-center gap-6">
        <div className="text-center">
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            Personal Contacts
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Sign in to access your isolated contact directory and labels.
          </p>
        </div>
        <Suspense fallback={<div className="h-96 w-96 animate-pulse rounded-xl bg-[var(--bg-sidebar)]" />}>
          <SignIn />
        </Suspense>
      </div>
    </main>
  );
}
