import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anonClient, buildWorld, live, type World } from "./world";

// M1 acceptance: RLS matrix — other-org editor, other-profile owner, support user, anonymous.
describe.skipIf(!live)("RLS (hosted dev project)", () => {
  let w: World;
  beforeAll(async () => {
    w = await buildWorld();
  });
  afterAll(async () => {
    await w?.cleanup();
  });

  const ids = (rows: { id: string }[] | null) => (rows ?? []).map((r) => r.id).sort();

  describe("profile visibility", () => {
    it("each role sees only the profiles it should", async () => {
      const all = [w.A1, w.A2, w.B1];
      const seen = async (c: ReturnType<typeof anonClient>) =>
        ids((await c.from("profiles").select("id").in("id", all)).data);
      const { users: u } = w;
      expect(await seen(u.adminA.client)).toEqual([w.A1, w.A2].sort());
      expect(await seen(u.editorA.client)).toEqual([w.A1, w.A2].sort());
      expect(await seen(u.editorB.client)).toEqual([w.B1]); // other-org editor
      expect(await seen(u.ownerA1.client)).toEqual([w.A1]);
      expect(await seen(u.ownerA2.client)).toEqual([w.A2]); // other-profile owner
      expect(await seen(u.approverA1.client)).toEqual([w.A1]);
      expect(await seen(u.supportA.client)).toEqual([]); // support sees no profile content
      expect(await seen(anonClient())).toEqual([]); // anonymous
    });
  });

  describe("content isolation (posts, revisions, photos, approvals)", () => {
    it("only people with access to the profile read its content; support and others get nothing", async () => {
      const { postId, revisionId } = await w.newPost(w.A1);
      await w.admin
        .from("photos")
        .insert({ profile_id: w.A1, storage_path: "x", sha256: `h-${postId}`, source: "console" });
      const { users: u } = w;
      const canSee = ["ownerA1", "editorA", "adminA", "approverA1", "delegatedA1"] as const;
      const blind = ["ownerA2", "editorB", "supportA"] as const;
      for (const name of [...canSee, ...blind]) {
        const c = u[name].client;
        const expected = (canSee as readonly string[]).includes(name) ? 1 : 0;
        expect((await c.from("posts").select("id").eq("id", postId)).data).toHaveLength(expected);
        expect((await c.from("revisions").select("id").eq("id", revisionId)).data).toHaveLength(
          expected,
        );
        expect((await c.from("photos").select("id").eq("profile_id", w.A1)).data).toHaveLength(
          expected,
        );
      }
      const anon = anonClient();
      expect((await anon.from("posts").select("id").eq("id", postId)).data ?? []).toHaveLength(0);
      expect(
        (await anon.from("revisions").select("id").eq("id", revisionId)).data ?? [],
      ).toHaveLength(0);
    });

    it("compliance events are visible to editors only", async () => {
      const { revisionId } = await w.newPost(w.A1);
      await w.admin
        .from("compliance_events")
        .insert({ revision_id: revisionId, event: "rendered" });
      const n = async (c: typeof w.users.editorA.client) =>
        (await c.from("compliance_events").select("id").eq("revision_id", revisionId)).data
          ?.length ?? 0;
      expect(await n(w.users.editorA.client)).toBe(1);
      expect(await n(w.users.ownerA1.client)).toBe(0);
      expect(await n(w.users.supportA.client)).toBe(0);
      expect(await n(w.users.editorB.client)).toBe(0);
    });
  });

  describe("server-only tables", () => {
    it("no client role can read jobs, ai_usage, wa_*, device_links", async () => {
      await w.admin.from("jobs").insert({ type: "t", key: `it-${w.orgA.slice(0, 8)}-x` });
      for (const c of [w.users.adminA.client, w.users.editorA.client, anonClient()]) {
        for (const table of [
          "jobs",
          "ai_usage",
          "wa_contacts",
          "wa_messages",
          "device_links",
          "publications",
        ] as const) {
          const r = await c.from(table).select("*").limit(1);
          expect(r.error !== null || (r.data ?? []).length === 0, `${table} readable`).toBe(true);
        }
      }
    });
  });

  describe("reference data", () => {
    it("signed-in users read templates/regions/occasions; nobody writes them; anon reads nothing", async () => {
      for (const t of ["templates", "regions", "occasions"] as const) {
        expect((await w.users.supportA.client.from(t).select("*").limit(1)).error).toBeNull();
        expect((await anonClient().from(t).select("*").limit(1)).data ?? []).toHaveLength(0);
      }
      const ins = await w.users.adminA.client.from("occasions").insert({
        slug: "x",
        category: "festival",
        name_hi: "x",
        name_en: "x",
        observed_on: "2026-01-01",
      });
      expect(ins.error).not.toBeNull();
      expect(
        (
          await w.users.adminA.client
            .from("regions")
            .insert({ id: "ZZ", name_hi: "z", name_en: "z", state_code: "Z" })
        ).error,
      ).not.toBeNull();
    });
  });

  describe("approvals (CH4, hard rule: approval on the exact current revision)", () => {
    const approve = (c: typeof w.users.ownerA1.client, userId: string, revisionId: string) =>
      c.from("approvals").insert({ revision_id: revisionId, user_id: userId, channel: "pwa" });

    it("owner, approver and delegated editor can approve; plain editor, other profile, other org, support cannot", async () => {
      const { users: u } = w;
      const ok: [typeof u.ownerA1, string][] = [
        [u.ownerA1, "owner"],
        [u.approverA1, "approver"],
        [u.delegatedA1, "delegated"],
      ];
      for (const [who] of ok) {
        const { revisionId } = await w.newPost(w.A1);
        expect((await approve(who.client, who.id, revisionId)).error).toBeNull();
      }
      for (const who of [u.editorA, u.adminA, u.ownerA2, u.editorB, u.supportA]) {
        const { revisionId } = await w.newPost(w.A1);
        expect(
          (await approve(who.client, who.id, revisionId)).error,
          "should be denied",
        ).not.toBeNull();
      }
      expect(
        (await approve(anonClient(), u.ownerA1.id, (await w.newPost(w.A1)).revisionId)).error,
      ).not.toBeNull();
    });

    it("cannot approve in someone else's name", async () => {
      const { revisionId } = await w.newPost(w.A1);
      expect(
        (await approve(w.users.ownerA1.client, w.users.ownerA2.id, revisionId)).error,
      ).not.toBeNull();
    });

    it("rejects approval of a stale (non-current) revision", async () => {
      const { postId, revisionId } = await w.newPost(w.A1);
      await w.newRevision(postId, 2);
      const r = await approve(w.users.ownerA1.client, w.users.ownerA1.id, revisionId);
      expect(r.error?.message).toMatch(/stale/);
    });

    it("re-approving the same revision is rejected (one approval per revision)", async () => {
      const { revisionId } = await w.newPost(w.A1);
      expect(
        (await approve(w.users.ownerA1.client, w.users.ownerA1.id, revisionId)).error,
      ).toBeNull();
      expect(
        (await approve(w.users.approverA1.client, w.users.approverA1.id, revisionId)).error,
      ).not.toBeNull();
    });
  });

  describe("post status guard", () => {
    it("a post cannot become approved/shared without an approval on its current revision", async () => {
      const { postId } = await w.newPost(w.A1);
      for (const client of [w.users.editorA.client, w.admin]) {
        const r = await client
          .from("posts")
          .update({ status: "approved" })
          .eq("id", postId)
          .select("id");
        expect(r.error?.message).toMatch(/without an approval/);
      }
      expect(
        (await w.admin.from("posts").update({ status: "shared" }).eq("id", postId)).error,
      ).not.toBeNull();
    });

    it("works after an approval, and is lost when the current revision changes", async () => {
      const { postId, revisionId } = await w.newPost(w.A1);
      await w.users.ownerA1.client
        .from("approvals")
        .insert({ revision_id: revisionId, user_id: w.users.ownerA1.id, channel: "pwa" });
      const ok = await w.users.ownerA1.client
        .from("posts")
        .update({ status: "approved" })
        .eq("id", postId)
        .select("id");
      expect(ok.error).toBeNull();
      // new revision becomes current while the post is still 'approved' → must be rejected
      const newer = await w.admin
        .from("revisions")
        .insert({
          post_id: postId,
          n: 2,
          caption: "c2",
          lang: "hi",
          template_id: w.templateId,
          template_version: 1,
          source: "user",
        })
        .select("id")
        .single();
      const switched = await w.admin
        .from("posts")
        .update({ current_revision_id: newer.data!.id })
        .eq("id", postId);
      expect(switched.error?.message).toMatch(/without an approval/);
      // the legitimate flow: reset to draft in the same update
      const draft = await w.admin
        .from("posts")
        .update({ current_revision_id: newer.data!.id, status: "draft" })
        .eq("id", postId);
      expect(draft.error).toBeNull();
    });

    it("skipping is allowed for the owner; post identity is immutable", async () => {
      const { postId } = await w.newPost(w.A1);
      expect(
        (
          await w.users.ownerA1.client
            .from("posts")
            .update({ status: "skipped" })
            .eq("id", postId)
            .select("id")
        ).data,
      ).toHaveLength(1);
      const move = await w.admin.from("posts").update({ profile_id: w.A2 }).eq("id", postId);
      expect(move.error?.message).toMatch(/immutable/);
    });
  });

  describe("revision immutability (FR6)", () => {
    it("content is frozen; render fields can still be updated", async () => {
      const { revisionId } = await w.newPost(w.A1);
      expect(
        (await w.admin.from("revisions").update({ caption: "changed" }).eq("id", revisionId)).error
          ?.message,
      ).toMatch(/immutable/);
      expect(
        (await w.admin.from("revisions").update({ headline: "changed" }).eq("id", revisionId))
          .error,
      ).not.toBeNull();
      expect(
        (
          await w.admin
            .from("revisions")
            .update({ render_status: "done", poster_paths: { square: "a.png" } })
            .eq("id", revisionId)
        ).error,
      ).toBeNull();
    });

    it("clients cannot update or delete revisions", async () => {
      const { revisionId } = await w.newPost(w.A1);
      const upd = await w.users.editorA.client
        .from("revisions")
        .update({ render_status: "done" })
        .eq("id", revisionId)
        .select("id");
      expect(upd.data ?? []).toHaveLength(0);
      const del = await w.users.editorA.client
        .from("revisions")
        .delete()
        .eq("id", revisionId)
        .select("id");
      expect(del.data ?? []).toHaveLength(0);
    });
  });

  describe("writes are profile-isolated", () => {
    it("profile updates: editor yes; owner, other-org editor, support no; org cannot be moved", async () => {
      const upd = (c: typeof w.users.editorA.client, id: string) =>
        c.from("profiles").update({ constituency_en: "changed" }).eq("id", id).select("id");
      expect((await upd(w.users.editorA.client, w.A1)).data).toHaveLength(1);
      expect((await upd(w.users.ownerA1.client, w.A1)).data ?? []).toHaveLength(0);
      expect((await upd(w.users.editorB.client, w.A1)).data ?? []).toHaveLength(0);
      expect((await upd(w.users.supportA.client, w.A1)).data ?? []).toHaveLength(0);
      const move = await w.users.editorA.client
        .from("profiles")
        .update({ org_id: w.orgB })
        .eq("id", w.A1);
      expect(move.error).not.toBeNull();
    });

    it("photos: owner/editor of the profile may add; approver, other profile/org, support may not", async () => {
      const add = (c: typeof w.users.editorA.client, profileId: string, tag: string) =>
        c.from("photos").insert({
          profile_id: profileId,
          storage_path: "p",
          sha256: `${tag}-${Math.random()}`,
          source: "pwa",
        });
      const { users: u } = w;
      expect((await add(u.ownerA1.client, w.A1, "o")).error).toBeNull();
      expect((await add(u.editorA.client, w.A1, "e")).error).toBeNull();
      for (const c of [
        u.approverA1.client,
        u.ownerA2.client,
        u.editorB.client,
        u.supportA.client,
      ]) {
        expect((await add(c, w.A1, "x")).error).not.toBeNull();
      }
    });

    it("posts and export events cannot be created across profiles", async () => {
      const mk = (c: typeof w.users.editorA.client, profileId: string) =>
        c.from("posts").insert({ profile_id: profileId, kind: "recap", local_date: "2026-11-17" });
      expect((await mk(w.users.editorB.client, w.A1)).error).not.toBeNull();
      expect((await mk(w.users.ownerA1.client, w.A1)).error).not.toBeNull(); // owners don't create posts
      expect((await mk(w.users.editorA.client, w.A1)).error).toBeNull();

      const p1 = await w.newPost(w.A1);
      const p2 = await w.newPost(w.A2);
      const ev = (c: typeof w.users.ownerA1.client, userId: string, post: string, rev: string) =>
        c.from("export_events").insert({
          post_id: post,
          revision_id: rev,
          kind: "copy_caption",
          channel: "pwa",
          ok: true,
          user_id: userId,
        });
      expect(
        (await ev(w.users.ownerA1.client, w.users.ownerA1.id, p1.postId, p1.revisionId)).error,
      ).toBeNull();
      expect(
        (await ev(w.users.ownerA1.client, w.users.ownerA1.id, p1.postId, p2.revisionId)).error,
      ).not.toBeNull(); // mismatched
      expect(
        (await ev(w.users.ownerA2.client, w.users.ownerA2.id, p1.postId, p1.revisionId)).error,
      ).not.toBeNull(); // other profile
    });

    it("membership is administered by the org admin only", async () => {
      const add = (c: typeof w.users.editorA.client) =>
        c
          .from("profile_members")
          .insert({ profile_id: w.A2, user_id: w.users.editorB.id, role: "approver" });
      expect((await add(w.users.editorA.client)).error).not.toBeNull();
      expect((await add(w.users.ownerA2.client)).error).not.toBeNull();
      expect((await add(w.users.adminA.client)).error).toBeNull();
    });
  });

  describe("access helpers", () => {
    it("my_profiles returns effective roles; anonymous cannot call helpers", async () => {
      const mine = await w.users.ownerA1.client.rpc("my_profiles");
      expect(mine.data?.map((p) => [p.id, p.role])).toEqual([[w.A1, "owner"]]);
      const staff = await w.users.editorA.client.rpc("my_profiles");
      expect(staff.data?.map((p) => p.role)).toEqual(["editor", "editor"]);
      expect((await w.users.supportA.client.rpc("my_profiles")).data).toEqual([]);
      expect((await anonClient().rpc("my_profiles")).error).not.toBeNull();
      expect((await anonClient().rpc("profile_access", { p_profile: w.A1 })).error).not.toBeNull();
    });
  });

  describe("storage buckets (private; path prefix = profile id)", () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

    it("upload and read follow profile access", async () => {
      const { users: u } = w;
      const path = `${w.A1}/${crypto.randomUUID()}/a.png`;
      expect(
        (
          await u.ownerA1.client.storage
            .from("photos")
            .upload(path, png, { contentType: "image/png" })
        ).error,
      ).toBeNull();
      expect((await u.ownerA1.client.storage.from("photos").download(path)).error).toBeNull();
      expect((await u.editorA.client.storage.from("photos").download(path)).error).toBeNull();
      for (const c of [u.editorB.client, u.supportA.client, u.ownerA2.client, anonClient()]) {
        expect(
          (await c.storage.from("photos").download(path)).error,
          "should not read",
        ).not.toBeNull();
      }
      // cannot write into another profile's folder, or a non-uuid folder
      const other = `${w.A2}/${crypto.randomUUID()}/a.png`;
      expect(
        (
          await u.ownerA1.client.storage
            .from("photos")
            .upload(other, png, { contentType: "image/png" })
        ).error,
      ).not.toBeNull();
      expect(
        (
          await u.ownerA1.client.storage
            .from("photos")
            .upload(`junk/a.png`, png, { contentType: "image/png" })
        ).error,
      ).not.toBeNull();
      expect(
        (
          await u.supportA.client.storage
            .from("photos")
            .upload(`${w.A1}/${crypto.randomUUID()}/s.png`, png, { contentType: "image/png" })
        ).error,
      ).not.toBeNull();
    });

    it("posters are server-written; audio accepts uploads from owner/editor only; buckets are not public", async () => {
      const { users: u } = w;
      const poster = `${w.A1}/${crypto.randomUUID()}/square.png`;
      expect(
        (
          await u.ownerA1.client.storage
            .from("posters")
            .upload(poster, png, { contentType: "image/png" })
        ).error,
      ).not.toBeNull();
      expect(
        (await w.admin.storage.from("posters").upload(poster, png, { contentType: "image/png" }))
          .error,
      ).toBeNull();
      expect((await u.ownerA1.client.storage.from("posters").download(poster)).error).toBeNull();
      expect(
        (await u.supportA.client.storage.from("posters").download(poster)).error,
      ).not.toBeNull();

      const audio = `${w.A1}/${crypto.randomUUID()}.webm`;
      const bytes = new Uint8Array([1, 2, 3]);
      expect(
        (
          await u.ownerA1.client.storage
            .from("audio")
            .upload(audio, bytes, { contentType: "audio/webm" })
        ).error,
      ).toBeNull();
      expect(
        (
          await u.editorB.client.storage
            .from("audio")
            .upload(`${w.A1}/${crypto.randomUUID()}.webm`, bytes, { contentType: "audio/webm" })
        ).error,
      ).not.toBeNull();

      const { data: buckets } = await w.admin.storage.listBuckets();
      for (const name of ["photos", "posters", "audio", "assets"]) {
        expect(buckets?.find((b) => b.id === name)?.public, name).toBe(false);
      }
    });
  });
});
