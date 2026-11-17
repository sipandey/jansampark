import { z } from "zod";
import { runComplianceCheck } from "@/core/compliance";
import { prepareDrafts } from "@/core/drafting/prepare";
import { renderRevision } from "@/core/rendering/service";
import { isIsoDate } from "@/lib/clock";
import type { JobContext, JobHandler } from "../runner";

const date = z.string().refine(isIsoDate);
const payloads = {
  daily_plan: z.object({ date }),
  prepare_drafts: z.object({ profileId: z.string().uuid(), date }),
  render_revision: z.object({ revisionId: z.string().uuid() }),
  compliance_check: z.object({ revisionId: z.string().uuid() }),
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
};
