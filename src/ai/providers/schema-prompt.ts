import type { TransportRequest } from "../client";

/**
 * Providers without Gemini-style schema enforcement get the JSON schema written into the system prompt. The AI client
 * still validates every reply with Zod and retries once with the validation error, so this only has to be close.
 */
export function systemWithSchema(
  req: Pick<TransportRequest, "system" | "jsonSchema" | "json">,
): string {
  if (req.json === false || !req.jsonSchema) return req.system;
  const schema = { ...(req.jsonSchema as Record<string, unknown>) };
  delete schema.$schema;
  return `${req.system}\n\nReply with a single JSON object only (no prose, no code fences) that matches this JSON Schema:\n${JSON.stringify(schema)}`;
}
