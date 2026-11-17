import { getT } from "@/lib/i18n/server";

// Cached by the service worker and shown when a navigation fails offline.
export default async function Offline() {
  const { t } = await getT();
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-2xl font-bold text-[var(--accent)]">{t("offline.title")}</h1>
      <p className="text-lg">{t("offline.body")}</p>
      <a
        href="/app"
        className="flex h-12 items-center rounded-lg bg-[var(--accent)] px-6 text-lg font-semibold text-white"
      >
        {t("offline.retry")}
      </a>
    </main>
  );
}
