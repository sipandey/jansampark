import { randomUUID } from "node:crypto";
import { customWithAi, CUSTOM_PROMPT_VERSION } from "@/ai/tasks/custom";
import { sendDraftCard } from "@/channels/whatsapp/cards";
import { copy } from "@/channels/whatsapp/copy";
import { pick } from "@/channels/whatsapp/lang";
import { sendWa } from "@/channels/whatsapp/send";
import { draftOccasionOnDemand } from "@/core/drafting/prepare";
import { choosePhoto } from "@/core/drafting/photos";
import { createRevision } from "@/core/drafting/revisions";
import { chooseTemplate } from "@/core/drafting/templates";
import { renderRevision } from "@/core/rendering/service";
import { istDate } from "@/lib/clock";
import type { Json } from "@/lib/db/types";
import { log } from "@/lib/log";
import type { JobContext } from "@/jobs/runner";

// D-024: posts and pictures on demand from WhatsApp. An occasion the owner picked (verified ones only) or a topic they
// typed, optionally with an AI-made SCENE: the image model paints background art only (no people, no faces, no text);
// the renderer then places the owner's real, approved profile photo, name and designation on top, unaltered.

export const SCENE_TEMPLATE = "scene-custom-01";
const nj = (v: unknown) => v as NonNullable<Json>;

export interface OnDemandInput {
  profileId: string;
  occasionId?: string | null;
  topic?: string | null;
  scene: boolean;
  userId: string | null;
  /** Unique per user request (the WhatsApp message id): a retried job never creates a second post. */
  ref: string;
  notify: "whatsapp" | null;
}

export type OnDemandOutcome =
  | { ok: true; postId: string; revisionId: string }
  | {
      ok: false;
      reason:
        | "no_photo"
        | "budget"
        | "image_failed"
        | "not_verified"
        | "not_found"
        | "no_template"
        | "no_ai";
    };

/**
 * Prompt for the image model (D-030 scene v2). It never carries a person's photo and always forbids people, faces
 * and text. It asks for a backdrop the leader's real cutout is composited into: a soft light source behind the
 * lower centre (where the head lands), depth of field like a stage or studio backdrop, decoration kept to the edges,
 * and calmer, darker bands at the top and bottom where the renderer puts the headline and the name band.
 */
export const SCENE_PROMPT_VERSION = "scene-v2";
export function scenePrompt(theme: string, tone: string): string {
  return [
    "Create a background illustration for a social-media greeting poster: a backdrop that a portrait photo of a person will later be placed in front of.",
    `Theme: ${theme.slice(0, 300)}.`,
    `Mood: ${tone}. Rich colours, festive decorative motifs, cinematic soft lighting.`,
    "Composition: a warm, soft glow of light just behind the lower centre of the frame, as if a stage light shines behind someone standing there;",
    "the lower centre itself stays open and softly out of focus (shallow depth of field) with no objects in it;",
    "decorative motifs toward the left and right edges and the upper corners; the top quarter and the bottom fifth are calmer and slightly darker so text can sit on them.",
    "STRICT: no people, no faces, no hands, no portraits, no silhouettes of people, no text, no letters, no numbers, no logos, no flags, no watermarks.",
  ].join(" ");
}

async function paintScene(ctx: JobContext, profileId: string, theme: string, tone: string) {
  if (!ctx.ai) return { ok: false as const, reason: "no_ai" as const };
  const res = await ctx.ai.generateImage({ profileId, prompt: scenePrompt(theme, tone) });
  if (!res.ok)
    return {
      ok: false as const,
      reason: res.reason === "budget" ? ("budget" as const) : ("image_failed" as const),
    };
  const path = `generated/${profileId}/${randomUUID()}.png`;
  const { error } = await ctx.db.storage
    .from("assets")
    .upload(path, res.png, { contentType: "image/png" });
  if (error) return { ok: false as const, reason: "image_failed" as const };
  return { ok: true as const, path, model: res.model };
}

async function pickPhoto(
  ctx: JobContext,
  profileId: string,
  preferredId: string | null,
  category: string,
) {
  const { data: photos } = await ctx.db
    .from("photos")
    .select("id, tags, quality, created_at")
    .eq("profile_id", profileId)
    .eq("status", "approved");
  const rows = photos ?? [];
  const preferred = rows.find((p) => p.id === preferredId);
  if (preferred) return preferred.id;
  return (
    choosePhoto(
      rows.map((p) => ({
        id: p.id,
        tags: (p.tags ?? {}) as Record<string, unknown>,
        quality: p.quality,
        created_at: p.created_at,
      })),
      category,
      new Map(),
    )?.id ?? null
  );
}

export async function buildOnDemandPost(
  ctx: JobContext,
  input: OnDemandInput,
): Promise<OnDemandOutcome> {
  const { db } = ctx;
  const { data: profile } = await db
    .from("profiles")
    .select("*")
    .eq("id", input.profileId)
    .single();
  if (!profile) return { ok: false, reason: "not_found" };
  const lang = profile.primary_lang === "en" ? "en" : "hi";
  const today = istDate(ctx.clock());
  const deps = { db, enqueue: ctx.enqueue, ai: ctx.ai, clock: ctx.clock, assetsDir: ctx.assetsDir };

  // A retried job finds the post it already made.
  const { data: prior } = await db
    .from("revisions")
    .select("id, post_id")
    .eq("ai_meta->>custom_ref", input.ref)
    .limit(1);
  const priorPost = prior?.[0]
    ? (await db.from("posts").select("id, profile_id").eq("id", prior[0].post_id).single()).data
    : null;
  if (priorPost && priorPost.profile_id === input.profileId) {
    const { data: cur } = await db
      .from("posts")
      .select("current_revision_id")
      .eq("id", priorPost.id)
      .single();
    return {
      ok: true,
      postId: priorPost.id,
      revisionId: cur?.current_revision_id ?? prior![0]!.id,
    };
  }

  let postId: string;
  let theme: string;
  let tone = "celebratory";
  let category = "local";

  if (input.occasionId) {
    const res = await draftOccasionOnDemand(deps, input.profileId, input.occasionId);
    if ("error" in res) return { ok: false, reason: res.error };
    postId = res.postId;
    const { data: o } = await db
      .from("occasions")
      .select("name_en, category, tone")
      .eq("id", input.occasionId)
      .single();
    theme = o?.name_en ?? "a festive occasion";
    tone = o?.tone ?? tone;
    category = o?.category ?? category;
  } else {
    const topic = (input.topic ?? "").trim();
    if (!topic) return { ok: false, reason: "not_found" };
    const name = (lang === "hi" ? profile.name_hi : profile.name_en) ?? "";
    const designation = (lang === "hi" ? profile.designation_hi : profile.designation_en) ?? "";
    const style = { ...((profile.style_profile ?? {}) as Record<string, unknown>) };
    delete style.samples;
    let headline = [...topic].slice(0, 40).join("");
    let caption = `${topic}\n\n— ${name}`.slice(0, 600);
    theme = topic;
    let via: "ai" | "template" = "template";
    if (ctx.ai) {
      const res = await customWithAi(ctx.ai, {
        profileId: profile.id,
        topic,
        lang,
        name,
        designation,
        style,
        tone,
      });
      if (!res.ok && res.reason === "error") throw new Error("custom post AI failed; will retry");
      if (res.ok) {
        headline = res.data.headline;
        caption = res.data.caption;
        theme = `${topic}. ${res.data.scene_prompt}`;
        via = "ai";
      }
    }
    const { data: tpls } = await db
      .from("templates")
      .select("id, version, spec, active, background_ai_generated")
      .eq("active", true);
    const tpl = chooseTemplate(
      tpls ?? [],
      { slug: "custom", category: "local", tone: "respectful" },
      `${profile.id}:${input.ref}`,
    );
    if (!tpl) return { ok: false, reason: "no_template" };
    const { data: post, error } = await db
      .from("posts")
      .insert({
        profile_id: profile.id,
        kind: "request",
        local_date: today,
        rank: 1,
        status: "draft",
      })
      .select("id")
      .single();
    if (error || !post) throw new Error(`custom post: ${error?.message}`);
    const photoId = await pickPhoto(ctx, profile.id, profile.profile_photo_id, category);
    const { data: rev, error: rErr } = await db
      .from("revisions")
      .insert({
        post_id: post.id,
        n: 1,
        headline,
        caption,
        lang,
        template_id: tpl.id,
        template_version: tpl.version,
        photo_id: photoId,
        source: via === "ai" ? "ai" : "template",
        ai_meta: nj({
          custom_ref: input.ref,
          topic,
          caption_via: via,
          prompt_version: CUSTOM_PROMPT_VERSION,
        }),
      })
      .select("id")
      .single();
    if (rErr || !rev) {
      await db.from("posts").delete().eq("id", post.id);
      throw new Error(`custom revision: ${rErr?.message}`);
    }
    await db.from("posts").update({ current_revision_id: rev.id }).eq("id", post.id);
    await ctx.enqueue({
      type: "compliance_check",
      key: `compliance:${rev.id}`,
      payload: { revisionId: rev.id },
    });
    postId = post.id;
  }

  const { data: post } = await db
    .from("posts")
    .select("current_revision_id")
    .eq("id", postId)
    .single();
  let revisionId = post!.current_revision_id!;

  if (input.scene) {
    const photoId = await pickPhoto(ctx, profile.id, profile.profile_photo_id, category);
    if (!photoId) return { ok: false, reason: "no_photo" }; // the real photo is the point of a scene poster
    const scene = await paintScene(ctx, profile.id, theme, tone);
    if (!scene.ok) return { ok: false, reason: scene.reason };
    const rev = await createRevision(
      { db, enqueue: ctx.enqueue },
      {
        postId,
        baseRevisionId: revisionId,
        changes: { templateId: SCENE_TEMPLATE, photoId },
        source: "ai",
        userId: input.userId,
        aiMeta: {
          custom_ref: input.ref,
          background_path: scene.path,
          image_model: scene.model,
          scene_theme: theme.slice(0, 300),
          scene_prompt_version: SCENE_PROMPT_VERSION,
        },
      },
    );
    revisionId = rev.id;
  }

  try {
    await renderRevision(db, revisionId, { assetsDir: ctx.assetsDir });
  } catch (e) {
    log.warn("on-demand render failed; the render job will retry", {
      err: e instanceof Error ? e.message.slice(0, 100) : "error",
    });
  }
  await notifyReady(ctx, profile.id, postId, revisionId, input.notify);
  return { ok: true, postId, revisionId };
}

export async function notifyReady(
  ctx: JobContext,
  profileId: string,
  postId: string,
  revisionId: string,
  notify: "whatsapp" | null,
) {
  if (notify !== "whatsapp" || !ctx.wa) return;
  const { db } = ctx;
  const { data: profile } = await db
    .from("profiles")
    .select("id, whatsapp_e164")
    .eq("id", profileId)
    .single();
  if (!profile?.whatsapp_e164) return;
  const wa = { ...ctx.wa, clock: ctx.clock };
  const { data: rev } = await db
    .from("revisions")
    .select("id, post_id, headline, caption, render_status, poster_paths, ai_meta")
    .eq("id", revisionId)
    .single();
  const { data: post } = await db
    .from("posts")
    .select("local_date, occasion_id")
    .eq("id", postId)
    .single();
  const { data: occ } = post?.occasion_id
    ? await db.from("occasions").select("name_hi, name_en").eq("id", post.occasion_id).single()
    : { data: null };
  if (rev && rev.render_status === "done" && post)
    await sendDraftCard(wa, {
      to: profile.whatsapp_e164,
      profileId,
      localDate: post.local_date,
      occasionName: pick(occ?.name_hi ?? "", occ?.name_en),
      revision: rev,
    });
  else
    await sendWa(wa, {
      to: profile.whatsapp_e164,
      profileId,
      purpose: "prompt",
      payload: { kind: "text", body: copy.postPreparing },
    });
}
