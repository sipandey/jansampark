import Link from "next/link";

// Sign-up / sign-in entry points. With Clerk configured these lead to its hosted-in-app pages (/sign-up, /sign-in).
export function AuthButtons({ compact = false }: { compact?: boolean }) {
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
      <Link
        href="/sign-up"
        data-testid="start-free"
        className="inline-flex min-h-12 items-center rounded-xl bg-[var(--accent)] px-6 text-lg font-semibold text-white"
      >
        मुफ़्त शुरू करें · Start free
      </Link>
      <Link
        href="/sign-in"
        className="inline-flex min-h-12 items-center rounded-xl border border-neutral-300 px-6 text-lg font-semibold"
      >
        साइन इन · Sign in
      </Link>
    </div>
  );
}
