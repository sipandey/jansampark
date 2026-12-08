"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { btnPrimary, btnSecondary } from "@/components/ui";
import { Note, ScreenHeader } from "@/components/ui/screen";
import { CheckCircleIcon, HourglassIcon } from "@/components/ui/icons";
import { formatDate } from "@/lib/dates";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

interface Occasion {
  id: string;
  name: string;
  date: string;
}

export default function NewPostForm({
  profileId,
  profileName,
  profileSub,
  occasions,
  initialOccasion,
}: {
  profileId: string;
  profileName: string;
  profileSub: string;
  occasions: Occasion[];
  initialOccasion: string | null;
}) {
  const { t, locale } = useT();
  const router = useRouter();
  const [pick, setPick] = useState<string | "topic">(
    initialOccasion ?? occasions[0]?.id ?? "topic",
  );
  const [topic, setTopic] = useState("");
  const [scene, setScene] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Honest progress: a slow-work hint after 15 s, never a fake percentage.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!busy) return;
    const id = setTimeout(() => setSlow(true), 15_000);
    return () => clearTimeout(id);
  }, [busy]);

  const ready = pick === "topic" ? topic.trim().length >= 3 : Boolean(pick);

  async function submit() {
    setBusy(true);
    setSlow(false);
    setError(null);
    const res = await fetch(`/api/profiles/${profileId}/on-demand`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(
        pick === "topic" ? { topic: topic.trim(), scene } : { occasionId: pick, scene },
      ),
    }).catch(() => null);
    if (res?.ok) {
      const { postId } = (await res.json()) as { postId: string };
      return router.push(`/app/post/${postId}`);
    }
    const code = ((await res?.json().catch(() => null)) as { error?: { code?: string } } | null)
      ?.error?.code;
    setBusy(false);
    setError(
      code === "no_photo"
        ? t("new.noPhoto")
        : code === "budget"
          ? t("new.budget")
          : code === "image_failed" || code === "no_ai"
            ? t("new.sceneFailed")
            : t("new.failed"),
    );
  }

  if (busy)
    return (
      <main className="min-h-dvh">
        <ScreenHeader kicker={t("new.kicker")} title={t("new.progressTitle")} />
        <div className="px-4 py-6">
          <div
            className="rounded-2xl bg-white shadow-[0_1px_3px_rgba(26,28,43,0.08)] p-6"
            data-testid="new-progress"
          >
            <div
              className="mx-auto h-16 w-16 animate-spin rounded-full border-4 border-stone-200 border-t-[var(--accent)]"
              aria-hidden="true"
            />
            <ol className="mx-auto mt-6 flex max-w-xs flex-col gap-3 text-base">
              <li className="flex items-center gap-3 font-semibold text-stone-700">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-green-100 text-green-700">
                  <CheckCircleIcon size={16} />
                </span>
                1. {t("new.stepInfo")}
              </li>
              <li className="flex items-center gap-3 font-bold text-[var(--accent)]">
                <span className="flex h-6 w-6 animate-pulse items-center justify-center rounded-full bg-[var(--accent-soft)]">
                  <HourglassIcon size={16} />
                </span>
                2. {scene ? t("new.workingScene") : t("new.stepMaking")}
              </li>
              <li className="flex items-center gap-3 text-stone-400">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
                  <HourglassIcon size={16} />
                </span>
                3. {t("new.stepReview")}
              </li>
            </ol>
            <p
              role="status"
              className="mt-6 rounded-xl bg-white shadow-[0_1px_3px_rgba(26,28,43,0.08)] p-3 text-sm leading-relaxed"
            >
              {t("new.wait")} {t("new.reassure")}
            </p>
            {slow && (
              <div className="mt-3">
                <Note tone="warn">{t("new.slow")}</Note>
              </div>
            )}
          </div>
        </div>
      </main>
    );

  return (
    <main className="pb-32">
      <ScreenHeader
        back="/app"
        kicker={t("new.step")}
        title={t("new.title")}
        help={t("new.help")}
      />
      <div className="px-4 pt-4">
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-white shadow-[0_1px_3px_rgba(26,28,43,0.08)] p-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-[var(--accent)] bg-white text-lg font-bold">
              {profileName.trim().charAt(0)}
            </span>
            <div className="min-w-0">
              <span className="block text-[11px] font-bold uppercase tracking-wide text-stone-500">
                {t("new.usedProfile")}
              </span>
              <h2 className="truncate text-sm font-bold">{profileName}</h2>
              {profileSub && <p className="truncate text-xs text-stone-600">{profileSub}</p>}
            </div>
          </div>
          <Link href="/app/settings" className="text-xs font-bold underline">
            {t("new.change")}
          </Link>
        </div>

        <fieldset className="mt-5 flex flex-col gap-2">
          <legend className="mb-2 text-base font-semibold">{t("new.which")}</legend>
          {occasions.map((o) => (
            <label
              key={o.id}
              className={cn(
                "flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border-2 px-4",
                pick === o.id
                  ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                  : "border-transparent bg-white shadow-[0_1px_3px_rgba(26,28,43,0.08)]",
              )}
            >
              <input
                type="radio"
                name="pick"
                className="h-5 w-5 accent-[var(--accent)]"
                checked={pick === o.id}
                onChange={() => setPick(o.id)}
              />
              <span className="flex-1 text-base font-medium">{o.name}</span>
              <span className="text-sm text-stone-600">
                {formatDate(o.date, locale, { day: "numeric", month: "short" })}
              </span>
            </label>
          ))}
          <label
            className={cn(
              "flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border-2 px-4",
              pick === "topic"
                ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                : "border-transparent bg-white shadow-[0_1px_3px_rgba(26,28,43,0.08)]",
            )}
          >
            <input
              type="radio"
              name="pick"
              className="h-5 w-5 accent-[var(--accent)]"
              checked={pick === "topic"}
              onChange={() => setPick("topic")}
              data-testid="new-topic-choice"
            />
            <span className="flex-1 text-base font-medium">{t("new.ownTopic")}</span>
          </label>
          {pick === "topic" && (
            <textarea
              data-testid="new-topic"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              maxLength={400}
              rows={3}
              placeholder={t("new.topicHint")}
              className="w-full rounded-xl border-2 border-stone-300 bg-white p-3 text-lg focus:border-[var(--accent)] focus:outline-none"
            />
          )}
          {!occasions.length && <p className="text-sm text-stone-600">{t("new.noOccasions")}</p>}
        </fieldset>

        <fieldset className="mt-6 flex flex-col gap-2">
          <legend className="mb-2 text-base font-semibold">{t("new.style")}</legend>
          {[
            { v: false, title: t("new.plain"), hint: t("new.plainHint") },
            { v: true, title: t("new.scene"), hint: t("new.sceneHint") },
          ].map((o) => (
            <label
              key={String(o.v)}
              className={cn(
                "flex cursor-pointer items-start gap-3 rounded-xl border-2 p-4",
                scene === o.v
                  ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                  : "border-transparent bg-white shadow-[0_1px_3px_rgba(26,28,43,0.08)]",
              )}
            >
              <input
                type="radio"
                name="style"
                className="mt-1 h-5 w-5 shrink-0 accent-[var(--accent)]"
                checked={scene === o.v}
                onChange={() => setScene(o.v)}
              />
              <span>
                <span className="block text-base font-medium">{o.title}</span>
                <span className="block text-sm text-stone-600">{o.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>

        {error && (
          <div
            className="mt-4 flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 p-4"
            data-testid="new-error"
          >
            <p role="alert" className="text-base font-semibold text-red-900">
              {error}
            </p>
            <p className="text-sm text-red-900">{t("new.kept")}</p>
            <button className={cn(btnSecondary, "w-full")} onClick={() => void submit()}>
              {t("new.retry")}
            </button>
          </div>
        )}
      </div>
      <div className="fixed inset-x-0 bottom-0 border-t border-stone-200 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-2px_8px_rgba(26,28,43,0.06)]">
        <button
          data-testid="new-submit"
          disabled={!ready || busy}
          onClick={() => void submit()}
          className={cn(btnPrimary, "min-h-14 w-full")}
        >
          {t("new.create")}
        </button>
      </div>
    </main>
  );
}
