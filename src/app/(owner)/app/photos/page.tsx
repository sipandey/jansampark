import Link from "next/link";
import { thumbPath } from "@/core/photos/ingest";
import { signedUrls } from "@/core/storage";
import { createServiceClient } from "@/lib/db/service";
import { I18nProvider } from "@/lib/i18n/client";
import { getT } from "@/lib/i18n/server";
import { loadOwnerContext } from "../context";
import PhotoGrid from "./photo-grid";

export const dynamic = "force-dynamic";

// Photos: the owner adds photos from the phone, approves or retires them, picks the profile photo, starts a recap.
// Uploaded photos stay pending until approved (AC8); only approved photos ever reach a poster.
export default async function PhotosPage({
  searchParams,
}: {
  searchParams: Promise<{ welcome?: string }>;
}) {
  const { welcome } = await searchParams;
  const ctx = await loadOwnerContext();
  const { locale, t } = await getT();
  if (!ctx?.profile) return <main className="p-6 text-lg">{t("photos.empty")}</main>;
  const svc = createServiceClient();
  const [{ data: photos }, { data: prof }] = await Promise.all([
    ctx.db
      .from("photos")
      .select("id, storage_path, status")
      .eq("profile_id", ctx.profile.id)
      .in("status", ["pending", "approved"])
      .order("created_at", { ascending: false })
      .limit(60),
    ctx.db.from("profiles").select("profile_photo_id").eq("id", ctx.profile.id).single(),
  ]);
  // Small thumbnails keep the grid light on slow networks; the grid falls back to an icon if one is missing.
  const urls = await signedUrls(svc, "photos", [
    ...(photos ?? []).map((p) => thumbPath(p.storage_path)),
    ...(photos ?? []).map((p) => p.storage_path), // older photos may have no thumbnail
  ]);
  const role = ctx.profiles.find((p) => p.id === ctx.profile!.id)?.role;
  return (
    <I18nProvider locale={locale}>
      <main className="px-4 pb-24 pt-6">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-bold text-[var(--accent)]">{t("photos.title")}</h1>
          <Link
            href="/app/recap/new"
            className="inline-flex min-h-12 items-center rounded-xl border-2 border-[var(--accent)] px-4 text-base font-semibold text-[var(--accent)]"
          >
            {t("brief.recap")}
          </Link>
        </div>
        {welcome && (
          <p
            className="mt-4 rounded-xl bg-white shadow-[0_1px_3px_rgba(26,28,43,0.08)] p-4 text-base"
            role="status"
          >
            {t("photos.welcome")}
          </p>
        )}
        <PhotoGrid
          profileId={ctx.profile.id}
          profilePhotoId={prof?.profile_photo_id ?? null}
          photos={(photos ?? []).map((p) => ({
            id: p.id,
            status: p.status,
            url: urls.get(thumbPath(p.storage_path)) ?? null,
            fallbackUrl: urls.get(p.storage_path) ?? null,
          }))}
          canManage={role === "owner" || role === "editor"}
        />
      </main>
    </I18nProvider>
  );
}
