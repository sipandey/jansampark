import { finalizeIdleRecaps } from "@/channels/whatsapp/machine";
import { log } from "@/lib/log";
import { handlers } from "./handlers";
import { runJobs, type JobContext, type JobHandler, type RunSummary } from "./runner";
import { istDate } from "@/lib/clock";
import { briefsDue, dailyPlanDue } from "./schedule";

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
  await scheduleBriefs(ctx);
  if (ctx.wa) await finalizeIdleRecaps({ ...ctx.wa, clock: ctx.clock });
  const summary = await runJobs(ctx, opts.handlers ?? handlers, {
    budgetMs: opts.budgetMs,
    keyPrefix: opts.keyPrefix,
  });
  return { ...summary, planned: date };
}

/**
 * send_brief at each profile's brief_time (IST), once per day, and only when drafts exist (docs/02). A profile whose
 * drafts appear later in the day is picked up by a later tick.
 */
async function scheduleBriefs(ctx: JobContext): Promise<void> {
  const now = ctx.clock();
  const date = istDate(now);
  const { data: profiles } = await ctx.db
    .from("profiles")
    .select("id, brief_time")
    .eq("active", true);
  const due = briefsDue(now, profiles ?? []);
  if (!due.length) return;
  const { data: posts } = await ctx.db
    .from("posts")
    .select("profile_id")
    .in("profile_id", due)
    .eq("local_date", date)
    .neq("status", "skipped");
  for (const profileId of new Set((posts ?? []).map((p) => p.profile_id))) {
    await ctx.enqueue({
      type: "send_brief",
      key: `brief:${profileId}:${date}`,
      payload: { profileId, date },
    });
  }
}
