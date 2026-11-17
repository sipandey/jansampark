import sharp from "sharp";

// Synthetic placeholder images generated in code. No real people, ever (docs/11: "never commit photos of
// real people"). Silhouettes are abstract head-and-shoulders shapes, not likenesses.

const PALETTES = [
  { sky: ["#93C5FD", "#DBEAFE"], body: "#1E3A8A", head: "#92400E" },
  { sky: ["#FDE68A", "#FEF3C7"], body: "#7C2D12", head: "#78350F" },
] as const;

export async function syntheticPortrait(variant: 0 | 1 = 0, w = 800, h = 1000): Promise<Buffer> {
  const p = PALETTES[variant];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.sky[0]}"/><stop offset="1" stop-color="${p.sky[1]}"/></linearGradient></defs>
<rect width="${w}" height="${h}" fill="url(#s)"/>
<ellipse cx="${w / 2}" cy="${h * 1.02}" rx="${w * 0.46}" ry="${h * 0.38}" fill="${p.body}"/>
<rect x="${w * 0.44}" y="${h * 0.5}" width="${w * 0.12}" height="${h * 0.14}" fill="${p.head}"/>
<ellipse cx="${w / 2}" cy="${h * 0.36}" rx="${w * 0.17}" ry="${h * 0.15}" fill="${p.head}"/>
</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

/** An event-style scene (stage + crowd blobs, no identifiable faces). */
export async function syntheticScene(w = 1600, h = 1000): Promise<Buffer> {
  let crowd = "";
  for (let i = 0; i < 40; i++) {
    const x = ((i * 97) % w) + 20;
    const y = h * 0.72 + ((i * 53) % 150);
    crowd += `<circle cx="${x}" cy="${y}" r="${28 + (i % 4) * 5}" fill="${i % 2 ? "#374151" : "#4B5563"}"/>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FDBA74"/><stop offset="1" stop-color="#7C2D12"/></linearGradient></defs>
<rect width="${w}" height="${h}" fill="url(#s)"/>
<rect x="${w * 0.2}" y="${h * 0.3}" width="${w * 0.6}" height="${h * 0.3}" fill="#9A3412"/>
<rect x="${w * 0.2}" y="${h * 0.58}" width="${w * 0.6}" height="${h * 0.05}" fill="#431407"/>
${crowd}</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
