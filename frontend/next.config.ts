import type { NextConfig } from "next";

const rawOrigin = process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8000";
const backendOrigin =
  rawOrigin.startsWith("http://") || rawOrigin.startsWith("https://")
    ? rawOrigin.replace(/\/+$/, "")
    : rawOrigin.includes(":")
      ? `http://${rawOrigin}`
      : `https://${rawOrigin}`;

const isProd = process.env.NODE_ENV === "production";

const cspHeader = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.tile.openstreetmap.org https://*.basemaps.cartocdn.com",
  "font-src 'self' data:",
  "connect-src 'self' http://127.0.0.1:8000 http://localhost:8000",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
          { key: "Content-Security-Policy", value: cspHeader },
        ],
      },
    ];
  },
  async rewrites() {
    const rules = [
      {
        source: "/api/v1/:path*",
        destination: `${backendOrigin}/api/v1/:path*`,
      },
    ];
    if (!isProd) {
      rules.push(
        { source: "/docs", destination: `${backendOrigin}/docs` },
        { source: "/openapi.json", destination: `${backendOrigin}/openapi.json` },
      );
    }
    return rules;
  },
};

export default nextConfig;
