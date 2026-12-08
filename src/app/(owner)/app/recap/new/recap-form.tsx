"use client";
import Link from "next/link";
import { useState } from "react";
import { btnPrimary, btnSecondary } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

interface Result {
  status: string;
  postId?: string;
  pressNote?: string | null;
}

export default function RecapForm({
  profileId,
  photos,
}: {
  profileId: string;
  photos: { id: string; url: string | null }[];
}) {
  const { t } = useT();
  const [picked, setPicked] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [state, setState] = useState<"form" | "working" | "done" | "waiting" | "failed">("form");
  const [result, setResult] = useState<Result | null>(null);
  const [copied, setCopied] = useState(false);

  const toggle = (id: string) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < 30 ? [...p, id] : p));

  async function submit() {
    setState("working");
    const res = await fetch(`/api/profiles/${profileId}/recaps`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ photoIds: picked, title: title.trim() || undefined }),
    }).catch(() => null);
    if (!res?.ok) return void setState("failed");
    const { recapId } = (await res.json()) as { recapId: string };
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      const r = await fetch(`/api/recaps/${recapId}`).catch(() => null);
      if (!r?.ok) continue;
      const d = (await r.json()) as Result;
      if (d.postId) {
        setResult(d);
        return void setState("done");
      }
      if (d.status === "waiting_photos") return void setState("waiting");
      if (d.status === "failed") return void setState("failed");
    }
    setState("failed");
  }

  if (state === "working")
    return (
      <p role="status" className="py-10 text-center text-lg" data-testid="recap-working">
        {t("recap.working")}
      </p>
    );
  if (state === "waiting")
    return (
      <p role="status" className="py-10 text-lg">
        {t("recap.waiting")}
      </p>
    );
  if (state === "done" && result)
    return (
      <div className="mt-4 flex flex-col gap-3" data-testid="recap-done">
        <p className="text-lg font-semibold">{t("recap.ready")}</p>
        <Link className={cn(btnPrimary, "min-h-14")} href={`/app/post/${result.postId}`}>
          {t("recap.open")}
        </Link>
        {result.pressNote && (
          <section className="rounded-2xl bg-white shadow-[0_1px_3px_rgba(26,28,43,0.08)] p-3">
            <h2 className="font-semibold">{t("recap.press")}</h2>
            <p className="mt-1 whitespace-pre-wrap text-base">{result.pressNote}</p>
            <button
              className={cn(btnSecondary, "mt-2")}
              onClick={async () => {
                await navigator.clipboard?.writeText(result.pressNote ?? "").catch(() => null);
                setCopied(true);
              }}
            >
              {copied ? t("recap.copied") : t("recap.copy")}
            </button>
          </section>
        )}
      </div>
    );

  if (photos.length < 3) return <p className="py-10 text-lg">{t("recap.none")}</p>;
  return (
    <div className="mt-2">
      {state === "failed" && (
        <p
          role="alert"
          className="mb-2 rounded-xl bg-white shadow-[0_1px_3px_rgba(26,28,43,0.08)] p-3"
        >
          {t("recap.failed")}
        </p>
      )}
      <p className="text-sm text-stone-600">
        {t("recap.hint")} · {picked.length} {t("recap.selected")}
      </p>
      <input
        data-testid="recap-title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        maxLength={80}
        placeholder={t("recap.name")}
        className="mt-3 w-full rounded-xl border-2 border-stone-300 bg-white p-3 text-lg focus:border-[var(--accent)] focus:outline-none"
      />
      <ul className="mt-4 grid grid-cols-3 gap-2">
        {photos.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              aria-pressed={picked.includes(p.id)}
              data-testid="recap-photo"
              onClick={() => toggle(p.id)}
              className={cn(
                "relative aspect-square w-full overflow-hidden rounded-lg border-4",
                picked.includes(p.id) ? "border-[var(--accent)]" : "border-transparent",
              )}
            >
              {p.url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.url} alt="" loading="lazy" className="h-full w-full object-cover" />
              )}
            </button>
          </li>
        ))}
      </ul>
      <div className="fixed inset-x-0 bottom-0 border-t border-stone-200 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-2px_8px_rgba(26,28,43,0.06)]">
        <button
          data-testid="recap-create"
          disabled={picked.length < 3}
          onClick={submit}
          className={cn(btnPrimary, "min-h-14 w-full")}
        >
          {t("recap.create")}
        </button>
      </div>
    </div>
  );
}
