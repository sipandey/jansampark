// Dev tool: regenerates the 8 starter templates (assets/templates/*.json) and their code-drawn SVG
// backgrounds (assets/templates/bg/*.svg). Output is committed; the JSON is the runtime source of truth.
// Backgrounds are plain gradients/shapes drawn in code: no AI imagery, no emblems, no flags (docs/07).
// Usage: pnpm templates:generate   (then bump `version` in the script for any changed template)
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseTemplate, type TemplateSpec } from "../src/core/rendering/spec";

const OUT = path.join(process.cwd(), "assets", "templates");
mkdirSync(path.join(OUT, "bg"), { recursive: true });

type F = "square" | "story";
const SIZE: Record<F, { w: number; h: number }> = {
  square: { w: 1080, h: 1080 },
  story: { w: 1080, h: 1920 },
};

// Deterministic pseudo-random so regenerating gives identical files.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}
const doc = (w: number, h: number, body: string, defs = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${defs}</defs>${body}</svg>\n`;
const grad = (id: string, stops: [number, string][], x2 = 0, y2 = 1) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join("")}</linearGradient>`;
const full = (w: number, h: number, fill: string) =>
  `<rect width="${w}" height="${h}" fill="${fill}"/>`;

// ---------- backgrounds ----------
type Bg = (f: F, avoid: [number, number, number, number][]) => string;

const bgWarm: Bg = (f) => {
  const { w, h } = SIZE[f];
  let b = full(w, h, "url(#g)");
  const step = 44;
  const inset = 26;
  const diamond = (cx: number, cy: number, i: number) =>
    `<path d="M${cx},${cy - 12} L${cx + 12},${cy} L${cx},${cy + 12} L${cx - 12},${cy} Z" fill="${i % 2 ? "#C2410C" : "#F59E0B"}"/>`;
  for (let x = inset + 12, i = 0; x < w - inset; x += step, i++)
    b += diamond(x, inset + 12, i) + diamond(x, h - inset - 12, i);
  for (let y = inset + 12 + step, i = 1; y < h - inset - 12; y += step, i++)
    b += diamond(inset + 12, y, i) + diamond(w - inset - 12, y, i);
  b += `<rect x="${inset + 30}" y="${inset + 30}" width="${w - 2 * (inset + 30)}" height="${h - 2 * (inset + 30)}" rx="24" fill="none" stroke="#C2410C" stroke-opacity="0.35" stroke-width="3"/>`;
  return doc(
    w,
    h,
    b,
    grad("g", [
      [0, "#FFF7ED"],
      [1, "#FDBA74"],
    ]),
  );
};

const bgLight: Bg = (f) => {
  const { w, h } = SIZE[f];
  const r = rng(7);
  let b =
    full(w, h, "url(#g)") +
    `<ellipse cx="${w / 2}" cy="${h}" rx="${w * 0.7}" ry="${h * 0.35}" fill="url(#glow)"/>`;
  for (let i = 0; i < 60; i++)
    b += `<circle cx="${Math.round(r() * w)}" cy="${Math.round(r() * h * 0.8)}" r="${1 + Math.round(r() * 2)}" fill="#FFF1D6" fill-opacity="${0.25 + r() * 0.4}"/>`;
  const y = f === "square" ? 800 : 1612;
  for (let i = 0; i < 5; i++) {
    const x = w * (0.12 + 0.19 * i);
    b += `<ellipse cx="${x}" cy="${y - 6}" rx="46" ry="30" fill="#FBBF24" fill-opacity="0.18"/>`;
    b += `<path d="M${x - 40},${y - 8} A40,20 0 0 0 ${x + 40},${y - 8} Z" fill="#D97706"/>`;
    b += `<path d="M${x},${y - 46} C${x + 14},${y - 28} ${x + 12},${y - 14} ${x},${y - 10} C${x - 12},${y - 14} ${x - 14},${y - 28} ${x},${y - 46} Z" fill="#FDE047"/>`;
  }
  const defs =
    grad("g", [
      [0, "#3B0A0A"],
      [1, "#9A3412"],
    ]) +
    `<radialGradient id="glow"><stop offset="0" stop-color="#FBBF24" stop-opacity="0.45"/><stop offset="1" stop-color="#FBBF24" stop-opacity="0"/></radialGradient>`;
  return doc(w, h, b, defs);
};

const bgTri: Bg = (f) => {
  const { w, h } = SIZE[f];
  // Band edges sit in the gaps between text blocks so no rule line cuts through a headline.
  const [a, b] = f === "square" ? [330, 785] : [770, 1590];
  const bands =
    `<rect width="${w}" height="${a}" fill="#FFE8CC"/><rect y="${a}" width="${w}" height="${b - a}" fill="#FFFFFF"/>` +
    `<rect y="${b}" width="${w}" height="${h - b}" fill="#DDF3DC"/>` +
    `<rect y="${a - 3}" width="${w}" height="6" fill="#FF9933"/><rect y="${b - 3}" width="${w}" height="6" fill="#138808"/>`;
  return doc(w, h, bands);
};

const bgCommem: Bg = (f) => {
  const { w, h } = SIZE[f];
  const b =
    full(w, h, "url(#g)") +
    `<rect x="28" y="28" width="${w - 56}" height="${h - 56}" fill="none" stroke="#78716C" stroke-width="2"/>` +
    `<rect x="40" y="40" width="${w - 80}" height="${h - 80}" fill="none" stroke="#A8A29E" stroke-width="1"/>`;
  return doc(
    w,
    h,
    b,
    grad("g", [
      [0, "#F5F5F4"],
      [1, "#D6D3D1"],
    ]),
  );
};

const bgCondolence: Bg = (f) => {
  const { w, h } = SIZE[f];
  return doc(
    w,
    h,
    full(w, h, "url(#g)"),
    grad("g", [
      [0, "#FAFAFA"],
      [1, "#E5E7EB"],
    ]),
  );
};

const bgCongrats: Bg = (f, avoid) => {
  const { w, h } = SIZE[f];
  const r = rng(11);
  const colors = ["#F43F5E", "#F59E0B", "#10B981", "#3B82F6", "#A855F7", "#EC4899"];
  let b = full(w, h, "url(#g)");
  let n = 0;
  while (n < 90) {
    const x = r() * w,
      y = r() * h,
      s = 12 + r() * 20;
    if (
      avoid.some(
        ([ax, ay, aw, ah]) => x > ax - s && x < ax + aw + s && y > ay - s && y < ay + ah + s,
      )
    )
      continue;
    const c = colors[Math.floor(r() * colors.length)]!;
    b +=
      r() > 0.5
        ? `<rect x="${x.toFixed(0)}" y="${y.toFixed(0)}" width="${s.toFixed(0)}" height="${(s * 0.45).toFixed(0)}" rx="3" fill="${c}" transform="rotate(${Math.round(r() * 180)} ${x.toFixed(0)} ${y.toFixed(0)})"/>`
        : `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${(s / 3).toFixed(0)}" fill="${c}"/>`;
    n++;
  }
  return doc(
    w,
    h,
    b,
    grad(
      "g",
      [
        [0, "#FEF3C7"],
        [1, "#FBCFE8"],
      ],
      1,
      1,
    ),
  );
};

const bgLocal: Bg = (f) => {
  const { w, h } = SIZE[f];
  return doc(
    w,
    h,
    full(w, h, "url(#g)"),
    grad("g", [
      [0, "#0F3D3E"],
      [1, "#145A5B"],
    ]),
  );
};
const bgRecap: Bg = (f) => {
  const { w, h } = SIZE[f];
  return doc(w, h, full(w, h, "#111827"));
};

// ---------- layer helpers ----------
const plate = (
  y: number,
  h: number,
  fill: string,
  name: string,
  desig: string,
  opts: {
    align?: string;
    padding?: number;
    padX?: number;
    accent?: string;
    opacity?: number;
    nameSize?: number;
    desigSize?: number;
    lines?: number;
  } = {},
) => ({
  type: "nameplate" as const,
  x: 0,
  y,
  w: 1080,
  h,
  fill,
  opacity: opts.opacity ?? 1,
  align: opts.align ?? "left",
  padding: opts.padding ?? 40,
  ...(opts.padX !== undefined ? { padX: opts.padX } : {}),
  ...(opts.accent ? { accent: { color: opts.accent, h: 10 } } : {}),
  name: {
    font: "Mukta",
    weight: 800,
    size: opts.nameSize ?? 56,
    minSize: 28,
    color: name,
    maxLines: opts.lines ?? 2,
  },
  designation: {
    font: "Mukta",
    weight: 500,
    size: opts.desigSize ?? 34,
    minSize: 20,
    color: desig,
    maxLines: opts.lines ?? 2,
  },
});
const occ = (
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  o: { size?: number; align?: string; maxLines?: number } = {},
) => ({
  type: "text" as const,
  role: "occasion" as const,
  x,
  y,
  w,
  h,
  font: "Mukta",
  weight: 800,
  size: o.size ?? 76,
  minSize: 40,
  color,
  align: o.align ?? "left",
  valign: "top",
  maxLines: o.maxLines ?? 2,
});
const head = (
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  o: { size?: number; align?: string; maxLines?: number } = {},
) => ({
  type: "text" as const,
  role: "headline" as const,
  x,
  y,
  w,
  h,
  font: "Mukta",
  weight: 600,
  size: o.size ?? 50,
  minSize: 30,
  color,
  align: o.align ?? "left",
  valign: "top",
  maxLines: o.maxLines ?? 5,
});
// D-031: greeting hierarchy. Occasion in the display face, a reviewed greeting line, an accent divider, then the
// message. One flowing stack, so short and long text are both well composed.
const GREET = {
  wishes: { hi: "की हार्दिक शुभकामनाएं", en: "Warm wishes to all" },
  tribute: { hi: "शत-शत नमन", en: "Respectful tributes" },
  condolence: { hi: "विनम्र श्रद्धांजलि", en: "Heartfelt condolences" },
  congrats: { hi: "हार्दिक बधाई", en: "Heartiest congratulations" },
} as const;
type Palette = { title: string; greet: string; accent: string; body: string };
const titleItem = (c: Palette, size: number, gapAfter = 4, maxLines = 2) => ({
  kind: "text" as const,
  role: "occasion" as const,
  font: "Rozha One",
  weight: 400,
  size,
  minSize: Math.round(size * 0.55),
  color: c.title,
  maxLines,
  lineHeight: 1.15,
  balance: true,
  gapAfter,
});
const greetItem = (c: Palette, greeting: { hi: string; en: string }, size: number) => ({
  kind: "text" as const,
  role: "static" as const,
  text: greeting,
  requiresOccasion: true,
  font: "Mukta",
  weight: 700,
  size,
  minSize: Math.round(size * 0.65),
  color: c.greet,
  maxLines: 2,
  gapAfter: 36,
});
const divider = (c: Palette, w = 120) => ({
  kind: "divider" as const,
  w,
  h: 8,
  color: c.accent,
  gapAfter: 34,
});
const messageItem = (c: Palette, size: number, maxLines = 3) => ({
  kind: "text" as const,
  role: "headline" as const,
  font: "Mukta",
  weight: 700,
  size,
  minSize: Math.round(size * 0.6),
  color: c.body,
  maxLines,
  lineHeight: 1.3,
  balance: true,
});
const stack = (
  r: [number, number, number, number],
  items: unknown[],
  o: { align?: string; valign?: string } = {},
) => ({
  type: "stack" as const,
  x: r[0],
  y: r[1],
  w: r[2],
  h: r[3],
  align: o.align ?? "left",
  valign: o.valign ?? "middle",
  gap: 24,
  items,
});
/** Square text column + story centred block for a greeting template. */
const greeting = (c: Palette, g: { hi: string; en: string }) => ({
  square: (r: [number, number, number, number]) =>
    stack(r, [titleItem(c, 150, 14, 3), greetItem(c, g, 52), divider(c), messageItem(c, 64)]),
  story: (r: [number, number, number, number] = [90, 110, 900, 660]) =>
    stack(r, [titleItem(c, 210, 18), greetItem(c, g, 76), divider(c, 160), messageItem(c, 84, 3)], {
      align: "centre",
    }),
});

const photo = (
  x: number,
  y: number,
  w: number,
  h: number,
  o: {
    shape?: string;
    radius?: number;
    border?: { width: number; color: string };
    focus?: string;
  } = {},
) => ({
  type: "photo" as const,
  x,
  y,
  w,
  h,
  shape: o.shape ?? "rounded",
  radius: o.radius ?? 32,
  ...(o.border ? { border: o.border } : {}),
  focus: o.focus ?? "face-top",
});
const WHITE8 = { width: 8, color: "#FFFFFF" };

type Rect4 = [number, number, number, number];
/**
 * D-030: the leader as a cutout (background removed, placed by the head, blended with a backlight glow) inside
 * `zone`, which runs down to the name band. `frame` is where the framed photo goes when a photo has no single
 * clear person (the old tidy frame), with the frame options.
 */
const person = (
  zone: Rect4,
  frame: Rect4,
  o: {
    glow?: string | null;
    headShare?: number;
    headTop?: number;
    anchorX?: number;
    frame?: Parameters<typeof photo>[4];
  } = {},
) => ({
  ...photo(zone[0], zone[1], zone[2], zone[3], o.frame ?? { border: WHITE8 }),
  mode: "cutout" as const,
  headShare: o.headShare ?? 0.34,
  headTop: o.headTop ?? 0.1,
  ...(o.anchorX !== undefined ? { anchorX: o.anchorX } : {}),
  glow: o.glow === undefined ? "#FFFFFF" : o.glow,
  frameBox: { x: frame[0], y: frame[1], w: frame[2], h: frame[3] },
});
const SQ_RIGHT: Rect4 = [590, 100, 490, 730]; // square, right half, down to the name band at y=830
const SQ_LEFT: Rect4 = [0, 100, 470, 730];
const ST_ZONE: Rect4 = [60, 780, 960, 860]; // story, down to the name band at y=1640
const ST = { headShare: 0.44, headTop: 0.04 };

const WARM = greeting(
  { title: "#7A1F00", greet: "#C2410C", accent: "#F59E0B", body: "#3A1A00" },
  GREET.wishes,
);
const LIGHT = greeting(
  { title: "#FFD166", greet: "#FFE7C2", accent: "#F59E0B", body: "#FFF1D6" },
  GREET.wishes,
);
const NATIONAL = greeting(
  { title: "#9A3412", greet: "#C2410C", accent: "#15803D", body: "#1E293B" },
  GREET.wishes,
);
const COMMEM = greeting(
  { title: "#1C1917", greet: "#78716C", accent: "#A16207", body: "#292524" },
  GREET.tribute,
);
const CONGRATS = greeting(
  { title: "#831843", greet: "#BE185D", accent: "#F59E0B", body: "#4A044E" },
  GREET.congrats,
);
const SOLEMN: Palette = { title: "#374151", greet: "#6B7280", accent: "#9CA3AF", body: "#4B5563" };

interface Def {
  id: string;
  categories: TemplateSpec["categories"];
  tone: TemplateSpec["tone"];
  bg: Bg;
  /** Rectangles the background must keep clear (confetti etc.). */
  avoid?: Record<F, [number, number, number, number][]>;
  layers: Record<F, unknown[]>;
  version?: number;
  kinds?: ("occasion" | "recap")[];
}

const DEFS: Def[] = [
  {
    id: "festival-warm-01",
    categories: ["festival"],
    tone: "celebratory",
    bg: bgWarm,
    version: 3,
    layers: {
      square: [
        person(SQ_RIGHT, [650, 160, 370, 560], { glow: "#FFF7ED" }),
        WARM.square([100, 110, 480, 690]),
        plate(830, 250, "#7A1F00", "#FFFFFF", "#FFE7C2", { padX: 100, accent: "#F59E0B" }),
      ],
      story: [
        WARM.story(),
        person(ST_ZONE, [190, 780, 700, 800], { ...ST, glow: "#FFF7ED" }),
        plate(1640, 280, "#7A1F00", "#FFFFFF", "#FFE7C2", {
          align: "centre",
          nameSize: 68,
          desigSize: 40,
          accent: "#F59E0B",
        }),
      ],
    },
  },
  {
    id: "festival-light-01",
    categories: ["festival"],
    tone: "celebratory",
    bg: bgLight,
    version: 3,
    layers: {
      square: [
        person(SQ_LEFT, [60, 160, 370, 560], {
          glow: "#FFD166",
          frame: { border: { width: 8, color: "#FBBF24" } },
        }),
        LIGHT.square([500, 110, 500, 690]),
        plate(830, 250, "#3B0A0A", "#FFD166", "#FFE7C2", {
          opacity: 0.92,
          padX: 100,
          accent: "#FBBF24",
        }),
      ],
      story: [
        LIGHT.story(),
        person(ST_ZONE, [190, 780, 700, 800], {
          ...ST,
          glow: "#FFD166",
          frame: { border: { width: 8, color: "#FBBF24" } },
        }),
        plate(1640, 280, "#3B0A0A", "#FFD166", "#FFE7C2", {
          align: "centre",
          nameSize: 68,
          desigSize: 40,
          opacity: 0.92,
          accent: "#FBBF24",
        }),
      ],
    },
  },
  {
    id: "national-tricolour-01",
    categories: ["national"],
    tone: "celebratory",
    bg: bgTri,
    version: 3,
    layers: {
      square: [
        person(SQ_RIGHT, [650, 190, 380, 380], { frame: { shape: "circle", border: WHITE8 } }),
        NATIONAL.square([100, 110, 480, 690]),
        plate(830, 250, "#14532D", "#FFFFFF", "#DCFCE7", { padX: 100, accent: "#F97316" }),
      ],
      story: [
        NATIONAL.story(),
        person(ST_ZONE, [220, 800, 640, 640], {
          ...ST,
          frame: { shape: "circle", border: WHITE8 },
        }),
        plate(1640, 280, "#14532D", "#FFFFFF", "#DCFCE7", {
          align: "centre",
          nameSize: 68,
          desigSize: 40,
          accent: "#F97316",
        }),
      ],
    },
  },
  {
    id: "commemoration-portrait-01",
    categories: ["commemoration"],
    tone: "respectful",
    bg: bgCommem,
    version: 3,
    layers: {
      square: [
        person([20, 100, 500, 750], [60, 160, 430, 640], {
          frame: { shape: "rect", radius: 0, border: { width: 6, color: "#FFFFFF" } },
        }),
        COMMEM.square([560, 110, 440, 710]),
        plate(850, 230, "#292524", "#FFFFFF", "#D6D3D1", { padX: 100, accent: "#A16207" }),
      ],
      story: [
        COMMEM.story(),
        person(ST_ZONE, [150, 800, 780, 800], {
          ...ST,
          frame: { shape: "rect", radius: 0, border: { width: 6, color: "#FFFFFF" } },
        }),
        plate(1640, 280, "#292524", "#FFFFFF", "#D6D3D1", {
          align: "centre",
          nameSize: 68,
          desigSize: 40,
          accent: "#A16207",
        }),
      ],
    },
  },
  {
    id: "condolence-01",
    categories: ["condolence"],
    tone: "solemn",
    bg: bgCondolence,
    version: 2,
    layers: {
      square: [
        photo(90, 250, 300, 300, { shape: "circle", border: { width: 6, color: "#FFFFFF" } }),
        stack(
          [440, 110, 560, 710],
          [
            titleItem(SOLEMN, 96),
            greetItem(SOLEMN, GREET.condolence, 44),
            divider(SOLEMN),
            messageItem(SOLEMN, 50, 5),
          ],
        ),
        plate(850, 230, "#E5E7EB", "#111827", "#4B5563", { padX: 100 }),
      ],
      story: [
        stack(
          [90, 140, 900, 340],
          [titleItem(SOLEMN, 120), greetItem(SOLEMN, GREET.condolence, 52)],
          {
            align: "centre",
          },
        ),
        photo(290, 520, 500, 500, { shape: "circle", border: { width: 6, color: "#FFFFFF" } }),
        stack([90, 1070, 900, 500], [divider(SOLEMN, 140), messageItem(SOLEMN, 58, 5)], {
          align: "centre",
          valign: "top",
        }),
        plate(1640, 280, "#E5E7EB", "#111827", "#4B5563", {
          align: "centre",
          nameSize: 68,
          desigSize: 40,
        }),
      ],
    },
  },
  {
    id: "congratulation-01",
    categories: ["congratulation"],
    tone: "celebratory",
    bg: bgCongrats,
    avoid: { square: [[40, 140, 600, 600]], story: [[40, 220, 1000, 560]] },
    version: 3,
    layers: {
      square: [
        person(SQ_RIGHT, [650, 160, 370, 560], { frame: { radius: 48, border: WHITE8 } }),
        CONGRATS.square([100, 110, 480, 690]),
        plate(830, 250, "#9D174D", "#FFFFFF", "#FCE7F3", { padX: 100, accent: "#F59E0B" }),
      ],
      story: [
        CONGRATS.story(),
        person(ST_ZONE, [190, 780, 700, 800], { ...ST, frame: { radius: 48, border: WHITE8 } }),
        plate(1640, 280, "#9D174D", "#FFFFFF", "#FCE7F3", {
          align: "centre",
          nameSize: 68,
          desigSize: 40,
          accent: "#F59E0B",
        }),
      ],
    },
  },
  {
    id: "local-event-01",
    categories: ["local"],
    tone: "celebratory",
    bg: bgLocal,
    layers: {
      square: [
        photo(0, 130, 1080, 520, { shape: "rect", radius: 0, focus: "attention" }),
        occ(60, 665, 960, 110, "#FFFFFF", { size: 64, maxLines: 1 }),
        head(60, 780, 960, 130, "#D1FAE5", { size: 40, maxLines: 2 }),
        plate(930, 150, "#082F30", "#FFFFFF", "#A7F3D0", {
          nameSize: 44,
          desigSize: 28,
          lines: 1,
          padding: 24,
        }),
      ],
      story: [
        photo(0, 230, 1080, 900, { shape: "rect", radius: 0, focus: "attention" }),
        occ(60, 1160, 960, 190, "#FFFFFF", { size: 84, maxLines: 2 }),
        head(60, 1360, 960, 240, "#D1FAE5", { size: 48, maxLines: 3 }),
        plate(1640, 280, "#082F30", "#FFFFFF", "#A7F3D0"),
      ],
    },
  },
  {
    id: "recap-cover-01",
    categories: ["local"],
    tone: "celebratory",
    bg: bgRecap,
    kinds: ["recap"],
    version: 2,
    layers: {
      square: [
        photo(0, 0, 1080, 1080, { shape: "rect", radius: 0, focus: "attention" }),
        { type: "rect", x: 0, y: 590, w: 1080, h: 270, fill: "#000000", opacity: 0.55, radius: 0 },
        occ(60, 605, 960, 150, "#FFFFFF", { size: 68 }),
        head(60, 760, 960, 90, "#F3F4F6", { size: 36, maxLines: 2 }),
        plate(900, 180, "#000000", "#FFFFFF", "#E5E7EB", {
          opacity: 0.75,
          nameSize: 48,
          desigSize: 28,
          lines: 1,
          padding: 24,
        }),
      ],
      story: [
        photo(0, 0, 1080, 1920, { shape: "rect", radius: 0, focus: "attention" }),
        { type: "rect", x: 0, y: 1180, w: 1080, h: 400, fill: "#000000", opacity: 0.55, radius: 0 },
        occ(60, 1200, 960, 220, "#FFFFFF", { size: 88 }),
        head(60, 1430, 960, 130, "#F3F4F6", { size: 44, maxLines: 2 }),
        plate(1640, 280, "#000000", "#FFFFFF", "#E5E7EB", { opacity: 0.75 }),
      ],
    },
  },
];

for (const d of DEFS) {
  const spec = parseTemplate({
    id: d.id,
    version: d.version ?? 1,
    categories: d.categories,
    tone: d.tone,
    ...(d.kinds ? { kinds: d.kinds } : {}),
    backgroundAiGenerated: false,
    formats: Object.fromEntries(
      (["square", "story"] as const).map((f) => [
        f,
        { background: { file: `bg/${d.id}-${f}.svg` }, layers: d.layers[f] },
      ]),
    ),
  });
  for (const f of ["square", "story"] as const) {
    writeFileSync(path.join(OUT, "bg", `${d.id}-${f}.svg`), d.bg(f, d.avoid?.[f] ?? []));
  }
  writeFileSync(path.join(OUT, `${d.id}.json`), JSON.stringify(spec, null, 2) + "\n");
  console.log("wrote", d.id);
}
