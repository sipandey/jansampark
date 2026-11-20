// LIVE: asks the image provider chosen in .env.local (LLM_IMAGE_PROVIDER, else LLM_PROVIDER) for one abstract background
// and saves it to ./out/image-smoke.png. Costs a few rupees. `pnpm tsx scripts/live/image-smoke.ts`
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolveAi } from "../../src/ai/providers";
import { scenePrompt } from "../../src/core/custom";
import { parseConfig } from "../../src/lib/config";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function main() {
  const ai = resolveAi(parseConfig(process.env));
  if (!ai) throw new Error("no API key for LLM_PROVIDER in .env.local");
  if (!ai.transport.generateImage || !ai.models.image)
    throw new Error(
      `no image generation: set LLM_IMAGE_PROVIDER (providers: ${JSON.stringify(ai.providers)})`,
    );
  const res = await ai.transport.generateImage({
    model: ai.models.image,
    prompt: scenePrompt("Diwali, diyas and marigold garlands", "celebratory"),
    timeoutMs: 90_000,
  });
  mkdirSync("out", { recursive: true });
  writeFileSync("out/image-smoke.png", res.png);
  console.log(
    `${ai.providers.image} ${ai.models.image}: saved out/image-smoke.png (${res.png.length} bytes)`,
  );
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
