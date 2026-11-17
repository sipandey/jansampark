import { z } from "zod";
import type { Db } from "@/lib/db/service";
import { istDate, systemClock, type Clock } from "@/lib/clock";
import { log } from "@/lib/log";
import { estimatePaise, estimateTokens, type Tier } from "./pricing";

// The only door to Gemini (docs/06, CLAUDE.md rule 6): checks the profile's monthly budget BEFORE a paid
// call, validates structured output with Zod (one retry, then caller falls back), retries 429/5xx once,
// and records every call in ai_usage. The runtime never calls an image model (D-004).

export interface TransportRequest {
  model: string;
  system: string;
  input: string;
  jsonSchema: unknown;
  timeoutMs: number;
  /** Images for vision tasks (already downscaled by the caller). */
  media?: { mime: string; base64: string }[];
}
export interface TransportResponse {
  text: string;
  inputTokens?: number;
  outputTokens?: number;
}
export interface AiTransport {
  generate(req: TransportRequest): Promise<TransportResponse>;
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
  task: "rank" | "caption" | "interpret" | "transcribe" | "tag" | "recap" | "compliance" | "style";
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
  models: Record<Exclude<Tier, "image">, string>;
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
    const estimate = estimatePaise(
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

    const jsonSchema = z.toJSONSchema(spec.schema);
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
      const cost = estimatePaise(
        spec.tier,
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

  /** One retry with jitter on 429/5xx/timeout. */
  private async call(req: TransportRequest): Promise<TransportResponse> {
    try {
      return await this.deps.transport.generate(req);
    } catch (e) {
      const status = e instanceof TransportError ? e.status : -1;
      if (status === 429 || status >= 500 || status === 0) {
        await this.sleep(jitter());
        return this.deps.transport.generate(req);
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
