import sharp from "sharp";
import type { Db } from "@/lib/db/service";
import type { Json } from "@/lib/db/types";
import { HttpError } from "@/lib/errors";
import { log } from "@/lib/log";
import { loadOrMakeCutout } from "@/core/photos/cutout/store";
import type { Cutout } from "@/core/photos/cutout";
import { renderInputsHash } from "./hash";
import { renderPoster, type RenderTexts } from "./poster";
import { formatsOf, parseTemplate, type FormatName } from "./spec";

// Render service: loads a revision's inputs, renders once per distinct input hash, stores the files and
// records the hash so identical inputs are never rendered again (FR6, docs/07).

export class RenderError extends HttpError {
  constructor(code: string, message: string) {
    super(409, code, message);
  }
}

export type PosterPaths = Partial<
  Record<FormatName | `${FormatName}_jpg` | "square_thumb", string>
>;

export interface RenderResult {
  status: "rendered" | "reused" | "reused_from_parent";
  hash: string;
  posterPaths: PosterPaths;
}

const compose = (...parts: (string | null | undefined)[]) =>
  parts.filter((p) => p && p.trim()).join(" – ");

export async function renderRevision(
  db: Db,
  revisionId: string,
  opts: { assetsDir?: string } = {},
): Promise<RenderResult> {
  const { data: rev } = await db.from("revisions").select("*").eq("id", revisionId).maybeSingle();
  if (!rev) throw new RenderError("revision_not_found", "Revision not found");
  const { data: post } = await db.from("posts").select("*").eq("id", rev.post_id).single();
  if (!post) throw new RenderError("post_not_found", "Post not found");
  const [{ data: profile }, { data: tplRow }] = await Promise.all([
    db.from("profiles").select("*").eq("id", post.profile_id).single(),
    db.from("templates").select("*").eq("id", rev.template_id).maybeSingle(),
  ]);
  if (!profile) throw new RenderError("profile_not_found", "Profile not found");
  if (!tplRow)
    throw new RenderError("template_not_found", `Template ${rev.template_id} is not synced`);
  const template = parseTemplate(tplRow.spec);
  if (tplRow.version !== rev.template_version) {
    log.warn("revision rendered with a newer template version", {
      revisionId,
      had: rev.template_version,
      now: tplRow.version,
    });
  }

  const lang = rev.lang;
  const occasionName = await (async () => {
    if (post.occasion_id) {
      const { data } = await db
        .from("occasions")
        .select("name_hi, name_en")
        .eq("id", post.occasion_id)
        .single();
      return (lang === "hi" ? data?.name_hi : data?.name_en) ?? "";
    }
    if (post.recap_id) {
      const { data } = await db.from("recaps").select("title").eq("id", post.recap_id).single();
      return data?.title ?? "";
    }
    return "";
  })();
  const texts: RenderTexts = {
    occasion: occasionName,
    headline: rev.headline ?? "",
    name: (lang === "hi" ? profile.name_hi : profile.name_en) ?? "",
    designation:
      lang === "hi"
        ? compose(profile.designation_hi, profile.constituency_hi)
        : compose(profile.designation_en, profile.constituency_en),
  };

  // D-024: a generated scene lives in the private assets bucket; its path is part of the render inputs.
  const backgroundPath =
    (rev.ai_meta as { background_path?: string } | null)?.background_path ?? null;
  const hash = renderInputsHash({
    backgroundPath,
    templateId: rev.template_id,
    templateVersion: rev.template_version,
    photoId: rev.photo_id,
    headline: rev.headline,
    occasionName,
    name: texts.name,
    designation: texts.designation,
    lang,
    aiLabel: rev.label_ai_generated,
  });
  const existing = rev.poster_paths as PosterPaths | null;

  // 1. Same inputs already rendered for this revision.
  if (rev.render_status === "done" && rev.render_inputs_hash === hash && existing) {
    return { status: "reused", hash, posterPaths: existing };
  }

  // 2. FR6: same inputs as the parent revision (e.g. caption-only edit) → reuse its files, no render.
  if (rev.parent_revision_id) {
    const { data: parent } = await db
      .from("revisions")
      .select("render_status, render_inputs_hash, poster_paths")
      .eq("id", rev.parent_revision_id)
      .single();
    if (
      parent?.render_status === "done" &&
      parent.render_inputs_hash === hash &&
      parent.poster_paths
    ) {
      await db
        .from("revisions")
        .update({
          poster_paths: parent.poster_paths,
          render_status: "done",
          render_inputs_hash: hash,
        })
        .eq("id", revisionId);
      return {
        status: "reused_from_parent",
        hash,
        posterPaths: parent.poster_paths as PosterPaths,
      };
    }
  }

  // 3. Render. Only an approved photo of this profile may appear in a poster (hard rule).
  let photo: Buffer | null = null;
  let cutout: Cutout | null = null;
  if (rev.photo_id) {
    const { data: p } = await db.from("photos").select("*").eq("id", rev.photo_id).single();
    if (!p || p.profile_id !== post.profile_id || p.status !== "approved") {
      throw new RenderError(
        "photo_not_approved",
        "Only approved photos of this profile can be used in a poster",
      );
    }
    const { data: file, error } = await db.storage.from("photos").download(p.storage_path);
    if (error || !file) throw new RenderError("photo_missing", "Photo file could not be read");
    photo = Buffer.from(await file.arrayBuffer());
    // D-030: person cutout + head box (cached per photo); null → the photo is framed as before.
    cutout = await loadOrMakeCutout(db, p, { bytes: photo });
  }

  let backgroundOverride: Buffer | null = null;
  if (backgroundPath) {
    if (!backgroundPath.startsWith(`generated/${post.profile_id}/`))
      throw new RenderError("background_not_allowed", "Background does not belong to this profile");
    const { data: file } = await db.storage.from("assets").download(backgroundPath);
    if (!file)
      throw new RenderError("background_missing", "Generated background could not be read");
    backgroundOverride = Buffer.from(await file.arrayBuffer());
  }

  try {
    const paths: PosterPaths = {};
    const truncated: string[] = [];
    for (const format of formatsOf(template)) {
      const out = await renderPoster({
        template,
        format,
        photo,
        texts,
        lang,
        flags: { electionAiLabel: rev.label_ai_generated },
        assetsDir: opts.assetsDir,
        backgroundOverride,
        cutout,
      });
      truncated.push(...out.truncated.map((t) => `${format}:${t}`));
      const base = `${post.profile_id}/${revisionId}/${format}`;
      for (const [ext, buf, type] of [
        ["png", out.png, "image/png"],
        ["jpg", out.jpeg, "image/jpeg"],
      ] as const) {
        const { error } = await db.storage
          .from("posters")
          .upload(`${base}.${ext}`, buf, { contentType: type, upsert: true });
        if (error) throw new Error(`upload ${format}.${ext}: ${error.message}`);
      }
      if (format === "square") {
        // List thumbnails (docs/08: <= 120 KB) so the brief and History stay light on slow networks.
        const thumb = await sharp(out.jpeg)
          .resize({ width: 360 })
          .jpeg({ quality: 72, mozjpeg: true })
          .toBuffer();
        const { error: thumbErr } = await db.storage
          .from("posters")
          .upload(`${base}_thumb.jpg`, thumb, { contentType: "image/jpeg", upsert: true });
        if (thumbErr) throw new Error(`upload ${format}_thumb: ${thumbErr.message}`);
        paths.square_thumb = `${base}_thumb.jpg`;
      }
      paths[format] = `${base}.png`;
      paths[`${format}_jpg`] = `${base}.jpg`;
    }
    const { error } = await db
      .from("revisions")
      .update({
        poster_paths: paths as Json as NonNullable<Json>,
        render_status: "done",
        render_inputs_hash: hash,
      })
      .eq("id", revisionId);
    if (error) throw new Error(error.message);
    await db.from("compliance_events").insert({
      revision_id: revisionId,
      event: "rendered",
      details: {
        template_id: rev.template_id,
        template_version: rev.template_version,
        hash,
        ai_label: rev.label_ai_generated,
        truncated,
      },
    });
    return { status: "rendered", hash, posterPaths: paths };
  } catch (e) {
    await db.from("revisions").update({ render_status: "failed" }).eq("id", revisionId);
    throw e;
  }
}
