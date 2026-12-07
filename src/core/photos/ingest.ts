import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import sharp from "sharp";
import type { Db } from "@/lib/db/service";
import { HttpError } from "@/lib/errors";
import type { Enqueue } from "@/jobs/queue";

// FR9 / AC8: every photo enters as `pending` (never used in a poster until approved), is validated as a real image,
// de-duplicated by content hash, given a list thumbnail, and queued for AI4 tagging.

export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export type PhotoSource = "console" | "pwa" | "whatsapp";

export class PhotoError extends HttpError {
  constructor(code: "too_big" | "not_an_image" | "not_found", message: string) {
    super(code === "too_big" ? 413 : code === "not_found" ? 404 : 400, code, message);
  }
}

export interface IngestResult {
  id: string;
  duplicate: boolean;
}

const EXT: Record<string, string> = {
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
};
export const extFor = (mime: string | null | undefined) => EXT[mime ?? ""] ?? "jpg";

/** `{profile}/{photoId}/original.jpg` -> `{profile}/{photoId}/thumb.jpg` */
export const thumbPath = (storagePath: string) =>
  path.posix.join(path.posix.dirname(storagePath), "thumb.jpg");

async function validate(data: Buffer) {
  if (data.length > MAX_PHOTO_BYTES) throw new PhotoError("too_big", "Photo is larger than 10 MB");
  const meta = await sharp(data)
    .metadata()
    .catch(() => null);
  if (!meta?.format || !meta.width || !meta.height)
    throw new PhotoError("not_an_image", "That file is not an image");
  return meta;
}

const makeThumb = (data: Buffer) =>
  sharp(data)
    .rotate()
    .resize({ width: 360, height: 360, fit: "inside" })
    .jpeg({ quality: 72, mozjpeg: true })
    .toBuffer();

const sha = (data: Buffer) => createHash("sha256").update(data).digest("hex");

/** Bytes we already hold (WhatsApp download): validate, dedupe, store original + thumbnail, insert `pending`, tag. */
export async function ingestPhotoBytes(
  db: Db,
  enqueue: Enqueue,
  input: { profileId: string; data: Buffer; mime: string | null; source: PhotoSource },
): Promise<IngestResult> {
  const meta = await validate(input.data);
  const sha256 = sha(input.data);
  const { data: existing } = await db
    .from("photos")
    .select("id")
    .eq("profile_id", input.profileId)
    .eq("sha256", sha256)
    .maybeSingle();
  if (existing) return { id: existing.id, duplicate: true };

  const id = randomUUID();
  const storagePath = `${input.profileId}/${id}/original.${extFor(input.mime)}`;
  const { error: upErr } = await db.storage
    .from("photos")
    .upload(storagePath, input.data, { contentType: input.mime ?? "image/jpeg" });
  if (upErr) throw new Error(`photo upload failed: ${upErr.message}`);
  await db.storage.from("photos").upload(thumbPath(storagePath), await makeThumb(input.data), {
    contentType: "image/jpeg",
    upsert: true,
  });
  const { error } = await db.from("photos").insert({
    id,
    profile_id: input.profileId,
    storage_path: storagePath,
    sha256,
    width: meta.width ?? null,
    height: meta.height ?? null,
    status: "pending",
    source: input.source,
  });
  if (error) throw new Error(`photo insert failed: ${error.message}`);
  await enqueue({ type: "tag_photo", key: `tag:${id}`, payload: { photoId: id } });
  await enqueue({ type: "prepare_photo", key: `cutout:${id}`, payload: { photoId: id } }); // D-030
  return { id, duplicate: false };
}

/** Step 1 of a browser upload (docs/04): a pending row plus a signed upload URL for the private bucket. */
export async function createUploadSlot(
  db: Db,
  input: { profileId: string; source: PhotoSource; mime: string },
) {
  const id = randomUUID();
  const storagePath = `${input.profileId}/${id}/original.${extFor(input.mime)}`;
  const { data, error } = await db.storage.from("photos").createSignedUploadUrl(storagePath);
  if (error || !data) throw new Error(`signed upload url failed: ${error?.message}`);
  // sha256 is unknown until the file arrives: a placeholder keeps the unique (profile, sha256) constraint satisfied.
  const { error: insErr } = await db.from("photos").insert({
    id,
    profile_id: input.profileId,
    storage_path: storagePath,
    sha256: `pending-${id}`,
    status: "pending",
    source: input.source,
  });
  if (insErr) throw new Error(`photo slot failed: ${insErr.message}`);
  return { photoId: id, path: storagePath, token: data.token, signedUrl: data.signedUrl };
}

/** Step 2: the client uploaded directly to storage. Verify the object, hash it (dedupe), thumbnail, queue tagging. */
export async function finalizeUploadedPhoto(
  db: Db,
  enqueue: Enqueue,
  input: { profileId: string; photoId: string },
): Promise<IngestResult> {
  const { data: row } = await db
    .from("photos")
    .select("id, profile_id, storage_path, sha256")
    .eq("id", input.photoId)
    .maybeSingle();
  if (!row || row.profile_id !== input.profileId)
    throw new PhotoError("not_found", "Photo not found");
  const drop = async () => {
    await db.storage.from("photos").remove([row.storage_path, thumbPath(row.storage_path)]);
    await db.from("photos").delete().eq("id", row.id);
  };
  const { data: file } = await db.storage.from("photos").download(row.storage_path);
  if (!file) {
    await db.from("photos").delete().eq("id", row.id);
    throw new PhotoError("not_found", "Upload not found; please try again");
  }
  const data = Buffer.from(await file.arrayBuffer());
  let meta;
  try {
    meta = await validate(data);
  } catch (e) {
    await drop();
    throw e;
  }
  const sha256 = sha(data);
  if (!row.sha256.startsWith("pending-")) return { id: row.id, duplicate: false }; // already finalised: idempotent
  const { data: dup } = await db
    .from("photos")
    .select("id")
    .eq("profile_id", input.profileId)
    .eq("sha256", sha256)
    .neq("id", row.id)
    .maybeSingle();
  if (dup) {
    await drop();
    return { id: dup.id, duplicate: true };
  }
  await db.storage.from("photos").upload(thumbPath(row.storage_path), await makeThumb(data), {
    contentType: "image/jpeg",
    upsert: true,
  });
  const { error } = await db
    .from("photos")
    .update({ sha256, width: meta.width ?? null, height: meta.height ?? null })
    .eq("id", row.id);
  if (error) throw new Error(`photo finalise failed: ${error.message}`);
  await enqueue({ type: "tag_photo", key: `tag:${row.id}`, payload: { photoId: row.id } });
  await enqueue({ type: "prepare_photo", key: `cutout:${row.id}`, payload: { photoId: row.id } }); // D-030
  return { id: row.id, duplicate: false };
}

/** M9: upload slots whose file never arrived (a `pending-` placeholder hash, older than a day) are removed. */
export async function cleanupAbandonedSlots(db: Db, now: Date, maxAgeHours = 24): Promise<number> {
  const before = new Date(now.getTime() - maxAgeHours * 3_600_000).toISOString();
  const { data } = await db
    .from("photos")
    .select("id, storage_path")
    .like("sha256", "pending-%")
    .lt("created_at", before)
    .limit(200);
  const rows = data ?? [];
  if (!rows.length) return 0;
  await db.storage.from("photos").remove(rows.map((r) => r.storage_path)); // usually nothing there
  await db
    .from("photos")
    .delete()
    .in(
      "id",
      rows.map((r) => r.id),
    );
  return rows.length;
}
