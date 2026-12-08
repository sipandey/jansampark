"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { btnPrimary, btnSecondary } from "@/components/ui";
import { Note } from "@/components/ui/screen";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

// Change request sheet body (M8, FR6/AC6): type or speak a change; the server transcribes, asks the AI and creates ONE
// new revision that still needs approval. The audio never leaves the private bucket and is deleted after transcription.

type Mode = "menu" | "type" | "speak";
type Outcome = "applied" | "rejected" | "failed" | "queued";
interface Polled {
  status: Outcome;
  clarify?: string;
  skipRequested?: boolean;
  reason?: string;
}

export function RequestBody(p: {
  postId: string;
  revisionId: string;
  onClose: () => void;
  onApplied: () => void;
  onStale: () => void;
  onSkip: () => void;
  editHref: string;
}) {
  const { t } = useT();
  const [mode, setMode] = useState<Mode>("menu");
  const [text, setText] = useState("");
  const [recording, setRecording] = useState(false);
  const [working, setWorking] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [askSkip, setAskSkip] = useState(false);
  const rec = useRef<{
    rec: MediaRecorder;
    chunks: Blob[];
    stream: MediaStream;
    mime: string;
  } | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      rec.current?.stream.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  async function poll(requestId: string) {
    for (let i = 0; i < 60 && alive.current; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      const res = await fetch(`/api/requests/${requestId}`).catch(() => null);
      if (!res?.ok) continue;
      const d = (await res.json()) as Polled;
      if (d.status === "queued") continue;
      setWorking(false);
      if (d.status === "applied") return void p.onApplied();
      if (d.clarify) return void setMsg(d.clarify);
      if (d.skipRequested) return void setAskSkip(true);
      if (d.reason === "stale") return void p.onStale();
      return void setMsg(d.reason === "no_valid_actions" ? t("req.nothing") : t("req.failed"));
    }
    if (alive.current) {
      setWorking(false);
      setMsg(t("req.timeout"));
    }
  }

  async function submit(body: { text?: string; audioUploadPath?: string }) {
    setWorking(true);
    setMsg(null);
    const res = await fetch(`/api/posts/${p.postId}/requests`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ baseRevisionId: p.revisionId, ...body }),
    }).catch(() => null);
    if (res?.status === 409) {
      setWorking(false);
      return void p.onStale();
    }
    if (!res?.ok) {
      setWorking(false);
      return void setMsg(t("req.failed"));
    }
    const { requestId } = (await res.json()) as { requestId: string };
    await poll(requestId);
  }

  async function startRecording() {
    setMsg(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined")
      return void setMsg(t("req.no_mic"));
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime =
        ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((m) =>
          MediaRecorder.isTypeSupported(m),
        ) ?? "";
      const r = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      r.start();
      rec.current = { rec: r, chunks, stream, mime: r.mimeType || mime || "audio/webm" };
      setRecording(true);
    } catch {
      setMsg(t("req.mic_denied"));
    }
  }

  async function stopAndSend() {
    const cur = rec.current;
    if (!cur) return;
    setRecording(false);
    setWorking(true);
    const blob: Blob = await new Promise((resolve) => {
      cur.rec.onstop = () => resolve(new Blob(cur.chunks, { type: cur.mime.split(";")[0] }));
      cur.rec.stop();
    });
    cur.stream.getTracks().forEach((tr) => tr.stop());
    rec.current = null;
    const ext = blob.type.includes("mp4") ? "m4a" : "webm";
    const slot = await fetch(`/api/posts/${p.postId}/audio-upload-url`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ext }),
    }).catch(() => null);
    if (!slot?.ok) {
      setWorking(false);
      return void setMsg(t("req.failed"));
    }
    const { path, signedUrl } = (await slot.json()) as { path: string; signedUrl: string };
    const up = await fetch(signedUrl, {
      method: "PUT",
      headers: { "content-type": blob.type },
      body: blob,
    }).catch(() => null);
    if (!up?.ok) {
      setWorking(false);
      return void setMsg(t("req.failed"));
    }
    await submit({ audioUploadPath: path });
  }

  async function confirmSkip() {
    await fetch(`/api/posts/${p.postId}/skip`, { method: "POST" });
    p.onSkip();
  }

  if (askSkip)
    return (
      <div className="mt-4 flex flex-col gap-3" data-testid="req-skip-confirm">
        <p className="text-lg">{t("req.skip_confirm")}</p>
        <button className={cn(btnPrimary, "min-h-14")} onClick={confirmSkip}>
          {t("req.skip_yes")}
        </button>
        <button className={btnSecondary} onClick={p.onClose}>
          {t("req.keep")}
        </button>
      </div>
    );

  if (working)
    return (
      <p role="status" className="mt-6 py-6 text-center text-lg" data-testid="req-working">
        {t("req.working")}
      </p>
    );

  return (
    <div className="mt-4 flex flex-col gap-3">
      {msg && (
        <p
          role="alert"
          data-testid="req-message"
          className="rounded-xl bg-white shadow-[0_1px_3px_rgba(26,28,43,0.08)] p-3 text-base"
        >
          {msg}
        </p>
      )}
      {mode === "menu" && (
        <>
          <Note tone="warn" title={t("req.creditTitle")}>
            {t("req.creditNote")}
            <span className="mt-1 block font-semibold">
              {t("req.prevSafe")}: {t("req.prevSafeHint")}
            </span>
          </Note>
          <button
            data-testid="req-speak"
            className={cn(btnSecondary, "min-h-16 justify-start text-lg")}
            onClick={() => setMode("speak")}
          >
            {t("sheet.speak")}
          </button>
          <button
            data-testid="req-type"
            className={cn(btnSecondary, "min-h-16 justify-start text-lg")}
            onClick={() => setMode("type")}
          >
            {t("sheet.type")}
          </button>
          <Link
            data-testid="edit-caption"
            href={p.editHref}
            className={cn(btnPrimary, "min-h-16 text-lg")}
          >
            {t("sheet.edit")}
          </Link>
          <button className={btnSecondary} onClick={p.onClose}>
            {t("sheet.cancel")}
          </button>
        </>
      )}
      {mode === "type" && (
        <>
          <textarea
            data-testid="req-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={1000}
            rows={4}
            placeholder={t("req.type_placeholder")}
            className="w-full rounded-xl border-2 border-stone-300 bg-white p-3 text-lg focus:border-[var(--accent)] focus:outline-none"
          />
          <button
            data-testid="req-send"
            disabled={!text.trim()}
            className={cn(btnPrimary, "min-h-14")}
            onClick={() => submit({ text: text.trim() })}
          >
            {t("req.send")}
          </button>
          <button className={btnSecondary} onClick={() => setMode("menu")}>
            {t("req.back")}
          </button>
        </>
      )}
      {mode === "speak" && (
        <>
          {recording ? (
            <>
              <p role="status" className="text-center text-lg text-red-700">
                {t("req.recording")}
              </p>
              <button
                data-testid="req-stop"
                className={cn(btnPrimary, "min-h-16 text-lg")}
                onClick={stopAndSend}
              >
                {t("req.stop")}
              </button>
            </>
          ) : (
            <button
              data-testid="req-record"
              className={cn(btnPrimary, "min-h-16 text-lg")}
              onClick={startRecording}
            >
              {t("req.record")}
            </button>
          )}
          <button
            className={btnSecondary}
            onClick={() => {
              rec.current?.stream.getTracks().forEach((tr) => tr.stop());
              rec.current = null;
              setRecording(false);
              setMode("menu");
            }}
          >
            {t("req.back")}
          </button>
        </>
      )}
    </div>
  );
}
