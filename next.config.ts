import type { NextConfig } from "next";

// Fonts, templates and (D-030) the MODNet matting model plus onnxruntime-web's single WASM build are read at runtime;
// trace them into every function that can render a poster or prepare a photo (docs/07). Only the plain SIMD WASM
// build is shipped, not the whole 150 MB package.
const RENDER_FILES = [
  "./assets/fonts/**/*",
  "./assets/templates/**/*", // includes template captions
  "./assets/models/**/*",
  "./node_modules/onnxruntime-web/dist/ort.node.min.mjs",
  "./node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs",
  "./node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm",
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Native / WASM modules stay out of the bundle (docs/07, D-030).
  serverExternalPackages: ["sharp", "onnxruntime-web"],
  outputFileTracingIncludes: {
    "/api/jobs/tick": RENDER_FILES,
    "/api/admin/**": RENDER_FILES,
    "/api/revisions/**": RENDER_FILES,
    "/api/posts/**": RENDER_FILES,
    "/api/profiles/**": RENDER_FILES,
    "/api/wa/webhook": RENDER_FILES,
  },
  outputFileTracingExcludes: {
    // The browser/JSEP/JSPI builds are never used on the server.
    "/api/**": [
      "./node_modules/onnxruntime-web/dist/*.jsep.*",
      "./node_modules/onnxruntime-web/dist/*.jspi.*",
      "./node_modules/onnxruntime-web/dist/*.asyncify.*",
      "./node_modules/onnxruntime-web/dist/ort.all*",
      "./node_modules/onnxruntime-web/dist/ort.webgl*",
      "./node_modules/onnxruntime-web/dist/ort.webgpu*",
      "./node_modules/onnxruntime-web/dist/*.map",
    ],
  },
};

export default nextConfig;
