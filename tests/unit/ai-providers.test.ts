import { describe, expect, it } from "vitest";
import { TransportError, type AiTransport } from "@/ai/client";
import { resolveAi } from "@/ai/providers";
import { anthropicTransport } from "@/ai/providers/anthropic";
import { openaiTransport } from "@/ai/providers/openai";
import { parseConfig } from "@/lib/config";

// D-026: provider-neutral AI. The SDK clients are fakes; nothing here reaches a network.
const schema = { $schema: "x", type: "object", properties: { answer: { type: "string" } } };

describe("resolveAi: provider chosen by env only", () => {
  const fake = (name: string, caps: { audio?: boolean; image?: boolean }): AiTransport => ({
    provider: name,
    generate: async () => ({ text: `${name}-text` }),
    ...(caps.audio ? { transcribe: async () => ({ text: `${name}-voice` }) } : {}),
    ...(caps.image ? { generateImage: async () => ({ png: Buffer.from(name) }) } : {}),
  });
  const make = (p: string) =>
    p === "anthropic"
      ? fake("anthropic", {})
      : p === "openai"
        ? fake("openai", { audio: true, image: true })
        : fake("gemini", { audio: true, image: true });

  it("defaults to Gemini with the existing GEMINI_MODEL_* ids and a lite transcription fallback", () => {
    const r = resolveAi(parseConfig({ GEMINI_API_KEY: "k" }))!;
    expect(r.providers).toEqual({ text: "gemini", transcribe: "gemini", image: "gemini" });
    expect(r.models).toMatchObject({
      text: "gemini-3.8-flash",
      lite: "gemini-3.1-flash-lite",
      transcribe: "gemini-3.5-transcribe",
      image: "gemini-nano-banana-2.1",
      transcribeFallback: "gemini-3.1-flash-lite",
    });
  });

  it("no key for the chosen provider means no AI (deterministic fallbacks)", () => {
    expect(resolveAi(parseConfig({ LLM_PROVIDER: "anthropic", GEMINI_API_KEY: "k" }))).toBeNull();
  });

  it("Claude for text; voice and scenes are absent unless another provider is named for them", async () => {
    const only = resolveAi(
      parseConfig({ LLM_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "k" }),
      make as never,
    )!;
    expect(only.providers).toEqual({ text: "anthropic", transcribe: null, image: null });
    expect(only.models).toMatchObject({ text: "claude-opus-5-5", lite: "claude-haiku-5-5" });
    expect(only.transport.transcribe).toBeUndefined();
    expect(only.transport.generateImage).toBeUndefined();

    const mixed = resolveAi(
      parseConfig({
        LLM_PROVIDER: "anthropic",
        ANTHROPIC_API_KEY: "k",
        LLM_TRANSCRIBE_PROVIDER: "openai",
        LLM_IMAGE_PROVIDER: "gemini",
        OPENAI_API_KEY: "o",
        GEMINI_API_KEY: "g",
      }),
      make as never,
    )!;
    expect(mixed.providers).toEqual({ text: "anthropic", transcribe: "openai", image: "gemini" });
    expect(mixed.models).toMatchObject({
      text: "claude-opus-5-5",
      transcribe: "gpt-4o-transcribe",
      image: "gemini-nano-banana-2.1",
    });
    expect(mixed.models.transcribeFallback).toBeUndefined();
    expect(
      (await mixed.transport.generate({ model: "m", system: "s", input: "i", timeoutMs: 1 })).text,
    ).toBe("anthropic-text");
    expect(
      (
        await mixed.transport.transcribe!({
          model: "m",
          system: "s",
          audio: { mime: "audio/webm", base64: "" },
          timeoutMs: 1,
        })
      ).text,
    ).toBe("openai-voice");
    expect(
      (
        await mixed.transport.generateImage!({ model: "m", prompt: "p", timeoutMs: 1 })
      ).png.toString(),
    ).toBe("gemini");
    expect(mixed.rates.text).toMatchObject({ inPerMTok: 4.0, outPerMTok: 20.0 });
  });

  it("OpenAI with LLM_MODEL_* overrides", () => {
    const r = resolveAi(
      parseConfig({
        LLM_PROVIDER: "openai",
        OPENAI_API_KEY: "o",
        LLM_MODEL_TEXT: "my-big",
        LLM_MODEL_TEXT_LITE: "my-small",
      }),
      make as never,
    )!;
    expect(r.models).toMatchObject({
      text: "my-big",
      lite: "my-small",
      transcribe: "gpt-4o-transcribe",
      image: "gpt-image-1",
    });
  });

  it("rejects an unknown provider name, naming the variable", () => {
    expect(() => parseConfig({ LLM_PROVIDER: "llama" })).toThrow(/LLM_PROVIDER/);
  });
});

describe("anthropicTransport", () => {
  const client = (reply: Record<string, unknown> | Error) => {
    const calls: { path: "messages" | "beta"; body: Record<string, unknown>; opts: unknown }[] = [];
    const create =
      (path: "messages" | "beta") => async (body: Record<string, unknown>, opts: unknown) => {
        calls.push({ path, body, opts });
        if (reply instanceof Error) throw reply;
        return reply;
      };
    return {
      calls,
      client: {
        messages: { create: create("messages") },
        beta: { messages: { create: create("beta") } },
      },
    };
  };
  const ok = {
    content: [{ type: "text", text: '{"answer":"hi"}' }],
    stop_reason: "end_turn",
    usage: { input_tokens: 12, output_tokens: 5 },
  };

  it("sends system + schema instructions, images before text, and returns the text and usage", async () => {
    const c = client(ok);
    const t = anthropicTransport({ client: c.client as never });
    const res = await t.generate({
      model: "claude-haiku-5-5",
      system: "sys",
      input: "in",
      jsonSchema: schema,
      timeoutMs: 5000,
      media: [{ mime: "image/jpeg", base64: "AAA" }],
    });
    expect(res).toEqual({ text: '{"answer":"hi"}', inputTokens: 12, outputTokens: 5 });
    expect(c.calls[0]!.path).toBe("messages");
    const body = c.calls[0]!.body as {
      system: string;
      max_tokens: number;
      messages: { content: { type: string }[] }[];
    };
    expect(body.system).toContain("sys");
    expect(body.system).toContain('"answer"');
    expect(body.system).not.toContain("$schema");
    expect(body.max_tokens).toBe(16000);
    expect(body.messages[0]!.content.map((b) => b.type)).toEqual(["image", "text"]);
    expect(c.calls[0]!.opts).toEqual({ timeout: 5000 });
    expect(t.transcribe).toBeUndefined();
    expect(t.generateImage).toBeUndefined();
  });

  it("uses server-side refusal fallbacks on Claude Opus 5.5 and treats a refusal as an error", async () => {
    const c = client({ ...ok, stop_reason: "refusal" });
    const t = anthropicTransport({ client: c.client as never });
    await expect(
      t.generate({ model: "claude-opus-5-5", system: "s", input: "i", timeoutMs: 1 }),
    ).rejects.toBeInstanceOf(TransportError);
    expect(c.calls[0]!.path).toBe("beta");
    expect(c.calls[0]!.body).toMatchObject({
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
  });

  it("plain-text tasks get no JSON instruction", async () => {
    const c = client(ok);
    await anthropicTransport({ client: c.client as never }).generate({
      model: "claude-haiku-5-5",
      system: "plain",
      input: "i",
      json: false,
      timeoutMs: 1,
    });
    expect(c.calls[0]!.body.system).toBe("plain");
  });
});

describe("openaiTransport", () => {
  const client = () => {
    const calls: { kind: string; body: Record<string, unknown> }[] = [];
    return {
      calls,
      client: {
        chat: {
          completions: {
            create: async (body: Record<string, unknown>) => (
              calls.push({ kind: "chat", body }),
              {
                choices: [{ message: { content: '{"answer":"hi"}' } }],
                usage: { prompt_tokens: 9, completion_tokens: 3 },
              }
            ),
          },
        },
        audio: {
          transcriptions: {
            create: async (body: Record<string, unknown>) => (
              calls.push({ kind: "audio", body }),
              { text: "इसे छोटा करो" }
            ),
          },
        },
        images: {
          generate: async (body: Record<string, unknown>) => (
            calls.push({ kind: "image", body }),
            { data: [{ b64_json: Buffer.from("png").toString("base64") }] }
          ),
        },
      },
    };
  };

  it("JSON mode with the schema in the system message, images as data URLs", async () => {
    const c = client();
    const t = openaiTransport({ client: c.client as never });
    const res = await t.generate({
      model: "gpt-5-mini",
      system: "sys",
      input: "in",
      jsonSchema: schema,
      timeoutMs: 1,
      media: [{ mime: "image/jpeg", base64: "AAA" }],
    });
    expect(res).toEqual({ text: '{"answer":"hi"}', inputTokens: 9, outputTokens: 3 });
    const body = c.calls[0]!.body as {
      response_format: unknown;
      messages: { role: string; content: unknown }[];
    };
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(String(body.messages[0]!.content)).toContain("JSON");
    expect(JSON.stringify(body.messages[1]!.content)).toContain("data:image/jpeg;base64,AAA");
  });

  it("transcribes through the audio endpoint and paints through the images endpoint", async () => {
    const c = client();
    const t = openaiTransport({ client: c.client as never });
    const tr = await t.transcribe!({
      model: "gpt-4o-transcribe",
      system: "s",
      audio: { mime: "audio/ogg; codecs=opus", base64: Buffer.from("x").toString("base64") },
      timeoutMs: 1,
    });
    expect(tr.text).toBe("इसे छोटा करो");
    expect((c.calls[0]!.body.file as { name: string }).name).toBe("voice.ogg");
    const img = await t.generateImage!({ model: "gpt-image-1", prompt: "no people", timeoutMs: 1 });
    expect(img.png.toString()).toBe("png");
    expect(c.calls[1]!.body).toMatchObject({
      model: "gpt-image-1",
      prompt: "no people",
      size: "1024x1024",
    });
  });
});
