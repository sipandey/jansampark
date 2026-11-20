import {
  interpretWithAi,
  INTERPRET_PROMPT_VERSION,
  type InterpretAction,
} from "@/ai/tasks/interpret";
import { buttonId } from "@/channels/whatsapp/commands";
import { copy } from "@/channels/whatsapp/copy";
import { pick, withProfileLang } from "@/channels/whatsapp/lang";
import { sendDraftCard } from "@/channels/whatsapp/cards";
import { sendWa } from "@/channels/whatsapp/send";
import { sendPushToUsers } from "@/channels/push";
import { StaleRevisionError } from "@/core/errors";
import { createRevision, type RevisionChanges } from "@/core/drafting/revisions";
import { parseTemplate } from "@/core/rendering/spec";
import { renderRevision } from "@/core/rendering/service";
import type { Db } from "@/lib/db/service";
import type { Json } from "@/lib/db/types";
import { HttpError } from "@/lib/errors";
import { log } from "@/lib/log";
import type { Enqueue } from "@/jobs/queue";
import type { JobContext } from "@/jobs/runner";

// M8 change requests (FR6, AC6): typed text or a voice note -> (transcribe) -> AI2 -> at most ONE new revision, shown for
// approval. Nothing is ever shared or approved by a request; a request creates a draft revision and nothing else.

export const MAX_AUDIO_BYTES = 2.5 * 1024 * 1024; // about two minutes of voice (docs/06: reject longer)
export const MAX_REQUEST_CHARS = 1000;
const nj = (v: unknown) => v as NonNullable<Json>;

export type RequestChannel = "pwa" | "whatsapp" | "console";

export async function createChangeRequest(
  db: Db,
  enqueue: Enqueue,
  input: {
    postId: string;
    baseRevisionId: string;
    channel: RequestChannel;
    text?: string | null;
    audioPath?: string | null;
    userId: string | null;
  },
): Promise<{ id: string }> {
  const text = input.text?.trim() || null;
  if (!text && !input.audioPath)
    throw new HttpError(400, "bad_request", "A request needs text or audio");
  if (text && text.length > MAX_REQUEST_CHARS)
    throw new HttpError(400, "bad_request", "That request is too long");
  const { data: post } = await db
    .from("posts")
    .select("id, current_revision_id")
    .eq("id", input.postId)
    .maybeSingle();
  if (!post) throw new HttpError(404, "not_found", "Post not found");
  if (post.current_revision_id !== input.baseRevisionId) throw new StaleRevisionError();

  const { data: req, error } = await db
    .from("change_requests")
    .insert({
      post_id: input.postId,
      base_revision_id: input.baseRevisionId,
      channel: input.channel,
      text,
      audio_path: input.audioPath ?? null,
      status: "queued",
      created_by: input.userId,
    })
    .select("id")
    .single();
  if (error || !req) throw new Error(`createChangeRequest: ${error?.message}`);
  if (input.audioPath)
    await enqueue({
      type: "transcribe",
      key: `transcribe:${req.id}`,
      payload: { requestId: req.id },
    });
  else
    await enqueue({
      type: "apply_request",
      key: `request:${req.id}`,
      payload: { requestId: req.id },
    });
  return req;
}

const mimeOf = (m: string | null | undefined, fallback: string) =>
  (m ?? fallback).split(";")[0]!.trim() || fallback;

type Notice =
  | { kind: "failed" | "stale" | "nothing" | "transcript" | "toolong" }
  | { kind: "clarify"; question: string }
  | { kind: "skip"; revisionId: string }
  | { kind: "revision"; revisionId: string; summary: string };

/** Tell the person who asked: WhatsApp (text / card / buttons) or, when they likely left the app, a count-only push. */
async function notifyInner(
  ctx: JobContext,
  req: {
    id: string;
    post_id: string;
    channel: string;
    created_by: string | null;
    created_at: string;
  },
  notice: Notice,
): Promise<void> {
  const { db } = ctx;
  const { data: post } = await db
    .from("posts")
    .select("id, profile_id, local_date, occasion_id, current_revision_id")
    .eq("id", req.post_id)
    .single();
  if (!post) return;
  if (req.channel === "whatsapp" && ctx.wa) {
    const wa = { ...ctx.wa, clock: ctx.clock };
    const { data: profile } = await db
      .from("profiles")
      .select("id, whatsapp_e164")
      .eq("id", post.profile_id)
      .single();
    const to = profile?.whatsapp_e164;
    if (!to) return;
    const text = (purpose: "prompt" | "stale", body: string) =>
      sendWa(wa, { to, profileId: profile.id, purpose, payload: { kind: "text", body } });
    if (notice.kind === "failed") await text("prompt", copy.requestFailed);
    else if (notice.kind === "nothing") await text("prompt", copy.nothingChanged);
    else if (notice.kind === "transcript") await text("prompt", copy.transcriptFailed);
    else if (notice.kind === "toolong") await text("prompt", copy.audioTooLong);
    else if (notice.kind === "clarify") await text("prompt", notice.question);
    else if (notice.kind === "stale") {
      await text("stale", copy.requestStale);
      await sendCurrentCard(ctx, wa, to, profile.id, post);
    } else if (notice.kind === "skip") {
      await sendWa(wa, {
        to,
        profileId: profile.id,
        purpose: "prompt",
        refRevisionId: notice.revisionId,
        payload: {
          kind: "buttons",
          body: copy.skipConfirm,
          buttons: [
            { id: buttonId("skip", notice.revisionId), title: copy.buttons.skipYes },
            { id: buttonId("keep", notice.revisionId), title: copy.buttons.keep },
          ],
        },
      });
    } else if (notice.kind === "revision") {
      if (notice.summary) await text("prompt", notice.summary);
      await sendCurrentCard(ctx, wa, to, profile.id, post);
    }
    return;
  }
  // PWA: the page itself polls the request; push only if the person probably navigated away (count-only payload).
  if (
    notice.kind === "revision" &&
    ctx.push &&
    req.created_by &&
    ctx.clock().getTime() - Date.parse(req.created_at) > 20_000
  ) {
    await sendPushToUsers(db, ctx.push, [req.created_by], {
      title: "जनसंपर्क",
      body: "आपके बदलाव के साथ नया ड्राफ़्ट तैयार है",
      url: `/app/post/${post.id}`,
      tag: `request-${req.id}`,
    });
  }
}

/** Tell the person who asked, in their profile's language. */
async function notify(...args: Parameters<typeof notifyInner>): Promise<void> {
  const [ctx, req] = args;
  const { data: post } = await ctx.db
    .from("posts")
    .select("profile_id")
    .eq("id", req.post_id)
    .maybeSingle();
  return withProfileLang(ctx.db, post?.profile_id, () => notifyInner(...args));
}

async function sendCurrentCard(
  ctx: JobContext,
  wa: NonNullable<JobContext["wa"]>,
  to: string,
  profileId: string,
  post: { current_revision_id: string | null; local_date: string; occasion_id: string | null },
) {
  if (!post.current_revision_id) return;
  const { data: rev } = await ctx.db
    .from("revisions")
    .select("id, post_id, headline, caption, render_status, poster_paths, ai_meta")
    .eq("id", post.current_revision_id)
    .single();
  if (!rev || rev.render_status !== "done") return;
  const { data: occ } = post.occasion_id
    ? await ctx.db.from("occasions").select("name_hi, name_en").eq("id", post.occasion_id).single()
    : { data: null };
  await sendDraftCard(
    { ...wa, clock: ctx.clock },
    {
      to,
      profileId,
      localDate: post.local_date,
      occasionName: pick(occ?.name_hi ?? "", occ?.name_en),
      revision: rev,
    },
  );
}

const finish = (
  db: Db,
  id: string,
  status: "applied" | "rejected" | "failed",
  interpretation: Record<string, unknown>,
  resultRevisionId?: string,
) =>
  db
    .from("change_requests")
    .update({
      status,
      interpretation: nj(interpretation),
      ...(resultRevisionId ? { result_revision_id: resultRevisionId } : {}),
    })
    .eq("id", id);

/** Download the voice note (storage for the PWA, Graph API for WhatsApp `wa:{mediaId}`), transcribe, delete the audio. */
export async function transcribeRequest(
  ctx: JobContext,
  requestId: string,
): Promise<"transcribed" | "skipped" | "failed"> {
  const { db, ai } = ctx;
  const { data: req } = await db
    .from("change_requests")
    .select("*")
    .eq("id", requestId)
    .maybeSingle();
  if (!req || req.status !== "queued" || !req.audio_path) return "skipped";
  const { data: post } = await db.from("posts").select("profile_id").eq("id", req.post_id).single();
  if (!post) return "skipped";
  const dropAudio = async () => {
    if (req.audio_path && !req.audio_path.startsWith("wa:"))
      await db.storage.from("audio").remove([req.audio_path]);
    await db.from("change_requests").update({ audio_path: null }).eq("id", requestId); // audio is deleted after transcription (docs/06)
  };
  const fail = async (reason: string, notice: Notice) => {
    await dropAudio();
    await finish(db, requestId, "failed", { reason });
    await notify(ctx, req, notice);
    return "failed" as const;
  };

  let data: Buffer;
  let mime = "audio/webm";
  if (req.audio_path.startsWith("wa:")) {
    if (!ctx.wa?.client) return fail("no_whatsapp", { kind: "failed" });
    const dl = await ctx.wa.client.downloadMedia(req.audio_path.slice(3));
    data = dl.data;
    mime = mimeOf(dl.mime, "audio/ogg");
  } else {
    const { data: file } = await db.storage.from("audio").download(req.audio_path);
    if (!file) return fail("audio_missing", { kind: "failed" });
    data = Buffer.from(await file.arrayBuffer());
    mime = mimeOf(
      file.type,
      req.audio_path.endsWith(".mp4") || req.audio_path.endsWith(".m4a")
        ? "audio/mp4"
        : "audio/webm",
    );
  }
  if (data.length > MAX_AUDIO_BYTES) return fail("too_long", { kind: "toolong" });
  if (!ai) return fail("no_ai", { kind: "failed" });

  const res = await ai.transcribe({
    profileId: post.profile_id,
    audio: { mime, base64: data.toString("base64") },
    durationHintSeconds: Math.ceil(data.length / 8000),
  });
  if (!res.ok) {
    if (res.reason === "error") throw new Error("transcription failed; will retry"); // transient: the job retries with backoff
    // "unavailable": the configured AI provider has no speech input (Claude) - the owner is asked to type instead.
    return fail(res.reason, { kind: "transcript" });
  }
  await db
    .from("change_requests")
    .update({
      text: res.text.slice(0, MAX_REQUEST_CHARS),
      interpretation: nj({ transcript_model: res.model }),
    })
    .eq("id", requestId);
  await dropAudio();
  await ctx.enqueue({ type: "apply_request", key: `request:${requestId}`, payload: { requestId } });
  return "transcribed";
}

const cpLen = (s: string) => [...s].length;

/** AI2: interpret the request, validate every action in code, create ONE new revision, render it, tell the person. */
export async function applyRequest(
  ctx: JobContext,
  requestId: string,
): Promise<"applied" | "rejected" | "failed" | "skipped"> {
  const { db, ai } = ctx;
  const { data: req } = await db
    .from("change_requests")
    .select("*")
    .eq("id", requestId)
    .maybeSingle();
  if (!req || req.status !== "queued") return "skipped"; // idempotent: a request is applied at most once
  const [{ data: post }, { data: base }] = await Promise.all([
    db.from("posts").select("*").eq("id", req.post_id).single(),
    db.from("revisions").select("*").eq("id", req.base_revision_id).single(),
  ]);
  if (!post || !base) return "skipped";
  const request = req.text?.trim();
  if (!request) {
    await finish(db, requestId, "failed", { reason: "empty" });
    return "failed";
  }

  if (post.current_revision_id !== req.base_revision_id) {
    await finish(db, requestId, "rejected", { reason: "stale" });
    await notify(ctx, req, { kind: "stale" });
    return "rejected";
  }
  if (!ai) {
    await finish(db, requestId, "failed", { reason: "no_ai" });
    await notify(ctx, req, { kind: "failed" });
    return "failed";
  }

  const [{ data: profile }, { data: occ }, { data: tplRows }, { data: photos }] = await Promise.all(
    [
      db
        .from("profiles")
        .select("id, style_profile, primary_lang")
        .eq("id", post.profile_id)
        .single(),
      post.occasion_id
        ? db.from("occasions").select("category, tone").eq("id", post.occasion_id).single()
        : Promise.resolve({ data: null }),
      db.from("templates").select("id, spec, active").eq("active", true),
      db
        .from("photos")
        .select("id, tags, quality")
        .eq("profile_id", post.profile_id)
        .eq("status", "approved")
        .order("quality", { ascending: false, nullsFirst: false })
        .limit(20),
    ],
  );
  const allowedTemplates = (tplRows ?? []).flatMap((t) => {
    try {
      const spec = parseTemplate(t.spec);
      const ok =
        spec.kinds.includes("occasion") &&
        (!occ || spec.categories.includes(occ.category as never));
      return ok ? [{ id: t.id, tone: spec.tone }] : [];
    } catch {
      return [];
    }
  });
  const approvedIds = new Set((photos ?? []).map((p) => p.id));
  const photoTags = (id: string | null) => (photos ?? []).find((p) => p.id === id)?.tags ?? null;
  const style = { ...((profile?.style_profile ?? {}) as Record<string, unknown>) };
  delete style.samples;

  const res = await interpretWithAi(ai, {
    profileId: post.profile_id,
    request,
    current: {
      headline: base.headline,
      caption: base.caption,
      lang: base.lang,
      templateId: base.template_id,
      photoTags: photoTags(base.photo_id),
    },
    style,
    tone: occ?.tone ?? "respectful",
    templates: allowedTemplates,
    photos: (photos ?? []).map((p) => ({ id: p.id, tags: p.tags })),
  });
  if (!res.ok) {
    if (res.reason === "error") throw new Error("ai interpretation failed; will retry");
    await finish(db, requestId, "failed", { reason: res.reason });
    await notify(ctx, req, { kind: "failed" });
    return "failed";
  }

  const { actions, summary_hi } = res.data;
  const meta = { actions, summary_hi, model: res.model, prompt_version: INTERPRET_PROMPT_VERSION };

  // clarify wins over everything: no revision, ask the question.
  const clarify = actions.find(
    (a): a is Extract<InterpretAction, { type: "clarify" }> => a.type === "clarify",
  );
  if (clarify) {
    await finish(db, requestId, "rejected", { ...meta, clarify: clarify.question });
    await notify(ctx, req, { kind: "clarify", question: clarify.question });
    return "rejected";
  }
  // skip_post needs an explicit confirmation ("पक्का छोड़ें?"): no revision, no status change here.
  if (actions.some((a) => a.type === "skip_post")) {
    await finish(db, requestId, "rejected", { ...meta, skip_requested: true });
    await notify(ctx, req, { kind: "skip", revisionId: base.id });
    return "rejected";
  }

  // Validate and merge the allowed actions into one set of changes.
  const changes: RevisionChanges = {};
  const applied: string[] = [];
  for (const a of actions) {
    if (a.type === "rewrite_caption") {
      const caption = a.caption.trim();
      const headline = a.headline?.trim();
      if (caption && cpLen(caption) <= 600 && (!headline || cpLen(headline) <= 40)) {
        changes.caption = caption;
        if (headline) changes.headline = headline;
        applied.push(a.type);
      }
    } else if (
      a.type === "swap_photo" &&
      approvedIds.has(a.photoId) &&
      a.photoId !== base.photo_id
    ) {
      changes.photoId = a.photoId; // approved and this profile's only (hard rule)
      applied.push(a.type);
    } else if (
      a.type === "swap_template" &&
      a.templateId !== base.template_id &&
      allowedTemplates.some((t) => t.id === a.templateId)
    ) {
      changes.templateId = a.templateId;
      applied.push(a.type);
    }
  }
  if (!applied.length) {
    await finish(db, requestId, "rejected", { ...meta, reason: "no_valid_actions" });
    await notify(ctx, req, { kind: "nothing" });
    return "rejected";
  }

  const revision = await createRevision(
    { db, enqueue: ctx.enqueue },
    {
      postId: post.id,
      baseRevisionId: base.id,
      changes,
      source: "ai",
      userId: req.created_by,
      aiMeta: {
        request_id: req.id,
        applied,
        summary_hi,
        models: [res.model],
        prompt_version: INTERPRET_PROMPT_VERSION,
        request_channel: req.channel,
      },
    },
  );
  await finish(db, requestId, "applied", { ...meta, applied }, revision.id); // recorded BEFORE rendering so a retry cannot apply twice
  try {
    await renderRevision(db, revision.id, { assetsDir: ctx.assetsDir }); // so the card / page shows the new poster at once
  } catch (e) {
    log.warn("render after request failed; the render job will retry", {
      err: e instanceof Error ? e.message.slice(0, 100) : "error",
    });
  }
  await notify(ctx, req, { kind: "revision", revisionId: revision.id, summary: summary_hi });
  return "applied";
}
