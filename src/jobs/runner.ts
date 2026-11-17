import type { AiClient } from "@/ai/client";
import type { Db } from "@/lib/db/service";
import type { Database } from "@/lib/db/types";
import { systemClock, type Clock } from "@/lib/clock";
import { log } from "@/lib/log";
import type { PushSender } from "@/channels/push";
import type { WaDeps } from "@/channels/whatsapp/deps";
import { enqueueJob, type Enqueue } from "./queue";

export type JobRow = Database["public"]["Tables"]["jobs"]["Row"];

export interface JobContext {
  db: Db;
  enqueue: Enqueue;
  ai: AiClient | null;
  clock: Clock;
  assetsDir?: string;
  /** Web Push sender; null when VAPID keys are not configured. */
  push?: PushSender | null;
  /** WhatsApp dependencies; null/undefined when WhatsApp is not configured. */
  wa?: WaDeps | null;
}
export type JobHandler = (job: JobRow, ctx: JobContext) => Promise<void>;

/** docs/02: retries at 1 m, 5 m, 25 m, 2 h, then failed after 5 attempts (visible in admin). */
export const BACKOFF_MINUTES = [1, 5, 25, 120] as const;
export const MAX_ATTEMPTS = 5;

/** Delay before the next attempt, given how many attempts have been made (1-based). */
export const retryDelayMinutes = (attempts: number): number =>
  BACKOFF_MINUTES[Math.min(Math.max(attempts, 1), BACKOFF_MINUTES.length) - 1]!;

export const makeContext = (
  db: Db,
  ai: AiClient | null,
  opts: { clock?: Clock; assetsDir?: string; push?: PushSender | null; wa?: WaDeps | null } = {},
): JobContext => ({
  db,
  ai,
  clock: opts.clock ?? systemClock,
  assetsDir: opts.assetsDir,
  push: opts.push ?? null,
  wa: opts.wa ?? null,
  enqueue: (job) => enqueueJob(db, job),
});

export interface RunSummary {
  claimed: number;
  done: number;
  retried: number;
  failed: number;
}

const short = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 500);

async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: NodeJS.Timeout;
  const timeout = new Promise<never>(
    (_, rej) => (t = setTimeout(() => rej(new Error(`job timed out after ${ms} ms`)), ms)),
  );
  try {
    return await Promise.race([p, timeout]);
  } finally {
    clearTimeout(t!);
  }
}

/** Claim and run ready jobs (FOR UPDATE SKIP LOCKED in claim_jobs) until empty or the time budget ends. */
export async function runJobs(
  ctx: JobContext,
  handlers: Record<string, JobHandler>,
  opts: { limit?: number; budgetMs?: number; jobTimeoutMs?: number; keyPrefix?: string } = {},
): Promise<RunSummary> {
  const summary: RunSummary = { claimed: 0, done: 0, retried: 0, failed: 0 };
  const started = Date.now();
  const budget = opts.budgetMs ?? 240_000;

  while (Date.now() - started < budget) {
    const { data: jobs, error } = await ctx.db.rpc("claim_jobs", {
      p_limit: opts.limit ?? 5,
      p_now: ctx.clock().toISOString(),
      p_key_prefix: opts.keyPrefix,
    });
    if (error) throw new Error(`claim_jobs: ${error.message}`);
    if (!jobs?.length) break;
    summary.claimed += jobs.length;

    for (const job of jobs) {
      const jlog = log.child({
        jobId: job.id,
        jobType: job.type,
        key: job.key,
        attempt: job.attempts,
      });
      try {
        const handler = handlers[job.type];
        if (!handler) throw new Error(`no handler for job type ${job.type}`);
        await withTimeout(handler(job, ctx), opts.jobTimeoutMs ?? 60_000);
        await ctx.db
          .from("jobs")
          .update({
            status: "done",
            finished_at: ctx.clock().toISOString(),
            locked_at: null,
            last_error: null,
          })
          .eq("id", job.id)
          .eq("status", "running");
        summary.done++;
        jlog.info("job done");
      } catch (e) {
        const exhausted = job.attempts >= MAX_ATTEMPTS;
        const delay =
          BACKOFF_MINUTES[Math.min(job.attempts, BACKOFF_MINUTES.length) - 1] ??
          BACKOFF_MINUTES.at(-1)!;
        await ctx.db
          .from("jobs")
          .update(
            exhausted
              ? {
                  status: "failed",
                  finished_at: ctx.clock().toISOString(),
                  locked_at: null,
                  last_error: short(e),
                }
              : {
                  status: "retry",
                  run_after: new Date(ctx.clock().getTime() + delay * 60_000).toISOString(),
                  locked_at: null,
                  last_error: short(e),
                },
          )
          .eq("id", job.id)
          .eq("status", "running");
        if (exhausted) summary.failed++;
        else summary.retried++;
        jlog.warn(exhausted ? "job failed permanently" : "job will retry", {
          err: short(e),
          delayMin: exhausted ? null : delay,
        });
      }
    }
  }
  return summary;
}
