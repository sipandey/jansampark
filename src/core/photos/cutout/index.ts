import sharp from "sharp";
import { analyseMatte, keepLargestSubject, padBox, type Box } from "./geometry";
import { decontaminate, predictAlpha, refineAlpha } from "./matting";

// D-030: the photo-prep stage. Turns an approved photo into a transparent cutout of the person plus the geometry the
// renderer needs to place them (where the head is). Only segmentation, edge cleanup and cropping: the face pixels
// are never repainted or generated (CLAUDE.md hard rule).

/** Bump when the matting or geometry changes: cached cutouts with another version are rebuilt. */
export const CUTOUT_VERSION = "cutout-v1";
const MAX_SIDE = 1600;

export interface CutoutMeta {
  version: string;
  /** Size of the cutout PNG (cropped to the subject plus a margin). */
  width: number;
  height: number;
  /** Subject and head boxes in cutout pixels. */
  subject: Box;
  head: Box | null;
  coverage: number;
  headClipped: boolean;
  bottomOpen: boolean;
  leftOpen: boolean;
  rightOpen: boolean;
  /** One clearly visible person: the renderer only uses cutout mode when this is true. */
  person: boolean;
  /** Mean luminance (0..1) inside the head box, for brightness normalisation. */
  headLuma: number | null;
  /** Where the cutout came from: working size of the photo and the crop, for face-aware framing fallbacks. */
  source: { width: number; height: number; crop: Box };
}

export interface Cutout {
  png: Buffer;
  meta: CutoutMeta;
}

export type MatteFn = (rgb: Buffer, w: number, h: number) => Promise<Uint8Array>;

/** Build a cutout. `matte` is injectable so tests run without the model. */
export async function makeCutout(photo: Buffer, matte: MatteFn = predictAlpha): Promise<Cutout> {
  const { data: rgb, info } = await sharp(photo)
    .rotate() // EXIF orientation
    .resize(MAX_SIDE, MAX_SIDE, { fit: "inside", withoutEnlargement: true })
    .removeAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;

  let alpha = await matte(rgb, w, h);
  alpha = refineAlpha(alpha, rgb, w, h);
  keepLargestSubject(alpha, w, h);
  const geo = analyseMatte(alpha, w, h);
  const colour = await decontaminate(rgb, alpha, w, h);

  // Crop to the subject plus a margin (never past the image), keeping the PNG small.
  const crop = geo.subject.w > 0 ? padBox(geo.subject, 0.04, w, h) : { x: 0, y: 0, w, h };
  const rgba = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    rgba[i * 4] = colour[i * 3]!;
    rgba[i * 4 + 1] = colour[i * 3 + 1]!;
    rgba[i * 4 + 2] = colour[i * 3 + 2]!;
    rgba[i * 4 + 3] = alpha[i]!;
  }
  const png = await sharp(rgba, { raw: { width: w, height: h, channels: 4 } })
    .extract({ left: crop.x, top: crop.y, width: crop.w, height: crop.h })
    .png({ compressionLevel: 8 })
    .toBuffer();

  const shift = (b: Box): Box => ({ x: b.x - crop.x, y: b.y - crop.y, w: b.w, h: b.h });
  let headLuma: number | null = null;
  if (geo.head) {
    let s = 0;
    let n = 0;
    // Centre of the head box: skin, not hair or background.
    const hb = geo.head;
    for (let y = hb.y + Math.round(hb.h * 0.35); y < hb.y + Math.round(hb.h * 0.85); y++)
      for (let x = hb.x + Math.round(hb.w * 0.25); x < hb.x + Math.round(hb.w * 0.75); x++) {
        const i = y * w + x;
        if (alpha[i]! < 200) continue;
        s += (0.299 * rgb[i * 3]! + 0.587 * rgb[i * 3 + 1]! + 0.114 * rgb[i * 3 + 2]!) / 255;
        n++;
      }
    headLuma = n ? s / n : null;
  }
  return {
    png,
    meta: {
      version: CUTOUT_VERSION,
      width: crop.w,
      height: crop.h,
      subject: shift(geo.subject),
      head: geo.head ? shift(geo.head) : null,
      coverage: geo.coverage,
      headClipped: geo.headClipped,
      bottomOpen: geo.bottomOpen,
      leftOpen: geo.leftOpen,
      rightOpen: geo.rightOpen,
      person: geo.person,
      headLuma,
      source: { width: w, height: h, crop },
    },
  };
}
