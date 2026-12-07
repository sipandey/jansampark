import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// Bundled SIL OFL fonts (assets/fonts, licences alongside). docs/07: Devanagari text MUST go through
// Sharp's Pango/HarfBuzz text input, never SVG <text>.

export const ASSETS_DIR = path.join(process.cwd(), "assets");
export const FONTS_DIR = path.join(ASSETS_DIR, "fonts");

export type FontFamily = "Mukta" | "Noto Sans Devanagari" | "Noto Sans" | "Rozha One";
export const FONT_FAMILIES = ["Mukta", "Noto Sans Devanagari", "Noto Sans", "Rozha One"] as const;

interface FontFace {
  file: string;
  /** Pango family+style name that selects this exact face. */
  pango: string;
}

const FACES: Record<FontFamily, Record<number, FontFace>> = {
  Mukta: {
    500: { file: "Mukta_500Medium.ttf", pango: "Mukta Medium" },
    600: { file: "Mukta_600SemiBold.ttf", pango: "Mukta SemiBold" },
    700: { file: "Mukta_700Bold.ttf", pango: "Mukta Bold" },
    800: { file: "Mukta_800ExtraBold.ttf", pango: "Mukta ExtraBold" },
  },
  "Noto Sans Devanagari": {
    400: { file: "NotoSansDevanagari_400Regular.ttf", pango: "Noto Sans Devanagari" },
    500: { file: "NotoSansDevanagari_500Medium.ttf", pango: "Noto Sans Devanagari Medium" },
    700: { file: "NotoSansDevanagari_700Bold.ttf", pango: "Noto Sans Devanagari Bold" },
  },
  // Display face for big occasion titles (D-031), Devanagari + Latin, SIL OFL.
  "Rozha One": {
    400: { file: "RozhaOne_400Regular.ttf", pango: "Rozha One" },
  },
  "Noto Sans": {
    400: { file: "NotoSans_400Regular.ttf", pango: "Noto Sans" },
    600: { file: "NotoSans_600SemiBold.ttf", pango: "Noto Sans SemiBold" },
    700: { file: "NotoSans_700Bold.ttf", pango: "Noto Sans Bold" },
  },
};

export const hasFace = (family: string, weight: number): boolean =>
  Boolean((FACES as Record<string, Record<number, FontFace>>)[family]?.[weight]);

/** Default line advance / size per family (measured with the fontconfig backend, dpi 72), for `lineHeight`. */
export const NATURAL_ADVANCE: Record<FontFamily, number> = {
  Mukta: 1.67,
  "Rozha One": 1.43,
  "Noto Sans Devanagari": 1.31,
  "Noto Sans": 1.37,
};

export function fontFace(family: FontFamily, weight: number): { fontfile: string; pango: string } {
  const face = FACES[family][weight];
  if (!face) throw new Error(`No bundled face for ${family} ${weight}`);
  return { fontfile: path.join(FONTS_DIR, face.file), pango: face.pango };
}

let configured = false;

/**
 * Point fontconfig at ONLY the bundled fonts. Without this, the first text render scans every system
 * font (20+ s on macOS) and output would depend on whichever fonts the machine happens to have
 * (non-deterministic). Must run before the first Sharp text render in the process.
 */
export function ensureFontconfig(): void {
  if (configured) return;
  const dir = path.join(tmpdir(), "jansampark-fontconfig");
  mkdirSync(path.join(dir, "cache"), { recursive: true });
  const conf = `<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
  <dir>${FONTS_DIR}</dir>
  <cachedir>${path.join(dir, "cache")}</cachedir>
</fontconfig>
`;
  const file = path.join(dir, "fonts.conf");
  writeFileSync(file, conf);
  process.env.FONTCONFIG_FILE = file;
  // D-031: on macOS Pango matches through CoreText and ignores fontconfig, so every family silently fell back to a
  // system face locally (Linux, i.e. production, was right). Force the fontconfig backend so every OS renders the
  // bundled fonts and local previews match production.
  process.env.PANGOCAIRO_BACKEND ??= "fc";
  configured = true;
}
