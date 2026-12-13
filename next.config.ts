
import type { NextConfig } from "next";

// ==========================================
// FRIDAY BACKEND CONFIGURATION
// ==========================================

const backendUrl = (
  process.env.NEXT_PUBLIC_API_URL ||
  (process.env.NODE_ENV === "production"
    ? "https://backend-74kx.onrender.com"
    : "http://127.0.0.1:8000")
).trim().replace(/\/+$/, "");

// Validate backend URL
let validatedBackendUrl: URL;

try {
  validatedBackendUrl = new URL(backendUrl);

  if (!["http:", "https:"].includes(validatedBackendUrl.protocol)) {
    throw new Error("Invalid backend protocol.");
  }
} catch {
  throw new Error(
    `Invalid FRIDAY backend URL: ${backendUrl}`
  );
}

// ==========================================
// NEXT.JS CONFIGURATION
// ==========================================

const nextConfig: NextConfig = {
  reactStrictMode: true,

  devIndicators: false,

  // Local development host support
  allowedDevOrigins: [
    "localhost",
    "127.0.0.1",
    "192.168.1.*",
  ],

  // ========================================
  // BACKEND API REWRITE
  // ========================================

  async rewrites() {
    return {
      beforeFiles: [
        {
          source: "/_friday-api/:path*",
          destination: `${validatedBackendUrl.origin}/:path*`,
        },
      ],
    };
  },
};

export default nextConfig;
