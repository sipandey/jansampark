import type { Metadata } from "next";
import Link from "next/link";
import { UpdateBanner } from "@/components/pwa/banners";
import { ServiceWorkerRegister } from "@/components/pwa/pwa";
import { I18nProvider } from "@/lib/i18n/client";
import { getT } from "@/lib/i18n/server";
import { loadOwnerContext } from "./context";
import { BottomNav, ProfileSwitcher } from "./chrome";

export const metadata: Metadata = { title: "जनसंपर्क", manifest: "/manifest.webmanifest" };

export default async function OwnerLayout({ children }: { children: React.ReactNode }) {
  const ctx = await loadOwnerContext();
  const { locale, t } = await getT();
  if (!ctx) {
    // Owners have no password: a missing or expired device link means "ask your office for a new one".
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-lg">{t("link.expired")}</p>
        <Link href="/login" className="text-base text-neutral-600 underline">
          {t("link.staff")}
        </Link>
      </main>
    );
  }
  return (
    <I18nProvider locale={locale}>
      <ServiceWorkerRegister />
      <div className="mx-auto min-h-dvh max-w-md bg-[var(--ground)] pb-24">
        <UpdateBanner />
        {ctx.profiles.length > 1 && ctx.profile && (
          <ProfileSwitcher
            profiles={ctx.profiles.map((p) => ({
              id: p.id,
              name: locale === "hi" ? p.name_hi : p.name_en,
            }))}
            current={ctx.profile.id}
          />
        )}
        {children}
      </div>
      <BottomNav />
    </I18nProvider>
  );
}
