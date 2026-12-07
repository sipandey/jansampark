import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AiClient, type ImageRequest } from "@/ai/client";
import { WaClient } from "@/channels/whatsapp/client";
import { copy } from "@/channels/whatsapp/copy";
import { createWaDeps, type WaDeps } from "@/channels/whatsapp/deps";
import { handleInbound } from "@/channels/whatsapp/machine";
import type { InboundEvent } from "@/channels/whatsapp/types";
import { buildOnDemandPost } from "@/core/custom";
import { createRevision } from "@/core/drafting/revisions";
import { ingestPhotoBytes } from "@/core/photos/ingest";
import { handlers } from "@/jobs/handlers";
import { enqueueJob } from "@/jobs/queue";
import { makeContext, runJobs } from "@/jobs/runner";
import { istDate } from "@/lib/clock";
import { FakeTransport, jsonReply } from "../fixtures/gemini/fake";
import { syntheticPortrait } from "../fixtures/images/synthetic";
import { FakeWaHttp } from "../fixtures/wa/fake-http";
import { buildWorld, live, type World } from "./world";

// D-024: richer WhatsApp (menu, profile setup, posts on demand) and AI scene pictures. Gemini and Meta are fakes.
class ImageFake extends FakeTransport {
  images: ImageRequest[] = [];
  async generateImage(req: ImageRequest) {
    this.images.push(req);
    const png = await sharp({
      create: { width: 1024, height: 1024, channels: 3, background: "#1E3A8A" },
    })
      .png()
      .toBuffer();
    return { png, inputTokens: 40, outputTokens: 1290 };
  }
}

describe.skipIf(!live)("D-024: on-demand posts, scene pictures, WhatsApp profile setup", () => {
  let w: World;
  const REGION = `IN-ZZ-${randomUUID().slice(0, 6)}`;
  const today = istDate(new Date());
  const PHONE = `+917${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
  const FROM = PHONE.slice(1);
  const fake = new FakeWaHttp();
  const occasions: string[] = [];
  const photoIds: string[] = [];
  let occ: string;
  let profilePhoto: string;
  let seq = 0;

  const enqueue = (j: Parameters<typeof enqueueJob>[1]) => enqueueJob(w.admin, j);
  const aiWith = (t: FakeTransport) =>
    new AiClient({
      db: w.admin,
      transport: t,
      models: { text: "m-text", lite: "m-lite", transcribe: "m-tr", image: "m-img" },
      sleep: async () => {},
    });
  const ctxWith = (t: FakeTransport, wa: WaDeps | null = null) =>
    makeContext(w.admin, aiWith(t), { wa });
  const waDeps = (): WaDeps =>
    createWaDeps(w.admin, {
      client: new WaClient(fake, "PHONE_ID"),
      allowed: [FROM],
      production: false,
      briefTemplate: null,
      loginTemplate: null,
      appUrl: "http://localhost:3000",
    });
  const ev = (
    e: Partial<InboundEvent> & { type: InboundEvent["type"] },
    extra: Record<string, unknown> = {},
  ) =>
    ({
      wamid: `wamid.${randomUUID()}`,
      from: PHONE,
      at: new Date(),
      ...e,
      ...extra,
    }) as InboundEvent;
  const say = (text: string) => handleInbound(waDeps(), ev({ type: "text" }, { text }));
  const texts = () =>
    fake.sent.filter((m) => m.type === "text").map((m) => (m.text as { body: string }).body);

  async function addPhoto(profileId: string, status: "approved" | "pending") {
    seq++;
    const r = await ingestPhotoBytes(w.admin, enqueue, {
      profileId,
      data: await syntheticPortrait(0, 600 + seq, 800 + seq),
      mime: "image/png",
      source: "console",
    });
    if (status === "approved")
      await w.admin.from("photos").update({ status: "approved" }).eq("id", r.id);
    photoIds.push(r.id);
    return r.id;
  }
  const profile = async () =>
    (await w.admin.from("profiles").select("*").eq("id", w.A1).single()).data!;
  const jobs = async (prefix: string) =>
    (await w.admin.from("jobs").select("type, payload, key").like("key", `${prefix}%`)).data!;

  beforeAll(async () => {
    w = await buildWorld({ signIn: [] });
    await w.admin
      .from("regions")
      .insert({ id: REGION, name_hi: "परीक्षण", name_en: "Test region", state_code: "ZZ" });
    await w.admin
      .from("profiles")
      .update({
        region_ids: [REGION],
        whatsapp_e164: PHONE,
        name_hi: "राजेश कुमार",
        ai_budget_paise: 100_000,
        primary_lang: "hi",
      })
      .eq("id", w.A1);
    occ = (
      await w.admin
        .from("occasions")
        .insert({
          slug: `m10${randomUUID().slice(0, 6)}`,
          category: "national",
          name_hi: "एम-दस विशेष दिवस",
          name_en: "Test day",
          observed_on: today,
          status: "verified",
          verified_at: new Date().toISOString(),
          scope_region_ids: [REGION],
          sources: [{ name: "t", url: "https://example.org" }],
        })
        .select("id")
        .single()
    ).data!.id;
    occasions.push(occ);
    // an unverified occasion must never be offered
    occasions.push(
      (
        await w.admin
          .from("occasions")
          .insert({
            slug: `m10h${randomUUID().slice(0, 6)}`,
            category: "national",
            name_hi: "अप्रमाणित दिवस",
            name_en: "Held day",
            observed_on: today,
            status: "draft",
            scope_region_ids: [REGION],
            sources: [{ name: "t", url: "https://example.org" }],
          })
          .select("id")
          .single()
      ).data!.id,
    );
    profilePhoto = await addPhoto(w.A1, "approved");
    await w.admin.from("profiles").update({ profile_photo_id: profilePhoto }).eq("id", w.A1);
  }, 120_000);

  afterAll(async () => {
    for (const id of photoIds)
      await w?.admin
        .from("jobs")
        .delete()
        .in("key", [`tag:${id}`, `cutout:${id}`]);
    await w?.admin.from("jobs").delete().like("key", "custom:%");
    await w?.admin.from("wa_messages").delete().eq("e164", PHONE);
    await w?.admin.from("wa_contacts").delete().eq("e164", PHONE);
    await w?.cleanup();
    if (occasions.length) await w.admin.from("occasions").delete().in("id", occasions);
    await w?.admin.from("regions").delete().eq("id", REGION);
  });

  describe("scene pictures", () => {
    it("a typed topic with a scene: AI text + painted background (no photo sent to the model) + the real approved photo composited", async () => {
      const t = new ImageFake().enqueue(
        jsonReply({
          headline: "स्वास्थ्य शिविर का धन्यवाद",
          caption: "कल के स्वास्थ्य शिविर में आए सभी लोगों का धन्यवाद।\n\n— राजेश कुमार",
          scene_prompt: "soft green and saffron abstract light, lotus motifs",
        }),
      );
      const ref = `ref-${randomUUID()}`;
      const res = await buildOnDemandPost(ctxWith(t), {
        profileId: w.A1,
        topic: "कल के स्वास्थ्य शिविर का धन्यवाद",
        scene: true,
        userId: null,
        ref,
        notify: null,
      });
      expect(res.ok).toBe(true);
      if (!res.ok) return;

      // the image model got a text-only prompt that forbids people, faces and text
      expect(t.images).toHaveLength(1);
      const prompt = t.images[0]!.prompt;
      expect(prompt).toMatch(/no people, no faces/i);
      expect(prompt).toMatch(/no text/i);
      expect(prompt).toContain("lotus motifs");
      expect(Object.keys(t.images[0]!)).toEqual(["model", "prompt", "timeoutMs"]); // no image / media field at all
      expect(t.images[0]!.model).toBe("m-img");

      const post = (await w.admin.from("posts").select("*").eq("id", res.postId).single()).data!;
      expect(post).toMatchObject({
        kind: "request",
        status: "draft",
        current_revision_id: res.revisionId,
      });
      const rev = (await w.admin.from("revisions").select("*").eq("id", res.revisionId).single())
        .data!;
      expect(rev).toMatchObject({
        template_id: "scene-custom-01",
        photo_id: profilePhoto,
        source: "ai",
        render_status: "done",
      });
      const meta = rev.ai_meta as { background_path: string; image_model: string };
      expect(meta.background_path).toMatch(new RegExp(`^generated/${w.A1}/`));
      expect(meta.image_model).toBe("m-img");
      expect(
        (await w.admin.storage.from("assets").download(meta.background_path)).data,
      ).not.toBeNull();
      expect(
        (await w.admin.from("approvals").select("id").eq("revision_id", rev.id)).data,
      ).toHaveLength(0); // nothing is approved by asking
      expect(
        (
          await w.admin
            .from("ai_usage")
            .select("task, ok")
            .eq("profile_id", w.A1)
            .eq("task", "image")
        ).data!.some((r) => r.ok),
      ).toBe(true);

      // idempotent: the same WhatsApp message never makes a second post
      const again = await buildOnDemandPost(ctxWith(new ImageFake()), {
        profileId: w.A1,
        topic: "कल के स्वास्थ्य शिविर का धन्यवाद",
        scene: true,
        userId: null,
        ref,
        notify: null,
      });
      expect(again).toMatchObject({ ok: true, postId: res.postId, revisionId: res.revisionId });

      // a caption edit keeps the scene and reuses the poster (FR6)
      const edited = await createRevision(
        { db: w.admin, enqueue },
        {
          postId: res.postId,
          baseRevisionId: res.revisionId,
          changes: { caption: "नया कैप्शन" },
          source: "user",
        },
      );
      expect((edited.ai_meta as { background_path?: string }).background_path).toBe(
        meta.background_path,
      );
      expect(edited.render_status).toBe("done");
      expect(edited.poster_paths).toEqual(rev.poster_paths);
    }, 180_000);

    it("inside the election window an AI-scene poster carries the AI label", async () => {
      await w.admin
        .from("profiles")
        .update({ election_mode_from: today, election_mode_to: today })
        .eq("id", w.A1);
      try {
        const t = new ImageFake().enqueue(
          jsonReply({
            headline: "धन्यवाद",
            caption: "धन्यवाद।\n\n— राजेश कुमार",
            scene_prompt: "abstract blue light",
          }),
        );
        const res = await buildOnDemandPost(ctxWith(t), {
          profileId: w.A1,
          topic: "सभी का धन्यवाद",
          scene: true,
          userId: null,
          ref: `ref-${randomUUID()}`,
          notify: null,
        });
        expect(res.ok).toBe(true);
        if (!res.ok) return;
        const rev = (
          await w.admin
            .from("revisions")
            .select("label_ai_generated")
            .eq("id", res.revisionId)
            .single()
        ).data!;
        expect(rev.label_ai_generated).toBe(true);
        const ev = (
          await w.admin
            .from("compliance_events")
            .select("details")
            .eq("revision_id", res.revisionId)
        ).data!;
        expect(ev.some((e) => (e.details as { ai_label?: boolean }).ai_label === true)).toBe(true);
      } finally {
        await w.admin
          .from("profiles")
          .update({ election_mode_from: null, election_mode_to: null })
          .eq("id", w.A1);
      }
    }, 180_000);

    it("no approved photo means no scene (the real photo is the point), and no image is painted", async () => {
      const lone = (
        await w.admin
          .from("profiles")
          .insert({
            org_id: w.orgA,
            name_hi: "बिना फ़ोटो",
            name_en: "No Photo",
            region_ids: [REGION],
            ai_budget_paise: 100_000,
          })
          .select("id")
          .single()
      ).data!.id;
      const t = new ImageFake().enqueue(
        jsonReply({ headline: "नमस्ते", caption: "नमस्ते।", scene_prompt: "abstract" }),
      );
      const res = await buildOnDemandPost(ctxWith(t), {
        profileId: lone,
        topic: "नमस्ते कहना है",
        scene: true,
        userId: null,
        ref: `ref-${randomUUID()}`,
        notify: null,
      });
      expect(res).toEqual({ ok: false, reason: "no_photo" });
      expect(t.images).toHaveLength(0);
    }, 60_000);

    it("a spent AI budget skips the image call (no paid call) and says why", async () => {
      await w.admin.from("profiles").update({ ai_budget_paise: 0 }).eq("id", w.A1);
      try {
        const t = new ImageFake();
        const res = await buildOnDemandPost(ctxWith(t), {
          profileId: w.A1,
          topic: "बजट परीक्षण विषय",
          scene: true,
          userId: null,
          ref: `ref-${randomUUID()}`,
          notify: null,
        });
        expect(res).toEqual({ ok: false, reason: "budget" });
        expect(t.images).toHaveLength(0);
      } finally {
        await w.admin.from("profiles").update({ ai_budget_paise: 100_000 }).eq("id", w.A1);
      }
    }, 60_000);

    it("an occasion chosen from the calendar: unverified ones are refused, verified ones reuse the existing post", async () => {
      const held = occasions[1]!;
      const refused = await buildOnDemandPost(ctxWith(new ImageFake()), {
        profileId: w.A1,
        occasionId: held,
        scene: false,
        userId: null,
        ref: `ref-${randomUUID()}`,
        notify: null,
      });
      expect(refused).toEqual({ ok: false, reason: "not_verified" });
      const first = await buildOnDemandPost(ctxWith(new ImageFake()), {
        profileId: w.A1,
        occasionId: occ,
        scene: false,
        userId: null,
        ref: `ref-${randomUUID()}`,
        notify: null,
      });
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      const rev = (
        await w.admin
          .from("revisions")
          .select("photo_id, template_id")
          .eq("id", first.revisionId)
          .single()
      ).data!;
      expect(rev.photo_id).toBe(profilePhoto); // the chosen profile picture is preferred
      const second = await buildOnDemandPost(ctxWith(new ImageFake()), {
        profileId: w.A1,
        occasionId: occ,
        scene: false,
        userId: null,
        ref: `ref-${randomUUID()}`,
        notify: null,
      });
      expect(second).toMatchObject({ ok: true, postId: first.postId });
      expect(
        (await w.admin.from("posts").select("id").eq("profile_id", w.A1).eq("occasion_id", occ))
          .data,
      ).toHaveLength(1);
    }, 180_000);
  });

  describe("English and Hindi commands (D-025)", () => {
    it("replies follow the language the owner writes in (digits and buttons keep it) while posts follow the profile's post language", async () => {
      await w.admin
        .from("profiles")
        .update({
          primary_lang: "hi",
          name_en: "Rajesh Kumar",
          designation_en: "MLA",
          caption_langs: ["hi", "en"],
        })
        .eq("id", w.A1);
      await w.admin
        .from("wa_contacts")
        .upsert({ e164: PHONE, profile_id: w.A1, state: "idle", state_context: {} });
      try {
        // English commands, Hindi post language: the chat is English
        fake.reset();
        await say("menu");
        const menu = fake.sent.at(-1) as {
          interactive: {
            body: { text: string };
            action: { buttons: { reply: { title: string } }[] };
          };
        };
        expect(menu.interactive.body.text).toContain("Hello Rajesh Kumar");
        expect(menu.interactive.action.buttons.map((b) => b.reply.title)).toEqual([
          "Today's posts",
          "Create new post",
          "My profile",
        ]);
        expect(menu.interactive.action.buttons.every((b) => [...b.reply.title].length <= 20)).toBe(
          true,
        );

        fake.reset();
        await say("help");
        expect(texts()[0]).toContain("Jansampark – you can write:");
        await say("my profile");
        expect(texts().at(-1)).toContain("Post language: हिंदी");
        await say("3"); // a bare digit stays in English
        expect(texts().at(-1)).toBe("Type your constituency / ward (e.g. Lucknow Central).");
        await say("0");
        expect(texts().at(-1)).toBe("Okay, cancelled.");

        fake.reset();
        await say("new post");
        expect(texts()[0]).toContain("Which occasion should the post be for?");
        expect(texts()[0]).toContain("Test day");
        await say("0");

        // the same owner, now typing Hindi: replies switch to Hindi even though the post language is unchanged
        fake.reset();
        await say("मेनू");
        const hiMenu = fake.sent.at(-1) as { interactive: { body: { text: string } } };
        expect(hiMenu.interactive.body.text).toContain("नमस्ते");
        await say("प्रोफ़ाइल");
        await say("4");
        expect(texts().at(-1)).toContain("पोस्ट किस भाषा में बनें");
        await say("2"); // English posts; the chat stays Hindi
        expect(texts().at(-2)).toBe("✅ सहेज लिया।");
        expect(await profile()).toMatchObject({ primary_lang: "en" });
        await say("0");

        // a button tap follows its own title's language
        fake.reset();
        await handleInbound(
          waDeps(),
          ev({ type: "button" }, { id: "m:profile", title: "My profile" }),
        );
        expect(texts()[0]).toContain("Your profile:");

        // an unregistered number gets both languages
        fake.reset();
        const other = `+916${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
        await handleInbound(
          createWaDeps(w.admin, {
            client: new WaClient(fake, "PHONE_ID"),
            allowed: [other.slice(1)],
            production: false,
            briefTemplate: null,
            loginTemplate: null,
            appUrl: "http://x",
          }),
          ev({ type: "text" }, { text: "hi", from: other }),
        );
        await w.admin.from("wa_contacts").delete().eq("e164", other);
        await w.admin.from("wa_messages").delete().eq("e164", other);
        expect(texts()[0]).toContain("रजिस्टर नहीं");
        expect(texts()[0]).toContain("not registered");
      } finally {
        await w.admin.from("profiles").update({ primary_lang: "hi" }).eq("id", w.A1);
      }
    }, 120_000);
  });

  describe("WhatsApp: menu, profile setup, new post", () => {
    it("menu shows three buttons; profile setup edits name, designation and language directly", async () => {
      fake.reset();
      await say("मेनू");
      const menu = fake.sent.at(-1) as {
        type: string;
        interactive: { action: { buttons: { reply: { id: string } }[] } };
      };
      expect(menu.type).toBe("interactive");
      expect(menu.interactive.action.buttons.map((b) => b.reply.id)).toEqual([
        "m:brief",
        "m:new",
        "m:profile",
      ]);

      fake.reset();
      await say("प्रोफ़ाइल");
      expect(texts()[0]).toContain("राजेश कुमार");
      await say("1");
      expect(texts().at(-1)).toBe(copy.askField.name);
      await say("सुरेश यादव");
      expect((await profile()).name_hi).toBe("सुरेश यादव");
      expect(texts()).toContain(copy.fieldSaved);

      await say("प्रोफ़ाइल");
      await say("2");
      await say("MLA");
      expect((await profile()).designation_en).toBe("MLA");

      await say("प्रोफ़ाइल");
      await say("4");
      await say("2");
      expect(await profile()).toMatchObject({ primary_lang: "en" });
      expect((await profile()).caption_langs).toContain("en");
      await say("प्रोफ़ाइल");
      await say("4");
      await say("1");
      expect((await profile()).primary_lang).toBe("hi");

      // bad input is refused politely and nothing changes
      await say("प्रोफ़ाइल");
      await say("1");
      fake.reset();
      await say("!");
      expect(texts()).toEqual([copy.fieldInvalid]);
      await say("0");
      expect((await profile()).name_hi).toBe("सुरेश यादव");
    }, 120_000);

    it("a profile photo sent on WhatsApp becomes 'me' but stays pending until approved in the app (AC8); a login link follows", async () => {
      await say("प्रोफ़ाइल");
      await say("5");
      fake.media.set("MEDIA_PROFILE", {
        data: await syntheticPortrait(1, 777, 999),
        mime: "image/png",
      });
      fake.reset();
      await handleInbound(
        waDeps(),
        ev({ type: "image" }, { mediaId: "MEDIA_PROFILE", mime: "image/png" }),
      );
      const p = await profile();
      expect(p.profile_photo_id).not.toBe(profilePhoto);
      const ph = (
        await w.admin.from("photos").select("status, source").eq("id", p.profile_photo_id!).single()
      ).data!;
      expect(ph).toMatchObject({ status: "pending", source: "whatsapp" });
      expect(texts()[0]).toBe(copy.profilePhotoSaved);
      expect(texts().some((t) => t.includes("/link/"))).toBe(true);
      photoIds.push(p.profile_photo_id!);
      await w.admin.from("profiles").update({ profile_photo_id: profilePhoto }).eq("id", w.A1); // back to the approved one
    }, 120_000);

    it("new post: lists verified calendar occasions only, a number picks one, the scene choice queues ONE on-demand job that sends the card", async () => {
      fake.reset();
      await say("नई पोस्ट");
      const list = texts()[0]!;
      expect(list).toContain("एम-दस विशेष दिवस");
      expect(list).not.toContain("अप्रमाणित दिवस");
      const idx = list
        .split("\n")
        .find((l) => l.includes("एम-दस विशेष दिवस"))!
        .split(".")[0]!;
      await say(idx);
      const choice = fake.sent.at(-1) as { type: string };
      expect(choice.type).toBe("interactive");
      fake.reset();
      await handleInbound(
        waDeps(),
        ev({ type: "button" }, { id: "s:plain", title: "सामान्य टेम्पलेट" }),
      );
      expect(texts()).toEqual([copy.generating]);
      const queued = (await jobs("custom:")).filter(
        (j) => (j.payload as { profileId: string }).profileId === w.A1,
      );
      expect(queued).toHaveLength(1);
      expect(queued[0]!.payload).toMatchObject({
        occasionId: occ,
        scene: false,
        notify: "whatsapp",
      });

      fake.reset();
      await runJobs(ctxWith(new ImageFake(), waDeps()), handlers, { keyPrefix: queued[0]!.key });
      expect(fake.sent.some((m) => m.type === "interactive" || m.type === "image")).toBe(true); // the draft card
    }, 180_000);

    it("a typed topic goes through the same scene choice, and 0 cancels any flow", async () => {
      await say("नई पोस्ट");
      fake.reset();
      const list = (await profile()) && "";
      void list;
      await say("0");
      expect(texts()).toEqual([copy.cancelled]);
      await say("नई पोस्ट");
      // the last number is always "write your own topic"
      const state = (
        await w.admin.from("wa_contacts").select("state_context").eq("e164", PHONE).single()
      ).data!.state_context as { occasions: string[] };
      await say(String(state.occasions.length + 1));
      expect(texts().at(-1)).toBe(copy.askTopic);
      await say("कल गाँव में स्वास्थ्य शिविर का धन्यवाद");
      const st = (
        await w.admin.from("wa_contacts").select("state, state_context").eq("e164", PHONE).single()
      ).data!;
      expect(st.state).toBe("awaiting_scene");
      expect(st.state_context).toMatchObject({ topic: "कल गाँव में स्वास्थ्य शिविर का धन्यवाद" });
      await say("0");
    }, 120_000);
  });
});
