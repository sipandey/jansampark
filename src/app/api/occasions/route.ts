import { z } from "zod";
import { createOccasion, listOccasions } from "@/core/calendar/service";
import { CATEGORIES, isoDate, occasionInput } from "@/core/calendar/types";
import { requireOrgRole, requireUser } from "@/lib/auth/session";
import { createServiceClient } from "@/lib/db/service";
import { forbidden, handle, HttpError } from "@/lib/errors";

export const runtime = "nodejs";

const listQuery = z.object({
  from: isoDate.optional(),
  to: isoDate.optional(),
  region: z.string().min(1).optional(),
  status: z.enum(["draft", "verified", "held", "retired"]).optional(),
});

// GET /api/occasions?from=&to=&region= — reference data, readable by any signed-in user.
export async function GET(request: Request) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const sp = new URL(request.url).searchParams;
    const q = listQuery.safeParse(Object.fromEntries([...sp].filter(([, v]) => v !== "")));
    if (!q.success) throw new HttpError(400, "bad_request", q.error.issues[0]?.message);
    const rows = await listOccasions(ctx.client, {
      from: q.data.from,
      to: q.data.to,
      status: q.data.status,
      regionId: q.data.region,
    });
    return Response.json({ occasions: rows });
  });
}

const EDITOR_CATEGORIES: readonly (typeof CATEGORIES)[number][] = [
  "local",
  "condolence",
  "congratulation",
];

// POST /api/occasions — creates a draft. Admin/support: any category; editors: local events only (docs/09).
export async function POST(request: Request) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const roles = await requireOrgRole(ctx, "org_admin", "support", "editor");
    const parsed = occasionInput.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "bad_request", parsed.error.issues[0]?.message);
    const privileged = roles.some((r) => r === "org_admin" || r === "support");
    if (!privileged && !EDITOR_CATEGORIES.includes(parsed.data.category)) throw forbidden();
    const occasion = await createOccasion(createServiceClient(), parsed.data);
    return Response.json({ occasion }, { status: 201 });
  });
}
