import sharp from "sharp";
import { recapWithAi, RECAP_PROMPT_VERSION } from "@/ai/tasks/recap";
import { copy } from "@/channels/whatsapp/copy";
import { sendDraftCard } from "@/channels/whatsapp/cards";
import { sendWa } from "@/channels/whatsapp/send";
import { thumbPath } from "@/core/photos/ingest";
import { renderRevision } from "@/core/rendering/service";
import { istDate } from "@/lib/clock";
import type { Db } from "@/lib/db/service";
import type { Json } from "@/lib/db/types";
import { HttpError } from "@/lib/errors";
import { log } from "@/lib/log";
import type { Enqueue } from "@/jobs/queue";
import type { JobContext } from "@/jobs/runner";

// FR10 / AI3: an event recap picks 3-5 photos, a cover, a caption and a press note. Only APPROVED photos of the profile
// ever reach a poster (hard rule); pending photos (for example from WhatsApp) make the recap wait until they are approved.

export const MIN_RECAP_PHOTOS = 3;
export const MAX_RECAP_PHOTOS = 30;
export const RECAP_TEMPLATE = "recap-cover-01";
const nj = (v: unknown) => v as NonNullable<Json>;

export async function createRecap(
  db: Db,
  enqueue: Enqueue,
  input: {
    profileId: string;
    photoIds: string[];
    title?: string | null;
    userId: string | null;
    notify?: "whatsapp" | null;
  },
): Promise<{ id: string }> {
  const ids = [...new Set(input.photoIds)];
  if (ids.length < MIN_RECAP_PHOTOS || ids.length > MAX_RECAP_PHOTOS)
    throw new HttpError(
      400,
      "bad_request",
      `Choose ${MIN_RECAP_PHOTOS} to ${MAX_RECAP_PHOTOS} photos`,
    );
  const { data: photos } = await db
    .from("photos")
    .select("id, status")
    .eq("profile_id", input.profileId)
    .in("id", ids);
  if ((photos ?? []).length !== ids.length || (photos ?? []).some((p) => p.status === "retired"))
    throw new HttpError(400, "bad_request", "Some photos are not available for this profile");
  const { data: recap, error } = await db
    .from("recaps")
    .insert({
      profile_id: input.profileId,
      title: input.title?.trim() || null,
      photo_ids: ids,
      status: "queued",
      created_by: input.userId,
    })
    .select("id")
    .single();
  if (error || !recap) throw new Error(`createRecap: ${error?.message}`);
  await enqueue({
    type: "build_recap",
    key: `recap:${recap.id}`,
    payload: { recapId: recap.id, notify: input.notify ?? null },
  });
  return recap;
}

const pad = (b: Buffer) =>
  sharp(b)
    .rotate()
    .resize({ width: 512, height: 512, fit: "inside" })
    .jpeg({ quality: 70 })
    .toBuffer();

/** Deterministic fallback when AI is unavailable or over budget: best quality first, a plain caption. */
function fallbackPick(photos: { id: string; quality: number | null }[]) {
  const sorted = [...photos].sort((a, b) => (b.quality ?? 0) - (a.quality ?? 0));
  const selected = sorted
    .slice(0, Math.min(5, Math.max(MIN_RECAP_PHOTOS, Math.min(5, sorted.length))))
    .map((p) => p.id);
  return { selected, cover: selected[0]!, caption: "", press_note: "" };
}

export async function buildRecap(
  ctx: JobContext,
  recapId: string,
  notify: "whatsapp" | null = null,
): Promise<"built" | "waiting" | "skipped"> {
  const { db, ai } = ctx;
  const { data: recap } = await db.from("recaps").select("*").eq("id", recapId).maybeSingle();
  if (!recap || recap.status === "ready" || recap.status === "failed") return "skipped";
  const { data: existing } = await db
    .from("posts")
    .select("id")
    .eq("recap_id", recapId)
    .maybeSingle();
  if (existing) return "skipped"; // idempotent

  const { data: profile } = await db
    .from("profiles")
    .select("*")
    .eq("id", recap.profile_id)
    .single();
  if (!profile) return "skipped";
  const { data: photos } = await db
    .from("photos")
    .select("id, storage_path, status, quality, tags")
    .in("id", recap.photo_ids)
    .eq("profile_id", recap.profile_id)
    .eq("status", "approved"); // hard rule: only approved photos
  const usable = photos ?? [];
  if (usable.length < MIN_RECAP_PHOTOS) {
    await db.from("recaps").update({ status: "waiting_photos" }).eq("id", recapId);
    if (notify === "whatsapp" && ctx.wa && profile.whatsapp_e164)
      await sendWa(
        { ...ctx.wa, clock: ctx.clock },
        {
          to: profile.whatsapp_e164,
          profileId: profile.id,
          purpose: "prompt",
          payload: { kind: "text", body: copy.recapWaiting },
        },
      );
    return "waiting";
  }

  const offered = new Map(usable.map((p) => [p.id, p]));
  let pick = fallbackPick(usable);
  let model: string | null = null;
  if (ai) {
    const thumbs: { id: string; base64: string; tags: unknown }[] = [];
    for (const p of usable) {
      let { data: file } = await db.storage.from("photos").download(thumbPath(p.storage_path));
      if (!file) file = (await db.storage.from("photos").download(p.storage_path)).data;
      if (!file) continue;
      thumbs.push({
        id: p.id,
        base64: (await pad(Buffer.from(await file.arrayBuffer()))).toString("base64"),
        tags: p.tags,
      });
    }
    const res = await recapWithAi(ai, {
      profileId: recap.profile_id,
      title: recap.title,
      lang: profile.primary_lang === "en" ? "en" : "hi",
      profile: {
        designation: profile.designation_hi ?? profile.designation_en ?? "",
        constituency: profile.constituency_hi ?? profile.constituency_en ?? "",
      },
      photos: thumbs,
    });
    if (!res.ok && res.reason === "error") throw new Error("recap AI failed; will retry");
    if (res.ok) {
      // Code validates: only offered ids, unique, 3-5, cover among selected; top up from quality when the model gave too few.
      const sel = [...new Set(res.data.selected.filter((id) => offered.has(id)))].slice(0, 5);
      for (const p of [...usable].sort((a, b) => (b.quality ?? 0) - (a.quality ?? 0))) {
        if (sel.length >= MIN_RECAP_PHOTOS) break;
        if (!sel.includes(p.id)) sel.push(p.id);
      }
      pick = {
        selected: sel,
        cover: sel.includes(res.data.cover) ? res.data.cover : sel[0]!,
        caption: res.data.caption,
        press_note: res.data.press_note,
      };
      model = res.model;
    }
  }

  const lang = profile.primary_lang === "en" ? "en" : "hi";
  const title = recap.title ?? (lang === "hi" ? "कार्यक्रम की झलकियाँ" : "Event highlights");
  const name = (lang === "hi" ? profile.name_hi : profile.name_en) ?? "";
  const caption = pick.caption || `${title}\n\n— ${name}`;
  const { data: tpl } = await db
    .from("templates")
    .select("id, version, active")
    .eq("id", RECAP_TEMPLATE)
    .maybeSingle();
  if (!tpl || !tpl.active) throw new Error("recap template is not available");

  const { data: post, error: pErr } = await db
    .from("posts")
    .insert({
      profile_id: profile.id,
      kind: "recap",
      recap_id: recapId,
      local_date: istDate(ctx.clock()),
      rank: 1,
      status: "draft",
    })
    .select("id")
    .single();
  if (pErr || !post) throw new Error(`recap post: ${pErr?.message}`);
  const { data: rev, error: rErr } = await db
    .from("revisions")
    .insert({
      post_id: post.id,
      n: 1,
      headline: title.slice(0, 40),
      caption: caption.slice(0, 600),
      lang,
      template_id: tpl.id,
      template_version: tpl.version,
      photo_id: pick.cover,
      source: model ? "ai" : "template",
      ai_meta: nj({
        recap_id: recapId,
        selected: pick.selected,
        model,
        prompt_version: RECAP_PROMPT_VERSION,
      }),
    })
    .select("id")
    .single();
  if (rErr || !rev) {
    await db.from("posts").delete().eq("id", post.id);
    throw new Error(`recap revision: ${rErr?.message}`);
  }
  await db.from("posts").update({ current_revision_id: rev.id }).eq("id", post.id);
  await db
    .from("recaps")
    .update({
      status: "ready",
      selected_photo_ids: pick.selected,
      press_note: pick.press_note || null,
    })
    .eq("id", recapId);
  await ctx.enqueue({
    type: "compliance_check",
    key: `compliance:${rev.id}`,
    payload: { revisionId: rev.id },
  });
  await ctx.enqueue({
    type: "render_revision",
    key: `render:${rev.id}`,
    payload: { revisionId: rev.id },
  });

  if (notify === "whatsapp" && ctx.wa && profile.whatsapp_e164) {
    try {
      await renderRevision(db, rev.id, { assetsDir: ctx.assetsDir });
      const wa = { ...ctx.wa, clock: ctx.clock };
      await sendWa(wa, {
        to: profile.whatsapp_e164,
        profileId: profile.id,
        purpose: "prompt",
        payload: { kind: "text", body: copy.recapReady },
      });
      const { data: r } = await db
        .from("revisions")
        .select("id, post_id, headline, caption, render_status, poster_paths, ai_meta")
        .eq("id", rev.id)
        .single();
      if (r)
        await sendDraftCard(wa, {
          to: profile.whatsapp_e164,
          profileId: profile.id,
          localDate: istDate(ctx.clock()),
          occasionName: title,
          revision: r,
        });
    } catch (e) {
      log.warn("recap card not sent", {
        err: e instanceof Error ? e.message.slice(0, 100) : "error",
      });
    }
  }
  return "built";
}

/** Tick helper: a recap that waited for photo approval is retried once enough of its photos are approved. */
export async function retryWaitingRecaps(db: Db, enqueue: Enqueue): Promise<number> {
  const { data } = await db.from("recaps").select("id, photo_ids").eq("status", "waiting_photos");
  let n = 0;
  for (const r of data ?? []) {
    const { count } = await db
      .from("photos")
      .select("id", { count: "exact", head: true })
      .in("id", r.photo_ids)
      .eq("status", "approved");
    if ((count ?? 0) >= MIN_RECAP_PHOTOS) {
      await db.from("recaps").update({ status: "queued" }).eq("id", r.id);
      if (
        await enqueue({
          type: "build_recap",
          key: `recap:${r.id}:retry:${count}`,
          payload: { recapId: r.id, notify: null },
        })
      )
        n++;
    }
  }
  return n;
}
