import { Note, ScreenHeader } from "@/components/ui/screen";
import { signedUrl } from "@/core/storage";
import { createServiceClient } from "@/lib/db/service";
import { I18nProvider } from "@/lib/i18n/client";
import { getT } from "@/lib/i18n/server";
import { loadOwnerContext } from "../context";
import ProfileForm from "./profile-form";
import { AccountButton } from "./account-button";
import { ClerkShell } from "@/components/clerk-shell";
import { clerkEnabled } from "@/lib/auth/clerk";
import SettingsPanel from "./settings-panel";

export const dynamic = "force-dynamic";

// Profile & settings: what appears on the posters (editable by the owner), then app language, devices and setup.
export default async function SettingsPage() {
  const ctx = await loadOwnerContext();
  const { locale, t } = await getT();
  if (!ctx) return null;
  const svc = createServiceClient();
  const [{ data: devices }, { data: p }] = await Promise.all([
    ctx.db
      .from("push_subscriptions")
      .select("id, device_label, created_at")
      .eq("user_id", ctx.user.id)
      .order("created_at"),
    ctx.profile
      ? ctx.db.from("profiles").select("*").eq("id", ctx.profile.id).single()
      : Promise.resolve({ data: null }),
  ]);
  const { data: photo } = p?.profile_photo_id
    ? await svc
        .from("photos")
        .select("storage_path, status")
        .eq("id", p.profile_photo_id)
        .maybeSingle()
    : { data: null };
  const photoUrl = photo ? await signedUrl(svc, "photos", photo.storage_path) : null;
  return (
    <I18nProvider locale={locale}>
      <main className="pb-24">
        <ScreenHeader title={t("profile.title")} help={t("profile.help")} />
        <div className="px-4 pt-4">
          <Note tone="info" title={t("profile.futureTitle")}>
            {t("profile.futureNote")}
          </Note>
          {p && (
            <section className="mt-5">
              <ProfileForm
                profile={{
                  id: p.id,
                  name_hi: p.name_hi,
                  name_en: p.name_en,
                  designation_hi: p.designation_hi ?? "",
                  designation_en: p.designation_en ?? "",
                  constituency_hi: p.constituency_hi ?? "",
                  constituency_en: p.constituency_en ?? "",
                  primary_lang: p.primary_lang === "en" ? "en" : "hi",
                  brief_time: p.brief_time.slice(0, 5),
                  photoUrl,
                  photoPending: photo?.status === "pending",
                }}
              />
            </section>
          )}
          <hr className="my-8 border-slate-200" />
          <h2 className="text-xl font-bold">{t("settings.title")}</h2>
          {clerkEnabled() && (
            <section className="mb-6 flex items-center gap-3 rounded-2xl bg-white shadow-[0_1px_3px_rgba(26,28,43,0.08)] p-3">
              <ClerkShell>
                <AccountButton />
              </ClerkShell>
              <div>
                <p className="font-semibold">{t("account.title")}</p>
                <p className="text-sm text-neutral-600">{t("account.hint")}</p>
              </div>
            </section>
          )}
          <SettingsPanel
            locale={locale}
            devices={(devices ?? []).map((d) => ({ id: d.id, label: d.device_label ?? "—" }))}
          />
        </div>
      </main>
    </I18nProvider>
  );
}
