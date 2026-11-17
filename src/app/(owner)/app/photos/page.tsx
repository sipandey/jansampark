import Link from "next/link";
import { btnSecondary } from "@/components/ui";
import { cn } from "@/lib/utils";
import { signedUrls } from "@/core/storage";
import { createServiceClient } from "@/lib/db/service";
import { I18nProvider } from "@/lib/i18n/client";
import { getT } from "@/lib/i18n/server";
import { loadOwnerContext } from "../context";
import PhotoGrid from "./photo-grid";

export const dynamic = "force-dynamic";

// Photos: approved and pending photos for the profile. Uploads and tagging arrive with the console (M7) and
// AI4 (M8); the owner can approve or retire here (docs/08).
export default async function PhotosPage() {
  const ctx = await loadOwnerContext();
  const { locale, t } = await getT();
  if (!ctx?.profile) return <main className="p-6 text-lg">{t("photos.empty")}</main>;
  const { data: photos } = await ctx.db
    .from("photos")
    .select("id, storage_path, status")
    .eq("profile_id", ctx.profile.id)
    .in("status", ["pending", "approved"])
    .order("created_at", { ascending: false })
    .limit(60);
  const urls = await signedUrls(
    createServiceClient(),
    "photos",
    (photos ?? []).map((p) => p.storage_path),
  );
  const role = ctx.profiles.find((p) => p.id === ctx.profile!.id)?.role;
  return (
    <I18nProvider locale={locale}>
      <main className="px-4 pt-6">
        <h1 className="text-2xl font-bold text-[var(--accent)]">{t("photos.title")}</h1>
        <p className="mt-1 text-sm text-neutral-600">{t("photos.note")}</p>
        {(role === "owner" || role === "editor") && (
          <Link href="/app/recap/new" className={cn(btnSecondary, "mt-3 min-h-12")}>
            {t("photos.recap")}
          </Link>
        )}
        <PhotoGrid
          photos={(photos ?? []).map((p) => ({
            id: p.id,
            status: p.status,
            url: urls.get(p.storage_path) ?? null,
          }))}
          canManage={role === "owner" || role === "editor"}
        />
      </main>
    </I18nProvider>
  );
}
