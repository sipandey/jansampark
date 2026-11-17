import { randomUUID } from "node:crypto";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AiClient } from "@/ai/client";
import { approveRevision } from "@/core/approvals";
import { buildBrief } from "@/core/brief";
import { holdOccasion, verifyOccasion } from "@/core/calendar/service";
import { runComplianceCheck } from "@/core/compliance";
import { prepareDrafts, type DraftDeps } from "@/core/drafting/prepare";
import { createRevision } from "@/core/drafting/revisions";
import { renderRevision } from "@/core/rendering/service";
import { loadTemplateFiles } from "@/core/rendering/spec";
import { handlers } from "@/jobs/handlers";
import { enqueueJob } from "@/jobs/queue";
import { makeContext, runJobs } from "@/jobs/runner";
import { syntheticPortrait } from "../fixtures/images/synthetic";
import { FakeTransport, fixture, jsonReply, type FakeReply } from "../fixtures/gemini/fake";
import { buildWorld, live, type World } from "./world";

// M4 acceptance: AC4 second half, FR4 idempotency, FR6, CH4, budget fallback, calendar revival.
// Far-future dates (2095-2098) keep fixtures away from demo data.
describe.skipIf(!live)("drafting, revisions and approvals (hosted dev project)", () => {
  let w: World;
  let tag: string;
  let PUNE: string;
  let photoA1: string;
  const occasionIds: string[] = [];
  const extraTemplates: string[] = [];
  const asm = (ai: AiClient | null = null): DraftDeps => ({
    db: w.admin,
    enqueue: (j) => enqueueJob(w.admin, j),
    ai,
  });
  const models = { text: "m-text", lite: "m-lite", transcribe: "m-tr" };
  const aiWith = (t: FakeTransport) =>
    new AiClient({ db: w.admin, transport: t, models, sleep: async () => {} });

  beforeAll(async () => {
    w = await buildWorld({ signIn: ["ownerA1"] });
    tag = randomUUID().slice(0, 8);
    const tpl = await w.admin
      .from("templates")
      .select("id")
      .in("id", ["festival-warm-01", "national-tricolour-01", "local-event-01"]);
    if ((tpl.data ?? []).length < 3)
      throw new Error("run `pnpm templates:sync` against the dev project first");

    await w.admin
      .from("profiles")
      .update({
        name_hi: `राजेश ${tag}`,
        name_en: `Rajesh ${tag}`,
        designation_hi: "विधायक",
        designation_en: "MLA",
        constituency_hi: "लखनऊ मध्य",
        constituency_en: "Lucknow Central",
      })
      .eq("id", w.A1);
    const pune = await w.admin
      .from("profiles")
      .insert({
        org_id: w.orgA,
        name_hi: `पुणे ${tag}`,
        name_en: `Sunita ${tag}`,
        designation_en: "Councillor",
        constituency_en: "Kothrud",
        primary_lang: "en",
        caption_langs: ["en"],
        region_ids: ["IN-MH-PUN"],
      })
      .select("id")
      .single();
    PUNE = pune.data!.id;

    // A1 has one approved, one pending and one retired photo; Pune has none.
    const up = async (
      profileId: string,
      status: "approved" | "pending" | "retired",
      quality: number,
    ) => {
      const p = `${profileId}/${randomUUID()}/p.png`;
      await w.admin.storage
        .from("photos")
        .upload(p, await syntheticPortrait(0), { contentType: "image/png" });
      return (
        await w.admin
          .from("photos")
          .insert({
            profile_id: profileId,
            storage_path: p,
            sha256: `sha-${randomUUID()}`,
            source: "console",
            status,
            quality,
          })
          .select("id")
          .single()
      ).data!.id;
    };
    photoA1 = await up(w.A1, "approved", 0.6);
    await up(w.A1, "pending", 0.99);
    await up(w.A1, "retired", 0.99);
  });
  afterAll(async () => {
    await w?.cleanup();
    if (occasionIds.length) await w?.admin.from("occasions").delete().in("id", occasionIds);
    if (extraTemplates.length) await w?.admin.from("templates").delete().in("id", extraTemplates);
  });

  async function occ(over: Record<string, unknown> = {}) {
    const slug = (over.slug as string) ?? `it${tag}-${randomUUID().slice(0, 6)}`;
    const { data, error } = await w.admin
      .from("occasions")
      .insert({
        slug,
        category: "national",
        name_hi: `अवसर ${slug.slice(-6)}`,
        name_en: `Occasion ${slug.slice(-6)}`,
        observed_on: "2098-04-10",
        status: "verified",
        verified_at: new Date().toISOString(),
        sources: [{ name: "Test", url: "https://example.org/t" }],
        ...over,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    occasionIds.push(data!.id);
    return data!;
  }
  const postsOf = async (profileId: string, date?: string) => {
    let q = w.admin.from("posts").select("*").eq("profile_id", profileId);
    if (date) q = q.eq("local_date", date);
    return (await q.order("rank", { ascending: false })).data!;
  };
  const revOf = async (id: string) =>
    (await w.admin.from("revisions").select("*").eq("id", id).single()).data!;
  const jobKeys = async (like: string) =>
    ((await w.admin.from("jobs").select("key, type").like("key", like)).data ?? []).map(
      (j) => j.key,
    );

  describe("AC4 second half + FR4: two profiles in different districts", () => {
    const D = "2098-04-10";
    let ni: Awaited<ReturnType<typeof occ>>,
      upf: typeof ni,
      mhf: typeof ni,
      lko: typeof ni,
      held: typeof ni;
    beforeAll(async () => {
      ni = await occ({ slug: `it${tag}-ni`, category: "national" });
      upf = await occ({ slug: `it${tag}-upf`, category: "festival", scope_state_codes: ["UP"] });
      mhf = await occ({ slug: `it${tag}-mhf`, category: "festival", scope_state_codes: ["MH"] });
      lko = await occ({
        slug: `it${tag}-lko`,
        category: "local",
        scope_state_codes: ["UP"],
        scope_region_ids: ["IN-UP-LKO"],
      });
      held = await occ({
        slug: `it${tag}-held`,
        category: "national",
        status: "held",
        hold_reason: "conflicting dates",
        verified_at: null,
      });
    });

    it("each profile gets drafts only for its own district, in its own language, with its own photo and the right date", async () => {
      const a1 = await prepareDrafts(asm(), w.A1, D);
      const pune = await prepareDrafts(asm(), PUNE, D);
      expect(a1).toMatchObject({ created: 3, skipped: 0, held: 1 }); // ni, upf, lko; the held one is only counted
      expect(pune).toMatchObject({ created: 2, skipped: 0, held: 1 }); // ni, mhf

      const a1Posts = await postsOf(w.A1, D);
      const punePosts = await postsOf(PUNE, D);
      expect(a1Posts.map((p) => p.occasion_id).sort()).toEqual([ni.id, upf.id, lko.id].sort());
      expect(punePosts.map((p) => p.occasion_id).sort()).toEqual([ni.id, mhf.id].sort());
      expect(
        [...a1Posts, ...punePosts].every(
          (p) => p.status === "draft" && p.kind === "occasion" && p.local_date === D,
        ),
      ).toBe(true);

      for (const p of a1Posts) {
        const r = await revOf(p.current_revision_id!);
        expect(r).toMatchObject({
          n: 1,
          lang: "hi",
          source: "template",
          photo_id: photoA1,
          render_status: "pending",
        });
        expect(r.caption).toContain(`राजेश ${tag}`); // Hindi name, signed off
        expect(r.caption).toMatch(/[ऀ-ॿ]/);
        expect(r.headline!.length).toBeLessThanOrEqual(40);
        expect(r.template_id).not.toBe("recap-cover-01");
        expect(r.ai_meta).toMatchObject({
          match: { rule_version: 1 },
          rank: { source: "fallback" },
          photo_id: photoA1,
          caption_via: "template",
        });
        expect(
          (await w.admin.from("templates").select("id").eq("id", r.template_id)).data,
        ).toHaveLength(1);
      }
      for (const p of punePosts) {
        const r = await revOf(p.current_revision_id!);
        expect(r).toMatchObject({ lang: "en", photo_id: null }); // no approved photo for Pune: never a pending/other photo
        expect(r.caption).toContain(`Sunita ${tag}`);
        expect(r.caption).not.toMatch(/[ऀ-ॿ]/);
        expect(r.ai_meta).toMatchObject({ no_photo: true });
      }
      // a pending/retired photo of A1 was never chosen even though its quality is higher
      const usedPhotos = new Set(
        (await Promise.all(a1Posts.map((p) => revOf(p.current_revision_id!)))).map(
          (r) => r.photo_id,
        ),
      );
      expect([...usedPhotos]).toEqual([photoA1]);
    });

    it("no draft exists for the held occasion, and the database refuses to make one (AC4 first half)", async () => {
      expect((await w.admin.from("posts").select("id").eq("occasion_id", held.id)).data).toEqual(
        [],
      );
      const r = await w.admin
        .from("posts")
        .insert({ profile_id: w.A1, kind: "occasion", occasion_id: held.id, local_date: D });
      expect(r.error?.message).toMatch(/not verified/);
    });

    it("enqueues one render and one compliance job per revision, with unique keys", async () => {
      for (const p of [...(await postsOf(w.A1, D)), ...(await postsOf(PUNE, D))]) {
        expect(await jobKeys(`render:${p.current_revision_id}`)).toEqual([
          `render:${p.current_revision_id}`,
        ]);
        expect(await jobKeys(`compliance:${p.current_revision_id}`)).toEqual([
          `compliance:${p.current_revision_id}`,
        ]);
      }
    });

    it("FR4: running prepare_drafts again creates nothing, and makes no AI call even with AI available", async () => {
      const t = new FakeTransport();
      const before = (await postsOf(w.A1, D)).length + (await postsOf(PUNE, D)).length;
      const a1 = await prepareDrafts(asm(aiWith(t)), w.A1, D);
      const pune = await prepareDrafts(asm(aiWith(t)), PUNE, D);
      expect(a1).toMatchObject({ created: 0, skipped: 3 });
      expect(pune).toMatchObject({ created: 0, skipped: 2 });
      expect((await postsOf(w.A1, D)).length + (await postsOf(PUNE, D)).length).toBe(before);
      expect(t.calls).toHaveLength(0);
      const dup = await w.admin
        .from("posts")
        .insert({ profile_id: w.A1, kind: "occasion", occasion_id: ni.id, local_date: D });
      expect(dup.error?.code).toBe("23505"); // unique index posts_one_per_occasion
    });

    it("the job runner renders a drafted revision end to end (real renderer, real storage)", async () => {
      const post = (await postsOf(w.A1, D))[0]!;
      const rid = post.current_revision_id!;
      const s = await runJobs(makeContext(w.admin, null), handlers, { keyPrefix: `render:${rid}` });
      expect(s).toMatchObject({ claimed: 1, done: 1 });
      const r = await revOf(rid);
      expect(r.render_status).toBe("done");
      const paths = r.poster_paths as { square: string; story: string };
      const { data } = await w.admin.storage.from("posters").download(paths.square);
      expect((await sharp(Buffer.from(await data!.arrayBuffer())).metadata()).width).toBe(1080);
    });

    it("buildBrief lists the day's posts by rank and hides skipped ones", async () => {
      const brief = await buildBrief(w.admin, w.A1, D);
      expect(brief).toHaveLength(3);
      expect(brief.map((b) => b.rank)).toEqual(
        [...brief.map((b) => b.rank)].sort((a, b) => b! - a!),
      );
      expect(brief[0]!.occasion?.slug).toBe(`it${tag}-lko`); // local outranks national outranks festival
      expect(brief[0]!.revision).toMatchObject({ lang: "hi", n: 1 });
      await w.admin.from("posts").update({ status: "skipped" }).eq("id", brief[2]!.postId);
      expect(await buildBrief(w.admin, w.A1, D)).toHaveLength(2);
      await w.admin.from("posts").update({ status: "draft" }).eq("id", brief[2]!.postId);
    });
  });

  describe("AI ranking and the budget fallback", () => {
    const rankReply = (
      ids: Record<string, number>,
      include: Record<string, boolean> = {},
    ): FakeReply =>
      jsonReply({
        items: [
          ...Object.entries(ids).map(([id, score]) => ({
            occasionId: id,
            score,
            include: include[id] ?? true,
            reason: "test",
          })),
          {
            occasionId: "00000000-0000-4000-8000-00000000dead",
            score: 1,
            include: true,
            reason: "invented",
          },
        ],
      });

    it("uses the AI ranking (order, include=false, invented ids ignored) and logs usage; a rerun makes no new call", async () => {
      const D = "2098-04-25";
      const x1 = await occ({ category: "local", observed_on: D });
      const x2 = await occ({ category: "national", observed_on: D });
      const x3 = await occ({ category: "festival", observed_on: D });
      const t = new FakeTransport().enqueue(
        rankReply({ [x3.id]: 0.99, [x1.id]: 0.5, [x2.id]: 0.2 }, { [x2.id]: false }),
      );
      const ai = aiWith(t);
      const res = await prepareDrafts(asm(ai), w.A2, D);
      expect(res.created).toBe(2); // x2 excluded by the model
      const posts = await postsOf(w.A2, D);
      expect(posts.map((p) => [p.occasion_id, p.rank])).toEqual([
        [x3.id, 0.99],
        [x1.id, 0.5],
      ]);
      expect((await revOf(posts[0]!.current_revision_id!)).ai_meta).toMatchObject({
        rank: { via: "ai", source: "ai" },
      });
      expect(t.calls).toHaveLength(1);
      expect(t.calls[0]!.model).toBe("m-lite");
      expect(JSON.stringify(t.calls[0])).not.toContain(w.A2); // no profile id in the prompt
      expect(
        (await w.admin.from("ai_usage").select("task, ok").eq("profile_id", w.A2)).data,
      ).toEqual([{ task: "rank", ok: true }]);

      // The model's exclusion is per run (D-018): on a rerun x2 is the only undrafted candidate, so no ranking
      // call is made and it falls back to its category weight. x3 and x1 are untouched (FR4).
      const before = posts.map((p) => p.id);
      await prepareDrafts(asm(ai), w.A2, D);
      const after = await postsOf(w.A2, D);
      expect(after).toHaveLength(3);
      expect(after.filter((p) => before.includes(p.id))).toHaveLength(2);
      expect(t.calls).toHaveLength(1); // still just the one paid call
    });

    it("unusable AI output (invalid JSON twice) falls back to category weights", async () => {
      const D = "2098-04-26";
      const a = await occ({ category: "festival", observed_on: D });
      const b = await occ({ category: "local", observed_on: D });
      const t = new FakeTransport().enqueue(
        fixture("rank", "invalid-json"),
        fixture("rank", "invalid-json"),
      );
      const res = await prepareDrafts(asm(aiWith(t)), w.A2, D);
      expect(res.created).toBe(2);
      expect(t.calls).toHaveLength(2); // one retry, then fallback
      const posts = await postsOf(w.A2, D);
      expect(posts.map((p) => p.occasion_id)).toEqual([b.id, a.id]); // local before festival
      expect((await revOf(posts[0]!.current_revision_id!)).ai_meta).toMatchObject({
        rank: { via: "fallback", fallback_reason: "invalid" },
      });
    });

    it("an over-budget profile still gets template drafts with ZERO AI calls", async () => {
      const D = "2098-04-27";
      const budgetP = (
        await w.admin
          .from("profiles")
          .insert({
            org_id: w.orgA,
            name_hi: "बजट",
            name_en: `Budget ${tag}`,
            region_ids: ["IN-UP-LKO"],
            ai_budget_paise: 0,
          })
          .select("id")
          .single()
      ).data!.id;
      const a = await occ({ category: "national", observed_on: D });
      const b = await occ({ category: "festival", observed_on: D });
      const t = new FakeTransport().enqueue(jsonReply({ items: [] }));
      const ai = aiWith(t);
      const res = await prepareDrafts(asm(ai), budgetP, D);
      expect(res.created).toBe(2);
      expect(t.calls).toHaveLength(0);
      expect((await w.admin.from("ai_usage").select("id").eq("profile_id", budgetP)).data).toEqual(
        [],
      );
      const posts = await postsOf(budgetP, D);
      expect(posts.map((p) => p.occasion_id)).toEqual([a.id, b.id]);
      const r = await revOf(posts[0]!.current_revision_id!);
      expect(r).toMatchObject({ source: "template" });
      expect(r.ai_meta).toMatchObject({ rank: { source: "fallback", fallback_reason: "budget" } });
      expect(r.caption.length).toBeGreaterThan(10);

      // the compliance check is skipped for the same reason, with a recorded event and no call
      expect(await runComplianceCheck({ db: w.admin, ai }, r.id)).toBe("skipped");
      expect(
        (
          await w.admin
            .from("compliance_events")
            .select("details")
            .eq("revision_id", r.id)
            .eq("event", "ai_check")
        ).data![0]!.details,
      ).toMatchObject({ skipped: "budget" });
      expect(t.calls).toHaveLength(0);
    });

    it("AI9 compliance: records flags, is idempotent, and records a skip when there is no AI", async () => {
      const post = await w.newPost(w.A1);
      const t = new FakeTransport().enqueue(fixture("compliance", "flags"));
      const deps = { db: w.admin, ai: aiWith(t) };
      expect(await runComplianceCheck(deps, post.revisionId)).toBe("checked");
      expect(await runComplianceCheck(deps, post.revisionId)).toBe("exists");
      expect(t.calls).toHaveLength(1);
      const ev = (
        await w.admin
          .from("compliance_events")
          .select("details")
          .eq("revision_id", post.revisionId)
          .eq("event", "ai_check")
      ).data!;
      expect(ev).toHaveLength(1);
      expect(ev[0]!.details).toMatchObject({
        ok: false,
        flags: [{ type: "promise" }],
        model: "m-lite",
      });

      const p2 = await w.newPost(w.A1);
      expect(await runComplianceCheck({ db: w.admin, ai: null }, p2.revisionId)).toBe("skipped");
      expect(
        (
          await w.admin
            .from("compliance_events")
            .select("details")
            .eq("revision_id", p2.revisionId)
            .eq("event", "ai_check")
        ).data![0]!.details,
      ).toMatchObject({ skipped: "no_ai" });
    });

    it("caps the brief at 5 per day, keeping the highest-ranked", async () => {
      const D = "2098-05-20";
      const rows: { id: string; category: string }[] = [];
      for (const c of [
        "local",
        "local",
        "national",
        "national",
        "festival",
        "festival",
        "commemoration",
      ])
        rows.push(await occ({ category: c, observed_on: D }));
      const res = await prepareDrafts(asm(), w.A2, D);
      expect(res.created).toBe(5);
      const kept = (await postsOf(w.A2, D))
        .map((p) => rows.find((r) => r.id === p.occasion_id)!.category)
        .sort();
      expect(kept).toEqual(["festival", "local", "local", "national", "national"]);
      expect((await prepareDrafts(asm(), w.A2, D)).created).toBe(0); // still capped on rerun
    });
  });

  describe("caption variants, election label", () => {
    it("rotates reviewed caption variants year over year for the same occasion (3-year rule)", async () => {
      const ids: string[] = [];
      for (const y of ["2095", "2096", "2097"]) {
        const o = await occ({
          slug: "constitution-day",
          category: "national",
          name_hi: "संविधान दिवस",
          name_en: "Constitution Day",
          observed_on: `${y}-11-26`,
        });
        expect((await prepareDrafts(asm(), w.A1, `${y}-11-26`)).created).toBe(1);
        const post = (await postsOf(w.A1, `${y}-11-26`))[0]!;
        expect(post.occasion_id).toBe(o.id);
        const r = await revOf(post.current_revision_id!);
        expect(r.ai_meta).toMatchObject({ caption_key: "constitution-day" }); // slug file, not the category fallback
        ids.push((r.ai_meta as { caption_variant: string }).caption_variant);
      }
      expect(new Set(ids).size).toBe(3);
    });

    it("election mode + a template with AI-generated art → label_ai_generated and a label_applied event (FR12)", async () => {
      const D = "2098-05-05";
      const slug = `it${tag}-label`;
      const warm = loadTemplateFiles(path.join(process.cwd(), "assets", "templates")).find(
        (t) => t.id === "festival-warm-01",
      )!;
      const tid = `it-label-${tag}`;
      extraTemplates.push(tid);
      await w.admin.from("templates").insert({
        id: tid,
        categories: ["festival"],
        tone: "celebratory",
        spec: { ...warm, id: tid, occasionSlugs: [slug], backgroundAiGenerated: true } as never,
        background_ai_generated: true,
        formats: ["square", "story"],
      });
      await occ({ slug, category: "festival", observed_on: D });
      await w.admin
        .from("profiles")
        .update({ election_mode_from: "2098-05-01", election_mode_to: "2098-05-31" })
        .eq("id", w.A1);
      await prepareDrafts(asm(), w.A1, D);
      const post = (await postsOf(w.A1, D))[0]!;
      const r = await revOf(post.current_revision_id!);
      expect(r).toMatchObject({ template_id: tid, label_ai_generated: true });
      expect(
        (
          await w.admin
            .from("compliance_events")
            .select("event")
            .eq("revision_id", r.id)
            .eq("event", "label_applied")
        ).data,
      ).toHaveLength(1);

      // outside the election window the same template gets no label
      await w.admin
        .from("profiles")
        .update({ election_mode_from: "2098-06-01", election_mode_to: "2098-06-30" })
        .eq("id", w.A1);
      const D2 = "2098-05-06";
      await occ({ slug: `${slug}2`, category: "festival", observed_on: D2 });
      await w.admin
        .from("templates")
        .update({
          spec: {
            ...warm,
            id: tid,
            occasionSlugs: [`${slug}2`],
            backgroundAiGenerated: true,
          } as never,
        })
        .eq("id", tid);
      await prepareDrafts(asm(), w.A1, D2);
      expect(
        (await revOf((await postsOf(w.A1, D2))[0]!.current_revision_id!)).label_ai_generated,
      ).toBe(false);
      await w.admin
        .from("profiles")
        .update({ election_mode_from: null, election_mode_to: null })
        .eq("id", w.A1);
    });
  });

  describe("calendar changes: held drafts are skipped and revived (D-016)", () => {
    it("a hold skips the draft; re-verification revives it with a new revision; a user skip is never revived", async () => {
      const D = "2098-06-10";
      const o = await occ({ category: "national", observed_on: D });
      const o2 = await occ({ category: "festival", observed_on: D });
      await prepareDrafts(asm(), w.A1, D);
      const postFor = async (id: string) =>
        (
          await w.admin
            .from("posts")
            .select("*")
            .eq("occasion_id", id)
            .eq("profile_id", w.A1)
            .single()
        ).data!;
      const pa = await postFor(o.id);
      const pb = await postFor(o2.id);

      await holdOccasion(w.admin, o.id, "date doubt");
      expect(
        (await w.admin.from("posts").select("status").eq("id", pa.id).single()).data!.status,
      ).toBe("skipped");
      await w.admin.from("posts").update({ status: "skipped" }).eq("id", pb.id); // the USER skips this one: no calendar event

      let res = await prepareDrafts(asm(), w.A1, D);
      expect(res).toMatchObject({ created: 0, revived: 0, held: 1 }); // held occasion: nothing drafted, only counted

      await verifyOccasion(w.admin, o.id, w.users.adminA.id);
      res = await prepareDrafts(asm(), w.A1, D);
      expect(res).toMatchObject({ created: 0, revived: 1 });
      const revived = (await w.admin.from("posts").select("*").eq("id", pa.id).single()).data!;
      expect(revived.status).toBe("draft");
      const revs = (
        await w.admin
          .from("revisions")
          .select("n, parent_revision_id, ai_meta")
          .eq("post_id", pa.id)
          .order("n")
      ).data!;
      expect(revs.map((r) => r.n)).toEqual([1, 2]);
      expect(revs[1]!.ai_meta).toMatchObject({ revived: true });
      expect(
        (await w.admin.from("posts").select("status").eq("id", pb.id).single()).data!.status,
      ).toBe("skipped"); // stays skipped
    });
  });

  describe("createRevision (FR6, docs/04)", () => {
    let postId: string;
    let r1: string;
    let ownerId: string;
    beforeAll(async () => {
      const D = "2098-07-10";
      await occ({ category: "national", observed_on: D });
      await prepareDrafts(asm(), w.A1, D);
      const post = (await postsOf(w.A1, D))[0]!;
      postId = post.id;
      r1 = post.current_revision_id!;
      ownerId = w.users.ownerA1.id;
      expect((await renderRevision(w.admin, r1)).status).toBe("rendered");
    });
    const edit = (
      base: string,
      changes: Parameters<typeof createRevision>[1]["changes"],
      source: "user" | "ai" = "user",
    ) => createRevision(asm(), { postId, baseRevisionId: base, changes, source, userId: ownerId });

    it("a caption-only edit reuses the poster files: no render job, no new files, same hash (AC2 / FR6)", async () => {
      const usageBefore = (await w.admin.from("ai_usage").select("id").eq("profile_id", w.A1)).data!
        .length;
      const parent = await revOf(r1);
      const r2 = await edit(r1, { caption: "मेरा अपना संपादित कैप्शन" });
      expect(r2).toMatchObject({
        n: 2,
        caption: "मेरा अपना संपादित कैप्शन",
        parent_revision_id: r1,
        source: "user",
        created_by: ownerId,
        render_status: "done",
      });
      expect(r2.poster_paths).toEqual(parent.poster_paths);
      expect(r2.render_inputs_hash).toBe(parent.render_inputs_hash);
      expect(r2.headline).toBe(parent.headline);
      expect(await jobKeys(`render:${r2.id}`)).toEqual([]); // zero render jobs
      expect(await jobKeys(`compliance:${r2.id}`)).toHaveLength(1);
      expect((await w.admin.storage.from("posters").list(`${w.A1}/${r2.id}`)).data).toEqual([]);
      expect(
        (await w.admin.from("ai_usage").select("id").eq("profile_id", w.A1)).data!.length,
      ).toBe(usageBefore); // no AI at all
      const post = (
        await w.admin.from("posts").select("current_revision_id, status").eq("id", postId).single()
      ).data!;
      expect(post).toEqual({ current_revision_id: r2.id, status: "draft" });
      // renderRevision agrees: same inputs as the parent, nothing to render
      expect((await renderRevision(w.admin, r2.id)).status).toBe("reused");
    });

    it("409 when the base is no longer current", async () => {
      await expect(edit(r1, { caption: "stale" })).rejects.toMatchObject({
        status: 409,
        code: "stale_revision",
      });
    });

    it("a headline change needs a render: pending status, a render job, and a fresh render later", async () => {
      const cur = (
        await w.admin.from("posts").select("current_revision_id").eq("id", postId).single()
      ).data!.current_revision_id!;
      const r3 = await edit(cur, { headline: "नया शीर्षक" });
      expect(r3).toMatchObject({
        headline: "नया शीर्षक",
        render_status: "pending",
        poster_paths: null,
      });
      expect(await jobKeys(`render:${r3.id}`)).toEqual([`render:${r3.id}`]);
      expect((await renderRevision(w.admin, r3.id)).status).toBe("rendered");
    });

    it("concurrent edits from the same base: exactly one wins, the other gets 409", async () => {
      const cur = (
        await w.admin.from("posts").select("current_revision_id").eq("id", postId).single()
      ).data!.current_revision_id!;
      const results = await Promise.allSettled([
        edit(cur, { caption: "first" }),
        edit(cur, { caption: "second" }),
      ]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const lost = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
      expect(lost.reason).toMatchObject({ code: "stale_revision" });
      const revs = (await w.admin.from("revisions").select("n").eq("post_id", postId).order("n"))
        .data!;
      expect(revs.map((r) => r.n)).toEqual([...revs.keys()].map((i) => i + 1)); // no gaps, no orphan from the loser
    });

    it("photos must be approved and belong to the profile; templates must be allowed for occasions", async () => {
      const cur = async () =>
        (await w.admin.from("posts").select("current_revision_id").eq("id", postId).single()).data!
          .current_revision_id!;
      const mk = async (profile: string, status: "pending" | "approved") =>
        (
          await w.admin
            .from("photos")
            .insert({
              profile_id: profile,
              storage_path: "x",
              sha256: `s-${randomUUID()}`,
              source: "console",
              status,
            })
            .select("id")
            .single()
        ).data!.id;
      await expect(edit(await cur(), { photoId: await mk(w.A1, "pending") })).rejects.toMatchObject(
        { code: "photo_not_approved" },
      );
      await expect(
        edit(await cur(), { photoId: await mk(w.A2, "approved") }),
      ).rejects.toMatchObject({ code: "photo_not_approved" });
      await expect(edit(await cur(), { templateId: "recap-cover-01" })).rejects.toMatchObject({
        code: "template_not_allowed",
      });
      await expect(edit(await cur(), { templateId: "does-not-exist" })).rejects.toMatchObject({
        code: "template_not_allowed",
      });
      const swapped = await edit(await cur(), { templateId: "festival-warm-01" });
      expect(swapped.render_status).toBe("pending"); // a template swap needs a render
    });
  });

  describe("approveRevision (CH4)", () => {
    const ready = async (profile = w.A1) => {
      const p = await w.newPost(profile);
      await w.admin
        .from("revisions")
        .update({ render_status: "done", poster_paths: {} })
        .eq("id", p.revisionId);
      return p;
    };
    const approve = (
      revisionId: string,
      who: { id: string },
      channel: "pwa" | "whatsapp" | "console" = "pwa",
      onBehalf = false,
    ) => approveRevision(w.admin, { revisionId, userId: who.id, channel, onBehalf });
    const approvals = async (revisionId: string) =>
      (await w.admin.from("approvals").select("*").eq("revision_id", revisionId)).data!;

    it("PWA and WhatsApp share one path: two approvals of one revision leave exactly one approvals row", async () => {
      const { postId, revisionId } = await ready();
      const a = await approve(revisionId, w.users.ownerA1, "pwa");
      const b = await approve(revisionId, w.users.ownerA1, "whatsapp");
      expect(a).toMatchObject({ postId, status: "approved", alreadyApproved: false });
      expect(b).toMatchObject({ status: "approved", alreadyApproved: true });
      const rows = await approvals(revisionId);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        channel: "pwa",
        on_behalf: false,
        user_id: w.users.ownerA1.id,
      });
      expect(
        (await w.admin.from("posts").select("status").eq("id", postId).single()).data!.status,
      ).toBe("approved");
      expect(
        (
          await w.admin
            .from("compliance_events")
            .select("id")
            .eq("revision_id", revisionId)
            .eq("event", "approved")
        ).data,
      ).toHaveLength(1);
    });

    it("concurrent approvals from two channels still produce one row", async () => {
      const { revisionId } = await ready();
      const r = await Promise.all([
        approve(revisionId, w.users.ownerA1, "pwa"),
        approve(revisionId, w.users.ownerA1, "whatsapp"),
      ]);
      expect(r.map((x) => x.status)).toEqual(["approved", "approved"]);
      expect(await approvals(revisionId)).toHaveLength(1);
    });

    it("approvers and delegated editors may approve (recorded as on-behalf); others are forbidden", async () => {
      for (const who of [w.users.approverA1, w.users.delegatedA1]) {
        const { revisionId } = await ready();
        await approve(revisionId, who, "console", false);
        expect((await approvals(revisionId))[0]).toMatchObject({
          on_behalf: true,
          channel: "console",
          user_id: who.id,
        });
      }
      for (const who of [
        w.users.editorA,
        w.users.adminA,
        w.users.ownerA2,
        w.users.editorB,
        w.users.supportA,
      ]) {
        const { revisionId } = await ready();
        await expect(approve(revisionId, who), "should be forbidden").rejects.toMatchObject({
          status: 403,
        });
        expect(await approvals(revisionId)).toEqual([]);
      }
    });

    it("a stale revision cannot be approved (the button for revision n-1)", async () => {
      const { postId, revisionId } = await ready();
      await w.newRevision(postId, 2);
      await expect(approve(revisionId, w.users.ownerA1)).rejects.toMatchObject({
        status: 409,
        code: "stale_revision",
      });
      expect(await approvals(revisionId)).toEqual([]);
    });

    it("needs a rendered poster, and a skipped post must be un-skipped first", async () => {
      const pending = await w.newPost(w.A1);
      await expect(approve(pending.revisionId, w.users.ownerA1)).rejects.toMatchObject({
        code: "not_ready",
      });
      const skipped = await ready();
      await w.admin.from("posts").update({ status: "skipped" }).eq("id", skipped.postId);
      await expect(approve(skipped.revisionId, w.users.ownerA1)).rejects.toMatchObject({
        code: "post_skipped",
      });
      await expect(approve(randomUUID(), w.users.ownerA1)).rejects.toMatchObject({ status: 404 });
    });

    it("approval belongs to the revision: editing afterwards puts the post back to draft", async () => {
      const { postId, revisionId } = await ready();
      await approve(revisionId, w.users.ownerA1);
      const r2 = await createRevision(asm(), {
        postId,
        baseRevisionId: revisionId,
        changes: { caption: "edited after approval" },
        source: "user",
        userId: w.users.ownerA1.id,
      });
      expect(
        (
          await w.admin
            .from("posts")
            .select("status, current_revision_id")
            .eq("id", postId)
            .single()
        ).data,
      ).toEqual({ status: "draft", current_revision_id: r2.id });
      expect(await approvals(r2.id)).toEqual([]); // the new revision needs its own approval
      await expect(
        w.admin.from("posts").update({ status: "approved" }).eq("id", postId),
      ).resolves.toMatchObject({
        error: { message: expect.stringMatching(/without an approval/) },
      });
    });
  });
});
