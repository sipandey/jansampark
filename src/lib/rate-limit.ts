// Best-effort fixed-window rate limiter (M9). It lives in the memory of one serverless instance, so it slows down
// guessing and floods without being a global guarantee; the real protections are the one-time token, the HMAC
// signature and RLS. A shared store can replace `hits` later without changing callers.
const hits = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(
  key: string,
  limit: number,
  windowMs: number,
  now = Date.now(),
): { ok: boolean; retryAfterSeconds: number } {
  if (hits.size > 5000) for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
  const cur = hits.get(key);
  if (!cur || cur.resetAt <= now) {
    hits.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfterSeconds: 0 };
  }
  cur.count++;
  return { ok: cur.count <= limit, retryAfterSeconds: Math.ceil((cur.resetAt - now) / 1000) };
}

export const clientIp = (request: Request): string =>
  request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
  request.headers.get("x-real-ip") ||
  "unknown";

export const resetRateLimits = () => hits.clear();
