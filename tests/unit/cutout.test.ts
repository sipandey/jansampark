import path from "node:path";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import { makeCutout, type Cutout, type MatteFn } from "@/core/photos/cutout";
import { analyseMatte, keepLargestSubject } from "@/core/photos/cutout/geometry";
import { predictAlpha } from "@/core/photos/cutout/matting";
import { faceCrop, placeCutout } from "@/core/rendering/cutout-layer";
import { renderPoster } from "@/core/rendering/poster";
import { loadTemplateFiles, type PhotoLayer } from "@/core/rendering/spec";
import { syntheticPortrait } from "../fixtures/images/synthetic";
import { TEXTS } from "../fixtures/rendering";

// D-030: subject cutout pipeline. The matting model is replaced by a colour-key matte on the synthetic portraits
// (no real people in fixtures, docs/11); one test runs the real MODNet model locally to prove it loads (no network).

const W = 400;
const H = 500;

/** Synthetic matte: head ellipse on a neck on wide shoulders that run off the bottom. */
function bustMatte(opts: { headTop?: number; stray?: boolean } = {}) {
  const a = new Uint8Array(W * H);
  const top = opts.headTop ?? 100;
  const hcx = 200;
  const hcy = top + 70; // head 140 tall, 110 wide
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const inHead = ((x - hcx) / 55) ** 2 + ((y - hcy) / 70) ** 2 <= 1;
      const inNeck = y >= hcy + 50 && y <= hcy + 95 && Math.abs(x - hcx) <= 30;
      const inBody = y > hcy + 95 && Math.abs(x - hcx) <= Math.min(195, 60 + (y - hcy - 95) * 2);
      const stray = opts.stray && x > 360 && x < 390 && y > 20 && y < 50;
      if (inHead || inNeck || inBody || stray) a[y * W + x] = 255;
    }
  return a;
}

describe("matte geometry (D-030 B3)", () => {
  it("finds the head from the silhouette's edge profile: hair top to chin, not the shoulders", () => {
    const g = analyseMatte(bustMatte(), W, H);
    expect(g.person).toBe(true);
    expect(g.head).not.toBeNull();
    const h = g.head!;
    expect(h.y).toBeGreaterThanOrEqual(98);
    expect(h.y).toBeLessThanOrEqual(104);
    expect(h.x).toBeGreaterThanOrEqual(140); // head width ~110, not the 390 px shoulders
    expect(h.x + h.w).toBeLessThanOrEqual(260);
    expect(h.y + h.h).toBeGreaterThan(220); // chin around y=240
    expect(h.y + h.h).toBeLessThan(270);
    expect(g.bottomOpen).toBe(true);
    expect(g.headClipped).toBe(false);
  });

  it("flags a head the photo already cut at the top", () => {
    const g = analyseMatte(bustMatte({ headTop: -40 }), W, H);
    expect(g.headClipped).toBe(true);
  });

  it("keeps only the largest subject, so stray blobs never reach the poster", () => {
    const a = bustMatte({ stray: true });
    keepLargestSubject(a, W, H, 0);
    expect(a[30 * W + 370]).toBe(0);
    expect(a[200 * W + 200]).toBe(255);
  });

  it("reports no person for an empty matte", () => {
    const g = analyseMatte(new Uint8Array(W * H), W, H);
    expect(g.person).toBe(false);
    expect(g.head).toBeNull();
  });
});

const meta = (over: Partial<Cutout["meta"]> = {}): Cutout["meta"] => ({
  version: "cutout-v1",
  width: 400,
  height: 500,
  subject: { x: 0, y: 20, w: 400, h: 480 },
  head: { x: 145, y: 20, w: 110, h: 140 },
  coverage: 0.4,
  headClipped: false,
  bottomOpen: true,
  leftOpen: false,
  rightOpen: false,
  person: true,
  headLuma: 0.5,
  source: { width: 400, height: 520, crop: { x: 0, y: 20, w: 400, h: 500 } },
  ...over,
});
const layer = (over: Partial<PhotoLayer> = {}): PhotoLayer => ({
  type: "photo",
  x: 590,
  y: 100,
  w: 490,
  h: 730,
  shape: "rounded",
  radius: 32,
  focus: "face-top",
  mode: "cutout",
  headShare: 0.34,
  headTop: 0.1,
  ...over,
});

describe("cutout placement (D-030 B5)", () => {
  it("places the head by share and anchor, fully inside the layer box", () => {
    const p = placeCutout(layer({ headShare: 0.3 }), meta({ bottomOpen: false }));
    expect(p.head.h).toBeCloseTo(0.3 * 730, -1);
    expect(p.head.y).toBeCloseTo(100 + 0.1 * 730, -1);
    expect(p.head.x + p.head.w / 2).toBeCloseTo(590 + 245, -1);
    expect(p.head.x).toBeGreaterThanOrEqual(590);
    expect(p.head.x + p.head.w).toBeLessThanOrEqual(1080);
  });

  it("grows a bust so its cut edge reaches the layer bottom (no floating torso)", () => {
    const p = placeCutout(layer(), meta());
    expect(p.top + p.scale * 500).toBeGreaterThanOrEqual(100 + 730 - 2);
    expect(p.fadeBottom).toBe(false);
  });

  it("never lets the head outgrow the layer, even for a tiny head share target", () => {
    const p = placeCutout(layer({ w: 120, headShare: 0.8 }), meta());
    expect(p.head.w).toBeLessThanOrEqual(120);
    expect(p.head.x).toBeGreaterThanOrEqual(590);
  });

  it("face-aware framing keeps the whole head inside the crop", () => {
    const c = faceCrop({ w: 900, h: 1600 }, { x: 0.24, y: 0.27, w: 0.57, h: 0.43 }, 370 / 560);
    const head = { x: 0.24 * 900, y: 0.27 * 1600, w: 0.57 * 900, h: 0.43 * 1600 };
    expect(c.y).toBeLessThanOrEqual(head.y);
    expect(c.y + c.h).toBeGreaterThanOrEqual(head.y + head.h);
    expect(c.x).toBeGreaterThanOrEqual(0);
    expect(c.x + c.w).toBeLessThanOrEqual(900);
  });
});

describe("cutout render (D-030 B6/B7/B9)", () => {
  const templates = loadTemplateFiles(path.join(process.cwd(), "assets", "templates"));
  const warm = templates.find((t) => t.id === "festival-warm-01")!;
  let portrait: Buffer;
  let cutout: Cutout;
  // Colour key: the synthetic portrait's sky is light blue; everything else is the subject.
  const keyMatte: MatteFn = async (rgb, w, h) => {
    const a = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const [r, g, b] = [rgb[i * 3]!, rgb[i * 3 + 1]!, rgb[i * 3 + 2]!];
      a[i] = b > 200 && g > 180 && r > 130 ? 0 : 255;
    }
    return a;
  };
  beforeAll(async () => {
    portrait = await syntheticPortrait(0);
    cutout = await makeCutout(portrait, keyMatte);
  });

  it("builds a transparent cutout with head geometry from a portrait", async () => {
    expect(cutout.meta.person).toBe(true);
    expect(cutout.meta.head).not.toBeNull();
    const { data, info } = await sharp(cutout.png).raw().toBuffer({ resolveWithObject: true });
    expect(info.channels).toBe(4);
    expect(data[3]).toBe(0); // top-left corner is background: transparent
  });

  it("cutout templates never show the photo's own background", async () => {
    const out = await renderPoster({
      template: warm,
      format: "square",
      photo: portrait,
      cutout,
      texts: TEXTS.hi.short,
      lang: "hi",
    });
    const { data, info } = await sharp(out.png)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    let skyLike = 0;
    for (let i = 0; i < info.width * info.height; i++) {
      const [r, g, b] = [data[i * 3]!, data[i * 3 + 1]!, data[i * 3 + 2]!];
      if (b > 220 && g > 190 && r > 130 && r < 200) skyLike++; // the synthetic sky's light blue
    }
    expect(skyLike).toBeLessThan(50);
  });

  it("falls back to the framed photo when there is no single clear person", async () => {
    const none = { ...cutout, meta: { ...cutout.meta, person: false } };
    const a = await renderPoster({
      template: warm,
      format: "square",
      photo: portrait,
      cutout: none,
      texts: TEXTS.hi.short,
      lang: "hi",
    });
    const b = await renderPoster({
      template: warm,
      format: "square",
      photo: portrait,
      cutout,
      texts: TEXTS.hi.short,
      lang: "hi",
    });
    expect(a.png.equals(b.png)).toBe(false);
    // The frame box (650,160,370,560) has its white border at its left edge.
    const { data } = await sharp(a.png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const px = (x: number, y: number) => data.subarray((y * 1080 + x) * 3, (y * 1080 + x) * 3 + 3);
    expect([...px(652, 440)]).toEqual([255, 255, 255]);
  });
});

describe("MODNet matting model (D-030 B1)", () => {
  it("loads from assets and returns a full-size alpha matte without network", async () => {
    const { data, info } = await sharp(await syntheticPortrait(1, 320, 400))
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const a = await predictAlpha(data, info.width, info.height);
    expect(a.length).toBe(320 * 400);
  });
});
