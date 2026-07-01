import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  reactStrictMode: true,
  typescript: {
    // Ignore TS errors during build (already checked via `bun run typecheck`)
    ignoreBuildErrors: true,
  },
  images: {
    // Allow external image domains if needed
    remotePatterns: [
      {
        protocol: "https",
        hostname: "z-cdn.chatglm.cn",
      },
    ],
  },
};

export default nextConfig;
