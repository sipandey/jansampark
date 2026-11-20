import { readFileSync } from "node:fs";
import path from "node:path";
import {
  TransportError,
  type AiTransport,
  type TranscribeRequest,
  type TransportRequest,
  type TransportResponse,
} from "@/ai/client";

// Injectable fake for the Gemini transport (docs/11). No network, ever.
export type FakeReply = TransportResponse | { error: number };

export class FakeTransport implements AiTransport {
  calls: TransportRequest[] = [];
  private queue: FakeReply[] = [];
  constructor(private responder?: (req: TransportRequest) => FakeReply) {}

  enqueue(...replies: FakeReply[]) {
    this.queue.push(...replies);
    return this;
  }

  provider = "fake";

  /** Like Gemini: transcription is a plain-text generate call with the audio as media. */
  async transcribe(req: TranscribeRequest): Promise<TransportResponse> {
    return this.generate({
      model: req.model,
      system: req.system,
      input: "Transcribe this audio.",
      json: false,
      timeoutMs: req.timeoutMs,
      media: [req.audio],
    });
  }

  async generate(req: TransportRequest): Promise<TransportResponse> {
    this.calls.push(req);
    const reply = this.queue.shift() ?? this.responder?.(req);
    if (!reply) throw new Error("FakeTransport: no reply configured");
    if ("error" in reply) throw new TransportError(reply.error);
    return reply;
  }
}

/** Load tests/fixtures/gemini/<task>/<case>.json, replacing {{name}} placeholders. */
export function fixture(task: string, name: string, vars: Record<string, string> = {}): FakeReply {
  let raw = readFileSync(
    path.join(process.cwd(), "tests", "fixtures", "gemini", task, `${name}.json`),
    "utf8",
  );
  for (const [k, v] of Object.entries(vars)) raw = raw.replaceAll(`{{${k}}}`, v);
  return JSON.parse(raw) as FakeReply;
}

export const jsonReply = (data: unknown, inputTokens = 300, outputTokens = 120): FakeReply => ({
  text: JSON.stringify(data),
  inputTokens,
  outputTokens,
});
