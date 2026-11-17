import type { Db } from "@/lib/db/service";
import type { Json } from "@/lib/db/types";
import { parseTemplate } from "@/core/rendering/spec";
import { ConflictError, StaleRevisionError } from "@/core/errors";
import { HttpError } from "@/lib/errors";
import type { Enqueue } from "@/jobs/queue";

type RevisionRow = import("@/lib/db/types").Database["public"]["Tables"]["revisions"]["Row"];

export interface RevisionChanges {
  caption?: string;
  headline?: string | null;
  photoId?: string | null;
  templateId?: string;
  labelAiGenerated?: boolean;
}

export interface CreateRevisionInput {
  postId: string;
  baseRevisionId: string;
  changes: RevisionChanges;
  source: "template" | "ai" | "user";
  userId?: string | null;
  aiMeta?: Record<string, unknown>;
}

/**
 * New revision on top of the current one (docs/04, docs/03 status rules).
 *  - 409 StaleRevisionError if `baseRevisionId` is not the post's current revision (compare-and-set).
 *  - FR6: if only the caption changed, copy the parent's poster files and render state: no render job and
 *    no image work at all. Any change to headline, photo, template or label means a render job.
 *  - The post goes back to `draft`: approval is per revision, never inherited.
 *  - Photos must be approved and belong to the post's profile (hard rule).
 */
export async function createRevision(
  deps: { db: Db; enqueue: Enqueue },
  input: CreateRevisionInput,
): Promise<RevisionRow> {
  const { db, enqueue } = deps;
  const { data: post } = await db
    .from("posts")
    .select("id, profile_id, current_revision_id")
    .eq("id", input.postId)
    .maybeSingle();
  if (!post) throw new HttpError(404, "not_found", "Post not found");
  if (post.current_revision_id !== input.baseRevisionId) throw new StaleRevisionError();
  const { data: base } = await db
    .from("revisions")
    .select("*")
    .eq("id", input.baseRevisionId)
    .single();
  if (!base) throw new StaleRevisionError();
  const c = input.changes;

  if (c.photoId) {
    const { data: photo } = await db
      .from("photos")
      .select("profile_id, status")
      .eq("id", c.photoId)
      .maybeSingle();
    if (!photo || photo.profile_id !== post.profile_id || photo.status !== "approved") {
      throw new ConflictError(
        "photo_not_approved",
        "Only approved photos of this profile can be used",
      );
    }
  }
  let templateId = base.template_id;
  let templateVersion = base.template_version;
  let labelFromTemplate: boolean | undefined;
  if (c.templateId && c.templateId !== base.template_id) {
    const { data: t } = await db
      .from("templates")
      .select("id, version, spec, active, background_ai_generated")
      .eq("id", c.templateId)
      .maybeSingle();
    if (
      !t ||
      !t.active ||
      !parseTemplate(t.spec).kinds.some((k) => k === "occasion" || k === "scene")
    ) {
      throw new ConflictError("template_not_allowed", "That template cannot be used");
    }
    templateId = t.id;
    templateVersion = t.version;
    // FR12: swapping to a template with AI-generated art inside the profile's election window needs the label.
    if (c.labelAiGenerated === undefined) {
      const { data: prof } = await db
        .from("profiles")
        .select("election_mode_from, election_mode_to")
        .eq("id", post.profile_id)
        .single();
      const { data: pr } = await db.from("posts").select("local_date").eq("id", post.id).single();
      const day = pr?.local_date ?? "";
      const inElection = Boolean(
        prof?.election_mode_from &&
        prof?.election_mode_to &&
        prof.election_mode_from <= day &&
        day <= prof.election_mode_to,
      );
      labelFromTemplate = inElection && t.background_ai_generated;
    }
  }

  const next = {
    headline: c.headline !== undefined ? c.headline : base.headline,
    caption: c.caption ?? base.caption,
    photo_id: c.photoId !== undefined ? c.photoId : base.photo_id,
    label_ai_generated: c.labelAiGenerated ?? labelFromTemplate ?? base.label_ai_generated,
    template_id: templateId,
    template_version: templateVersion,
  };
  const renderChanged =
    next.headline !== base.headline ||
    next.photo_id !== base.photo_id ||
    next.template_id !== base.template_id ||
    next.template_version !== base.template_version ||
    next.label_ai_generated !== base.label_ai_generated;
  const reuse = !renderChanged && base.render_status === "done" && base.poster_paths !== null;

  const { data: last } = await db
    .from("revisions")
    .select("n")
    .eq("post_id", input.postId)
    .order("n", { ascending: false })
    .limit(1)
    .single();
  const { data: created, error } = await db
    .from("revisions")
    .insert({
      post_id: input.postId,
      n: (last?.n ?? base.n) + 1,
      ...next,
      lang: base.lang,
      source: input.source,
      parent_revision_id: base.id,
      created_by: input.userId ?? null,
      // D-024: a generated scene stays with the post as long as the template does (a caption edit must not lose it).
      ai_meta: {
        ...(templateId === base.template_id &&
        (base.ai_meta as { background_path?: string } | null)?.background_path
          ? { background_path: (base.ai_meta as { background_path: string }).background_path }
          : {}),
        ...(input.aiMeta ?? {}),
      } as NonNullable<Json>,
      ...(reuse
        ? {
            poster_paths: base.poster_paths as NonNullable<Json>,
            render_status: "done",
            render_inputs_hash: base.render_inputs_hash,
          }
        : {}),
    })
    .select("*")
    .single();
  if (error?.code === "23505") throw new StaleRevisionError();
  if (error || !created) throw new Error(`createRevision: ${error?.message}`);

  // Compare-and-set the post onto the new revision, back to draft.
  const { data: moved, error: moveErr } = await db
    .from("posts")
    .update({ current_revision_id: created.id, status: "draft" })
    .eq("id", input.postId)
    .eq("current_revision_id", input.baseRevisionId)
    .select("id");
  if (moveErr || !moved?.length) {
    await db.from("revisions").delete().eq("id", created.id);
    if (moveErr) throw new Error(`createRevision: ${moveErr.message}`);
    throw new StaleRevisionError();
  }

  await enqueue({
    type: "compliance_check",
    key: `compliance:${created.id}`,
    payload: { revisionId: created.id },
  });
  if (!reuse)
    await enqueue({
      type: "render_revision",
      key: `render:${created.id}`,
      payload: { revisionId: created.id },
    });
  return created;
}
