"use client";
import { useCallback, useEffect, useState } from "react";
import { ct, type ConsoleKey } from "@/lib/i18n/console";
import { cn } from "@/lib/utils";
import { api } from "./api";
import { PhotoUploader } from "./photo-uploader";
import { Chip, primaryBtn, secondaryBtn } from "./ui";

interface Photo {
  id: string;
  status: "pending" | "approved" | "retired";
  source: string;
  tags: Record<string, unknown> | null;
  quality: number | null;
  thumbUrl: string | null;
}

const FILTERS = ["pending", "approved", "retired"] as const;
const SOURCE: Record<string, ConsoleKey> = {
  whatsapp: "photos.fromWhatsapp",
  console: "photos.fromConsole",
  pwa: "photos.fromPwa",
};

/** Photo library (wireframe 13): filter, tag chips, quality, source, approve / reject, upload. */
export function PhotoLibrary({
  profileId,
  supabaseUrl,
  supabaseKey,
}: {
  profileId: string;
  supabaseUrl: string;
  supabaseKey: string;
}) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("pending");
  const [photos, setPhotos] = useState<Photo[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await api<{ photos: Photo[] }>(
      "GET",
      `/api/profiles/${profileId}/photos?status=${filter}`,
    );
    setPhotos(res.data?.photos ?? []);
  }, [profileId, filter]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function setStatus(id: string, status: "approved" | "retired") {
    setBusy(id);
    await api("PATCH", `/api/photos/${id}`, { status });
    setBusy(null);
    await load();
  }
  async function approveAll() {
    for (const p of photos ?? []) await api("PATCH", `/api/photos/${p.id}`, { status: "approved" });
    await load();
  }

  const tags = (t: Photo["tags"]) => {
    if (!t || !t.tagged) return [] as string[];
    const out: string[] = [];
    for (const k of ["attire", "setting", "event_type", "mood"])
      if (typeof t[k] === "string" && t[k] !== "unknown" && t[k] !== "other")
        out.push(String(t[k]));
    if (Array.isArray(t.issues)) out.push(...(t.issues as string[]).map((i) => `⚠ ${i}`));
    return out;
  };

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2" role="tablist">
          {FILTERS.map((f) => (
            <button
              key={f}
              role="tab"
              aria-selected={filter === f}
              onClick={() => setFilter(f)}
              className={cn(
                "min-h-12 rounded-full border px-5 text-base font-medium",
                filter === f
                  ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                  : "border-neutral-400",
              )}
            >
              {ct(`photos.${f}`)}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          {filter === "pending" && (photos?.length ?? 0) > 0 && (
            <button className={secondaryBtn} onClick={() => void approveAll()}>
              {ct("photos.approveAll")}
            </button>
          )}
          <PhotoUploader
            profileId={profileId}
            supabaseUrl={supabaseUrl}
            supabaseKey={supabaseKey}
            onDone={() => void load()}
          />
        </div>
      </div>

      {photos && photos.length === 0 && (
        <p className="py-12 text-center text-neutral-600">{ct("photos.empty")}</p>
      )}
      <ul
        className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4"
        data-testid="photo-grid"
      >
        {(photos ?? []).map((p) => (
          <li
            key={p.id}
            data-testid="photo-card"
            className="overflow-hidden rounded-xl border border-neutral-300"
          >
            <div className="aspect-square bg-neutral-200">
              {p.thumbUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={p.thumbUrl}
                  alt=""
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              )}
            </div>
            <div className="flex flex-col gap-2 p-3">
              <div className="flex flex-wrap gap-1">
                {tags(p.tags).map((t) => (
                  <span key={t} className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs">
                    {t}
                  </span>
                ))}
                {!(p.tags as { tagged_at?: string } | null)?.tagged_at && (
                  <span className="text-xs text-neutral-500">{ct("photos.untagged")}</span>
                )}
              </div>
              <div className="flex items-center justify-between text-xs text-neutral-700">
                <span>
                  {p.quality !== null ? ct("photos.quality", { q: p.quality.toFixed(2) }) : ""}
                </span>
                <Chip>{ct(SOURCE[p.source] ?? "photos.fromConsole")}</Chip>
              </div>
              {p.status === "pending" ? (
                <div className="flex gap-2">
                  <button
                    className={cn(primaryBtn, "flex-1")}
                    disabled={busy === p.id}
                    onClick={() => void setStatus(p.id, "approved")}
                  >
                    {ct("photos.approve")}
                  </button>
                  <button
                    className={cn(secondaryBtn, "flex-1")}
                    disabled={busy === p.id}
                    onClick={() => void setStatus(p.id, "retired")}
                  >
                    {ct("photos.reject")}
                  </button>
                </div>
              ) : p.status === "approved" ? (
                <button
                  className={secondaryBtn}
                  disabled={busy === p.id}
                  onClick={() => void setStatus(p.id, "retired")}
                >
                  {ct("photos.retire")}
                </button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
