import sharp from "sharp";
import { log } from "@/lib/log";
import { ensureFontconfig, fontFace, NATURAL_ADVANCE, type FontFamily } from "./fonts";

// Text goes through Sharp's Pango/HarfBuzz input for correct Devanagari shaping (docs/07, D-009).
// Sharp forbids combining `dpi` with `height`, so we render at a fixed width and measure the height.

export interface TextStyle {
  font: FontFamily;
  weight: number;
  color: string; // #RRGGBB
  size: number;
  minSize?: number;
  maxLines?: number;
  align?: "left" | "centre" | "right";
  /** Line height as a multiple of the size (D-031); the font's own line height when absent. */
  lineHeight?: number;
  /** Even out line lengths (no single-word last line) by wrapping at the narrowest width that keeps the line count. */
  balance?: boolean;
}

export interface TextImage {
  buf: Buffer;
  width: number;
  height: number;
  size: number;
  truncated: boolean;
}

/** Pango markup needs & < > escaped; control characters are dropped. */
export function escapeMarkup(s: string): string {
  return s
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

const advanceCache = new Map<string, number>();

async function renderRaw(text: string, style: TextStyle, size: number, width: number) {
  ensureFontconfig();
  const { fontfile, pango } = fontFace(style.font, style.weight);
  const markup = `<span foreground="${style.color}">${escapeMarkup(text)}</span>`;
  const { data, info } = await sharp({
    text: {
      text: markup,
      fontfile,
      font: `${pango} ${size}`,
      width,
      rgba: true,
      align: style.align ?? "left",
      // Break only between words: a word that does not fit makes the fitter shrink, never splits ("Ch-rist-mas").
      wrap: "word",
      dpi: 72,
      // Pango `spacing` is EXTRA space between lines, on top of the family's natural advance.
      ...(style.lineHeight
        ? { spacing: Math.round(size * (style.lineHeight - NATURAL_ADVANCE[style.font])) }
        : {}),
    },
  })
    .png()
    .toBuffer({ resolveWithObject: true });
  return { buf: data, width: info.width, height: info.height };
}

/**
 * Line advance at this size. Sharp's text image height is the INK extent (it depends on the glyphs:
 * tall matras add height), so line counts cannot be derived from a single-line reference height.
 * The advance is the height difference between a two-line and a one-line render of the same glyph.
 */
async function lineAdvance(style: TextStyle, size: number): Promise<number> {
  const key = `${style.font}|${style.weight}|${size}|${style.lineHeight ?? ""}`;
  let a = advanceCache.get(key);
  if (a === undefined) {
    const one = await renderRaw("अ", style, size, 4000);
    const two = await renderRaw("अ\nअ", style, size, 4000);
    a = Math.max(1, two.height - one.height);
    advanceCache.set(key, a);
  }
  return a;
}

/** Estimated number of rendered lines: wrapped height vs the same text on a single line. */
async function countLines(
  text: string,
  style: TextStyle,
  size: number,
  wrappedHeight: number,
): Promise<number> {
  const single = await renderRaw(text, style, size, 20000);
  const advance = await lineAdvance(style, size);
  return Math.max(1, Math.round((wrappedHeight - single.height) / advance) + 1);
}

const STEP = 4;

/**
 * Auto-fit (docs/07): try `size` downward in steps of 4 to `minSize` until the height fits the box and the
 * line count is within maxLines. If it still does not fit, truncate at word boundaries with "…" and warn.
 */
export async function fitText(
  text: string,
  box: { w: number; h: number },
  style: TextStyle,
): Promise<TextImage | null> {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return null;
  const min = Math.min(style.minSize ?? style.size, style.size);

  const fits = async (t: string, size: number) => {
    const img = await renderRaw(t, style, size, box.w);
    const sized = img.height <= box.h && img.width <= box.w + 1;
    const lines = sized && style.maxLines ? await countLines(t, style, size, img.height) : 1;
    return { img, ok: sized && (!style.maxLines || lines <= style.maxLines) };
  };

  for (let size = style.size; size >= min; size -= STEP) {
    const r = await fits(clean, size);
    if (r.ok)
      return { ...(await balanced(clean, style, size, box.w, r.img)), size, truncated: false };
  }
  const size = min;
  const words = clean.split(" ");
  for (let n = words.length - 1; n >= 1; n--) {
    const t = `${words.slice(0, n).join(" ")}…`;
    const r = await fits(t, size);
    if (r.ok) {
      log.warn("text truncated to fit template box", { chars: clean.length, kept: t.length });
      return { ...r.img, size, truncated: true };
    }
  }
  for (let n = Math.min(clean.length, 40); n >= 1; n--) {
    const r = await fits(`${clean.slice(0, n)}…`, size);
    if (r.ok) {
      log.warn("text truncated to fit template box", { chars: clean.length, kept: n });
      return { ...r.img, size, truncated: true };
    }
  }
  return null;
}

/**
 * D-031: balanced wrapping. Keeps the line count of the fitted text but wraps at the narrowest width that does not
 * add a line, so a two-line message reads as two even lines instead of a long line and an orphan word.
 */
async function balanced(
  text: string,
  style: TextStyle,
  size: number,
  width: number,
  fitted: { buf: Buffer; width: number; height: number },
) {
  if (!style.balance) return fitted;
  const lines = await countLines(text, style, size, fitted.height);
  if (lines < 2) return fitted;
  let best = fitted;
  let lo = Math.round(width / lines);
  let hi = width;
  while (hi - lo > 8) {
    const mid = Math.round((lo + hi) / 2);
    const img = await renderRaw(text, style, size, mid);
    const n = await countLines(text, style, size, img.height);
    if (n <= lines && img.width <= mid + 1) {
      best = img;
      hi = mid;
    } else lo = mid;
  }
  return best;
}

/** Top-left position of a text image inside its box. */
export function place(
  box: { x: number; y: number; w: number; h: number },
  img: { width: number; height: number },
  align: "left" | "centre" | "right",
  valign: "top" | "middle" | "bottom",
) {
  const dx =
    align === "left" ? 0 : align === "centre" ? (box.w - img.width) / 2 : box.w - img.width;
  const dy =
    valign === "top" ? 0 : valign === "middle" ? (box.h - img.height) / 2 : box.h - img.height;
  return { left: Math.round(box.x + Math.max(0, dx)), top: Math.round(box.y + Math.max(0, dy)) };
}
