// `pnpm render:samples` — renders every template x format x language x {short,long} text into
// ./out/samples and a contact sheet ./out/samples/index.html for visual review (docs/07).
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { renderPoster } from "../src/core/rendering/poster";
import { formatsOf, loadTemplateFiles } from "../src/core/rendering/spec";
import { TEXTS } from "../tests/fixtures/rendering";
import { syntheticPortrait, syntheticScene } from "../tests/fixtures/images/synthetic";

const OUT = path.join(process.cwd(), "out", "samples");
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

async function main() {
  const templates = loadTemplateFiles(path.join(process.cwd(), "assets", "templates"));
  const portraits = [await syntheticPortrait(0), await syntheticPortrait(1)];
  const scene = await syntheticScene();
  let html = `<!doctype html><meta charset="utf-8"><title>Poster samples</title>
<style>body{font-family:system-ui;margin:16px;background:#eee}h2{margin:32px 0 8px}.row{display:flex;gap:12px;flex-wrap:wrap;align-items:flex-start}
figure{margin:0;background:#fff;padding:6px;border-radius:6px}figcaption{font-size:12px;color:#444;max-width:270px}img{display:block;width:270px;height:auto}
.warn{color:#b45309;font-weight:600}</style><h1>Poster contact sheet</h1>`;
  let slowest = 0;
  let count = 0;

  for (const t of templates) {
    html += `<h2>${t.id} v${t.version}</h2><div class="row">`;
    const photo =
      t.id === "local-event-01" || t.id === "recap-cover-01" ? scene : portraits[count % 2]!;
    mkdirSync(path.join(OUT, t.id), { recursive: true });
    for (const format of formatsOf(t)) {
      for (const lang of ["hi", "en"] as const) {
        for (const size of ["short", "long"] as const) {
          for (const label of [false, true]) {
            if (label && !(size === "short" && lang === "hi")) continue; // one flagged sample per format
            const t0 = performance.now();
            const out = await renderPoster({
              template: t,
              format,
              photo,
              texts: TEXTS[lang][size],
              lang,
              flags: { electionAiLabel: label },
            });
            const ms = Math.round(performance.now() - t0);
            slowest = Math.max(slowest, ms);
            const rel = `${t.id}/${format}-${lang}-${size}${label ? "-ailabel" : ""}.png`;
            writeFileSync(path.join(OUT, rel), out.png);
            const warn = out.truncated.length
              ? ` <span class="warn">truncated: ${out.truncated.join(", ")}</span>`
              : "";
            html += `<figure><img loading="lazy" src="${rel}"><figcaption>${format} · ${lang} · ${size}${label ? " · AI label" : ""} · ${ms} ms${warn}</figcaption></figure>`;
            count++;
          }
        }
      }
    }
    html += "</div>";
  }
  writeFileSync(path.join(OUT, "index.html"), html);
  console.log(`Rendered ${count} samples. Slowest: ${slowest} ms. Open out/samples/index.html`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
