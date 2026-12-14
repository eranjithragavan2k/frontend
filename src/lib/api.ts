 // ==========================================
 // BACKEND CONFIGURATION
 // ==========================================

// HTTP requests go through the Next.js rewrite
// configured in next.config.ts.
export const API_BASE = "/_friday-api";

// Direct backend URL is used only for WebSocket connections.
const DEFAULT_BACKEND_URL =
  process.env.NODE_ENV === "production"
    ? "https://backend-74kx.onrender.com"
    : "http://127.0.0.1:8000";

const configuredBackendUrl = (
  process.env.NEXT_PUBLIC_API_URL || DEFAULT_BACKEND_URL
).trim().replace(/\/+$/, "");

function validateBackendUrl(value: string): URL {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new Error("Invalid FRIDAY backend URL configuration.");
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("Backend URL must use HTTP or HTTPS.");
  }

  if (
    process.env.NODE_ENV === "production" &&
    url.protocol !== "https:"
  ) {
    throw new Error("Production backend must use HTTPS.");
  }

  return url;
}

const BACKEND_URL = validateBackendUrl(configuredBackendUrl);

// ==========================================
// WEBSOCKET CONFIGURATION
// ==========================================

function createWebSocketUrl(): string {
  const explicitUrl = process.env.NEXT_PUBLIC_WS_URL?.trim();

  if (explicitUrl) {
    let url: URL;

    try {
      url = new URL(explicitUrl);
    } catch {
      throw new Error("Invalid NEXT_PUBLIC_WS_URL configuration.");
    }

    if (url.protocol !== "ws:" && url.protocol !== "wss:") {
      throw new Error("WebSocket URL must use ws:// or wss://.");
    }

    if (
      process.env.NODE_ENV === "production" &&
      url.protocol !== "wss:"
    ) {
      throw new Error("Production WebSocket must use WSS.");
    }

    return url.toString();
  }

  const wsProtocol =
    BACKEND_URL.protocol === "https:" ? "wss:" : "ws:";

  return `${wsProtocol}//${BACKEND_URL.host}/ws`;
}

export const WS_URL = createWebSocketUrl();
