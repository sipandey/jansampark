import { redirect } from "next/navigation";
import Link from "next/link";
import { listProfileSummaries } from "@/core/profiles/summary";
import { Chip, primaryBtn, Stat } from "@/components/console/ui";
import { RunPlanButton } from "@/components/console/panels";
import { istDate } from "@/lib/clock";
import { formatDate } from "@/lib/dates";
import { createCookieClient, sessionUser } from "@/lib/db/server";
import { createServiceClient } from "@/lib/db/service";
import { ct } from "@/lib/i18n/console";

export const dynamic = "force-dynamic";

// Screen 11 — Console home: summary cards, profiles table, "Run today's plan".
export default async function ConsoleHome() {
  const db = await createCookieClient();
  const svc = createServiceClient();
  const today = istDate(new Date());
  const { data: auth } = await sessionUser();
  const user = auth.user;
  if (!user) redirect("/login"); // the layout redirects too, but pages render in parallel with it
  const profiles = await listProfileSummaries(db, svc, today);
  const { data: roles } = await db.from("org_members").select("role").eq("user_id", user.id);
  const isAdmin = (roles ?? []).some((r) => r.role === "org_admin");
  const { count: heldTotal } = await svc
    .from("occasions")
    .select("id", { count: "exact", head: true })
    .eq("status", "held")
    .gte("observed_on", today);
  const pending = profiles.reduce((n, p) => n + p.pendingToday, 0);

  return (
    <main className="p-4 md:p-8">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-[var(--accent)]">{ct("home.title")}</h1>
        <div className="flex items-center gap-3">
          <Link href="/console/profiles/new" className={primaryBtn} data-testid="new-profile">
            {ct("home.newProfile")}
          </Link>
          {isAdmin && (
            <RunPlanButton
              profileIds={profiles
                .filter((p) => p.active && p.onboarding_step === "done")
                .map((p) => p.id)}
            />
          )}
        </div>
      </div>

      <div className="mt-6 flex gap-4">
        <Stat label={ct("home.profiles")} value={profiles.length} />
        <Stat label={ct("home.pending")} value={pending} />
        <Stat label={ct("home.held")} value={heldTotal ?? 0} />
      </div>

      <div className="overflow-x-auto">
        <table
          className="min-w-[40rem] mt-8 w-full border-collapse text-left text-base"
          data-testid="profiles-table"
        >
          <thead>
            <tr className="border-b border-neutral-300 text-sm text-neutral-600">
              {(["name", "constituency", "pending", "held", "activity"] as const).map((c) => (
                <th key={c} className="px-3 py-2 font-semibold">
                  {ct(`table.${c}` as const)}
                </th>
              ))}
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {profiles.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-10 text-center text-neutral-600">
                  {ct("table.empty")}
                </td>
              </tr>
            )}
            {profiles.map((p) => (
              <tr key={p.id} className="border-b border-neutral-200" data-testid="profile-row">
                <td className="px-3 py-3">
                  <p className="font-semibold">{p.name_en}</p>
                  <p className="text-sm text-neutral-600" lang="hi">
                    {p.name_hi}
                  </p>
                  {p.onboarding_step !== "done" && (
                    <Chip tone="held">{ct("table.onboarding", { step: p.onboarding_step })}</Chip>
                  )}
                </td>
                <td className="px-3 py-3">{p.constituency_en ?? "—"}</td>
                <td className="px-3 py-3">{p.pendingToday}</td>
                <td className="px-3 py-3">{p.held}</td>
                <td className="px-3 py-3 text-sm">
                  {p.lastActivity
                    ? formatDate(istDate(new Date(p.lastActivity)), "en")
                    : ct("table.never")}
                </td>
                <td className="px-3 py-3 text-right">
                  <Link
                    className="inline-flex min-h-12 items-center rounded-lg border border-neutral-400 px-4 font-medium"
                    href={
                      p.onboarding_step === "done"
                        ? `/console/profiles/${p.id}`
                        : `/console/profiles/${p.id}/onboarding`
                    }
                  >
                    {ct("table.open")}
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
