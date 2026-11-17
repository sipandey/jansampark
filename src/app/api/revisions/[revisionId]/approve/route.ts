import { approveRevision } from "@/core/approvals";
import { revisionAccess } from "@/lib/auth/access";
import { requireUser } from "@/lib/auth/session";
import { createServiceClient } from "@/lib/db/service";
import { handle } from "@/lib/errors";

export const runtime = "nodejs";

// POST /api/revisions/[revisionId]/approve — one approval path for every channel (CH4). The core service checks
// `can_approve` (owner, approver, or delegated editor), staleness and render state.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ revisionId: string }> },
) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const { revisionId } = await params;
    const { role } = await revisionAccess(ctx, revisionId); // 403 for anyone who cannot see the post (AC1)
    const result = await approveRevision(createServiceClient(), {
      revisionId,
      userId: ctx.user.id,
      channel: role === "owner" ? "pwa" : "console",
      onBehalf: role !== "owner",
    });
    return Response.json(result);
  });
}
