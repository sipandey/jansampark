import Link from "next/link";
import { redirect } from "next/navigation";
import { buildBrief } from "@/core/brief";
import { upcomingOccasions } from "@/core/custom/upcoming";
import { CheckCircleIcon, ChevronRightIcon, PlusIcon, SparkleIcon } from "@/components/ui/icons";
import { ListenPill } from "@/components/ui/screen";
import { btnSecondary } from "@/components/ui/styles";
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

// Screen 2 — Today (आज की पोस्ट): header, "N posts ready" banner, one card per post.
export default async function TodayPage() {
  const ctx = await loadOwnerContext();
  const { locale, t } = await getT();
  if (ctx && !ctx.profiles.length) redirect("/app/welcome"); // self-serve: first set up the profile
  if (!ctx?.profile) return <main className="p-6 text-lg">{t("brief.empty")}</main>;
  const { profile } = ctx;
  const date = istDate(new Date());
  const items = await buildBrief(ctx.db, profile.id, date);
  // Upcoming verified occasions are always shown (Stitch 03): the owner can make a post for one at any time.
  const upcoming = (await upcomingOccasions(createServiceClient(), profile.id, date)).slice(0, 3);
  const thumbs = await signedUrls(
    createServiceClient(),
    "posters",
    items.flatMap((i) => {
      const p = i.revision?.poster_paths as Record<string, string> | null;
      const path = p?.square_thumb ?? p?.square_jpg;
      return path ? [path] : [];
    }),
  );
  const name = locale === "hi" ? profile.name_hi : profile.name_en;
  const designation = [
    locale === "hi" ? profile.designation_hi : profile.designation_en,
    locale === "hi" ? profile.constituency_hi : profile.constituency_en,
  ]
    .filter(Boolean)
    .join(" – ");

  return (
    <I18nProvider locale={locale}>
      <main>
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/app/settings"
              aria-label={t("nav.profileTab")}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-[var(--accent)] bg-slate-100 text-lg font-bold"
            >
              {name.trim().charAt(0)}
            </Link>
            <div className="min-w-0">
              <span className="block text-xs text-slate-500">{t("home.hello")}</span>
              <h1 className="truncate text-lg font-bold leading-tight">{name}</h1>
              {designation && <p className="truncate text-xs text-slate-600">{designation}</p>}
            </div>
          </div>
          <ListenPill text={t("home.help")} />
        </header>
        <p className="px-4 pt-3 text-sm text-slate-600">
          {t("app.today")} ·{" "}
          {formatDate(date, locale, {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
          })}
        </p>
        <InstallBanner />

        <section className="px-4 pt-3">
          <Link
            href="/app/new"
            data-testid="new-post"
            className="flex min-h-16 items-center justify-between gap-3 rounded-2xl bg-[var(--accent)] p-4 text-white shadow-md active:opacity-95"
          >
            <span className="flex items-center gap-3.5">
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/10">
                <PlusIcon />
              </span>
              <span>
                <span className="block text-lg font-bold leading-tight">
                  {t("home.newPostTitle")}
                </span>
                <span className="block text-sm text-slate-300">{t("home.newPostHint")}</span>
              </span>
            </span>
            <ChevronRightIcon size={24} />
          </Link>
        </section>

        <section className="mt-6 px-4">
          <h2 className="text-base font-bold">{t("home.recent")}</h2>
          {items.length > 0 ? (
            <p
              data-testid="brief-banner"
              className="mt-2 rounded-xl bg-slate-100 px-4 py-3 text-base font-semibold"
            >
              {t("brief.ready", { n: items.length })}
            </p>
          ) : (
            <div
              className="mt-2 rounded-2xl border-2 border-dashed border-slate-300 p-5"
              data-testid="brief-empty"
            >
              <p className="text-lg font-semibold">{t("brief.empty")}</p>
              <p className="mt-1 text-slate-600">{t("brief.emptyHint")}</p>
            </div>
          )}
          <ul className="mt-3 flex flex-col gap-3">
            {items.map((i) => {
              const p = i.revision?.poster_paths as Record<string, string> | null;
              const thumb = thumbs.get(p?.square_thumb ?? p?.square_jpg ?? "");
              return (
                <li key={i.postId}>
                  <Link
                    href={`/app/post/${i.postId}`}
                    data-testid="post-card"
                    className="flex min-h-24 items-center gap-3 rounded-2xl border-2 border-slate-300 p-3 active:bg-slate-50"
                  >
                    <div className="h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-slate-200">
                      {thumb ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={thumb}
                          alt=""
                          width={96}
                          height={96}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-xs text-slate-500">
                          {t("post.notReady")}
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-base font-semibold leading-snug">
                        {locale === "hi"
                          ? `${i.occasion?.name_hi ?? ""} (${i.occasion?.name_en ?? ""})`
                          : (i.occasion?.name_en ?? "")}
                      </p>
                      <div className="mt-2">
                        <StatusChip status={i.status} />
                      </div>
                    </div>
                    <span className="text-slate-400">
                      <ChevronRightIcon size={24} />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        {upcoming.length > 0 && (
          <section className="mt-6 px-4">
            <h2 className="flex items-center gap-1.5 text-base font-bold">
              <span className="text-[var(--amber)]">
                <CheckCircleIcon size={20} />
              </span>
              {t("home.verified")}
            </h2>
            <ul className="mt-3 flex flex-col gap-3">
              {upcoming.map((o) => (
                <li key={o.id} className="rounded-2xl border-2 border-slate-300 bg-slate-50 p-4">
                  <p className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800">
                    <CheckCircleIcon size={14} />
                    {t("home.verifiedBadge")} ·{" "}
                    {formatDate(o.observed_on, locale, { day: "numeric", month: "short" })}
                  </p>
                  <h3 className="mt-1 text-lg font-bold leading-snug">
                    {locale === "hi" ? o.name_hi : o.name_en}
                  </h3>
                  <Link
                    href={`/app/new?occasion=${o.id}`}
                    className={cn(
                      btnSecondary,
                      "mt-3 w-full border-[var(--accent)] text-[var(--accent)]",
                    )}
                  >
                    <SparkleIcon />
                    {t("home.makeThis")}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="mt-6 flex flex-col gap-3 px-4 pb-6">
          <Link href="/app/recap/new" className={btnSecondary}>
            {t("brief.recap")}
          </Link>
        </div>
      </main>
    </I18nProvider>
  );
}
