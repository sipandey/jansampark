import { listProfileSummaries } from "@/core/profiles/summary";
import { profileCreate } from "@/core/profiles/schemas";
import { requireUser } from "@/lib/auth/session";
import { istDate } from "@/lib/clock";
import { createServiceClient } from "@/lib/db/service";
import { forbidden, handle, HttpError } from "@/lib/errors";

export const runtime = "nodejs";

// GET /api/profiles — profiles visible to the caller with today's counts {pendingToday, held} (docs/04, FR11).
export async function GET(request: Request) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const profiles = await listProfileSummaries(
      ctx.client,
      createServiceClient(),
      istDate(new Date()),
    );
    return Response.json({ profiles });
  });
}

// POST /api/profiles — org_admin or editor creates a profile in onboarding_step 'basics' (FR1).
export async function POST(request: Request) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const parsed = profileCreate.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "bad_request", parsed.error.issues[0]?.message);
    const { orgId, ...fields } = parsed.data;

    const { data: memberships } = await ctx.client
      .from("org_members")
      .select("org_id, role")
      .eq("user_id", ctx.user.id)
      .in("role", ["org_admin", "editor"]);
    const orgs = (memberships ?? []).map((m) => m.org_id);
    if (!orgs.length) throw forbidden();
    const org = orgId ?? (orgs.length === 1 ? orgs[0] : null);
    if (!org)
      throw new HttpError(
        400,
        "org_required",
        "orgId is required when you belong to several organisations",
      );
    if (!orgs.includes(org)) throw forbidden();

    if (fields.region_ids.length) {
      const { data: known } = await createServiceClient()
        .from("regions")
        .select("id")
        .in("id", fields.region_ids);
      if ((known ?? []).length !== new Set(fields.region_ids).size)
        throw new HttpError(400, "unknown_region", "Unknown region");
    }
    // Authorised above (org_admin or editor of that org). Inserted with the service role because RLS cannot return a
    // just-inserted row to its creator (profile_access() reads the table through a snapshot that predates the insert).
    const { data, error } = await createServiceClient()
      .from("profiles")
      .insert({
        ...fields,
        org_id: org,
        caption_langs: [fields.primary_lang],
        onboarding_step: "basics",
      })
      .select("id, onboarding_step")
      .single();
    if (error || !data) throw new HttpError(400, "bad_request", "Could not create the profile");
    return Response.json({ profile: data }, { status: 201 });
  });
}
