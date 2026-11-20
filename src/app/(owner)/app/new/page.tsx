import { upcomingOccasions } from "@/core/custom/upcoming";
import { istDate } from "@/lib/clock";
import { createServiceClient } from "@/lib/db/service";
import { I18nProvider } from "@/lib/i18n/client";
import { getT } from "@/lib/i18n/server";
import { loadOwnerContext } from "../context";
import NewPostForm from "./new-post-form";

export const dynamic = "force-dynamic";

// New post (web parity with WhatsApp "नई पोस्ट"): a verified occasion from the next 30 days or a typed topic,
// plain template or AI scene with the owner's real photo (D-024).
export default async function NewPostPage({
  searchParams,
}: {
  searchParams: Promise<{ occasion?: string }>;
}) {
  const { occasion } = await searchParams;
  const ctx = await loadOwnerContext();
  const { locale, t } = await getT();
  if (!ctx?.profile) return <main className="p-6 text-lg">{t("brief.empty")}</main>;
  const list = await upcomingOccasions(createServiceClient(), ctx.profile.id, istDate(new Date()));
  return (
    <I18nProvider locale={locale}>
      <NewPostForm
        profileId={ctx.profile.id}
        profileName={locale === "hi" ? ctx.profile.name_hi : ctx.profile.name_en}
        profileSub={[
          locale === "hi" ? ctx.profile.designation_hi : ctx.profile.designation_en,
          locale === "hi" ? ctx.profile.constituency_hi : ctx.profile.constituency_en,
        ]
          .filter(Boolean)
          .join(", ")}
        occasions={list.map((o) => ({
          id: o.id,
          name: locale === "hi" ? o.name_hi : o.name_en,
          date: o.observed_on,
        }))}
        initialOccasion={list.some((o) => o.id === occasion) ? occasion! : null}
      />
    </I18nProvider>
  );
}
