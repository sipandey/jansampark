import { createHash } from "node:crypto";
import { samplesOf } from "@/core/profiles/style";
import { styleSamples } from "@/core/profiles/schemas";
import { requireProfileRole, requireUser } from "@/lib/auth/session";
import { createServiceClient } from "@/lib/db/service";
import type { Json } from "@/lib/db/types";
import { handle, HttpError } from "@/lib/errors";
import { enqueueJob } from "@/jobs/queue";

export const runtime = "nodejs";

// POST /api/profiles/[id]/style-samples { samples: string[] } — store pasted past posts and queue AI5 (docs/04).
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const { id } = await params;
    await requireProfileRole(ctx, id, "editor");
    const parsed = styleSamples.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "bad_request", parsed.error.issues[0]?.message);
    const svc = createServiceClient();
    const { data: p } = await svc.from("profiles").select("style_profile").eq("id", id).single();
    const next = {
      ...((p?.style_profile as Record<string, unknown>) ?? {}),
      samples: parsed.data.samples,
    };
    await svc
      .from("profiles")
      .update({ style_profile: next as unknown as NonNullable<Json> })
      .eq("id", id);
    const hash = createHash("sha1")
      .update(parsed.data.samples.join("\n"))
      .digest("hex")
      .slice(0, 10);
    await enqueueJob(svc, {
      type: "refresh_style",
      key: `style:${id}:samples:${hash}`,
      payload: { profileId: id },
    });
    return Response.json({ saved: samplesOf(next).length, queued: true });
  });
}
