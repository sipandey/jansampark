import Link from "next/link";
import { listHistory } from "@/core/posts";
import { signedUrls } from "@/core/storage";
import { createServiceClient } from "@/lib/db/service";
import { I18nProvider } from "@/lib/i18n/client";
import { getT } from "@/lib/i18n/server";
import { cn } from "@/lib/utils";
import type { MessageKey } from "@/lib/i18n";
import { loadOwnerContext } from "../context";
import HistoryList from "./history-list";

export const dynamic = "force-dynamic";
const FILTERS = [null, "approved", "shared", "skipped"] as const;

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
      <main className="px-4 pt-6">
        <h1 className="text-2xl font-bold text-[var(--accent)]">{t("history.title")}</h1>
        <nav className="mt-4 flex gap-2 overflow-x-auto pb-2" aria-label="filter">
          {FILTERS.map((f) => (
            <Link
              key={f ?? "all"}
              href={f ? `/app/history?status=${f}` : "/app/history"}
              aria-current={filter === f ? "true" : undefined}
              className={cn(
                "flex min-h-12 shrink-0 items-center rounded-full border px-4 text-base font-medium",
                filter === f
                  ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                  : "border-neutral-400",
              )}
            >
              {t(`history.${f ?? "all"}` as MessageKey)}
            </Link>
          ))}
        </nav>
        <HistoryList
          key={filter ?? "all"}
          profileId={ctx.profile.id}
          status={filter}
          initialItems={items}
          initialCursor={page.nextCursor}
        />
      </main>
    </I18nProvider>
  );
}
