// Generates the PWA icons (saffron tile with the letter "ज") through the same Pango text path as posters, so the
// Devanagari glyph is shaped correctly. Output is committed: public/icons/*, src/app/icon.png, src/app/apple-icon.png.
import { writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { fitText } from "../src/core/rendering/text";

const SAFFRON = "#C2410C";

async function tile(size: number, glyphRatio: number): Promise<Buffer> {
  const glyph = await fitText(
    "ज",
    { w: size, h: size },
    {
      font: "Mukta",
      weight: 800,
      color: "#FFFFFF",
      size: Math.round(size * glyphRatio),
      minSize: 8,
    },
  );
  const bg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" fill="${SAFFRON}"/></svg>`,
  );
  return sharp(bg)
    .composite([
      {
        input: glyph!.buf,
        left: Math.round((size - glyph!.width) / 2),
        top: Math.round((size - glyph!.height) / 2),
      },
    ])
    .png()
    .toBuffer();
}

async function main() {
  const out = (p: string, b: Buffer) => writeFileSync(path.join(process.cwd(), p), b);
  out("public/icons/icon-192.png", await tile(192, 0.62));
  out("public/icons/icon-512.png", await tile(512, 0.62));
  out("public/icons/maskable-512.png", await tile(512, 0.44)); // glyph inside the maskable safe zone (inner 80%)
  out("src/app/icon.png", await tile(64, 0.62));
  out("src/app/apple-icon.png", await tile(180, 0.62));
  console.log("icons written");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
