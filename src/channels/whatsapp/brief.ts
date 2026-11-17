import { log } from "@/lib/log";
import { sendBriefCards } from "./cards";
import type { WaDeps } from "./deps";
import { sendWa, windowOpen } from "./send";

/**
 * WhatsApp part of the morning brief (docs/05 "Modes"):
 *  - push mode (WA_BRIEF_TEMPLATE set): send the approved `brief_ready` template; the user's quick-reply opens the window.
 *  - pull mode: free-form cards, but only while the 24 h window is open (last inbound < 23 h); otherwise skip WhatsApp
 *    and rely on the web push.
 */
export async function notifyBriefWhatsApp(
  deps: WaDeps,
  profile: { id: string; name_hi: string; whatsapp_e164: string | null },
  date: string,
  count: number,
): Promise<"template" | "cards" | "skipped"> {
  if (!profile.whatsapp_e164 || !deps.client) return "skipped";
  if (deps.briefTemplate) {
    const res = await sendWa(deps, {
      to: profile.whatsapp_e164,
      profileId: profile.id,
      purpose: "brief_notice",
      payload: {
        kind: "template",
        name: deps.briefTemplate.name,
        lang: deps.briefTemplate.lang,
        bodyParams: [profile.name_hi, String(count)],
      },
    });
    return res.sent ? "template" : "skipped";
  }
  if (!(await windowOpen(deps, profile.whatsapp_e164))) {
    log.info("whatsapp brief skipped: window closed (pull mode)", { profileId: profile.id });
    return "skipped";
  }
  await sendBriefCards(deps, { to: profile.whatsapp_e164, profileId: profile.id, date });
  return "cards";
}
