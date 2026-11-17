import { z } from "zod";
import { createBearerClient, createCookieClient } from "@/lib/db/server";
import type { Db } from "@/lib/db/service";
import type { Database } from "@/lib/db/types";
import { forbidden, HttpError, unauthorized } from "@/lib/errors";

export type ProfileRole = Database["public"]["Enums"]["profile_role"];

export interface AuthContext {
  client: Db; // acts as the signed-in user; RLS applies
  user: { id: string; email: string | null };
}

const uuid = z.string().uuid();

/**
 * Resolve the caller from `Authorization: Bearer <jwt>` (API clients, tests) or the session cookies.
 * Throws 401 when there is no valid session.
 */
export async function requireUser(request: Request): Promise<AuthContext> {
  const authz = request.headers.get("authorization");
  const bearer = authz && /^bearer\s+\S+/i.test(authz) ? authz : null;
  const client = bearer ? createBearerClient(bearer) : await createCookieClient();
  const jwt = bearer ? bearer.replace(/^bearer\s+/i, "") : undefined;
  const { data, error } = await client.auth.getUser(jwt);
  if (error || !data.user) throw unauthorized();
  return { client, user: { id: data.user.id, email: data.user.email ?? null } };
}

/**
 * Route-level guard on top of RLS (CLAUDE.md: "enforced in the database and again in route handlers").
 * With no roles given, any access to the profile passes. No access → 403, same as "not found" (AC1).
 */
export async function requireProfileRole(
  ctx: AuthContext,
  profileId: string,
  ...roles: ProfileRole[]
): Promise<ProfileRole> {
  if (!uuid.safeParse(profileId).success)
    throw new HttpError(400, "bad_request", "Invalid profile id");
  const { data, error } = await ctx.client.rpc("profile_access", { p_profile: profileId });
  if (error) throw new HttpError(500, "internal", "Access check failed");
  if (!data || (roles.length > 0 && !roles.includes(data))) throw forbidden();
  return data;
}

export type OrgRole = Database["public"]["Enums"]["member_role"];

/** Org-level staff guard (calendar admin etc.): the caller must hold one of `roles` in any org. */
export async function requireOrgRole(ctx: AuthContext, ...roles: OrgRole[]): Promise<OrgRole[]> {
  const { data } = await ctx.client.from("org_members").select("role").eq("user_id", ctx.user.id);
  const held = (data ?? []).map((r) => r.role);
  if (!held.some((r) => roles.includes(r))) throw forbidden();
  return held;
}
