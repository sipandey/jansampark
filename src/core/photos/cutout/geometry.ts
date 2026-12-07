// D-030 B3: subject geometry from an alpha matte. Pure functions (no I/O) so they are unit-tested on synthetic
// mattes. The head is found from the silhouette's edge profile: the head is the top blob of the person, the
// neck is the narrowest row under it, and the shoulders are where the silhouette widens sharply.

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MatteGeometry {
  /** Bounding box of the kept subject (alpha ≥ 50%). */
  subject: Box;
  /** Head box (hair top to chin), or null when no head-like top was found. */
  head: Box | null;
  /** Share of the image covered by the subject (0..1). */
  coverage: number;
  /** The subject touches the top edge inside the head: the source photo already cut the head. */
  headClipped: boolean;
  /** The subject touches the bottom edge (a bust/selfie): its bottom needs a fade or a cover. */
  bottomOpen: boolean;
  /** The subject touches the left / right edge below the head (shoulders cut by the photo frame). */
  leftOpen: boolean;
  rightOpen: boolean;
  /** Plausibly one person: enough coverage and a head that sits on wider shoulders or fills a close-up. */
  person: boolean;
}

const THRESH = 128;

/**
 * Keeps only the largest connected subject (4-neighbour, alpha ≥ 50%) and zeroes alpha far from it, so stray
 * blobs (a second person's shoulder, a bright lamp) never travel into the poster. Mutates `alpha` in place.
 */
export function keepLargestSubject(alpha: Uint8Array, w: number, h: number, halo = 3): number {
  const labels = new Int32Array(w * h);
  const stack = new Int32Array(w * h);
  let best = 0;
  let bestSize = 0;
  let next = 0;
  for (let i = 0; i < w * h; i++) {
    if (labels[i] || alpha[i]! < THRESH) continue;
    next++;
    let size = 0;
    let sp = 0;
    stack[sp++] = i;
    labels[i] = next;
    while (sp) {
      const p = stack[--sp]!;
      size++;
      const x = p % w;
      const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w];
      for (const q of nb) {
        if (q < 0 || q >= w * h || labels[q] || alpha[q]! < THRESH) continue;
        labels[q] = next;
        stack[sp++] = q;
      }
    }
    if (size > bestSize) {
      bestSize = size;
      best = next;
    }
  }
  if (!best) {
    alpha.fill(0);
    return 0;
  }
  // Soft edges of the kept subject live just outside its ≥50% core: keep alpha within `halo` px of it.
  const keep = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) if (labels[i] === best) keep[i] = 1;
  for (let pass = 0; pass < halo; pass++) {
    const grown = keep.slice();
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (keep[i]) continue;
        if (
          (x > 0 && keep[i - 1]) ||
          (x < w - 1 && keep[i + 1]) ||
          (y > 0 && keep[i - w]) ||
          (y < h - 1 && keep[i + w])
        )
          grown[i] = 1;
      }
    keep.set(grown);
  }
  for (let i = 0; i < w * h; i++) if (!keep[i]) alpha[i] = 0;
  return bestSize;
}

function rowExtents(alpha: Uint8Array, w: number, h: number) {
  const left = new Int32Array(h).fill(-1);
  const right = new Int32Array(h).fill(-1);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++)
      if (alpha[row + x]! >= THRESH) {
        left[y] = x;
        break;
      }
    if (left[y]! < 0) continue;
    for (let x = w - 1; x >= 0; x--)
      if (alpha[row + x]! >= THRESH) {
        right[y] = x;
        break;
      }
  }
  return { left, right };
}

/** Moving average of a width profile (rows with no subject count as 0). */
function smooth(v: Float64Array, r: number): Float64Array {
  const out = new Float64Array(v.length);
  for (let i = 0; i < v.length; i++) {
    let s = 0;
    let n = 0;
    for (let j = Math.max(0, i - r); j <= Math.min(v.length - 1, i + r); j++) {
      s += v[j]!;
      n++;
    }
    out[i] = s / n;
  }
  return out;
}

export function analyseMatte(alpha: Uint8Array, w: number, h: number): MatteGeometry {
  const { left, right } = rowExtents(alpha, w, h);
  const width = new Float64Array(h);
  let area = 0;
  let top = -1;
  let bottom = -1;
  let minX = w;
  let maxX = -1;
  for (let y = 0; y < h; y++) {
    if (left[y]! < 0) continue;
    width[y] = right[y]! - left[y]! + 1;
    if (top < 0) top = y;
    bottom = y;
    minX = Math.min(minX, left[y]!);
    maxX = Math.max(maxX, right[y]!);
  }
  for (let i = 0; i < w * h; i++) if (alpha[i]! >= THRESH) area++;
  const coverage = area / (w * h);
  if (top < 0)
    return {
      subject: { x: 0, y: 0, w: 0, h: 0 },
      head: null,
      coverage: 0,
      headClipped: false,
      bottomOpen: false,
      leftOpen: false,
      rightOpen: false,
      person: false,
    };
  const subject = { x: minX, y: top, w: maxX - minX + 1, h: bottom - top + 1 };
  // Ignore thin wisps of hair at the very top: the head starts where the silhouette is ≥ 3% of the image wide.
  const minRow = Math.max(2, Math.round(w * 0.03));
  let y0 = top;
  while (y0 < bottom && width[y0]! < minRow) y0++;
  const s = smooth(width, Math.max(1, Math.round(h / 200)));

  // Walk down from the top: the head widens to its maximum, then the shoulders exceed it clearly.
  let headMax = 0;
  let shoulders = -1;
  for (let y = y0; y <= bottom; y++) {
    const cur = s[y]!;
    const pastHead = headMax > 0 && y - y0 > 0.8 * headMax;
    if (pastHead && cur > 1.35 * headMax) {
      shoulders = y;
      break;
    }
    // The head width is frozen once a head's height of rows has passed, so the widening into the shoulders never
    // raises it (it would otherwise chase the slope and the shoulders would never be found).
    if (!pastHead && cur > headMax) headMax = cur;
  }

  let chin: number;
  if (shoulders > 0) {
    // Neck: the narrowest row between the head's widest point and the shoulders.
    let neck = shoulders;
    let neckW = Infinity;
    const from = Math.round(y0 + 0.6 * headMax);
    for (let y = Math.max(y0, from); y < shoulders; y++)
      if (s[y]! < neckW) {
        neckW = s[y]!;
        neck = y;
      }
    // Heads are ~1.2-1.45x as tall as wide: the chin sits at the neck, but never further than that.
    chin = Math.min(neck, Math.round(y0 + 1.45 * headMax));
    chin = Math.max(chin, Math.round(y0 + 1.0 * headMax));
  } else {
    // Close-up or no clear shoulders: assume a head of typical proportions under the top.
    const topWidth = s
      .slice(y0, Math.min(bottom + 1, y0 + Math.round(subject.w)))
      .reduce((m, v) => Math.max(m, v), 0);
    headMax = topWidth;
    chin = Math.min(bottom, Math.round(y0 + 1.3 * headMax));
  }

  // Head box x-range: widest extent in the upper 80% of the head (ears / hair), not the neck.
  let hx0 = w;
  let hx1 = -1;
  for (let y = y0; y <= Math.min(chin, Math.round(y0 + 0.8 * (chin - y0))); y++) {
    if (left[y]! < 0) continue;
    hx0 = Math.min(hx0, left[y]!);
    hx1 = Math.max(hx1, right[y]!);
  }
  const head =
    hx1 > hx0 && chin > y0 ? { x: hx0, y: y0, w: hx1 - hx0 + 1, h: chin - y0 + 1 } : null;

  // Touching the top edge across a wide span means the photo itself cut the head.
  const headClipped = y0 <= 1 && width[y0]! > 0.5 * headMax;
  const bottomOpen = bottom >= h - 2 && width[bottom]! > 0.1 * w;
  const headRatio = head ? head.h / head.w : 0;
  const person =
    coverage > 0.03 &&
    head !== null &&
    headRatio > 0.8 &&
    headRatio < 2.0 &&
    (shoulders > 0 || head.h > 0.25 * h);
  // An edge is "open" when the silhouette runs into it for more than a few rows below the head.
  let lTouch = 0;
  let rTouch = 0;
  for (let y = chin; y <= bottom; y++) {
    if (left[y]! >= 0 && left[y]! <= 1) lTouch++;
    if (right[y]! >= w - 2) rTouch++;
  }
  const minTouch = Math.max(3, Math.round(0.02 * h));
  return {
    subject,
    head,
    coverage,
    headClipped,
    bottomOpen,
    leftOpen: lTouch >= minTouch,
    rightOpen: rTouch >= minTouch,
    person,
  };
}

/** Grow a box by a factor of its size on each side, clamped to the image. */
export function padBox(b: Box, pad: number, w: number, h: number): Box {
  const px = Math.round(b.w * pad);
  const py = Math.round(b.h * pad);
  const x = Math.max(0, b.x - px);
  const y = Math.max(0, b.y - py);
  return {
    x,
    y,
    w: Math.min(w, b.x + b.w + px) - x,
    h: Math.min(h, b.y + b.h + py) - y,
  };
}
