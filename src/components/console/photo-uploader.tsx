"use client";
import { useRef, useState } from "react";
import { createBrowserDb } from "@/lib/db/browser";
import { ct } from "@/lib/i18n/console";
import { api } from "./api";
import { secondaryBtn } from "./ui";

type Row = { name: string; state: "uploading" | "done" | "duplicate" | "failed"; message?: string };

/**
 * Direct-to-storage upload (docs/04): ask for a signed upload URL, upload from the browser to the private bucket,
 * then call /complete (validation, dedupe, thumbnail, AI tagging). Files arrive as `pending`.
 */
export function PhotoUploader({
  profileId,
  supabaseUrl,
  supabaseKey,
  onDone,
}: {
  profileId: string;
  supabaseUrl: string;
  supabaseKey: string;
  onDone?: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const set = (i: number, r: Partial<Row>) =>
    setRows((cur) => cur.map((x, j) => (j === i ? { ...x, ...r } : x)));

  async function upload(files: FileList) {
    const list = [...files];
    const base = rows.length;
    setRows((cur) => [...cur, ...list.map((f) => ({ name: f.name, state: "uploading" as const }))]);
    const db = createBrowserDb(supabaseUrl, supabaseKey);
    for (const [k, file] of list.entries()) {
      const i = base + k;
      const slot = await api<{ photoId: string; path: string; token: string }>(
        "POST",
        `/api/profiles/${profileId}/photos/upload-url`,
        { mime: file.type || "image/jpeg" },
      );
      if (!slot.ok || !slot.data) {
        set(i, { state: "failed", message: slot.error?.message });
        continue;
      }
      const up = await db.storage
        .from("photos")
        .uploadToSignedUrl(slot.data.path, slot.data.token, file, {
          contentType: file.type || "image/jpeg",
        });
      if (up.error) {
        set(i, { state: "failed", message: up.error.message });
        continue;
      }
      const done = await api<{ duplicate: boolean }>(
        "POST",
        `/api/photos/${slot.data.photoId}/complete`,
      );
      if (!done.ok) set(i, { state: "failed", message: done.error?.message });
      else set(i, { state: done.data?.duplicate ? "duplicate" : "done" });
    }
    onDone?.();
  }

  return (
    <div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic"
        multiple
        className="hidden"
        data-testid="photo-input"
        onChange={(e) => e.target.files && void upload(e.target.files)}
      />
      <button type="button" className={secondaryBtn} onClick={() => input.current?.click()}>
        {ct("photos.upload")}
      </button>
      {rows.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1 text-sm" data-testid="upload-list">
          {rows.map((r, i) => (
            <li key={i} className="flex justify-between gap-3 rounded-md bg-neutral-50 px-3 py-2">
              <span className="truncate">{r.name}</span>
              <span className={r.state === "failed" ? "text-red-700" : "text-neutral-700"}>
                {r.state === "uploading"
                  ? ct("photos.uploading")
                  : r.state === "done"
                    ? ct("photos.uploaded")
                    : r.state === "duplicate"
                      ? ct("photos.duplicate")
                      : `${ct("photos.failed")}${r.message ? `: ${r.message}` : ""}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
