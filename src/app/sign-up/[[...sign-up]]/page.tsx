import { SignUp } from "@clerk/nextjs";
import Link from "next/link";
import { Suspense } from "react";

// Sign-up (D-027): a new representative or aide creates an account, then sets up their profile in the app.
export default function SignUpPage() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-neutral-50 px-4 py-10">
      <Link href="/" className="text-3xl font-bold text-[var(--accent)]">
        जनसंपर्क
      </Link>
      <p className="max-w-sm text-center text-neutral-700">
        14 दिन मुफ़्त। पहली पोस्ट पाँच मिनट में। · 14-day free trial.
      </p>
      <Suspense>
        <SignUp fallbackRedirectUrl="/auth/bridge?next=/app" signInUrl="/sign-in" />
      </Suspense>
    </div>
  );
}
