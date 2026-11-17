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
    layers: {
      square: [
        photo(650, 160, 370, 560, { border: WHITE8 }),
        occ(60, 150, 560, 180, "#7A1F00"),
        head(60, 350, 560, 370, "#3A1A00"),
        plate(830, 250, "#7A1F00", "#FFFFFF", "#FFE7C2"),
      ],
      story: [
        occ(60, 230, 960, 230, "#7A1F00", { size: 96, align: "centre" }),
        head(80, 480, 920, 260, "#3A1A00", { size: 58, align: "centre", maxLines: 4 }),
        photo(190, 780, 700, 800, { border: WHITE8 }),
        plate(1640, 280, "#7A1F00", "#FFFFFF", "#FFE7C2", { align: "centre" }),
      ],
    },
  },
  {
    id: "festival-light-01",
    categories: ["festival"],
    tone: "celebratory",
    bg: bgLight,
    layers: {
      square: [
        photo(60, 160, 370, 560, { border: { width: 8, color: "#FBBF24" } }),
        occ(470, 150, 550, 180, "#FFD166"),
        head(470, 350, 550, 370, "#FFF1D6"),
        plate(830, 250, "#3B0A0A", "#FFD166", "#FFE7C2", { opacity: 0.92 }),
      ],
      story: [
        occ(60, 230, 960, 230, "#FFD166", { size: 96, align: "centre" }),
        head(80, 480, 920, 260, "#FFF1D6", { size: 58, align: "centre", maxLines: 4 }),
        photo(190, 780, 700, 800, { border: { width: 8, color: "#FBBF24" } }),
        plate(1640, 280, "#3B0A0A", "#FFD166", "#FFE7C2", { align: "centre", opacity: 0.92 }),
      ],
    },
  },
  {
    id: "national-tricolour-01",
    categories: ["national"],
    tone: "celebratory",
    bg: bgTri,
    layers: {
      square: [
        photo(650, 190, 380, 380, { shape: "circle", border: WHITE8 }),
        occ(60, 150, 560, 180, "#9A3412"),
        head(60, 350, 560, 370, "#1E293B"),
        plate(830, 250, "#14532D", "#FFFFFF", "#DCFCE7"),
      ],
      story: [
        occ(60, 230, 960, 230, "#9A3412", { size: 96, align: "centre" }),
        head(80, 480, 920, 260, "#1E293B", { size: 58, align: "centre", maxLines: 4 }),
        photo(220, 800, 640, 640, { shape: "circle", border: WHITE8 }),
        plate(1640, 280, "#14532D", "#FFFFFF", "#DCFCE7", { align: "centre" }),
      ],
    },
  },
  {
    id: "commemoration-portrait-01",
    categories: ["commemoration"],
    tone: "respectful",
    bg: bgCommem,
    layers: {
      square: [
        photo(60, 160, 430, 640, {
          shape: "rect",
          radius: 0,
          border: { width: 6, color: "#FFFFFF" },
        }),
        occ(530, 150, 490, 220, "#1C1917", { size: 66 }),
        head(530, 390, 490, 400, "#292524", { size: 44 }),
        plate(850, 230, "#292524", "#FFFFFF", "#D6D3D1"),
      ],
      story: [
        occ(60, 230, 960, 230, "#1C1917", { size: 88, align: "centre" }),
        head(80, 480, 920, 200, "#292524", { size: 52, align: "centre", maxLines: 3 }),
        photo(150, 720, 780, 860, {
          shape: "rect",
          radius: 0,
          border: { width: 6, color: "#FFFFFF" },
        }),
        plate(1640, 280, "#292524", "#FFFFFF", "#D6D3D1", { align: "centre" }),
      ],
    },
  },
  {
    id: "condolence-01",
    categories: ["condolence"],
    tone: "solemn",
    bg: bgCondolence,
    layers: {
      square: [
        photo(60, 170, 300, 300, { shape: "circle", border: { width: 6, color: "#FFFFFF" } }),
        occ(400, 160, 620, 190, "#374151", { size: 64 }),
        head(400, 370, 620, 400, "#4B5563", { size: 46 }),
        plate(850, 230, "#E5E7EB", "#111827", "#4B5563"),
      ],
      story: [
        occ(60, 240, 960, 230, "#374151", { size: 84, align: "centre" }),
        photo(290, 520, 500, 500, { shape: "circle", border: { width: 6, color: "#FFFFFF" } }),
        head(80, 1070, 920, 480, "#4B5563", { size: 52, align: "centre", maxLines: 6 }),
        plate(1640, 280, "#E5E7EB", "#111827", "#4B5563", { align: "centre" }),
      ],
    },
  },
  {
    id: "congratulation-01",
    categories: ["congratulation"],
    tone: "celebratory",
    bg: bgCongrats,
    avoid: { square: [[40, 140, 600, 600]], story: [[40, 220, 1000, 560]] },
    layers: {
      square: [
        photo(650, 160, 370, 560, { radius: 48, border: WHITE8 }),
        occ(60, 150, 560, 180, "#831843"),
        head(60, 350, 560, 370, "#4A044E"),
        plate(830, 250, "#9D174D", "#FFFFFF", "#FCE7F3"),
      ],
      story: [
        occ(60, 230, 960, 230, "#831843", { size: 96, align: "centre" }),
        head(80, 480, 920, 260, "#4A044E", { size: 58, align: "centre", maxLines: 4 }),
        photo(190, 780, 700, 800, { radius: 48, border: WHITE8 }),
        plate(1640, 280, "#9D174D", "#FFFFFF", "#FCE7F3", { align: "centre" }),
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
