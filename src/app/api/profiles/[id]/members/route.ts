import { z } from "zod";
import { memberInvite } from "@/core/profiles/schemas";
import { ensureStaffUser } from "@/core/profiles/users";
import { requireOrgRole, requireProfileRole, requireUser } from "@/lib/auth/session";
import { createServiceClient } from "@/lib/db/service";
import { forbidden, handle, HttpError } from "@/lib/errors";

export const runtime = "nodejs";

// GET /api/profiles/[id]/members — members with their sign-in email (synthetic owner addresses are hidden).
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const { id } = await params;
    await requireProfileRole(ctx, id, "editor");
    const { data: rows } = await ctx.client
      .from("profile_members")
      .select("user_id, role, can_approve, created_at")
      .eq("profile_id", id)
      .order("created_at");
    const svc = createServiceClient();
    const members = await Promise.all(
      (rows ?? []).map(async (m) => {
        const { data } = await svc.auth.admin.getUserById(m.user_id);
        const email = data.user?.email ?? null;
        return {
          userId: m.user_id,
          role: m.role,
          canApprove: m.can_approve,
          email: email?.endsWith(".invalid") ? null : email,
        };
      }),
    );
    return Response.json({ members });
  });
}

// POST /api/profiles/[id]/members { email, role, canApprove } — org_admin invites staff (they sign in by email OTP).
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const { id } = await params;
    await requireProfileRole(ctx, id, "editor");
    await requireOrgRole(ctx, "org_admin");
    const parsed = memberInvite.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "bad_request", parsed.error.issues[0]?.message);
    const svc = createServiceClient();
    const userId = await ensureStaffUser(svc, parsed.data.email);
    const { data: existing } = await svc
      .from("profile_members")
      .select("role")
      .eq("profile_id", id)
      .eq("user_id", userId)
      .maybeSingle();
    if (existing?.role === "owner")
      throw new HttpError(409, "is_owner", "That person is the profile's owner");
    const { error } = await svc.from("profile_members").upsert({
      profile_id: id,
      user_id: userId,
      role: parsed.data.role,
      can_approve: parsed.data.role === "approver" ? true : parsed.data.canApprove,
    });
    if (error) throw new HttpError(400, "bad_request", "Could not add the member");
    return Response.json({ member: { userId, role: parsed.data.role } }, { status: 201 });
  });
}

// DELETE /api/profiles/[id]/members { userId } — org_admin removes a member (never the owner).
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const { id } = await params;
    await requireProfileRole(ctx, id, "editor");
    await requireOrgRole(ctx, "org_admin");
    const parsed = z
      .object({ userId: z.string().uuid() })
      .safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "bad_request", "userId is required");
    const svc = createServiceClient();
    const { data: m } = await svc
      .from("profile_members")
      .select("role")
      .eq("profile_id", id)
      .eq("user_id", parsed.data.userId)
      .maybeSingle();
    if (!m) throw forbidden();
    if (m.role === "owner") throw new HttpError(409, "is_owner", "The owner cannot be removed");
    await svc
      .from("profile_members")
      .delete()
      .eq("profile_id", id)
      .eq("user_id", parsed.data.userId);
    return Response.json({ ok: true });
  });
}
