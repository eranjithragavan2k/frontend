
import type { NextConfig } from "next";

// ==========================================
// FRIDAY NEXT.JS CONFIGURATION
// ==========================================

const BACKEND_URL = (
  process.env.BACKEND_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  "https://backend-74kx.onrender.com"
).replace(/\/+$/, "");

const nextConfig: NextConfig = {
  reactStrictMode: true,

  poweredByHeader: false,

  devIndicators: false,

  // Allow local development hostnames.
  allowedDevOrigins: [
    "localhost",
    "127.0.0.1",
    "192.168.1.*",
  ],

  // ==========================================
  // FRIDAY BACKEND API PROXY
  // ==========================================

  async rewrites() {
    return [
      {
        source: "/_friday-api/:path*",
        destination: `${BACKEND_URL}/:path*`,
      },
    ];
  },
};

export default nextConfig;
