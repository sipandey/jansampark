import Anthropic from "@anthropic-ai/sdk";
import { TransportError, type AiTransport } from "../client";
import { systemWithSchema } from "./schema-prompt";

// Claude transport (official `@anthropic-ai/sdk`). Text and vision only: Claude has no audio input and no image
// generation, so `transcribe` / `generateImage` are absent and those features fall back (type instead of speak; plain
// template instead of an AI scene) unless another provider is configured for them (see providers/index.ts).

type Messages = Pick<Anthropic, "messages" | "beta">;

/** Models that take server-side refusal fallbacks (`fallbacks: "default"`, beta `server-side-fallback-2026-07-01`). */
const FALLBACK_MODELS = /^claude-(opus-5-5|fable-5|sonnet-5-5|mythos-5)/;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);

function toTransportError(e: unknown): TransportError {
  if (e instanceof TransportError) return e;
  if (e instanceof Anthropic.APIError)
    return new TransportError(e.status ?? 0, `anthropic api error ${e.status ?? "?"}`);
  return new TransportError(0, e instanceof Error ? e.name : "network error"); // timeout / network
}

export function anthropicTransport(opts: { apiKey?: string; client?: Messages }): AiTransport {
  const client: Messages = opts.client ?? new Anthropic({ apiKey: opts.apiKey, maxRetries: 0 });
  return {
    provider: "anthropic",
    async generate(req) {
      const images = (req.media ?? []).filter((m) => IMAGE_TYPES.has(m.mime));
      const content = [
        ...images.map((m) => ({
          type: "image" as const,
          source: {
            type: "base64" as const,
            media_type: m.mime as "image/jpeg" | "image/png" | "image/gif" | "image/webp",
            data: m.base64,
          },
        })),
        { type: "text" as const, text: req.input },
      ];
      const body = {
        model: req.model,
        max_tokens: 16000,
        system: systemWithSchema(req),
        messages: [{ role: "user" as const, content }],
      };
      try {
        // Refusals: on models that support it, the API re-runs a declined request on a fallback model in the same call.
        const res = FALLBACK_MODELS.test(req.model)
          ? await client.beta.messages.create(
              { ...body, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" },
              { timeout: req.timeoutMs },
            )
          : await client.messages.create(body, { timeout: req.timeoutMs });
        if (res.stop_reason === "refusal") throw new TransportError(422, "anthropic refusal");
        const text = res.content
          .filter((b): b is Extract<typeof b, { type: "text" }> => b.type === "text")
          .map((b) => b.text)
          .join("");
        return { text, inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens };
      } catch (e) {
        throw toTransportError(e);
      }
    },
  };
}
