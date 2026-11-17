import { t } from "@/lib/i18n";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-4xl font-bold text-[var(--accent)]">{t("home.title")}</h1>
      <p className="text-lg text-neutral-700">{t("home.tagline")}</p>
      <p className="rounded-full bg-neutral-100 px-4 py-2 text-base">{t("home.status")}</p>
    </main>
  );
}
