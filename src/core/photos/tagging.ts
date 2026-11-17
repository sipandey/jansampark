import sharp from "sharp";
import type { AiClient } from "@/ai/client";
import { tagWithAi, TAG_PROMPT_VERSION } from "@/ai/tasks/tag";
import type { Db } from "@/lib/db/service";
import type { Json } from "@/lib/db/types";

/** Quality guess from resolution alone, used only when AI tagging is unavailable. */
export const fallbackQuality = (width: number | null, height: number | null): number => {
  const px = (width ?? 0) * (height ?? 0);
  return px < 300_000 ? 0.3 : px < 1_000_000 ? 0.5 : 0.6;
};

/**
 * AI4 (docs/06): describe attire, setting, mood and quality for photo matching. Idempotent (skips tagged photos).
 * Budget or invalid-output failures keep the photo usable with a resolution-based quality; a transport error throws so
 * the job retries with backoff. The model is never asked who is in the photo.
 */
export async function tagPhoto(
  deps: { db: Db; ai: AiClient | null },
  photoId: string,
): Promise<"tagged" | "fallback" | "skipped"> {
  const { db, ai } = deps;
  const { data: photo } = await db
    .from("photos")
    .select("id, profile_id, storage_path, status, tags, quality, width, height")
    .eq("id", photoId)
    .maybeSingle();
  if (!photo || photo.status === "retired") return "skipped";
  if ((photo.tags as { tagged_at?: string } | null)?.tagged_at) return "skipped";

  const save = (tags: Record<string, unknown>, quality: number | null) =>
    db
      .from("photos")
      .update({
        tags: { ...tags, tagged_at: new Date().toISOString() } as unknown as NonNullable<Json>,
        quality,
      })
      .eq("id", photoId);

  if (!ai) {
    await save(
      { tagged: false, reason: "no_ai" },
      photo.quality ?? fallbackQuality(photo.width, photo.height),
    );
    return "fallback";
  }
  const { data: file } = await db.storage.from("photos").download(photo.storage_path);
  if (!file) throw new Error("photo file missing");
  const jpeg = await sharp(Buffer.from(await file.arrayBuffer()))
    .rotate()
    .resize({ width: 768, height: 768, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 80 })
    .toBuffer();

  const res = await tagWithAi(ai, {
    profileId: photo.profile_id,
    jpegBase64: jpeg.toString("base64"),
  });
  if (res.ok) {
    await save(
      { ...res.data, tagged: true, model: res.model, prompt_version: TAG_PROMPT_VERSION },
      res.data.quality,
    );
    return "tagged";
  }
  if (res.reason === "error") throw new Error("ai tagging failed; will retry");
  await save(
    { tagged: false, reason: res.reason },
    photo.quality ?? fallbackQuality(photo.width, photo.height),
  );
  return "fallback";
}
