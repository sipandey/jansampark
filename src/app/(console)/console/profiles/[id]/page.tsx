import { ownerEmails } from "@/core/profiles/owner";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { buildBrief } from "@/core/brief";
import { scopeMatches } from "@/core/calendar/match";
import { listHistory } from "@/core/posts";
import { thumbPath } from "@/core/photos/ingest";
import { loadMembers } from "@/core/profiles/users";
import { signedUrls } from "@/core/storage";
import {
  ApproveOnBehalf,
  CalendarOverrides,
  MembersPanel,
  OwnerAccess,
  SettingsForm,
} from "@/components/console/panels";
import { PhotoLibrary } from "@/components/console/photo-library";
import { Chip } from "@/components/console/ui";
import { addDays, istDate } from "@/lib/clock";
import { formatDate } from "@/lib/dates";
import { createCookieClient, sessionUser } from "@/lib/db/server";
import { createServiceClient } from "@/lib/db/service";
import { ct, type ConsoleKey } from "@/lib/i18n/console";
import { cn } from "@/lib/utils";
import { loadRegions, publicSupabase } from "../../data";

export const dynamic = "force-dynamic";
const TABS = ["today", "history", "photos", "calendar", "settings", "members"] as const;

// Screen 12 — Profile detail: header, tabs, and the Today grid with "Approve on behalf".
export default async function ProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { id } = await params;
  const { tab: tabParam } = await searchParams;
  const tab = TABS.find((t) => t === tabParam) ?? "today";
  const db = await createCookieClient();
  const svc = createServiceClient();
  const { data: p } = await db.from("profiles").select("*").eq("id", id).maybeSingle();
  if (!p) notFound();
  if (p.onboarding_step !== "done") redirect(`/console/profiles/${id}/onboarding`);
  const today = istDate(new Date());
  const { data: auth } = await sessionUser();
  const user = auth.user;
  if (!user) redirect("/login"); // the layout redirects too, but pages render in parallel with it
  const { data: orgRoles } = await db.from("org_members").select("role").eq("user_id", user.id);
  const isAdmin = (orgRoles ?? []).some((r) => r.role === "org_admin");

  const { data: headPhoto } = await db
    .from("photos")
    .select("storage_path")
    .eq("profile_id", id)
    .eq("status", "approved")
    .order("quality", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  const headUrl = headPhoto
    ? (await signedUrls(svc, "photos", [thumbPath(headPhoto.storage_path)])).get(
        thumbPath(headPhoto.storage_path),
      )
    : null;
  const { url, key } = publicSupabase();

  return (
    <main className="p-4 md:p-8">
      <header className="flex items-start justify-between gap-6">
        <div className="flex items-center gap-5">
          <div className="h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-neutral-200">
            {headUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={headUrl} alt="" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full items-center justify-center text-center text-xs text-neutral-600">
                {ct("profile.leaderPhoto")}
              </div>
            )}
          </div>
          <div>
            <h1 className="text-2xl font-bold">
              {p.name_en}{" "}
              <span className="text-neutral-600" lang="hi">
                · {p.name_hi}
              </span>
            </h1>
            <p className="text-base text-neutral-700">
              {[p.designation_en, p.constituency_en].filter(Boolean).join(" – ")}
            </p>
            {!p.active && <Chip tone="held">inactive</Chip>}
          </div>
        </div>
        <OwnerAccess profileId={id} emails={await ownerEmails(createServiceClient(), id)} />
      </header>

      <nav className="mt-6 flex gap-1 border-b border-neutral-300" aria-label="profile tabs">
        {TABS.map((t) => (
          <Link
            key={t}
            href={`/console/profiles/${id}?tab=${t}`}
            aria-current={t === tab ? "page" : undefined}
            className={cn(
              "flex min-h-12 items-center px-5 text-base font-medium",
              t === tab
                ? "border-b-4 border-[var(--accent)] font-bold text-[var(--accent)]"
                : "text-neutral-700",
            )}
          >
            {ct(`tab.${t}` as ConsoleKey)}
          </Link>
        ))}
      </nav>

      <div className="mt-6">
        {tab === "today" && <TodayTab profileId={id} today={today} />}
        {tab === "history" && <HistoryTab profileId={id} />}
        {tab === "photos" && <PhotoLibrary profileId={id} supabaseUrl={url} supabaseKey={key} />}
        {tab === "calendar" && (
          <CalendarTab
            profileId={id}
            today={today}
            regionIds={p.region_ids}
            categories={p.occasion_categories}
          />
        )}
        {tab === "settings" && (
          <SettingsForm
            profileId={id}
            canAdmin={isAdmin}
            active={p.active}
            budget={p.ai_budget_paise}
            regionOptions={await loadRegions()}
            basics={{
              name_hi: p.name_hi,
              name_en: p.name_en,
              designation_hi: p.designation_hi ?? "",
              designation_en: p.designation_en ?? "",
              constituency_hi: p.constituency_hi ?? "",
              constituency_en: p.constituency_en ?? "",
              primary_lang: p.primary_lang,
              brief_time: p.brief_time.slice(0, 5),
            }}
            regions={{
              region_ids: p.region_ids,
              occasion_categories: p.occasion_categories,
              election_mode_from: p.election_mode_from ?? "",
              election_mode_to: p.election_mode_to ?? "",
            }}
          />
        )}
        {tab === "members" && (
          <MembersPanel
            profileId={id}
            canAdmin={isAdmin}
            initial={await loadMembers(db, svc, id)}
          />
        )}
      </div>
    </main>
  );
}

async function TodayTab({ profileId, today }: { profileId: string; today: string }) {
  const db = await createCookieClient();
  const svc = createServiceClient();
  const items = (await buildBrief(db, profileId, today)).filter((i) => i.revision);
  const thumbs = await signedUrls(
    svc,
    "posters",
    items.flatMap((i) => {
      const pp = i.revision!.poster_paths as Record<string, string> | null;
      const t = pp?.square_thumb ?? pp?.square_jpg;
      return t ? [t] : [];
    }),
  );
  const { data: events } = items.length
    ? await svc
        .from("compliance_events")
        .select("revision_id, details, id")
        .in(
          "revision_id",
          items.map((i) => i.revision!.id),
        )
        .eq("event", "ai_check")
        .order("id", { ascending: false })
    : { data: [] };
  const flagsOf = new Map<string, number>();
  for (const e of events ?? [])
    if (!flagsOf.has(e.revision_id))
      flagsOf.set(e.revision_id, ((e.details as { flags?: unknown[] } | null)?.flags ?? []).length);
  const { data: canApprove } = await db.rpc("can_approve", { p_profile: profileId });

  if (!items.length)
    return (
      <p className="py-12 text-center text-neutral-600" data-testid="today-empty">
        {ct("today.empty")}
      </p>
    );
  return (
    <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4" data-testid="today-grid">
      {items.map((i) => {
        const r = i.revision!;
        const pp = r.poster_paths as Record<string, string> | null;
        const thumb = thumbs.get(pp?.square_thumb ?? pp?.square_jpg ?? "");
        const flags = flagsOf.get(r.id) ?? 0;
        return (
          <li
            key={i.postId}
            data-testid="draft-card"
            className="overflow-hidden rounded-xl border border-neutral-300"
          >
            <Link
              href={`/console/posts/${i.postId}`}
              className="block aspect-square bg-neutral-200"
            >
              {thumb ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumb} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-neutral-600">
                  {ct("today.notReady")}
                </div>
              )}
            </Link>
            <div className="flex flex-col gap-3 p-4">
              <p className="font-semibold leading-snug">{i.occasion?.name_en ?? ""}</p>
              <div className="flex items-center justify-between">
                <Chip tone={i.status}>{ct(`common.status.${i.status}` as ConsoleKey)}</Chip>
                {flags > 0 && (
                  <span
                    title={ct("today.flags", { n: flags })}
                    aria-label={ct("today.flags", { n: flags })}
                    className="rounded-full bg-yellow-200 px-3 py-1 text-sm font-semibold text-yellow-950"
                    data-testid="flag"
                  >
                    ⚑ {flags}
                  </span>
                )}
              </div>
              {i.status === "draft" && (
                <ApproveOnBehalf
                  revisionId={r.id}
                  disabled={!canApprove || r.render_status !== "done"}
                />
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

async function HistoryTab({ profileId }: { profileId: string }) {
  const db = await createCookieClient();
  const page = await listHistory(db, profileId, { limit: 50 });
  if (!page.items.length) return <p className="py-12 text-center text-neutral-600">—</p>;
  return (
    <div className="overflow-x-auto">
      <table
        className="min-w-[40rem] w-full max-w-4xl border-collapse text-left"
        data-testid="history-table"
      >
        <tbody>
          {page.items.map((i) => (
            <tr key={i.postId} className="border-b border-neutral-200">
              <td className="py-3 pr-4 text-sm text-neutral-600">
                {formatDate(i.localDate, "en")}
              </td>
              <td className="py-3 pr-4 font-medium">{i.occasion?.name_en ?? "—"}</td>
              <td className="py-3 pr-4">
                <Chip tone={i.status}>{ct(`common.status.${i.status}` as ConsoleKey)}</Chip>
              </td>
              <td className="py-3 text-right">
                <Link className="underline" href={`/console/posts/${i.postId}`}>
                  {ct("table.open")}
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

async function CalendarTab({
  profileId,
  today,
  regionIds,
  categories,
}: {
  profileId: string;
  today: string;
  regionIds: string[];
  categories: string[];
}) {
  const db = await createCookieClient();
  const svc = createServiceClient();
  const [{ data: occasions }, { data: overrides }, { data: regions }] = await Promise.all([
    db
      .from("occasions")
      .select("*")
      .eq("status", "verified")
      .gte("observed_on", today)
      .lte("observed_on", addDays(today, 60))
      .order("observed_on"),
    db
      .from("profile_occasion_overrides")
      .select("occasion_id, include")
      .eq("profile_id", profileId),
    svc.from("regions").select("id, state_code").in("id", regionIds),
  ]);
  const states = [...new Set((regions ?? []).map((r) => r.state_code))];
  const ov = new Map((overrides ?? []).map((o) => [o.occasion_id, o.include]));
  const rows = (occasions ?? []).map((o) => ({
    id: o.id,
    name: o.name_en,
    date: o.observed_on,
    category: o.category,
    matches:
      categories.includes(o.category) &&
      scopeMatches(o, {
        region_ids: regionIds,
        state_codes: states,
        occasion_categories: categories,
      }),
    value: (ov.has(o.id) ? (ov.get(o.id) ? "include" : "exclude") : "auto") as
      "auto" | "include" | "exclude",
  }));
  return <CalendarOverrides profileId={profileId} rows={rows} />;
}
