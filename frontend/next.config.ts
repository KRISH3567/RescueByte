import type { NextConfig } from "next";

const rawOrigin = process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8000";
const backendOrigin =
  rawOrigin.startsWith("http://") || rawOrigin.startsWith("https://")
    ? rawOrigin.replace(/\/+$/, "")
    : rawOrigin.includes(":")
      ? `http://${rawOrigin}`
      : `https://${rawOrigin}`;

const nextConfig: NextConfig = {
  reactStrictMode: true,
  images: {
    unoptimized: true,
  },
  async rewrites() {
    return [
      {
        source: "/api/v1/:path*",
        destination: `${backendOrigin}/api/v1/:path*`,
      },
      {
        source: "/docs",
        destination: `${backendOrigin}/docs`,
      },
      {
        source: "/openapi.json",
        destination: `${backendOrigin}/openapi.json`,
      },
    ];
  },
};

export default nextConfig;
