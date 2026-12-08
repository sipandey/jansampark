"use client";
import { useState } from "react";
import { btnPrimary, btnSecondary } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { isIos, useAppUpdate, useBrowserValue, useInstall, usePush } from "./pwa";

const DISMISS_KEY = "js_install_dismissed";

/** D-033: shown when a newer deployment is live and the app was away only briefly (it reloads by itself otherwise). */
export function UpdateBanner() {
  const { t } = useT();
  const { available, reload } = useAppUpdate();
  if (!available) return null;
  return (
    <div
      data-testid="update-banner"
      role="status"
      className="sticky top-0 z-40 flex items-center justify-between gap-3 bg-[var(--accent)] px-4 py-3 text-white"
    >
      <span className="text-base">{t("banner.updateTitle")}</span>
      <button
        className="min-h-11 rounded-lg bg-white px-4 text-base font-semibold text-[var(--accent)]"
        onClick={reload}
      >
        {t("banner.update")}
      </button>
    </div>
  );
}

/** Install banner on Today: Android prompt via beforeinstallprompt; iOS gets the manual Add-to-Home-Screen hint. */
export function InstallBanner() {
  const { t } = useT();
  const { canInstall, installed, install } = useInstall();
  const stored = useBrowserValue(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      return false;
    }
  }, true);
  const [override, setDismissed] = useState<boolean | null>(null);
  const dismissed = override ?? stored;
  const ios = useBrowserValue(isIos, false);
  if (installed || dismissed || (!canInstall && !ios)) return null;
  return (
    <section
      data-testid="install-banner"
      className="mx-4 mb-3 rounded-2xl bg-white p-4 shadow-[0_1px_3px_rgba(26,28,43,0.08)]"
    >
      <h2 className="text-base font-semibold">{t("banner.installTitle")}</h2>
      <p className="mt-1 text-sm text-stone-700">
        {ios ? t("setup.installIos") : t("banner.installBody")}
      </p>
      <div className="mt-3 flex gap-2">
        {canInstall && (
          <button className={btnPrimary} onClick={() => void install()}>
            {t("banner.install")}
          </button>
        )}
        <button
          className={btnSecondary}
          onClick={() => {
            try {
              localStorage.setItem(DISMISS_KEY, "1");
            } catch {}
            setDismissed(true);
          }}
        >
          {t("banner.later")}
        </button>
      </div>
    </section>
  );
}

const PROMPTED_KEY = "js_push_prompted";

/** Asked once, right after the FIRST approval (never on first load), docs/08. */
export function PushPrompt({ onDone }: { onDone: () => void }) {
  const { t } = useT();
  const { state, subscribe } = usePush();
  if (
    state === "unsupported" ||
    state === "denied" ||
    state === "granted" ||
    state === "unavailable"
  )
    return null;
  const finish = () => {
    try {
      localStorage.setItem(PROMPTED_KEY, "1");
    } catch {}
    onDone();
  };
  return (
    <section
      data-testid="push-prompt"
      className="mx-4 my-3 rounded-2xl bg-white p-4 shadow-[0_1px_3px_rgba(26,28,43,0.08)]"
    >
      <h2 className="text-base font-semibold">{t("push.promptTitle")}</h2>
      <p className="mt-1 text-sm text-stone-700">{t("push.promptBody")}</p>
      <div className="mt-3 flex gap-2">
        <button
          className={btnPrimary}
          onClick={async () => {
            await subscribe();
            finish();
          }}
        >
          {t("push.allow")}
        </button>
        <button className={btnSecondary} onClick={finish}>
          {t("push.no")}
        </button>
      </div>
    </section>
  );
}

export const shouldPromptPush = (): boolean => {
  try {
    return localStorage.getItem(PROMPTED_KEY) !== "1";
  } catch {
    return true;
  }
};
