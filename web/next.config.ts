import type { NextConfig } from "next";

const configuredApiUrl = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "");
const apiConnectSources = [
  "http://127.0.0.1:8000",
  "http://localhost:8000",
  ...(configuredApiUrl ? [configuredApiUrl] : []),
].join(" ");

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Content-Security-Policy",
            value:
              `default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline' https://api.fontshare.com; img-src 'self' data: blob: ${apiConnectSources}; connect-src 'self' ${apiConnectSources} ws://127.0.0.1:3000 ws://localhost:3000; font-src 'self' data: https://cdn.fontshare.com https://api.fontshare.com; object-src 'none'; frame-ancestors 'none';`,
          },
        ],
      },
    ];
  },
};

export default nextConfig;
