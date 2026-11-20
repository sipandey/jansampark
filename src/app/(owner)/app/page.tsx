import Link from "next/link";
import { redirect } from "next/navigation";
import { buildBrief } from "@/core/brief";
import { upcomingOccasions } from "@/core/custom/upcoming";
import { PlusIcon } from "@/components/ui/icons";
import { btnPrimary, btnSecondary } from "@/components/ui/styles";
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
  // The empty day is not a dead end: show what is coming and let the owner make a post now.
  const upcoming = items.length
    ? []
    : (await upcomingOccasions(createServiceClient(), profile.id, date)).slice(0, 3);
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
        <header className="px-4 pb-3 pt-6">
          <h1 className="text-2xl font-bold text-[var(--accent)]">{t("app.today")}</h1>
          <p className="mt-2 text-lg font-semibold">{name}</p>
          <p className="text-base text-neutral-700">{designation}</p>
          <p className="mt-1 text-sm text-neutral-600">
            {formatDate(date, locale, {
              weekday: "long",
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
          </p>
        </header>
        <InstallBanner />
        {items.length > 0 ? (
          <p
            data-testid="brief-banner"
            className="mx-4 mb-3 rounded-xl bg-neutral-100 px-4 py-3 text-base font-semibold"
          >
            {t("brief.ready", { n: items.length })}
          </p>
        ) : (
          <div className="px-4 py-6" data-testid="brief-empty">
            <p className="text-xl font-semibold">{t("brief.empty")}</p>
            <p className="mt-1 text-neutral-600">{t("brief.emptyHint")}</p>
            {upcoming.length > 0 && (
              <section className="mt-5">
                <h2 className="text-base font-semibold text-neutral-700">{t("brief.upcoming")}</h2>
                <ul className="mt-2 flex flex-col gap-2">
                  {upcoming.map((o) => (
                    <li key={o.id}>
                      <Link
                        href={`/app/new?occasion=${o.id}`}
                        className="flex min-h-14 items-center gap-3 rounded-xl border border-neutral-300 px-4 active:bg-neutral-50"
                      >
                        <span className="flex-1 font-medium">
                          {locale === "hi" ? o.name_hi : o.name_en}
                        </span>
                        <span className="text-sm text-neutral-600">
                          {formatDate(o.observed_on, locale, { day: "numeric", month: "short" })}
                        </span>
                        <span className="text-sm font-semibold text-[var(--accent)]">
                          {t("brief.makeNow")}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
        <ul className="flex flex-col gap-3 px-4">
          {items.map((i) => {
            const p = i.revision?.poster_paths as Record<string, string> | null;
            const thumb = thumbs.get(p?.square_thumb ?? p?.square_jpg ?? "");
            return (
              <li key={i.postId}>
                <Link
                  href={`/app/post/${i.postId}`}
                  data-testid="post-card"
                  className="flex min-h-24 items-center gap-3 rounded-xl border border-neutral-300 p-3 active:bg-neutral-50"
                >
                  <div className="h-24 w-24 shrink-0 overflow-hidden rounded-lg bg-neutral-200">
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
                      <div className="flex h-full items-center justify-center text-xs text-neutral-500">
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
                  <span aria-hidden="true" className="text-2xl text-neutral-400">
                    ›
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
        <div className="mt-6 flex flex-col gap-3 px-4 pb-6">
          <Link
            href="/app/new"
            data-testid="new-post"
            className={cn(btnPrimary, "min-h-14 gap-2 text-lg")}
          >
            <PlusIcon />
            {t("brief.newPost")}
          </Link>
          <Link href="/app/recap/new" className={cn(btnSecondary, "min-h-12")}>
            {t("brief.recap")}
          </Link>
        </div>
      </main>
    </I18nProvider>
  );
}
