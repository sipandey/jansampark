import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AiClient } from "@/ai/client";
import { approveRevision } from "@/core/approvals";
import { createRevision } from "@/core/drafting/revisions";
import { ConflictError, StaleRevisionError } from "@/core/errors";
import { cleanupAbandonedSlots, ingestPhotoBytes } from "@/core/photos/ingest";
import { buildRecap, createRecap } from "@/core/recaps";
import { renderRevision } from "@/core/rendering/service";
import { applyRequest, createChangeRequest, transcribeRequest } from "@/core/requests";
import { handlers } from "@/jobs/handlers";
import { enqueueJob } from "@/jobs/queue";
import { makeContext, runJobs } from "@/jobs/runner";
import { FakeTransport, jsonReply, type FakeReply } from "../fixtures/gemini/fake";
import { syntheticPortrait } from "../fixtures/images/synthetic";
import { buildWorld, live, type World } from "./world";

// M8: AC6 (voice/typed request -> new revision for approval, nothing shared), event recap (FR10, AI3), election mode
// label + approval gate (FR12). Gemini is a fake; nothing here makes a paid call.
describe.skipIf(!live)(
  "M8: requests, recap, election mode (hosted dev project, fake Gemini)",
  () => {
    let w: World;
    // A fixed far-future date keeps these rows out of the other suites' "today" occasion matching (global calendar).
    const today = "2031-03-05";
    const occasions: string[] = [];
    const templates: string[] = [];
    const photoIds: string[] = [];

    const enqueue = (j: Parameters<typeof enqueueJob>[1]) => enqueueJob(w.admin, j);
    const aiWith = (t: FakeTransport) =>
      new AiClient({
        db: w.admin,
        transport: t,
        models: { text: "m-text", lite: "m-lite", transcribe: "m-tr" },
        sleep: async () => {},
      });
    const ctxWith = (t: FakeTransport | null) => makeContext(w.admin, t ? aiWith(t) : null);

    let seq = 0;
    async function addPhoto(profileId: string, status: "approved" | "pending", variant: 0 | 1 = 0) {
      seq++;
      const r = await ingestPhotoBytes(w.admin, enqueue, {
        profileId,
        data: await syntheticPortrait(variant, 600 + seq, 800 + (seq % 7)),
        mime: "image/png",
        source: status === "pending" ? "whatsapp" : "console",
      });
      if (status === "approved")
        await w.admin.from("photos").update({ status: "approved" }).eq("id", r.id);
      photoIds.push(r.id);
      return r.id;
    }
    const approvedPhoto = (profileId: string, variant: 0 | 1 = 0) =>
      addPhoto(profileId, "approved", variant);

    /** A rendered, real-template draft of A1 dated today. */
    async function renderedDraft(opts: { photo?: string; date?: string } = {}) {
      const occ = (
        await w.admin
          .from("occasions")
          .insert({
            slug: `m8${randomUUID().slice(0, 8)}`,
            category: "national",
            name_hi: "संविधान दिवस",
            name_en: "Constitution Day",
            observed_on: opts.date ?? today,
            status: "verified",
            verified_at: new Date().toISOString(),
            sources: [{ name: "t", url: "https://example.org" }],
          })
          .select("id")
          .single()
      ).data!.id;
      occasions.push(occ);
      const post = (
        await w.admin
          .from("posts")
          .insert({
            profile_id: w.A1,
            kind: "occasion",
            occasion_id: occ,
            local_date: opts.date ?? today,
            rank: 0.8,
          })
          .select("id")
          .single()
      ).data!.id;
      const rev = (
        await w.admin
          .from("revisions")
          .insert({
            post_id: post,
            n: 1,
            headline: "संविधान दिवस की शुभकामनाएं",
            caption:
              "संविधान दिवस की हार्दिक शुभकामनाएं। आइए, संविधान के मूल्यों का पालन करने का संकल्प लें।\n\n— राजेश",
            lang: "hi",
            template_id: "national-tricolour-01",
            template_version: 1,
            photo_id: opts.photo ?? photoIds[0],
            source: "template",
          })
          .select("id")
          .single()
      ).data!.id;
      await w.admin.from("posts").update({ current_revision_id: rev }).eq("id", post);
      await renderRevision(w.admin, rev);
      return { postId: post, revisionId: rev };
    }

    const interpret = (actions: unknown[], summary = "कैप्शन छोटा किया") =>
      jsonReply({ actions, summary_hi: summary });
    const revisionsOf = async (postId: string) =>
      (await w.admin.from("revisions").select("*").eq("post_id", postId).order("n")).data!;

    beforeAll(async () => {
      w = await buildWorld({ signIn: [] });
      await w.admin
        .from("profiles")
        .update({ ai_budget_paise: 100_000, name_hi: "राजेश", primary_lang: "hi" })
        .eq("id", w.A1);
      await approvedPhoto(w.A1, 0);
    }, 120_000);

    afterAll(async () => {
      for (const id of photoIds)
        await w?.admin
          .from("jobs")
          .delete()
          .in("key", [`tag:${id}`, `cutout:${id}`]);
      await w?.admin.from("jobs").delete().like("key", "recap:%");
      await w?.cleanup(); // posts first: occasions are referenced by them
      if (occasions.length) await w.admin.from("occasions").delete().in("id", occasions);
      if (templates.length) await w.admin.from("templates").delete().in("id", templates);
    });

    describe("AC6: change requests", () => {
      it("a typed Hindi request makes ONE new AI revision for approval; caption-only reuses the poster; nothing is shared", async () => {
        const d = await renderedDraft();
        const base = (await revisionsOf(d.postId))[0]!;
        const req = await createChangeRequest(w.admin, enqueue, {
          postId: d.postId,
          baseRevisionId: d.revisionId,
          channel: "pwa",
          text: "इसे छोटा करो",
          userId: null,
        });
        expect(
          (await w.admin.from("jobs").select("type").eq("key", `request:${req.id}`)).data,
        ).toEqual([{ type: "apply_request" }]);

        const t = new FakeTransport().enqueue(
          interpret([{ type: "rewrite_caption", caption: "संविधान दिवस की शुभकामनाएं।\n\n— राजेश" }]),
        );
        expect(await applyRequest(ctxWith(t), req.id)).toBe("applied");

        const revs = await revisionsOf(d.postId);
        expect(revs).toHaveLength(2);
        expect(revs[1]).toMatchObject({
          n: 2,
          source: "ai",
          parent_revision_id: base.id,
          caption: "संविधान दिवस की शुभकामनाएं।\n\n— राजेश",
          render_status: "done",
        });
        expect(revs[1]!.poster_paths).toEqual(base.poster_paths); // FR6: no new image work
        expect(revs[1]!.ai_meta).toMatchObject({
          request_id: req.id,
          applied: ["rewrite_caption"],
        });
        const post = (
          await w.admin
            .from("posts")
            .select("status, current_revision_id")
            .eq("id", d.postId)
            .single()
        ).data!;
        expect(post).toMatchObject({ status: "draft", current_revision_id: revs[1]!.id });
        expect(
          (
            await w.admin
              .from("approvals")
              .select("id")
              .in(
                "revision_id",
                revs.map((r) => r.id),
              )
          ).data,
        ).toHaveLength(0);
        expect(
          (await w.admin.from("export_events").select("id").eq("post_id", d.postId)).data,
        ).toHaveLength(0);
        const row = (await w.admin.from("change_requests").select("*").eq("id", req.id).single())
          .data!;
        expect(row).toMatchObject({ status: "applied", result_revision_id: revs[1]!.id });
        expect(JSON.parse(t.calls[0]!.input)).toMatchObject({ request: "इसे छोटा करो" });

        // idempotent: a retried job applies nothing more
        expect(await applyRequest(ctxWith(new FakeTransport()), req.id)).toBe("skipped");
        expect(await revisionsOf(d.postId)).toHaveLength(2);
      }, 60_000);

      it("a voice note is transcribed, the audio is deleted, and the transcript drives the same flow", async () => {
        const d = await renderedDraft();
        const path = `${w.A1}/${randomUUID()}.webm`;
        await w.admin.storage
          .from("audio")
          .upload(path, Buffer.from("fake-opus-bytes"), { contentType: "audio/webm" });
        const req = await createChangeRequest(w.admin, enqueue, {
          postId: d.postId,
          baseRevisionId: d.revisionId,
          channel: "pwa",
          audioPath: path,
          userId: null,
        });
        expect(
          (await w.admin.from("jobs").select("type").eq("key", `transcribe:${req.id}`)).data,
        ).toEqual([{ type: "transcribe" }]);

        const t = new FakeTransport().enqueue({
          text: "इसे छोटा करो",
          inputTokens: 80,
          outputTokens: 6,
        });
        expect(await transcribeRequest(ctxWith(t), req.id)).toBe("transcribed");
        expect(t.calls[0]).toMatchObject({ model: "m-tr", json: false });
        expect(t.calls[0]!.media?.[0]?.mime).toBe("audio/webm");

        const row = (await w.admin.from("change_requests").select("*").eq("id", req.id).single())
          .data!;
        expect(row).toMatchObject({ text: "इसे छोटा करो", audio_path: null, status: "queued" });
        const { data: file } = await w.admin.storage.from("audio").download(path);
        expect(file).toBeNull(); // audio is deleted after transcription
        expect(
          (await w.admin.from("jobs").select("type").eq("key", `request:${req.id}`)).data,
        ).toEqual([{ type: "apply_request" }]);

        const t2 = new FakeTransport().enqueue(
          interpret([{ type: "rewrite_caption", caption: "छोटा कैप्शन।\n\n— राजेश" }]),
        );
        expect(await applyRequest(ctxWith(t2), req.id)).toBe("applied");
        expect((await revisionsOf(d.postId))[1]).toMatchObject({
          source: "ai",
          caption: "छोटा कैप्शन।\n\n— राजेश",
        });
        expect(
          (
            await w.admin
              .from("ai_usage")
              .select("task")
              .eq("profile_id", w.A1)
              .eq("task", "transcribe")
          ).data!.length,
        ).toBeGreaterThan(0);
      }, 60_000);

      it("unknown or unapproved photos and unknown templates are dropped; nothing valid means no new revision", async () => {
        const d = await renderedDraft();
        const pending = { photoId: await addPhoto(w.A1, "pending", 1) };
        const req = await createChangeRequest(w.admin, enqueue, {
          postId: d.postId,
          baseRevisionId: d.revisionId,
          channel: "pwa",
          text: "दूसरी फ़ोटो लगाओ",
          userId: null,
        });
        const t = new FakeTransport().enqueue(
          interpret([
            { type: "swap_photo", photoId: pending.photoId },
            { type: "swap_photo", photoId: randomUUID() },
            { type: "swap_template", templateId: "no-such-template" },
          ]),
        );
        expect(await applyRequest(ctxWith(t), req.id)).toBe("rejected");
        expect(await revisionsOf(d.postId)).toHaveLength(1);
        expect(
          (
            await w.admin
              .from("change_requests")
              .select("status, interpretation")
              .eq("id", req.id)
              .single()
          ).data,
        ).toMatchObject({ status: "rejected", interpretation: { reason: "no_valid_actions" } });
      }, 60_000);

      it("an approved photo swap works and queues a render; clarify and skip_post create no revision", async () => {
        const d = await renderedDraft();
        const other = await approvedPhoto(w.A1, 1);
        const r1 = await createChangeRequest(w.admin, enqueue, {
          postId: d.postId,
          baseRevisionId: d.revisionId,
          channel: "pwa",
          text: "दूसरी फ़ोटो",
          userId: null,
        });
        expect(
          await applyRequest(
            ctxWith(
              new FakeTransport().enqueue(interpret([{ type: "swap_photo", photoId: other }])),
            ),
            r1.id,
          ),
        ).toBe("applied");
        const revs = await revisionsOf(d.postId);
        expect(revs[1]).toMatchObject({ photo_id: other, render_status: "done" });
        expect(revs[1]!.poster_paths).not.toEqual(revs[0]!.poster_paths);

        const cur = revs[1]!.id;
        const r2 = await createChangeRequest(w.admin, enqueue, {
          postId: d.postId,
          baseRevisionId: cur,
          channel: "pwa",
          text: "कुछ बदलो",
          userId: null,
        });
        expect(
          await applyRequest(
            ctxWith(
              new FakeTransport().enqueue(
                interpret([{ type: "clarify", question: "क्या बदलना है?" }]),
              ),
            ),
            r2.id,
          ),
        ).toBe("rejected");
        const r3 = await createChangeRequest(w.admin, enqueue, {
          postId: d.postId,
          baseRevisionId: cur,
          channel: "pwa",
          text: "यह पोस्ट हटाओ",
          userId: null,
        });
        expect(
          await applyRequest(
            ctxWith(new FakeTransport().enqueue(interpret([{ type: "skip_post" }]))),
            r3.id,
          ),
        ).toBe("rejected");
        expect(await revisionsOf(d.postId)).toHaveLength(2);
        expect(
          (await w.admin.from("posts").select("status").eq("id", d.postId).single()).data!.status,
        ).toBe("draft"); // skip needs confirmation
        expect(
          (await w.admin.from("change_requests").select("interpretation").eq("id", r3.id).single())
            .data!.interpretation,
        ).toMatchObject({ skip_requested: true });
      }, 90_000);

      it("a request on an out-of-date draft is refused (409) and one that goes stale is rejected", async () => {
        const d = await renderedDraft();
        await expect(
          createChangeRequest(w.admin, enqueue, {
            postId: d.postId,
            baseRevisionId: randomUUID(),
            channel: "pwa",
            text: "x",
            userId: null,
          }),
        ).rejects.toBeInstanceOf(StaleRevisionError);
        const req = await createChangeRequest(w.admin, enqueue, {
          postId: d.postId,
          baseRevisionId: d.revisionId,
          channel: "pwa",
          text: "छोटा करो",
          userId: null,
        });
        await createRevision(
          { db: w.admin, enqueue },
          {
            postId: d.postId,
            baseRevisionId: d.revisionId,
            changes: { caption: "हाथ से बदला" },
            source: "user",
          },
        );
        expect(await applyRequest(ctxWith(new FakeTransport()), req.id)).toBe("rejected");
        expect(
          (await w.admin.from("change_requests").select("interpretation").eq("id", req.id).single())
            .data!.interpretation,
        ).toMatchObject({ reason: "stale" });
      }, 60_000);

      it("an AI budget of zero fails the request without a paid call", async () => {
        const d = await renderedDraft();
        await w.admin.from("profiles").update({ ai_budget_paise: 0 }).eq("id", w.A1);
        try {
          const req = await createChangeRequest(w.admin, enqueue, {
            postId: d.postId,
            baseRevisionId: d.revisionId,
            channel: "pwa",
            text: "छोटा करो",
            userId: null,
          });
          const t = new FakeTransport();
          expect(await applyRequest(ctxWith(t), req.id)).toBe("failed");
          expect(t.calls).toHaveLength(0);
        } finally {
          await w.admin.from("profiles").update({ ai_budget_paise: 100_000 }).eq("id", w.A1);
        }
      }, 60_000);

      it("the job handlers run transcribe then apply_request end to end", async () => {
        const d = await renderedDraft();
        const path = `${w.A1}/${randomUUID()}.webm`;
        await w.admin.storage
          .from("audio")
          .upload(path, Buffer.from("x".repeat(50)), { contentType: "audio/webm" });
        const req = await createChangeRequest(w.admin, enqueue, {
          postId: d.postId,
          baseRevisionId: d.revisionId,
          channel: "pwa",
          audioPath: path,
          userId: null,
        });
        const t = new FakeTransport().enqueue(
          { text: "इसे छोटा करो" },
          interpret([{ type: "rewrite_caption", caption: "छोटा।\n\n— राजेश" }]),
        );
        const ctx = ctxWith(t);
        await runJobs(ctx, handlers, { keyPrefix: `transcribe:${req.id}` });
        await runJobs(ctx, handlers, { keyPrefix: `request:${req.id}` });
        expect(
          (await w.admin.from("change_requests").select("status").eq("id", req.id).single()).data!
            .status,
        ).toBe("applied");
      }, 60_000);
    });

    describe("FR10: event recap", () => {
      it("10 approved photos produce a recap post with 3-5 selected photos, a validated cover and a press note", async () => {
        const ids: string[] = [];
        for (let i = 0; i < 10; i++) ids.push(await approvedPhoto(w.A1, (i % 2) as 0 | 1));
        const recap = await createRecap(w.admin, enqueue, {
          profileId: w.A1,
          photoIds: ids,
          title: "जनसुनवाई शिविर",
          userId: null,
        });
        const bogus = randomUUID();
        const t = new FakeTransport((req) => {
          const offered = (
            JSON.parse(req.input) as { photo_ids_in_order: { id: string }[] }
          ).photo_ids_in_order.map((p) => p.id);
          expect(req.media).toHaveLength(offered.length); // a thumbnail per approved photo
          return jsonReply({
            selected: [offered[2], bogus, offered[0], offered[5], offered[7]],
            cover: bogus,
            caption: "जनसुनवाई शिविर की झलकियाँ।",
            press_note: "आज जनसुनवाई शिविर आयोजित हुआ।",
          }) as FakeReply;
        });
        expect(await buildRecap(ctxWith(t), recap.id)).toBe("built");

        const r = (await w.admin.from("recaps").select("*").eq("id", recap.id).single()).data!;
        expect(r.status).toBe("ready");
        expect(r.selected_photo_ids!.length).toBeGreaterThanOrEqual(3);
        expect(r.selected_photo_ids!.length).toBeLessThanOrEqual(5);
        expect(r.selected_photo_ids!.every((id) => ids.includes(id))).toBe(true); // never an id the model invented
        expect(r.press_note).toContain("जनसुनवाई");
        const post = (await w.admin.from("posts").select("*").eq("recap_id", recap.id).single())
          .data!;
        expect(post.kind).toBe("recap");
        const rev = (
          await w.admin.from("revisions").select("*").eq("id", post.current_revision_id!).single()
        ).data!;
        expect(rev).toMatchObject({ template_id: "recap-cover-01", headline: "जनसुनवाई शिविर" });
        expect(r.selected_photo_ids).toContain(rev.photo_id); // cover is one of the selected
        expect((await renderRevision(w.admin, rev.id)).status).toBe("rendered");

        // idempotent
        expect(await buildRecap(ctxWith(new FakeTransport()), recap.id)).toBe("skipped");
        expect(
          (await w.admin.from("posts").select("id").eq("recap_id", recap.id)).data,
        ).toHaveLength(1);
      }, 180_000);

      it("pending photos never reach a recap: with fewer than 3 approved the recap waits", async () => {
        const a = await approvedPhoto(w.A1);
        const pend = [];
        for (let i = 0; i < 2; i++) {
          pend.push(await addPhoto(w.A1, "pending", (i % 2) as 0 | 1));
        }
        const recap = await createRecap(w.admin, enqueue, {
          profileId: w.A1,
          photoIds: [a, ...pend],
          userId: null,
        });
        const t = new FakeTransport();
        expect(await buildRecap(ctxWith(t), recap.id)).toBe("waiting");
        expect(t.calls).toHaveLength(0);
        expect(
          (await w.admin.from("posts").select("id").eq("recap_id", recap.id)).data,
        ).toHaveLength(0);
      }, 60_000);

      it("rejects fewer than 3 photos and photos of another profile", async () => {
        await expect(
          createRecap(w.admin, enqueue, {
            profileId: w.A1,
            photoIds: [photoIds[0]!],
            userId: null,
          }),
        ).rejects.toMatchObject({ status: 400 });
        const foreign = await approvedPhoto(w.A2);
        await expect(
          createRecap(w.admin, enqueue, {
            profileId: w.A1,
            photoIds: [photoIds[0]!, photoIds[1]!, foreign],
            userId: null,
          }),
        ).rejects.toMatchObject({ status: 400 });
      }, 60_000);
    });

    describe("M9: housekeeping", () => {
      it("abandoned upload slots older than a day are removed; fresh ones and real photos stay", async () => {
        const mk = async (sha: string, ageH: number) =>
          (
            await w.admin
              .from("photos")
              .insert({
                profile_id: w.A1,
                storage_path: `${w.A1}/${randomUUID()}/original.jpg`,
                sha256: sha,
                source: "pwa",
                status: "pending",
                created_at: new Date(Date.now() - ageH * 3_600_000).toISOString(),
              })
              .select("id")
              .single()
          ).data!.id;
        const old = await mk(`pending-${randomUUID()}`, 30);
        const fresh = await mk(`pending-${randomUUID()}`, 1);
        const real = await mk(`real-${randomUUID()}`, 40);
        expect(await cleanupAbandonedSlots(w.admin, new Date())).toBeGreaterThanOrEqual(1);
        const left = (
          await w.admin.from("photos").select("id").in("id", [old, fresh, real])
        ).data!.map((r) => r.id);
        expect(left.sort()).toEqual([fresh, real].sort());
      }, 60_000);
    });

    describe("FR12: election mode", () => {
      it("swapping to an AI-background template inside the election window sets the label; rendering applies it and logs it", async () => {
        await w.admin
          .from("profiles")
          .update({ election_mode_from: today, election_mode_to: today })
          .eq("id", w.A1);
        const id = `it-aibg-${randomUUID().slice(0, 6)}`;
        templates.push(id);
        const src = (
          await w.admin.from("templates").select("*").eq("id", "national-tricolour-01").single()
        ).data!;
        const { id: _id, ...rest } = src;
        void _id;
        await w.admin.from("templates").insert({ ...rest, id, background_ai_generated: true });
        try {
          const d = await renderedDraft();
          const rev = await createRevision(
            { db: w.admin, enqueue },
            {
              postId: d.postId,
              baseRevisionId: d.revisionId,
              changes: { templateId: id },
              source: "user",
            },
          );
          expect(rev.label_ai_generated).toBe(true);
          expect((await renderRevision(w.admin, rev.id)).status).toBe("rendered");
          const ev = (
            await w.admin.from("compliance_events").select("details").eq("revision_id", rev.id)
          ).data!;
          expect(ev.some((e) => (e.details as { ai_label?: boolean }).ai_label === true)).toBe(
            true,
          );

          // outside the window the same swap carries no label
          await w.admin
            .from("profiles")
            .update({ election_mode_from: null, election_mode_to: null })
            .eq("id", w.A1);
          const d2 = await renderedDraft();
          const rev2 = await createRevision(
            { db: w.admin, enqueue },
            {
              postId: d2.postId,
              baseRevisionId: d2.revisionId,
              changes: { templateId: id },
              source: "user",
            },
          );
          expect(rev2.label_ai_generated).toBe(false);
        } finally {
          await w.admin
            .from("profiles")
            .update({ election_mode_from: null, election_mode_to: null })
            .eq("id", w.A1);
        }
      }, 120_000);

      it("an attack/political_claim flag in election mode needs an editor (consultant) to approve", async () => {
        const d = await renderedDraft();
        await w.admin.from("compliance_events").insert({
          revision_id: d.revisionId,
          event: "ai_check",
          details: {
            ok: false,
            election_mode: true,
            flags: [{ type: "attack", excerpt: "x", suggestion: "y" }],
          },
        });
        const owner = w.users.ownerA1.id;
        await expect(
          approveRevision(w.admin, {
            revisionId: d.revisionId,
            userId: owner,
            channel: "pwa",
            onBehalf: false,
          }),
        ).rejects.toMatchObject({ code: "election_review_required" });
        expect(
          (
            await w.admin
              .from("compliance_events")
              .select("event")
              .eq("revision_id", d.revisionId)
              .eq("event", "election_gate")
          ).data,
        ).toHaveLength(1);

        await w.admin
          .from("org_members")
          .insert({ org_id: w.orgA, user_id: w.users.delegatedA1.id, role: "editor" });
        const ok = await approveRevision(w.admin, {
          revisionId: d.revisionId,
          userId: w.users.delegatedA1.id,
          channel: "console",
          onBehalf: true,
        });
        expect(ok.status).toBe("approved");
        await w.admin.from("org_members").delete().eq("user_id", w.users.delegatedA1.id);

        // a non-election flag never blocks the owner
        const d2 = await renderedDraft();
        await w.admin.from("compliance_events").insert({
          revision_id: d2.revisionId,
          event: "ai_check",
          details: {
            ok: false,
            election_mode: false,
            flags: [{ type: "attack", excerpt: "x", suggestion: "y" }],
          },
        });
        expect(
          (
            await approveRevision(w.admin, {
              revisionId: d2.revisionId,
              userId: owner,
              channel: "pwa",
              onBehalf: false,
            })
          ).status,
        ).toBe("approved");
        expect(ConflictError).toBeDefined();
      }, 120_000);
    });
  },
);
