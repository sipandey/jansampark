import { z } from "zod";
import { briefPayload, sendPushToUsers } from "@/channels/push";
import { runComplianceCheck } from "@/core/compliance";
import { prepareDrafts } from "@/core/drafting/prepare";
import { renderRevision } from "@/core/rendering/service";
import { isIsoDate } from "@/lib/clock";
import { log } from "@/lib/log";
import type { JobContext, JobHandler } from "../runner";

const date = z.string().refine(isIsoDate);
const payloads = {
  daily_plan: z.object({ date }),
  prepare_drafts: z.object({ profileId: z.string().uuid(), date }),
  render_revision: z.object({ revisionId: z.string().uuid() }),
  compliance_check: z.object({ revisionId: z.string().uuid() }),
  send_brief: z.object({ profileId: z.string().uuid(), date }),
};

/** One handler per job type (docs/02). Payloads are validated; a bad payload fails the job, not the runner. */
export const handlers: Record<string, JobHandler> = {
  async daily_plan(job, ctx) {
    const { date } = payloads.daily_plan.parse(job.payload);
    const { data: profiles } = await ctx.db.from("profiles").select("id").eq("active", true);
    for (const p of profiles ?? []) {
      await ctx.enqueue({
        type: "prepare_drafts",
        key: `prepare:${p.id}:${date}`,
        payload: { profileId: p.id, date },
      });
    }
  },
  async prepare_drafts(job, ctx) {
    const { profileId, date } = payloads.prepare_drafts.parse(job.payload);
    await prepareDrafts(ctx, profileId, date);
  },
  async render_revision(job, ctx: JobContext) {
    const { revisionId } = payloads.render_revision.parse(job.payload);
    await renderRevision(ctx.db, revisionId, { assetsDir: ctx.assetsDir });
  },
  async compliance_check(job, ctx) {
    const { revisionId } = payloads.compliance_check.parse(job.payload);
    await runComplianceCheck(ctx, revisionId);
  },
  /** CH2: morning push to the profile's owner devices. Body is a count only, never caption text or names. */
  async send_brief(job, ctx) {
    const { profileId, date } = payloads.send_brief.parse(job.payload);
    const { count } = await ctx.db
      .from("posts")
      .select("id", { count: "exact", head: true })
      .eq("profile_id", profileId)
      .eq("local_date", date)
      .neq("status", "skipped");
    if (!count) return; // nothing to announce
    // TODO(owner: M6 WhatsApp): also send the WhatsApp brief notice from here.
    if (!ctx.push) {
      log.info("brief push skipped: push is not configured", { profileId });
      return;
    }
    const { data: owners } = await ctx.db
      .from("profile_members")
      .select("user_id")
      .eq("profile_id", profileId)
      .eq("role", "owner");
    const res = await sendPushToUsers(
      ctx.db,
      ctx.push,
      (owners ?? []).map((o) => o.user_id),
      briefPayload(count, date),
    );
    log.info("brief push sent", { profileId, ...res });
  },
};
