import { describe, expect, it } from "vitest";
import { buildMessage, truncate } from "@/channels/whatsapp/client";
import {
  buttonId,
  isRecapCaption,
  parseButtonId,
  parseCardChoice,
  parseCommand,
} from "@/channels/whatsapp/commands";
import { copy } from "@/channels/whatsapp/copy";
import {
  parseWebhook,
  signBody,
  toInboundEvent,
  toE164,
  verifySignature,
} from "@/channels/whatsapp/webhook";
import { fixtureEvent, TEST_APP_SECRET, waFixture } from "../fixtures/wa/load";

const REV = "123e4567-e89b-42d3-a456-426614174000";

describe("webhook signature (docs/05)", () => {
  const body = '{"object":"whatsapp_business_account","entry":[]}';
  it("accepts a correct HMAC over the raw body", () => {
    expect(verifySignature(body, signBody(body, "s3cret"), "s3cret")).toBe(true);
  });
  it("rejects a wrong secret, a tampered body, a missing or malformed header", () => {
    const sig = signBody(body, "s3cret");
    expect(verifySignature(body, sig, "other")).toBe(false);
    expect(verifySignature(body + " ", sig, "s3cret")).toBe(false);
    expect(verifySignature(body, null, "s3cret")).toBe(false);
    expect(verifySignature(body, "sha1=" + sig.slice(7), "s3cret")).toBe(false);
    expect(verifySignature(body, "sha256=zz", "s3cret")).toBe(false);
    expect(verifySignature(body, "sha256=" + "0".repeat(10), "s3cret")).toBe(false); // wrong length
    expect(verifySignature(body, "sha256=" + "0".repeat(64), "s3cret")).toBe(false);
  });
  it("fixtures are signed with the test secret", () => {
    const f = waFixture("text_brief");
    expect(verifySignature(f.raw, f.signature, TEST_APP_SECRET)).toBe(true);
  });
});

describe("webhook parsing and normalisation (fixtures)", () => {
  const from = "919876543210";
  it("text, buttons, template quick-reply, audio, images", () => {
    expect(fixtureEvent("text_brief", { from })).toMatchObject({
      type: "text",
      text: "आज",
      from: "+919876543210",
    });
    expect(fixtureEvent("button_approve", { from, rev: REV })).toMatchObject({
      type: "button",
      id: `appr:${REV}`,
      contextId: "wamid.OUR_CARD",
    });
    expect(fixtureEvent("template_button_brief", { from })).toMatchObject({
      type: "button",
      id: "brief",
      title: "आज की पोस्ट देखें",
    });
    expect(fixtureEvent("audio", { from })).toMatchObject({
      type: "audio",
      mediaId: "MEDIA_AUDIO_1",
      mime: "audio/ogg; codecs=opus",
    });
    expect(fixtureEvent("image", { from })).toMatchObject({
      type: "image",
      mediaId: "MEDIA_IMG_1",
    });
    expect(fixtureEvent("image_with_caption", { from })).toMatchObject({
      type: "image",
      caption: "recap कार्यक्रम",
    });
  });
  it("error 131000 (WhatsApp Web button tap) becomes an error event that still knows our message", () => {
    expect(fixtureEvent("error_131000", { from })).toMatchObject({
      type: "error",
      code: 131000,
      contextId: "wamid.OUR_CARD",
    });
  });
  it("statuses are parsed separately from messages", () => {
    const delivered = parseWebhook(waFixture("status_delivered", { from }).json);
    expect(delivered.messages).toEqual([]);
    expect(delivered.statuses[0]).toMatchObject({ status: "delivered" });
    expect(
      parseWebhook(waFixture("status_failed", { from }).json).statuses[0]!.errors![0]!.code,
    ).toBe(131047);
  });
  it("garbage and unknown shapes yield nothing instead of throwing", () => {
    expect(parseWebhook(null)).toEqual({ messages: [], statuses: [] });
    expect(
      parseWebhook({ entry: [{ changes: [{ value: { messages: [{ nope: 1 }] } }] }] }),
    ).toEqual({ messages: [], statuses: [] });
    expect(parseWebhook({ object: "page", entry: [] })).toEqual({ messages: [], statuses: [] });
  });
  it("unsupported message types become `other`", () => {
    const msg = {
      from: "919876543210",
      id: "w1",
      timestamp: "1700000000",
      type: "location",
      location: {},
    };
    expect(toInboundEvent(msg)).toMatchObject({ type: "other", raw: "location" });
    expect(toE164("91 98765-43210")).toBe("+919876543210");
  });
});

describe("text commands", () => {
  it("brief / login / help / shared / done in Hindi and English, tolerant of case and punctuation", () => {
    for (const t of ["brief", "Brief!", "आज", "आज की पोस्ट", " आज। ", "1"])
      expect(parseCommand(t), t).toBe("brief");
    for (const t of ["login", "LOGIN", "लॉगिन"]) expect(parseCommand(t), t).toBe("login");
    for (const t of ["help", "मदद", "?"]) expect(parseCommand(t), t).toBe("help");
    for (const t of ["shared", "भेज दिया", "भेज दिया!"]) expect(parseCommand(t), t).toBe("shared");
    for (const t of ["done", "हो गया", "हो गया।"]) expect(parseCommand(t), t).toBe("done");
    expect(parseCommand("थोड़ा छोटा करो")).toBeNull();
    expect(parseCommand("")).toBeNull();
  });
  it("typed 1/2/3 pick approve/change/skip (WhatsApp Web workaround)", () => {
    expect(["1", "2", "3"].map(parseCardChoice)).toEqual(["approve", "change", "skip"]);
    expect(parseCardChoice("मंज़ूर")).toBe("approve");
    expect(parseCardChoice("4")).toBeNull();
    expect(parseCardChoice("कृपया बदलो")).toBeNull();
  });
  it("recap caption and button ids", () => {
    expect(isRecapCaption("Recap कार्यक्रम")).toBe(true);
    expect(isRecapCaption("रिकैप")).toBe(true);
    expect(isRecapCaption("सुंदर फ़ोटो")).toBe(false);
    expect(isRecapCaption(undefined)).toBe(false);
    expect(parseButtonId(buttonId("appr", REV))).toEqual({ action: "appr", revisionId: REV });
    expect(parseButtonId("appr:not-a-uuid")).toBeNull();
    expect(parseButtonId("hack:" + REV)).toBeNull();
  });
});

describe("Cloud API payloads respect the platform limits", () => {
  it("interactive buttons: 1-3 buttons, titles <= 20, body <= 1024, image header by media id", () => {
    const msg = buildMessage({
      kind: "buttons",
      header: { mediaId: "M1" },
      body: "अ".repeat(2000),
      footer: "f".repeat(100),
      buttons: [
        { id: buttonId("appr", REV), title: "ट".repeat(40) },
        { id: "b", title: "x" },
        { id: "c", title: "y" },
      ],
    }) as {
      interactive: {
        header: unknown;
        body: { text: string };
        footer: { text: string };
        action: { buttons: { reply: { id: string; title: string } }[] };
      };
    };
    expect(msg.interactive.header).toEqual({ type: "image", image: { id: "M1" } });
    expect([...msg.interactive.body.text].length).toBe(1024);
    expect(msg.interactive.body.text.endsWith("…")).toBe(true);
    expect([...msg.interactive.footer.text].length).toBe(60);
    expect(msg.interactive.action.buttons).toHaveLength(3);
    for (const b of msg.interactive.action.buttons)
      expect([...b.reply.title].length).toBeLessThanOrEqual(20);
    expect(() => buildMessage({ kind: "buttons", body: "x", buttons: [] })).toThrow();
    expect(() =>
      buildMessage({
        kind: "buttons",
        body: "x",
        buttons: Array.from({ length: 4 }, (_, i) => ({ id: String(i), title: "t" })),
      }),
    ).toThrow();
  });
  it("the real button titles fit the limit and template/image/text bodies are well formed", () => {
    for (const t of Object.values(copy.buttons)) expect([...t].length).toBeLessThanOrEqual(20);
    expect(
      buildMessage({
        kind: "template",
        name: "brief_ready",
        lang: "hi",
        bodyParams: ["राजेश", "3"],
      }),
    ).toEqual({
      type: "template",
      template: {
        name: "brief_ready",
        language: { code: "hi" },
        components: [
          {
            type: "body",
            parameters: [
              { type: "text", text: "राजेश" },
              { type: "text", text: "3" },
            ],
          },
        ],
      },
    });
    expect(buildMessage({ kind: "image", mediaId: "M", caption: "c" })).toEqual({
      type: "image",
      image: { id: "M", caption: "c" },
    });
    expect(buildMessage({ kind: "text", body: "hi" })).toEqual({
      type: "text",
      text: { body: "hi", preview_url: false },
    });
    expect(truncate("abc", 5)).toBe("abc");
  });
});
