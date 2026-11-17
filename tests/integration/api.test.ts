import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { consumeDeviceLink, createDeviceLink, hashToken } from "@/core/device-links";
import { anonClient, buildWorld, live, type World } from "./world";

// Minimal in-memory cookie jar standing in for next/headers cookies() inside the route handler.
const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => void jar.set(name, value),
  }),
}));

const call = <T extends (...a: never[]) => Promise<Response>>(route: T, ...args: Parameters<T>) =>
  route(...args);

// M1 acceptance: AC1 at the API level — 403 for the unauthorised, link expiry and one-time use.
describe.skipIf(!live)("API: /api/me, /api/device-links, /link/[token]", () => {
  let w: World;
  beforeAll(async () => {
    w = await buildWorld({
      signIn: ["editorA", "ownerA1", "supportA", "editorB", "ownerA2", "approverA1"],
    });
  });
  afterAll(async () => {
    await w?.cleanup();
  });

  const req = (url: string, init: RequestInit & { jwt?: string } = {}) =>
    new Request(`http://localhost:3000${url}`, {
      ...init,
      headers: {
        ...(init.jwt ? { authorization: `Bearer ${init.jwt}` } : {}),
        "content-type": "application/json",
        ...(init.headers as object),
      },
    });

  describe("GET /api/me", () => {
    it("returns the caller's roles and profiles", async () => {
      const { GET } = await import("@/app/api/me/route");
      const res = await GET(req("/api/me", { jwt: w.users.editorA.jwt }));
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.user.id).toBe(w.users.editorA.id);
      expect(body.roles).toEqual([{ org_id: w.orgA, role: "editor" }]);
      expect(body.profiles.map((p: { id: string }) => p.id).sort()).toEqual([w.A1, w.A2].sort());

      const owner = await (await GET(req("/api/me", { jwt: w.users.ownerA1.jwt }))).json();
      expect(owner.profiles).toEqual([expect.objectContaining({ id: w.A1, role: "owner" })]);
      const support = await (await GET(req("/api/me", { jwt: w.users.supportA.jwt }))).json();
      expect(support.profiles).toEqual([]);
    });

    it("401s without a valid session", async () => {
      const { GET } = await import("@/app/api/me/route");
      expect((await GET(req("/api/me"))).status).toBe(401);
      expect((await GET(req("/api/me", { jwt: "not-a-jwt" }))).status).toBe(401);
    });
  });

  describe("POST /api/device-links (AC1: 403 for the unauthorised)", () => {
    const post = (jwt: string | undefined, profileId: string) =>
      req("/api/device-links", { method: "POST", jwt, body: JSON.stringify({ profileId }) });

    it("lets an editor of the profile create a link; never returns the token in production", async () => {
      const { POST } = await import("@/app/api/device-links/route");
      const res = await POST(post(w.users.editorA.jwt, w.A1));
      expect(res.status).toBe(200);
      const body = await res.json();
      // The test profile has no WhatsApp number: the link is created, delivery is reported honestly (M6).
      expect(body).toMatchObject({ sent: false, reason: "no_whatsapp_number" });
      expect(body.devLink).toMatch(/\/link\/[A-Za-z0-9_-]{43}$/);

      vi.stubEnv("NODE_ENV", "production");
      try {
        const prod = await (await POST(post(w.users.editorA.jwt, w.A1))).json();
        expect(prod).toEqual({ sent: false, reason: "no_whatsapp_number" }); // and never a token or link
      } finally {
        vi.unstubAllEnvs();
      }
    });

    it("403 for owner, other-org editor, other-profile owner and support; 401 for anonymous; 400 for junk", async () => {
      const { POST } = await import("@/app/api/device-links/route");
      for (const who of [
        w.users.ownerA1,
        w.users.editorB,
        w.users.ownerA2,
        w.users.supportA,
        w.users.approverA1,
      ]) {
        expect((await POST(post(who.jwt, w.A1))).status, "should be forbidden").toBe(403);
      }
      expect((await POST(post(undefined, w.A1))).status).toBe(401);
      expect((await POST(post(w.users.editorA.jwt, "nope"))).status).toBe(400);
      expect((await POST(post(w.users.editorB.jwt, crypto.randomUUID()))).status).toBe(403); // unknown profile ≙ no access
    });
  });

  describe("device link lifecycle (CH5)", () => {
    it("stores only a hash of the token", async () => {
      const link = await createDeviceLink(w.admin, {
        profileId: w.A1,
        createdBy: null,
        ttlMinutes: 30,
      });
      expect(
        (await w.admin.from("device_links").select("id").eq("token_hash", link.token)).data,
      ).toEqual([]);
      expect(
        (await w.admin.from("device_links").select("id").eq("token_hash", hashToken(link.token)))
          .data,
      ).toHaveLength(1);
    });

    it("is one-time: the second use fails", async () => {
      const link = await createDeviceLink(w.admin, {
        profileId: w.A1,
        createdBy: null,
        ttlMinutes: 30,
      });
      expect(await consumeDeviceLink(w.admin, link.token)).not.toBeNull();
      expect(await consumeDeviceLink(w.admin, link.token)).toBeNull();
    });

    it("expires", async () => {
      const link = await createDeviceLink(w.admin, {
        profileId: w.A1,
        createdBy: null,
        ttlMinutes: 30,
        now: new Date(Date.now() - 31 * 60_000),
      });
      expect(await consumeDeviceLink(w.admin, link.token)).toBeNull();
      const fresh = await createDeviceLink(w.admin, {
        profileId: w.A1,
        createdBy: null,
        ttlMinutes: 30,
      });
      // not yet expired at +29 min, expired at +31 min
      expect(
        await consumeDeviceLink(w.admin, fresh.token, new Date(Date.now() + 31 * 60_000)),
      ).toBeNull();
    });

    it("rejects malformed and unknown tokens", async () => {
      expect(await consumeDeviceLink(w.admin, "short")).toBeNull();
      expect(await consumeDeviceLink(w.admin, "x".repeat(43))).toBeNull();
    });

    it("gives the owner a normal session scoped to their own profile only", async () => {
      const link = await createDeviceLink(w.admin, {
        profileId: w.A1,
        createdBy: null,
        ttlMinutes: 30,
      });
      const consumed = await consumeDeviceLink(w.admin, link.token);
      const client = anonClient();
      const { data, error } = await client.auth.verifyOtp({
        type: "magiclink",
        token_hash: consumed!.magicTokenHash,
      });
      expect(error).toBeNull();
      expect(data.user?.id).toBe(consumed!.userId);
      expect((await client.rpc("profile_access", { p_profile: w.A1 })).data).toBe("owner");
      expect((await client.rpc("profile_access", { p_profile: w.A2 })).data).toBeNull();
      expect(
        (await client.from("profiles").select("id").in("id", [w.A1, w.A2, w.B1])).data,
      ).toEqual([{ id: w.A1 }]);
    });
  });

  describe("GET /link/[token]", () => {
    const get = async (token: string, headers: Record<string, string> = {}) => {
      const { GET } = await import("@/app/link/[token]/route");
      return call(GET, req(`/link/${token}`, { headers }), { params: Promise.resolve({ token }) });
    };

    it("redirects to /app with a session cookie, once; the reused link shows a generic page", async () => {
      jar.clear();
      const link = await createDeviceLink(w.admin, {
        profileId: w.A1,
        createdBy: null,
        ttlMinutes: 30,
      });
      const first = await get(link.token);
      expect(first.status).toBe(303);
      expect(new URL(first.headers.get("location")!).pathname).toBe("/app");
      expect([...jar.keys()].some((k) => k.includes("auth-token"))).toBe(true);

      jar.clear();
      const again = await get(link.token);
      expect(again.status).toBe(410);
      expect(jar.size).toBe(0);
      const html = await again.text();
      expect(html).toContain("नया लिंक");
      expect(html).not.toContain(w.A1); // reveals nothing about the profile
    });

    it("an expired or unknown link sets no session and reveals nothing", async () => {
      jar.clear();
      const old = await createDeviceLink(w.admin, {
        profileId: w.A1,
        createdBy: null,
        ttlMinutes: 30,
        now: new Date(Date.now() - 3_600_000),
      });
      for (const token of [old.token, "y".repeat(43), "bad"]) {
        const res = await get(token);
        expect(res.status).toBe(410);
        expect(res.headers.get("cache-control")).toBe("no-store");
      }
      expect(jar.size).toBe(0);
    });

    it("link-preview bots do not consume the link", async () => {
      jar.clear();
      const link = await createDeviceLink(w.admin, {
        profileId: w.A1,
        createdBy: null,
        ttlMinutes: 30,
      });
      const bot = await get(link.token, { "user-agent": "WhatsApp/2.23.20.0 A" });
      expect(bot.status).toBe(200);
      expect(jar.size).toBe(0);
      expect((await get(link.token)).status).toBe(303); // still usable by the real person
    });
  });
});
