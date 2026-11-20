import type { Db } from "@/lib/db/service";

const SYNTHETIC = /@users\.jansampark\.invalid$/;

/**
 * D-027: the office gives the representative's email; the representative signs up or signs in with Clerk using it and
 * the bridge links them to this Supabase user, who is the profile's owner with approval rights.
 */
export async function setOwnerEmail(db: Db, profileId: string, email: string): Promise<string> {
  const normalized = email.trim().toLowerCase();
  const { data: existing } = await db.rpc("auth_user_id_by_email", { p_email: normalized });
  let userId = existing ?? null;
  if (!userId) {
    const { data, error } = await db.auth.admin.createUser({
      email: normalized,
      email_confirm: true,
    });
    if (error || !data.user) throw new Error(`owner user: ${error?.message}`);
    userId = data.user.id;
  }
  const { error } = await db
    .from("profile_members")
    .upsert(
      { profile_id: profileId, user_id: userId, role: "owner", can_approve: true },
      { onConflict: "profile_id,user_id" },
    );
  if (error) throw new Error(`owner membership: ${error.message}`);
  return userId;
}

/** Real (non-synthetic) owner emails of a profile, for the console. */
export async function ownerEmails(db: Db, profileId: string): Promise<string[]> {
  const { data: owners } = await db
    .from("profile_members")
    .select("user_id")
    .eq("profile_id", profileId)
    .eq("role", "owner");
  const out: string[] = [];
  for (const o of owners ?? []) {
    const { data } = await db.auth.admin.getUserById(o.user_id);
    const e = data.user?.email;
    if (e && !SYNTHETIC.test(e)) out.push(e);
  }
  return out;
}
