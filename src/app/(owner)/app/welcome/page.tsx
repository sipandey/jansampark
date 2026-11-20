import { redirect } from "next/navigation";
import { createServiceClient } from "@/lib/db/service";
import { I18nProvider } from "@/lib/i18n/client";
import { getT } from "@/lib/i18n/server";
import { loadOwnerContext } from "../context";
import WelcomeForm from "./welcome-form";

export const dynamic = "force-dynamic";

// First run after sign-up: the representative sets up the profile that goes on every poster (self-serve, no office).
export default async function WelcomePage() {
  const ctx = await loadOwnerContext();
  const { locale } = await getT();
  if (ctx?.profiles.length) redirect("/app");
  const { data: regions } = await createServiceClient()
    .from("regions")
    .select("id, name_hi, name_en")
    .order("name_en");
  return (
    <I18nProvider locale={locale}>
      <WelcomeForm
        regions={(regions ?? []).map((r) => ({
          id: r.id,
          name: locale === "hi" ? r.name_hi : r.name_en,
        }))}
      />
    </I18nProvider>
  );
}
