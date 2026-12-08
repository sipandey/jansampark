import Link from "next/link";
import { redirect } from "next/navigation";
import { buildBrief, type BriefItem } from "@/core/brief";
import { upcomingOccasions } from "@/core/custom/upcoming";
import {
  CheckCircleIcon,
  ChevronRightIcon,
  ImageIcon,
  PlusIcon,
  RecapIcon,
} from "@/components/ui/icons";
import { ListenPill } from "@/components/ui/screen";
import { btnPrimary, surface } from "@/components/ui/styles";
import { cn } from "@/lib/utils";
import { signedUrls } from "@/core/storage";
import { InstallBanner } from "@/components/pwa/banners";
import { StatusChip } from "@/components/ui";
import { istDate } from "@/lib/clock";
import { formatDate } from "@/lib/dates";
import { createServiceClient } from "@/lib/db/service";
import { I18nProvider } from "@/lib/i18n/client";
import { getT } from "@/lib/i18n/server";
import { loadOwnerContext } from "./context";

export const dynamic = "force-dynamic";

type Paths = Record<string, string> | null;
const posterPaths = (i: BriefItem) => i.revision?.poster_paths as Paths;

/** Posts still waiting on the owner: only drafts. Everything else in the brief is done for today. */
const WAITING = new Set(["draft"]);

// Screen 2 — Today (आज की पोस्ट), D-035: the drafts waiting for approval lead; new post, recap and photos follow.
// Buttons here only navigate: approval happens on the post screen, against the exact revision shown there.
export default async function TodayPage() {
  const ctx = await loadOwnerContext();
  const { locale, t } = await getT();
  if (ctx && !ctx.profiles.length) redirect("/app/welcome"); // self-serve: first set up the profile
  if (!ctx?.profile) return <main className="p-6 text-lg">{t("brief.empty")}</main>;
  const { profile } = ctx;
  const date = istDate(new Date());
  const items = await buildBrief(ctx.db, profile.id, date);
  const waiting = items.filter((i) => WAITING.has(i.status));
  const done = items.filter((i) => !WAITING.has(i.status));
  const hero = waiting[0];
  // Upcoming verified occasions are always shown: the owner can make a post for one at any time.
  // Occasions that already have a post today are left out: their draft is in the list above.
  const posted = new Set(items.flatMap((i) => (i.occasion ? [i.occasion.id] : [])));
  const upcoming = (await upcomingOccasions(createServiceClient(), profile.id, date))
    .filter((o) => !posted.has(o.id))
    .slice(0, 3);
  // The large preview also uses the 360 px list thumbnail: docs/08's LCP budget on slow 4G matters more than
  // full sharpness here, and the post screen loads the full poster.
  const thumbPath = (i: BriefItem) => posterPaths(i)?.square_thumb ?? posterPaths(i)?.square_jpg;
  const heroPath = hero ? thumbPath(hero) : undefined;
  const urls = await signedUrls(
    createServiceClient(),
    "posters",
    items.flatMap((i) => {
      const p = thumbPath(i);
      return p ? [p] : [];
    }),
  );
  const name = locale === "hi" ? profile.name_hi : profile.name_en;
  const area = locale === "hi" ? profile.constituency_hi : profile.constituency_en;
  const today = formatDate(date, locale, { weekday: "long", day: "numeric", month: "long" });
  const title = (i: BriefItem) =>
    (locale === "hi" ? i.occasion?.name_hi : i.occasion?.name_en) ?? i.revision?.headline ?? "";
  // The other language's name as a quiet second line instead of "(…)" after the title.
  const subtitle = (i: BriefItem) =>
    locale === "hi" && i.occasion?.name_en && i.occasion.name_en !== i.occasion.name_hi
      ? i.occasion.name_en
      : null;

  return (
    <I18nProvider locale={locale}>
      <main>
        <header className="flex items-center justify-between gap-3 px-4 pb-3 pt-4">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/app/settings"
              aria-label={t("nav.profileTab")}
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-xl font-bold text-white"
            >
              {name.trim().charAt(0)}
            </Link>
            <div className="min-w-0">
              <h1 className="truncate text-xl font-bold leading-tight">
                {t("home.hello")} {name}
              </h1>
              <p className="truncate text-sm text-[var(--muted)]">
                {[today, area].filter(Boolean).join(" · ")}
              </p>
            </div>
          </div>
          <ListenPill text={t("home.help")} />
        </header>

        <InstallBanner />

        {items.length > 0 ? (
          <section data-testid="brief-banner" className={cn(surface, "mx-4 mt-1 p-4")}>
            {waiting.length > 0 ? (
              <>
                <p className="text-sm font-semibold text-[var(--muted)]">
                  {t("home.progressLabel")}
                </p>
                <p className="text-2xl font-bold leading-tight">
                  {done.length
                    ? t("home.progress", { done: done.length, total: items.length })
                    : t("brief.ready", { n: items.length })}
                </p>
                <div
                  className="mt-3 grid gap-1.5"
                  style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
                  aria-hidden="true"
                >
                  {[...done, ...waiting].map((i, n) => (
                    <span
                      key={i.postId}
                      className={cn(
                        "h-2 rounded-full",
                        n < done.length ? "bg-green-700" : "bg-[var(--amber)]",
                      )}
                    />
                  ))}
                </div>
                <p className="mt-2.5 text-[15px] text-stone-600">
                  {t("home.waitingHint", { n: waiting.length })}
                </p>
              </>
            ) : (
              <div className="flex items-center gap-3.5">
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-green-100 text-green-800">
                  <CheckCircleIcon size={30} />
                </span>
                <div>
                  <p className="text-2xl font-bold leading-tight">{t("home.allDone")}</p>
                  <p className="mt-1 text-[15px] text-stone-600">{t("home.allDoneHint")}</p>
                </div>
              </div>
            )}
          </section>
        ) : (
          <section
            className="mx-4 mt-1 rounded-2xl border-2 border-dashed border-stone-300 p-5"
            data-testid="brief-empty"
          >
            <p className="text-lg font-semibold">{t("brief.empty")}</p>
            <p className="mt-1 text-stone-600">{t("brief.emptyHint")}</p>
          </section>
        )}

        {hero && (
          <section className="mt-6 px-4">
            <h2 className="text-lg font-bold">{t("home.waiting")}</h2>
            <ul className="mt-3 flex flex-col gap-3">
              <li className={cn(surface, "overflow-hidden")}>
                <Link href={`/app/post/${hero.postId}`} data-testid="post-card" className="block">
                  <div className="aspect-square w-full bg-[var(--soft)]">
                    {heroPath && urls.get(heroPath) ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={urls.get(heroPath)}
                        alt={t("home.posterAlt", { name: title(hero) })}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-[var(--on-soft)]">
                        {t("post.notReady")}
                      </div>
                    )}
                  </div>
                  <div className="flex items-start justify-between gap-2 px-4 pt-3.5">
                    <div className="min-w-0">
                      <p className="text-lg font-bold leading-snug">{title(hero)}</p>
                      {subtitle(hero) && (
                        <p className="text-sm text-[var(--muted)]">{subtitle(hero)}</p>
                      )}
                    </div>
                    <StatusChip status={hero.status} />
                  </div>
                </Link>
                <div className="p-4 pt-3">
                  <Link
                    href={`/app/post/${hero.postId}`}
                    className={cn(btnPrimary, "w-full text-[17px]")}
                  >
                    {t("home.reviewApprove")}
                  </Link>
                </div>
              </li>
              {waiting.slice(1).map((i) => (
                <PostRow
                  key={i.postId}
                  item={i}
                  thumb={urls.get(thumbPath(i) ?? "")}
                  title={title(i)}
                  subtitle={subtitle(i)}
                  action={t("home.view")}
                />
              ))}
            </ul>
          </section>
        )}

        {done.length > 0 && (
          <section className="mt-6 px-4">
            <h2 className="text-lg font-bold">{t("home.done")}</h2>
            <ul className="mt-3 flex flex-col gap-3">
              {done.map((i) => (
                <PostRow
                  key={i.postId}
                  item={i}
                  thumb={urls.get(thumbPath(i) ?? "")}
                  title={title(i)}
                  subtitle={subtitle(i)}
                  action={i.status === "approved" ? t("home.share") : t("home.shareAgain")}
                  outlined={i.status === "approved"}
                />
              ))}
            </ul>
          </section>
        )}

        <section className="mt-6 px-4">
          <h2 className="text-lg font-bold">{t("home.more")}</h2>
          <div className="mt-3 grid grid-cols-3 gap-2.5">
            <Link
              href="/app/new"
              data-testid="new-post"
              className="flex min-h-26 flex-col items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] px-2 text-center text-[15px] font-semibold text-white active:opacity-90"
            >
              <PlusIcon />
              {t("home.quickNew")}
            </Link>
            <Link
              href="/app/recap/new"
              className={cn(
                surface,
                "flex min-h-26 flex-col items-center justify-center gap-2 px-2 text-center text-[15px] font-semibold active:bg-stone-50",
              )}
            >
              <RecapIcon />
              {t("brief.recap")}
            </Link>
            <Link
              href="/app/photos"
              className={cn(
                surface,
                "flex min-h-26 flex-col items-center justify-center gap-2 px-2 text-center text-[15px] font-semibold active:bg-stone-50",
              )}
            >
              <ImageIcon />
              {t("home.quickPhoto")}
            </Link>
          </div>
        </section>

        {upcoming.length > 0 && (
          <section className="mt-6 px-4 pb-6">
            <h2 className="text-lg font-bold">{t("home.upcoming")}</h2>
            <ul className={cn(surface, "mt-3 divide-y divide-[#efece5]")}>
              {upcoming.map((o) => (
                <li key={o.id} className="flex items-center gap-3 p-3">
                  <div className="flex h-14 w-13 shrink-0 flex-col items-center justify-center rounded-xl bg-[var(--soft)] text-[var(--on-soft)]">
                    <span className="text-xl font-bold leading-none">
                      {formatDate(o.observed_on, locale, { day: "numeric" })}
                    </span>
                    <span className="text-xs">
                      {formatDate(o.observed_on, locale, { month: "short" })}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[17px] font-semibold leading-snug">
                      {locale === "hi" ? o.name_hi : o.name_en}
                    </p>
                    <p className="inline-flex items-center gap-1 text-[13px] font-semibold text-green-800">
                      <CheckCircleIcon size={14} />
                      {t("home.verifiedBadge")}
                    </p>
                  </div>
                  <Link
                    href={`/app/new?occasion=${o.id}`}
                    className="inline-flex min-h-11 items-center rounded-xl bg-[var(--accent-soft)] px-4 text-[15px] font-semibold text-[var(--accent)]"
                  >
                    {t("home.make")}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </I18nProvider>
  );
}

/** Compact post row: thumbnail, name, status, and the next step as a button-styled label. */
function PostRow({
  item,
  thumb,
  title,
  subtitle,
  action,
  outlined,
}: {
  item: BriefItem;
  thumb: string | undefined;
  title: string;
  subtitle: string | null;
  action: string;
  outlined?: boolean;
}) {
  return (
    <li>
      <Link
        href={`/app/post/${item.postId}`}
        data-testid="post-card"
        className={cn(surface, "flex items-center gap-3 p-3 active:bg-stone-50")}
      >
        <div className="h-18 w-18 shrink-0 overflow-hidden rounded-xl bg-[var(--accent-soft)]">
          {thumb && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumb} alt="" width={72} height={72} className="h-full w-full object-cover" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[17px] font-bold leading-snug">{title}</p>
          {subtitle && <p className="truncate text-sm text-[var(--muted)]">{subtitle}</p>}
          <div className="mt-1">
            <StatusChip status={item.status} />
          </div>
        </div>
        <span
          className={cn(
            "inline-flex min-h-11 shrink-0 items-center gap-0.5 rounded-xl px-3 text-[15px] font-semibold text-[var(--accent)]",
            outlined && "border-2 border-[var(--accent)]",
          )}
        >
          {action}
          {!outlined && <ChevronRightIcon size={18} />}
        </span>
      </Link>
    </li>
  );
}
