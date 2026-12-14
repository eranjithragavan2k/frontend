import type { NextConfig } from "next";

// ==========================================
// FRIDAY NEXT.JS CONFIGURATION
// ==========================================

const DEFAULT_BACKEND_URL =
  process.env.NODE_ENV === "production"
    ? "https://backend-74kx.onrender.com"
    : "http://127.0.0.1:8000";

const BACKEND_URL = (
  process.env.BACKEND_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  DEFAULT_BACKEND_URL
)
  .trim()
  .replace(/\/+$/, "");

function validateBackendUrl(value: string): string {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new Error("Invalid BACKEND_URL configuration.");
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("BACKEND_URL must use HTTP or HTTPS.");
  }

  if (
    process.env.NODE_ENV === "production" &&
    url.protocol !== "https:"
  ) {
    throw new Error("Production backend must use HTTPS.");
  }

  return url.origin;
}

const validatedBackendUrl = validateBackendUrl(BACKEND_URL);

const nextConfig: NextConfig = {
  reactStrictMode: true,

  poweredByHeader: false,

  devIndicators: false,

  allowedDevOrigins: [
    "localhost",
    "127.0.0.1",
    "192.168.1.*",
  ],

  async rewrites() {
    return [
      {
        source: "/_friday-api/:path*",
        destination: `${validatedBackendUrl}/:path*`,
      },
    ];
  },
};

export default nextConfig;
