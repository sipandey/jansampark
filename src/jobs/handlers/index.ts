import { z } from "zod";
import { briefPayload, sendPushToUsers } from "@/channels/push";
import { notifyBriefWhatsApp } from "@/channels/whatsapp/brief";
import { copy } from "@/channels/whatsapp/copy";
import { processInbound } from "@/channels/whatsapp/inbound";
import { sendWa } from "@/channels/whatsapp/send";
import { runComplianceCheck } from "@/core/compliance";
import { tagPhoto } from "@/core/photos/tagging";
import { refreshStyle } from "@/core/profiles/style";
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
  wa_inbound: z.object({ wamid: z.string().min(1) }),
  apply_request: z.object({ requestId: z.string().uuid() }),
  tag_photo: z.object({ photoId: z.string().uuid() }),
  refresh_style: z.object({ profileId: z.string().uuid() }),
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
    // WhatsApp notice (template in push mode, cards in pull mode while the window is open).
    const { data: profile } = await ctx.db
      .from("profiles")
      .select("id, name_hi, whatsapp_e164")
      .eq("id", profileId)
      .single();
    if (ctx.wa && profile) {
      try {
        await notifyBriefWhatsApp({ ...ctx.wa, clock: ctx.clock }, profile, date, count);
      } catch (e) {
        log.warn("whatsapp brief failed; continuing with web push", {
          err: e instanceof Error ? e.message.slice(0, 100) : "error",
        });
      }
    }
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
  /** WhatsApp inbound message, idempotent by wamid (job key `wa_in:{wamid}`). */
  async wa_inbound(job, ctx) {
    const { wamid } = payloads.wa_inbound.parse(job.payload);
    if (!ctx.wa) {
      log.warn("wa_inbound ignored: WhatsApp is not configured");
      return;
    }
    await processInbound({ ...ctx.wa, clock: ctx.clock }, wamid);
  },
  /**
   * TODO(owner: M8): AI2 request interpretation lands in M8. Until then a request is marked rejected and the user is
   * told to edit the caption in the app (the card flow itself, including "what to change?", already works).
   */
  async apply_request(job, ctx) {
    const { requestId } = payloads.apply_request.parse(job.payload);
    const { data: req } = await ctx.db
      .from("change_requests")
      .select("id, post_id, channel, status")
      .eq("id", requestId)
      .maybeSingle();
    if (!req || req.status !== "queued") return;
    await ctx.db
      .from("change_requests")
      .update({ status: "rejected", interpretation: { unavailable: true } })
      .eq("id", requestId);
    if (req.channel === "whatsapp" && ctx.wa) {
      const { data: post } = await ctx.db
        .from("posts")
        .select("profile_id")
        .eq("id", req.post_id)
        .single();
      const { data: profile } = post
        ? await ctx.db
            .from("profiles")
            .select("id, whatsapp_e164")
            .eq("id", post.profile_id)
            .single()
        : { data: null };
      if (profile?.whatsapp_e164) {
        await sendWa(
          { ...ctx.wa, clock: ctx.clock },
          {
            to: profile.whatsapp_e164,
            profileId: profile.id,
            purpose: "prompt",
            payload: { kind: "text", body: copy.changeUnavailable },
          },
        );
      }
    }
  },
  /** AI4: tag a photo for matching (FR9). */
  async tag_photo(job, ctx) {
    const { photoId } = payloads.tag_photo.parse(job.payload);
    await tagPhoto(ctx, photoId);
  },
  /** AI5: weekly, after pasted samples, or after edits. */
  async refresh_style(job, ctx) {
    const { profileId } = payloads.refresh_style.parse(job.payload);
    await refreshStyle(ctx, profileId);
  },
};
