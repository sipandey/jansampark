import { I18nProvider } from "@/lib/i18n/client";
import { getT } from "@/lib/i18n/server";
import { loadOwnerContext } from "../context";
import SetupCards from "./setup-cards";

export const dynamic = "force-dynamic";

// Screen 1 — Setup: install to the home screen + morning notifications, with a Skip link.
export default async function SetupPage() {
  const ctx = await loadOwnerContext();
  const { locale, t } = await getT();
  const time = ctx?.profile ? ctx.profile.brief_time.slice(0, 5) : "06:30";
  return (
    <I18nProvider locale={locale}>
      <main className="px-4 pb-10 pt-8">
        <h1 className="text-2xl font-bold text-[var(--accent)]">{t("setup.title")}</h1>
        <SetupCards briefTime={time} />
      </main>
    </I18nProvider>
  );
}
