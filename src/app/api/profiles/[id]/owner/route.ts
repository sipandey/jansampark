import { z } from "zod";
import { ownerEmails, setOwnerEmail } from "@/core/profiles/owner";
import { requireProfileRole, requireUser } from "@/lib/auth/session";
import { createServiceClient } from "@/lib/db/service";
import { handle, HttpError } from "@/lib/errors";

export const runtime = "nodejs";

const body = z.object({ email: z.string().trim().toLowerCase().email().max(200) });

// GET  /api/profiles/[id]/owner — the owner sign-in emails (editor).
// POST /api/profiles/[id]/owner — give the representative sign-in access by email (D-027): they sign up or sign in
// with Clerk using this address and land in their app as the profile owner.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const { id } = await params;
    await requireProfileRole(ctx, id, "editor");
    return Response.json({ emails: await ownerEmails(createServiceClient(), id) });
  });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const { id } = await params;
    await requireProfileRole(ctx, id, "editor");
    const parsed = body.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "bad_request", "Enter a valid email address");
    await setOwnerEmail(createServiceClient(), id, parsed.data.email);
    return Response.json({ ok: true }, { status: 201 });
  });
}
