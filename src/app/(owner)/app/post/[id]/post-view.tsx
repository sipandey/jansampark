"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { PushPrompt, shouldPromptPush } from "@/components/pwa/banners";
import { btnPrimary, btnSecondary, StatusChip, useToast } from "@/components/ui";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";

interface Props {
  postId: string;
  initialStatus: string;
  revision: { id: string; headline: string | null; caption: string; lang: string; n: number };
  ready: boolean;
  urls: { square: string | null; story: string | null };
  occasionLabel: string;
  flags: { type: string; excerpt: string; suggestion: string }[];
  canApprove: boolean;
  canEdit: boolean;
  savedToast: boolean;
}

type ExportKind = "share_sheet" | "download" | "copy_caption";

export default function PostView(p: Props) {
  const { t } = useT();
  const router = useRouter();
  const toast = useToast();
  const [status, setStatus] = useState(p.initialStatus);
  const [format, setFormat] = useState<"square" | "story">("square");
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [confirmSkip, setConfirmSkip] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [showFlags, setShowFlags] = useState(false);
  const [askPush, setAskPush] = useState(false);
  const fileRef = useRef<File | null>(null);

  useEffect(() => {
    if (p.savedToast) toast.show(t("edit.saved"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // CH3: fetch the poster BEFORE the user taps Share (as soon as the post is ready, even while still a draft, so it is
  // instant after Approve). navigator.share must run inside the user gesture and cannot await a network call first.
  const [fileState, setFileState] = useState<"loading" | "ready" | "failed">("loading");
  useEffect(() => {
    fileRef.current = null;
    if (!p.ready) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`/api/revisions/${p.revision.id}/file?format=square&ext=jpg`);
        if (!res.ok) throw new Error("file");
        const blob = await res.blob();
        if (cancelled) return;
        fileRef.current = new File([blob], `jansampark-${p.postId}.jpg`, { type: "image/jpeg" });
        setFileState("ready");
      } catch {
        if (!cancelled) setFileState("failed"); // share falls back to download + copy
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [p.ready, p.revision.id, p.postId]);

  // FR7: idempotent export events; a failed request is retried with the SAME clientEventId (AC3).
  const recordExport = useCallback(
    async (kind: ExportKind, ok: boolean, error?: string): Promise<string | null> => {
      const clientEventId = crypto.randomUUID();
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const res = await fetch(`/api/posts/${p.postId}/exports`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              revisionId: p.revision.id,
              kind,
              ok,
              error: error ?? null,
              clientEventId,
            }),
          });
          if (res.ok) return ((await res.json()) as { postStatus: string }).postStatus;
          if (res.status < 500) return null;
        } catch {
          /* network: retry */
        }
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      }
      return null;
    },
    [p.postId, p.revision.id],
  );

  async function call(path: string, method = "POST", body?: unknown) {
    setBusy(true);
    try {
      return await fetch(path, {
        method,
        headers: { "content-type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
    } finally {
      setBusy(false);
    }
  }

  async function approve() {
    const res = await call(`/api/revisions/${p.revision.id}/approve`);
    if (res.ok) {
      setStatus("approved");
      if (shouldPromptPush()) setAskPush(true);
      return;
    }
    const code = ((await res.json().catch(() => null)) as { error?: { code?: string } } | null)
      ?.error?.code;
    toast.show(code === "stale_revision" ? t("post.stale") : t("post.error"));
    if (code === "stale_revision") router.refresh();
  }

  async function skip() {
    setConfirmSkip(false);
    const res = await call(`/api/posts/${p.postId}/skip`);
    if (res.ok) setStatus("skipped");
    else toast.show(t("post.error"));
  }

  async function unskip() {
    const res = await call(`/api/posts/${p.postId}/unskip`);
    if (res.ok) setStatus(((await res.json()) as { status: string }).status);
    else toast.show(t("post.error"));
  }

  async function getFile(): Promise<File | null> {
    if (fileRef.current) return fileRef.current;
    try {
      const res = await fetch(`/api/revisions/${p.revision.id}/file?format=square&ext=jpg`);
      if (!res.ok) return null;
      return new File([await res.blob()], `jansampark-${p.postId}.jpg`, { type: "image/jpeg" });
    } catch {
      return null;
    }
  }

  const copyCaption = () => navigator.clipboard?.writeText(p.revision.caption).catch(() => {});

  function share() {
    const file = fileRef.current;
    // Copy the caption first: some apps drop `text` when files are shared (docs/08). Not awaited, to stay in the gesture.
    void copyCaption();
    if (file && navigator.canShare?.({ files: [file] })) {
      navigator
        .share({ files: [file], text: p.revision.caption })
        .then(async () => {
          const next = await recordExport("share_sheet", true);
          if (next) setStatus(next);
          toast.show(t("post.captionCopied"));
        })
        .catch(async (e: unknown) => {
          const cancelled = e instanceof DOMException && e.name === "AbortError";
          await recordExport("share_sheet", false, cancelled ? "cancelled" : "failed");
          toast.show(cancelled ? t("post.shareCancelled") : t("post.shareFailed"));
        });
      return;
    }
    void download(true);
  }

  async function download(fromShareFallback = false) {
    const file = await getFile();
    if (!file) {
      toast.show(t("post.error"));
      return;
    }
    void copyCaption();
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    await recordExport("download", true);
    toast.show(fromShareFallback ? t("post.downloaded") : t("post.downloaded"));
  }

  async function copyOnly() {
    await copyCaption();
    await recordExport("copy_caption", true);
    toast.show(t("post.captionCopied"));
  }

  // Read aloud (FR5): browser speechSynthesis; the button is hidden when no voice is available.
  const [speaking, setSpeaking] = useState(false);
  const [canSpeak, setCanSpeak] = useState(false);
  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const lang = p.revision.lang === "hi" ? "hi" : "en";
    const check = () =>
      setCanSpeak(speechSynthesis.getVoices().some((v) => v.lang.toLowerCase().startsWith(lang)));
    check();
    speechSynthesis.addEventListener("voiceschanged", check);
    return () => {
      speechSynthesis.removeEventListener("voiceschanged", check);
      speechSynthesis.cancel();
    };
  }, [p.revision.lang]);
  function listen() {
    if (speaking) {
      speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const u = new SpeechSynthesisUtterance(
      [p.revision.headline, p.revision.caption].filter(Boolean).join(". "),
    );
    u.lang = p.revision.lang === "hi" ? "hi-IN" : "en-IN";
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    setSpeaking(true);
    speechSynthesis.speak(u);
  }

  const posterUrl = format === "square" ? p.urls.square : p.urls.story;
  const approved = status === "approved" || status === "shared";

  return (
    <main className="pb-44">
      <header className="flex items-center gap-2 px-4 pt-4">
        <Link
          href="/app"
          className="flex min-h-12 items-center rounded-lg px-2 text-base font-medium text-neutral-700"
          aria-label={t("post.back")}
        >
          ‹ {t("post.back")}
        </Link>
      </header>

      {approved && (
        <div
          data-testid="approved-strip"
          className="mx-4 mt-1 rounded-xl bg-emerald-600 px-4 py-3 text-center text-lg font-bold text-white"
        >
          {status === "shared" ? t("post.sharedStrip") : t("post.approvedStrip")}
        </div>
      )}
      {status === "skipped" && (
        <div className="mx-4 mt-1 rounded-xl bg-neutral-200 px-4 py-3 text-center text-lg font-semibold">
          {t("post.skippedStrip")}
        </div>
      )}

      <div className="px-4 pt-3">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-lg font-bold leading-snug">{p.occasionLabel}</h1>
          <StatusChip status={status} />
        </div>

        <div
          role="group"
          className="mt-3 inline-flex overflow-hidden rounded-xl border border-neutral-400"
          aria-label="format"
        >
          {(["square", "story"] as const).map((f) => (
            <button
              key={f}
              aria-pressed={format === f}
              onClick={() => setFormat(f)}
              className={cn(
                "min-h-12 px-5 text-base font-medium",
                format === f ? "bg-[var(--accent)] text-white" : "bg-white text-neutral-800",
              )}
            >
              {t(f === "square" ? "post.square" : "post.story")}
            </button>
          ))}
        </div>

        <button
          onClick={() => posterUrl && setZoom(true)}
          className="mt-3 block w-full overflow-hidden rounded-xl border border-neutral-300 bg-neutral-200"
          aria-label={t("post.zoom")}
        >
          {posterUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              data-testid="poster"
              src={posterUrl}
              alt={p.revision.headline ?? ""}
              className={cn(
                "mx-auto w-full object-contain",
                format === "story" && "max-h-[70dvh] w-auto",
              )}
            />
          ) : (
            <div className="flex aspect-square items-center justify-center text-base text-neutral-600">
              {t("post.notReady")}
            </div>
          )}
        </button>

        {p.revision.headline && (
          <h2 className="mt-4 text-xl font-bold leading-snug">{p.revision.headline}</h2>
        )}
        <p data-testid="caption" className="mt-2 whitespace-pre-line text-lg leading-relaxed">
          {p.revision.caption}
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {canSpeak && (
            <button className={btnSecondary} onClick={listen}>
              🔊 {speaking ? t("post.stop") : t("post.listen")}
            </button>
          )}
          {p.flags.length > 0 && (
            <button
              onClick={() => setShowFlags((v) => !v)}
              className="inline-flex min-h-12 items-center rounded-full bg-yellow-200 px-4 text-sm font-semibold text-yellow-950"
              aria-expanded={showFlags}
            >
              ⚠ {t("post.suggestions", { n: p.flags.length })}
            </button>
          )}
        </div>
        {showFlags && (
          <ul className="mt-2 flex flex-col gap-2 rounded-xl bg-yellow-50 p-3 text-sm">
            {p.flags.map((f, i) => (
              <li key={i}>
                <p className="font-semibold">&ldquo;{f.excerpt}&rdquo;</p>
                <p className="text-neutral-700">{f.suggestion}</p>
              </li>
            ))}
          </ul>
        )}
        {askPush && <PushPrompt onDone={() => setAskPush(false)} />}
      </div>

      {/* Sticky action bar: one primary action per state (wireframes 3 and 4) */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-neutral-300 bg-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
        <div className="mx-auto flex max-w-md flex-col gap-2">
          {status === "draft" && (
            <>
              <button
                data-testid="approve"
                className={cn(btnPrimary, "w-full text-lg")}
                disabled={busy || !p.ready || !p.canApprove}
                onClick={() => void approve()}
              >
                {t("post.approve")}
              </button>
              <div className="flex gap-2">
                {p.canEdit && (
                  <button
                    data-testid="change"
                    className={cn(btnSecondary, "flex-1")}
                    onClick={() => setSheet(true)}
                  >
                    {t("post.change")}
                  </button>
                )}
                <button
                  data-testid="skip"
                  className={cn(btnSecondary, "flex-1")}
                  onClick={() => setConfirmSkip(true)}
                >
                  {t("post.skip")}
                </button>
              </div>
            </>
          )}
          {approved && (
            <>
              <button
                data-testid="share"
                className={cn(btnPrimary, "w-full text-lg")}
                onClick={share}
                disabled={!p.ready || fileState === "loading"}
              >
                {t("post.share")}
              </button>
              <div className="flex gap-2">
                <button
                  data-testid="download"
                  className={cn(btnSecondary, "flex-1")}
                  onClick={() => void download()}
                >
                  {t("post.download")}
                </button>
                <button
                  data-testid="copy"
                  className={cn(btnSecondary, "flex-1")}
                  onClick={() => void copyOnly()}
                >
                  {t("post.copy")}
                </button>
              </div>
              {p.canEdit && (
                <button
                  className="min-h-12 text-base font-medium text-neutral-700 underline"
                  onClick={() => setSheet(true)}
                >
                  {t("post.change")}
                </button>
              )}
            </>
          )}
          {status === "skipped" && (
            <button
              className={cn(btnPrimary, "w-full text-lg")}
              disabled={busy}
              onClick={() => void unskip()}
            >
              {t("post.unskip")}
            </button>
          )}
        </div>
      </div>

      {confirmSkip && (
        <div
          role="alertdialog"
          aria-label={t("post.confirmSkip")}
          className="fixed inset-0 z-50 flex items-end bg-black/50"
        >
          <div className="mx-auto w-full max-w-md rounded-t-2xl bg-white p-5">
            <p className="text-lg font-semibold">{t("post.confirmSkip")}</p>
            <div className="mt-4 flex gap-2">
              <button
                data-testid="skip-yes"
                className={cn(btnPrimary, "flex-1")}
                onClick={() => void skip()}
              >
                {t("post.yes")}
              </button>
              <button className={cn(btnSecondary, "flex-1")} onClick={() => setConfirmSkip(false)}>
                {t("post.no")}
              </button>
            </div>
          </div>
        </div>
      )}

      {sheet && (
        <div
          role="dialog"
          aria-label={t("sheet.title")}
          className="fixed inset-0 z-50 flex items-end bg-black/50"
          onClick={() => setSheet(false)}
        >
          <div
            className="mx-auto w-full max-w-md rounded-t-2xl bg-white p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-xl font-bold">{t("sheet.title")}</h2>
            <div className="mt-4 flex flex-col gap-3">
              {/* Speak / Type need the request pipeline (M8): shown, not yet active */}
              <button disabled className={cn(btnSecondary, "min-h-16 justify-between text-lg")}>
                <span>{t("sheet.speak")}</span>
                <span className="text-sm text-neutral-500">{t("sheet.soon")}</span>
              </button>
              <button disabled className={cn(btnSecondary, "min-h-16 justify-between text-lg")}>
                <span>{t("sheet.type")}</span>
                <span className="text-sm text-neutral-500">{t("sheet.soon")}</span>
              </button>
              <Link
                data-testid="edit-caption"
                href={`/app/post/${p.postId}/edit`}
                className={cn(btnPrimary, "min-h-16 text-lg")}
              >
                {t("sheet.edit")}
              </Link>
              <button className={btnSecondary} onClick={() => setSheet(false)}>
                {t("sheet.cancel")}
              </button>
            </div>
          </div>
        </div>
      )}

      {zoom && posterUrl && (
        <button
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-2"
          onClick={() => setZoom(false)}
          aria-label={t("post.close")}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={posterUrl} alt="" className="max-h-full max-w-full object-contain" />
        </button>
      )}
      {toast.node}
    </main>
  );
}
