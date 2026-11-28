import type { NextConfig } from "next";

// Local development only: proxy /api and /ws (including WebSocket upgrades) to the FastAPI backend so
// the browser stays same-origin and the HttpOnly Central cookie travels. Server-side variable, never
// exposed to the browser. Leave it unset in production: Caddy routes both paths.
const backendUrl = process.env.BACKEND_URL?.replace(/\/+$/, "");

const nextConfig: NextConfig = {
  output: "standalone",
  async rewrites() {
    if (!backendUrl) return [];
    return [
      { source: "/api/:path*", destination: `${backendUrl}/api/:path*` },
      { source: "/ws/:path*", destination: `${backendUrl}/ws/:path*` },
    ];
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
