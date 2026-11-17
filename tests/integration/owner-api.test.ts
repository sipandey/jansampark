import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { briefPayload, type PushSender } from "@/channels/push";
import { recordExport } from "@/core/exports";
import { prepareDrafts } from "@/core/drafting/prepare";
import { listHistory } from "@/core/posts";
import { renderRevision } from "@/core/rendering/service";
import { enqueueJob } from "@/jobs/queue";
import { handlers } from "@/jobs/handlers";
import { makeContext, runJobs } from "@/jobs/runner";
import { runTick } from "@/jobs/tick";
import { buildWorld, live, type World } from "./world";

vi.hoisted(() => {
  process.env.VAPID_PUBLIC_KEY ||=
    "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U";
});
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [], set: () => {} }) }));

// M5 owner API: AC1 (forwarded link shows nothing), AC2 server side (caption edit reuses poster), AC3 (exports),
// signed URLs (<= 10 min), push subscriptions and the morning brief push.
describe.skipIf(!live)("owner API (hosted dev project)", () => {
  let w: World;
  let tag: string;
  const occasionIds: string[] = [];
  const D = "2098-08-10";
  let postId: string;
  let rev1: string;

  const req = (url: string, jwt?: string, method = "GET", body?: unknown) =>
    new Request(`http://localhost:3000${url}`, {
      method,
      headers: {
        ...(jwt ? { authorization: `Bearer ${jwt}` } : {}),
        "content-type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const ctx = (k: string, v: string) => ({ params: Promise.resolve({ [k]: v }) });
  const route = async <T extends string>(path: T) =>
    (await import(/* @vite-ignore */ path)) as Record<string, (...a: never[]) => Promise<Response>>;

  beforeAll(async () => {
    w = await buildWorld({
      signIn: ["ownerA1", "ownerA2", "editorA", "editorB", "supportA", "approverA1"],
    });
    tag = randomUUID().slice(0, 8);
    const o = await w.admin
      .from("occasions")
      .insert({
        slug: `it${tag}-oa`,
        category: "national",
        name_hi: "परीक्षण",
        name_en: "Test day",
        observed_on: D,
        status: "verified",
        verified_at: new Date().toISOString(),
        sources: [{ name: "t", url: "https://example.org" }],
      })
      .select("id")
      .single();
    occasionIds.push(o.data!.id);
    const deps = {
      db: w.admin,
      enqueue: (j: Parameters<typeof enqueueJob>[1]) => enqueueJob(w.admin, j),
      ai: null,
    };
    await prepareDrafts(deps, w.A1, D);
    const post = (
      await w.admin
        .from("posts")
        .select("id, current_revision_id")
        .eq("profile_id", w.A1)
        .eq("local_date", D)
        .single()
    ).data!;
    postId = post.id;
    rev1 = post.current_revision_id!;
    await renderRevision(w.admin, rev1);
  });
  afterAll(async () => {
    await w?.cleanup();
    if (occasionIds.length) await w?.admin.from("occasions").delete().in("id", occasionIds);
    await w?.admin.from("jobs").delete().like("key", "%:2098-08-1%");
  });

  const approve = (jwt: string | undefined, rev = rev1) =>
    route("@/app/api/revisions/[revisionId]/approve/route").then((m) =>
      m.POST!(
        req(`/api/revisions/${rev}/approve`, jwt, "POST") as never,
        ctx("revisionId", rev) as never,
      ),
    );
  const fresh = async () => {
    // an independent approved-ready post for state-machine tests
    const p = await w.newPost(w.A1);
    await w.admin
      .from("revisions")
      .update({ render_status: "done", poster_paths: { square: "x.png" } })
      .eq("id", p.revisionId);
    return p;
  };

  describe("AC1: a forwarded link / another user's URL reveals nothing", () => {
    it("post, poster file, approve, edit, skip and export are 403 for other profiles, other orgs and support; 401 anonymous", async () => {
      const { users: u } = w;
      const get = (await route("@/app/api/posts/[postId]/route")).GET!;
      const file = (await route("@/app/api/revisions/[revisionId]/file/route")).GET!;
      for (const who of [u.ownerA2, u.editorB, u.supportA]) {
        const r = await get(
          req(`/api/posts/${postId}`, who.jwt) as never,
          ctx("postId", postId) as never,
        );
        expect(r.status, "post").toBe(403);
        const f = await file(
          req(`/api/revisions/${rev1}/file`, who.jwt) as never,
          ctx("revisionId", rev1) as never,
        );
        expect([f.status, f.headers.get("location")], "file").toEqual([403, null]); // never a signed URL
        expect((await approve(who.jwt)).status, "approve").toBe(403);
      }
      expect(
        (await get(req(`/api/posts/${postId}`) as never, ctx("postId", postId) as never)).status,
      ).toBe(401);
      expect(
        (await file(req(`/api/revisions/${rev1}/file`) as never, ctx("revisionId", rev1) as never))
          .status,
      ).toBe(401);
      expect((await approve(undefined)).status).toBe(401);
      for (const [path, body] of [
        [`/api/posts/${postId}/skip`, undefined],
        [`/api/posts/${postId}/unskip`, undefined],
        [`/api/posts/${postId}/revisions`, { baseRevisionId: rev1, caption: "x" }],
        [
          `/api/posts/${postId}/exports`,
          { revisionId: rev1, kind: "download", ok: true, clientEventId: randomUUID() },
        ],
      ] as const) {
        const m = await route(`@/app${path.replace(postId, "[postId]")}/route`);
        for (const who of [u.ownerA2, u.editorB, u.supportA]) {
          expect(
            (
              await m.POST!(
                req(path, who.jwt, "POST", body) as never,
                ctx("postId", postId) as never,
              )
            ).status,
            path,
          ).toBe(403);
        }
      }
      // unknown ids look exactly like other people's ids
      const missing = randomUUID();
      expect(
        (
          await get(
            req(`/api/posts/${missing}`, u.ownerA1.jwt) as never,
            ctx("postId", missing) as never,
          )
        ).status,
      ).toBe(403);
      expect(
        (
          await get(
            req(`/api/posts/not-a-uuid`, u.ownerA1.jwt) as never,
            ctx("postId", "not-a-uuid") as never,
          )
        ).status,
      ).toBe(400);
    });

    it("the brief and history endpoints are profile-scoped", async () => {
      const brief = (await route("@/app/api/profiles/[id]/brief/route")).GET!;
      const hist = (await route("@/app/api/profiles/[id]/history/route")).GET!;
      for (const who of [w.users.ownerA2, w.users.editorB, w.users.supportA]) {
        expect(
          (
            await brief(
              req(`/api/profiles/${w.A1}/brief?date=${D}`, who.jwt) as never,
              ctx("id", w.A1) as never,
            )
          ).status,
        ).toBe(403);
        expect(
          (
            await hist(
              req(`/api/profiles/${w.A1}/history`, who.jwt) as never,
              ctx("id", w.A1) as never,
            )
          ).status,
        ).toBe(403);
      }
    });
  });

  describe("reading: post, brief, history, signed poster files", () => {
    it("the owner sees the post with revision, occasion and role; the brief lists it with a signed thumbnail", async () => {
      const get = (await route("@/app/api/posts/[postId]/route")).GET!;
      const r = await get(
        req(`/api/posts/${postId}`, w.users.ownerA1.jwt) as never,
        ctx("postId", postId) as never,
      );
      expect(r.status).toBe(200);
      const body = await r.json();
      expect(body).toMatchObject({
        role: "owner",
        post: { id: postId, status: "draft" },
        current: { id: rev1, n: 1, render_status: "done" },
        flags: [],
      });
      expect(body.occasion.slug).toBe(`it${tag}-oa`);
      const brief = await (
        await route("@/app/api/profiles/[id]/brief/route")
      ).GET!(
        req(`/api/profiles/${w.A1}/brief?date=${D}`, w.users.ownerA1.jwt) as never,
        ctx("id", w.A1) as never,
      );
      const items = (await brief.json()).items;
      expect(items).toHaveLength(1);
      expect(items[0].thumbUrl).toMatch(
        /\/storage\/v1\/object\/sign\/posters\/.+_thumb\.jpg\?token=/,
      );
    });

    it("rejects a bad brief date", async () => {
      const brief = (await route("@/app/api/profiles/[id]/brief/route")).GET!;
      expect(
        (
          await brief(
            req(`/api/profiles/${w.A1}/brief?date=2098-02-30`, w.users.ownerA1.jwt) as never,
            ctx("id", w.A1) as never,
          )
        ).status,
      ).toBe(400);
    });

    it("the poster file route 302s to a signed URL that expires within 10 minutes; thumbnails are <= 120 KB", async () => {
      const file = (await route("@/app/api/revisions/[revisionId]/file/route")).GET!;
      for (const [q, expectIn] of [
        ["format=square&ext=jpg", "square.jpg"],
        ["format=story&ext=png", "story.png"],
        ["format=square&ext=png", "square.png"],
      ] as const) {
        const r = await file(
          req(`/api/revisions/${rev1}/file?${q}`, w.users.ownerA1.jwt) as never,
          ctx("revisionId", rev1) as never,
        );
        expect(r.status).toBe(302);
        const loc = r.headers.get("location")!;
        expect(loc).toContain(expectIn);
        const token = new URL(loc).searchParams.get("token")!;
        const exp = JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString())
          .exp as number;
        expect(exp - Date.now() / 1000).toBeLessThanOrEqual(605);
        expect(exp - Date.now() / 1000).toBeGreaterThan(0);
        expect(r.headers.get("cache-control")).toContain("no-store");
      }
      const paths = (await w.admin.from("revisions").select("poster_paths").eq("id", rev1).single())
        .data!.poster_paths as Record<string, string>;
      const thumb = await w.admin.storage.from("posters").download(paths.square_thumb!);
      expect(thumb.data!.size).toBeLessThanOrEqual(120 * 1024);
      expect(
        (
          await file(
            req(`/api/revisions/${rev1}/file?format=huge`, w.users.ownerA1.jwt) as never,
            ctx("revisionId", rev1) as never,
          )
        ).status,
      ).toBe(400);
    });

    it("a revision that is not rendered yet has no file (404, not a broken URL)", async () => {
      const p = await w.newPost(w.A1);
      const file = (await route("@/app/api/revisions/[revisionId]/file/route")).GET!;
      expect(
        (
          await file(
            req(`/api/revisions/${p.revisionId}/file`, w.users.ownerA1.jwt) as never,
            ctx("revisionId", p.revisionId) as never,
          )
        ).status,
      ).toBe(404);
    });

    it("History pages newest first with a stable cursor, no duplicates, and a status filter", async () => {
      const dates = ["2098-09-01", "2098-09-02", "2098-09-03", "2098-09-04", "2098-09-05"];
      const ids: string[] = [];
      for (const d of dates)
        ids.push(
          (
            await w.admin
              .from("posts")
              .insert({
                profile_id: w.A2,
                kind: "recap",
                local_date: d,
                status: d === "2098-09-03" ? "skipped" : "draft",
              })
              .select("id")
              .single()
          ).data!.id,
        );
      const p1 = await listHistory(w.admin, w.A2, { limit: 2 });
      const p2 = await listHistory(w.admin, w.A2, { limit: 2, cursor: p1.nextCursor });
      const p3 = await listHistory(w.admin, w.A2, { limit: 2, cursor: p2.nextCursor });
      const all = [...p1.items, ...p2.items, ...p3.items].map((i) => i.localDate);
      expect(all).toEqual([...dates].reverse());
      expect(p3.nextCursor).toBeNull();
      expect(
        (await listHistory(w.admin, w.A2, { status: "skipped" })).items.map((i) => i.localDate),
      ).toEqual(["2098-09-03"]);
      await expect(listHistory(w.admin, w.A2, { cursor: "garbage" })).rejects.toMatchObject({
        status: 400,
      });
      expect(ids).toHaveLength(5);
    });
  });

  describe("FR6 / AC2 on the server: editing a caption", () => {
    it("saving a caption makes a new revision that reuses the poster files; stale and unauthorised edits are refused", async () => {
      const m = await route("@/app/api/posts/[postId]/revisions/route");
      const post = (url: string, jwt: string, body: unknown) =>
        m.POST!(req(url, jwt, "POST", body) as never, ctx("postId", postId) as never);
      const parent = (
        await w.admin
          .from("revisions")
          .select("poster_paths, render_inputs_hash")
          .eq("id", rev1)
          .single()
      ).data!;
      const before = (await w.admin.from("jobs").select("id").like("key", "render:%")).data!.length;

      expect(
        (
          await post(`/api/posts/${postId}/revisions`, w.users.ownerA1.jwt, {
            baseRevisionId: rev1,
            caption: "   ",
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await post(`/api/posts/${postId}/revisions`, w.users.approverA1.jwt, {
            baseRevisionId: rev1,
            caption: "approver cannot edit",
          })
        ).status,
      ).toBe(403);

      const ok = await post(`/api/posts/${postId}/revisions`, w.users.ownerA1.jwt, {
        baseRevisionId: rev1,
        caption: "  मेरा संपादित कैप्शन  ",
      });
      expect(ok.status).toBe(201);
      const rev2 = (await ok.json()).revision;
      expect(rev2).toMatchObject({
        n: 2,
        caption: "मेरा संपादित कैप्शन",
        source: "user",
        created_by: w.users.ownerA1.id,
        render_status: "done",
      });
      expect(rev2.poster_paths).toEqual(parent.poster_paths);
      expect(rev2.render_inputs_hash).toBe(parent.render_inputs_hash);
      expect((await w.admin.from("jobs").select("id").like("key", "render:%")).data!.length).toBe(
        before,
      ); // no render job
      // "reload": the post now shows the saved revision; cancel (never saving) would have kept the previous one
      const get = (await route("@/app/api/posts/[postId]/route")).GET!;
      expect(
        (
          await (
            await get(
              req(`/api/posts/${postId}`, w.users.ownerA1.jwt) as never,
              ctx("postId", postId) as never,
            )
          ).json()
        ).current.caption,
      ).toBe("मेरा संपादित कैप्शन");

      expect(
        (
          await post(`/api/posts/${postId}/revisions`, w.users.ownerA1.jwt, {
            baseRevisionId: rev1,
            caption: "stale",
          })
        ).status,
      ).toBe(409);
      rev1 = rev2.id; // later tests act on the current revision
    });
  });

  describe("approve / skip / unskip", () => {
    it("owner approves (idempotent); the post becomes approved; a stale revision is refused", async () => {
      const a = await approve(w.users.ownerA1.jwt);
      expect(a.status).toBe(200);
      expect(await a.json()).toMatchObject({ status: "approved", alreadyApproved: false });
      expect((await (await approve(w.users.ownerA1.jwt)).json()).alreadyApproved).toBe(true);
      expect(
        (await w.admin.from("approvals").select("id").eq("revision_id", rev1)).data,
      ).toHaveLength(1);
      const old = (
        await w.admin.from("revisions").select("id").eq("post_id", postId).eq("n", 1).single()
      ).data!.id;
      expect((await approve(w.users.ownerA1.jwt, old)).status).toBe(409);
      expect((await approve(w.users.editorA.jwt)).status).toBe(403); // no delegation
    });

    it("skip and undo-skip; a shared post cannot be skipped", async () => {
      const p = await fresh();
      const call = async (kind: "skip" | "unskip", jwt = w.users.ownerA1.jwt) =>
        (await route(`@/app/api/posts/[postId]/${kind}/route`)).POST!(
          req(`/api/posts/${p.postId}/${kind}`, jwt, "POST") as never,
          ctx("postId", p.postId) as never,
        );
      expect(await (await call("skip")).json()).toEqual({ status: "skipped" });
      expect(await (await call("unskip")).json()).toEqual({ status: "draft" });
      await w.admin
        .from("approvals")
        .insert({ revision_id: p.revisionId, user_id: w.users.ownerA1.id, channel: "pwa" });
      await w.admin.from("posts").update({ status: "shared" }).eq("id", p.postId);
      expect((await call("skip")).status).toBe(409);
    });
  });

  describe("AC3: exports", () => {
    const exp = (postId: string, jwt: string, body: unknown) =>
      route("@/app/api/posts/[postId]/exports/route").then((m) =>
        m.POST!(
          req(`/api/posts/${postId}/exports`, jwt, "POST", body) as never,
          ctx("postId", postId) as never,
        ),
      );
    const approvedPost = async () => {
      const p = await fresh();
      await w.admin
        .from("approvals")
        .insert({ revision_id: p.revisionId, user_id: w.users.ownerA1.id, channel: "pwa" });
      await w.admin.from("posts").update({ status: "approved" }).eq("id", p.postId);
      return p;
    };
    const status = async (id: string) =>
      (await w.admin.from("posts").select("status").eq("id", id).single()).data!.status;
    const events = async (id: string) =>
      (await w.admin.from("export_events").select("*").eq("post_id", id)).data!;

    it("a successful share marks the post shared; a retry with the same id is one event; more exports are more events, still one post", async () => {
      const p = await approvedPost();
      const id1 = randomUUID();
      const a = await exp(p.postId, w.users.ownerA1.jwt, {
        revisionId: p.revisionId,
        kind: "share_sheet",
        ok: true,
        clientEventId: id1,
      });
      expect(a.status).toBe(201);
      expect(await a.json()).toEqual({ duplicate: false, postStatus: "shared" });
      const retry = await exp(p.postId, w.users.ownerA1.jwt, {
        revisionId: p.revisionId,
        kind: "share_sheet",
        ok: true,
        clientEventId: id1,
      });
      expect(retry.status).toBe(200);
      expect((await retry.json()).duplicate).toBe(true);
      expect(await events(p.postId)).toHaveLength(1);
      await exp(p.postId, w.users.ownerA1.jwt, {
        revisionId: p.revisionId,
        kind: "download",
        ok: true,
        clientEventId: randomUUID(),
      });
      await exp(p.postId, w.users.ownerA1.jwt, {
        revisionId: p.revisionId,
        kind: "copy_caption",
        ok: true,
        clientEventId: randomUUID(),
      });
      expect(await events(p.postId)).toHaveLength(3);
      expect(await status(p.postId)).toBe("shared");
      expect((await w.admin.from("posts").select("id").eq("id", p.postId)).data).toHaveLength(1);
    });

    it("download, copy, a cancelled share and a failed share record events but never change the status", async () => {
      const p = await approvedPost();
      for (const body of [
        { kind: "download", ok: true },
        { kind: "copy_caption", ok: true },
        { kind: "share_sheet", ok: false, error: "cancelled" },
        { kind: "share_sheet", ok: false, error: "failed" },
      ]) {
        expect(
          (
            await exp(p.postId, w.users.ownerA1.jwt, {
              revisionId: p.revisionId,
              clientEventId: randomUUID(),
              ...body,
            })
          ).status,
        ).toBe(201);
        expect(await status(p.postId)).toBe("approved");
      }
      expect(
        (await events(p.postId))
          .filter((e) => !e.ok)
          .map((e) => e.error)
          .sort(),
      ).toEqual(["cancelled", "failed"]);
      expect(
        (
          await exp(p.postId, w.users.ownerA1.jwt, {
            revisionId: p.revisionId,
            kind: "user_marked_shared",
            ok: true,
            clientEventId: randomUUID(),
          })
        ).status,
      ).toBe(201);
      expect(await status(p.postId)).toBe("shared"); // the user says they shared it
    });

    it("a share of an old revision, or of a draft, never marks the post shared; wrong-post revisions and junk are rejected", async () => {
      const draft = await fresh();
      await recordExport(w.admin, {
        postId: draft.postId,
        revisionId: draft.revisionId,
        kind: "share_sheet",
        channel: "pwa",
        ok: true,
        clientEventId: randomUUID(),
      });
      expect(await status(draft.postId)).toBe("draft");

      const p = await approvedPost();
      await w.admin.from("posts").update({ status: "draft" }).eq("id", p.postId); // a new revision resets to draft
      const r2 = await w.newRevision(p.postId, 2);
      await w.admin
        .from("approvals")
        .insert({ revision_id: r2, user_id: w.users.ownerA1.id, channel: "pwa" });
      await w.admin.from("posts").update({ status: "approved" }).eq("id", p.postId);
      await recordExport(w.admin, {
        postId: p.postId,
        revisionId: p.revisionId,
        kind: "share_sheet",
        channel: "pwa",
        ok: true,
        clientEventId: randomUUID(),
      }); // OLD revision
      expect(await status(p.postId)).toBe("approved");

      const other = await fresh();
      expect(
        (
          await exp(p.postId, w.users.ownerA1.jwt, {
            revisionId: other.revisionId,
            kind: "download",
            ok: true,
            clientEventId: randomUUID(),
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await exp(p.postId, w.users.ownerA1.jwt, {
            revisionId: r2,
            kind: "bogus",
            ok: true,
            clientEventId: randomUUID(),
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await exp(p.postId, w.users.ownerA1.jwt, {
            revisionId: r2,
            kind: "download",
            ok: true,
            clientEventId: "not-a-uuid",
          })
        ).status,
      ).toBe(400);
    });
  });

  describe("push (CH2)", () => {
    const sub = (id = randomUUID()) => ({
      endpoint: `https://push.example.test/${id}`,
      keys: {
        p256dh:
          "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM",
        auth: "tBHItJI5svbpez7KI4CCXg",
      },
    });

    it("serves the VAPID public key and stores subscriptions per user", async () => {
      const key = await (await route("@/app/api/push/vapid-key/route")).GET!(undefined as never);
      expect((await key.json()).key).toMatch(/^[A-Za-z0-9_-]{40,}$/);
      const m = await route("@/app/api/push/subscriptions/route");
      const s = sub();
      expect(
        (
          await m.POST!(
            req("/api/push/subscriptions", w.users.ownerA1.jwt, "POST", {
              ...s,
              deviceLabel: "Pixel",
            }) as never,
          )
        ).status,
      ).toBe(201);
      expect(
        (
          await w.admin
            .from("push_subscriptions")
            .select("user_id, device_label")
            .eq("endpoint", s.endpoint)
        ).data,
      ).toEqual([{ user_id: w.users.ownerA1.id, device_label: "Pixel" }]);
      expect(
        (
          await m.POST!(
            req("/api/push/subscriptions", w.users.ownerA1.jwt, "POST", {
              ...s,
              deviceLabel: "Pixel 2",
            }) as never,
          )
        ).status,
      ).toBe(201); // idempotent per endpoint
      expect(
        (await w.admin.from("push_subscriptions").select("id").eq("endpoint", s.endpoint)).data,
      ).toHaveLength(1);
      expect(
        (await m.POST!(req("/api/push/subscriptions", w.users.ownerA2.jwt, "POST", s) as never))
          .status,
      ).toBe(409); // another user's endpoint
      expect(
        (
          await m.POST!(
            req("/api/push/subscriptions", w.users.ownerA1.jwt, "POST", {
              ...sub(),
              endpoint: "http://insecure.test/x",
            }) as never,
          )
        ).status,
      ).toBe(400);
      expect(
        (await m.POST!(req("/api/push/subscriptions", undefined, "POST", s) as never)).status,
      ).toBe(401);

      const devices = await route("@/app/api/me/devices/route");
      const mine = (
        await (await devices.GET!(req("/api/me/devices", w.users.ownerA1.jwt) as never)).json()
      ).devices;
      expect(mine.map((d: { device_label: string }) => d.device_label)).toContain("Pixel 2");
      expect(
        (await (await devices.GET!(req("/api/me/devices", w.users.ownerA2.jwt) as never)).json())
          .devices,
      ).toEqual([]);
      await devices.DELETE!(
        req("/api/me/devices", w.users.ownerA2.jwt, "DELETE", { id: mine[0].id }) as never,
      ); // not theirs: no effect
      expect(
        (await w.admin.from("push_subscriptions").select("id").eq("endpoint", s.endpoint)).data,
      ).toHaveLength(1);
      await m.DELETE!(
        req("/api/push/subscriptions", w.users.ownerA1.jwt, "DELETE", {
          endpoint: s.endpoint,
        }) as never,
      );
      expect(
        (await w.admin.from("push_subscriptions").select("id").eq("endpoint", s.endpoint)).data,
      ).toEqual([]);
    });

    class FakeSender implements PushSender {
      sent: { endpoint: string; payload: unknown }[] = [];
      constructor(private statusFor: (endpoint: string) => number | null = () => null) {}
      async send(s: { endpoint: string }, payload: unknown) {
        this.sent.push({ endpoint: s.endpoint, payload });
        const st = this.statusFor(s.endpoint);
        return st === null ? ({ ok: true } as const) : ({ ok: false, status: st } as const);
      }
    }
    const seedOwner = async (endpoints: string[]) => {
      await w.admin.from("push_subscriptions").delete().in("user_id", [w.users.ownerA1.id]);
      for (const e of endpoints)
        await w.admin
          .from("push_subscriptions")
          .insert({ user_id: w.users.ownerA1.id, endpoint: e, keys: sub().keys });
    };
    const brief = (push: PushSender | null, date = D) =>
      handlers.send_brief!(
        {
          id: 0,
          type: "send_brief",
          key: `brief:${w.A1}:${date}`,
          payload: { profileId: w.A1, date },
          status: "running",
          attempts: 1,
          run_after: "",
          locked_at: null,
          last_error: null,
          created_at: "",
          finished_at: null,
        },
        makeContext(w.admin, null, { push }),
      );

    it("send_brief pushes a count-only notice to the owner's devices and drops dead subscriptions (404/410)", async () => {
      const live1 = `https://push.example.test/live-${tag}`;
      const dead = `https://push.example.test/dead-${tag}`;
      await seedOwner([live1, dead]);
      const sender = new FakeSender((e) => (e === dead ? 410 : null));
      await brief(sender);
      expect(sender.sent.map((s) => s.endpoint).sort()).toEqual([dead, live1].sort());
      const payload = sender.sent[0]!.payload as {
        title: string;
        body: string;
        url: string;
        tag: string;
      };
      expect(payload).toEqual(briefPayload(1, D));
      expect(payload.body).toBe("आज के लिए 1 पोस्ट तैयार हैं");
      expect(payload.url).toBe("/app?from=push");
      expect(payload.tag).toBe(`brief-${D}`);
      expect(JSON.stringify(payload)).not.toContain("Rajesh"); // no names or caption text
      const left = (
        await w.admin
          .from("push_subscriptions")
          .select("endpoint, last_ok_at")
          .eq("user_id", w.users.ownerA1.id)
      ).data!;
      expect(left.map((l) => l.endpoint)).toEqual([live1]);
      expect(left[0]!.last_ok_at).not.toBeNull();
    });

    it("sends nothing when there are no posts, when push is not configured, or to other profiles' users", async () => {
      await seedOwner([`https://push.example.test/x-${tag}`]);
      const none = new FakeSender();
      await brief(none, "2098-08-11"); // no posts that day
      expect(none.sent).toEqual([]);
      await expect(brief(null)).resolves.toBeUndefined(); // no sender: skipped quietly
      const ownerA2Sub = `https://push.example.test/a2-${tag}`;
      await w.admin
        .from("push_subscriptions")
        .insert({ user_id: w.users.ownerA2.id, endpoint: ownerA2Sub, keys: sub().keys });
      const s = new FakeSender();
      await brief(s);
      expect(s.sent.map((x) => x.endpoint)).not.toContain(ownerA2Sub);
    });

    it("tick schedules send_brief at the profile's brief time (IST), once per day, only when drafts exist", async () => {
      await w.admin.from("profiles").update({ brief_time: "06:30" }).eq("id", w.A1);
      const run = (iso: string) =>
        runTick(
          makeContext(w.admin, null, { clock: () => new Date(iso), push: new FakeSender() }),
          { keyPrefix: `brief:${w.A1}` },
        );
      const key = `brief:${w.A1}:${D}`;
      await run("2098-08-10T00:58:00Z"); // 06:28 IST
      expect((await w.admin.from("jobs").select("id").eq("key", key)).data).toEqual([]);
      const at = await run("2098-08-10T01:00:00Z"); // 06:30 IST
      expect(at).toMatchObject({ claimed: 1, done: 1 });
      expect((await w.admin.from("jobs").select("status").eq("key", key)).data).toEqual([
        { status: "done" },
      ]);
      await run("2098-08-10T05:00:00Z");
      expect((await w.admin.from("jobs").select("id").eq("key", key)).data).toHaveLength(1); // not sent again that day
      // a profile with no drafts that day gets no job
      expect(
        (await w.admin.from("jobs").select("id").eq("key", `brief:${w.A2}:${D}`)).data,
      ).toEqual([]);
      void runJobs;
    });
  });
});
