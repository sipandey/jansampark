import type { Db } from "@/lib/db/service";

/** supabase-js has no lookup by email; the user base is small (<= 50 profiles), so a paged scan is fine. */
export async function findUserByEmail(
  db: Db,
  email: string,
): Promise<{ id: string; email: string } | null> {
  const wanted = email.toLowerCase();
  for (let page = 1; page <= 20; page++) {
    const { data } = await db.auth.admin.listUsers({ page, perPage: 200 });
    const hit = data.users.find((u) => u.email?.toLowerCase() === wanted);
    if (hit) return { id: hit.id, email: hit.email! };
    if (data.users.length < 200) return null;
  }
  return null;
}

/** Staff sign in by email OTP (D-005), so an invited person only needs an existing, confirmed account. */
export async function ensureStaffUser(db: Db, email: string): Promise<string> {
  const existing = await findUserByEmail(db, email);
  if (existing) return existing.id;
  const { data, error } = await db.auth.admin.createUser({
    email,
    email_confirm: true,
    app_metadata: { kind: "staff" },
  });
  if (error || !data.user) throw new Error(`could not create staff user: ${error?.message}`);
  return data.user.id;
}

/** Members of a profile with their sign-in email (synthetic owner addresses are never shown). */
export async function loadMembers(userDb: Db, service: Db, profileId: string) {
  const { data: rows } = await userDb
    .from("profile_members")
    .select("user_id, role, can_approve, created_at")
    .eq("profile_id", profileId)
    .order("created_at");
  return Promise.all(
    (rows ?? []).map(async (m) => {
      const { data } = await service.auth.admin.getUserById(m.user_id);
      const email = data.user?.email ?? null;
      return {
        userId: m.user_id,
        role: m.role as string,
        canApprove: m.can_approve,
        email: email?.endsWith(".invalid") ? null : email,
      };
    }),
  );
}
