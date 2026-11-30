
function browserHostForLoopback(configuredUrl: string): string {
  try {
    const url = new URL(configuredUrl);
    const isLoopbackUrl = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    const browserHost = typeof window === "undefined" ? "" : window.location.hostname;
    const browserIsLoopback = browserHost === "localhost" || browserHost === "127.0.0.1";

    if (isLoopbackUrl && browserHost && !browserIsLoopback) {
      url.hostname = browserHost;
    }

    return url.toString().replace(/\/$/, "");
  } catch {
    return configuredUrl.replace(/\/$/, "");
  }
}

const API_BASE = "/_friday-api";

export const WS_URL = browserHostForLoopback(
  process.env.NEXT_PUBLIC_WS_URL ||
    (process.env.NODE_ENV === "production"
      ? "wss://friday-backend-0ouj.onrender.com/ws"
      : "ws://127.0.0.1:8000/ws"),
);

export interface HealthResponse {
  status: string;
  application: string;
  chat_history_database: "connected" | "disconnected";
  gemini: "configured" | "not_configured";
  timestamp: string;
}

export interface ChatResponse {
  reply: string;
  model: string;
  interaction_id: string;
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
  status: "submitted" | "login_required" | "not_ready" | "manual_fallback";
  message: string;
  url: string;
}

export interface OptimizeSystemPromptResponse {
  optimized_prompt: string;
}

export async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {},
  timeoutMs = 15_000,
): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  try {
    const response = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      headers,
      signal: controller.signal,
      cache: "no-store",
    });

    const body = await response.text();

    if (!response.ok) {
      let message = `API request failed: ${response.status}`;
      try {
        const errorBody = JSON.parse(body) as { detail?: unknown };
        if (typeof errorBody.detail === "string") message = errorBody.detail;
      } catch {
        if (body) message = body;
      }
      throw new Error(message);
    }

    return JSON.parse(body) as T;
  } catch (error) {
    if (timedOut) {
      throw new Error(`FRIDAY backend did not respond within ${Math.ceil(timeoutMs / 1000)} seconds.`);
    }
    if (error instanceof TypeError) {
      throw new Error("Cannot reach the FRIDAY backend through the frontend proxy. Check NEXT_PUBLIC_API_URL and backend availability.");
    }
    throw error;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function checkBackend(): Promise<HealthResponse> {
  return apiRequest<HealthResponse>("/api/health", {}, 5_000);
}

export async function sendChatMessage(
  message: string,
  previousInteractionId: string | null,
  systemPrompt?: string,
): Promise<ChatResponse> {
  return apiRequest<ChatResponse>("/api/chat", {
    method: "POST",
    body: JSON.stringify({
      message,
      previous_interaction_id: previousInteractionId,
      system_prompt: systemPrompt || null,
    }),
  }, 40_000);
}

export async function optimizeSystemPrompt(
  systemPrompt: string,
): Promise<OptimizeSystemPromptResponse> {
  return apiRequest<OptimizeSystemPromptResponse>("/api/system-prompt/optimize", {
    method: "POST",
    body: JSON.stringify({ system_prompt: systemPrompt || null }),
  }, 40_000);
}

export async function checkGeminiConnection(): Promise<GeminiCheckResponse> {
  return apiRequest<GeminiCheckResponse>("/api/gemini/check", {
    method: "POST",
  }, 40_000);
}

export async function getChatHistory(): Promise<StoredChatHistoryEntry[]> {
  const result = await apiRequest<{ entries: StoredChatHistoryEntry[] }>(
    "/api/history",
    {},
    10_000,
  );
  return result.entries;
}

export async function getImageHistory(): Promise<StoredImageHistoryEntry[]> {
  const result = await apiRequest<{ entries: StoredImageHistoryEntry[] }>(
    "/api/history/images",
    {},
    10_000,
  );
  return result.entries;
}

export async function generateImage(prompt: string): Promise<GeneratedImageResponse> {
  return apiRequest<GeneratedImageResponse>("/api/images/generate", {
    method: "POST",
    body: JSON.stringify({ prompt }),
  }, 150_000);
}

export async function submitChatGPTImagePrompt(
  prompt: string,
): Promise<ChatGPTImageAutomationResponse> {
  try {
    return await apiRequest("/api/automation/chatgpt-image", {
      method: "POST",
      body: JSON.stringify({ prompt }),
    }, 60_000);
  } catch (error) {
    if (error instanceof Error && /^(?:Not Found|API request failed: 404)$/i.test(error.message.trim())) {
      await navigator.clipboard?.writeText(prompt).catch(() => undefined);
      await openDesktopApplication("chatgpt");
      return {
        status: "manual_fallback",
        message:
          "The running backend is missing automatic ChatGPT submission. ChatGPT has been opened and the prompt copied if clipboard access is available. Paste it into ChatGPT and press Enter; restart FRIDAY with ./dev.sh to enable automatic submission.",
        url: "https://chatgpt.com/",
      };
    }
    throw error;
  }
}

export async function listProjects(): Promise<{ root: string; projects: ProjectEntry[] }> {
  return apiRequest("/api/automation/projects", {}, 10_000);
}

export async function createProject(
  name: string,
  template = "",
): Promise<{ status: string; name: string; path: string }> {
  return apiRequest("/api/automation/projects", {
    method: "POST",
    body: JSON.stringify({ name, template }),
  }, 20_000);
}

export async function openProject(path: string): Promise<{ status: string; name: string; path: string }> {
  return apiRequest("/api/automation/projects/open", {
    method: "POST",
    body: JSON.stringify({ path }),
  }, 20_000);
}

export async function deleteChatHistoryEntry(id: string): Promise<void> {
  await apiRequest<{ deleted: boolean }>(`/api/history/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function deleteImageHistoryEntry(id: string): Promise<void> {
  await apiRequest<{ deleted: boolean }>(`/api/history/images/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function importChatHistory(
  entries: StoredChatHistoryEntry[],
): Promise<{ status: string; imported_count: number }> {
  return apiRequest("/api/history/import", {
    method: "POST",
    body: JSON.stringify({ entries }),
  }, 20_000);
}

export async function getDesktopApplications(): Promise<DesktopApplication[]> {
  const result = await apiRequest<{ platform: string; applications: DesktopApplication[] }>(
    "/api/automation/applications",
    {},
    6_000,
  );
  return result.applications.map((application) => ({
    ...application,
    platform: result.platform,
  }));
}

export async function openDesktopApplication(
  applicationId: string,
  workingDirectory?: string,
): Promise<{ status: string; application: string }> {
  return apiRequest("/api/automation/open", {
    method: "POST",
    body: JSON.stringify({
      application_id: applicationId,
      ...(workingDirectory ? { working_directory: workingDirectory } : {}),
    }),
  });
}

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

export async function automateMicrosoftOffice(payload: {
  application_id: "microsoft-word" | "microsoft-powerpoint" | "microsoft-excel";
  action: "open" | "new" | "open_existing" | "add_slide" | "edit_slide" | "read" | "edit" | "save" | "save_close";
  path?: string;
  cell?: string;
  value?: string;
  slide_index?: number;
  text?: string;
}): Promise<OfficeAutomationResult> {
  return apiRequest("/api/automation/office", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function getRadioStatus(): Promise<RadioStatus> {
  return apiRequest<RadioStatus>("/api/automation/radios", {}, 8_000);
}

export async function setRadio(
  radio: "wifi" | "bluetooth",
  enabled: boolean,
): Promise<RadioResponse> {
  return apiRequest<RadioResponse>("/api/automation/radios", {
    method: "POST",
    body: JSON.stringify({ radio, enabled }),
  });
}

export async function connectSavedDevice(
  kind: "wifi" | "bluetooth",
  name: string,
): Promise<DeviceConnectionResponse> {
  return apiRequest<DeviceConnectionResponse>("/api/automation/connect", {
    method: "POST",
    body: JSON.stringify({ kind, name }),
  }, 20_000);
}

export async function getSystemStats(): Promise<SystemStatsResponse> {
  return apiRequest<SystemStatsResponse>("/api/system/stats", {}, 8_000);
}

export async function uploadFile(file: File): Promise<FileUploadResponse> {
  const form = new FormData();
  form.append("file", file);
  const response = await fetch(`${API_BASE}/api/files/upload`, {
    method: "POST",
    body: form,
    cache: "no-store",
  });
  const body = await response.text();
  if (!response.ok) {
    let message = `File upload failed: ${response.status}`;
    try {
      const errorBody = JSON.parse(body) as { detail?: unknown };
      if (typeof errorBody.detail === "string") message = errorBody.detail;
    } catch {
      if (body) message = body;
    }
    throw new Error(message);
  }
  return JSON.parse(body) as FileUploadResponse;
}
