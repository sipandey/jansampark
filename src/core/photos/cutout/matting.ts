import { readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { ASSETS_DIR } from "@/core/rendering/fonts";

// D-030 B1/B2: portrait matting with MODNet (Apache-2.0, assets/models/modnet) on onnxruntime-web's WASM
// backend: runs in the function, no network, no native binary. The photo never leaves our server for this step.

type Ort = typeof import("onnxruntime-web");
let sessionP: Promise<{ ort: Ort; session: import("onnxruntime-web").InferenceSession }> | null =
  null;

export const MODEL_FILE = path.join("models", "modnet", "model.onnx");
const REF = 512; // MODNet reference size: short side 512, both sides multiples of 32

function load(assetsDir: string) {
  if (!sessionP) {
    sessionP = (async () => {
      const ort = await import("onnxruntime-web");
      ort.env.wasm.numThreads = 1; // serverless: no worker threads
      const session = await ort.InferenceSession.create(
        readFileSync(path.join(assetsDir, MODEL_FILE)),
      );
      return { ort, session };
    })().catch((e) => {
      sessionP = null;
      throw e;
    });
  }
  return sessionP;
}

const r32 = (v: number) => Math.max(32, Math.round(v / 32) * 32);

/** Raw alpha (one byte per pixel, w×h) for an RGB image already oriented and sized to w×h. */
export async function predictAlpha(
  rgb: Buffer,
  w: number,
  h: number,
  assetsDir = ASSETS_DIR,
): Promise<Uint8Array> {
  const { ort, session } = await load(assetsDir);
  const k = REF / Math.min(w, h);
  const mw = r32(w * k);
  const mh = r32(h * k);
  const small = await sharp(rgb, { raw: { width: w, height: h, channels: 3 } })
    .resize(mw, mh, { fit: "fill", kernel: "lanczos3" })
    .raw()
    .toBuffer();
  const plane = mw * mh;
  const input = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i++) {
    input[i] = small[i * 3]! / 127.5 - 1;
    input[plane + i] = small[i * 3 + 1]! / 127.5 - 1;
    input[2 * plane + i] = small[i * 3 + 2]! / 127.5 - 1;
  }
  const out = await session.run({
    [session.inputNames[0]!]: new ort.Tensor("float32", input, [1, 3, mh, mw]),
  });
  const m = out[session.outputNames[0]!]!.data as Float32Array;
  const bytes = Buffer.alloc(plane);
  for (let i = 0; i < plane; i++) bytes[i] = Math.max(0, Math.min(255, Math.round(m[i]! * 255)));
  const up = await sharp(bytes, { raw: { width: mw, height: mh, channels: 1 } })
    .resize(w, h, { fit: "fill", kernel: "cubic" })
    .extractChannel(0) // Sharp widens 1-channel raw input to 3 channels on output
    .raw()
    .toBuffer();
  return new Uint8Array(up.buffer, up.byteOffset, w * h);
}

// ---- B2: edge-aware refinement (guided filter, He et al. 2010) -------------------------------------------------

/** Box mean with radius r via a summed-area table. */
function boxMean(src: Float64Array, w: number, h: number, r: number): Float64Array {
  const sat = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += src[y * w + x]!;
      sat[(y + 1) * (w + 1) + x + 1] = sat[y * (w + 1) + x + 1]! + row;
    }
  }
  const out = new Float64Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h - 1, y + r);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w - 1, x + r);
      const s =
        sat[(y1 + 1) * (w + 1) + x1 + 1]! -
        sat[y0 * (w + 1) + x1 + 1]! -
        sat[(y1 + 1) * (w + 1) + x0]! +
        sat[y0 * (w + 1) + x0]!;
      out[y * w + x] = s / ((y1 - y0 + 1) * (x1 - x0 + 1));
    }
  }
  return out;
}

/**
 * Snaps the (upsampled, slightly soft) model matte to the photo's real edges: a grey-guided filter keeps alpha
 * transitions where the photo has an edge (hair, collar, ear) and flattens them where it has none.
 */
export function refineAlpha(
  alpha: Uint8Array,
  rgb: Buffer,
  w: number,
  h: number,
  opts: { r?: number; eps?: number } = {},
): Uint8Array {
  const r = opts.r ?? Math.max(2, Math.round(Math.max(w, h) / 220));
  const eps = opts.eps ?? 2e-3;
  const n = w * h;
  const I = new Float64Array(n);
  const p = new Float64Array(n);
  const Ip = new Float64Array(n);
  const II = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const g = (0.299 * rgb[i * 3]! + 0.587 * rgb[i * 3 + 1]! + 0.114 * rgb[i * 3 + 2]!) / 255;
    const a = alpha[i]! / 255;
    I[i] = g;
    p[i] = a;
    Ip[i] = g * a;
    II[i] = g * g;
  }
  const mI = boxMean(I, w, h, r);
  const mp = boxMean(p, w, h, r);
  const mIp = boxMean(Ip, w, h, r);
  const mII = boxMean(II, w, h, r);
  const A = new Float64Array(n);
  const B = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const cov = mIp[i]! - mI[i]! * mp[i]!;
    const v = mII[i]! - mI[i]! * mI[i]!;
    A[i] = cov / (v + eps);
    B[i] = mp[i]! - A[i]! * mI[i]!;
  }
  const mA = boxMean(A, w, h, r);
  const mB = boxMean(B, w, h, r);
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    let a = mA[i]! * I[i]! + mB[i]!;
    // Leave the confident interior and exterior alone; only the transition band follows the guide.
    const orig = p[i]!;
    if (orig > 0.97) a = Math.max(a, orig);
    else if (orig < 0.03) a = Math.min(a, orig);
    // Gentle contrast curve so faint background haze does not survive as a grey veil.
    a = (a - 0.04) / 0.92;
    out[i] = Math.max(0, Math.min(255, Math.round(a * 255)));
  }
  return out;
}

/**
 * B6 (edge decontamination): in the soft edge band a pixel's colour is part person, part room. Replace it with the
 * nearby pure-subject colour (alpha-weighted blur of the confident interior), keeping alpha. Pixels with
 * alpha ≥ 0.97 (the face and body interior) are returned unchanged.
 */
export async function decontaminate(
  rgb: Buffer,
  alpha: Uint8Array,
  w: number,
  h: number,
): Promise<Buffer> {
  const n = w * h;
  const sigma = Math.max(2, Math.max(w, h) / 250);
  const col = Buffer.alloc(n * 3);
  const cov = Buffer.alloc(n);
  for (let i = 0; i < n; i++) {
    if (alpha[i]! < 247) continue;
    col[i * 3] = rgb[i * 3]!;
    col[i * 3 + 1] = rgb[i * 3 + 1]!;
    col[i * 3 + 2] = rgb[i * 3 + 2]!;
    cov[i] = 255;
  }
  // Colour and coverage are blurred as separate images (no alpha channel, so Sharp does not premultiply), at two
  // widths: the wide pass reaches pixels deep in a soft hair band.
  const blur = async (buf: Buffer, channels: 1 | 3, s: number) =>
    (channels === 1
      ? sharp(buf, { raw: { width: w, height: h, channels } })
          .blur(s)
          .extractChannel(0)
      : sharp(buf, { raw: { width: w, height: h, channels } }).blur(s)
    )
      .raw()
      .toBuffer();
  const [colA, covA, colB, covB] = await Promise.all([
    blur(col, 3, sigma),
    blur(cov, 1, sigma),
    blur(col, 3, sigma * 3),
    blur(cov, 1, sigma * 3),
  ]);
  const out = Buffer.from(rgb);
  for (let i = 0; i < n; i++) {
    const a = alpha[i]!;
    if (a >= 247 || a === 0) continue;
    let c = covA[i]!;
    let src = colA;
    if (c < 8) {
      c = covB[i]!;
      src = colB;
    }
    if (c < 2) continue;
    // Blend toward the estimated subject colour the more "room" the pixel contains.
    const t = 1 - a / 255;
    for (let k = 0; k < 3; k++) {
      const fg = Math.min(255, (src[i * 3 + k]! * 255) / c);
      out[i * 3 + k] = Math.round(rgb[i * 3 + k]! * (1 - t) + fg * t);
    }
  }
  return out;
}
