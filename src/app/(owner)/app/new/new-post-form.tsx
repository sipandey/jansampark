"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { btnPrimary } from "@/components/ui";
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
  occasions,
  initialOccasion,
}: {
  profileId: string;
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

  const ready = pick === "topic" ? topic.trim().length >= 3 : Boolean(pick);

  async function submit() {
    setBusy(true);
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

  return (
    <main className="px-4 pb-28 pt-6">
      <Link href="/app" className="text-base text-neutral-600 underline">
        {t("new.back")}
      </Link>
      <h1 className="mt-3 text-2xl font-bold text-[var(--accent)]">{t("new.title")}</h1>

      <fieldset className="mt-5 flex flex-col gap-2">
        <legend className="mb-2 text-base font-semibold">{t("new.which")}</legend>
        {occasions.map((o) => (
          <label
            key={o.id}
            className={cn(
              "flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border px-4",
              pick === o.id ? "border-[var(--accent)] bg-orange-50" : "border-neutral-300",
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
            <span className="text-sm text-neutral-600">
              {formatDate(o.date, locale, { day: "numeric", month: "short" })}
            </span>
          </label>
        ))}
        <label
          className={cn(
            "flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border px-4",
            pick === "topic" ? "border-[var(--accent)] bg-orange-50" : "border-neutral-300",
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
            className="w-full rounded-xl border border-neutral-300 p-3 text-lg"
          />
        )}
        {!occasions.length && <p className="text-sm text-neutral-600">{t("new.noOccasions")}</p>}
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
              "flex cursor-pointer items-start gap-3 rounded-xl border p-4",
              scene === o.v ? "border-[var(--accent)] bg-orange-50" : "border-neutral-300",
            )}
          >
            <input
              type="radio"
              name="style"
              className="mt-1 h-5 w-5 accent-[var(--accent)]"
              checked={scene === o.v}
              onChange={() => setScene(o.v)}
            />
            <span>
              <span className="block text-base font-medium">{o.title}</span>
              <span className="block text-sm text-neutral-600">{o.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {error && (
        <p role="alert" className="mt-4 rounded-lg bg-neutral-100 p-3">
          {error}
        </p>
      )}
      <div className="fixed inset-x-0 bottom-0 border-t border-neutral-200 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <button
          data-testid="new-submit"
          disabled={!ready || busy}
          onClick={() => void submit()}
          className={cn(btnPrimary, "min-h-14 w-full")}
        >
          {busy ? (scene ? t("new.workingScene") : t("new.working")) : t("new.create")}
        </button>
        {busy && (
          <p className="mt-2 text-center text-sm text-neutral-600" role="status">
            {t("new.wait")}
          </p>
        )}
      </div>
    </main>
  );
}
