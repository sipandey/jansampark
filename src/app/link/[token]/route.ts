import { NextResponse } from "next/server";
import { consumeDeviceLink } from "@/core/device-links";
import { createCookieClient } from "@/lib/db/server";
import { createServiceClient } from "@/lib/db/service";
import { t } from "@/lib/i18n";
import { log } from "@/lib/log";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

// Link-preview crawlers (WhatsApp, Facebook, ...) fetch URLs when a message is sent. They must not
// burn the one-time token, so they get the same neutral page real failures get, without consuming.
const PREVIEW_BOT =
  /WhatsApp|facebookexternalhit|Facebot|Twitterbot|TelegramBot|Slackbot|LinkedInBot/i;

function page(status: number, title: string, body: string) {
  const html = `<!doctype html><html lang="hi"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${title}</title></head><body style="font-family:system-ui,sans-serif;max-width:28rem;margin:4rem auto;padding:0 1.25rem;text-align:center">
<h1 style="color:#0f172a">${title}</h1><p style="font-size:1.125rem">${body}</p></body></html>`;
  return new Response(html, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
    },
  });
}

// GET /link/[token] — exchange a one-time device link for a normal Supabase session (CH5, AC1).
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (PREVIEW_BOT.test(request.headers.get("user-agent") ?? "")) {
    return page(200, t("app.name"), t("link.preview"));
  }

  // Guessing protection: tokens are 256-bit, this only slows floods (best effort, see lib/rate-limit).
  if (!rateLimit(`link:${clientIp(request)}`, 30, 60_000).ok)
    return page(429, t("link.invalid.title"), t("link.invalid.body"));
  const invalid = () => page(410, t("link.invalid.title"), t("link.invalid.body"));
  const consumed = await consumeDeviceLink(createServiceClient(), token);
  if (!consumed) return invalid();

  const supabase = await createCookieClient();
  const { error } = await supabase.auth.verifyOtp({
    type: "magiclink",
    token_hash: consumed.magicTokenHash,
  });
  if (error) {
    log.warn("device link session exchange failed", { code: error.code });
    return invalid();
  }
  return NextResponse.redirect(new URL("/app", request.url), 303);
}
