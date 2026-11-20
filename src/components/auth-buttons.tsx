import { Show, UserButton } from "@clerk/nextjs";
import Link from "next/link";
import { Suspense } from "react";
import { clerkEnabled } from "@/lib/auth/clerk";

const primary =
  "inline-flex min-h-12 items-center rounded-xl bg-[var(--accent)] px-6 text-lg font-semibold text-white";
const secondary =
  "inline-flex min-h-12 items-center rounded-xl border border-neutral-300 px-6 text-lg font-semibold";

function SignedOutButtons({ compact }: { compact: boolean }) {
  if (compact)
    return (
      <Link
        href="/sign-in"
        className="inline-flex min-h-11 items-center rounded-xl border border-neutral-300 px-4 font-semibold"
      >
        साइन इन
      </Link>
    );
  return (
    <div className="flex flex-wrap gap-3">
      <Link href="/sign-up" data-testid="start-free" className={primary}>
        मुफ़्त शुरू करें · Start free
      </Link>
      <Link href="/sign-in" className={secondary}>
        साइन इन · Sign in
      </Link>
    </div>
  );
}

/** Sign-up / sign-in on the landing page; once signed in, a way into the app and the Clerk account menu. */
export function AuthButtons({ compact = false }: { compact?: boolean }) {
  if (!clerkEnabled()) return <SignedOutButtons compact={compact} />;
  return (
    <Suspense fallback={<SignedOutButtons compact={compact} />}>
      <Show when="signed-out">
        <SignedOutButtons compact={compact} />
      </Show>
      <Show when="signed-in">
        <div className="flex items-center gap-3">
          <Link
            href="/auth/bridge"
            className={
              compact
                ? "inline-flex min-h-11 items-center rounded-xl bg-[var(--accent)] px-4 font-semibold text-white"
                : primary
            }
          >
            ऐप खोलें · Open app
          </Link>
          {compact && <UserButton />}
        </div>
      </Show>
    </Suspense>
  );
}
