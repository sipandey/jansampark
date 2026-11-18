import { randomUUID } from "node:crypto";
import { buildBrief } from "@/core/brief";
import { recordExport } from "@/core/exports";
import type { Json } from "@/lib/db/types";
import { truncate, BODY_MAX } from "./client";
import { buttonId } from "./commands";
import { copy } from "./copy";
import { pick } from "./lang";
import type { WaDeps } from "./deps";
import { sendWa, type SendResult } from "./send";

const MEDIA_TTL_MS = 25 * 86_400_000; // Meta keeps uploaded media for 30 days

interface RevisionLike {
  id: string;
  post_id: string;
  headline: string | null;
  caption: string;
  render_status: string;
  poster_paths: unknown;
  ai_meta: unknown;
}

/** Uploads the poster to WhatsApp (cached on the revision, ~25 days) and returns the media id; null if not rendered. */
export async function mediaIdFor(
  deps: WaDeps,
  rev: RevisionLike,
  which: "square" | "story",
): Promise<string | null> {
  if (!deps.client || rev.render_status !== "done") return null;
  const meta = (rev.ai_meta ?? {}) as Record<string, unknown> & {
    wa_media?: Record<string, { id: string; at: string }>;
  };
  const cached = meta.wa_media?.[which];
  if (cached && deps.clock().getTime() - Date.parse(cached.at) < MEDIA_TTL_MS) return cached.id;

  const paths = (rev.poster_paths ?? {}) as Record<string, string>;
  const path = paths[`${which}_jpg`] ?? paths[which];
  if (!path) return null;
  const { data: file } = await deps.db.storage.from("posters").download(path);
  if (!file) return null;
  const id = await deps.client.uploadMedia(
    Buffer.from(await file.arrayBuffer()),
    "image/jpeg",
    `${which}.jpg`,
  );
  const next = {
    ...meta,
    wa_media: { ...(meta.wa_media ?? {}), [which]: { id, at: deps.clock().toISOString() } },
  };
  await deps.db
    .from("revisions")
    .update({ ai_meta: next as unknown as NonNullable<Json> })
    .eq("id", rev.id);
  return id;
}

export interface CardTarget {
  to: string;
  profileId: string;
  localDate: string;
  occasionName: string;
  revision: RevisionLike;
}

/** docs/05 draft_card: image header, headline + caption, footer = occasion + date, three reply buttons. */
export async function sendDraftCard(deps: WaDeps, t: CardTarget): Promise<SendResult> {
  const mediaId = await mediaIdFor(deps, t.revision, "square");
  const body = truncate(
    [t.revision.headline, t.revision.caption].filter(Boolean).join("\n\n"),
    BODY_MAX,
  );
  return sendWa(deps, {
    to: t.to,
    profileId: t.profileId,
    purpose: "draft_card",
    refRevisionId: t.revision.id,
    payload: {
      kind: "buttons",
      ...(mediaId ? { header: { mediaId } } : {}),
      body,
      footer: `${t.occasionName} · ${t.localDate}`,
      buttons: [
        { id: buttonId("appr", t.revision.id), title: copy.buttons.approve },
        { id: buttonId("chg", t.revision.id), title: copy.buttons.change },
        { id: buttonId("skip", t.revision.id), title: copy.buttons.skip },
      ],
    },
  });
}

/** After approval: the final poster as an image with the full caption (forwardable), then the story version. */
export async function sendFinalPoster(
  deps: WaDeps,
  t: {
    to: string;
    profileId: string;
    userId: string | null;
    postId: string;
    revision: RevisionLike;
  },
): Promise<void> {
  const square = await mediaIdFor(deps, t.revision, "square");
  if (square) {
    await sendWa(deps, {
      to: t.to,
      profileId: t.profileId,
      purpose: "final_poster",
      refRevisionId: t.revision.id,
      payload: { kind: "image", mediaId: square, caption: t.revision.caption },
    });
    const story = await mediaIdFor(deps, t.revision, "story");
    if (story)
      await sendWa(deps, {
        to: t.to,
        profileId: t.profileId,
        purpose: "final_poster",
        refRevisionId: t.revision.id,
        payload: { kind: "image", mediaId: story },
      });
  }
  await sendWa(deps, {
    to: t.to,
    profileId: t.profileId,
    purpose: "prompt",
    payload: { kind: "text", body: copy.forwardHint },
  });
  // D-007: delivering a forwardable copy is recorded, but the post only becomes `shared` when the user says so.
  await recordExport(deps.db, {
    postId: t.postId,
    revisionId: t.revision.id,
    kind: "wa_forward_copy",
    channel: "whatsapp",
    ok: square !== null,
    clientEventId: randomUUID(),
    userId: t.userId,
  });
}

/** The pull-mode brief: a header, then one card per draft that has a rendered poster. */
export async function sendBriefCards(
  deps: WaDeps,
  t: { to: string; profileId: string; date: string },
): Promise<{ cards: number; pending: number }> {
  const items = await buildBrief(deps.db, t.profileId, t.date);
  const drafts = items.filter((i) => i.status === "draft" && i.revision);
  const ready = drafts.filter((i) => i.revision!.render_status === "done");
  const pending = drafts.length - ready.length;
  if (!ready.length) {
    await sendWa(deps, {
      to: t.to,
      profileId: t.profileId,
      purpose: "brief_header",
      payload: { kind: "text", body: pending ? copy.notReady : copy.noDrafts },
    });
    return { cards: 0, pending };
  }
  await sendWa(deps, {
    to: t.to,
    profileId: t.profileId,
    purpose: "brief_header",
    payload: { kind: "text", body: copy.briefHeader(ready.length) },
  });
  let cards = 0;
  for (const item of ready) {
    const { data: rev } = await deps.db
      .from("revisions")
      .select("id, post_id, headline, caption, render_status, poster_paths, ai_meta")
      .eq("id", item.revision!.id)
      .single();
    if (!rev) continue;
    const res = await sendDraftCard(deps, {
      to: t.to,
      profileId: t.profileId,
      localDate: t.date,
      occasionName: pick(item.occasion?.name_hi ?? "", item.occasion?.name_en),
      revision: rev,
    });
    if (res.sent) cards++;
  }
  return { cards, pending };
}
