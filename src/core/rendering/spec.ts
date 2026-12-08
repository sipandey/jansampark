import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { FONT_FAMILIES, hasFace } from "./fonts";

// Template spec format (docs/07). The JSON files in assets/templates/ are the source of truth and are
// mirrored into templates.spec by `pnpm templates:sync`.

export const FORMAT_SIZES = {
  square: { w: 1080, h: 1080 },
  story: { w: 1080, h: 1920 },
} as const;
export type FormatName = keyof typeof FORMAT_SIZES;
export const FORMAT_NAMES = ["square", "story"] as const;

const color = z.string().regex(/^#[0-9A-Fa-f]{6}$/, "color must be #RRGGBB");
const box = {
  x: z.number().int(),
  y: z.number().int(),
  w: z.number().int().positive(),
  h: z.number().int().positive(),
};
const fontRef = {
  font: z.enum(FONT_FAMILIES),
  weight: z.number().int(),
  size: z.number().int().positive(),
  minSize: z.number().int().positive().optional(),
  color,
  /** D-031: line height as a multiple of the size (tightens display faces with tall default metrics). */
  lineHeight: z.number().min(0.8).max(2).optional(),
  /** D-031: balanced line breaks (no orphan last word). */
  balance: z.boolean().optional(),
};
const align = z.enum(["left", "centre", "right"]);

const photoLayer = z.object({
  type: z.literal("photo"),
  ...box,
  shape: z.enum(["rect", "rounded", "circle"]).default("rect"),
  radius: z.number().int().nonnegative().default(0),
  border: z.object({ width: z.number().int().positive(), color }).optional(),
  focus: z.enum(["attention", "face-top", "center"]).default("attention"),
  /**
   * D-030: `cutout` places the person (background removed) by the head and blends them into the art; it falls back
   * to `frame` (shape, border, face-aware crop) when the photo has no single clear person.
   */
  mode: z.enum(["frame", "cutout"]).default("frame"),
  /** Cutout: head height as a share of the layer height, head top offset, head centre across the layer. */
  headShare: z.number().min(0.1).max(0.8).optional(),
  headTop: z.number().min(0).max(0.5).optional(),
  anchorX: z.number().min(0).max(1).optional(),
  /** Cutout: backlight colour behind the head (null = none), contact shadow, sticker outline. */
  glow: color.nullable().optional(),
  shadow: z.boolean().optional(),
  outline: z.object({ width: z.number().int().positive(), color }).optional(),
  /** Cutout: where the framed fallback goes (the cutout zone is usually larger than a tidy frame). */
  frameBox: z.object(box).optional(),
});
const textLayer = z.object({
  type: z.literal("text"),
  role: z.enum(["occasion", "headline"]),
  ...box,
  ...fontRef,
  align: align.default("left"),
  valign: z.enum(["top", "middle", "bottom"]).default("top"),
  maxLines: z.number().int().positive().optional(),
});
const rectLayer = z.object({
  type: z.literal("rect"),
  ...box,
  fill: color,
  opacity: z.number().min(0).max(1).default(1),
  radius: z.number().int().nonnegative().default(0),
});
const nameStyle = z.object({ ...fontRef, maxLines: z.number().int().positive().default(1) });

// D-031: a vertical stack of text items that flows (no fixed per-line boxes): items keep their order and gaps,
// the whole stack scales down together until it fits, and it is aligned inside its box. This keeps a one-word
// occasion and a two-line one equally well composed.
const localized = z.object({ hi: z.string().min(1), en: z.string().min(1) });
const stackText = z.object({
  kind: z.literal("text"),
  /** occasion / headline come from the post; `static` is fixed reviewed copy (e.g. a greeting line). */
  role: z.enum(["occasion", "headline", "static"]),
  text: localized.optional(),
  /** Drop this item when the post has no occasion (topic posts): a greeting needs something to greet. */
  requiresOccasion: z.boolean().default(false),
  ...fontRef,
  maxLines: z.number().int().positive().default(2),
  gapAfter: z.number().int().nonnegative().optional(),
});
const stackDivider = z.object({
  kind: z.literal("divider"),
  w: z.number().int().positive(),
  h: z.number().int().positive(),
  color,
  gapAfter: z.number().int().nonnegative().optional(),
});
const stackLayer = z.object({
  type: z.literal("stack"),
  ...box,
  align: align.default("left"),
  valign: z.enum(["top", "middle", "bottom"]).default("middle"),
  gap: z.number().int().nonnegative().default(24),
  items: z.array(z.discriminatedUnion("kind", [stackText, stackDivider])).min(1),
});
const nameplateLayer = z.object({
  type: z.literal("nameplate"),
  ...box,
  fill: color,
  opacity: z.number().min(0).max(1).default(1),
  align: align.default("left"),
  padding: z.number().int().nonnegative().default(40),
  /** Horizontal text inset (defaults to `padding`), so the name lines up with the text column above. */
  padX: z.number().int().nonnegative().optional(),
  /** A thin accent stripe along the top edge of the band. */
  accent: z.object({ color, h: z.number().int().positive() }).optional(),
  name: nameStyle,
  designation: nameStyle,
});
const logoLayer = z.object({
  type: z.literal("logo"),
  ...box,
  optional: z.boolean().default(true),
});
const labelLayer = z.object({
  type: z.literal("label"),
  text: z.string().optional(),
  minAreaRatio: z.number().min(0.1).max(0.5).default(0.1),
  position: z.enum(["top", "bottom"]).default("top"),
  onlyWhen: z.literal("election_ai_label").default("election_ai_label"),
});

export const layerSchema = z.discriminatedUnion("type", [
  photoLayer,
  textLayer,
  rectLayer,
  nameplateLayer,
  stackLayer,
  logoLayer,
  labelLayer,
]);
export type Layer = z.infer<typeof layerSchema>;
export type PhotoLayer = z.infer<typeof photoLayer>;
export type TextLayer = z.infer<typeof textLayer>;
export type NameplateLayer = z.infer<typeof nameplateLayer>;
export type LabelLayer = z.infer<typeof labelLayer>;
export type StackLayer = z.infer<typeof stackLayer>;

const formatSpec = z.object({
  background: z.object({ file: z.string().min(1) }),
  layers: z.array(layerSchema).min(1),
});

export const templateSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
    version: z.number().int().positive(),
    categories: z
      .array(
        z.enum([
          "festival",
          "national",
          "commemoration",
          "local",
          "condolence",
          "congratulation",
          "vrat",
        ]),
      )
      .min(1),
    /** Exact slugs, or `*-suffix` patterns (D-032: `*-ekadashi` matches every named Ekadashi). */
    occasionSlugs: z
      .array(z.string().regex(/^(\*-)?[a-z0-9]+(-[a-z0-9]+)*$/, "a slug or a *-suffix pattern"))
      .optional(),
    tone: z.enum(["celebratory", "solemn", "respectful"]),
    /** Which kinds of post this template may be chosen for (recap covers are never used for occasions). */
    kinds: z
      .array(z.enum(["occasion", "recap", "scene"]))
      .min(1)
      .default(["occasion"]),
    backgroundAiGenerated: z.boolean().default(false),
    formats: z.object({ square: formatSpec, story: formatSpec }).partial(),
  })
  .superRefine((t, ctx) => {
    for (const fmt of FORMAT_NAMES) {
      const f = t.formats[fmt];
      if (!f) continue;
      const { w: W, h: H } = FORMAT_SIZES[fmt];
      f.layers.forEach((l, i) => {
        const at = ["formats", fmt, "layers", i];
        const fb = l.type === "photo" ? l.frameBox : undefined;
        if (fb && (fb.x < 0 || fb.y < 0 || fb.x + fb.w > W || fb.y + fb.h > H)) {
          ctx.addIssue({
            code: "custom",
            path: at,
            message: `frameBox exceeds the ${W}x${H} canvas`,
          });
        }
        if ("x" in l && (l.x < 0 || l.y < 0 || l.x + l.w > W || l.y + l.h > H)) {
          ctx.addIssue({
            code: "custom",
            path: at,
            message: `${l.type} layer exceeds the ${W}x${H} canvas`,
          });
        }
        const fonts =
          l.type === "text"
            ? [l]
            : l.type === "nameplate"
              ? [l.name, l.designation]
              : l.type === "stack"
                ? l.items.flatMap((i) => (i.kind === "text" ? [i] : []))
                : [];
        for (const fnt of fonts) {
          if (!hasFace(fnt.font, fnt.weight)) {
            ctx.addIssue({
              code: "custom",
              path: at,
              message: `no bundled face for ${fnt.font} ${fnt.weight}`,
            });
          }
        }
      });
      f.layers.forEach((l, i) => {
        if (l.type !== "stack") return;
        l.items.forEach((it, j) => {
          if (it.kind === "text" && it.role === "static" && !it.text)
            ctx.addIssue({
              code: "custom",
              path: ["formats", fmt, "layers", i, "items", j],
              message: "a static stack item needs text in hi and en",
            });
        });
      });
      const roles = [
        ...f.layers.filter((l) => l.type === "text").map((l) => (l as TextLayer).role),
        ...f.layers.flatMap((l) =>
          l.type === "stack"
            ? l.items.flatMap((i) => (i.kind === "text" && i.role !== "static" ? [i.role] : []))
            : [],
        ),
      ];
      if (new Set(roles).size !== roles.length) {
        ctx.addIssue({ code: "custom", path: ["formats", fmt], message: "duplicate text role" });
      }
    }
  });

export type TemplateSpec = z.infer<typeof templateSchema>;

export function parseTemplate(json: unknown): TemplateSpec {
  return templateSchema.parse(json);
}

export function loadTemplateFiles(dir: string): TemplateSpec[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => {
      const spec = parseTemplate(JSON.parse(readFileSync(path.join(dir, f), "utf8")));
      if (`${spec.id}.json` !== f)
        throw new Error(`${f}: file name must match template id "${spec.id}"`);
      return spec;
    });
}

export const formatsOf = (t: TemplateSpec): FormatName[] =>
  FORMAT_NAMES.filter((f) => t.formats[f]);
