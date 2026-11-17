// LIVE: calls the real Gemini API with a tiny structured request to confirm the key and the model ids in
// .env.local work. Costs a fraction of a paisa. Run deliberately: `pnpm tsx scripts/live/ai-smoke.ts`.
import { existsSync } from "node:fs";
import { z } from "zod";
import { geminiTransport } from "../../src/ai/transport";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function main() {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY is not set in .env.local");
  const models = {
    text: process.env.GEMINI_MODEL_TEXT ?? "gemini-3.8-flash",
    lite: process.env.GEMINI_MODEL_TEXT_LITE ?? "gemini-3.1-flash-lite",
  };
  const schema = z.object({ greeting: z.string(), language: z.enum(["hi", "en"]) });
  for (const [tier, model] of Object.entries(models)) {
    const res = await geminiTransport(key).generate({
      model,
      system: "Reply with JSON only.",
      input: 'Write a one-line greeting for Republic Day in Hindi. Use language "hi".',
      jsonSchema: z.toJSONSchema(schema),
      timeoutMs: 20_000,
    });
    const parsed = schema.safeParse(JSON.parse(res.text));
    console.log(
      `${tier} (${model}):`,
      parsed.success ? "OK" : "INVALID",
      res.text.slice(0, 120),
      `tokens in/out ${res.inputTokens}/${res.outputTokens}`,
    );
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
