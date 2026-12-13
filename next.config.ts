import type { NextConfig } from "next";

// ==========================================
// FRIDAY BACKEND URL
// ==========================================

const DEFAULT_BACKEND_URL =
  process.env.NODE_ENV === "production"
    ? "https://backend-74kx.onrender.com"
    : "http://127.0.0.1:8000";

const configuredBackendUrl = (
  process.env.NEXT_PUBLIC_API_URL || DEFAULT_BACKEND_URL
).trim();

let backendUrl: URL;

try {
  backendUrl = new URL(configuredBackendUrl);

  if (!["http:", "https:"].includes(backendUrl.protocol)) {
    throw new Error("Only HTTP and HTTPS backend URLs are supported.");
  }

  if (
    process.env.NODE_ENV === "production" &&
    backendUrl.protocol !== "https:"
  ) {
    throw new Error("Production backend must use HTTPS.");
  }
} catch (error) {
  throw new Error(
    `Invalid NEXT_PUBLIC_API_URL: ${configuredBackendUrl}. ${String(error)}`
  );
}

// Use the public origin, not a private Render hostname.
const backendOrigin = backendUrl.origin;

// ==========================================
// NEXT.JS CONFIGURATION
// ==========================================

const nextConfig: NextConfig = {
  reactStrictMode: true,

  poweredByHeader: false,

  devIndicators: false,

  // Local development hostname support.
  allowedDevOrigins: [
    "localhost",
    "127.0.0.1",
    "192.168.1.*",
  ],

  // ========================================
  // BACKEND API PROXY
  // ========================================

  async rewrites() {
    return {
      beforeFiles: [
        {
          source: "/_friday-api/:path*",
          destination: `${backendOrigin}/:path*`,
        },
      ],
    };
  },
};

export default nextConfig;
