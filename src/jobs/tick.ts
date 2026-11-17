import { finalizeIdleRecaps } from "@/channels/whatsapp/machine";
import { cleanupAbandonedSlots } from "@/core/photos/ingest";
import { retryWaitingRecaps } from "@/core/recaps";
import { log } from "@/lib/log";
import { handlers } from "./handlers";
import { runJobs, type JobContext, type JobHandler, type RunSummary } from "./runner";
import { istDate } from "@/lib/clock";
import { briefsDue, dailyPlanDue, isoWeekKey, istWeekday } from "./schedule";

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
  await scheduleStyle(ctx);
  await retryWaitingRecaps(ctx.db, ctx.enqueue);
  if (now.getUTCMinutes() === 0) await cleanupAbandonedSlots(ctx.db, now).catch(() => 0); // hourly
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

/** AI5 (docs/06): refresh the learned writing style weekly (Mondays, IST). The job skips profiles with nothing to learn from. */
async function scheduleStyle(ctx: JobContext): Promise<void> {
  const now = ctx.clock();
  if (istWeekday(now) !== 1) return;
  const week = isoWeekKey(now);
  const { data: profiles } = await ctx.db.from("profiles").select("id").eq("active", true);
  for (const p of profiles ?? [])
    await ctx.enqueue({
      type: "refresh_style",
      key: `style:${p.id}:${week}`,
      payload: { profileId: p.id },
    });
}
