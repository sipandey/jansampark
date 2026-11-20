import OpenAI, { APIError, toFile } from "openai";
import { TransportError, type AiTransport } from "../client";
import { systemWithSchema } from "./schema-prompt";

// OpenAI transport (official `openai` SDK): chat completions for text and vision, the transcription endpoint for voice
// notes, the images endpoint for scene backgrounds. `baseURL` also covers OpenAI-compatible servers.

type Chat = Pick<OpenAI, "chat" | "audio" | "images">;

const EXT: Record<string, string> = {
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mp4": "m4a",
  "audio/m4a": "m4a",
  "audio/x-m4a": "m4a",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
};

function toTransportError(e: unknown): TransportError {
  if (e instanceof TransportError) return e;
  if (e instanceof APIError)
    return new TransportError(e.status ?? 0, `openai api error ${e.status ?? "?"}`);
  return new TransportError(0, e instanceof Error ? e.name : "network error"); // timeout / network
}

export function openaiTransport(opts: {
  apiKey?: string;
  baseURL?: string;
  client?: Chat;
}): AiTransport {
  const client: Chat =
    opts.client ?? new OpenAI({ apiKey: opts.apiKey, baseURL: opts.baseURL, maxRetries: 0 });
  return {
    provider: "openai",
    async generate(req) {
      try {
        const images = (req.media ?? []).filter((m) => m.mime.startsWith("image/"));
        const res = await client.chat.completions.create(
          {
            model: req.model,
            messages: [
              { role: "system", content: systemWithSchema(req) },
              {
                role: "user",
                content: [
                  { type: "text", text: req.input },
                  ...images.map((m) => ({
                    type: "image_url" as const,
                    image_url: { url: `data:${m.mime};base64,${m.base64}` },
                  })),
                ],
              },
            ],
            ...(req.json === false ? {} : { response_format: { type: "json_object" as const } }),
            max_completion_tokens: 16000,
          },
          { timeout: req.timeoutMs },
        );
        return {
          text: res.choices[0]?.message?.content ?? "",
          inputTokens: res.usage?.prompt_tokens,
          outputTokens: res.usage?.completion_tokens,
        };
      } catch (e) {
        throw toTransportError(e);
      }
    },
    async transcribe({ model, audio, timeoutMs }) {
      try {
        const mime = audio.mime.split(";")[0]!.trim();
        const file = await toFile(
          Buffer.from(audio.base64, "base64"),
          `voice.${EXT[mime] ?? "webm"}`,
          { type: mime },
        );
        const res = await client.audio.transcriptions.create(
          { model, file },
          { timeout: timeoutMs },
        );
        return { text: res.text ?? "" };
      } catch (e) {
        throw toTransportError(e);
      }
    },
    async generateImage({ model, prompt, timeoutMs }) {
      try {
        const res = await client.images.generate(
          { model, prompt, size: "1024x1024", n: 1 },
          { timeout: timeoutMs },
        );
        const b64 = res.data?.[0]?.b64_json;
        if (!b64) throw new TransportError(502, "no image in response");
        return {
          png: Buffer.from(b64, "base64"),
          inputTokens: res.usage?.input_tokens,
          outputTokens: res.usage?.output_tokens,
        };
      } catch (e) {
        throw toTransportError(e);
      }
    },
  };
}
