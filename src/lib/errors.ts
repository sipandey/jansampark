import { log } from "@/lib/log";

/** JSON error contract from docs/04-api.md: `{ error: { code, message } }`. */
export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message?: string,
  ) {
    super(message ?? code);
  }
}

export const unauthorized = () => new HttpError(401, "unauthorized", "Sign in required");
// 403 doubles as "not found" for other profiles' resources so existence never leaks (AC1).
export const forbidden = () => new HttpError(403, "forbidden", "No access");

export function errorResponse(e: unknown): Response {
  if (e instanceof HttpError) {
    return Response.json({ error: { code: e.code, message: e.message } }, { status: e.status });
  }
  log.error("unhandled route error", { err: e instanceof Error ? e.message : "unknown" });
  return Response.json(
    { error: { code: "internal", message: "Something went wrong" } },
    { status: 500 },
  );
}

/** Wrap a route handler body so thrown HttpErrors become JSON error responses. */
export async function handle(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    return errorResponse(e);
  }
}
