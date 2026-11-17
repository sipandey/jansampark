// LIVE: sends one short audio file to the real Gemini transcription model to confirm the key, the model id and the
// audio format work. Costs a fraction of a paisa. Run deliberately: `pnpm tsx scripts/live/transcribe-smoke.ts clip.webm`.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { geminiTransport } from "../../src/ai/transport";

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
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY is not set in .env.local");
  const model = process.env.GEMINI_MODEL_TRANSCRIBE ?? "gemini-3.5-transcribe";
  const mime = MIME[path.extname(file).toLowerCase()];
  if (!mime) throw new Error("use a .webm, .m4a, .mp4, .ogg or .mp3 file");
  const res = await geminiTransport(key).generate({
    model,
    system:
      "Transcribe the speech exactly as spoken, in its original script. Reply with the transcript only.",
    input: "Transcribe this audio.",
    json: false,
    timeoutMs: 60_000,
    media: [{ mime, base64: readFileSync(file).toString("base64") }],
  });
  console.log(
    `${model}:`,
    res.text.trim(),
    `(tokens in/out ${res.inputTokens}/${res.outputTokens})`,
  );
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
