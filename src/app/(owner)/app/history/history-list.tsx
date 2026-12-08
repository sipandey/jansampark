"use client";
import Link from "next/link";
import { useState } from "react";
import { btnPrimary, btnSecondary, StatusChip } from "@/components/ui";
import { formatDate } from "@/lib/dates";
import { useT } from "@/lib/i18n/client";
import { ImageIcon } from "@/components/ui/icons";

interface Item {
  postId: string;
  status: string;
  localDate: string;
  occasion: { name_hi: string; name_en: string } | null;
  headline?: string | null;
  captionStart?: string | null;
  thumbUrl: string | null;
}

export default function HistoryList({
  profileId,
  status,
  initialItems,
  initialCursor,
}: {
  profileId: string;
  status: string | null;
  initialItems: Item[];
  initialCursor: string | null;
}) {
  const { t, locale } = useT();
  const [items, setItems] = useState(initialItems);
  const [cursor, setCursor] = useState(initialCursor);
  const [busy, setBusy] = useState(false);

  async function more() {
    if (!cursor) return;
    setBusy(true);
    try {
      const qs = new URLSearchParams({ cursor, ...(status ? { status } : {}) });
      const res = await fetch(`/api/profiles/${profileId}/history?${qs}`);
      if (res.ok) {
        const data = (await res.json()) as { items: Item[]; nextCursor: string | null };
        setItems((cur) => [...cur, ...data.items]);
        setCursor(data.nextCursor);
      }
    } finally {
      setBusy(false);
    }
  }

  if (!items.length)
    return (
      <div
        data-testid="history-empty"
        className="mt-6 flex flex-col items-center gap-3 rounded-2xl border border-dashed border-stone-300 p-6 text-center"
      >
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-stone-100 text-stone-500">
          <ImageIcon />
        </span>
        <h2 className="text-base font-bold">{t("history.emptyTitle")}</h2>
        <p className="text-sm text-stone-600">{t("history.emptyBody")}</p>
        <Link href="/app/new" className={btnPrimary}>
          {t("history.first")}
        </Link>
      </div>
    );
  const groups = new Map<string, Item[]>();
  for (const i of items) groups.set(i.localDate, [...(groups.get(i.localDate) ?? []), i]);

  return (
    <div data-testid="history">
      {[...groups].map(([date, rows]) => (
        <section key={date} className="mt-4">
          <h2 className="mb-2 text-base font-semibold text-stone-600">
            {formatDate(date, locale)}
          </h2>
          <ul className="flex flex-col gap-2">
            {rows.map((r) => (
              <li key={r.postId}>
                <Link
                  href={`/app/post/${r.postId}`}
                  className="flex min-h-16 items-center gap-3 rounded-2xl bg-white p-2.5 shadow-[0_1px_3px_rgba(26,28,43,0.08)] active:bg-stone-50"
                >
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-stone-200 text-stone-400">
                    {!r.thumbUrl && <ImageIcon />}
                    {r.thumbUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={r.thumbUrl}
                        alt=""
                        width={56}
                        height={56}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-base font-semibold">
                      {(locale === "hi" ? r.occasion?.name_hi : r.occasion?.name_en) ||
                        r.headline ||
                        t("history.untitled")}
                    </p>
                    {r.captionStart && (
                      <p className="truncate text-sm text-stone-700">{r.captionStart}</p>
                    )}
                    <p className="text-sm text-stone-600">
                      {formatDate(date, locale, { day: "numeric", month: "short" })}
                    </p>
                  </div>
                  <StatusChip status={r.status} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {cursor && (
        <button
          className={`${btnSecondary} mt-4 w-full`}
          onClick={() => void more()}
          disabled={busy}
        >
          {t("history.more")}
        </button>
      )}
    </div>
  );
}
