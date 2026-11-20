// LIVE: sends one short audio file to the transcription provider chosen in .env.local (LLM_TRANSCRIBE_PROVIDER, else
// LLM_PROVIDER). Costs a fraction of a rupee. `pnpm tsx scripts/live/transcribe-smoke.ts clip.webm`
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { resolveAi } from "../../src/ai/providers";
import { parseConfig } from "../../src/lib/config";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const MIME: Record<string, string> = {
  ".webm": "audio/webm",
  ".m4a": "audio/mp4",
  ".mp4": "audio/mp4",
  ".ogg": "audio/ogg",
  ".mp3": "audio/mpeg",
};

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error("usage: pnpm tsx scripts/live/transcribe-smoke.ts <audio file>");
  const ai = resolveAi(parseConfig(process.env));
  if (!ai) throw new Error("no API key for LLM_PROVIDER in .env.local");
  if (!ai.transport.transcribe)
    throw new Error(
      `no transcription: set LLM_TRANSCRIBE_PROVIDER (providers: ${JSON.stringify(ai.providers)})`,
    );
  const mime = MIME[path.extname(file).toLowerCase()];
  if (!mime) throw new Error("use a .webm, .m4a, .mp4, .ogg or .mp3 file");
  const res = await ai.transport.transcribe({
    model: ai.models.transcribe,
    system:
      "Transcribe the speech exactly as spoken, in its original script. Reply with the transcript only.",
    audio: { mime, base64: readFileSync(file).toString("base64") },
    timeoutMs: 60_000,
  });
  console.log(`${ai.providers.transcribe} ${ai.models.transcribe}:`, res.text.trim());
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
