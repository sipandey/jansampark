import { sendNotification, setVapidDetails } from "web-push";
import type { Db } from "@/lib/db/service";
import { getConfig } from "@/lib/config";
import { log } from "@/lib/log";

// Web Push (CH2, docs/08). The payload never contains caption text or names: only a count and a link.

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}
export interface PushSubscriptionRow {
  id: string;
  endpoint: string;
  keys: { p256dh: string; auth: string };
}
export type PushResult = { ok: true } | { ok: false; status: number };
export interface PushSender {
  send(sub: PushSubscriptionRow, payload: PushPayload): Promise<PushResult>;
}

/** Real sender over the `web-push` library; null when VAPID keys are not configured (push is then skipped). */
export function createWebPushSender(): PushSender | null {
  const cfg = getConfig();
  if (!cfg.VAPID_PUBLIC_KEY || !cfg.VAPID_PRIVATE_KEY || !cfg.VAPID_SUBJECT) return null;
  setVapidDetails(cfg.VAPID_SUBJECT, cfg.VAPID_PUBLIC_KEY, cfg.VAPID_PRIVATE_KEY);
  return {
    async send(sub, payload) {
      try {
        await sendNotification(
          { endpoint: sub.endpoint, keys: sub.keys },
          JSON.stringify(payload),
          { TTL: 6 * 3600, urgency: "high" },
        );
        return { ok: true };
      } catch (e) {
        return { ok: false, status: (e as { statusCode?: number }).statusCode ?? 0 };
      }
    },
  };
}

export const briefPayload = (count: number, date: string): PushPayload => ({
  title: "जनसंपर्क",
  body: `आज के लिए ${count} पोस्ट तैयार हैं`,
  url: "/app?from=push",
  tag: `brief-${date}`, // a repeat replaces the earlier notification
});

/** Sends to every subscription of the given users. 404/410 means the browser dropped it: delete the subscription. */
export async function sendPushToUsers(
  db: Db,
  sender: PushSender,
  userIds: string[],
  payload: PushPayload,
): Promise<{ sent: number; removed: number; failed: number }> {
  const out = { sent: 0, removed: 0, failed: 0 };
  if (!userIds.length) return out;
  const { data: subs } = await db
    .from("push_subscriptions")
    .select("id, endpoint, keys")
    .in("user_id", userIds);
  for (const s of subs ?? []) {
    const res = await sender.send(
      { id: s.id, endpoint: s.endpoint, keys: s.keys as PushSubscriptionRow["keys"] },
      payload,
    );
    if (res.ok) {
      out.sent++;
      await db
        .from("push_subscriptions")
        .update({ last_ok_at: new Date().toISOString() })
        .eq("id", s.id);
    } else if (res.status === 404 || res.status === 410) {
      out.removed++;
      await db.from("push_subscriptions").delete().eq("id", s.id);
    } else {
      out.failed++;
      log.warn("push send failed", { status: res.status });
    }
  }
  return out;
}
