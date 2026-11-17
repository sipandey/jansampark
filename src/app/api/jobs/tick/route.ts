import { createHash, timingSafeEqual } from "node:crypto";
import { getConfig } from "@/lib/config";
import { handle, HttpError } from "@/lib/errors";
import { log } from "@/lib/log";
import { createJobContext } from "@/jobs/deps";
import { runTick } from "@/jobs/tick";

export const runtime = "nodejs";
export const maxDuration = 60; // docs/02: bounded jobs, split long work

const digest = (s: string) => createHash("sha256").update(s).digest();

// GET /api/jobs/tick — Vercel Cron, every minute. Header `Authorization: Bearer ${CRON_SECRET}`.
export async function GET(request: Request) {
  return handle(async () => {
    const secret = getConfig().CRON_SECRET;
    if (!secret) {
      log.error("tick refused: CRON_SECRET is not configured");
      throw new HttpError(401, "unauthorized", "Unauthorized");
    }
    const given = request.headers.get("authorization") ?? "";
    if (!timingSafeEqual(digest(given), digest(`Bearer ${secret}`)))
      throw new HttpError(401, "unauthorized", "Unauthorized");
    const summary = await runTick(createJobContext(), { budgetMs: 45_000 });
    return Response.json(summary);
  });
}
