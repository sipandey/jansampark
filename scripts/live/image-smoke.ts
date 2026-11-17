// LIVE: asks the real image model for one small abstract background and saves it to ./out/image-smoke.png, to confirm the key,
// the model id (GEMINI_MODEL_IMAGE) and the response format. Costs a few rupees. `pnpm tsx scripts/live/image-smoke.ts`
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { geminiTransport } from "../../src/ai/transport";
import { scenePrompt } from "../../src/core/custom";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function main() {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY is not set in .env.local");
  const model = process.env.GEMINI_MODEL_IMAGE ?? "gemini-nano-banana-2.1";
  const t = geminiTransport(key);
  const res = await t.generateImage!({
    model,
    prompt: scenePrompt("Diwali, diyas and marigold garlands", "celebratory"),
    timeoutMs: 90_000,
  });
  mkdirSync("out", { recursive: true });
  writeFileSync("out/image-smoke.png", res.png);
  console.log(
    `${model}: saved out/image-smoke.png (${res.png.length} bytes, tokens in/out ${res.inputTokens}/${res.outputTokens})`,
  );
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
