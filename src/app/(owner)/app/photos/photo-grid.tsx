"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { btnPrimary, btnSecondary } from "@/components/ui";
import { useT } from "@/lib/i18n/client";

interface Photo {
  id: string;
  status: string;
  url: string | null;
}

export default function PhotoGrid({ photos, canManage }: { photos: Photo[]; canManage: boolean }) {
  const { t } = useT();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  if (!photos.length)
    return <p className="py-10 text-center text-lg text-neutral-600">{t("photos.empty")}</p>;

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

  return (
    <ul className="mt-4 grid grid-cols-2 gap-3">
      {photos.map((p) => (
        <li key={p.id} className="overflow-hidden rounded-xl border border-neutral-300">
          <div className="aspect-square bg-neutral-200">
            {p.url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.url} alt="" loading="lazy" className="h-full w-full object-cover" />
            )}
          </div>
          <div className="flex flex-col gap-2 p-2">
            <span className="text-sm font-semibold">
              {t(p.status === "pending" ? "photos.pending" : "photos.approved")}
            </span>
            {canManage && (
              <button
                className={p.status === "pending" ? btnPrimary : btnSecondary}
                disabled={busy === p.id}
                onClick={() => void set(p.id, p.status === "pending" ? "approved" : "retired")}
              >
                {t(p.status === "pending" ? "photos.approve" : "photos.retire")}
              </button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
