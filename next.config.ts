import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Sharp is a native module; keep it out of the bundle (docs/07).
  serverExternalPackages: ["sharp"],
};

export default nextConfig;
