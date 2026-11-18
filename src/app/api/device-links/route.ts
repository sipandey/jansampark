import { z } from "zod";
import { createWaDeps } from "@/channels/whatsapp/deps";
import { copy } from "@/channels/whatsapp/copy";
import { profileLang, runWithLang } from "@/channels/whatsapp/lang";
import { sendWa } from "@/channels/whatsapp/send";
import { createDeviceLink } from "@/core/device-links";
import { requireProfileRole, requireUser } from "@/lib/auth/session";
import { getConfig } from "@/lib/config";
import { createServiceClient } from "@/lib/db/service";
import { handle, HttpError } from "@/lib/errors";

export const runtime = "nodejs";

const body = z.object({ profileId: z.string().uuid() });

// POST /api/device-links — an editor of the profile creates a one-time sign-in link for the owner (CH5) and it is
// sent over WhatsApp: as a template when `WA_LOGIN_TEMPLATE` is configured (works outside the 24 h window), else
// free-form while the owner's window is open. The token is returned ONLY outside production (for local dev).
export async function POST(request: Request) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const parsed = body.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "bad_request", "profileId is required");
    await requireProfileRole(ctx, parsed.data.profileId, "editor");

    const cfg = getConfig();
    const db = createServiceClient();
    const link = await createDeviceLink(db, {
      profileId: parsed.data.profileId,
      createdBy: ctx.user.id,
      ttlMinutes: cfg.DEVICE_LINK_TTL_MIN,
    });
    const url = `${cfg.NEXT_PUBLIC_APP_URL}/link/${link.token}`;

    const { data: profile } = await db
      .from("profiles")
      .select("id, whatsapp_e164")
      .eq("id", parsed.data.profileId)
      .single();
    let result: { sent: boolean; reason?: string } = { sent: false, reason: "no_whatsapp_number" };
    if (profile?.whatsapp_e164) {
      const wa = createWaDeps(db);
      const sent = await sendWa(wa, {
        to: profile.whatsapp_e164,
        profileId: profile.id,
        purpose: "login_link",
        payload: wa.loginTemplate
          ? {
              kind: "template",
              name: wa.loginTemplate.name,
              lang: wa.loginTemplate.lang,
              bodyParams: [url],
            }
          : {
              kind: "text",
              body: runWithLang(await profileLang(db, profile.id), () =>
                copy.loginLink(url, cfg.DEVICE_LINK_TTL_MIN),
              ),
            },
      });
      result = sent.sent ? { sent: true } : { sent: false, reason: sent.reason };
    }
    if (process.env.NODE_ENV === "production") return Response.json(result);
    console.info(
      `[dev] device link created for a profile (${result.sent ? "sent over WhatsApp" : result.reason}): ${url}`,
    );
    return Response.json({ ...result, devLink: url });
  });
}
