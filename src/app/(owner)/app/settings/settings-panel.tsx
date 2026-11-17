"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { btnSecondary } from "@/components/ui";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";
import { LOCALE_COOKIE, type Locale } from "@/lib/i18n";

export default function SettingsPanel({
  locale,
  briefTime,
  devices,
}: {
  locale: Locale;
  briefTime: string;
  devices: { id: string; label: string }[];
}) {
  const { t } = useT();
  const router = useRouter();
  return (
    <div className="mt-6 flex flex-col gap-6">
      <section>
        <h2 className="text-lg font-bold">{t("settings.language")}</h2>
        <div className="mt-2 inline-flex overflow-hidden rounded-xl border border-neutral-400">
          {(["hi", "en"] as const).map((l) => (
            <button
              key={l}
              aria-pressed={locale === l}
              className={cn(
                "min-h-12 px-6 text-base font-medium",
                locale === l ? "bg-[var(--accent)] text-white" : "bg-white",
              )}
              onClick={() => {
                document.cookie = `${LOCALE_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
                router.refresh();
              }}
            >
              {l === "hi" ? "हिंदी" : "English"}
            </button>
          ))}
        </div>
      </section>
      <section>
        <h2 className="text-lg font-bold">{t("settings.briefTime")}</h2>
        <p className="mt-1 text-xl">{briefTime}</p>
      </section>
      <section>
        <h2 className="text-lg font-bold">{t("settings.devices")}</h2>
        {devices.length === 0 ? (
          <p className="mt-1 text-neutral-600">{t("settings.noDevices")}</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-2">
            {devices.map((d) => (
              <li
                key={d.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-neutral-300 p-2"
              >
                <span className="min-w-0 truncate text-sm">{d.label}</span>
                <button
                  className={btnSecondary}
                  onClick={async () => {
                    await fetch("/api/me/devices", {
                      method: "DELETE",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify({ id: d.id }),
                    });
                    router.refresh();
                  }}
                >
                  {t("settings.remove")}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Link href="/app/setup" className={btnSecondary}>
        {t("settings.setup")}
      </Link>
    </div>
  );
}
