import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Sharp is a native module; keep it out of the bundle (docs/07).
  serverExternalPackages: ["sharp"],
  // Fonts and template assets are read at runtime; make sure serverless bundles include them (docs/07).
  outputFileTracingIncludes: {
    "/api/jobs/tick": ["./assets/fonts/**/*", "./assets/templates/**/*"], // includes template captions
    "/api/admin/run-plan": ["./assets/templates/**/*"],
    "/api/revisions/**": ["./assets/fonts/**/*", "./assets/templates/**/*"],
  },
};

export default nextConfig;
