import type { NextConfig } from "next";

const backendUrl = (
  process.env.NEXT_PUBLIC_API_URL ||
  (process.env.NODE_ENV === "production"
    ? "https://friday-backend-0ouj.onrender.com"
    : "http://127.0.0.1:8000")
).replace(/\/+$/, "");

const nextConfig: NextConfig = {
  // Next dev protects internal assets by hostname. The frontend is often
  // opened as 127.0.0.1:3000 while Next starts on localhost.
  // The app is opened through localhost, loopback, and the workstation's
  // 192.168.1.x address during local development.
  allowedDevOrigins: ["127.0.0.1", "192.168.1.*"],
  devIndicators: false,
  async rewrites() {
    return [
      {
        source: "/_friday-api/:path*",
        destination: `${backendUrl}/:path*`,
      },
    ];
  },
};

export default nextConfig;
