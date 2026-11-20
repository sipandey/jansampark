import type { Db } from "@/lib/db/service";

// D-027: one Supabase auth user per Clerk user. Existing people (staff invited by email, owners given an email in the
// console) are matched by verified email on their first Clerk sign-in; anyone else gets a new Supabase user.

export interface ClerkPerson {
  clerkUserId: string;
  /** Primary email, only when Clerk has verified it (never link an account on an unverified address). */
  email: string | null;
}

/** The Supabase user for this Clerk user, created or linked on first use. Returns the user id and its email. */
export async function linkClerkUser(
  db: Db,
  person: ClerkPerson,
): Promise<{ userId: string; email: string }> {
  const { data: known } = await db
    .from("clerk_identities")
    .select("user_id")
    .eq("clerk_user_id", person.clerkUserId)
    .maybeSingle();
  let userId = known?.user_id ?? null;

  if (!userId && person.email) {
    const { data: byEmail } = await db.rpc("auth_user_id_by_email", { p_email: person.email });
    userId = byEmail ?? null;
  }
  if (!userId) {
    // Clerk users without an email (phone-only) get a synthetic, never-emailed address, like device-link owners.
    const email =
      person.email ?? `clerk+${person.clerkUserId.toLowerCase()}@users.jansampark.invalid`;
    const { data, error } = await db.auth.admin.createUser({ email, email_confirm: true });
    if (error || !data.user) {
      const { data: again } = await db.rpc("auth_user_id_by_email", { p_email: email });
      if (!again) throw new Error(`bridge: could not create user: ${error?.message}`);
      userId = again;
    } else userId = data.user.id;
  }
  if (!known) {
    const { error } = await db
      .from("clerk_identities")
      .insert({ clerk_user_id: person.clerkUserId, user_id: userId });
    // A concurrent first sign-in may have linked it already: use whatever is stored.
    if (error) {
      const { data: row } = await db
        .from("clerk_identities")
        .select("user_id")
        .eq("clerk_user_id", person.clerkUserId)
        .single();
      if (!row) throw new Error(`bridge: link failed: ${error.message}`);
      userId = row.user_id;
    }
  }
  const { data: u, error } = await db.auth.admin.getUserById(userId);
  if (error || !u.user?.email) throw new Error("bridge: linked user has no email");
  return { userId, email: u.user.email };
}

/** A one-time token hash that a cookie client exchanges for a normal Supabase session (as device links do). */
export async function sessionTokenFor(db: Db, email: string): Promise<string> {
  const { data, error } = await db.auth.admin.generateLink({ type: "magiclink", email });
  const hash = data?.properties?.hashed_token;
  if (error || !hash) throw new Error(`bridge: link generation failed: ${error?.message}`);
  return hash;
}

/** Where to land after sign-in when no page asked: staff to the console, everyone else to the owner app. */
export async function homeFor(db: Db, userId: string): Promise<string> {
  const { count } = await db
    .from("org_members")
    .select("org_id", { count: "exact", head: true })
    .eq("user_id", userId)
    .in("role", ["org_admin", "editor", "approver", "support"]);
  const { count: owns } = await db
    .from("profile_members")
    .select("profile_id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("role", "owner");
  return (count ?? 0) > 0 && !(owns ?? 0) ? "/console" : "/app";
}
