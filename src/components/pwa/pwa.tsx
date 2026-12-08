"use client";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { BUILD_ID, isNewBuild, shouldAutoReload } from "@/lib/build";

const noSubscribe = () => () => {};
/** Reads a browser-only value without a hydration mismatch (server renders `server`). `get` must return a primitive. */
export function useBrowserValue<T extends string | number | boolean>(get: () => T, server: T): T {
  return useSyncExternalStore(noSubscribe, get, () => server);
}

export function useStandalone(): boolean {
  return useBrowserValue(
    () =>
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true,
    false,
  );
}

export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

/** Registers /sw.js once (CH1). Safe to render on every owner page. `updateViaCache: "none"` makes every update check
 * fetch sw.js from the network (D-033). */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
    }
  }, []);
  return null;
}

const UPDATE_CHECK_MIN_GAP_MS = 60_000;

/**
 * D-033: an installed app is kept in memory by the phone, so reopening it shows the code it loaded days ago. Each
 * time it comes back to the screen (and once on load) this asks the server which deployment is live and refreshes
 * the service worker. After a long time away it reloads at once; after a short switch it only reports the update,
 * so the caller can offer a button and nothing typed is lost.
 */
export function useAppUpdate(): { available: boolean; reload: () => void } {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    let hiddenAt: number | null = null;
    let lastCheck = 0;

    const check = async (hiddenForMs: number) => {
      const now = Date.now();
      if (now - lastCheck < UPDATE_CHECK_MIN_GAP_MS) return;
      lastCheck = now;
      navigator.serviceWorker
        ?.getRegistration()
        .then((reg) => reg?.update())
        .catch(() => {});
      try {
        const res = await fetch("/api/version", { cache: "no-store" });
        if (!res.ok) return;
        const { buildId } = (await res.json()) as { buildId?: string };
        if (!isNewBuild(BUILD_ID, buildId)) return;
        if (shouldAutoReload(hiddenForMs)) window.location.reload();
        else setAvailable(true);
      } catch {
        // Offline or a cold function: try again on the next resume.
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") hiddenAt = Date.now();
      else {
        void check(hiddenAt === null ? 0 : Date.now() - hiddenAt);
        hiddenAt = null;
      }
    };
    // iOS restores a home-screen app from the back-forward cache without a visibility change.
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) void check(Number.POSITIVE_INFINITY);
    };

    void check(0);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);
  return { available, reload: useCallback(() => window.location.reload(), []) };
}

interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** Android Chrome install prompt (`beforeinstallprompt`); iOS needs manual "Add to Home Screen". */
export function useInstall() {
  const [event, setEvent] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const standalone = useStandalone();
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvent(e as InstallEvent);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  const install = useCallback(async () => {
    if (!event) return;
    await event.prompt();
    const { outcome } = await event.userChoice;
    if (outcome === "accepted") setInstalled(true);
    setEvent(null);
  }, [event]);
  return { canInstall: event !== null, installed: installed || standalone, install };
}

const b64ToUint8 = (b64: string) => {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

export type PushState = "unsupported" | "default" | "granted" | "denied" | "unavailable";

const browserPushState = (): PushState =>
  !("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)
    ? "unsupported"
    : (Notification.permission as PushState);

/** Web Push subscription (CH2). Must be called from a user gesture; iOS only works once installed (standalone). */
export function usePush() {
  const initial = useBrowserValue<PushState>(browserPushState, "default");
  const [override, setState] = useState<PushState | null>(null);
  const state = override ?? initial;

  const subscribe = useCallback(async (): Promise<boolean> => {
    try {
      const keyRes = await fetch("/api/push/vapid-key");
      if (!keyRes.ok) {
        setState("unavailable");
        return false;
      }
      const { key } = (await keyRes.json()) as { key: string };
      const permission = await Notification.requestPermission();
      setState(permission as PushState);
      if (permission !== "granted") return false;
      const reg = await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: b64ToUint8(key),
        }));
      const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      const res = await fetch("/api/push/subscriptions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          endpoint: json.endpoint,
          keys: json.keys,
          deviceLabel: navigator.userAgent.slice(0, 80),
        }),
      });
      return res.ok;
    } catch {
      return false;
    }
  }, []);
  return { state, subscribe };
}
