"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { btnPrimary, btnSecondary, useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";

const MAX = 1000;

export default function EditForm({
  postId,
  baseRevisionId,
  initialCaption,
  thumbUrl,
}: {
  postId: string;
  baseRevisionId: string;
  initialCaption: string;
  thumbUrl: string | null;
}) {
  const { t } = useT();
  const router = useRouter();
  const toast = useToast();
  const [caption, setCaption] = useState(initialCaption);
  const [busy, setBusy] = useState(false);
  const changed = caption.trim() !== initialCaption.trim() && caption.trim().length > 0;

  async function save() {
    setBusy(true);
    try {
      const res = await fetch(`/api/posts/${postId}/revisions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ baseRevisionId, caption: caption.trim() }),
      });
      if (res.ok) {
        router.replace(`/app/post/${postId}?saved=1`);
        return;
      }
      const code = ((await res.json().catch(() => null)) as { error?: { code?: string } } | null)
        ?.error?.code;
      toast.show(code === "stale_revision" ? t("post.stale") : t("post.error"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="pb-32">
      {/* sticky small poster preview (wireframe 7) */}
      <div className="sticky top-0 z-30 flex items-center gap-3 border-b border-neutral-200 bg-white px-4 py-3">
        <div className="h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-neutral-200">
          {thumbUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbUrl} alt="" className="h-full w-full object-cover" />
          )}
        </div>
        <h1 className="text-xl font-bold">{t("edit.title")}</h1>
      </div>
      <div className="px-4 pt-4">
        <label className="block text-base font-semibold" htmlFor="caption">
          {t("edit.label")}
        </label>
        <textarea
          id="caption"
          data-testid="caption-input"
          lang="hi"
          className="mt-2 min-h-64 w-full rounded-xl border border-neutral-400 p-3 text-lg leading-relaxed"
          value={caption}
          maxLength={MAX}
          onChange={(e) => setCaption(e.target.value)}
        />
        <p className="mt-1 text-right text-sm text-neutral-600">
          {t("edit.count", { n: caption.length })}
        </p>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-neutral-300 bg-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
        <div className="mx-auto flex max-w-md gap-2">
          <button
            data-testid="save"
            className={`${btnPrimary} flex-1 text-lg`}
            disabled={!changed || busy}
            onClick={() => void save()}
          >
            {t("edit.save")}
          </button>
          <button
            data-testid="cancel"
            className={`${btnSecondary} flex-1 text-lg`}
            onClick={() => router.back()}
          >
            {t("edit.cancel")}
          </button>
        </div>
      </div>
      {toast.node}
    </main>
  );
}
