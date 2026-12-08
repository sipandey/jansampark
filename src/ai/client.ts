import { z } from "zod";
import type { Db } from "@/lib/db/service";
import { istDate, systemClock, type Clock } from "@/lib/clock";
import { log } from "@/lib/log";
import { estimatePaise as basePrice, estimateTokens, type Rate, type Tier } from "./pricing";

// The only door to Gemini (docs/06, CLAUDE.md rule 6): checks the profile's monthly budget BEFORE a paid
// call, validates structured output with Zod (one retry, then caller falls back), retries 429/5xx once,
// and records every call in ai_usage. The runtime never calls an image model (D-004).

export interface TransportRequest {
  model: string;
  system: string;
  input: string;
  /** JSON Schema for structured output; omitted for plain-text tasks such as transcription. */
  jsonSchema?: unknown;
  /** false = plain text output (the transcription model does not support JSON mode). Default true. */
  json?: boolean;
  timeoutMs: number;
  /** Images for vision tasks (already downscaled by the caller). */
  media?: { mime: string; base64: string }[];
}
export interface TransportResponse {
  text: string;
  inputTokens?: number;
  outputTokens?: number;
}
export interface ImageRequest {
  model: string;
  prompt: string;
  timeoutMs: number;
}
export interface ImageResponse {
  png: Buffer;
  inputTokens?: number;
  outputTokens?: number;
}
export interface TranscribeRequest {
  model: string;
  system: string;
  audio: { mime: string; base64: string };
  timeoutMs: number;
}
export interface AiTransport {
  /** Provider name for logs and pricing ("gemini" | "openai" | "anthropic" | "fake"). */
  provider?: string;
  generate(req: TransportRequest): Promise<TransportResponse>;
  /**
   * Speech to text. Absent = the provider has no audio input (Claude): voice requests then ask the owner to type.
   * Gemini implements it with `generate` + audio media; OpenAI with its transcription endpoint.
   */
  transcribe?(req: TranscribeRequest): Promise<TransportResponse>;
  /** Image generation (D-024): backgrounds and decoration only, never people. Absent on text-only fakes. */
  generateImage?(req: ImageRequest): Promise<ImageResponse>;
}

export class TransportError extends Error {
  constructor(
    public status: number, // 0 = timeout/network
    message = `transport error ${status}`,
  ) {
    super(message);
  }
}

export type AiResult<T> =
  { ok: true; data: T; model: string } | { ok: false; reason: "budget" | "invalid" | "error" };

export interface TaskSpec<T> {
  task:
    | "rank"
    | "caption"
    | "interpret"
    | "transcribe"
    | "tag"
    | "recap"
    | "compliance"
    | "style"
    | "custom"
    | "hindi"
    | "image";
  profileId: string | null;
  tier: Exclude<Tier, "image">;
  system: string;
  /** JSON-serialisable task input. Never include phone numbers, auth data or other profiles' data. */
  input: unknown;
  schema: z.ZodType<T>;
  maxOutputTokens?: number;
  media?: { mime: string; base64: string }[];
}

export interface AiClientDeps {
  db: Db;
  transport: AiTransport;
  models: Record<Exclude<Tier, "image">, string> & {
    image?: string;
    /** A second model that can also transcribe (Gemini lite); omitted for providers where only one can. */
    transcribeFallback?: string;
  };
  /** Per-tier price table for budget estimates (defaults to the Gemini placeholders in pricing.ts). */
  rates?: Partial<Record<Tier, Rate>>;
  clock?: Clock;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
}

/** Start of the current IST calendar month as a UTC instant (budget window, docs/06). */
export function monthStartIst(now: Date): string {
  return new Date(`${istDate(now).slice(0, 7)}-01T00:00:00+05:30`).toISOString();
}

const stripFence = (s: string) =>
  s
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
const jitter = () => 200 + Math.floor(Math.random() * 400);

export class AiClient {
  private clock: Clock;
  private sleep: (ms: number) => Promise<void>;
  constructor(private deps: AiClientDeps) {
    this.clock = deps.clock ?? systemClock;
    this.sleep = deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  /** Estimated cost in paise with this client's provider rates. */
  private price(tier: Tier, inputTokens: number, outputTokens: number): number {
    return basePrice(tier, inputTokens, outputTokens, this.deps.rates?.[tier]);
  }

  /** Month-to-date estimated spend for a profile, in paise. */
  async spentPaise(profileId: string): Promise<number> {
    const { data } = await this.deps.db
      .from("ai_usage")
      .select("est_cost_paise")
      .eq("profile_id", profileId)
      .gte("created_at", monthStartIst(this.clock()));
    return (data ?? []).reduce((s, r) => s + r.est_cost_paise, 0);
  }

  async runTask<T>(spec: TaskSpec<T>): Promise<AiResult<T>> {
    const model = this.deps.models[spec.tier];
    const inputText = JSON.stringify(spec.input);
    const estimate = this.price(
      spec.tier,
      estimateTokens(spec.system + inputText) + (spec.media?.length ?? 0) * 1000, // rough: one downscaled image
      spec.maxOutputTokens ?? 800,
    );

    if (spec.profileId) {
      const { data: p } = await this.deps.db
        .from("profiles")
        .select("ai_budget_paise")
        .eq("id", spec.profileId)
        .maybeSingle();
      const budget = p?.ai_budget_paise ?? 0;
      const spent = await this.spentPaise(spec.profileId);
      if (spent + estimate > budget) {
        log.info("ai call skipped: over budget", {
          task: spec.task,
          reason: "budget",
          spent,
          estimate,
          budget,
        });
        return { ok: false, reason: "budget" };
      }
    }

    // docs/06 routing says the text tier uses the big model; when it is unavailable (503 "high demand", timeouts) the
    // lite model answers instead (D-022). Only transport failures fall through: invalid output does not.
    const candidates: { model: string; tier: "text" | "lite" | "transcribe" }[] = [
      { model, tier: spec.tier },
    ];
    if (spec.tier === "text" && this.deps.models.lite !== model)
      candidates.push({ model: this.deps.models.lite, tier: "lite" });

    const jsonSchema = z.toJSONSchema(spec.schema);
    for (const c of candidates) {
      const res = await this.attempt(spec, c.model, c.tier, jsonSchema, inputText, estimate);
      if (res.ok || res.reason !== "error") return res;
      log.warn("ai model failed, trying the next one", { task: spec.task, tried: c.model });
    }
    return { ok: false, reason: "error" };
  }

  private async attempt<T>(
    spec: TaskSpec<T>,
    model: string,
    tier: "text" | "lite" | "transcribe",
    jsonSchema: unknown,
    inputText: string,
    estimate: number,
  ): Promise<AiResult<T>> {
    let prompt = inputText;
    for (let attempt = 0; attempt < 2; attempt++) {
      let res: TransportResponse;
      try {
        res = await this.call({
          model,
          system: spec.system,
          input: prompt,
          jsonSchema,
          timeoutMs: this.deps.timeoutMs ?? 20_000,
          media: spec.media,
        });
      } catch (e) {
        await this.record(spec, model, estimate, undefined, undefined, false);
        log.warn("ai transport failed", {
          task: spec.task,
          status: e instanceof TransportError ? e.status : -1,
        });
        return { ok: false, reason: "error" };
      }
      const cost = this.price(
        tier,
        res.inputTokens ?? estimateTokens(spec.system + prompt),
        res.outputTokens ?? estimateTokens(res.text),
      );
      let parsed: z.ZodSafeParseResult<T>;
      try {
        parsed = spec.schema.safeParse(JSON.parse(stripFence(res.text)));
      } catch {
        parsed = {
          success: false,
          error: new z.ZodError([
            { code: "custom", path: [], message: "reply was not valid JSON" },
          ]),
        } as z.ZodSafeParseResult<T>;
      }
      await this.record(spec, model, cost, res.inputTokens, res.outputTokens, parsed.success);
      if (parsed.success) return { ok: true, data: parsed.data, model };
      if (attempt === 0) {
        // One retry with the validation error appended (docs/06).
        prompt = `${inputText}\n\nYour previous reply was invalid: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}. Reply again with valid JSON only.`;
      }
    }
    return { ok: false, reason: "invalid" };
  }

  /**
   * Speech to text (AI2, docs/06). Plain-text output: the transcription model rejects JSON mode. Same budget gate and
   * usage logging as every other task; falls back to the lite model, which also transcribes, when the primary fails.
   */
  async transcribe(input: {
    profileId: string;
    audio: { mime: string; base64: string };
    durationHintSeconds?: number;
  }): Promise<
    | { ok: true; text: string; model: string }
    | { ok: false; reason: "budget" | "error" | "empty" | "unavailable" }
  > {
    if (!this.deps.transport.transcribe) return { ok: false, reason: "unavailable" };
    const spec = {
      task: "transcribe" as const,
      profileId: input.profileId,
      tier: "transcribe" as const,
    };
    const estimate = this.price(
      "transcribe",
      Math.ceil((input.durationHintSeconds ?? 60) * 32) + 50,
      200,
    );
    const { data: p } = await this.deps.db
      .from("profiles")
      .select("ai_budget_paise")
      .eq("id", input.profileId)
      .maybeSingle();
    if ((await this.spentPaise(input.profileId)) + estimate > (p?.ai_budget_paise ?? 0))
      return { ok: false, reason: "budget" };

    const system =
      "Transcribe the speech in this audio exactly as spoken, in its original language and script (Hindi in Devanagari). Reply with the transcript only, no commentary.";
    const tries: { model: string; tier: "transcribe" | "lite" }[] = [
      { model: this.deps.models.transcribe, tier: "transcribe" },
    ];
    const fb = this.deps.models.transcribeFallback;
    if (fb && fb !== this.deps.models.transcribe) tries.push({ model: fb, tier: "lite" });
    for (const t of tries) {
      try {
        const res = await this.withRetry(() =>
          this.deps.transport.transcribe!({
            model: t.model,
            system,
            audio: input.audio,
            timeoutMs: 60_000,
          }),
        );
        const text = res.text.replace(/\s+/g, " ").trim();
        await this.record(
          spec as TaskSpec<unknown>,
          t.model,
          this.price(t.tier, res.inputTokens ?? 100, res.outputTokens ?? estimateTokens(text)),
          res.inputTokens,
          res.outputTokens,
          text.length > 0,
        );
        if (text) return { ok: true, text, model: t.model };
        return { ok: false, reason: "empty" };
      } catch (e) {
        await this.record(
          spec as TaskSpec<unknown>,
          t.model,
          estimate,
          undefined,
          undefined,
          false,
        );
        log.warn("transcription failed", {
          model: t.model,
          status: e instanceof TransportError ? e.status : -1,
        });
      }
    }
    return { ok: false, reason: "error" };
  }

  /**
   * On-demand background art (D-024). Budget-checked and logged like every paid call. The prompt never contains a photo
   * of a person and always forbids people, faces and text: the leader's real photo is composited by the renderer.
   */
  async generateImage(input: {
    profileId: string;
    prompt: string;
  }): Promise<
    | { ok: true; png: Buffer; model: string }
    | { ok: false; reason: "budget" | "error" | "unavailable" }
  > {
    const model = this.deps.models.image;
    if (!model || !this.deps.transport.generateImage) return { ok: false, reason: "unavailable" };
    const spec = { task: "image" as const, profileId: input.profileId, tier: "image" as const };
    const estimate = this.price("image", estimateTokens(input.prompt) + 50, 1300);
    const { data: p } = await this.deps.db
      .from("profiles")
      .select("ai_budget_paise")
      .eq("id", input.profileId)
      .maybeSingle();
    if ((await this.spentPaise(input.profileId)) + estimate > (p?.ai_budget_paise ?? 0))
      return { ok: false, reason: "budget" };
    try {
      const res = await this.deps.transport.generateImage({
        model,
        prompt: input.prompt,
        timeoutMs: 90_000,
      });
      await this.record(
        spec as unknown as TaskSpec<unknown>,
        model,
        this.price(
          "image",
          res.inputTokens ?? estimateTokens(input.prompt),
          res.outputTokens ?? 1300,
        ),
        res.inputTokens,
        res.outputTokens,
        true,
      );
      return { ok: true, png: res.png, model };
    } catch (e) {
      await this.record(
        spec as unknown as TaskSpec<unknown>,
        model,
        estimate,
        undefined,
        undefined,
        false,
      );
      log.warn("image generation failed", { status: e instanceof TransportError ? e.status : -1 });
      return { ok: false, reason: "error" };
    }
  }

  /** One retry with jitter on 429/5xx/timeout. */
  private call(req: TransportRequest): Promise<TransportResponse> {
    return this.withRetry(() => this.deps.transport.generate(req));
  }

  private async withRetry<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      const status = e instanceof TransportError ? e.status : -1;
      if (status === 429 || status >= 500 || status === 0) {
        await this.sleep(jitter());
        return fn();
      }
      throw e;
    }
  }

  private async record(
    spec: TaskSpec<unknown>,
    model: string,
    estPaise: number,
    inTok: number | undefined,
    outTok: number | undefined,
    ok: boolean,
  ) {
    await this.deps.db.from("ai_usage").insert({
      profile_id: spec.profileId,
      task: spec.task,
      model,
      input_tokens: inTok ?? null,
      output_tokens: outTok ?? null,
      est_cost_paise: estPaise,
      ok,
    });
  }
}
