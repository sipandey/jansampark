"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { btnPrimary, btnSecondary } from "@/components/ui";
import { ImageIcon, PlusIcon } from "@/components/ui/icons";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

interface Photo {
  id: string;
  status: string;
  url: string | null;
  fallbackUrl?: string | null;
}

const MIME = ["image/jpeg", "image/png", "image/webp", "image/heic"];

function Thumb({ urls }: { urls: (string | null)[] }) {
  const list = urls.filter((u): u is string => Boolean(u));
  const [i, setI] = useState(0);
  const img = useRef<HTMLImageElement>(null);
  // An image that failed before hydration never fires onError for React: check once after mount.
  useEffect(() => {
    const el = img.current;
    if (el && el.complete && el.naturalWidth === 0) setI((n) => n + 1);
  }, [i]);
  const url = list[i];
  if (!url)
    return (
      <div className="flex h-full w-full items-center justify-center text-stone-400">
        <ImageIcon />
      </div>
    );
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={img}
      src={url}
      alt=""
      loading="lazy"
      className="h-full w-full object-cover"
      onError={() => setI(i + 1)}
    />
  );
}

export default function PhotoGrid({
  profileId,
  photos,
  canManage,
  profilePhotoId,
}: {
  profileId: string;
  photos: Photo[];
  canManage: boolean;
  profilePhotoId: string | null;
}) {
  const { t } = useT();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function set(id: string, status: "approved" | "retired") {
    setBusy(id);
    await fetch(`/api/photos/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status }),
    });
    setBusy(null);
    router.refresh();
  }

  async function makeProfile(id: string) {
    setBusy(id);
    await fetch(`/api/profiles/${profileId}/me`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ profile_photo_id: id }),
    });
    setBusy(null);
    router.refresh();
  }

  // Direct upload to private storage: slot -> PUT -> complete (validated, de-duplicated, thumbnailed, tagged).
  async function upload(files: FileList) {
    setUploading(true);
    setError(null);
    let failed = false;
    for (const file of Array.from(files).slice(0, 20)) {
      const mime = MIME.includes(file.type) ? file.type : "image/jpeg";
      const slot = await fetch(`/api/profiles/${profileId}/photos/upload-url`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mime, source: "pwa" }),
      }).catch(() => null);
      if (!slot?.ok) {
        failed = true;
        continue;
      }
      const { photoId, signedUrl } = (await slot.json()) as { photoId: string; signedUrl: string };
      const put = await fetch(signedUrl, {
        method: "PUT",
        headers: { "content-type": mime },
        body: file,
      }).catch(() => null);
      const done = put?.ok
        ? await fetch(`/api/photos/${photoId}/complete`, { method: "POST" }).catch(() => null)
        : null;
      if (!done?.ok) failed = true;
    }
    setUploading(false);
    if (failed) setError(t("photos.uploadFailed"));
    if (input.current) input.current.value = "";
    router.refresh();
  }

  return (
    <div className="mt-4 flex flex-col gap-4">
      {canManage && (
        <div>
          <input
            ref={input}
            id="photo-upload"
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            onChange={(e) => e.target.files?.length && void upload(e.target.files)}
          />
          <label
            htmlFor="photo-upload"
            className={cn(
              btnPrimary,
              "min-h-14 w-full cursor-pointer gap-2 text-lg",
              uploading && "opacity-60",
            )}
          >
            <PlusIcon />
            {uploading ? t("photos.uploading") : t("photos.upload")}
          </label>
          <p className="mt-2 text-sm text-stone-600">{t("photos.hint")}</p>
          {error && (
            <p
              role="alert"
              className="mt-2 rounded-xl bg-white shadow-[0_1px_3px_rgba(26,28,43,0.08)] p-2 text-sm"
            >
              {error}
            </p>
          )}
        </div>
      )}
      {!photos.length ? (
        <p className="py-10 text-center text-lg text-stone-600">{t("photos.empty")}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3">
          {photos.map((p) => (
            <li
              key={p.id}
              className="overflow-hidden rounded-2xl bg-white shadow-[0_1px_3px_rgba(26,28,43,0.08)]"
            >
              <div className="relative aspect-square bg-stone-200">
                <Thumb urls={[p.url, p.fallbackUrl ?? null]} />
                {p.id === profilePhotoId && (
                  <span className="absolute left-2 top-2 rounded-full bg-[var(--accent)] px-2 py-0.5 text-xs font-semibold text-white">
                    {t("photos.isProfile")}
                  </span>
                )}
              </div>
              <div className="flex flex-col gap-2 p-2">
                <span className="text-sm font-semibold">
                  {t(p.status === "pending" ? "photos.pending" : "photos.approved")}
                </span>
                {canManage && (
                  <>
                    <button
                      className={p.status === "pending" ? btnPrimary : btnSecondary}
                      disabled={busy === p.id}
                      onClick={() =>
                        void set(p.id, p.status === "pending" ? "approved" : "retired")
                      }
                    >
                      {t(p.status === "pending" ? "photos.approve" : "photos.retire")}
                    </button>
                    {p.id !== profilePhotoId && (
                      <button
                        className={btnSecondary}
                        disabled={busy === p.id}
                        onClick={() => void makeProfile(p.id)}
                      >
                        {t("photos.makeProfile")}
                      </button>
                    )}
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
