import path from "node:path";
import { existsSync } from "node:fs";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import { renderInputsHash, type RenderInputs } from "@/core/rendering/hash";
import { labelRect, renderPoster } from "@/core/rendering/poster";
import {
  FORMAT_NAMES,
  FORMAT_SIZES,
  formatsOf,
  loadTemplateFiles,
  parseTemplate,
  type TemplateSpec,
} from "@/core/rendering/spec";
import { planTemplateSync } from "@/core/rendering/templates-sync";
import { fitText } from "@/core/rendering/text";
import { syntheticPortrait, syntheticScene } from "../fixtures/images/synthetic";
import { TEXTS } from "../fixtures/rendering";
import { dhash, hamming } from "./phash";

const ASSETS = path.join(process.cwd(), "assets");
const templates = loadTemplateFiles(path.join(ASSETS, "templates"));
const byId = (id: string) => templates.find((t) => t.id === id)!;
let portrait: Buffer;
let scene: Buffer;
beforeAll(async () => {
  portrait = await syntheticPortrait(0);
  scene = await syntheticScene();
});
const photoFor = (t: TemplateSpec) =>
  t.id === "local-event-01" || t.id === "recap-cover-01" ? scene : portrait;

describe("template specs (docs/07)", () => {
  it("ships the starter templates, each with square and story and existing backgrounds", () => {
    expect(templates.map((t) => t.id).sort()).toEqual([
      "commemoration-portrait-01",
      "condolence-01",
      "congratulation-01",
      "festival-light-01",
      "festival-warm-01",
      "local-event-01",
      "national-tricolour-01",
      "recap-cover-01",
      "scene-custom-01", // D-024: only used for on-demand AI scene posts, never chosen automatically
      "vrat-amavasya-01", // D-032: tithi observances
      "vrat-ekadashi-01",
      "vrat-pitru-01",
      "vrat-purnima-01",
    ]);
    for (const t of templates) {
      expect(formatsOf(t), t.id).toEqual(["square", "story"]);
      for (const f of FORMAT_NAMES)
        expect(
          existsSync(path.join(ASSETS, "templates", t.formats[f]!.background.file)),
          `${t.id} ${f} bg`,
        ).toBe(true);
      expect(t.backgroundAiGenerated).toBe(t.id === "scene-custom-01");
    }
  });

  it("rejects layers outside the canvas, missing font faces and duplicate text roles", () => {
    const base = JSON.parse(JSON.stringify(byId("festival-warm-01")));
    type Loose = { formats: { square: { layers: Record<string, unknown>[] } } };
    const bad = (mutate: (t: Loose) => void) => {
      const t = JSON.parse(JSON.stringify(base));
      mutate(t);
      return () => parseTemplate(t);
    };
    expect(bad((t) => (t.formats.square.layers[0]!.x = 900))).toThrow(/canvas/);
    // layers[1] is the greeting stack (D-031); its first item is the occasion title.
    const title = (t: Loose) => (t.formats.square.layers[1]!.items as Record<string, unknown>[])[0]!;
    expect(bad((t) => (title(t).weight = 300))).toThrow(/no bundled face/);
    expect(bad((t) => t.formats.square.layers.push(t.formats.square.layers[1]!))).toThrow(
      /duplicate text role/,
    );
    expect(bad((t) => (title(t).color = "red"))).toThrow(/color/);
  });

  it("the condolence template has no celebratory colours or emoji", () => {
    const json = JSON.stringify(byId("condolence-01"));
    expect(json).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);
    expect(byId("condolence-01").tone).toBe("solemn");
  });
});

describe("renderPoster", () => {
  it("outputs exact format sizes as PNG and JPEG, deterministically (same inputs, same bytes)", async () => {
    const t = byId("festival-warm-01");
    for (const format of FORMAT_NAMES) {
      const input = {
        template: t,
        format,
        photo: portrait,
        texts: TEXTS.hi.short,
        lang: "hi" as const,
      };
      const a = await renderPoster(input);
      const b = await renderPoster(input);
      expect(a.png.equals(b.png)).toBe(true);
      expect(a.jpeg.equals(b.jpeg)).toBe(true);
      const { w, h } = FORMAT_SIZES[format];
      const meta = await sharp(a.png).metadata();
      expect([meta.width, meta.height, meta.format]).toEqual([w, h, "png"]);
      expect((await sharp(a.jpeg).metadata()).format).toBe("jpeg");
    }
  });

  it("renders every template, format and language with short and long text without truncating name or designation", async () => {
    for (const t of templates) {
      for (const format of FORMAT_NAMES) {
        for (const lang of ["hi", "en"] as const) {
          for (const size of ["short", "long"] as const) {
            const out = await renderPoster({
              template: t,
              format,
              photo: photoFor(t),
              texts: TEXTS[lang][size],
              lang,
            });
            expect(
              out.truncated.filter((x) => x === "name" || x === "designation"),
              `${t.id} ${format} ${lang} ${size}`,
            ).toEqual([]);
          }
        }
      }
    }
  }, 300_000); // every template x format x language x length: ~50 s here, longer on 2-core CI runners

  it("copes with a missing photo, markup characters and empty text", async () => {
    const t = byId("festival-warm-01");
    const texts = {
      occasion: "Tom & Jerry <b>Day</b>",
      headline: "",
      name: "A&B <Name>",
      designation: "",
    };
    const out = await renderPoster({
      template: t,
      format: "square",
      photo: null,
      texts,
      lang: "en",
    });
    expect(out.png.length).toBeGreaterThan(1000);
  });

  // docs/07: < 1.5 s per format on the Vercel Node runtime. Shared 2-core CI runners are slower, so CI
  // checks a looser 3 s ceiling that still catches a real regression; local runs keep the 1.5 s target.
  const RENDER_BUDGET_MS = process.env.CI ? 3000 : 1500;
  it("meets the performance target: < 1.5 s per format (warm; 3 s on CI)", async () => {
    const t = byId("festival-warm-01");
    await renderPoster({
      template: t,
      format: "story",
      photo: portrait,
      texts: TEXTS.hi.long,
      lang: "hi",
    }); // warm caches
    for (const format of FORMAT_NAMES) {
      const t0 = performance.now();
      await renderPoster({
        template: t,
        format,
        photo: portrait,
        texts: TEXTS.hi.long,
        lang: "hi",
      });
      expect(performance.now() - t0, format).toBeLessThan(RENDER_BUDGET_MS);
    }
  });
});

describe("Devanagari shaping (D-009)", () => {
  // Golden perceptual hashes of conjunct strings rendered with Mukta ExtraBold 96px on white. Re-captured for D-031:
  // the earlier goldens were taken on macOS, where Pango ignored fontconfig and drew a system fallback face.
  const GOLDEN: Record<string, string> = {
    क्षत्रिय: "b26a6e8a894a0b89",
    श्रद्धांजलि: "b6f7a5290a80e46a",
    द्वितीय: "98195a52b4cac9c8",
  };
  const render = async (text: string) => {
    const img = await fitText(
      text,
      { w: 1200, h: 400 },
      { font: "Mukta", weight: 800, color: "#000000", size: 96 },
    );
    return img!;
  };

  it.each(Object.keys(GOLDEN))(
    "%s renders as shaped conjuncts, not separate letters or tofu boxes",
    async (word) => {
      const shaped = await render(word);
      expect(shaped.width).toBeGreaterThan(60);
      // Breaking every conjunct with ZWNJ must change the picture; if HarfBuzz shaping were absent both would match.
      const broken = await render(word.replaceAll("्", "्‌"));
      expect(broken.buf.equals(shaped.buf)).toBe(false);
      expect(broken.width).toBeGreaterThan(shaped.width);
      // And it must match the reference rendering (tolerant of anti-aliasing).
      expect(
        hamming(await dhash(shaped.buf), GOLDEN[word]!),
        `${word} drifted from reference`,
      ).toBeLessThanOrEqual(6);
    },
  );

  it("matras and conjuncts survive in a full poster (headline contains them)", async () => {
    const out = await renderPoster({
      template: byId("commemoration-portrait-01"),
      format: "square",
      photo: portrait,
      lang: "hi",
      texts: {
        occasion: "श्रद्धांजलि",
        headline: "क्षत्रिय द्वितीय",
        name: "राजेश कुमार",
        designation: "विधायक",
      },
    });
    expect(out.truncated).toEqual([]);
  });
});

describe("text fitting", () => {
  const style = {
    font: "Mukta",
    weight: 600,
    color: "#000000",
    size: 52,
    minSize: 28,
    maxLines: 3,
  } as const;

  it("shrinks long text to fit the box and line limit", async () => {
    const long = "यह एक बहुत लंबा शीर्षक है जो छोटे डिब्बे में फिट होना चाहिए ताकि पोस्टर साफ दिखे";
    const img = (await fitText(long, { w: 500, h: 220 }, style))!;
    expect(img.height).toBeLessThanOrEqual(220);
    expect(img.width).toBeLessThanOrEqual(501);
    expect(img.size).toBeLessThan(52);
  });

  it("truncates with an ellipsis when even the minimum size cannot fit", async () => {
    const huge = Array(60).fill("अत्यधिक लंबा शब्द").join(" ");
    const img = (await fitText(huge, { w: 400, h: 120 }, style))!;
    expect(img.truncated).toBe(true);
    expect(img.height).toBeLessThanOrEqual(120);
  });

  it("returns null for empty text", async () => {
    expect(await fitText("   ", { w: 300, h: 100 }, style)).toBeNull();
  });
});

describe("election AI label (FR12)", () => {
  it("covers at least 10% of the poster area in both formats", () => {
    for (const format of FORMAT_NAMES) {
      const r = labelRect(format, { minAreaRatio: 0.1, position: "top" });
      const { w, h } = FORMAT_SIZES[format];
      expect((r.w * r.h) / (w * h), format).toBeGreaterThanOrEqual(0.1);
      expect((r.w * r.h) / (w * h), format).toBeLessThan(0.12);
    }
  });

  it("is drawn on flagged posters (even if the template has no label layer) and not otherwise", async () => {
    for (const t of templates) {
      for (const format of FORMAT_NAMES) {
        const base = {
          template: t,
          format,
          photo: photoFor(t),
          texts: TEXTS.en.short,
          lang: "en" as const,
        };
        const plain = await renderPoster(base);
        const flagged = await renderPoster({ ...base, flags: { electionAiLabel: true } });
        const r = labelRect(format, { minAreaRatio: 0.1, position: "top" });
        // A thin strip at the left edge of the label band is solid #111111 only when flagged.
        const solid = async (png: Buffer) => {
          const { data, info } = await sharp(png)
            .extract({ left: 2, top: 2, width: 6, height: r.h - 4 })
            .raw()
            .toBuffer({ resolveWithObject: true });
          for (let o = 0; o < data.length; o += info.channels) {
            if (data[o] !== 0x11 || data[o + 1] !== 0x11 || data[o + 2] !== 0x11) return false;
          }
          return true;
        };
        expect(await solid(flagged.png), `${t.id} ${format} flagged`).toBe(true);
        expect(await solid(plain.png), `${t.id} ${format} plain`).toBe(false);
      }
    }
  });
});

describe("render_inputs_hash (FR6)", () => {
  const base: RenderInputs = {
    templateId: "festival-warm-01",
    templateVersion: 1,
    photoId: "p1",
    headline: "h",
    occasionName: "o",
    name: "n",
    designation: "d",
    lang: "hi",
    aiLabel: false,
  };

  it("is stable and sensitive to every input that changes the image", () => {
    const h = renderInputsHash(base);
    expect(renderInputsHash({ ...base })).toBe(h);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    const changes: Partial<RenderInputs>[] = [
      { templateId: "x" },
      { templateVersion: 2 },
      { photoId: "p2" },
      { photoId: null },
      { headline: "h2" },
      { occasionName: "o2" },
      { name: "n2" },
      { designation: "d2" },
      { lang: "en" },
      { aiLabel: true },
    ];
    for (const c of changes)
      expect(renderInputsHash({ ...base, ...c }), JSON.stringify(c)).not.toBe(h);
  });

  it("has no caption input: caption-only edits cannot change it", () => {
    expect(Object.keys(base)).not.toContain("caption");
  });
});

describe("templates:sync planning", () => {
  const warm = byId("festival-warm-01");
  const row = (t: TemplateSpec) => ({
    id: t.id,
    version: t.version,
    spec: JSON.parse(JSON.stringify(t)),
  });

  it("inserts new templates and leaves identical ones alone", () => {
    expect(planTemplateSync([], [warm]).map((a) => a.type)).toEqual(["insert"]);
    expect(planTemplateSync([row(warm)], [warm]).map((a) => a.type)).toEqual(["unchanged"]);
  });

  it("requires a version bump for any spec change", () => {
    const edited = { ...warm, tone: "solemn" as const };
    expect(planTemplateSync([row(warm)], [edited])[0]).toMatchObject({
      type: "error",
      id: warm.id,
    });
    const bumped = { ...edited, version: warm.version + 1 };
    expect(planTemplateSync([row(warm)], [bumped])[0]).toMatchObject({ type: "update" });
  });

  it("treats a stored spec that no longer parses as changed", () => {
    const stored = { id: warm.id, version: warm.version, spec: {} };
    expect(planTemplateSync([stored], [warm])[0]!.type).toBe("error");
    expect(planTemplateSync([stored], [{ ...warm, version: warm.version + 1 }])[0]!.type).toBe(
      "update",
    );
  });
});

describe("greeting stack and typography (D-031)", () => {
  const warm = byId("festival-warm-01");
  const stackOf = (t: TemplateSpec) =>
    t.formats.square!.layers.find((l) => l.type === "stack") as Extract<
      TemplateSpec["formats"]["square"],
      object
    >["layers"][number] & { type: "stack" };

  it("greeting templates keep text clear of the frame (≥ 90 px margin) and use the display face for the title", () => {
    for (const id of ["festival-warm-01", "national-tricolour-01", "congratulation-01"]) {
      const s = stackOf(byId(id));
      expect(s.x).toBeGreaterThanOrEqual(90);
      const title = s.items.find((i) => i.kind === "text" && i.role === "occasion");
      expect(title).toMatchObject({ font: "Rozha One" });
    }
  });

  it("a long occasion name shrinks the stack instead of being cut off", async () => {
    const out = await renderPoster({
      template: warm,
      format: "square",
      photo: portrait,
      texts: {
        ...TEXTS.hi.short,
        occasion: "डॉ. भीमराव अम्बेडकर जयंती",
        headline: "संविधान निर्माता बाबासाहेब को कोटि-कोटि नमन",
      },
      lang: "hi",
    });
    expect(out.truncated).toEqual([]);
  });

  it("drops the greeting line on a topic post with no occasion", async () => {
    const base = {
      template: warm,
      format: "square" as const,
      photo: portrait,
      lang: "hi" as const,
    };
    const withOcc = await renderPoster({ ...base, texts: { ...TEXTS.hi.short } });
    const noOcc = await renderPoster({ ...base, texts: { ...TEXTS.hi.short, occasion: "" } });
    expect(withOcc.png.equals(noOcc.png)).toBe(false);
    expect(noOcc.truncated).toEqual([]);
  });

  it("forces Pango's fontconfig backend so the bundled fonts are used on every OS", async () => {
    await fitText(
      "अ",
      { w: 200, h: 200 },
      { font: "Mukta", weight: 600, color: "#000000", size: 20 },
    );
    expect(process.env.PANGOCAIRO_BACKEND).toBe("fc");
  });

  it("renders different families differently (the display face is really used)", async () => {
    const style = { weight: 400, color: "#000000", size: 60 } as const;
    const a = await fitText("क्रिसमस", { w: 800, h: 300 }, { ...style, font: "Rozha One" });
    const b = await fitText(
      "क्रिसमस",
      { w: 800, h: 300 },
      { ...style, font: "Noto Sans Devanagari" },
    );
    expect(a!.buf.equals(b!.buf)).toBe(false);
  });

  it("balanced wrapping avoids a single-word last line", async () => {
    const style = { font: "Mukta" as const, weight: 700, color: "#000000", size: 60, maxLines: 3 };
    const text = "प्रेम और शांति का पर्व मंगलमय हो";
    const plain = await fitText(text, { w: 700, h: 400 }, style);
    const even = await fitText(text, { w: 700, h: 400 }, { ...style, balance: true });
    expect(even!.width).toBeLessThanOrEqual(plain!.width);
    expect(even!.height).toBe(plain!.height); // same line count
  });
});
