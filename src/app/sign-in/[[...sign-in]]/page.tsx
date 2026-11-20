import { SignIn } from "@clerk/nextjs";
import Link from "next/link";
import { Suspense } from "react";

// Sign-in (D-027). After Clerk, the bridge opens the app's own session and sends people to the app or the console.
export default function SignInPage() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-neutral-50 px-4 py-10">
      <Link href="/" className="text-3xl font-bold text-[var(--accent)]">
        जनसंपर्क
      </Link>
      <Suspense>
        <SignIn fallbackRedirectUrl="/auth/bridge" signUpUrl="/sign-up" />
      </Suspense>
    </div>
  );
}
