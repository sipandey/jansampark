// LIVE: one tiny structured call per text tier with the provider chosen in .env.local (LLM_PROVIDER = gemini | openai |
// anthropic), to confirm the key and model ids work. Costs a fraction of a rupee. `pnpm tsx scripts/live/ai-smoke.ts`
import { existsSync } from "node:fs";
import { z } from "zod";
import { resolveAi } from "../../src/ai/providers";
import { parseConfig } from "../../src/lib/config";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function main() {
  const ai = resolveAi(parseConfig(process.env));
  if (!ai) throw new Error("no API key for LLM_PROVIDER in .env.local");
  console.log("providers:", ai.providers);
  const schema = z.object({ greeting: z.string(), language: z.enum(["hi", "en"]) });
  for (const tier of ["text", "lite"] as const) {
    const model = ai.models[tier];
    const res = await ai.transport.generate({
      model,
      system: "Reply with JSON only.",
      input: 'Write a one-line greeting for Republic Day in Hindi. Use language "hi".',
      jsonSchema: z.toJSONSchema(schema),
      timeoutMs: 60_000,
    });
    let ok = false;
    try {
      ok = schema.safeParse(JSON.parse(res.text.replace(/^```(?:json)?\s*|\s*```$/g, ""))).success;
    } catch {
      ok = false;
    }
    console.log(
      `${tier} (${model}):`,
      ok ? "OK" : "INVALID",
      res.text.slice(0, 120),
      `tokens in/out ${res.inputTokens}/${res.outputTokens}`,
    );
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
