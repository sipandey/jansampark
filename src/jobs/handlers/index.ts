import { copy } from "@/channels/whatsapp/copy";
import { profileLang, runWithLang, withProfileLang } from "@/channels/whatsapp/lang";
import { sendWa } from "@/channels/whatsapp/send";
import { buildOnDemandPost } from "@/core/custom";
import { buildRecap } from "@/core/recaps";
import { applyRequest, transcribeRequest } from "@/core/requests";
import { z } from "zod";
import { briefPayload, sendPushToUsers } from "@/channels/push";
import { notifyBriefWhatsApp } from "@/channels/whatsapp/brief";
import { processInbound } from "@/channels/whatsapp/inbound";
import { runComplianceCheck } from "@/core/compliance";
import { loadOrMakeCutout } from "@/core/photos/cutout/store";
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
  custom_post: z.object({
    profileId: z.string().uuid(),
    occasionId: z.string().uuid().nullish(),
    topic: z.string().max(400).nullish(),
    scene: z.boolean(),
    userId: z.string().uuid().nullish(),
    ref: z.string().min(1).max(200),
    notify: z.enum(["whatsapp"]).nullish(),
  }),
  build_recap: z.object({ recapId: z.string().uuid(), notify: z.enum(["whatsapp"]).nullish() }),
  transcribe: z.object({ requestId: z.string().uuid() }),
  apply_request: z.object({ requestId: z.string().uuid() }),
  tag_photo: z.object({ photoId: z.string().uuid() }),
  prepare_photo: z.object({ photoId: z.string().uuid() }),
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
        await withProfileLang(ctx.db, profileId, () =>
          notifyBriefWhatsApp({ ...ctx.wa!, clock: ctx.clock }, profile, date, count),
        );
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
  /** M8 (AC6): voice note -> transcript (audio deleted) -> AI2 apply. */
  async transcribe(job, ctx) {
    const { requestId } = payloads.transcribe.parse(job.payload);
    await transcribeRequest(ctx, requestId);
  },
  async apply_request(job, ctx) {
    const { requestId } = payloads.apply_request.parse(job.payload);
    await applyRequest(ctx, requestId);
  },
  /** D-024: a post or scene picture on demand (WhatsApp). Failures are explained to the owner, never silent. */
  async custom_post(job, ctx) {
    const p = payloads.custom_post.parse(job.payload);
    const lang = await profileLang(ctx.db, p.profileId);
    const res = await runWithLang(lang, () =>
      buildOnDemandPost(ctx, {
        profileId: p.profileId,
        occasionId: p.occasionId ?? null,
        topic: p.topic ?? null,
        scene: p.scene,
        userId: p.userId ?? null,
        ref: p.ref,
        notify: p.notify ?? null,
      }),
    );
    if (res.ok || p.notify !== "whatsapp" || !ctx.wa) return;
    const { data: profile } = await ctx.db
      .from("profiles")
      .select("id, whatsapp_e164")
      .eq("id", p.profileId)
      .single();
    if (!profile?.whatsapp_e164) return;
    const body = runWithLang(lang, () =>
      res.reason === "no_photo"
        ? copy.noPhotoForScene
        : res.reason === "budget"
          ? copy.sceneBudget
          : res.reason === "image_failed" || res.reason === "no_ai"
            ? copy.sceneFailed
            : copy.onDemandFailed,
    );
    await sendWa(
      { ...ctx.wa, clock: ctx.clock },
      {
        to: profile.whatsapp_e164,
        profileId: profile.id,
        purpose: "prompt",
        payload: { kind: "text", body },
      },
    );
  },
  /** M8 (FR10, AI3): pick 3-5 photos + caption + press note, create the recap post. */
  async build_recap(job, ctx) {
    const { recapId, notify } = payloads.build_recap.parse(job.payload);
    const { data: r } = await ctx.db
      .from("recaps")
      .select("profile_id")
      .eq("id", recapId)
      .maybeSingle();
    await withProfileLang(ctx.db, r?.profile_id, () => buildRecap(ctx, recapId, notify ?? null));
  },
  /** AI4: tag a photo for matching (FR9). */
  async tag_photo(job, ctx) {
    const { photoId } = payloads.tag_photo.parse(job.payload);
    await tagPhoto(ctx, photoId);
  },
  /** D-030: build and cache the person cutout once per photo, so posters do not wait for matting. */
  async prepare_photo(job, ctx) {
    const { photoId } = payloads.prepare_photo.parse(job.payload);
    const { data: photo } = await ctx.db
      .from("photos")
      .select("id, storage_path, status, sha256")
      .eq("id", photoId)
      .maybeSingle();
    if (!photo || photo.status === "retired" || photo.sha256.startsWith("pending-")) return;
    await loadOrMakeCutout(ctx.db, photo);
  },
  /** AI5: weekly, after pasted samples, or after edits. */
  async refresh_style(job, ctx) {
    const { profileId } = payloads.refresh_style.parse(job.payload);
    await refreshStyle(ctx, profileId);
  },
};
