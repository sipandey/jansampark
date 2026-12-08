"use client";
import Link from "next/link";
import { btnPrimary } from "@/components/ui";
import { isIos, useBrowserValue, useInstall, usePush } from "@/components/pwa/pwa";
import { useT } from "@/lib/i18n/client";

export default function SetupCards({ briefTime }: { briefTime: string }) {
  const { t } = useT();
  const { canInstall, installed, install } = useInstall();
  const { state, subscribe } = usePush();
  const ios = useBrowserValue(isIos, false);
  return (
    <div className="mt-6 flex flex-col gap-4">
      <section className="rounded-2xl bg-white shadow-[0_1px_3px_rgba(26,28,43,0.08)] p-4">
        <h2 className="text-lg font-bold">{t("setup.installTitle")}</h2>
        <p className="mt-2 text-base text-stone-700">
          {installed ? t("setup.installed") : ios ? t("setup.installIos") : t("setup.installHint")}
        </p>
        {canInstall && !installed && (
          <button className={`${btnPrimary} mt-3 w-full`} onClick={() => void install()}>
            {t("setup.installButton")}
          </button>
        )}
      </section>
      <section className="rounded-2xl bg-white shadow-[0_1px_3px_rgba(26,28,43,0.08)] p-4">
        <h2 className="text-lg font-bold">{t("setup.notifTitle")}</h2>
        <p className="mt-2 text-base text-stone-700">{t("setup.notifBody", { time: briefTime })}</p>
        {state === "granted" ? (
          <p className="mt-3 font-semibold text-green-800">{t("setup.notifOn")}</p>
        ) : state === "denied" ? (
          <p className="mt-3 text-stone-700">{t("setup.notifBlocked")}</p>
        ) : state === "unsupported" || state === "unavailable" ? (
          <p className="mt-3 text-stone-700">{t("setup.notifUnsupported")}</p>
        ) : (
          <button className={`${btnPrimary} mt-3 w-full`} onClick={() => void subscribe()}>
            {t("setup.notifAllow")}
          </button>
        )}
      </section>
      <Link
        href="/app"
        className="flex min-h-12 items-center justify-center text-base font-medium text-stone-700 underline"
      >
        {state === "granted" ? t("setup.done") : t("setup.skip")}
      </Link>
    </div>
  );
}
