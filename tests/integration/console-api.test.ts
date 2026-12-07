import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AiClient } from "@/ai/client";
import { ingestPhotoBytes, MAX_PHOTO_BYTES, PhotoError, thumbPath } from "@/core/photos/ingest";
import { tagPhoto } from "@/core/photos/tagging";
import { prepareDrafts } from "@/core/drafting/prepare";
import { refreshStyle } from "@/core/profiles/style";
import { enqueueJob } from "@/jobs/queue";
import { syntheticPortrait, syntheticScene } from "../fixtures/images/synthetic";
import { FakeTransport, jsonReply } from "../fixtures/gemini/fake";
import { buildWorld, live, svc, type World } from "./world";

vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [], set: () => {} }) }));

// M7: profiles, onboarding (FR1), members, style samples (AI5), photo upload and tagging (FR9, AI4), photo matching.
describe.skipIf(!live)("console API (hosted dev project)", () => {
  let w: World;
  const admin = live ? svc() : (null as never);
  const created: string[] = [];
  const occasionIds: string[] = [];
  const emails: string[] = [];
  const models = { text: "m-text", lite: "m-lite", transcribe: "m-tr" };
  const aiWith = (t: FakeTransport) =>
    new AiClient({ db: admin, transport: t, models, sleep: async () => {} });
  const enq = (j: Parameters<typeof enqueueJob>[1]) => enqueueJob(admin, j);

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
  type Handler = (...a: never[]) => Promise<Response>;
  const mod = async (p: string) =>
    (await import(/* @vite-ignore */ p)) as Record<
      "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
      Handler
    >;

  beforeAll(async () => {
    w = await buildWorld({
      signIn: ["adminA", "editorA", "editorB", "supportA", "ownerA1", "approverA1"],
    });
  });
  afterAll(async () => {
    if (created.length) {
      for (const id of created) {
        const { data: photos } = await admin
          .from("photos")
          .select("id, storage_path")
          .eq("profile_id", id);
        const paths = (photos ?? []).flatMap((p) => [p.storage_path, thumbPath(p.storage_path)]);
        if (paths.length) await admin.storage.from("photos").remove(paths);
        await admin.from("jobs").delete().like("key", `style:${id}:%`);
        const { data: posts } = await admin.from("posts").select("id").eq("profile_id", id);
        const { data: revs } = posts?.length
          ? await admin
              .from("revisions")
              .select("id")
              .in(
                "post_id",
                posts.map((p) => p.id),
              )
          : { data: [] };
        const jobKeys = (revs ?? []).flatMap((r) => [`render:${r.id}`, `compliance:${r.id}`]);
        if (jobKeys.length) await admin.from("jobs").delete().in("key", jobKeys);
        for (const p of photos ?? [])
          await admin
            .from("jobs")
            .delete()
            .in("key", [`tag:${p.id}`, `cutout:${p.id}`]);
      }
      await admin.from("profiles").delete().in("id", created);
    }
    for (const e of emails) {
      const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
      const u = data.users.find((x) => x.email === e);
      if (u) await admin.auth.admin.deleteUser(u.id);
    }
    await w?.cleanup();
    if (occasionIds.length) await w?.admin.from("occasions").delete().in("id", occasionIds);
  });

  const createProfile = async (jwt: string, body: Record<string, unknown> = {}) => {
    const { POST } = await mod("@/app/api/profiles/route");
    const res = await POST(
      req("/api/profiles", jwt, "POST", {
        name_hi: "नया",
        name_en: `New ${randomUUID().slice(0, 6)}`,
        ...body,
      }) as never,
    );
    if (res.status === 201) created.push((await res.clone().json()).profile.id);
    return res;
  };

  describe("profiles (FR1)", () => {
    it("an editor creates a profile in step 'basics'; owners, support and anonymous cannot", async () => {
      const res = await createProfile(w.users.editorA.jwt);
      expect(res.status).toBe(201);
      const { profile } = await res.json();
      expect(profile).toMatchObject({ onboarding_step: "basics" });
      const row = (await admin.from("profiles").select("*").eq("id", profile.id).single()).data!;
      expect(row).toMatchObject({
        org_id: w.orgA,
        primary_lang: "hi",
        caption_langs: ["hi"],
        active: true,
      });
      for (const who of [w.users.ownerA1, w.users.supportA])
        expect((await createProfile(who.jwt)).status, "forbidden").toBe(403);
      const { POST } = await mod("@/app/api/profiles/route");
      expect(
        (
          await POST(
            req("/api/profiles", undefined, "POST", { name_hi: "x", name_en: "y" }) as never,
          )
        ).status,
      ).toBe(401);
      expect((await createProfile(w.users.editorA.jwt, { name_en: "" })).status).toBe(400);
      expect(
        (await createProfile(w.users.editorA.jwt, { region_ids: ["IN-NOWHERE"] })).status,
      ).toBe(400);
      expect((await createProfile(w.users.editorA.jwt, { orgId: w.orgB })).status).toBe(403); // not their org
    });

    it("PATCH: step advances forward only; 'done' needs the basics; WhatsApp numbers are unique; admin-only fields", async () => {
      const { PATCH } = await mod("@/app/api/profiles/[id]/route");
      const id = (await (await createProfile(w.users.editorA.jwt)).json()).profile.id as string;
      const patch = (jwt: string, body: unknown, pid = id) =>
        PATCH(req(`/api/profiles/${pid}`, jwt, "PATCH", body) as never, ctx("id", pid) as never);
      const step = async () =>
        (await admin.from("profiles").select("onboarding_step").eq("id", id).single()).data!
          .onboarding_step;

      expect(
        (await patch(w.users.editorA.jwt, { region_ids: ["IN-UP-LKO"], step: "regions" })).status,
      ).toBe(200);
      expect(await step()).toBe("regions");
      await patch(w.users.editorA.jwt, { step: "basics" }); // going back must not lose progress
      expect(await step()).toBe("regions");
      expect(await (await patch(w.users.editorA.jwt, { step: "done" })).status).toBe(200); // names, region, time all present
      expect(await step()).toBe("done");

      const bare = (await (await createProfile(w.users.editorA.jwt)).json()).profile.id as string;
      const incomplete = await patch(w.users.editorA.jwt, { step: "done" }, bare);
      expect(incomplete.status).toBe(400);
      expect((await incomplete.json()).error.message).toContain("region_ids");

      const phone = `+9199${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
      expect((await patch(w.users.editorA.jwt, { whatsapp_e164: phone })).status).toBe(200);
      expect((await patch(w.users.editorA.jwt, { whatsapp_e164: phone }, bare)).status).toBe(409); // already used by another active profile
      expect((await patch(w.users.editorA.jwt, { whatsapp_e164: "98765" })).status).toBe(400);

      expect((await patch(w.users.editorA.jwt, { ai_budget_paise: 99 })).status).toBe(403); // org_admin only
      expect((await patch(w.users.adminA.jwt, { ai_budget_paise: 99, active: false })).status).toBe(
        200,
      );
      expect(
        (await admin.from("profiles").select("ai_budget_paise, active").eq("id", id).single()).data,
      ).toEqual({ ai_budget_paise: 99, active: false });
      expect((await patch(w.users.editorB.jwt, { name_en: "hijack" })).status).toBe(403); // other org
      expect((await patch(w.users.ownerA1.jwt, { name_en: "hijack" }, w.A1)).status).toBe(403); // owners are not editors
      expect((await patch(w.users.editorA.jwt, { region_ids: ["IN-NOWHERE"] })).status).toBe(400);
    });

    it("GET /api/profiles lists only the caller's profiles with today's pending and held counts (FR11)", async () => {
      const today = new Date().toISOString().slice(0, 10);
      const { GET } = await mod("@/app/api/profiles/route");
      // A1: one draft today; a held occasion in the next two days that would match A1
      const p = await w.newPost(w.A1);
      const { istDate } = await import("@/lib/clock");
      const local = istDate(new Date());
      await admin.from("posts").update({ local_date: local }).eq("id", p.postId);
      const o = await admin
        .from("occasions")
        .insert({
          slug: `it${randomUUID().slice(0, 6)}-held`,
          category: "national",
          name_hi: "रुका",
          name_en: "Held",
          observed_on: local,
          status: "held",
          hold_reason: "conflict",
        })
        .select("id")
        .single();
      occasionIds.push(o.data!.id);
      const mine = (await (await GET(req("/api/profiles", w.users.editorA.jwt) as never)).json())
        .profiles as { id: string; pendingToday: number; held: number }[];
      expect(mine.find((x) => x.id === w.A1)).toMatchObject({ pendingToday: 1 });
      expect(mine.find((x) => x.id === w.A1)!.held).toBeGreaterThanOrEqual(1);
      expect(mine.some((x) => x.id === w.B1)).toBe(false);
      const other = (await (await GET(req("/api/profiles", w.users.editorB.jwt) as never)).json())
        .profiles as { id: string }[];
      expect(other.map((x) => x.id)).toEqual([w.B1]);
      expect(
        (await (await GET(req("/api/profiles", w.users.supportA.jwt) as never)).json()).profiles,
      ).toEqual([]);
      void today;
    });
  });

  describe("members", () => {
    it("an org admin invites staff by email (created if new, hidden synthetic owner address); others are refused", async () => {
      const m = await mod("@/app/api/profiles/[id]/members/route");
      const email = `it-aide-${randomUUID().slice(0, 8)}@example.test`;
      emails.push(email);
      const invite = (jwt: string, body: unknown) =>
        m.POST(
          req(`/api/profiles/${w.A1}/members`, jwt, "POST", body) as never,
          ctx("id", w.A1) as never,
        );
      expect((await invite(w.users.editorA.jwt, { email, role: "editor" })).status).toBe(403);
      expect((await invite(w.users.adminA.jwt, { email: "nope", role: "editor" })).status).toBe(
        400,
      );
      expect((await invite(w.users.adminA.jwt, { email, role: "approver" })).status).toBe(201);
      expect(
        (await invite(w.users.adminA.jwt, { email: email.toUpperCase(), role: "approver" })).status,
      ).toBe(201); // same person, no duplicate user
      const { data: users } = await admin.auth.admin.listUsers({ perPage: 1000 });
      expect(users.users.filter((u) => u.email === email)).toHaveLength(1);
      const row = (
        await admin
          .from("profile_members")
          .select("role, can_approve")
          .eq("profile_id", w.A1)
          .eq("user_id", users.users.find((u) => u.email === email)!.id)
          .single()
      ).data!;
      expect(row).toEqual({ role: "approver", can_approve: true });

      const list = (
        await (
          await m.GET(
            req(`/api/profiles/${w.A1}/members`, w.users.editorA.jwt) as never,
            ctx("id", w.A1) as never,
          )
        ).json()
      ).members as { email: string | null; role: string }[];
      expect(list.find((x) => x.role === "owner")!.email).toBeNull(); // synthetic address never shown
      expect(list.some((x) => x.email === email)).toBe(true);
      expect(
        (
          await m.GET(
            req(`/api/profiles/${w.A1}/members`, w.users.editorB.jwt) as never,
            ctx("id", w.A1) as never,
          )
        ).status,
      ).toBe(403);

      const del = (jwt: string, userId: string) =>
        m.DELETE(
          req(`/api/profiles/${w.A1}/members`, jwt, "DELETE", { userId }) as never,
          ctx("id", w.A1) as never,
        );
      expect((await del(w.users.adminA.jwt, w.users.ownerA1.id)).status).toBe(409); // never the owner
      expect(
        (await del(w.users.editorA.jwt, users.users.find((u) => u.email === email)!.id)).status,
      ).toBe(403);
      expect(
        (await del(w.users.adminA.jwt, users.users.find((u) => u.email === email)!.id)).status,
      ).toBe(200);
    });
  });

  describe("style samples and AI5", () => {
    const post = (jwt: string, id: string, samples: unknown) =>
      mod("@/app/api/profiles/[id]/style-samples/route").then((m) =>
        m.POST(
          req(`/api/profiles/${id}/style-samples`, jwt, "POST", { samples }) as never,
          ctx("id", id) as never,
        ),
      );
    const samples = [
      "जय हिंद! आज का दिन हमारे लिए गर्व का दिन है।",
      "सभी को दीपावली की हार्दिक शुभकामनाएं। जय हिंद।",
    ];

    it("stores pasted samples, queues one learning job (idempotent), and validates input", async () => {
      expect((await post(w.users.editorA.jwt, w.A1, samples)).status).toBe(200);
      expect((await post(w.users.editorA.jwt, w.A1, samples)).status).toBe(200);
      const keys = (
        (await admin.from("jobs").select("key").like("key", `style:${w.A1}:samples:%`)).data ?? []
      ).map((j) => j.key);
      expect(keys).toHaveLength(1);
      expect(
        (
          (await admin.from("profiles").select("style_profile").eq("id", w.A1).single()).data!
            .style_profile as { samples: string[] }
        ).samples,
      ).toEqual(samples);
      expect((await post(w.users.editorA.jwt, w.A1, ["short"])).status).toBe(400);
      expect(
        (await post(w.users.editorA.jwt, w.A1, Array(21).fill("a long enough sample"))).status,
      ).toBe(400);
      expect((await post(w.users.editorB.jwt, w.A1, samples)).status).toBe(403);
      expect((await post(w.users.ownerA1.jwt, w.A1, samples)).status).toBe(403);
    });

    it("AI5 learns the style next to the raw samples and edits, keeps the rewrite switch, and skips without data or AI", async () => {
      await admin
        .from("profiles")
        .update({ style_profile: { samples, rewrite: true } })
        .eq("id", w.A1);
      const out = {
        formality: "warm",
        script: "devanagari",
        uses_honorifics: true,
        signature_phrases: ["जय हिंद"],
        avoid: [],
        avg_caption_chars: 120,
        emoji_level: "none",
      };
      const t = new FakeTransport().enqueue(jsonReply(out));
      expect(await refreshStyle({ db: admin, ai: aiWith(t) }, w.A1)).toBe("updated");
      const sp = (await admin.from("profiles").select("style_profile").eq("id", w.A1).single())
        .data!.style_profile as Record<string, unknown>;
      expect(sp).toMatchObject({ ...out, samples, rewrite: true, model: "m-text" });
      expect(JSON.parse(t.calls[0]!.input)).toMatchObject({ samples });

      // edits (user revisions with a parent) are sent as before/after
      const q = await w.newPost(w.A1);
      await admin.from("revisions").insert({
        post_id: q.postId,
        n: 2,
        caption: "संपादित कैप्शन",
        lang: "hi",
        template_id: w.templateId,
        template_version: 1,
        source: "user",
        parent_revision_id: q.revisionId,
      });
      const t2 = new FakeTransport().enqueue(jsonReply(out));
      await refreshStyle({ db: admin, ai: aiWith(t2) }, w.A1);
      expect(JSON.parse(t2.calls[0]!.input).edits).toEqual([
        { before: "caption 1", after: "संपादित कैप्शन" },
      ]);

      expect(await refreshStyle({ db: admin, ai: null }, w.A1)).toBe("skipped");
      await admin.from("profiles").update({ style_profile: {} }).eq("id", w.A2);
      const t3 = new FakeTransport();
      expect(await refreshStyle({ db: admin, ai: aiWith(t3) }, w.A2)).toBe("skipped");
      expect(t3.calls).toHaveLength(0);
      const bad = new FakeTransport().enqueue({ text: "nonsense" }, { text: "still nonsense" });
      expect(await refreshStyle({ db: admin, ai: aiWith(bad) }, w.A1)).toBe("skipped");
    });
  });

  describe("photo upload (FR9, AC8)", () => {
    let profileId: string;
    beforeAll(async () => {
      profileId = (await (await createProfile(w.users.editorA.jwt)).json()).profile.id as string;
    });
    const slot = (jwt: string, id: string, mime = "image/png") =>
      mod("@/app/api/profiles/[id]/photos/upload-url/route").then((m) =>
        m.POST(
          req(`/api/profiles/${id}/photos/upload-url`, jwt, "POST", { mime }) as never,
          ctx("id", id) as never,
        ),
      );
    const complete = (jwt: string, photoId: string) =>
      mod("@/app/api/photos/[photoId]/complete/route").then((m) =>
        m.POST(
          req(`/api/photos/${photoId}/complete`, jwt, "POST") as never,
          ctx("photoId", photoId) as never,
        ),
      );
    const uploadVia = async (id: string, bytes: Buffer, mime = "image/png") => {
      const res = await slot(w.users.editorA.jwt, id, mime);
      expect(res.status).toBe(201);
      const s = (await res.json()) as { photoId: string; path: string; token: string };
      const up = await admin.storage
        .from("photos")
        .uploadToSignedUrl(s.path, s.token, bytes, { contentType: mime });
      expect(up.error).toBeNull();
      return s;
    };

    it("signed upload → complete: pending photo, thumbnail, dimensions, tagging queued; a re-upload is a duplicate", async () => {
      const bytes = await syntheticPortrait(0, 800, 1000);
      const s = await uploadVia(profileId, bytes);
      const done = await complete(w.users.editorA.jwt, s.photoId);
      expect(done.status).toBe(200);
      expect(await done.json()).toEqual({ id: s.photoId, duplicate: false });
      const row = (await admin.from("photos").select("*").eq("id", s.photoId).single()).data!;
      expect(row).toMatchObject({
        status: "pending",
        source: "console",
        width: 800,
        height: 1000,
        profile_id: profileId,
      });
      expect(row.sha256).toMatch(/^[0-9a-f]{64}$/);
      const thumb = await admin.storage.from("photos").download(thumbPath(row.storage_path));
      const meta = await sharp(Buffer.from(await thumb.data!.arrayBuffer())).metadata();
      expect(meta.format).toBe("jpeg");
      expect(Math.max(meta.width!, meta.height!)).toBeLessThanOrEqual(360);
      expect((await admin.from("jobs").select("type").eq("key", `tag:${s.photoId}`)).data).toEqual([
        { type: "tag_photo" },
      ]);

      expect((await complete(w.users.editorA.jwt, s.photoId)).status).toBe(200); // idempotent
      const again = await uploadVia(profileId, bytes);
      const dup = await (await complete(w.users.editorA.jwt, again.photoId)).json();
      expect(dup).toEqual({ id: s.photoId, duplicate: true });
      expect((await admin.from("photos").select("id").eq("id", again.photoId)).data).toEqual([]); // the duplicate row is gone
      expect((await admin.storage.from("photos").download(again.path)).error).not.toBeNull(); // and its object
    });

    it("a file that is not an image is rejected and cleaned up", async () => {
      const s = await uploadVia(profileId, Buffer.from("this is not a picture, just text"));
      const res = await complete(w.users.editorA.jwt, s.photoId);
      expect(res.status).toBe(400);
      expect((await res.json()).error.code).toBe("not_an_image");
      expect((await admin.from("photos").select("id").eq("id", s.photoId)).data).toEqual([]);
    });

    it("oversized photos are refused at ingest (10 MB)", async () => {
      await expect(
        ingestPhotoBytes(admin, enq, {
          profileId,
          data: Buffer.alloc(MAX_PHOTO_BYTES + 1, 1),
          mime: "image/jpeg",
          source: "whatsapp",
        }),
      ).rejects.toBeInstanceOf(PhotoError);
    });

    it("only an owner or editor of that profile may upload or complete; unknown types and other profiles' photos are refused", async () => {
      expect((await slot(w.users.approverA1.jwt, w.A1)).status).toBe(403);
      expect((await slot(w.users.supportA.jwt, w.A1)).status).toBe(403);
      expect((await slot(w.users.editorB.jwt, w.A1)).status).toBe(403);
      expect((await slot(w.users.editorA.jwt, profileId, "application/pdf")).status).toBe(400);
      const own = await (await slot(w.users.ownerA1.jwt, w.A1)).json(); // an owner may upload to their own profile
      expect(own.photoId).toBeTruthy();
      expect((await complete(w.users.editorB.jwt, own.photoId)).status).toBe(403);
      expect((await complete(w.users.supportA.jwt, own.photoId)).status).toBe(403);
      await admin.from("photos").delete().eq("id", own.photoId);
    });

    it("the library lists photos by status with signed thumbnails, tags and quality, profile-scoped", async () => {
      const g = (await mod("@/app/api/profiles/[id]/photos/route")).GET;
      const list = async (jwt: string, id: string, q = "") =>
        g(req(`/api/profiles/${id}/photos${q}`, jwt) as never, ctx("id", id) as never);
      const res = await list(w.users.editorA.jwt, profileId, "?status=pending");
      expect(res.status).toBe(200);
      const photos = (await res.json()).photos as {
        id: string;
        thumbUrl: string;
        status: string;
        source: string;
      }[];
      expect(photos.length).toBeGreaterThanOrEqual(1);
      expect(photos[0]).toMatchObject({ status: "pending", source: "console" });
      expect(photos[0]!.thumbUrl).toMatch(
        /\/storage\/v1\/object\/sign\/photos\/.+thumb\.jpg\?token=/,
      );
      expect(
        (await (await list(w.users.editorA.jwt, profileId, "?status=approved")).json()).photos,
      ).toEqual([]);
      expect((await list(w.users.editorB.jwt, profileId)).status).toBe(403);
      expect((await list(w.users.editorA.jwt, profileId, "?status=bogus")).status).toBe(400);
      // approve / reject by an editor
      const patch = (await mod("@/app/api/photos/[photoId]/route")).PATCH;
      expect(
        (
          await patch(
            req(`/api/photos/${photos[0]!.id}`, w.users.editorA.jwt, "PATCH", {
              status: "approved",
            }) as never,
            ctx("photoId", photos[0]!.id) as never,
          )
        ).status,
      ).toBe(200);
      expect(
        (await admin.from("photos").select("status, approved_by").eq("id", photos[0]!.id).single())
          .data,
      ).toMatchObject({ status: "approved", approved_by: w.users.editorA.id });
    });
  });

  describe("AI4 tagging (tag_photo)", () => {
    const tagJson = {
      people_count: 1,
      subject_is_prominent: true,
      attire: "traditional",
      setting: "stage",
      event_type: "festival",
      mood: "celebratory",
      quality: 0.82,
      issues: ["dark"],
    };
    const newPhoto = async (bytes?: Buffer) => {
      const r = await ingestPhotoBytes(admin, enq, {
        profileId: w.A2,
        data: bytes ?? (await syntheticScene(2400, 1500)),
        mime: "image/png",
        source: "console",
      });
      return r.id;
    };
    const tags = async (id: string) =>
      (await admin.from("photos").select("tags, quality").eq("id", id).single()).data!;

    it("sends a downscaled JPEG to the vision model, stores validated tags and quality, and never asks who is in it", async () => {
      const id = await newPhoto();
      const t = new FakeTransport().enqueue(jsonReply(tagJson));
      expect(await tagPhoto({ db: admin, ai: aiWith(t) }, id)).toBe("tagged");
      expect(t.calls).toHaveLength(1);
      const media = t.calls[0]!.media!;
      expect(media).toHaveLength(1);
      expect(media[0]!.mime).toBe("image/jpeg");
      const sent = await sharp(Buffer.from(media[0]!.base64, "base64")).metadata();
      expect(Math.max(sent.width!, sent.height!)).toBeLessThanOrEqual(768);
      expect(t.calls[0]!.model).toBe("m-lite");
      expect(t.calls[0]!.system).toMatch(/NEVER identify/);
      expect(t.calls[0]!.input).not.toContain(w.A2); // no profile data in the prompt
      const row = await tags(id);
      expect(row.quality).toBe(0.82);
      expect(row.tags).toMatchObject({ ...tagJson, tagged: true, model: "m-lite" });
      expect((row.tags as { tagged_at: string }).tagged_at).toBeTruthy();
      expect(await tagPhoto({ db: admin, ai: aiWith(t) }, id)).toBe("skipped"); // idempotent: no second call
      expect(t.calls).toHaveLength(1);
      expect(
        (await admin.from("ai_usage").select("task, ok").eq("profile_id", w.A2).eq("task", "tag"))
          .data,
      ).toEqual([{ task: "tag", ok: true }]);
    });

    it("falls back to a resolution-based quality when AI is unavailable, over budget or unusable; retries on transport errors", async () => {
      const noAi = await newPhoto(await syntheticScene(1400, 900));
      expect(await tagPhoto({ db: admin, ai: null }, noAi)).toBe("fallback");
      expect(await tags(noAi)).toMatchObject({
        quality: 0.6,
        tags: { tagged: false, reason: "no_ai" },
      });

      await admin.from("profiles").update({ ai_budget_paise: 0 }).eq("id", w.A2);
      const overBudget = await newPhoto(await syntheticScene(1500, 950));
      const tb = new FakeTransport();
      expect(await tagPhoto({ db: admin, ai: aiWith(tb) }, overBudget)).toBe("fallback");
      expect(tb.calls).toHaveLength(0); // zero paid calls
      expect((await tags(overBudget)).tags).toMatchObject({ tagged: false, reason: "budget" });
      await admin.from("profiles").update({ ai_budget_paise: 15000 }).eq("id", w.A2);

      const invalid = await newPhoto(await syntheticScene(1600, 1000));
      const ti = new FakeTransport().enqueue(
        { text: "not json" },
        jsonReply({ ...tagJson, attire: "robot" }),
      );
      expect(await tagPhoto({ db: admin, ai: aiWith(ti) }, invalid)).toBe("fallback");
      expect((await tags(invalid)).tags).toMatchObject({ tagged: false, reason: "invalid" });

      const flaky = await newPhoto(await syntheticScene(1700, 1100));
      await expect(
        tagPhoto(
          { db: admin, ai: aiWith(new FakeTransport().enqueue({ error: 503 }, { error: 503 })) },
          flaky,
        ),
      ).rejects.toThrow(/retry/);
      expect((await tags(flaky)).tags).toEqual({}); // untouched, so the retry can tag it
    });

    it("skips retired and missing photos", async () => {
      const id = await newPhoto(await syntheticScene(1800, 1200));
      await admin.from("photos").update({ status: "retired" }).eq("id", id);
      const t = new FakeTransport();
      expect(await tagPhoto({ db: admin, ai: aiWith(t) }, id)).toBe("skipped");
      expect(await tagPhoto({ db: admin, ai: aiWith(t) }, randomUUID())).toBe("skipped");
      expect(t.calls).toHaveLength(0);
    });
  });

  describe("tags change which photo a draft uses (FR9)", () => {
    it("the festival draft uses the traditional-attire photo; the condolence draft uses the formal portrait", async () => {
      const profile = (
        await (await createProfile(w.users.editorA.jwt, { region_ids: ["IN-UP-LKO"] })).json()
      ).profile.id as string;
      await admin
        .from("profiles")
        .update({ occasion_categories: ["festival", "condolence"] })
        .eq("id", profile);
      const mk = async (tagsObj: Record<string, unknown>, quality: number) => {
        const p = `${profile}/${randomUUID()}/p.png`;
        await admin.storage
          .from("photos")
          .upload(p, await syntheticPortrait(0), { contentType: "image/png" });
        return (
          await admin
            .from("photos")
            .insert({
              profile_id: profile,
              storage_path: p,
              sha256: `m-${randomUUID()}`,
              source: "console",
              status: "approved",
              tags: tagsObj as never,
              quality,
            })
            .select("id")
            .single()
        ).data!.id;
      };
      const festive = await mk(
        { tagged: true, attire: "traditional", mood: "celebratory", subject_is_prominent: true },
        0.6,
      );
      const formal = await mk(
        {
          tagged: true,
          attire: "formal",
          mood: "solemn",
          event_type: "portrait",
          subject_is_prominent: true,
        },
        0.6,
      );
      await mk(
        { tagged: true, attire: "casual", mood: "neutral", subject_is_prominent: false },
        0.99,
      );

      const day = (n: number) => `2097-0${n}-1${n}`;
      const occ = async (category: string, observed_on: string) => {
        const o = await admin
          .from("occasions")
          .insert({
            slug: `it${randomUUID().slice(0, 6)}-${category}`,
            category: category as "festival",
            name_hi: "अवसर",
            name_en: category,
            observed_on,
            status: "verified",
            verified_at: new Date().toISOString(),
            sources: [{ name: "t", url: "https://example.org" }],
          })
          .select("id")
          .single();
        occasionIds.push(o.data!.id);
        return o.data!.id;
      };
      const festival = await occ("festival", day(3));
      const condolence = await occ("condolence", day(4));
      const deps = { db: admin, enqueue: enq, ai: null };
      await prepareDrafts(deps, profile, day(3));
      await prepareDrafts(deps, profile, day(4));
      const photoFor = async (occasionId: string) => {
        const { data: post } = await admin
          .from("posts")
          .select("id")
          .eq("profile_id", profile)
          .eq("occasion_id", occasionId)
          .single();
        return (await admin.from("revisions").select("photo_id").eq("post_id", post!.id).single())
          .data!.photo_id;
      };
      expect(await photoFor(festival)).toBe(festive);
      expect(await photoFor(condolence)).toBe(formal);
      await admin.from("jobs").delete().like("key", `prepare:${profile}:%`);
    });
  });
});
