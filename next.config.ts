import type { NextConfig } from "next";

// ==========================================
// FRIDAY NEXT.JS CONFIGURATION
// ==========================================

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
};

export default nextConfig;
