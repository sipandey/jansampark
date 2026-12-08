import Link from "next/link";
import { listHistory } from "@/core/posts";
import { signedUrls } from "@/core/storage";
import { createServiceClient } from "@/lib/db/service";
import { I18nProvider } from "@/lib/i18n/client";
import { getT } from "@/lib/i18n/server";
import { cn } from "@/lib/utils";
import { ScreenHeader, Note } from "@/components/ui/screen";
import type { MessageKey } from "@/lib/i18n";
import { loadOwnerContext } from "../context";
import HistoryList from "./history-list";

export const dynamic = "force-dynamic";
const FILTERS = [null, "approved", "draft", "shared", "skipped"] as const;

// Screen 8 — History (इतिहास): filter chips + list grouped by date.
export default async function HistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const ctx = await loadOwnerContext();
  const { locale, t } = await getT();
  if (!ctx?.profile) return <main className="p-6 text-lg">{t("history.empty")}</main>;
  const filter = FILTERS.find((f) => f === status) ?? null;
  const page = await listHistory(ctx.db, ctx.profile.id, { status: filter });
  const thumbs = await signedUrls(
    createServiceClient(),
    "posters",
    page.items.flatMap((i) => {
      const x = i.posterPaths?.square_thumb ?? i.posterPaths?.square_jpg;
      return x ? [x] : [];
    }),
  );
  const items = page.items.map((i) => ({
    ...i,
    thumbUrl: thumbs.get(i.posterPaths?.square_thumb ?? i.posterPaths?.square_jpg ?? "") ?? null,
  }));
  return (
    <I18nProvider locale={locale}>
      <main>
        <ScreenHeader
          kicker={t("history.kicker")}
          title={t("history.title")}
          help={t("history.help")}
        />
        <div className="px-4 pt-3">
          <nav className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2" aria-label="filter">
            {FILTERS.map((f) => (
              <Link
                key={f ?? "all"}
                href={f ? `/app/history?status=${f}` : "/app/history"}
                aria-current={filter === f ? "true" : undefined}
                className={cn(
                  "flex min-h-11 shrink-0 items-center rounded-full px-4 text-sm font-semibold",
                  filter === f
                    ? "bg-[var(--accent)] text-white"
                    : "bg-white text-stone-900 shadow-[0_1px_3px_rgba(26,28,43,0.08)]",
                )}
              >
                {t(`history.${f ?? "all"}` as MessageKey)}
              </Link>
            ))}
          </nav>
          <div className="mt-2">
            <Note>{t("history.instant")}</Note>
          </div>
          <HistoryList
            key={filter ?? "all"}
            profileId={ctx.profile.id}
            status={filter}
            initialItems={items}
            initialCursor={page.nextCursor}
          />
        </div>
      </main>
    </I18nProvider>
  );
}
