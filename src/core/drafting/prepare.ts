import type { AiClient } from "@/ai/client";
import { rewriteWithAi } from "@/ai/tasks/caption";
import type { RankCandidate } from "@/ai/tasks/rank";
import { matchOccasions, LOOKAHEAD_DAYS } from "@/core/calendar/match";
import { findCandidates } from "@/core/calendar/candidates";
import type { Db } from "@/lib/db/service";
import type { Database, Json } from "@/lib/db/types";
import { addDays, type Clock } from "@/lib/clock";
import { log } from "@/lib/log";
import type { Enqueue } from "@/jobs/queue";
import { chooseVariant, fillTemplate, loadCaptionSet } from "./captions";
import { choosePhoto } from "./photos";
import { BRIEF_CAP, rankCandidates } from "./rank";
import { createRevision } from "./revisions";
import { chooseTemplate } from "./templates";

type Profile = Database["public"]["Tables"]["profiles"]["Row"];
type Occasion = Database["public"]["Tables"]["occasions"]["Row"];

export interface DraftDeps {
  db: Db;
  enqueue: Enqueue;
  /** null = no AI available (tests, missing key): everything falls back to deterministic paths. */
  ai: AiClient | null;
  clock?: Clock;
  assetsDir?: string;
}

export interface PrepareResult {
  created: number;
  skipped: number;
  held: number;
  revived: number;
  postIds: string[];
}

const nj = (v: unknown) => v as NonNullable<Json>;
const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/**
 * FR4: for one profile and one local (IST) date, create at most one draft per verified, matching occasion.
 * Idempotent: a rerun creates nothing new and makes no paid AI call when there is nothing new to draft.
 * AC4: only verified occasions are drafted (matcher + database guard); held ones are only counted.
 */
export async function prepareDrafts(
  deps: DraftDeps,
  profileId: string,
  localDate: string,
): Promise<PrepareResult> {
  const { db } = deps;
  const result: PrepareResult = { created: 0, skipped: 0, held: 0, revived: 0, postIds: [] };
  const { data: profile } = await db.from("profiles").select("*").eq("id", profileId).maybeSingle();
  if (!profile || !profile.active) return result;

  const matches = await findCandidates(db, profileId, localDate);
  result.held = await countHeld(db, profile, localDate);
  if (!matches.length) return result;

  // Existing posts decide what is new. A post skipped because its occasion was held/changed (not by the
  // user) is revived with a fresh revision once the occasion is verified again (D-016).
  const occIds = matches.map((m) => m.occasion.id);
  const { data: existing } = await db
    .from("posts")
    .select("id, occasion_id, status, current_revision_id")
    .eq("profile_id", profileId)
    .in("occasion_id", occIds);
  const byOcc = new Map((existing ?? []).map((p) => [p.occasion_id!, p]));
  const revivable = new Set<string>();
  const skippedPosts = (existing ?? []).filter(
    (p) => p.status === "skipped" && p.current_revision_id,
  );
  if (skippedPosts.length) {
    const { data: ev } = await db
      .from("compliance_events")
      .select("revision_id")
      .eq("event", "skipped_occasion_changed")
      .in(
        "revision_id",
        skippedPosts.map((p) => p.current_revision_id!),
      );
    const flagged = new Set((ev ?? []).map((e) => e.revision_id));
    for (const p of skippedPosts)
      if (flagged.has(p.current_revision_id!)) revivable.add(p.occasion_id!);
  }
  const todo = matches.filter((m) => !byOcc.has(m.occasion.id) || revivable.has(m.occasion.id));
  result.skipped = matches.length - todo.length;
  if (!todo.length) return result;

  // Rank (AI1 with fallback), keep included ones, cap the brief at 5 per day.
  const candidates: RankCandidate[] = todo.map((m) => ({
    id: m.occasion.id,
    name: m.occasion.name_en,
    category: m.occasion.category,
    scope_state_codes: m.occasion.scope_state_codes,
    scope_region_ids: m.occasion.scope_region_ids,
    tone: m.occasion.tone,
    days_until: daysBetween(localDate, m.occasion.observed_on),
  }));
  const { data: recent } = await db
    .from("posts")
    .select("kind, status")
    .eq("profile_id", profileId)
    .gte("created_at", new Date(Date.parse(localDate) - 30 * 86_400_000).toISOString());
  const ranking = await rankCandidates({
    ai: deps.ai,
    profileId,
    profile: {
      designation: profile.designation_en ?? "",
      constituency: profile.constituency_en ?? "",
      regions: profile.region_ids,
      languages: profile.caption_langs,
      categories: profile.occasion_categories,
    },
    candidates,
    recent: recent ?? [],
  });

  const activePerDay = new Map<string, number>();
  const { data: dayPosts } = await db
    .from("posts")
    .select("local_date")
    .eq("profile_id", profileId)
    .neq("status", "skipped")
    .gte("local_date", localDate)
    .lte("local_date", addDays(localDate, LOOKAHEAD_DAYS));
  for (const p of dayPosts ?? [])
    activePerDay.set(p.local_date, (activePerDay.get(p.local_date) ?? 0) + 1);

  const matchById = new Map(todo.map((m) => [m.occasion.id, m]));
  const [{ data: templateRows }, { data: photoRows }] = await Promise.all([
    db
      .from("templates")
      .select("id, version, spec, active, background_ai_generated")
      .eq("active", true),
    db
      .from("photos")
      .select("id, tags, quality, created_at")
      .eq("profile_id", profileId)
      .eq("status", "approved"),
  ]);
  const lastUsed = new Map<string, string>();
  if (photoRows?.length) {
    const { data: used } = await db
      .from("revisions")
      .select("photo_id, created_at")
      .in(
        "photo_id",
        photoRows.map((p) => p.id),
      )
      .order("created_at", { ascending: false });
    for (const u of used ?? [])
      if (u.photo_id && !lastUsed.has(u.photo_id)) lastUsed.set(u.photo_id, u.created_at);
  }

  for (const r of ranking.ranked) {
    if (!r.include) continue;
    const m = matchById.get(r.occasionId);
    if (!m) continue;
    const o = m.occasion;
    if ((activePerDay.get(o.observed_on) ?? 0) >= BRIEF_CAP) continue;

    const template = chooseTemplate(templateRows ?? [], o, `${profileId}:${o.id}`);
    if (!template) {
      log.warn("no template for occasion", { occasion: o.slug, category: o.category });
      result.skipped++;
      continue;
    }
    const photo = choosePhoto(
      (photoRows ?? []).map((p) => ({
        id: p.id,
        tags: (p.tags ?? {}) as Record<string, unknown>,
        quality: p.quality,
        created_at: p.created_at,
      })),
      o.category,
      lastUsed,
    );
    const text = await composeText(deps, profile, o);
    const electionMode = Boolean(
      profile.election_mode_from &&
      profile.election_mode_to &&
      profile.election_mode_from <= localDate &&
      localDate <= profile.election_mode_to,
    );
    const label = electionMode && template.backgroundAiGenerated;
    const aiMeta = {
      match: m.audit,
      rank: {
        score: r.score,
        via: r.via,
        reason: r.reason,
        source: ranking.source,
        fallback_reason: ranking.reason ?? null,
      },
      caption_variant: text.variantId,
      caption_key: text.key,
      caption_via: text.via,
      template: { id: template.id, version: template.version },
      photo_id: photo?.id ?? null,
      no_photo: photo === null,
    };

    const existingPost = byOcc.get(o.id);
    try {
      if (existingPost) {
        // Revive: a calendar hold skipped this post; the occasion is verified again.
        await db
          .from("posts")
          .update({ local_date: o.observed_on, rank: r.score })
          .eq("id", existingPost.id);
        await createRevision(deps, {
          postId: existingPost.id,
          baseRevisionId: existingPost.current_revision_id!,
          changes: {
            headline: text.headline,
            caption: text.caption,
            templateId: template.id,
            photoId: photo?.id ?? null,
            labelAiGenerated: label,
          },
          source: text.via === "ai" ? "ai" : "template",
          aiMeta: { ...aiMeta, revived: true },
        });
        result.revived++;
        result.postIds.push(existingPost.id);
      } else {
        const postId = await createPost(deps, profile, o, {
          rank: r.score,
          text,
          template,
          photoId: photo?.id ?? null,
          label,
          aiMeta,
        });
        if (!postId) {
          result.skipped++; // lost a race with another run (unique index, FR4)
          continue;
        }
        result.created++;
        result.postIds.push(postId);
      }
      activePerDay.set(o.observed_on, (activePerDay.get(o.observed_on) ?? 0) + 1);
    } catch (e) {
      log.error("draft creation failed", {
        occasion: o.slug,
        err: e instanceof Error ? e.message : "unknown",
      });
      throw e;
    }
  }
  return result;
}

interface ComposedText {
  headline: string;
  caption: string;
  variantId: string;
  key: string;
  via: "template" | "ai";
}

async function composeText(deps: DraftDeps, profile: Profile, o: Occasion): Promise<ComposedText> {
  const { db } = deps;
  const lang = profile.primary_lang;
  const set = loadCaptionSet(o.slug, o.category, lang, deps.assetsDir);

  // Variants this profile already used for the same occasion in the last 3 years.
  const since = `${Number(o.observed_on.slice(0, 4)) - 3}${o.observed_on.slice(4)}`;
  const { data: sameSlug } = await db
    .from("occasions")
    .select("id")
    .eq("slug", o.slug)
    .gte("observed_on", since);
  const used = new Set<string>();
  if (sameSlug?.length) {
    const { data: posts } = await db
      .from("posts")
      .select("id")
      .eq("profile_id", profile.id)
      .in(
        "occasion_id",
        sameSlug.map((x) => x.id),
      );
    if (posts?.length) {
      const { data: revs } = await db
        .from("revisions")
        .select("ai_meta")
        .in(
          "post_id",
          posts.map((p) => p.id),
        );
      for (const r of revs ?? []) {
        const v = (r.ai_meta as Record<string, unknown> | null)?.caption_variant;
        if (typeof v === "string") used.add(v);
      }
    }
  }
  const variant = chooseVariant(set.variants, used, `${profile.id}:${o.id}`);
  const name = lang === "hi" ? profile.name_hi : profile.name_en;
  const values = {
    name,
    designation: (lang === "hi" ? profile.designation_hi : profile.designation_en) ?? "",
    constituency: (lang === "hi" ? profile.constituency_hi : profile.constituency_en) ?? "",
    occasion: lang === "hi" ? o.name_hi : o.name_en,
  };
  const base = {
    headline: fillTemplate(variant.headline, values),
    caption: fillTemplate(variant.caption, values),
  };

  const style = (profile.style_profile ?? {}) as Record<string, unknown>;
  if (deps.ai && style.rewrite === true) {
    const res = await rewriteWithAi(deps.ai, {
      profileId: profile.id,
      base,
      style,
      facts: o.caption_facts,
      tone: o.tone,
      lang,
    });
    if (res.ok && res.data.lang === lang) {
      return {
        headline: res.data.headline,
        caption: res.data.caption,
        variantId: variant.id,
        key: set.key,
        via: "ai",
      };
    }
  }
  return { ...base, variantId: variant.id, key: set.key, via: "template" };
}

async function createPost(
  deps: DraftDeps,
  profile: Profile,
  o: Occasion,
  d: {
    rank: number;
    text: ComposedText;
    template: NonNullable<ReturnType<typeof chooseTemplate>>;
    photoId: string | null;
    label: boolean;
    aiMeta: Record<string, unknown>;
  },
): Promise<string | null> {
  const { db } = deps;
  const { data: post, error } = await db
    .from("posts")
    .insert({
      profile_id: profile.id,
      kind: "occasion",
      occasion_id: o.id,
      local_date: o.observed_on,
      rank: d.rank,
      status: "draft",
    })
    .select("id")
    .single();
  if (error?.code === "23505") return null;
  if (error || !post) throw new Error(`create post: ${error?.message}`);

  const { data: rev, error: revErr } = await db
    .from("revisions")
    .insert({
      post_id: post.id,
      n: 1,
      headline: d.text.headline,
      caption: d.text.caption,
      lang: profile.primary_lang,
      template_id: d.template.id,
      template_version: d.template.version,
      photo_id: d.photoId,
      source: d.text.via === "ai" ? "ai" : "template",
      label_ai_generated: d.label,
      ai_meta: nj(d.aiMeta),
    })
    .select("id")
    .single();
  if (revErr || !rev) {
    await db.from("posts").delete().eq("id", post.id); // compensate so a rerun can retry cleanly
    throw new Error(`create revision: ${revErr?.message}`);
  }
  const { error: linkErr } = await db
    .from("posts")
    .update({ current_revision_id: rev.id })
    .eq("id", post.id);
  if (linkErr) {
    await db.from("posts").delete().eq("id", post.id);
    throw new Error(`link revision: ${linkErr.message}`);
  }
  if (d.label) {
    await db.from("compliance_events").insert({
      revision_id: rev.id,
      event: "label_applied",
      details: nj({ reason: "election_mode", template: d.template.id }),
    });
  }
  await deps.enqueue({
    type: "render_revision",
    key: `render:${rev.id}`,
    payload: { revisionId: rev.id },
  });
  await deps.enqueue({
    type: "compliance_check",
    key: `compliance:${rev.id}`,
    payload: { revisionId: rev.id },
  });
  return post.id;
}

/** Held occasions that would otherwise have matched this profile (for the console's "Held" count). */
async function countHeld(db: Db, profile: Profile, localDate: string): Promise<number> {
  const { data: held } = await db
    .from("occasions")
    .select("*")
    .eq("status", "held")
    .gte("observed_on", localDate)
    .lte("observed_on", addDays(localDate, LOOKAHEAD_DAYS));
  if (!held?.length) return 0;
  const { data: regions } = await db
    .from("regions")
    .select("state_code")
    .in("id", profile.region_ids);
  const asVerified = held.map((h) => ({ ...h, status: "verified" as const }));
  return matchOccasions(
    {
      region_ids: profile.region_ids,
      state_codes: [...new Set((regions ?? []).map((r) => r.state_code))],
      occasion_categories: profile.occasion_categories,
    },
    asVerified,
    [],
    localDate,
  ).length;
}

/**
 * On demand (D-024): a draft for ONE verified occasion the owner picked, whatever its date. Returns the existing post
 * when there already is one (never a duplicate). Unverified occasions never produce drafts (FR2, AC4).
 */
export async function draftOccasionOnDemand(
  deps: DraftDeps,
  profileId: string,
  occasionId: string,
): Promise<
  { postId: string; created: boolean } | { error: "not_found" | "not_verified" | "no_template" }
> {
  const { db } = deps;
  const [{ data: profile }, { data: o }] = await Promise.all([
    db.from("profiles").select("*").eq("id", profileId).maybeSingle(),
    db.from("occasions").select("*").eq("id", occasionId).maybeSingle(),
  ]);
  if (!profile || !o) return { error: "not_found" };
  if (o.status !== "verified") return { error: "not_verified" };
  const { data: existing } = await db
    .from("posts")
    .select("id, status")
    .eq("profile_id", profileId)
    .eq("occasion_id", occasionId)
    .maybeSingle();
  if (existing && existing.status !== "skipped") return { postId: existing.id, created: false };
  if (existing) {
    await db.from("posts").update({ status: "draft" }).eq("id", existing.id); // the owner asked for it again
    return { postId: existing.id, created: false };
  }
  const [{ data: templateRows }, { data: photoRows }] = await Promise.all([
    db
      .from("templates")
      .select("id, version, spec, active, background_ai_generated")
      .eq("active", true),
    db
      .from("photos")
      .select("id, tags, quality, created_at")
      .eq("profile_id", profileId)
      .eq("status", "approved"),
  ]);
  const template = chooseTemplate(templateRows ?? [], o, `${profileId}:${o.id}`);
  if (!template) return { error: "no_template" };
  const preferred = (photoRows ?? []).find((p) => p.id === profile.profile_photo_id);
  const photo =
    preferred ??
    choosePhoto(
      (photoRows ?? []).map((p) => ({
        id: p.id,
        tags: (p.tags ?? {}) as Record<string, unknown>,
        quality: p.quality,
        created_at: p.created_at,
      })),
      o.category,
      new Map(),
    );
  const text = await composeText(deps, profile, o);
  const day = deps.clock ? deps.clock() : new Date();
  const local = o.observed_on;
  const electionMode = Boolean(
    profile.election_mode_from &&
    profile.election_mode_to &&
    profile.election_mode_from <= local &&
    local <= profile.election_mode_to,
  );
  void day;
  const postId = await createPost(deps, profile, o, {
    rank: 1,
    text,
    template,
    photoId: photo?.id ?? null,
    label: electionMode && template.backgroundAiGenerated,
    aiMeta: {
      on_demand: true,
      caption_variant: text.variantId,
      caption_key: text.key,
      caption_via: text.via,
      template: { id: template.id, version: template.version },
      photo_id: photo?.id ?? null,
    },
  });
  if (!postId) {
    const { data: again } = await db
      .from("posts")
      .select("id")
      .eq("profile_id", profileId)
      .eq("occasion_id", occasionId)
      .single();
    return { postId: again!.id, created: false };
  }
  return { postId, created: true };
}
