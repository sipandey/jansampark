import { z } from "zod";
import { createDeviceLink } from "@/core/device-links";
import { requireProfileRole, requireUser } from "@/lib/auth/session";
import { getConfig } from "@/lib/config";
import { createServiceClient } from "@/lib/db/service";
import { handle, HttpError } from "@/lib/errors";

export const runtime = "nodejs";

const body = z.object({ profileId: z.string().uuid() });

// POST /api/device-links — editor of the profile creates a one-time sign-in link for the owner (CH5).
// WhatsApp delivery is stubbed until M6: outside production the link is returned and logged.
export async function POST(request: Request) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const parsed = body.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "bad_request", "profileId is required");
    await requireProfileRole(ctx, parsed.data.profileId, "editor");

    const cfg = getConfig();
    const link = await createDeviceLink(createServiceClient(), {
      profileId: parsed.data.profileId,
      createdBy: ctx.user.id,
      ttlMinutes: cfg.DEVICE_LINK_TTL_MIN,
    });

    if (process.env.NODE_ENV === "production") return Response.json({ sent: true });
    const devLink = `${cfg.NEXT_PUBLIC_APP_URL}/link/${link.token}`;
    console.info(`[dev] device link (WhatsApp send stubbed until M6): ${devLink}`);
    return Response.json({ sent: true, devLink });
  });
}
