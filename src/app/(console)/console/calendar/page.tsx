import { redirect } from "next/navigation";
import { sourcesOf, type OccasionRow } from "@/core/calendar/types";
import { addDays, istDate } from "@/lib/clock";
import { createCookieClient, sessionUser } from "@/lib/db/server";
import { t } from "@/lib/i18n";
import OccasionActions from "./occasion-actions";

export const dynamic = "force-dynamic";

const STAFF = ["org_admin", "support", "editor"];
const REVIEWERS = ["org_admin", "support"];

function scopeLabel(o: OccasionRow) {
  const parts = [...(o.scope_state_codes ?? []), ...(o.scope_region_ids ?? [])];
  return parts.length ? parts.join(", ") : t("cal.all");
}

function Table({ rows, canReview }: { rows: OccasionRow[]; canReview: boolean }) {
  if (!rows.length) return <p className="py-4 text-neutral-600">{t("cal.none")}</p>;
  const th = "border-b border-neutral-300 px-3 py-2 text-left text-sm font-semibold";
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[56rem] border-collapse text-base">
        <thead>
          <tr>
            {(["name", "date", "scope", "category", "status", "sources", "actions"] as const).map(
              (c) => (
                <th key={c} className={th}>
                  {t(`cal.col.${c}`)}
                </th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((o) => {
            const sources = sourcesOf(o);
            return (
              <tr key={o.id} className={`align-top ${o.status === "held" ? "bg-orange-50" : ""}`}>
                <td className="border-b border-neutral-200 px-3 py-2">
                  <div className="font-medium">{o.name_hi}</div>
                  <div className="text-sm text-neutral-600">{o.name_en}</div>
                </td>
                <td className="border-b border-neutral-200 px-3 py-2 whitespace-nowrap">
                  {o.observed_on}
                </td>
                <td className="border-b border-neutral-200 px-3 py-2">{scopeLabel(o)}</td>
                <td className="border-b border-neutral-200 px-3 py-2">{o.category}</td>
                <td className="border-b border-neutral-200 px-3 py-2">
                  <span className="rounded-full bg-neutral-100 px-2 py-1 text-sm">{o.status}</span>
                  {o.hold_reason && (
                    <div className="mt-1 text-sm text-[var(--accent)]">{o.hold_reason}</div>
                  )}
                </td>
                <td className="border-b border-neutral-200 px-3 py-2 text-sm">
                  {sources.map((s, i) => (
                    <div key={i}>
                      {s.url ? (
                        <a
                          className="text-blue-700 underline"
                          href={s.url}
                          target="_blank"
                          rel="noreferrer noopener"
                        >
                          {s.name}
                        </a>
                      ) : (
                        s.name
                      )}
                    </div>
                  ))}
                </td>
                <td className="border-b border-neutral-200 px-3 py-2">
                  {canReview && o.status !== "retired" ? (
                    <OccasionActions id={o.id} status={o.status} sources={sources} />
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default async function CalendarPage() {
  const db = await createCookieClient();
  const { data: auth } = await sessionUser();
  if (!auth.user) redirect("/login");

  const { data: memberships } = await db
    .from("org_members")
    .select("role")
    .eq("user_id", auth.user.id);
  const roles = (memberships ?? []).map((m) => m.role as string);
  if (!roles.some((r) => STAFF.includes(r))) {
    return <main className="p-8 text-lg">{t("cal.forbidden")}</main>;
  }
  const canReview = roles.some((r) => REVIEWERS.includes(r));

  const today = istDate(new Date());
  const [held, upcoming] = await Promise.all([
    db.from("occasions").select("*").eq("status", "held").order("observed_on"),
    db
      .from("occasions")
      .select("*")
      .neq("status", "held")
      .neq("status", "retired")
      .gte("observed_on", today)
      .lte("observed_on", addDays(today, 120))
      .order("observed_on"),
  ]);

  return (
    <main className="mx-auto max-w-6xl p-6">
      <h1 className="mb-6 text-2xl font-bold text-[var(--accent)]">{t("cal.title")}</h1>
      <section className="mb-10">
        <h2 className="mb-2 text-xl font-semibold">
          {t("cal.held")} ({held.data?.length ?? 0})
        </h2>
        <Table rows={held.data ?? []} canReview={canReview} />
      </section>
      <section>
        <h2 className="mb-2 text-xl font-semibold">{t("cal.upcoming")}</h2>
        <Table rows={upcoming.data ?? []} canReview={canReview} />
      </section>
    </main>
  );
}
