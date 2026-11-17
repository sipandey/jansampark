import { createHash, randomBytes } from "node:crypto";
import type { Db } from "@/lib/db/service";

// CH5: owners sign in by a one-time link sent over WhatsApp; the token is stored hashed only.

export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const generateToken = () => randomBytes(32).toString("base64url");
export const ownerEmail = (profileId: string) => `owner+${profileId}@users.jansampark.invalid`;

/** Returns the profile's owner user id, creating a synthetic never-emailed Supabase user if missing. */
export async function ensureOwnerUser(db: Db, profileId: string): Promise<string> {
  const { data: existing } = await db
    .from("profile_members")
    .select("user_id")
    .eq("profile_id", profileId)
    .eq("role", "owner")
    .maybeSingle();
  if (existing) return existing.user_id;

  const { data: profile } = await db
    .from("profiles")
    .select("id")
    .eq("id", profileId)
    .maybeSingle();
  if (!profile) throw new Error("profile not found");

  const { data: created, error } = await db.auth.admin.createUser({
    email: ownerEmail(profileId),
    email_confirm: true, // never send email to the synthetic address
    app_metadata: { kind: "owner" },
  });
  if (error || !created.user) throw new Error(`could not create owner user: ${error?.message}`);
  const { error: memberErr } = await db
    .from("profile_members")
    .insert({ profile_id: profileId, user_id: created.user.id, role: "owner", can_approve: true });
  if (memberErr) throw new Error(`could not add owner membership: ${memberErr.message}`);
  return created.user.id;
}

export interface CreatedLink {
  linkId: string;
  token: string;
  expiresAt: Date;
}

export async function createDeviceLink(
  db: Db,
  input: { profileId: string; createdBy: string | null; ttlMinutes: number; now?: Date },
): Promise<CreatedLink> {
  const userId = await ensureOwnerUser(db, input.profileId);
  const token = generateToken();
  const expiresAt = new Date((input.now ?? new Date()).getTime() + input.ttlMinutes * 60_000);
  const { data, error } = await db
    .from("device_links")
    .insert({
      token_hash: hashToken(token),
      user_id: userId,
      profile_id: input.profileId,
      expires_at: expiresAt.toISOString(),
      created_by: input.createdBy,
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(`could not store device link: ${error?.message}`);
  return { linkId: data.id, token, expiresAt };
}

export interface ConsumedLink {
  userId: string;
  profileId: string;
  /** Pass to supabase.auth.verifyOtp({ type: 'magiclink', token_hash }) to start a normal session. */
  magicTokenHash: string;
}

/**
 * Atomically marks the link used (one-time) and mints a magic-link token for its user.
 * Returns null for unknown, already-used or expired links (callers show one generic page).
 */
export async function consumeDeviceLink(
  db: Db,
  token: string,
  now: Date = new Date(),
): Promise<ConsumedLink | null> {
  if (!TOKEN_PATTERN.test(token)) return null;
  const { data: link } = await db
    .from("device_links")
    .update({ used_at: now.toISOString() })
    .eq("token_hash", hashToken(token))
    .is("used_at", null)
    .gt("expires_at", now.toISOString())
    .select("user_id, profile_id")
    .maybeSingle();
  if (!link) return null;

  const { data: userData } = await db.auth.admin.getUserById(link.user_id);
  const email = userData.user?.email;
  if (!email) return null;
  const { data: gen, error } = await db.auth.admin.generateLink({ type: "magiclink", email });
  if (error || !gen.properties?.hashed_token) return null;
  return {
    userId: link.user_id,
    profileId: link.profile_id,
    magicTokenHash: gen.properties.hashed_token,
  };
}
