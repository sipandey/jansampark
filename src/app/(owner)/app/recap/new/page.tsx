import { signedUrls } from "@/core/storage";
import { ScreenHeader } from "@/components/ui/screen";
import { createServiceClient } from "@/lib/db/service";
import { I18nProvider } from "@/lib/i18n/client";
import { getT } from "@/lib/i18n/server";
import { loadOwnerContext } from "../../context";
import RecapForm from "./recap-form";

export const dynamic = "force-dynamic";

// Event recap (FR10): pick approved photos, optional title, submit, watch progress (docs/08).
export default async function NewRecapPage() {
  const ctx = await loadOwnerContext();
  const { locale, t } = await getT();
  if (!ctx?.profile) return <main className="p-6 text-lg">{t("photos.empty")}</main>;
  const { data: photos } = await ctx.db
    .from("photos")
    .select("id, storage_path")
    .eq("profile_id", ctx.profile.id)
    .eq("status", "approved")
    .order("created_at", { ascending: false })
    .limit(60);
  const urls = await signedUrls(
    createServiceClient(),
    "photos",
    (photos ?? []).map((p) => p.storage_path),
  );
  return (
    <I18nProvider locale={locale}>
      <ScreenHeader title={t("recap.title")} back="/app" />
      <main className="px-4 pb-32 pt-3">
        <RecapForm
          profileId={ctx.profile.id}
          photos={(photos ?? []).map((p) => ({ id: p.id, url: urls.get(p.storage_path) ?? null }))}
        />
      </main>
    </I18nProvider>
  );
}
