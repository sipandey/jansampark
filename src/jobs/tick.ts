import { log } from "@/lib/log";
import { handlers } from "./handlers";
import { runJobs, type JobContext, type JobHandler, type RunSummary } from "./runner";
import { dailyPlanDue } from "./schedule";

/** One cron tick: enqueue what is due by the IST clock (idempotent keys), then run ready jobs. */
export async function runTick(
  ctx: JobContext,
  opts: { budgetMs?: number; handlers?: Record<string, JobHandler>; keyPrefix?: string } = {},
): Promise<RunSummary & { planned: string | null }> {
  const now = ctx.clock();
  const date = dailyPlanDue(now);
  if (date) {
    const created = await ctx.enqueue({
      type: "daily_plan",
      key: `daily_plan:${date}`,
      payload: { date },
    });
    if (created) log.info("daily plan scheduled", { date });
  }
  const summary = await runJobs(ctx, opts.handlers ?? handlers, {
    budgetMs: opts.budgetMs,
    keyPrefix: opts.keyPrefix,
  });
  return { ...summary, planned: date };
}
