import { ApiError, GoogleGenAI } from "@google/genai";
import { TransportError, type AiTransport } from "./client";

type Part = { text?: string; audioTranscription?: { text?: string } };

/** Normal answers are `parts[].text`; the transcription model returns `parts[].audioTranscription.text` instead. */
function extractText(res: {
  candidates?: { content?: { parts?: unknown[] } }[];
  text?: string;
}): string {
  const parts = (res.candidates?.[0]?.content?.parts ?? []) as Part[];
  const joined = parts.map((p) => p.text ?? p.audioTranscription?.text ?? "").join("");
  return joined || (res.text ?? "");
}

/** Real Gemini transport (@google/genai). Only used outside tests; tests inject a fake. */
export function geminiTransport(apiKey: string): AiTransport {
  const ai = new GoogleGenAI({ apiKey });
  return {
    async generate({ model, system, input, jsonSchema, json = true, timeoutMs, media }) {
      try {
        const res = await ai.models.generateContent({
          model,
          contents: [
            {
              role: "user",
              parts: [
                { text: input },
                ...(media ?? []).map((m) => ({ inlineData: { mimeType: m.mime, data: m.base64 } })),
              ],
            },
          ],
          config: {
            systemInstruction: system,
            ...(json
              ? { responseMimeType: "application/json", responseJsonSchema: jsonSchema }
              : {}),
            abortSignal: AbortSignal.timeout(timeoutMs),
          },
        });
        return {
          text: extractText(res),
          inputTokens: res.usageMetadata?.promptTokenCount,
          outputTokens: res.usageMetadata?.candidatesTokenCount,
        };
      } catch (e) {
        if (e instanceof ApiError)
          throw new TransportError(e.status, `gemini api error ${e.status}`);
        throw new TransportError(0, e instanceof Error ? e.name : "network error"); // timeout / network
      }
    },
  };
}
