import path from "node:path";
import type { Db } from "@/lib/db/service";
import { log } from "@/lib/log";
import { CUTOUT_VERSION, makeCutout, type Cutout, type CutoutMeta, type MatteFn } from "./index";

// D-030 B4: cutouts are cached in the private assets bucket (`cutouts/{profile}/{photo}/cutout-v1.png` + `.json`;
// the photos bucket only accepts images), so matting runs once per photo, not once per poster. A cutout is derived
// data: losing it only costs a rebuild, and a failure to build one falls back to the framed photo.

const BUCKET = "assets";

/** `{profile}/{photo}/original.jpg` → `cutouts/{profile}/{photo}/cutout-v1.{png,json}` */
export const cutoutPaths = (storagePath: string) => {
  const dir = `cutouts/${path.posix.dirname(storagePath)}`;
  return {
    png: `${dir}/${CUTOUT_VERSION}.png`,
    meta: `${dir}/${CUTOUT_VERSION}.json`,
  };
};

async function read(db: Db, storagePath: string): Promise<Cutout | null> {
  const p = cutoutPaths(storagePath);
  const [{ data: metaFile }, { data: pngFile }] = await Promise.all([
    db.storage.from(BUCKET).download(p.meta),
    db.storage.from(BUCKET).download(p.png),
  ]);
  if (!metaFile || !pngFile) return null;
  try {
    const meta = JSON.parse(await metaFile.text()) as CutoutMeta;
    if (meta.version !== CUTOUT_VERSION) return null;
    return { meta, png: Buffer.from(await pngFile.arrayBuffer()) };
  } catch {
    return null;
  }
}

/**
 * The photo's cutout: from the cache, else built from `bytes` (or the stored original) and cached. Returns null when
 * it cannot be built (the renderer then frames the photo as before). Never throws for a matting problem.
 */
export async function loadOrMakeCutout(
  db: Db,
  photo: { id: string; storage_path: string },
  opts: { bytes?: Buffer | null; matte?: MatteFn } = {},
): Promise<Cutout | null> {
  const cached = await read(db, photo.storage_path);
  if (cached) return cached;
  let bytes = opts.bytes ?? null;
  if (!bytes) {
    const { data: file } = await db.storage.from("photos").download(photo.storage_path);
    if (!file) return null;
    bytes = Buffer.from(await file.arrayBuffer());
  }
  let cutout: Cutout;
  try {
    cutout = await makeCutout(bytes, opts.matte);
  } catch (e) {
    log.warn("cutout failed; poster will frame the photo", {
      photoId: photo.id,
      error: e instanceof Error ? e.message : "unknown",
    });
    return null;
  }
  const p = cutoutPaths(photo.storage_path);
  const [a, b] = await Promise.all([
    db.storage.from(BUCKET).upload(p.png, cutout.png, { contentType: "image/png", upsert: true }),
    db.storage.from(BUCKET).upload(p.meta, Buffer.from(JSON.stringify(cutout.meta)), {
      contentType: "application/json",
      upsert: true,
    }),
  ]);
  if (a.error || b.error) log.warn("cutout cache upload failed", { photoId: photo.id }); // still usable for this render
  return cutout;
}
