import sharp, { type OverlayOptions } from "sharp";
import type { CutoutMeta } from "@/core/photos/cutout";
import type { Box } from "@/core/photos/cutout/geometry";
import type { PhotoLayer } from "./spec";

// D-030 B5/B6: places a person cutout in the poster by the HEAD (never by a saliency guess) and blends them into the
// art with light, not with a generative model: a soft backlight glow, a contact shadow, an optional sticker outline
// and a light wrap on the outermost edge pixels. The face interior is only ever resized (and, for dark selfies,
// brightness-normalised, which docs/07 allows); it is never repainted.

export interface Placement {
  /** Scale from cutout pixels to poster pixels. */
  scale: number;
  /** Where the scaled cutout's top-left lands on the canvas (may be outside the layer box). */
  left: number;
  top: number;
  /** Head box on the canvas. */
  head: Box;
  /** The scaled cutout ends above the layer bottom: its cut edge must fade out. */
  fadeBottom: boolean;
}

/**
 * Pure placement maths (unit-tested): head height = `headShare` of the layer height, head top at `headTop` of the
 * layer, head centred on `anchorX`. The subject is scaled up (by at most 35%) to reach the layer bottom so a bust
 * does not float; the head always fits inside the layer box.
 */
export function placeCutout(layer: PhotoLayer, meta: CutoutMeta): Placement {
  const head = meta.head!;
  const L = layer;
  const headShare = layer.headShare ?? 0.34;
  const headTop = layer.headTop ?? 0.08;
  const anchorX = layer.anchorX ?? 0.5;
  const maxHead = (0.9 * L.h) / head.h;
  let scale = (headShare * L.h) / head.h;
  scale = Math.min(scale, (0.8 * L.w) / head.w);
  let targetTop = L.y + headTop * L.h;
  const below = meta.height - head.y;
  if (meta.bottomOpen) {
    // A bust (the photo cuts the body) must run under the name band, or it floats. Grow it (at most 35%), then let
    // the head drop (at most 15% of the layer) until the cut edge reaches the layer bottom.
    const needed = (L.y + L.h - targetTop) / below;
    if (needed > scale) scale = Math.min(needed, scale * 1.35);
    const short = L.y + L.h - (targetTop + scale * below);
    if (short > 0) targetTop += Math.min(short, 0.15 * L.h);
  }
  // The head must fit: never taller than 90% of the layer below the head top, never wider than the layer.
  scale = Math.min(scale, maxHead, (0.9 * (L.y + L.h - targetTop)) / head.h, (0.98 * L.w) / head.w);

  const cx = L.x + anchorX * L.w;
  let left = cx - scale * (head.x + head.w / 2);
  const top = targetTop - scale * head.y;
  // Keep the head inside the layer horizontally even with an off-centre anchor.
  const hl = left + scale * head.x;
  const hr = hl + scale * head.w;
  if (hl < L.x) left += L.x - hl;
  if (hr > L.x + L.w) left -= hr - (L.x + L.w);
  const bottom = top + scale * meta.height;
  return {
    scale,
    left: Math.round(left),
    top: Math.round(top),
    head: {
      x: Math.round(left + scale * head.x),
      y: Math.round(top + scale * head.y),
      w: Math.round(scale * head.w),
      h: Math.round(scale * head.h),
    },
    fadeBottom: meta.bottomOpen && bottom < L.y + L.h - 2,
  };
}

const svg = (w: number, h: number, body: string) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`,
  );

function hexRgb(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

/** Raw single-channel alpha of an RGBA buffer. */
function alphaOf(rgba: Buffer, n: number) {
  const a = Buffer.alloc(n);
  for (let i = 0; i < n; i++) a[i] = rgba[i * 4 + 3]!;
  return a;
}

async function blur1(a: Buffer, w: number, h: number, sigma: number) {
  return sharp(a, { raw: { width: w, height: h, channels: 1 } })
    .blur(Math.max(0.3, sigma))
    .extractChannel(0)
    .raw()
    .toBuffer();
}

/**
 * Overlays for a cutout photo layer, in draw order (glow, shadow, outline, person). `bgRaw` is the poster background
 * (RGB raw, canvas size) used for the light wrap. Everything is clipped to the layer box.
 */
export async function cutoutOverlays(
  layer: PhotoLayer,
  cutout: { png: Buffer; meta: CutoutMeta },
  canvas: { w: number; h: number; bgRaw: Buffer },
): Promise<OverlayOptions[]> {
  const p = placeCutout(layer, cutout.meta);
  const L = { x: layer.x, y: layer.y, w: layer.w, h: layer.h };
  // The layer box is a soft window: hair may rise above it into the art, the bottom is cut where the template puts
  // the name band over the body, and shoulders wider than the box fade out at its sides (never over the text).
  const C = { x: L.x, y: 0, w: L.w, h: L.y + L.h };
  const sw = Math.max(1, Math.round(cutout.meta.width * p.scale));
  const sh = Math.max(1, Math.round(cutout.meta.height * p.scale));

  let scaled = await sharp(cutout.png)
    .resize(sw, sh, { fit: "fill", kernel: "lanczos3" })
    .ensureAlpha()
    .raw()
    .toBuffer();
  const vx0 = Math.max(C.x, p.left);
  const vy0 = Math.max(C.y, p.top);
  const vx1 = Math.min(C.x + C.w, p.left + sw);
  const vy1 = Math.min(C.y + C.h, p.top + sh);
  if (vx1 <= vx0 || vy1 <= vy0) return [];
  const vw = vx1 - vx0;
  const vh = vy1 - vy0;
  scaled = await sharp(scaled, { raw: { width: sw, height: sh, channels: 4 } })
    .extract({ left: vx0 - p.left, top: vy0 - p.top, width: vw, height: vh })
    .raw()
    .toBuffer();
  const n = vw * vh;
  const person = Buffer.from(scaled);

  // Fade a cut-off bust bottom over its last 12% so no hard horizontal edge shows.
  if (p.fadeBottom) {
    const fadeH = Math.max(8, Math.round(vh * 0.12));
    for (let y = vh - fadeH; y < vh; y++) {
      const t = (vh - y) / fadeH;
      for (let x = 0; x < vw; x++) {
        const i = (y * vw + x) * 4 + 3;
        person[i] = Math.round(person[i]! * t);
      }
    }
  }

  // Fade shoulders the photo frame cut (open left/right edges) below the chin, over 14% of the cutout width.
  const sideFade = (open: boolean, side: "l" | "r") => {
    if (!open) return;
    const edgeX = side === "l" ? p.left - vx0 : p.left + sw - vx0; // the photo edge, in visible coords
    const fw = Math.max(8, Math.round(sw * 0.14));
    const chinY = p.head.y + p.head.h - vy0;
    for (let y = Math.max(0, chinY); y < vh; y++) {
      // Ramp the fade in over a short distance under the chin so the neck line stays natural.
      const ramp = Math.min(1, (y - chinY) / Math.max(1, p.head.h * 0.25));
      for (let x = 0; x < vw; x++) {
        const d = side === "l" ? x - edgeX : edgeX - x;
        if (d >= fw) continue;
        const t = Math.max(0, d / fw);
        const f = 1 - ramp * (1 - t * t * (3 - 2 * t));
        const i = (y * vw + x) * 4 + 3;
        person[i] = Math.round(person[i]! * f);
      }
    }
  };
  sideFade(cutout.meta.leftOpen, "l");
  sideFade(cutout.meta.rightOpen, "r");
  // Shoulders cut by the window's sides fade the same way (edge at the window, not at the photo).
  const windowFade = (side: "l" | "r") => {
    const fw = Math.max(8, Math.round(vw * 0.1));
    const chinY = p.head.y + p.head.h - vy0;
    for (let y = Math.max(0, chinY); y < vh; y++) {
      const ramp = Math.min(1, (y - chinY) / Math.max(1, p.head.h * 0.25));
      for (let d = 0; d < fw; d++) {
        const x = side === "l" ? d : vw - 1 - d;
        const t = d / fw;
        const f = 1 - ramp * (1 - t * t * (3 - 2 * t));
        const i = (y * vw + x) * 4 + 3;
        person[i] = Math.round(person[i]! * f);
      }
    }
  };
  if (p.left < vx0) windowFade("l");
  if (p.left + sw > vx1) windowFade("r");

  // Brightness normalisation for dark selfies (docs/07 allows it; a uniform gain, no local edits).
  const luma = cutout.meta.headLuma;
  if (luma !== null && luma < 0.42) {
    const gain = Math.min(1.25, 0.46 / Math.max(0.2, luma));
    for (let i = 0; i < n; i++)
      for (let k = 0; k < 3; k++)
        person[i * 4 + k] = Math.min(255, Math.round(person[i * 4 + k]! * gain));
  }

  const alpha = alphaOf(person, n);
  const out: OverlayOptions[] = [];

  // 1. Backlight glow behind the head: separates the subject from busy art, reads as stage light.
  if (layer.glow !== null) {
    const glow = layer.glow ?? "#FFFFFF";
    const r = Math.round(p.head.w * 1.7);
    const cxAbs = p.head.x + p.head.w / 2;
    const cyAbs = p.head.y + p.head.h * 0.55;
    const gx0 = Math.max(0, Math.round(cxAbs - r));
    const gy0 = Math.max(0, Math.round(cyAbs - r));
    const gx1 = Math.min(canvas.w, Math.round(cxAbs + r));
    const gy1 = Math.min(C.h, Math.round(cyAbs + r));
    if (gx1 > gx0 && gy1 > gy0) {
      const gw = gx1 - gx0;
      const gh = gy1 - gy0;
      out.push({
        input: svg(
          gw,
          gh,
          `<defs><radialGradient id="g" cx="${cxAbs - gx0}" cy="${cyAbs - gy0}" r="${r}" gradientUnits="userSpaceOnUse">` +
            `<stop offset="0" stop-color="${glow}" stop-opacity="0.8"/><stop offset="0.5" stop-color="${glow}" stop-opacity="0.32"/>` +
            `<stop offset="1" stop-color="${glow}" stop-opacity="0"/></radialGradient></defs>` +
            `<rect width="${gw}" height="${gh}" fill="url(#g)"/>`,
        ),
        left: gx0,
        top: gy0,
      });
    }
  }

  // 2. Contact shadow: the silhouette, blurred and offset down-right.
  if (layer.shadow !== false) {
    const sigma = Math.max(4, p.head.w * 0.06);
    const soft = await blur1(alpha, vw, vh, sigma);
    const off = Math.round(p.head.w * 0.04);
    const sh2 = Buffer.alloc(n * 4);
    for (let y = 0; y < vh; y++)
      for (let x = 0; x < vw; x++) {
        const sx = x - off;
        const sy = y - off;
        if (sx < 0 || sy < 0) continue;
        sh2[(y * vw + x) * 4 + 3] = Math.round(soft[sy * vw + sx]! * 0.38);
      }
    out.push({ input: sh2, raw: { width: vw, height: vh, channels: 4 }, left: vx0, top: vy0 });
  }

  // 3. Sticker outline (common in Indian political posters): the silhouette grown by `outline.width`.
  if (layer.outline) {
    const grow = await blur1(alpha, vw, vh, layer.outline.width / 2);
    const { r, g, b } = hexRgb(layer.outline.color);
    const ol = Buffer.alloc(n * 4);
    for (let i = 0; i < n; i++) {
      const v = Math.min(255, grow[i]! * 3);
      ol[i * 4] = r;
      ol[i * 4 + 1] = g;
      ol[i * 4 + 2] = b;
      ol[i * 4 + 3] = v;
    }
    out.push({ input: ol, raw: { width: vw, height: vh, channels: 4 }, left: vx0, top: vy0 });
  } else {
    // 4. Light wrap: only the outermost edge band picks up the background's blurred light (screen blend), so the
    //    person sits in the scene's light instead of looking pasted. Interior pixels (alpha core) are untouched.
    const bgRegion = await sharp(canvas.bgRaw, {
      raw: { width: canvas.w, height: canvas.h, channels: 3 },
    })
      .extract({ left: vx0, top: vy0, width: vw, height: vh })
      .blur(Math.max(6, p.head.w * 0.08))
      .raw()
      .toBuffer();
    const inner = await blur1(alpha, vw, vh, Math.max(2, p.head.w * 0.025));
    for (let i = 0; i < n; i++) {
      const a = alpha[i]!;
      if (!a) continue;
      // band = 1 at the silhouette edge, 0 a few pixels inside.
      const band = Math.max(0, Math.min(1, (1 - inner[i]! / 255) * 2.2));
      if (band <= 0) continue;
      const k = band * 0.55;
      for (let c = 0; c < 3; c++) {
        const f = person[i * 4 + c]! / 255;
        const bgc = bgRegion[i * 3 + c]! / 255;
        const screen = 1 - (1 - f) * (1 - bgc);
        person[i * 4 + c] = Math.round(255 * (f * (1 - k) + screen * k));
      }
    }
  }

  out.push({ input: person, raw: { width: vw, height: vh, channels: 4 }, left: vx0, top: vy0 });
  return out;
}

/**
 * B9: face-aware crop for framed layers. Given the head box in the original photo (fractions), returns the crop
 * rectangle (in photo pixels) with the layer's aspect ratio where the head takes ~42% of the height, its top at 14%.
 */
export function faceCrop(
  photo: { w: number; h: number },
  headFrac: { x: number; y: number; w: number; h: number },
  aspect: number,
): Box {
  const hy = headFrac.y * photo.h;
  const hh = headFrac.h * photo.h;
  const hcx = (headFrac.x + headFrac.w / 2) * photo.w;
  let ch = Math.min(photo.h, hh / 0.42);
  let cw = ch * aspect;
  if (cw > photo.w) {
    cw = photo.w;
    ch = cw / aspect;
  }
  let x = hcx - cw / 2;
  let y = hy - 0.14 * ch;
  x = Math.max(0, Math.min(photo.w - cw, x));
  y = Math.max(0, Math.min(photo.h - ch, y));
  return { x: Math.round(x), y: Math.round(y), w: Math.round(cw), h: Math.round(ch) };
}
