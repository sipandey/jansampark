import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createCookieClient, sessionUser } from "@/lib/db/server";
import { clerkEnabled, ensureBridged } from "@/lib/auth/clerk";
import { ct } from "@/lib/i18n/console";
import { SignOutButton } from "./sign-out";
import { ClerkShell } from "@/components/clerk-shell";

export const metadata: Metadata = { title: "Jansampark console", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Staff area: email-OTP session, left sidebar (wireframes 11-15). Owners and strangers never see it. */
export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const db = await createCookieClient();
  const { data } = await sessionUser();
  await ensureBridged(Boolean(data.user));
  if (!data.user) redirect(clerkEnabled() ? "/sign-in" : "/login");
  const [{ data: org }, { data: mine }] = await Promise.all([
    db.from("org_members").select("role").eq("user_id", data.user.id),
    db.rpc("my_profiles"),
  ]);
  const roles = (org ?? []).map((r) => r.role as string);
  const isStaff =
    roles.some((r) => ["org_admin", "editor", "approver", "support"].includes(r)) ||
    (mine ?? []).some((p) => p.role === "editor" || p.role === "approver");
  if (!isStaff) return <main className="p-10 text-lg">{ct("common.noAccess")}</main>;
  const showJobs = roles.includes("org_admin") || roles.includes("support");

  const link =
    "flex min-h-12 shrink-0 items-center whitespace-nowrap rounded-lg px-4 text-base font-medium text-neutral-800 hover:bg-neutral-200";
  return (
    <ClerkShell>
      <div className="flex min-h-dvh flex-col bg-white text-neutral-900 md:flex-row">
        <aside className="flex w-full shrink-0 flex-col gap-2 border-b border-neutral-300 bg-neutral-100 p-3 md:w-60 md:border-b-0 md:border-r md:p-4">
          <Link href="/console" className="px-2 text-xl font-bold text-[var(--accent)] md:mb-6">
            जनसंपर्क
          </Link>
          <nav
            aria-label="console"
            className="-mx-1 flex flex-1 gap-1 overflow-x-auto md:mx-0 md:flex-col"
          >
            <Link href="/console" className={link}>
              {ct("nav.profiles")}
            </Link>
            <Link href="/console/calendar" className={link}>
              {ct("nav.calendar")}
            </Link>
            {showJobs && (
              <Link href="/admin/jobs" className={link}>
                {ct("nav.jobs")}
              </Link>
            )}
            <Link href="/console/settings" className={link}>
              {ct("nav.settings")}
            </Link>
            {(mine ?? []).length > 0 && (
              <Link href="/app" className={link}>
                {ct("nav.ownerApp")}
              </Link>
            )}
          </nav>
          <SignOutButton clerk={clerkEnabled()} />
        </aside>
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </ClerkShell>
  );
}
