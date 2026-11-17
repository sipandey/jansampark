import type { Db } from "@/lib/db/service";
import { HttpError } from "@/lib/errors";

export type ExportKind =
  "share_sheet" | "download" | "copy_caption" | "wa_forward_copy" | "user_marked_shared";
export type ExportChannel = "pwa" | "whatsapp" | "console" | "system";

/**
 * Only these make a post `shared` (FR7, AC3, D-007): the user really shared it (share sheet) or told us they did.
 * download / copy_caption just record an event; wa_forward_copy only records that a forwardable copy was sent,
 * because WhatsApp gives no signal when it is forwarded.
 */
export const SHARING_KINDS: readonly ExportKind[] = ["share_sheet", "user_marked_shared"];

export interface RecordExportInput {
  postId: string;
  revisionId: string;
  kind: ExportKind;
  channel: ExportChannel;
  ok: boolean;
  error?: string | null;
  /** Client-generated uuid: a retried request with the same id records one event (AC3 idempotency). */
  clientEventId: string;
  userId?: string | null;
}

export interface RecordExportResult {
  duplicate: boolean;
  postStatus: string;
}

export async function recordExport(db: Db, input: RecordExportInput): Promise<RecordExportResult> {
  const { data: post } = await db
    .from("posts")
    .select("id, status, current_revision_id")
    .eq("id", input.postId)
    .maybeSingle();
  if (!post) throw new HttpError(404, "not_found", "Post not found");
  const { data: rev } = await db
    .from("revisions")
    .select("id, post_id")
    .eq("id", input.revisionId)
    .maybeSingle();
  if (!rev || rev.post_id !== post.id)
    throw new HttpError(400, "bad_request", "Revision does not belong to this post");

  const { error } = await db.from("export_events").insert({
    post_id: post.id,
    revision_id: rev.id,
    kind: input.kind,
    channel: input.channel,
    ok: input.ok,
    error: input.error ?? null,
    client_event_id: input.clientEventId,
    user_id: input.userId ?? null,
  });
  if (error?.code === "23505") return { duplicate: true, postStatus: post.status };
  if (error) throw new Error(`recordExport: ${error.message}`);

  // shared = a successful sharing action on the APPROVED, CURRENT revision (never on an older revision).
  if (
    input.ok &&
    SHARING_KINDS.includes(input.kind) &&
    post.status === "approved" &&
    post.current_revision_id === rev.id
  ) {
    const { data: moved } = await db
      .from("posts")
      .update({ status: "shared" })
      .eq("id", post.id)
      .eq("status", "approved")
      .eq("current_revision_id", rev.id)
      .select("status")
      .maybeSingle();
    return { duplicate: false, postStatus: moved?.status ?? post.status };
  }
  return { duplicate: false, postStatus: post.status };
}
