import { I18nProvider } from "@/lib/i18n/client";
import { getT } from "@/lib/i18n/server";
import { loadOwnerContext } from "../context";
import SettingsPanel from "./settings-panel";

export const dynamic = "force-dynamic";

// Settings: language, brief time (read-only, set by the office), notification devices, install/notification setup.
export default async function SettingsPage() {
  const ctx = await loadOwnerContext();
  const { locale, t } = await getT();
  if (!ctx) return null;
  const { data: devices } = await ctx.db
    .from("push_subscriptions")
    .select("id, device_label, created_at")
    .eq("user_id", ctx.user.id)
    .order("created_at");
  return (
    <I18nProvider locale={locale}>
      <main className="px-4 pt-6">
        <h1 className="text-2xl font-bold text-[var(--accent)]">{t("settings.title")}</h1>
        <SettingsPanel
          locale={locale}
          briefTime={ctx.profile?.brief_time.slice(0, 5) ?? ""}
          devices={(devices ?? []).map((d) => ({ id: d.id, label: d.device_label ?? "—" }))}
        />
      </main>
    </I18nProvider>
  );
}
