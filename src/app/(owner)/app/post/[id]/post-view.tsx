"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { PushPrompt, shouldPromptPush } from "@/components/pwa/banners";
import { btnPrimary, btnSecondary, StatusChip, useToast } from "@/components/ui";
import { audioPill } from "@/components/ui/styles";
import { ScreenHeader, Note } from "@/components/ui/screen";
import {
  CheckCircleIcon,
  CopyIcon,
  DownloadIcon,
  ShareIcon,
  PencilIcon,
  SkipIcon,
  SpeakerIcon,
} from "@/components/ui/icons";
import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";
import { RequestBody } from "./request-sheet";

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
  versions: { id: string; n: number; at: string }[];
  activity: { kind: "created" | "approved" | "downloaded" | "shared"; at: string }[];
}

type ExportKind = "share_sheet" | "download" | "copy_caption" | "user_marked_shared";

export default function PostView(p: Props) {
  const { t, locale } = useT();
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
    toast.show(
      code === "stale_revision"
        ? t("post.stale")
        : code === "election_review_required"
          ? t("post.election_review")
          : t("post.error"),
    );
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

  // Stitch 09: "मैंने शेयर कर दिया" records a user-reported share (D-007); never claims verified publishing.
  const [reported, setReported] = useState(false);
  async function markShared() {
    const next = await recordExport("user_marked_shared", true);
    if (next) {
      setStatus(next);
      setReported(true);
    } else toast.show(t("post.error"));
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
      <ScreenHeader
        back="/app"
        kicker={approved ? t("done.kicker") : t("review.kicker")}
        title={approved ? t("done.title") : t("review.title")}
        help={approved ? t("done.help") : t("review.help")}
      />

      {approved && (
        <div
          data-testid="approved-strip"
          className="mx-4 mt-3 flex items-center gap-3 rounded-xl border border-green-300 bg-green-50 px-4 py-3 text-green-950"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-green-600 text-white">
            <CheckCircleIcon size={20} />
          </span>
          <span className="text-base font-bold">
            {status === "shared" ? t("post.sharedStrip") : t("post.approvedStrip")}
          </span>
        </div>
      )}
      {status === "skipped" && (
        <div className="mx-4 mt-3 rounded-xl bg-stone-200 px-4 py-3 text-center text-lg font-semibold">
          {t("post.skippedStrip")}
        </div>
      )}

      <div className="px-4 pt-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold leading-snug">{p.occasionLabel}</h2>
          <StatusChip status={status} />
        </div>

        {status === "draft" && (
          <div className="mt-3 rounded-2xl bg-white shadow-[0_1px_3px_rgba(26,28,43,0.08)] p-3">
            <div className="mb-2 flex justify-between text-xs font-bold text-stone-500">
              <span>{t("review.checkTitle")}</span>
              <span className="text-[var(--accent)]">{t("review.checkLook")}</span>
            </div>
            <ul className="grid grid-cols-3 gap-2 text-center text-xs font-semibold">
              {(["review.checkFace", "review.checkName", "review.checkText"] as const).map(
                (k, i) => (
                  <li key={k} className="rounded-lg bg-[var(--ground)] p-2">
                    {i + 1}. {t(k)}
                  </li>
                ),
              )}
            </ul>
          </div>
        )}

        <div
          role="group"
          className="mt-3 inline-flex overflow-hidden rounded-xl border-2 border-[var(--accent)]"
          aria-label="format"
        >
          {(["square", "story"] as const).map((f) => (
            <button
              key={f}
              aria-pressed={format === f}
              onClick={() => setFormat(f)}
              className={cn(
                "min-h-12 px-5 text-base font-medium",
                format === f ? "bg-[var(--accent)] text-white" : "bg-white text-stone-800",
              )}
            >
              {t(f === "square" ? "post.square" : "post.story")}
            </button>
          ))}
        </div>

        <button
          onClick={() => posterUrl && setZoom(true)}
          className="mt-3 block w-full overflow-hidden rounded-2xl bg-stone-200 shadow-[0_1px_3px_rgba(26,28,43,0.08)]"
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
            <div className="flex aspect-square items-center justify-center text-base text-stone-600">
              {t("post.notReady")}
            </div>
          )}
        </button>

        {p.revision.headline && (
          <h2 className="mt-4 font-display text-2xl leading-snug">{p.revision.headline}</h2>
        )}
        <section className="mt-4 rounded-2xl bg-white shadow-[0_1px_3px_rgba(26,28,43,0.08)] p-4">
          <div className="flex items-center justify-between border-b border-stone-100 pb-2">
            <h3 className="text-sm font-bold">{t("review.captionTitle")}</h3>
            {canSpeak && (
              <button className={audioPill} onClick={listen}>
                <SpeakerIcon />
                {speaking ? t("post.stop") : t("post.listen")}
              </button>
            )}
          </div>
          <p
            data-testid="caption"
            className="mt-3 whitespace-pre-line rounded-xl bg-[var(--ground)] p-3 text-base leading-relaxed"
          >
            {p.revision.caption}
          </p>
          {p.canEdit && status !== "skipped" && (
            <div className="mt-3 flex justify-end">
              <Link
                href={`/app/post/${p.postId}/edit`}
                data-testid="edit-caption-link"
                className="inline-flex min-h-11 items-center rounded-lg bg-[var(--accent-soft)] px-4 text-sm font-bold text-[var(--accent)]"
              >
                {t("review.editCaption")}
              </Link>
            </div>
          )}
        </section>
        {p.flags.length > 0 && (
          <div className="mt-3">
            <button
              onClick={() => setShowFlags((v) => !v)}
              className="inline-flex min-h-12 items-center rounded-full bg-[var(--soft)] px-4 text-sm font-semibold text-[var(--on-soft)]"
              aria-expanded={showFlags}
            >
              ⚠ {t("post.suggestions", { n: p.flags.length })}
            </button>
          </div>
        )}
        {showFlags && (
          <ul className="mt-2 flex flex-col gap-2 rounded-xl bg-[var(--soft)] p-3 text-sm">
            {p.flags.map((f, i) => (
              <li key={i}>
                <p className="font-semibold">&ldquo;{f.excerpt}&rdquo;</p>
                <p className="text-stone-700">{f.suggestion}</p>
              </li>
            ))}
          </ul>
        )}
        {askPush && <PushPrompt onDone={() => setAskPush(false)} />}

        {status === "draft" && (
          <div className="mt-4">
            <Note title={t("review.noPublishTitle")}>{t("review.noPublish")}</Note>
          </div>
        )}

        {approved && (
          <>
            <section className="mt-4 rounded-2xl bg-white shadow-[0_1px_3px_rgba(26,28,43,0.08)] p-4 text-sm text-stone-700">
              <h3 className="font-bold text-stone-900">{t("done.howTitle")}</h3>
              <ol className="mt-2 list-inside list-decimal space-y-1.5 leading-relaxed">
                {(["done.step1", "done.step2", "done.step3", "done.step4"] as const).map((k) => (
                  <li key={k}>{t(k)}</li>
                ))}
              </ol>
            </section>
            <section
              data-testid="reported-share"
              className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-[#c5cdeb] bg-[var(--accent-soft)] p-3.5"
            >
              <div>
                <p className="text-sm font-bold text-[#1e2a66]">{t("done.reportedQ")}</p>
                <p className="text-xs text-[var(--accent)]">{t("done.reportedHint")}</p>
              </div>
              {status === "shared" || reported ? (
                <span className="inline-flex items-center gap-1 whitespace-nowrap text-sm font-bold text-green-800">
                  <CheckCircleIcon /> {t("done.reportedDone")}
                </span>
              ) : (
                <button
                  data-testid="mark-shared"
                  onClick={() => void markShared()}
                  className="inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--accent)] px-3.5 text-sm font-bold text-white active:opacity-90"
                >
                  <ShareIcon /> {t("done.reportedBtn")}
                </button>
              )}
            </section>
            <p className="mt-3 text-center text-xs leading-relaxed text-stone-500">
              {t("done.disclaimer")}
            </p>
          </>
        )}

        {status !== "draft" && p.versions.length > 1 && (
          <details className="mt-4 rounded-2xl bg-white shadow-[0_1px_3px_rgba(26,28,43,0.08)] p-3">
            <summary className="cursor-pointer list-none text-sm font-bold">
              {t("post.versionsTitle")} ({p.versions.length})
            </summary>
            <ul className="mt-3 flex flex-col gap-2 border-t border-stone-200 pt-3 text-sm">
              {p.versions.map((v) => (
                <li
                  key={v.id}
                  className="flex items-center justify-between rounded-lg bg-[var(--ground)] p-2.5"
                >
                  <span>
                    <span className="block font-semibold">{t("post.versionN", { n: v.n })}</span>
                    <span className="text-xs text-stone-500">
                      {formatDate(v.at.slice(0, 10), locale, {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </span>
                  </span>
                  {v.id === p.revision.id && (
                    <span className="rounded bg-green-100 px-2 py-0.5 text-xs font-bold text-green-800">
                      {t("post.versionCurrent")}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </details>
        )}

        {status !== "draft" && p.activity.length > 0 && (
          <section className="mt-4 rounded-2xl bg-white shadow-[0_1px_3px_rgba(26,28,43,0.08)] p-3.5">
            <h3 className="text-xs font-bold uppercase tracking-wide text-stone-500">
              {t("post.activity")}
            </h3>
            <ul className="mt-2 flex flex-col gap-2 text-sm">
              {p.activity.map((a, i) => (
                <li key={i} className="flex items-center justify-between gap-2 text-stone-700">
                  <span>
                    {t(
                      a.kind === "created"
                        ? "post.activityCreated"
                        : a.kind === "approved"
                          ? "post.activityApproved"
                          : a.kind === "downloaded"
                            ? "post.activityDownloaded"
                            : "post.activityShared",
                    )}
                  </span>
                  <span className="text-xs font-medium">
                    {formatDate(a.at.slice(0, 10), locale, { day: "numeric", month: "short" })}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-stone-500">{t("post.reapproveRule")}</p>
          </section>
        )}

        <div className="mt-4 flex gap-3">
          <Link href="/app/history" className={cn(btnSecondary, "flex-1 text-sm")}>
            {t("done.toHistory")}
          </Link>
          <Link href="/app" className={cn(btnSecondary, "flex-1 text-sm")}>
            {t("done.toHome")}
          </Link>
        </div>
      </div>

      {/* Sticky action bar: one primary action per state (wireframes 3 and 4) */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-stone-200 bg-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-2px_8px_rgba(26,28,43,0.06)]">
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
              {!p.canApprove && (
                // Approval is limited to the owner, approvers and delegated editors (docs/01); say why, never a dead button.
                <p data-testid="approve-no-rights" className="text-center text-sm text-stone-600">
                  {t("post.approveNoRights")}
                </p>
              )}
              <div className="flex gap-2">
                {p.canEdit && (
                  <button
                    data-testid="change"
                    className={cn(btnSecondary, "flex-1")}
                    onClick={() => setSheet(true)}
                  >
                    <PencilIcon />
                    {t("post.change")}
                  </button>
                )}
                <button
                  data-testid="skip"
                  className={cn(btnSecondary, "flex-1")}
                  onClick={() => setConfirmSkip(true)}
                >
                  <SkipIcon />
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
                  <DownloadIcon size={18} />
                  {t("post.download")}
                </button>
                <button
                  data-testid="copy"
                  className={cn(btnSecondary, "flex-1")}
                  onClick={() => void copyOnly()}
                >
                  <CopyIcon size={18} />
                  {t("post.copy")}
                </button>
              </div>
              {p.canEdit && (
                <button
                  className="min-h-12 text-base font-medium text-stone-700 underline"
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
            <RequestBody
              postId={p.postId}
              revisionId={p.revision.id}
              editHref={`/app/post/${p.postId}/edit`}
              onClose={() => setSheet(false)}
              onApplied={() => {
                setSheet(false);
                toast.show(t("req.done"));
                router.refresh();
              }}
              onStale={() => {
                setSheet(false);
                toast.show(t("req.stale"));
                router.refresh();
              }}
              onSkip={() => {
                setSheet(false);
                setStatus("skipped");
                router.refresh();
              }}
            />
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
