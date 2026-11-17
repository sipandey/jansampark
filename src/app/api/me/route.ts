import { requireUser } from "@/lib/auth/session";
import { handle } from "@/lib/errors";

export const runtime = "nodejs";

// GET /api/me → { user, roles, profiles } (docs/04-api.md)
export async function GET(request: Request) {
  return handle(async () => {
    const { client, user } = await requireUser(request);
    const [roles, profiles] = await Promise.all([
      client.from("org_members").select("org_id, role").eq("user_id", user.id),
      client.rpc("my_profiles"),
    ]);
    return Response.json({
      // synthetic owner addresses are internal and never shown
      user: { id: user.id, email: user.email?.endsWith(".invalid") ? null : user.email },
      roles: roles.data ?? [],
      profiles: (profiles.data ?? []).map((p) => ({
        id: p.id,
        name: p.name_hi,
        nameEn: p.name_en,
        role: p.role,
      })),
    });
  });
}
