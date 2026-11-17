import type { Db } from "@/lib/db/service";
import { systemClock, type Clock } from "@/lib/clock";
import { getConfig } from "@/lib/config";
import { enqueueJob, type Enqueue } from "@/jobs/queue";
import { WaClient } from "./client";
import { createWaHttp, type WaHttp } from "./http";

export interface WaDeps {
  db: Db;
  /** null when WhatsApp is not configured: every send becomes a quiet no-op. */
  client: WaClient | null;
  clock: Clock;
  enqueue: Enqueue;
  appUrl: string;
  /** Digits-only allowlist; enforced outside production (the test number allows at most 5). */
  allowed: string[];
  production: boolean;
  /** Set => push mode (approved template); empty => pull mode (docs/05). */
  briefTemplate: { name: string; lang: string } | null;
  /** Approved utility template that carries the device link outside the 24 h window (body variable {{1}} = link). */
  loginTemplate: { name: string; lang: string } | null;
  deviceLinkTtlMinutes: number;
}

export function createWaDeps(
  db: Db,
  overrides: Partial<WaDeps> & { http?: WaHttp | null } = {},
): WaDeps {
  const cfg = getConfig();
  const http = overrides.http === undefined ? createWaHttp() : overrides.http;
  const { http: _http, ...rest } = overrides;
  void _http;
  return {
    db,
    client: http && cfg.WA_PHONE_NUMBER_ID ? new WaClient(http, cfg.WA_PHONE_NUMBER_ID) : null,
    clock: systemClock,
    enqueue: (j) => enqueueJob(db, j),
    appUrl: cfg.NEXT_PUBLIC_APP_URL,
    allowed: cfg.WA_ALLOWED_NUMBERS.map((n) => n.replace(/\D/g, "")),
    production: cfg.VERCEL_ENV === "production",
    briefTemplate: cfg.WA_BRIEF_TEMPLATE
      ? { name: cfg.WA_BRIEF_TEMPLATE, lang: cfg.WA_TEMPLATE_LANG }
      : null,
    loginTemplate: cfg.WA_LOGIN_TEMPLATE
      ? { name: cfg.WA_LOGIN_TEMPLATE, lang: cfg.WA_TEMPLATE_LANG }
      : null,
    deviceLinkTtlMinutes: cfg.DEVICE_LINK_TTL_MIN,
    ...rest,
  };
}
