"use client";

// ==========================================
// FRIDAY API CLIENT
// src/lib/api.ts
// ==========================================

// ==========================================
// BACKEND CONFIGURATION
// ==========================================

const DEFAULT_BACKEND_URL =
  process.env.NODE_ENV === "production"
    ? "https://backend-74kx.onrender.com"
    : "http://127.0.0.1:8000";

const configuredBackendUrl = (
  process.env.NEXT_PUBLIC_API_URL ||
  DEFAULT_BACKEND_URL
).trim().replace(/\/+$/, "");

function validateBackendUrl(value: string): string {
  try {
    const url = new URL(value);

    if (
      url.protocol !== "http:" &&
      url.protocol !== "https:"
    ) {
      throw new Error("Invalid backend protocol.");
    }

    if (
      process.env.NODE_ENV === "production" &&
      url.protocol !== "https:"
    ) {
      throw new Error(
        "Production backend must use HTTPS."
      );
    }

    return url.origin;
  } catch {
    throw new Error(
      `Invalid FRIDAY backend URL: ${value}`
    );
  }
}

export const API_BASE = "/_friday-api";
const LOCAL_AGENT_URL = "http://127.0.0.1:8000";

// ==========================================
// WEBSOCKET CONFIGURATION
// ==========================================

function createWebSocketUrl(): string {
  const explicitUrl =
    process.env.NEXT_PUBLIC_WS_URL?.trim();

  if (explicitUrl) {
    try {
      const url = new URL(explicitUrl);

      if (
        url.protocol !== "ws:" &&
        url.protocol !== "wss:"
      ) {
        throw new Error(
          "WebSocket URL must use ws:// or wss://"
        );
      }

      if (
        process.env.NODE_ENV === "production" &&
        url.protocol !== "wss:"
      ) {
        throw new Error(
          "Production WebSocket must use WSS."
        );
      }

      return url.toString().replace(/\/+$/, "");
    } catch {
      throw new Error(
        "Invalid NEXT_PUBLIC_WS_URL configuration."
      );
    }
  }

  const backendUrl = new URL(configuredBackendUrl);
  const wsProtocol = backendUrl.protocol === "https:" ? "wss:" : "ws:";

  return `${wsProtocol}//${backendUrl.host}/ws`;
}

export const WS_URL = createWebSocketUrl();
export const AUDIO_WS_URL = WS_URL.replace(/\/ws\/?$/, "/ws/audio");

// ==========================================
// RESPONSE INTERFACES
// ==========================================

export interface HealthResponse {
  status: string;
  service_status?: string;
  application: string;
  chat_history_database: "connected" | "disconnected";
  database_type?: string;
  gemini: "configured" | "not_configured";
  timestamp: string;
}

export interface AuthUser {
  id: string;
  email: string;
}

export interface ChatResponse {
  reply: string;
  model: string;
  interaction_id: string;
  history_saved?: boolean;
}

export interface DesktopApplication {
  id: string;
  name: string;
  available: boolean;
  platform?: string;
}

export interface RadioStatus {
  platform: string;
  wifi_enabled: boolean | null;
  bluetooth_enabled: boolean | null;
  settings_only: boolean;
  wifi_error: string | null;
  bluetooth_error: string | null;
}

export interface RadioResponse {
  status: string;
  message?: string;
  radio?: string;
  enabled?: boolean;
}

export interface DeviceConnectionResponse {
  status: string;
  kind: string;
  name: string;
  message: string;
}

export interface SystemStatsResponse {
  cpu_percent: number;
  memory_percent: number;
  disk_percent: number;
  network_status: string;
  timestamp: string;
}

export interface FileUploadResponse {
  file_name: string;
  size_bytes: number;
  content_type: string;
  text_preview: string | null;
  stored: boolean;
}

export interface GeminiCheckResponse {
  status: "connected";
  model: string;
}

export interface StoredChatHistoryEntry {
  id: string;
  question: string;
  answer: string;
  model?: string;
  created_at: string;
}

export interface StoredImageHistoryEntry {
  id: string;
  user_chat: string;
  gen_image: string;
  created_at: string;
}

export interface GeneratedImageResponse {
  id: string;
  prompt: string;
  image: string;
  created_at: string;
  filename?: string;
  storage_path?: string;
}

export interface ProjectEntry {
  name: string;
  path: string;
}

export interface ChatGPTImageAutomationResponse {
  status:
    | "submitted"
    | "login_required"
    | "not_ready"
    | "manual_fallback";
  message: string;
  url: string;
}

export interface OptimizeSystemPromptResponse {
  optimized_prompt: string;
}

// ==========================================
// API ERROR HANDLING
// ==========================================

export class ApiRequestError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = "ApiRequestError";
  }
}

let lastUserActivityAt = 0;
if (typeof window !== "undefined") {
  const markUserActivity = () => {
    lastUserActivityAt = Date.now();
  };
  window.addEventListener("pointerdown", markUserActivity, { passive: true });
  window.addEventListener("keydown", markUserActivity);
  window.addEventListener("touchstart", markUserActivity, { passive: true });
  window.addEventListener("wheel", markUserActivity, { passive: true });
}

async function getErrorMessage(
  response: Response
): Promise<string> {
  const body = await response.text();

  if (!body) {
    return (
      `API request failed: ${response.status} ` +
      response.statusText
    );
  }

  try {
    const parsed = JSON.parse(body) as {
      detail?: unknown;
      message?: unknown;
    };

    if (typeof parsed.detail === "string") {
      return parsed.detail;
    }

    if (typeof parsed.message === "string") {
      return parsed.message;
    }

    return body;
  } catch {
    return body;
  }
}

// ==========================================
// GENERIC API REQUEST
// ==========================================

export async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {},
  timeoutMs = 15_000
): Promise<T> {
  const controller = new AbortController();
  const externalSignal = options.signal;
  const abortFromExternal = () => controller.abort();
  if (externalSignal?.aborted) controller.abort();
  else externalSignal?.addEventListener("abort", abortFromExternal, { once: true });

  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const normalizedEndpoint = endpoint.startsWith("/")
    ? endpoint
    : `/${endpoint}`;

  const headers = new Headers(options.headers);
  if (Date.now() - lastUserActivityAt < 15 * 60 * 1000) {
    headers.set("X-Friday-User-Activity", "true");
  }

  // Do not set JSON content type for FormData.
  if (
    options.body &&
    typeof options.body === "string" &&
    !headers.has("Content-Type")
  ) {
    headers.set(
      "Content-Type",
      "application/json"
    );
  }

  headers.set(
    "Accept",
    headers.get("Accept") || "application/json"
  );

  try {
    const response = await fetch(
      `${API_BASE}${normalizedEndpoint}`,
      {
        ...options,
        headers,
        signal: controller.signal,
        cache: "no-store",
        credentials: "include",
      }
    );

    if (!response.ok) {
      if (
        response.status === 401 &&
        !/^\/api\/auth\/(login|register|me)$/.test(normalizedEndpoint) &&
        typeof window !== "undefined"
      ) {
        window.dispatchEvent(new Event("friday:auth-expired"));
      }
      throw new ApiRequestError(
        await getErrorMessage(response),
        response.status
      );
    }

    if (response.status === 204) {
      return undefined as T;
    }

    const responseText = await response.text();

    if (!responseText.trim()) {
      return undefined as T;
    }

    try {
      return JSON.parse(responseText) as T;
    } catch {
      throw new Error(
        "FRIDAY backend returned invalid JSON."
      );
    }
  } catch (error) {
    if (timedOut) {
      throw new Error(
        `FRIDAY backend did not respond within ${
          Math.ceil(timeoutMs / 1000)
        } seconds.`
      );
    }

    if (
      error instanceof Error &&
      error.name === "AbortError"
    ) {
      throw new Error(
        "FRIDAY API request was cancelled."
      );
    }

    if (error instanceof TypeError) {
      throw new Error(
        "Cannot connect to FRIDAY backend. " +
        "Check Render availability, Vercel environment " +
        "variables and backend CORS configuration."
      );
    }

    throw error;
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", abortFromExternal);
  }
}

// ==========================================
// BACKEND HEALTH CHECK
// ==========================================

export async function checkBackend(): Promise<HealthResponse> {
  return apiRequest<HealthResponse>(
    "/api/health",
    {
      method: "GET",
    },
    30_000
  );
}

export async function registerAccount(
  email: string,
  password: string
): Promise<AuthUser> {
  const result = await apiRequest<{ user: AuthUser }>(
    "/api/auth/register",
    {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }
  );
  return result.user;
}

export async function loginAccount(
  email: string,
  password: string
): Promise<AuthUser> {
  const result = await apiRequest<{ user: AuthUser }>(
    "/api/auth/login",
    {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }
  );
  return result.user;
}

export async function getCurrentAccount(): Promise<AuthUser> {
  const result = await apiRequest<{ user: AuthUser }>(
    "/api/auth/me"
  );
  return result.user;
}

export async function logoutAccount(): Promise<void> {
  await apiRequest<void>(
    "/api/auth/logout",
    { method: "POST" }
  );
}

export async function createWebSocketTicket(): Promise<string> {
  const result = await apiRequest<{ ticket: string }>(
    "/api/auth/websocket-ticket",
    { method: "POST" }
  );
  return result.ticket;
}

// ==========================================
// CHAT
// ==========================================

export async function sendChatMessage(
  message: string,
  previousInteractionId: string | null,
  systemPrompt?: string,
  signal?: AbortSignal,
): Promise<ChatResponse> {
  return apiRequest<ChatResponse>(
    "/api/chat",
    {
      method: "POST",
      body: JSON.stringify({
        message,
        previous_interaction_id:
          previousInteractionId,
        system_prompt: systemPrompt || null,
      }),
      signal,
    },
    60_000
  );
}

// ==========================================
// SYSTEM PROMPT
// ==========================================

export async function optimizeSystemPrompt(
  systemPrompt: string
): Promise<OptimizeSystemPromptResponse> {
  return apiRequest<OptimizeSystemPromptResponse>(
    "/api/system-prompt/optimize",
    {
      method: "POST",
      body: JSON.stringify({
        system_prompt: systemPrompt || null,
      }),
    },
    40_000
  );
}

// ==========================================
// GEMINI CONNECTION
// ==========================================

export async function checkGeminiConnection(): Promise<GeminiCheckResponse> {
  return apiRequest<GeminiCheckResponse>(
    "/api/gemini/check",
    {
      method: "POST",
    },
    40_000
  );
}

// ==========================================
// CHAT HISTORY
// ==========================================

export async function getChatHistory(): Promise<
  StoredChatHistoryEntry[]
> {
  const result = await apiRequest<{
    entries: StoredChatHistoryEntry[];
  }>(
    "/api/history",
    {},
    15_000
  );

  return result.entries;
}

export async function getImageHistory(): Promise<
  StoredImageHistoryEntry[]
> {
  const result = await apiRequest<{
    entries: StoredImageHistoryEntry[];
  }>(
    "/api/history/images",
    {},
    15_000
  );

  return result.entries;
}

export async function deleteChatHistoryEntry(
  id: string
): Promise<void> {
  await apiRequest(
    `/api/history/${encodeURIComponent(id)}`,
    {
      method: "DELETE",
    }
  );
}

export async function deleteImageHistoryEntry(
  id: string
): Promise<void> {
  await apiRequest(
    `/api/history/images/${encodeURIComponent(id)}`,
    {
      method: "DELETE",
    }
  );
}

export async function importChatHistory(
  entries: StoredChatHistoryEntry[]
): Promise<{
  status: string;
  imported_count: number;
}> {
  return apiRequest(
    "/api/history/import",
    {
      method: "POST",
      body: JSON.stringify({ entries }),
    },
    20_000
  );
}

// ==========================================
// IMAGE GENERATION
// ==========================================

export async function generateImage(
  prompt: string
): Promise<GeneratedImageResponse> {
  return apiRequest<GeneratedImageResponse>(
    "/api/images/generate",
    {
      method: "POST",
      body: JSON.stringify({ prompt }),
    },
    180_000
  );
}

// ==========================================
// CHATGPT IMAGE AUTOMATION
// ==========================================

export async function submitChatGPTImagePrompt(
  prompt: string
): Promise<ChatGPTImageAutomationResponse> {
  try {
    return await apiRequest<ChatGPTImageAutomationResponse>(
      "/api/automation/chatgpt-image",
      {
        method: "POST",
        body: JSON.stringify({ prompt }),
      },
      60_000
    );
  } catch (error) {
    if (
      error instanceof Error &&
      /^(?:Not Found|API request failed: 404)$/i.test(
        error.message.trim()
      )
    ) {
      if (typeof navigator !== "undefined") {
        await navigator.clipboard
          ?.writeText(prompt)
          .catch(() => undefined);
      }

      if (typeof window !== "undefined") {
        window.open(
          "https://chatgpt.com/",
          "_blank",
          "noopener,noreferrer"
        );
      }

      return {
        status: "manual_fallback",
        message:
          "Automatic ChatGPT image submission is unavailable. " +
          "The prompt was copied if clipboard permission is available. " +
          "Paste it into ChatGPT manually.",
        url: "https://chatgpt.com/",
      };
    }

    throw error;
  }
}

// ==========================================
// PROJECT AUTOMATION
// ==========================================

export async function listProjects(): Promise<{
  root: string;
  projects: ProjectEntry[];
}> {
  return apiRequest(
    "/api/automation/projects",
    {},
    15_000
  );
}

export async function createProject(
  name: string,
  template = ""
): Promise<{
  status: string;
  name: string;
  path: string;
}> {
  return apiRequest(
    "/api/automation/projects",
    {
      method: "POST",
      body: JSON.stringify({
        name,
        template,
      }),
    },
    30_000
  );
}

export async function openProject(
  path: string
): Promise<{
  status: string;
  name: string;
  path: string;
}> {
  return apiRequest(
    "/api/automation/projects/open",
    {
      method: "POST",
      body: JSON.stringify({ path }),
    },
    20_000
  );
}

// ==========================================
// DESKTOP APPLICATIONS
// ==========================================

export async function getDesktopApplications(): Promise<
  DesktopApplication[]
> {
  const result = await localAgentRequest<{
    platform: string;
    applications: DesktopApplication[];
  }>(
    "/api/automation/local/applications",
    { method: "GET" },
    15_000
  );

  return result.applications.map((application) => ({
    ...application,
    platform: result.platform,
  }));
}

export async function openDesktopApplication(
  applicationId: string,
  workingDirectory?: string
): Promise<{
  status: string;
  application: string;
}> {
  const { ticket } = await apiRequest<{ ticket: string }>(
    "/api/auth/desktop-ticket",
    { method: "POST" }
  );
  return localAgentRequest<{
    status: string;
    application: string;
  }>(
    "/api/automation/local/open",
    {
      method: "POST",
      headers: { Authorization: `Bearer ${ticket}` },
      body: JSON.stringify({
        application_id: applicationId,
        ...(workingDirectory
          ? { working_directory: workingDirectory }
          : {}),
      }),
    },
    20_000
  );
}

async function localAgentRequest<T>(
  endpoint: string,
  options: RequestInit,
  timeoutMs: number
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const headers = new Headers(options.headers);
  headers.set("Accept", headers.get("Accept") || "application/json");
  if (typeof options.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  try {
    const response = await fetch(`${LOCAL_AGENT_URL}${endpoint}`, {
      ...options,
      signal: controller.signal,
      cache: "no-store",
      credentials: "omit",
      headers,
    });
    if (!response.ok) {
      throw new ApiRequestError(await getErrorMessage(response), response.status);
    }

    return await response.json() as T;
  } catch (error) {
    if (error instanceof ApiRequestError) throw error;
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error("The local FRIDAY desktop agent did not respond in time.");
    }
    if (error instanceof TypeError) {
      throw new Error(
        "Cannot connect to the local FRIDAY desktop agent. Start it on this device and allow this site to access the local network."
      );
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

// ==========================================
// MICROSOFT OFFICE AUTOMATION
// ==========================================

export interface OfficeAutomationResult {
  status: string;
  application: string;
  document?: string;
  presentation?: string;
  workbook?: string;
  cell?: string;
  value?: unknown;
  slide?: number;
}

export async function automateMicrosoftOffice(
  payload: {
    application_id:
      | "microsoft-word"
      | "microsoft-powerpoint"
      | "microsoft-excel";

    action:
      | "open"
      | "new"
      | "open_existing"
      | "add_slide"
      | "edit_slide"
      | "read"
      | "edit"
      | "save"
      | "save_close";

    path?: string;
    cell?: string;
    value?: string;
    slide_index?: number;
    text?: string;
  }
): Promise<OfficeAutomationResult> {
  return apiRequest(
    "/api/automation/office",
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    60_000
  );
}

// ==========================================
// WIFI AND BLUETOOTH
// ==========================================

export async function getRadioStatus(): Promise<RadioStatus> {
  return apiRequest<RadioStatus>(
    "/api/automation/radios",
    {},
    15_000
  );
}

export async function setRadio(
  radio: "wifi" | "bluetooth",
  enabled: boolean
): Promise<RadioResponse> {
  return apiRequest<RadioResponse>(
    "/api/automation/radios",
    {
      method: "POST",
      body: JSON.stringify({
        radio,
        enabled,
      }),
    },
    20_000
  );
}

export async function connectSavedDevice(
  kind: "wifi" | "bluetooth",
  name: string
): Promise<DeviceConnectionResponse> {
  return apiRequest<DeviceConnectionResponse>(
    "/api/automation/connect",
    {
      method: "POST",
      body: JSON.stringify({
        kind,
        name,
      }),
    },
    30_000
  );
}

// ==========================================
// SYSTEM MONITOR
// ==========================================

export async function getSystemStats(): Promise<SystemStatsResponse> {
  return apiRequest<SystemStatsResponse>(
    "/api/system/stats",
    {},
    15_000
  );
}

// ==========================================
// FILE UPLOAD
// ==========================================

export async function uploadFile(
  file: File
): Promise<FileUploadResponse> {
  const form = new FormData();

  form.append("file", file);

  return apiRequest<FileUploadResponse>(
    "/api/files/upload",
    {
      method: "POST",
      body: form,
    },
    60_000
  );
}

// ==========================================
// WEBSOCKET CONNECTION
// ==========================================

export function connectFridayWebSocket(
  onMessage: (data: unknown) => void,
  onOpen?: () => void,
  onError?: (event: Event) => void,
  onClose?: (event: CloseEvent) => void
): WebSocket {
  if (typeof window === "undefined") {
    throw new Error(
      "FRIDAY WebSocket is only available in the browser."
    );
  }

  const socket = new WebSocket(WS_URL);

  socket.onopen = () => {
    void createWebSocketTicket()
      .then((ticket) => {
        if (socket.readyState !== WebSocket.OPEN) return;
        socket.send(JSON.stringify({ type: "authenticate", ticket }));
        onOpen?.();
      })
      .catch(() => socket.close(1000, "Sign-in is required."));
  };

  socket.onmessage = (event) => {
    try {
      onMessage(JSON.parse(event.data));
    } catch {
      onMessage(event.data);
    }
  };

  socket.onerror = (event) => {
    onError?.(event);
  };

  socket.onclose = (event) => {
    onClose?.(event);
  };

  return socket;
}
