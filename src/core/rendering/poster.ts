import path from "node:path";
import sharp, { type OverlayOptions } from "sharp";
import { ASSETS_DIR } from "./fonts";
import {
  FORMAT_SIZES,
  type FormatName,
  type LabelLayer,
  type NameplateLayer,
  type PhotoLayer,
  type StackLayer,
  type TemplateSpec,
  type TextLayer,
} from "./spec";
import { fitText, place, type TextImage } from "./text";
import type { Cutout } from "@/core/photos/cutout";
import { cutoutOverlays, faceCrop } from "./cutout-layer";

// Deterministic poster renderer (docs/07). The leader photo is only cropped, resized, masked, cut out along its matte
// (D-030) and brightness-normalised: no generative or face-altering edits (CLAUDE.md hard rule). Only the headline
// is rendered, never the caption (D-006).

export interface RenderTexts {
  occasion: string;
  headline: string;
  name: string;
  designation: string;
}

export interface RenderInput {
  template: TemplateSpec;
  format: FormatName;
  /** Approved photo bytes. The caller enforces `status = 'approved'`. */
  photo?: Buffer | null;
  logo?: Buffer | null;
  texts: RenderTexts;
  lang: "hi" | "en";
  /** FR12: election mode with AI-generated imagery → mandatory "AI-Generated" label. */
  flags?: { electionAiLabel?: boolean };
  assetsDir?: string;
  /** D-024: a generated scene (PNG/JPEG bytes) replaces the template's static background. */
  backgroundOverride?: Buffer | null;
  /** D-030: the photo's cutout (person with the background removed + head geometry), when prepared. */
  cutout?: Cutout | null;
}

export interface RenderOutput {
  png: Buffer;
  jpeg: Buffer;
  width: number;
  height: number;
  /** Text layers that had to be truncated (for logging / review). */
  truncated: string[];
}

const bgCache = new Map<string, Promise<Buffer>>();

function loadBackground(assetsDir: string, file: string, w: number, h: number): Promise<Buffer> {
  const key = `${assetsDir}|${file}|${w}x${h}`;
  let p = bgCache.get(key);
  if (!p) {
    p = sharp(path.join(assetsDir, "templates", file))
      .resize(w, h, { fit: "cover" })
      .png()
      .toBuffer();
    bgCache.set(key, p);
  }
  return p;
}

const svg = (w: number, h: number, body: string) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`,
  );

function shapeMarkup(
  shape: PhotoLayer["shape"],
  w: number,
  h: number,
  radius: number,
  fill: string,
) {
  if (shape === "circle")
    return `<ellipse cx="${w / 2}" cy="${h / 2}" rx="${w / 2}" ry="${h / 2}" fill="${fill}"/>`;
  const r = shape === "rounded" ? radius : 0;
  return `<rect x="0" y="0" width="${w}" height="${h}" rx="${r}" ry="${r}" fill="${fill}"/>`;
}

const FOCUS: Record<PhotoLayer["focus"], string> = {
  attention: "attention",
  "face-top": "attention", // D-027: "north" cut off faces in photos with headroom
  center: "centre",
};

/** A usable single-person cutout whose head the photo did not already cut off. */
const usableCutout = (c: Cutout | null | undefined): c is Cutout =>
  !!c && c.meta.person && !!c.meta.head && !c.meta.headClipped;

async function photoOverlay(
  layer: PhotoLayer,
  photo: Buffer,
  cutout: Cutout | null | undefined,
): Promise<OverlayOptions> {
  const bw = layer.border?.width ?? 0;
  const iw = layer.w - 2 * bw;
  const ih = layer.h - 2 * bw;
  const oriented = sharp(photo).rotate(); // respect EXIF orientation
  let resized: Buffer;
  if (usableCutout(cutout)) {
    // D-030 B9: crop around the detected head instead of guessing with saliency, so the face is never cut.
    const m = cutout.meta;
    const head = m.head!;
    const src = m.source;
    const { data, info } = await oriented
      .resize(src.width, src.height, { fit: "fill" })
      .toBuffer({ resolveWithObject: true });
    const c = faceCrop(
      { w: info.width, h: info.height },
      {
        x: (head.x + src.crop.x) / src.width,
        y: (head.y + src.crop.y) / src.height,
        w: head.w / src.width,
        h: head.h / src.height,
      },
      iw / ih,
    );
    resized = await sharp(data)
      .extract({ left: c.x, top: c.y, width: c.w, height: c.h })
      .resize(iw, ih, { fit: "cover" })
      .ensureAlpha()
      .png()
      .toBuffer();
  } else {
    resized = await oriented
      .resize(iw, ih, { fit: "cover", position: FOCUS[layer.focus] })
      .ensureAlpha()
      .png()
      .toBuffer();
  }
  const innerRadius = Math.max(0, layer.radius - bw);
  const masked = await sharp(resized)
    .composite([
      {
        input: svg(iw, ih, shapeMarkup(layer.shape, iw, ih, innerRadius, "#fff")),
        blend: "dest-in",
      },
    ])
    .png()
    .toBuffer();
  if (!bw) return { input: masked, left: layer.x, top: layer.y };
  const framed = await sharp({
    create: {
      width: layer.w,
      height: layer.h,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([
      {
        input: svg(
          layer.w,
          layer.h,
          shapeMarkup(layer.shape, layer.w, layer.h, layer.radius, layer.border!.color),
        ),
        left: 0,
        top: 0,
      },
      { input: masked, left: bw, top: bw },
    ])
    .png()
    .toBuffer();
  return { input: framed, left: layer.x, top: layer.y };
}

async function nameplateOverlays(
  l: NameplateLayer,
  texts: RenderTexts,
  truncated: string[],
): Promise<OverlayOptions[]> {
  const out: OverlayOptions[] = [
    {
      input: svg(
        l.w,
        l.h,
        `<rect width="${l.w}" height="${l.h}" fill="${l.fill}" fill-opacity="${l.opacity}"/>`,
      ),
      left: l.x,
      top: l.y,
    },
  ];
  if (l.accent) {
    out.push({
      input: svg(
        l.w,
        l.accent.h,
        `<rect width="${l.w}" height="${l.accent.h}" fill="${l.accent.color}"/>`,
      ),
      left: l.x,
      top: l.y,
    });
  }
  const padX = l.padX ?? l.padding;
  const innerW = l.w - 2 * padX;
  const innerH = l.h - 2 * l.padding;
  const gap = 8;
  const hasDesignation = texts.designation.trim().length > 0;
  const nameBoxH = hasDesignation ? Math.round(innerH * 0.58) : innerH;
  const name = await fitText(texts.name, { w: innerW, h: nameBoxH }, { ...l.name, align: l.align });
  const desig = hasDesignation
    ? await fitText(
        texts.designation,
        { w: innerW, h: Math.max(20, innerH - (name?.height ?? 0) - gap) },
        { ...l.designation, align: l.align },
      )
    : null;
  if (name?.truncated) truncated.push("name");
  if (desig?.truncated) truncated.push("designation");

  const parts: TextImage[] = [name, desig].filter((p): p is TextImage => p !== null);
  const total = parts.reduce((s, p) => s + p.height, 0) + gap * Math.max(0, parts.length - 1);
  let y = l.y + Math.max(l.padding / 2, (l.h - total) / 2);
  for (const p of parts) {
    const pos = place({ x: l.x + padX, y, w: innerW, h: p.height }, p, l.align, "top");
    out.push({ input: p.buf, left: pos.left, top: Math.round(y) });
    y += p.height + gap;
  }
  return out;
}

/**
 * D-031: a flowing text stack. Every item is rendered at its size × k (k from 1 down to 0.5); the first k whose total
 * height (ink heights + gaps) fits the box wins, so big titles stay big when the text is short and the whole block
 * shrinks evenly when it is long. Items are then aligned inside the box.
 */
async function stackOverlays(
  l: StackLayer,
  texts: RenderTexts,
  lang: "hi" | "en",
  truncated: string[],
): Promise<OverlayOptions[]> {
  const hasOccasion = texts.occasion.trim().length > 0;
  const items = l.items.filter(
    (it) => !(it.kind === "text" && it.requiresOccasion && !hasOccasion),
  );
  const textOf = (it: (typeof items)[number]) =>
    it.kind !== "text"
      ? ""
      : it.role === "static"
        ? (it.text?.[lang] ?? "")
        : it.role === "occasion"
          ? texts.occasion
          : texts.headline;

  type Part = {
    img: TextImage | null;
    w: number;
    h: number;
    gap: number;
    it: (typeof items)[number];
  };
  const layout = async (k: number) => {
    const parts: Part[] = [];
    for (const it of items) {
      const gap = Math.round((it.gapAfter ?? l.gap) * Math.max(k, 0.7));
      if (it.kind === "divider") {
        parts.push({ img: null, w: it.w, h: it.h, gap, it });
        continue;
      }
      const size = Math.max(12, Math.round(it.size * k));
      const img = await fitText(
        textOf(it),
        { w: l.w, h: 4000 },
        {
          font: it.font,
          weight: it.weight,
          color: it.color,
          size,
          minSize: Math.min(size, Math.max(12, Math.round((it.minSize ?? it.size) * k))),
          maxLines: it.maxLines,
          align: l.align,
          lineHeight: it.lineHeight,
          balance: it.balance,
        },
      );
      if (img) parts.push({ img, w: img.width, h: img.height, gap, it });
    }
    const total =
      parts.reduce((s, p) => s + p.h, 0) + parts.slice(0, -1).reduce((s, p) => s + p.gap, 0);
    // Shrinking the whole stack beats truncating one item: a cut-off occasion name is never acceptable.
    const ok = total <= l.h && !parts.some((p) => p.img?.truncated);
    return { parts, total, ok };
  };

  let chosen = await layout(1);
  for (let k = 0.92; !chosen.ok && k >= 0.4; k -= 0.08) chosen = await layout(k);
  const { parts, total } = chosen;
  if (total > l.h) truncated.push("stack");
  for (const p of parts) if (p.img?.truncated && p.it.kind === "text") truncated.push(p.it.role);

  const out: OverlayOptions[] = [];
  let y =
    l.y +
    Math.max(0, l.valign === "top" ? 0 : l.valign === "middle" ? (l.h - total) / 2 : l.h - total);
  for (const p of parts) {
    const pos = place({ x: l.x, y, w: l.w, h: p.h }, { width: p.w, height: p.h }, l.align, "top");
    if (p.img) out.push({ input: p.img.buf, left: pos.left, top: Math.round(y) });
    else if (p.it.kind === "divider")
      out.push({
        input: svg(
          p.w,
          p.h,
          `<rect width="${p.w}" height="${p.h}" rx="${p.h / 2}" fill="${p.it.color}"/>`,
        ),
        left: pos.left,
        top: Math.round(y),
      });
    y += p.h + p.gap;
  }
  return out;
}

/** Mandatory-label geometry: a full-width band whose area is ≥ minAreaRatio of the poster (FR12). */
export function labelRect(
  format: FormatName,
  layer: Pick<LabelLayer, "minAreaRatio" | "position">,
) {
  const { w: W, h: H } = FORMAT_SIZES[format];
  const h = Math.ceil(layer.minAreaRatio * 1.01 * H);
  return { x: 0, y: layer.position === "top" ? 0 : H - h, w: W, h };
}

const DEFAULT_LABEL: LabelLayer = {
  type: "label",
  minAreaRatio: 0.1,
  position: "top",
  onlyWhen: "election_ai_label",
};
const LABEL_TEXT = { hi: "एआई-निर्मित (AI-Generated)", en: "AI-Generated" } as const;

async function labelOverlays(
  format: FormatName,
  layer: LabelLayer,
  lang: "hi" | "en",
): Promise<OverlayOptions[]> {
  const r = labelRect(format, layer);
  const out: OverlayOptions[] = [
    {
      input: svg(r.w, r.h, `<rect width="${r.w}" height="${r.h}" fill="#111111"/>`),
      left: r.x,
      top: r.y,
    },
  ];
  const text = await fitText(
    layer.text ?? LABEL_TEXT[lang],
    { w: r.w - 80, h: Math.round(r.h * 0.7) },
    {
      font: "Mukta",
      weight: 700,
      color: "#FFFFFF",
      size: Math.round(r.h * 0.55),
      minSize: 24,
      maxLines: 1,
      align: "centre",
    },
  );
  if (text) out.push({ input: text.buf, ...place(r, text, "centre", "middle") });
  return out;
}

export async function renderPoster(input: RenderInput): Promise<RenderOutput> {
  const spec = input.template.formats[input.format];
  if (!spec) throw new Error(`template ${input.template.id} has no ${input.format} format`);
  const { w: W, h: H } = FORMAT_SIZES[input.format];
  const assetsDir = input.assetsDir ?? ASSETS_DIR;
  const truncated: string[] = [];

  const bg = input.backgroundOverride
    ? await sharp(input.backgroundOverride).resize(W, H, { fit: "cover" }).png().toBuffer()
    : await loadBackground(assetsDir, spec.background.file, W, H);
  const overlays: OverlayOptions[] = [];
  let labelLayer: LabelLayer | null = null;
  let bgRaw: Buffer | null = null;

  // Layers are drawn in the order the template lists them; the label is always drawn last.
  for (const layer of spec.layers) {
    switch (layer.type) {
      case "photo":
        if (!input.photo) break;
        if (layer.mode === "cutout" && usableCutout(input.cutout)) {
          bgRaw ??= await sharp(bg).removeAlpha().raw().toBuffer();
          overlays.push(...(await cutoutOverlays(layer, input.cutout, { w: W, h: H, bgRaw })));
        } else {
          // Fallback (or a frame template): the framed photo, in the frame box when the template gives one.
          const framed = layer.frameBox ? { ...layer, ...layer.frameBox } : layer;
          overlays.push(await photoOverlay(framed, input.photo, input.cutout));
        }
        break;
      case "rect":
        overlays.push({
          input: svg(
            layer.w,
            layer.h,
            `<rect width="${layer.w}" height="${layer.h}" rx="${layer.radius}" fill="${layer.fill}" fill-opacity="${layer.opacity}"/>`,
          ),
          left: layer.x,
          top: layer.y,
        });
        break;
      case "nameplate":
        overlays.push(...(await nameplateOverlays(layer, input.texts, truncated)));
        break;
      case "stack":
        overlays.push(...(await stackOverlays(layer, input.texts, input.lang, truncated)));
        break;
      case "text": {
        const t = await fitText(input.texts[layer.role], layer, layer as TextLayer);
        if (t) {
          if (t.truncated) truncated.push(layer.role);
          overlays.push({ input: t.buf, ...place(layer, t, layer.align, layer.valign) });
        }
        break;
      }
      case "logo":
        if (input.logo) {
          const logo = await sharp(input.logo)
            .resize(layer.w, layer.h, {
              fit: "contain",
              background: { r: 0, g: 0, b: 0, alpha: 0 },
            })
            .png()
            .toBuffer();
          overlays.push({ input: logo, left: layer.x, top: layer.y });
        }
        break;
      case "label":
        labelLayer = layer;
        break;
    }
  }
  if (input.flags?.electionAiLabel) {
    // A flagged poster is never allowed to go out unlabeled, even if the template has no label layer.
    overlays.push(...(await labelOverlays(input.format, labelLayer ?? DEFAULT_LABEL, input.lang)));
  }

  const png = await sharp(bg).composite(overlays).png({ compressionLevel: 6 }).toBuffer();
  const jpeg = await sharp(png)
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 85, mozjpeg: true })
    .toBuffer();
  return { png, jpeg, width: W, height: H, truncated };
}
