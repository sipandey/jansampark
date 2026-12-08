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

// D-033: one id per deployment (a redeploy of the same commit gets a new one), inlined as NEXT_PUBLIC_BUILD_ID so the
// installed app can notice a newer deployment and reload.
const BUILD_ID =
  process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA || process.env.NEXT_PUBLIC_BUILD_ID || "dev";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  env: { NEXT_PUBLIC_BUILD_ID: BUILD_ID },
  // The service worker must never be served from an HTTP cache, or phones keep the old one (D-033).
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "cache-control", value: "no-cache, no-store, must-revalidate" },
          { key: "service-worker-allowed", value: "/" },
        ],
      },
    ];
  },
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
