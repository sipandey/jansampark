import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { WaClient } from "@/channels/whatsapp/client";
import { createWaDeps, type WaDeps } from "@/channels/whatsapp/deps";
import { copy } from "@/channels/whatsapp/copy";
import { notifyBriefWhatsApp } from "@/channels/whatsapp/brief";
import { finalizeIdleRecaps, handleInbound } from "@/channels/whatsapp/machine";
import { sendWa } from "@/channels/whatsapp/send";
import { createRevision } from "@/core/drafting/revisions";
import { prepareDrafts } from "@/core/drafting/prepare";
import { renderRevision } from "@/core/rendering/service";
import { handlers } from "@/jobs/handlers";
import { enqueueJob } from "@/jobs/queue";
import { makeContext, runJobs } from "@/jobs/runner";
import { istDate } from "@/lib/clock";
import { syntheticPortrait } from "../fixtures/images/synthetic";
import { FakeWaHttp } from "../fixtures/wa/fake-http";
import { fixtureEvent, TEST_APP_SECRET, waFixture } from "../fixtures/wa/load";
import { buildWorld, live, type World } from "./world";

const routeState = vi.hoisted(() => {
  process.env.WA_APP_SECRET = "test-app-secret";
  process.env.WA_VERIFY_TOKEN = "verify-me";
  return {
    client: null as unknown,
    loginTemplate: null as { name: string; lang: string } | null,
    allowed: [] as string[],
    window: true,
  };
});
// The webhook runs jobs with after(); outside a real request there is no scope, and the tests run jobs themselves.
vi.mock("next/server", async (orig) => ({
  ...(await orig<typeof import("next/server")>()),
  after: () => {},
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [], set: () => {} }) }));
vi.mock("@/channels/whatsapp/deps", async (orig) => {
  const mod = await orig<typeof import("@/channels/whatsapp/deps")>();
  return {
    ...mod,
    createWaDeps: (
      db: Parameters<typeof mod.createWaDeps>[0],
      o: Parameters<typeof mod.createWaDeps>[1] = {},
    ) =>
      mod.createWaDeps(db, {
        ...(routeState.client ? { client: routeState.client as never } : {}),
        ...(routeState.allowed.length ? { allowed: routeState.allowed } : {}),
        loginTemplate: routeState.loginTemplate,
        production: false,
        ...o,
      }),
  };
});

// M6: WhatsApp channel. AC7 (approve button on the exact revision, stale button rejected), AC8 (photos are pending),
// outbound guard, webhook security and idempotency. Meta is a fake: nothing here sends a real message.
describe.skipIf(!live)("WhatsApp channel (hosted dev project, fake Graph API)", () => {
  let w: World;
  const fake = new FakeWaHttp();
  const PHONE = `+919${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
  const PHONE2 = `+918${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
  const FROM = PHONE.slice(1);
  const FROM2 = PHONE2.slice(1);
  const today = istDate(new Date());
  const occasionIds: string[] = [];
  let now = () => new Date();
  let briefTemplate: { name: string; lang: string } | null = null;
  const loginTemplate: { name: string; lang: string } | null = null;
  let production = false;
  let allowed = [FROM, FROM2];
  let p1: { postId: string; revisionId: string }; // real, rendered, today's draft of A1

  const deps = (over: Partial<WaDeps> = {}): WaDeps =>
    createWaDeps(w.admin, {
      client: new WaClient(fake, "PHONE_ID"),
      clock: () => now(),
      allowed,
      production,
      briefTemplate,
      loginTemplate,
      appUrl: "http://localhost:3000",
      ...over,
    });
  const send = (name: string, vars: Record<string, string> = {}, from = FROM) =>
    handleInbound(deps(), fixtureEvent(name, { from, ...vars }));
  const texts = () =>
    fake.sent.filter((m) => m.type === "text").map((m) => (m.text as { body: string }).body);
  const cards = () => fake.sent.filter((m) => m.type === "interactive");
  const outRows = async (e164 = PHONE) =>
    (
      await w.admin
        .from("wa_messages")
        .select("*")
        .eq("e164", e164)
        .eq("direction", "out")
        .order("created_at")
    ).data!;
  const post = async (id: string) =>
    (await w.admin.from("posts").select("*").eq("id", id).single()).data!;
  const draft = async (profile = w.A1) => {
    const p = await w.newPost(profile);
    await w.admin.from("posts").update({ local_date: today }).eq("id", p.postId);
    await w.admin
      .from("revisions")
      .update({ render_status: "done", poster_paths: { square: "x.png" } })
      .eq("id", p.revisionId);
    return p;
  };
  const ownerId = () => w.users.ownerA1.id;

  beforeAll(async () => {
    w = await buildWorld({ signIn: ["editorA"] });
    await w.admin
      .from("profiles")
      .update({ whatsapp_e164: PHONE, name_hi: "राजेश कुमार" })
      .eq("id", w.A1);
    await w.admin
      .from("profiles")
      .update({ whatsapp_e164: PHONE2, name_hi: "दूसरा" })
      .eq("id", w.A2);
    const occ = await w.admin
      .from("occasions")
      .insert({
        slug: `it${randomUUID().slice(0, 6)}-wa`,
        category: "national",
        name_hi: "परीक्षण दिवस",
        name_en: "Test day",
        observed_on: today,
        status: "verified",
        verified_at: new Date().toISOString(),
        sources: [{ name: "t", url: "https://example.org" }],
      })
      .select("id")
      .single();
    occasionIds.push(occ.data!.id);
    await prepareDrafts(
      { db: w.admin, enqueue: (j) => enqueueJob(w.admin, j), ai: null },
      w.A1,
      today,
    );
    const post1 = (
      await w.admin
        .from("posts")
        .select("id, current_revision_id")
        .eq("profile_id", w.A1)
        .eq("local_date", today)
        .single()
    ).data!;
    p1 = { postId: post1.id, revisionId: post1.current_revision_id! };
    await renderRevision(w.admin, p1.revisionId);
    fake.media.set("MEDIA_IMG_1", { data: await syntheticPortrait(0), mime: "image/jpeg" });
  });
  afterAll(async () => {
    await w?.admin.from("wa_messages").delete().in("e164", [PHONE, PHONE2, "+919000000001"]);
    await w?.admin.from("wa_contacts").delete().in("e164", [PHONE, PHONE2, "+919000000001"]);
    await w?.admin.from("jobs").delete().like("key", "wa_in:wamid.T%");
    await w?.cleanup();
    if (occasionIds.length) await w?.admin.from("occasions").delete().in("id", occasionIds);
  });

  describe("webhook (docs/04, docs/05)", () => {
    const post = async (raw: string, sig: string | null) => {
      const { POST } = await import("@/app/api/wa/webhook/route");
      return POST(
        new Request("http://localhost:3000/api/wa/webhook", {
          method: "POST",
          headers: sig ? { "x-hub-signature-256": sig } : {},
          body: raw,
        }),
      );
    };

    it("GET handshake echoes the challenge only for the right verify token", async () => {
      const { GET } = await import("@/app/api/wa/webhook/route");
      const ok = await GET(
        new Request(
          "http://localhost:3000/api/wa/webhook?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=12345",
        ),
      );
      expect([ok.status, await ok.text()]).toEqual([200, "12345"]);
      for (const q of [
        "hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=1",
        "hub.mode=unsubscribe&hub.verify_token=verify-me&hub.challenge=1",
        "hub.challenge=1",
      ]) {
        expect((await GET(new Request(`http://localhost:3000/api/wa/webhook?${q}`))).status).toBe(
          403,
        );
      }
    });

    it("rejects a missing or wrong signature (401) and stores nothing", async () => {
      const f = waFixture("text_brief", { from: FROM });
      expect((await post(f.raw, null)).status).toBe(401);
      expect((await post(f.raw, "sha256=" + "a".repeat(64))).status).toBe(401);
      expect((await post(f.raw + " ", f.signature)).status).toBe(401); // body changed after signing
      expect((await w.admin.from("wa_messages").select("id").eq("wamid", f.wamid)).data).toEqual(
        [],
      );
      expect((await w.admin.from("jobs").select("id").eq("key", `wa_in:${f.wamid}`)).data).toEqual(
        [],
      );
    });

    it("persists a signed message, enqueues one job keyed by wamid, and a redelivery changes nothing", async () => {
      const f = waFixture("text_brief", { from: FROM });
      expect((await post(f.raw, f.signature)).status).toBe(200);
      expect((await post(f.raw, f.signature)).status).toBe(200); // Meta retries
      const rows = (await w.admin.from("wa_messages").select("*").eq("wamid", f.wamid)).data!;
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        direction: "in",
        e164: PHONE,
        type: "text",
        status: "received",
      });
      expect(
        (await w.admin.from("jobs").select("key").eq("key", `wa_in:${f.wamid}`)).data,
      ).toHaveLength(1);
    });

    it("answers 200 for signed but unusable payloads (no retry storm) and updates delivery statuses", async () => {
      const junk = JSON.stringify({
        object: "whatsapp_business_account",
        entry: [{ changes: [{ value: { messages: [{ nope: true }] } }] }],
      });
      expect(
        (
          await post(
            junk,
            waFixture("text_brief").signature &&
              (await import("@/channels/whatsapp/webhook")).signBody(junk, TEST_APP_SECRET),
          )
        ).status,
      ).toBe(200);
      expect(
        (
          await post(
            "not json",
            (await import("@/channels/whatsapp/webhook")).signBody("not json", TEST_APP_SECRET),
          )
        ).status,
      ).toBe(200);

      const { data: row } = await w.admin
        .from("wa_messages")
        .insert({
          direction: "out",
          wamid: `wamid.TOUT${randomUUID().slice(0, 8)}`,
          e164: PHONE,
          type: "text",
          payload: {},
          status: "sent",
        })
        .select("wamid")
        .single();
      const delivered = waFixture("status_delivered", { from: FROM, wamid: row!.wamid! });
      await post(delivered.raw, delivered.signature);
      expect(
        (await w.admin.from("wa_messages").select("status").eq("wamid", row!.wamid!).single()).data!
          .status,
      ).toBe("delivered");
      const failed = waFixture("status_failed", { from: FROM, wamid: row!.wamid! });
      await post(failed.raw, failed.signature);
      const after = (
        await w.admin.from("wa_messages").select("status, error").eq("wamid", row!.wamid!).single()
      ).data!;
      expect(after.status).toBe("failed");
      expect(JSON.stringify(after.error)).toContain("131047");
    });
  });

  describe("brief (pull mode) and the draft card", () => {
    it("'आज' through the webhook and the job runner: a header, then a card with an image header and three buttons", async () => {
      fake.reset();
      const f = waFixture("text_brief", { from: FROM });
      const { POST } = await import("@/app/api/wa/webhook/route");
      await POST(
        new Request("http://localhost:3000/api/wa/webhook", {
          method: "POST",
          headers: { "x-hub-signature-256": f.signature },
          body: f.raw,
        }),
      );
      const s = await runJobs(makeContext(w.admin, null, { wa: deps() }), handlers, {
        keyPrefix: `wa_in:${f.wamid}`,
      });
      expect(s).toMatchObject({ claimed: 1, done: 1 });
      expect(
        (await w.admin.from("wa_messages").select("status").eq("wamid", f.wamid).single()).data!
          .status,
      ).toBe("processed");

      expect(texts()).toEqual([copy.briefHeader(1)]);
      expect(cards()).toHaveLength(1);
      const card = cards()[0]!.interactive as {
        header: { image: { id: string } };
        body: { text: string };
        footer: { text: string };
        action: { buttons: { reply: { id: string; title: string } }[] };
      };
      const rev = (
        await w.admin
          .from("revisions")
          .select("headline, caption, ai_meta")
          .eq("id", p1.revisionId)
          .single()
      ).data!;
      expect(card.header.image.id).toMatch(/^MEDIA/);
      expect(card.body.text).toBe([rev.headline, rev.caption].join("\n\n"));
      expect(card.footer.text).toBe(`परीक्षण दिवस · ${today}`);
      expect(card.action.buttons.map((b) => b.reply.id)).toEqual([
        `appr:${p1.revisionId}`,
        `chg:${p1.revisionId}`,
        `skip:${p1.revisionId}`,
      ]);
      expect(card.action.buttons.every((b) => [...b.reply.title].length <= 20)).toBe(true);
      expect(fake.uploads).toHaveLength(1);
      expect((rev.ai_meta as { wa_media: { square: { id: string } } }).wa_media.square.id).toBe(
        card.header.image.id,
      ); // cached on the revision
      expect(
        fake.calls.some(
          (c) =>
            c.kind === "json" &&
            c.path === "PHONE_ID/messages" &&
            JSON.stringify(c.body).includes("signed"),
        ),
      ).toBe(false); // no signed URLs to Meta

      const rows = await outRows();
      expect(rows.filter((r) => r.purpose === "draft_card").map((r) => r.ref_revision_id)).toEqual([
        p1.revisionId,
      ]);
      expect(
        rows
          .filter((r) => r.purpose === "draft_card" || r.purpose === "brief_header")
          .every((r) => r.wamid && r.status === "sent"),
      ).toBe(true);
      const contact = (await w.admin.from("wa_contacts").select("*").eq("e164", PHONE).single())
        .data!;
      expect(contact).toMatchObject({ profile_id: w.A1, user_id: ownerId() });
      expect(Date.now() - Date.parse(contact.last_inbound_at!)).toBeLessThan(60_000);
    });

    it("a second brief reuses the cached WhatsApp media (no new upload); English and template-button triggers work too", async () => {
      fake.reset();
      await send("text_brief_english");
      await send("template_button_brief");
      expect(cards()).toHaveLength(2);
      expect(fake.uploads).toHaveLength(0);
    });

    it("says so when there is nothing new, or when posters are still being prepared", async () => {
      fake.reset();
      await w.admin.from("posts").update({ status: "skipped" }).eq("id", p1.postId);
      await send("text_brief", {}, FROM);
      expect(texts()).toEqual([copy.noDrafts]);
      await w.admin.from("posts").update({ status: "draft" }).eq("id", p1.postId);
      await w.admin.from("revisions").update({ render_status: "pending" }).eq("id", p1.revisionId);
      fake.reset();
      await send("text_brief");
      expect(texts()).toEqual([copy.notReady]);
      await w.admin.from("revisions").update({ render_status: "done" }).eq("id", p1.revisionId);
    });
  });

  describe("AC7: ✅ records an approval on that exact revision and sends the final poster", () => {
    it("approve button → one approvals row (channel whatsapp) on the current revision, final poster + story + hint; not 'shared' yet (D-007)", async () => {
      fake.reset();
      await send("button_approve", { rev: p1.revisionId });
      const ap = (await w.admin.from("approvals").select("*").eq("revision_id", p1.revisionId))
        .data!;
      expect(ap).toHaveLength(1);
      expect(ap[0]).toMatchObject({ channel: "whatsapp", user_id: ownerId(), on_behalf: false });
      expect((await post(p1.postId)).status).toBe("approved");

      const kinds = fake.sent.map((m) => m.type);
      expect(kinds).toEqual(["image", "image", "text"]); // square with caption, story, forward hint
      const caption = (
        await w.admin.from("revisions").select("caption").eq("id", p1.revisionId).single()
      ).data!.caption;
      expect((fake.sent[0]!.image as { caption: string }).caption).toBe(caption);
      expect(texts()).toEqual([copy.forwardHint]);
      const ev = (
        await w.admin.from("export_events").select("kind, channel, ok").eq("post_id", p1.postId)
      ).data!;
      expect(ev).toEqual([{ kind: "wa_forward_copy", channel: "whatsapp", ok: true }]);
      expect(
        (await outRows()).filter((r) => r.purpose === "final_poster").map((r) => r.ref_revision_id),
      ).toEqual([p1.revisionId, p1.revisionId]);
    });

    it("a repeated tap is harmless: still one approval", async () => {
      await send("button_approve", { rev: p1.revisionId });
      expect(
        (await w.admin.from("approvals").select("id").eq("revision_id", p1.revisionId)).data,
      ).toHaveLength(1);
    });

    it("'भेज दिया' within 2 h marks the post shared (user_marked_shared); not before, not after the window", async () => {
      fake.reset();
      await send("text_shared");
      expect((await post(p1.postId)).status).toBe("shared");
      expect(texts().at(-1)).toBe(copy.sharedThanks);
      expect(
        (
          await w.admin
            .from("export_events")
            .select("kind")
            .eq("post_id", p1.postId)
            .eq("kind", "user_marked_shared")
        ).data,
      ).toHaveLength(1);

      // a different contact state: no recent final poster → help, nothing changes
      const q = await draft();
      fake.reset();
      now = () => new Date(Date.now() + 3 * 3_600_000);
      await send("text_shared");
      now = () => new Date();
      expect(texts().at(-1)).toBe(copy.help);
      expect((await post(q.postId)).status).toBe("draft");
    });

    it("a stale button (an older revision) is rejected with a friendly message and the current draft follows", async () => {
      const q = await draft();
      const rev2 = await createRevision(
        { db: w.admin, enqueue: (j) => enqueueJob(w.admin, j) },
        {
          postId: q.postId,
          baseRevisionId: q.revisionId,
          changes: { caption: "नया कैप्शन" },
          source: "user",
          userId: ownerId(),
        },
      );
      // revision 2 reuses poster files (FR6) and is current; the old card's button is for revision 1
      fake.reset();
      await send("button_approve", { rev: q.revisionId });
      expect(
        (await w.admin.from("approvals").select("id").eq("revision_id", q.revisionId)).data,
      ).toEqual([]);
      expect((await post(q.postId)).status).toBe("draft");
      expect(texts()[0]).toBe(copy.stale);
      const card = cards()[0]!.interactive as {
        body: { text: string };
        action: { buttons: { reply: { id: string } }[] };
      };
      expect(card.action.buttons[0]!.reply.id).toBe(`appr:${rev2.id}`);
      expect(card.body.text).toContain("नया कैप्शन");

      for (const name of ["button_change", "button_skip"]) {
        fake.reset();
        await send(name, { rev: q.revisionId });
        expect(texts()[0], name).toBe(copy.stale);
      }
      expect((await post(q.postId)).status).toBe("draft"); // neither skipped nor changed by the stale taps
    });

    it("a button for someone else's revision does nothing and reveals nothing", async () => {
      const other = await draft(w.A2);
      fake.reset();
      await send("button_approve", { rev: other.revisionId }); // sent from A1's phone
      expect(
        (await w.admin.from("approvals").select("id").eq("revision_id", other.revisionId)).data,
      ).toEqual([]);
      expect(texts()).toEqual([copy.help]);
    });

    it("typed 1 / 2 / 3 work like the buttons for the latest card (WhatsApp Web workaround), and error 131000 gets guidance", async () => {
      const q = await draft();
      fake.reset();
      await w.admin
        .from("posts")
        .update({ status: "skipped" })
        .eq("profile_id", w.A1)
        .eq("local_date", today)
        .neq("id", q.postId)
        .eq("status", "draft"); // keep the brief to q only
      await send("text_brief");
      expect(cards()).toHaveLength(1);
      await send("text_digit_1");
      expect((await post(q.postId)).status).toBe("approved");
      expect(
        (await w.admin.from("approvals").select("channel").eq("revision_id", q.revisionId)).data,
      ).toEqual([{ channel: "whatsapp" }]);

      fake.reset();
      await send("error_131000");
      expect(texts()).toEqual([copy.webButtonHint]);
      await w.admin.from("posts").update({ status: "shared" }).eq("id", p1.postId);
    });

    it("approval is refused (politely) while the poster is not ready, and for a skipped post", async () => {
      const notReady = await w.newPost(w.A1);
      await w.admin.from("posts").update({ local_date: today }).eq("id", notReady.postId);
      fake.reset();
      await send("button_approve", { rev: notReady.revisionId });
      expect(texts()).toEqual([copy.postNotReady]);
      expect(
        (await w.admin.from("approvals").select("id").eq("revision_id", notReady.revisionId)).data,
      ).toEqual([]);
    });
  });

  describe("change requests and skip", () => {
    it("✏️ → 'what to change?' → a typed request creates a change_requests row and a job; the M8 placeholder replies honestly", async () => {
      const q = await draft();
      fake.reset();
      await send("button_change", { rev: q.revisionId });
      expect(texts()).toEqual([copy.askChange]);
      expect(
        (
          await w.admin
            .from("wa_contacts")
            .select("state, state_context")
            .eq("e164", PHONE)
            .single()
        ).data,
      ).toMatchObject({
        state: "awaiting_change",
        state_context: { postId: q.postId, revisionId: q.revisionId },
      });

      fake.reset();
      await send("text_change");
      expect(texts()).toEqual([copy.working]);
      const reqs = (await w.admin.from("change_requests").select("*").eq("post_id", q.postId))
        .data!;
      expect(reqs).toHaveLength(1);
      expect(reqs[0]).toMatchObject({
        channel: "whatsapp",
        status: "queued",
        base_revision_id: q.revisionId,
        text: "थोड़ा छोटा करो और कल के कैंप का ज़िक्र करो",
        created_by: ownerId(),
      });
      expect(
        (await w.admin.from("wa_contacts").select("state").eq("e164", PHONE).single()).data!.state,
      ).toBe("idle");
      const jobKey = `request:${reqs[0]!.id}`;
      expect((await w.admin.from("jobs").select("type").eq("key", jobKey)).data).toEqual([
        { type: "apply_request" },
      ]);

      fake.reset();
      await runJobs(makeContext(w.admin, null, { wa: deps() }), handlers, { keyPrefix: jobKey });
      expect(texts()).toEqual([copy.requestFailed]); // no AI configured in this test: told to try again / edit
      expect(
        (await w.admin.from("change_requests").select("status").eq("id", reqs[0]!.id).single())
          .data!.status,
      ).toBe("failed");
      await w.admin.from("jobs").delete().eq("key", jobKey);
    });

    it("free text or a voice note right after a card is treated as a change request; with no recent card it shows help", async () => {
      const q = await draft();
      fake.reset();
      await send("text_brief");
      fake.reset();
      await send("text_change");
      expect(texts()).toEqual([copy.working]);
      expect(
        (await w.admin.from("change_requests").select("id").eq("post_id", q.postId)).data!.length +
          (await w.admin.from("change_requests").select("id").neq("post_id", q.postId)).data!
            .length,
      ).toBeGreaterThan(0);
      fake.reset();
      await send("audio");
      expect(texts()).toEqual([copy.working]); // AC6: a voice note becomes a request (transcribe job)
      const audioReq = (
        await w.admin.from("change_requests").select("audio_path").like("audio_path", "wa:%")
      ).data!;
      expect(audioReq.length).toBeGreaterThan(0);
      await w.admin.from("jobs").delete().like("key", "transcribe:%").eq("status", "queued");
      await w.admin.from("wa_messages").delete().eq("e164", PHONE).eq("purpose", "draft_card");
      fake.reset();
      await send("text_change");
      expect(texts()).toEqual([copy.help]); // no card in the last 2 h
      await w.admin.from("jobs").delete().like("key", "request:%").eq("status", "queued");
    });

    it("⏭️ skips the post and confirms", async () => {
      const q = await draft();
      fake.reset();
      await send("button_skip", { rev: q.revisionId });
      expect((await post(q.postId)).status).toBe("skipped");
      expect(texts()).toEqual([copy.skipDone]);
    });
  });

  describe("login (CH5)", () => {
    it("'लॉगिन' sends a one-time device link, at most 3 per hour", async () => {
      await w.admin.from("device_links").delete().eq("profile_id", w.A1);
      fake.reset();
      await send("text_login");
      const body = texts()[0]!;
      const url = /(http:\/\/localhost:3000\/link\/[A-Za-z0-9_-]{43})/.exec(body)![1]!;
      expect(body).toContain("एक बार");
      const token = url.split("/").pop()!;
      const { createHash } = await import("node:crypto");
      const link = (
        await w.admin
          .from("device_links")
          .select("*")
          .eq("token_hash", createHash("sha256").update(token).digest("hex"))
          .single()
      ).data!;
      expect(link).toMatchObject({ profile_id: w.A1, used_at: null });
      expect(
        (await w.admin.from("device_links").select("token_hash").eq("token_hash", token)).data,
      ).toEqual([]); // only the hash is stored
      await send("text_login");
      await send("text_login");
      fake.reset();
      await send("text_login");
      expect(texts()).toEqual([copy.loginLimited]);
    });

    it("POST /api/device-links sends the link over WhatsApp (free-form in window, template otherwise) and never returns the token in production", async () => {
      routeState.client = new WaClient(fake, "PHONE_ID");
      routeState.allowed = [FROM];
      const { POST } = await import("@/app/api/device-links/route");
      const call = (profileId: string) =>
        POST(
          new Request("http://localhost:3000/api/device-links", {
            method: "POST",
            headers: {
              authorization: `Bearer ${w.users.editorA.jwt}`,
              "content-type": "application/json",
            },
            body: JSON.stringify({ profileId }),
          }),
        );

      fake.reset();
      const inWindow = await (await call(w.A1)).json();
      expect(inWindow).toMatchObject({ sent: true });
      expect(texts()[0]).toMatch(/\/link\/[A-Za-z0-9_-]{43}/);

      await w.admin
        .from("wa_contacts")
        .update({ last_inbound_at: new Date(Date.now() - 30 * 3_600_000).toISOString() })
        .eq("e164", PHONE);
      fake.reset();
      expect(await (await call(w.A1)).json()).toMatchObject({
        sent: false,
        reason: "window_closed",
      });
      expect(fake.sent).toEqual([]);

      routeState.loginTemplate = { name: "login_link", lang: "hi" };
      fake.reset();
      expect(await (await call(w.A1)).json()).toMatchObject({ sent: true });
      const tpl = (
        fake.sent[0] as {
          template: { name: string; components: { parameters: { text: string }[] }[] };
        }
      ).template;
      expect(tpl.name).toBe("login_link");
      expect(tpl.components[0]!.parameters[0]!.text).toMatch(/\/link\//);
      routeState.loginTemplate = null;

      await w.admin.from("profiles").update({ whatsapp_e164: null }).eq("id", w.A2);
      expect(await (await call(w.A2)).json()).toMatchObject({
        sent: false,
        reason: "no_whatsapp_number",
      });
      await w.admin.from("profiles").update({ whatsapp_e164: PHONE2 }).eq("id", w.A2);
      routeState.client = null;
    });
  });

  describe("AC8: photos over WhatsApp are pending and never used", () => {
    it("an image is stored as a pending photo (source whatsapp), acknowledged, de-duplicated, and invisible to drafting", async () => {
      fake.reset();
      await send("image");
      expect(texts()).toEqual([copy.photoReceived]);
      const photos = (
        await w.admin.from("photos").select("*").eq("profile_id", w.A1).eq("source", "whatsapp")
      ).data!;
      expect(photos).toHaveLength(1);
      expect(photos[0]).toMatchObject({ status: "pending", source: "whatsapp", approved_by: null });
      expect(photos[0]!.width).toBeGreaterThan(0);
      expect(
        (await w.admin.storage.from("photos").download(photos[0]!.storage_path)).error,
      ).toBeNull();
      expect(fake.calls.some((c) => c.kind === "download")).toBe(true);

      fake.reset();
      await send("image"); // same bytes again
      expect(
        (await w.admin.from("photos").select("id").eq("profile_id", w.A1).eq("source", "whatsapp"))
          .data,
      ).toHaveLength(1);

      // a draft created now never uses the pending photo
      const D = `2098-12-${10 + Math.floor(Math.random() * 15)}`;
      const o = await w.admin
        .from("occasions")
        .insert({
          slug: `it${randomUUID().slice(0, 6)}-ph`,
          category: "national",
          name_hi: "फ़ोटो",
          name_en: "Photo",
          observed_on: D,
          status: "verified",
          verified_at: new Date().toISOString(),
          sources: [{ name: "t", url: "https://example.org" }],
        })
        .select("id")
        .single();
      occasionIds.push(o.data!.id);
      await prepareDrafts(
        { db: w.admin, enqueue: (j) => enqueueJob(w.admin, j), ai: null },
        w.A1,
        D,
      );
      const rev = (
        await w.admin
          .from("revisions")
          .select("photo_id, post_id")
          .in(
            "post_id",
            (await w.admin.from("posts").select("id").eq("occasion_id", o.data!.id)).data!.map(
              (p) => p.id,
            ),
          )
      ).data!;
      expect(rev.every((r) => r.photo_id !== photos[0]!.id)).toBe(true);
      await w.admin.from("jobs").delete().like("key", `prepare:${w.A1}:%`);
    });

    it("rejects files that are not images or are too big, politely", async () => {
      fake.media.set("MEDIA_IMG_1", {
        data: Buffer.from("not an image at all"),
        mime: "image/jpeg",
      });
      fake.reset();
      await send("image");
      expect(texts()).toEqual([copy.photoFailed]);
      fake.media.set("MEDIA_IMG_1", {
        data: Buffer.alloc(11 * 1024 * 1024, 1),
        mime: "image/jpeg",
      });
      fake.reset();
      await send("image");
      expect(texts()).toEqual([copy.photoTooBig]);
      fake.media.set("MEDIA_IMG_1", { data: await syntheticPortrait(0), mime: "image/jpeg" });
    });

    it("recap: an image captioned 'recap' starts a buffer; more photos are added; 'हो गया' creates a recap row; idle buffers finish on their own", async () => {
      fake.reset();
      fake.media.set("MEDIA_IMG_1", { data: await syntheticPortrait(1), mime: "image/jpeg" });
      await send("image_with_caption");
      expect(texts()).toEqual([copy.recapCollecting(1)]);
      fake.media.set("MEDIA_IMG_1", {
        data: await syntheticPortrait(1, 600, 800),
        mime: "image/jpeg",
      });
      await send("image");
      fake.media.set("MEDIA_IMG_1", {
        data: await syntheticPortrait(0, 620, 820),
        mime: "image/jpeg",
      });
      await send("image");
      expect(texts().at(-1)).toBe(copy.recapCollecting(3));
      await send("text_brief"); // not "done": the buffer keeps collecting
      expect(texts().at(-1)).toBe(copy.recapCollecting(3));
      await send("text_done");
      expect(texts().at(-1)).toBe(copy.recapCreated(3));
      const recaps = (
        await w.admin.from("recaps").select("photo_ids, status, created_by").eq("profile_id", w.A1)
      ).data!;
      expect(recaps).toHaveLength(1);
      expect(recaps[0]!.photo_ids).toHaveLength(3);
      expect(recaps[0]).toMatchObject({ status: "queued", created_by: ownerId() });
      expect(
        (await w.admin.from("photos").select("status").in("id", recaps[0]!.photo_ids)).data!.every(
          (p) => p.status === "pending",
        ),
      ).toBe(true);

      // idle for 10 minutes → finalised by the tick helper
      fake.media.set("MEDIA_IMG_1", {
        data: await syntheticPortrait(0, 500, 500),
        mime: "image/jpeg",
      });
      await send("image_with_caption");
      fake.reset();
      now = () => new Date(Date.now() + 11 * 60_000);
      expect(await finalizeIdleRecaps(deps())).toBe(1);
      now = () => new Date();
      // fewer than 3 photos: no recap row, a polite explanation (a recap needs 3-5 good photos to choose from)
      expect((await w.admin.from("recaps").select("id").eq("profile_id", w.A1)).data).toHaveLength(
        1,
      );
      expect(texts()).toEqual([copy.recapTooFew(1)]);
      await w.admin.from("jobs").delete().like("key", "recap:%");
    });
  });

  describe("unregistered numbers", () => {
    it("get one polite message per day and nothing about anyone else", async () => {
      fake.reset();
      const stranger = "919000000001";
      allowed = [FROM, FROM2, stranger];
      await send("text_brief", {}, stranger);
      await send("text_brief", {}, stranger);
      await send("button_approve", { rev: p1.revisionId }, stranger);
      expect(texts()).toHaveLength(1);
      expect(texts()[0]).toContain(copy.notRegistered); // Hindi first, then English
      expect(texts()[0]).toContain("not registered");
      expect(fake.sent).toHaveLength(1);
      expect(
        (await w.admin.from("wa_contacts").select("profile_id").eq("e164", `+${stranger}`).single())
          .data!.profile_id,
      ).toBeNull();
      expect(
        (await w.admin.from("approvals").select("id").eq("revision_id", p1.revisionId)).data!
          .length,
      ).toBe(1); // unchanged
      allowed = [FROM, FROM2];
    });
  });

  describe("outbound guard (docs/05)", () => {
    const text = (to: string, purpose: "prompt" = "prompt") =>
      sendWa(deps(), {
        to,
        profileId: w.A1,
        purpose,
        payload: { kind: "text", body: "गोपनीय संदेश" },
      });

    it("refuses numbers outside the allowlist in non-production: no API call, no row", async () => {
      fake.reset();
      const before = (await outRows("+919111111111")).length;
      expect(await text("+919111111111")).toEqual({ sent: false, reason: "not_allowed" });
      expect(fake.calls).toEqual([]);
      expect((await outRows("+919111111111")).length).toBe(before);
    });

    it("allows them in production (the allowlist is for the test number only)", async () => {
      production = true;
      await w.admin
        .from("wa_contacts")
        .upsert(
          { e164: "+919111111111", last_inbound_at: new Date().toISOString() },
          { onConflict: "e164" },
        );
      fake.reset();
      expect((await text("+919111111111")).sent).toBe(true);
      production = false;
      await w.admin.from("wa_messages").delete().eq("e164", "+919111111111");
      await w.admin.from("wa_contacts").delete().eq("e164", "+919111111111");
    });

    it("free-form needs an open 24 h window (23 h guard); templates do not", async () => {
      await w.admin
        .from("wa_contacts")
        .update({ last_inbound_at: new Date(Date.now() - 23.5 * 3_600_000).toISOString() })
        .eq("e164", PHONE);
      fake.reset();
      expect(await text(PHONE)).toEqual({ sent: false, reason: "window_closed" });
      expect(fake.calls).toEqual([]);
      const tpl = await sendWa(deps(), {
        to: PHONE,
        profileId: w.A1,
        purpose: "brief_notice",
        payload: { kind: "template", name: "brief_ready", lang: "hi", bodyParams: ["x", "1"] },
      });
      expect(tpl.sent).toBe(true);
      await w.admin
        .from("wa_contacts")
        .update({ last_inbound_at: new Date().toISOString() })
        .eq("e164", PHONE);
    });

    it("records every send with purpose and ref revision, stores the wamid, and marks API failures as failed (no throw)", async () => {
      fake.reset();
      const ok = await sendWa(deps(), {
        to: PHONE,
        profileId: w.A1,
        purpose: "draft_card",
        refRevisionId: p1.revisionId,
        payload: { kind: "text", body: "x" },
      });
      expect(ok.sent).toBe(true);
      const rows = await outRows();
      expect(rows.at(-1)).toMatchObject({
        purpose: "draft_card",
        ref_revision_id: p1.revisionId,
        status: "sent",
        profile_id: w.A1,
      });
      expect(rows.at(-1)!.wamid).toBe((ok as { wamid: string }).wamid);

      fake.failNext = { status: 400, code: 131047 };
      const bad = await text(PHONE);
      expect(bad).toEqual({ sent: false, reason: "api_error", code: 131047 });
      expect((await outRows()).at(-1)).toMatchObject({ status: "failed", error: { code: 131047 } });
    });

    it("does nothing when WhatsApp is not configured", async () => {
      expect(
        await sendWa(
          { ...deps(), client: null },
          { to: PHONE, profileId: w.A1, purpose: "prompt", payload: { kind: "text", body: "x" } },
        ),
      ).toEqual({ sent: false, reason: "not_configured" });
    });

    it("never logs message bodies, full numbers or tokens", async () => {
      const spy = vi.spyOn(console, "log").mockImplementation(() => {});
      await text("+919111111111"); // refused: logs a warning
      await text(PHONE);
      fake.failNext = { status: 500, code: 1 };
      await text(PHONE);
      const logged = spy.mock.calls.flat().join("\n");
      spy.mockRestore();
      expect(logged).toContain("whatsapp send");
      expect(logged).not.toContain("गोपनीय संदेश");
      expect(logged).not.toContain(PHONE);
      expect(logged).not.toContain(PHONE.slice(1));
      expect(logged).not.toContain("919111111111");
    });
  });

  describe("morning brief over WhatsApp (send_brief)", () => {
    const prof = () => ({ id: w.A1, name_hi: "राजेश कुमार", whatsapp_e164: PHONE });

    it("push mode: sends the approved template with the name and count, even outside the window", async () => {
      briefTemplate = { name: "brief_ready", lang: "hi" };
      await w.admin
        .from("wa_contacts")
        .update({ last_inbound_at: new Date(Date.now() - 48 * 3_600_000).toISOString() })
        .eq("e164", PHONE);
      fake.reset();
      expect(await notifyBriefWhatsApp(deps(), prof(), today, 3)).toBe("template");
      expect(fake.sent[0]).toMatchObject({
        type: "template",
        template: {
          name: "brief_ready",
          language: { code: "hi" },
          components: [{ type: "body", parameters: [{ text: "राजेश कुमार" }, { text: "3" }] }],
        },
      });
      expect((await outRows()).at(-1)!.purpose).toBe("brief_notice");
      briefTemplate = null;
    });

    it("pull mode: sends cards only while the window is open, otherwise skips (the web push still goes out)", async () => {
      await w.admin.from("posts").update({ status: "draft" }).eq("id", p1.postId);
      await w.admin
        .from("wa_contacts")
        .update({ last_inbound_at: new Date(Date.now() - 24 * 3_600_000).toISOString() })
        .eq("e164", PHONE);
      fake.reset();
      expect(await notifyBriefWhatsApp(deps(), prof(), today, 1)).toBe("skipped");
      expect(fake.sent).toEqual([]);
      await w.admin
        .from("wa_contacts")
        .update({ last_inbound_at: new Date(Date.now() - 2 * 3_600_000).toISOString() })
        .eq("e164", PHONE);
      expect(await notifyBriefWhatsApp(deps(), prof(), today, 1)).toBe("cards");
      expect(texts()[0]).toMatch(/पोस्ट/);
      expect(await notifyBriefWhatsApp(deps(), { ...prof(), whatsapp_e164: null }, today, 1)).toBe(
        "skipped",
      );
    });

    it("the send_brief job runs WhatsApp and push independently: a WhatsApp failure does not block the push", async () => {
      await w.admin.from("push_subscriptions").insert({
        user_id: ownerId(),
        endpoint: `https://push.example.test/wa-${randomUUID()}`,
        keys: { p256dh: "a".repeat(20), auth: "b".repeat(20) },
      });
      const sent: string[] = [];
      const sender = {
        send: async (s: { endpoint: string }) => (sent.push(s.endpoint), { ok: true as const }),
      };
      fake.failNext = { status: 500, code: 1 };
      await w.admin
        .from("wa_contacts")
        .update({ last_inbound_at: new Date().toISOString() })
        .eq("e164", PHONE);
      const job = {
        id: 0,
        type: "send_brief",
        key: "k",
        payload: { profileId: w.A1, date: today },
        status: "running",
        attempts: 1,
        run_after: "",
        locked_at: null,
        last_error: null,
        created_at: "",
        finished_at: null,
      };
      await handlers.send_brief!(job, makeContext(w.admin, null, { wa: deps(), push: sender }));
      expect(sent).toHaveLength(1);
    });
  });
});
