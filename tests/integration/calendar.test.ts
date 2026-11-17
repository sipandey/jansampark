import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { findCandidates } from "@/core/calendar/candidates";
import type { OccasionCandidate } from "@/core/calendar/csv";
import { importCandidates, importCsv, verifyOccasion } from "@/core/calendar/service";
import { buildWorld, live, type World } from "./world";

// Empty cookie jar standing in for next/headers cookies(): a request without a bearer token has no session.
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [], set: () => {} }) }));

// M2 acceptance: AC4 first half (conflict → held → no drafts), FR2, matching against real rows.
// Fixtures use far-future dates (2099) so they never collide with demo data.
describe.skipIf(!live)("calendar (hosted dev project)", () => {
  let w: World;
  let tag: string;
  let PUNE: string;
  beforeAll(async () => {
    w = await buildWorld({ signIn: ["adminA", "supportA", "editorA", "ownerA1", "editorB"] });
    tag = randomUUID().slice(0, 8);
    const { data } = await w.admin
      .from("profiles")
      .insert({ org_id: w.orgA, name_hi: "पुणे", name_en: `Pune-${tag}`, region_ids: ["IN-MH-PUN"] })
      .select("id")
      .single();
    PUNE = data!.id;
  });
  afterAll(async () => {
    await w?.cleanup();
    await w?.admin.from("occasions").delete().like("slug", `it${tag}-%`);
  });

  const slug = (s: string) => `it${tag}-${s}`;
  const req = (url: string, jwt: string | undefined, method = "GET", body?: unknown) =>
    new Request(`http://localhost:3000${url}`, {
      method,
      headers: {
        ...(jwt ? { authorization: `Bearer ${jwt}` } : {}),
        "content-type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
  const input = (s: string, over: Record<string, unknown> = {}) => ({
    slug: slug(s),
    category: "festival",
    name_hi: "उत्सव",
    name_en: "Festival",
    observed_on: "2099-03-10",
    sources: [{ name: "Test source", url: "https://example.org/x" }],
    ...over,
  });
  const create = async (jwt: string, body: unknown) => {
    const { POST } = await import("@/app/api/occasions/route");
    return POST(req("/api/occasions", jwt, "POST", body));
  };
  const act = async (
    action: "verify" | "hold" | "retire",
    id: string,
    jwt: string | undefined,
    body?: unknown,
  ) => {
    const mod = await import(`@/app/api/occasions/[id]/${action}/route`);
    return mod.POST(req(`/api/occasions/${id}/${action}`, jwt, "POST", body), ctx(id));
  };
  const idOf = async (res: Response) => (await res.json()).occasion.id as string;
  const get = async (id: string) =>
    (await w.admin.from("occasions").select("*").eq("id", id).single()).data!;

  describe("occasion API permissions and validation", () => {
    it("admin and support create any category; editors only local events; others are refused", async () => {
      const { users: u } = w;
      expect((await create(u.adminA.jwt, input("perm-a"))).status).toBe(201);
      expect((await create(u.supportA.jwt, input("perm-b"))).status).toBe(201);
      expect((await create(u.editorA.jwt, input("perm-c"))).status).toBe(403); // festival
      expect((await create(u.editorA.jwt, input("perm-d", { category: "local" }))).status).toBe(
        201,
      );
      expect((await create(u.ownerA1.jwt, input("perm-e", { category: "local" }))).status).toBe(
        403,
      );
      expect((await create("", input("perm-f"))).status).toBe(401);
    });

    it("rejects bad input and duplicates", async () => {
      const a = w.users.adminA.jwt;
      expect((await create(a, input("bad1", { observed_on: "2099-02-30" }))).status).toBe(400);
      expect((await create(a, input("bad2", { scope_state_codes: [] }))).status).toBe(400); // [] would match nothing
      expect(
        (await create(a, input("bad3", { sources: [{ name: "x", url: "ftp://nope" }] }))).status,
      ).toBe(400);
      expect((await create(a, input("dup"))).status).toBe(201);
      expect((await create(a, input("dup"))).status).toBe(409);
    });

    it("any signed-in user can list; filters by date and region; anonymous cannot", async () => {
      await create(
        w.users.adminA.jwt,
        input("list-up", { observed_on: "2099-05-05", scope_state_codes: ["UP"] }),
      );
      await create(
        w.users.adminA.jwt,
        input("list-mh", { observed_on: "2099-05-05", scope_state_codes: ["MH"] }),
      );
      const { GET } = await import("@/app/api/occasions/route");
      const ok = await GET(
        req("/api/occasions?from=2099-05-01&to=2099-05-31&region=IN-UP-LKO", w.users.ownerA1.jwt),
      );
      expect(ok.status).toBe(200);
      const slugs = (await ok.json()).occasions.map((o: { slug: string }) => o.slug);
      expect(slugs).toContain(slug("list-up"));
      expect(slugs).not.toContain(slug("list-mh"));
      expect((await GET(req("/api/occasions", undefined))).status).toBe(401);
      expect((await GET(req("/api/occasions?from=nope", w.users.ownerA1.jwt))).status).toBe(400);
    });
  });

  describe("verify / hold / retire", () => {
    it("verification needs a source URL and an admin or support user (FR2)", async () => {
      const { users: u } = w;
      const id = await idOf(
        await create(u.adminA.jwt, input("v1", { sources: [{ name: "GoI — fixed observance" }] })),
      );
      expect((await act("verify", id, u.adminA.jwt)).status).toBe(400); // no URL
      const { PATCH } = await import("@/app/api/occasions/[id]/route");
      const patched = await PATCH(
        req(`/api/occasions/${id}`, u.adminA.jwt, "PATCH", {
          sources: [{ name: "GoI", url: "https://example.org/g" }],
        }),
        ctx(id),
      );
      expect(patched.status).toBe(200);
      for (const who of [u.editorA, u.ownerA1, u.editorB])
        expect((await act("verify", id, who.jwt)).status).toBe(403);
      expect((await act("verify", id, undefined)).status).toBe(401);
      const ok = await act("verify", id, u.supportA.jwt);
      expect(ok.status).toBe(200);
      expect(await get(id)).toMatchObject({
        status: "verified",
        verified_by: u.supportA.id,
        hold_reason: null,
      });
      expect((await act("verify", id, u.supportA.jwt)).status).toBe(409); // already verified
    });

    it("hold requires a reason; held can be re-verified; retire is terminal", async () => {
      const { users: u } = w;
      const id = await idOf(await create(u.adminA.jwt, input("h1")));
      expect((await act("hold", id, u.adminA.jwt, {})).status).toBe(400);
      expect(
        (await act("hold", id, u.adminA.jwt, { reason: "Conflicting dates from two sources" }))
          .status,
      ).toBe(200);
      expect(await get(id)).toMatchObject({
        status: "held",
        hold_reason: "Conflicting dates from two sources",
      });
      expect((await act("verify", id, u.adminA.jwt)).status).toBe(200);
      expect((await act("retire", id, u.adminA.jwt)).status).toBe(200);
      expect((await act("verify", id, u.adminA.jwt)).status).toBe(409);
      expect((await act("hold", id, u.adminA.jwt, { reason: "x" })).status).toBe(409);
    });

    it("the database refuses a held row without a reason", async () => {
      const id = await idOf(await create(w.users.adminA.jwt, input("h2")));
      const r = await w.admin.from("occasions").update({ status: "held" }).eq("id", id);
      expect(r.error).not.toBeNull();
    });
  });

  describe("AC4 first half: conflict → held → no drafts", () => {
    const cand = (s: string, date: string, source: string): OccasionCandidate => ({
      slug: slug(s),
      category: "festival",
      name_hi: "उत्सव",
      name_en: "Festival",
      observed_on: date,
      scope_state_codes: null,
      scope_region_ids: null,
      tone: "celebratory",
      source: { name: source, url: `https://example.org/${source}` },
    });

    it("an import with conflicting dates holds both rows and nothing matches any profile", async () => {
      const first = await importCandidates(w.admin, [cand("conf", "2099-06-10", "A")]);
      expect(first.summary.inserted).toBe(1);
      const rows1 = (await w.admin.from("occasions").select("*").eq("slug", slug("conf"))).data!;
      await verifyOccasion(w.admin, rows1[0]!.id, w.users.adminA.id); // verified, would produce drafts
      expect(
        (await findCandidates(w.admin, w.A1, "2099-06-10")).map((m) => m.occasion.slug),
      ).toEqual([slug("conf")]);

      const second = await importCandidates(w.admin, [cand("conf", "2099-06-11", "B")]);
      expect(second.summary.held).toBe(2);
      const rows = (await w.admin.from("occasions").select("*").eq("slug", slug("conf"))).data!;
      expect(rows).toHaveLength(2);
      for (const r of rows) {
        expect(r.status).toBe("held");
        expect(r.hold_reason).toMatch(/^conflicting dates: 2099-06-10 .* vs 2099-06-11/);
        expect(r.verified_at).toBeNull();
      }
      for (const d of ["2099-06-09", "2099-06-10", "2099-06-11"]) {
        expect(await findCandidates(w.admin, w.A1, d)).toEqual([]);
        expect(await findCandidates(w.admin, PUNE, d)).toEqual([]);
      }

      // re-running the same import is a no-op
      const again = await importCandidates(w.admin, [
        cand("conf", "2099-06-10", "A"),
        cand("conf", "2099-06-11", "B"),
      ]);
      expect(again.actions).toEqual([]);

      // a human cannot verify one while the other is still live; retiring the wrong one resolves it
      const [early, late] = rows.sort((a, b) => a.observed_on.localeCompare(b.observed_on)) as [
        (typeof rows)[0],
        (typeof rows)[0],
      ];
      await expect(verifyOccasion(w.admin, early.id, w.users.adminA.id)).rejects.toMatchObject({
        code: "date_conflict",
      });
      expect((await act("retire", late.id, w.users.adminA.jwt)).status).toBe(200);
      expect((await act("verify", early.id, w.users.adminA.jwt)).status).toBe(200);
      expect(
        (await findCandidates(w.admin, w.A1, "2099-06-10")).map((m) => m.occasion.slug),
      ).toEqual([slug("conf")]);

      // and the retired date is not resurrected by another import
      const third = await importCandidates(w.admin, [cand("conf", "2099-06-11", "B")]);
      expect(third.actions).toEqual([]);
      expect(third.summary.skippedRetired).toBe(1);
    });

    it("importing a CSV file end to end (dry run writes nothing)", async () => {
      const header =
        "slug,category,name_hi,name_en,observed_on,scope_state_codes,scope_region_ids,tone,source_name,source_url";
      const text = `${header}\n${slug("csv")},festival,उत्सव,Festival,2099-07-01,UP|DL,,celebratory,Src,https://example.org/s`;
      const dry = await importCsv(w.admin, text, { dryRun: true });
      expect(dry.plan?.summary.inserted).toBe(1);
      expect((await w.admin.from("occasions").select("id").eq("slug", slug("csv"))).data).toEqual(
        [],
      );
      await importCsv(w.admin, text);
      expect(
        (
          await w.admin
            .from("occasions")
            .select("status, scope_state_codes")
            .eq("slug", slug("csv"))
        ).data,
      ).toEqual([{ status: "draft", scope_state_codes: ["UP", "DL"] }]);
      const bad = await importCsv(
        w.admin,
        `${header}\nx,festival,a,b,2099-13-01,,,,S,https://x.org`,
      );
      expect(bad.errors).toHaveLength(1);
      expect(bad.plan).toBeNull();
    });
  });

  describe("drafts follow the occasion's status (FR2 guard in the database)", () => {
    const mkPost = (occasionId: string, profileId = w.A1) =>
      w.admin
        .from("posts")
        .insert({
          profile_id: profileId,
          kind: "occasion",
          occasion_id: occasionId,
          local_date: "2099-08-01",
        })
        .select("id")
        .single();

    it("a post cannot be created or revived for an occasion that is not verified", async () => {
      const id = await idOf(
        await create(w.users.adminA.jwt, input("g1", { observed_on: "2099-08-01" })),
      );
      expect((await mkPost(id)).error?.message).toMatch(/not verified/); // draft
      await act("verify", id, w.users.adminA.jwt);
      const post = await mkPost(id);
      expect(post.error).toBeNull();

      await act("hold", id, w.users.adminA.jwt, { reason: "date doubt" });
      expect(
        (await w.admin.from("posts").select("status").eq("id", post.data!.id).single()).data!
          .status,
      ).toBe("skipped");
      const revive = await w.admin
        .from("posts")
        .update({ status: "draft" })
        .eq("id", post.data!.id);
      expect(revive.error?.message).toMatch(/not verified/);

      await act("verify", id, w.users.adminA.jwt); // re-verified: reviving is allowed again
      expect(
        (await w.admin.from("posts").update({ status: "draft" }).eq("id", post.data!.id)).error,
      ).toBeNull();
    });

    it("changing the date of a verified occasion re-holds it, bumps rule_version and skips its unshared drafts", async () => {
      const id = await idOf(
        await create(w.users.adminA.jwt, input("g2", { observed_on: "2099-08-02" })),
      );
      await act("verify", id, w.users.adminA.jwt);
      const { postId, revisionId } = await (async () => {
        const p = await mkPost(id);
        const rev = await w.newRevision(p.data!.id, 1);
        return { postId: p.data!.id, revisionId: rev };
      })();
      const { PATCH } = await import("@/app/api/occasions/[id]/route");
      expect(
        (
          await PATCH(
            req(`/api/occasions/${id}`, w.users.adminA.jwt, "PATCH", { name_en: "Renamed" }),
            ctx(id),
          )
        ).status,
      ).toBe(200);
      expect((await get(id)).status).toBe("verified"); // cosmetic edit keeps verification

      expect(
        (
          await PATCH(
            req(`/api/occasions/${id}`, w.users.adminA.jwt, "PATCH", { observed_on: "2099-08-03" }),
            ctx(id),
          )
        ).status,
      ).toBe(200);
      expect(await get(id)).toMatchObject({
        status: "held",
        rule_version: 2,
        verified_at: null,
        observed_on: "2099-08-03",
      });
      expect(
        (await w.admin.from("posts").select("status").eq("id", postId).single()).data!.status,
      ).toBe("skipped");
      const ev = await w.admin
        .from("compliance_events")
        .select("event, details")
        .eq("revision_id", revisionId);
      expect(ev.data).toEqual([
        {
          event: "skipped_occasion_changed",
          details: { reason: "occasion date or scope changed" },
        },
      ]);
    });

    it("an approved but unshared draft is also pulled when the occasion is held", async () => {
      const id = await idOf(
        await create(w.users.adminA.jwt, input("g3", { observed_on: "2099-08-04" })),
      );
      await act("verify", id, w.users.adminA.jwt);
      const p = await mkPost(id);
      const rev = await w.newRevision(p.data!.id, 1);
      await w.users.ownerA1.client
        .from("approvals")
        .insert({ revision_id: rev, user_id: w.users.ownerA1.id, channel: "pwa" });
      expect(
        (await w.admin.from("posts").update({ status: "approved" }).eq("id", p.data!.id)).error,
      ).toBeNull();
      await act("hold", id, w.users.adminA.jwt, { reason: "recheck" });
      expect(
        (await w.admin.from("posts").select("status").eq("id", p.data!.id).single()).data!.status,
      ).toBe("skipped");
    });
  });

  describe("matching for two districts (AC4: correct per profile)", () => {
    it("Lucknow and Pune profiles each get only their own occasions", async () => {
      const day = "2099-09-10";
      for (const [s, over] of [
        ["m-all", {}],
        ["m-up", { scope_state_codes: ["UP"] }],
        ["m-mh", { scope_state_codes: ["MH"] }],
        [
          "m-lko",
          { category: "local", scope_state_codes: ["UP"], scope_region_ids: ["IN-UP-LKO"] },
        ],
      ] as const) {
        const id = await idOf(
          await create(w.users.adminA.jwt, input(s, { observed_on: day, ...over })),
        );
        await act("verify", id, w.users.adminA.jwt);
      }
      const names = async (p: string) =>
        (await findCandidates(w.admin, p, day))
          .map((m) => m.occasion.slug.replace(`it${tag}-`, ""))
          .sort();
      expect(await names(w.A1)).toEqual(["m-all", "m-lko", "m-up"]);
      expect(await names(PUNE)).toEqual(["m-all", "m-mh"]); // 'local' is also not enabled by default... but not in scope anyway
    });
  });

  describe("PUT /api/profiles/[id]/occasion-overrides", () => {
    it("editors replace the override set; owners and other orgs cannot; include/exclude change matching", async () => {
      const day = "2099-10-10";
      const mh = await idOf(
        await create(
          w.users.adminA.jwt,
          input("o-mh", { observed_on: day, scope_state_codes: ["MH"] }),
        ),
      );
      const all = await idOf(
        await create(w.users.adminA.jwt, input("o-all", { observed_on: day })),
      );
      await act("verify", mh, w.users.adminA.jwt);
      await act("verify", all, w.users.adminA.jwt);
      const { PUT, GET } = await import("@/app/api/profiles/[id]/occasion-overrides/route");
      const put = (jwt: string, id: string, overrides: unknown) =>
        PUT(req(`/api/profiles/${id}/occasion-overrides`, jwt, "PUT", { overrides }), ctx(id));

      expect((await put(w.users.ownerA1.jwt, w.A1, [])).status).toBe(403);
      expect((await put(w.users.editorB.jwt, w.A1, [])).status).toBe(403);
      expect((await put("", w.A1, [])).status).toBe(401);
      expect(
        (await put(w.users.editorA.jwt, w.A1, [{ occasionId: randomUUID(), include: true }]))
          .status,
      ).toBe(400);

      expect(
        (
          await put(w.users.editorA.jwt, w.A1, [
            { occasionId: mh, include: true },
            { occasionId: all, include: false },
          ])
        ).status,
      ).toBe(200);
      expect((await findCandidates(w.admin, w.A1, day)).map((m) => m.occasion.id)).toEqual([mh]);
      const listed = await GET(
        req(`/api/profiles/${w.A1}/occasion-overrides`, w.users.ownerA1.jwt),
        ctx(w.A1),
      );
      expect((await listed.json()).overrides).toHaveLength(2);

      expect(
        (await put(w.users.editorA.jwt, w.A1, [{ occasionId: all, include: false }])).status,
      ).toBe(200); // replaces
      expect(await findCandidates(w.admin, w.A1, day)).toEqual([]);
      expect((await put(w.users.editorA.jwt, w.A1, [])).status).toBe(200);
      expect((await findCandidates(w.admin, w.A1, day)).map((m) => m.occasion.id)).toEqual([all]);
    });
  });
});
