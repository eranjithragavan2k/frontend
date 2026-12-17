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

export const API_BASE = "/_friday-api";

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
  product_search: "configured" | "not_configured";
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
  new_thread?: boolean;
  navigation_url?: string;
  image_data_url?: string;
}

export type StudyQuestionType = "mcq" | "short_text" | "long_text";

export interface StudyQuestion {
  type: StudyQuestionType;
  question: string;
  options: string[];
  correct_answer: string;
  explanation: string;
}

export interface StudyMediaImage {
  url: string;
  source_url: string;
  alt_text: string;
}

export interface FileStudySection {
  index: number;
  filename: string;
  label: string;
  analysis: string;
  key_topics: string[];
  youtube_videos: Array<{ url: string; title: string }>;
  youtube_search_url: string;
  images: StudyMediaImage[];
  google_images_search_url: string;
}

export interface FileStudyResponse {
  filename: string;
  filenames: string[];
  analysis: string;
  model: string;
  interaction_id: string;
  history_saved: boolean;
  key_topics: string[];
  questions: StudyQuestion[];
  youtube_videos: Array<{ url: string; title: string }>;
  images: StudyMediaImage[];
  depth: string;
  sections: FileStudySection[];
}

export type FileStudyStreamEvent =
  | {
      type: "progress";
      phase: string;
      message?: string;
      section?: number;
      filename?: string;
      label?: string;
    }
  | { type: "section"; section: FileStudySection }
  | { type: "complete"; result: Omit<FileStudyResponse, "sections"> }
  | { type: "error"; message: string };

export interface AssessmentGrade {
  correct: boolean;
  feedback: string;
}

export function extractImagePrompt(message: string): string | null {
  const match = message.match(/\bcreate a new image\b([\s\S]*)/i);
  return match?.[1].trim().replace(/^[\s:,-]+/, "").trim() ?? null;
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

export interface FilePreviewContent {
  file_name: string;
  size_bytes: number;
  content_type: string;
  content: string;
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

export interface ShoppingProduct {
  id: string;
  name: string;
  price: string;
  source: string;
  link: string;
  image_url: string | null;
  offers: ShoppingOffer[];
}

export interface ShoppingSource {
  title: string;
  url: string;
  image_url: string | null;
}

export interface EducationalImage {
  url: string;
  source_url: string;
  alt_text: string;
}

export interface ShoppingOffer {
  site: string;
  title: string;
  price: string;
  total: string | null;
  shipping: string | null;
  link: string;
  image_url: string | null;
}

export interface ShoppingSearchResponse {
  query: string;
  category: "educational" | "shopping" | "general";
  answer: string | null;
  best_image: EducationalImage | null;
  best_match_id: string | null;
  best_match_reason: string | null;
  products: ShoppingProduct[];
  sources: ShoppingSource[];
}

export interface ShoppingCompareResponse {
  product_name: string;
  offers: ShoppingOffer[];
  recommendation: string;
  sources: ShoppingSource[];
}

export interface ProjectEntry {
  name: string;
  path: string;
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
    if (response.status === 502) {
      return "The FRIDAY service did not respond successfully. Please try again later.";
    }
    if (response.status === 503) {
      return "The FRIDAY service or a required provider is temporarily unavailable.";
    }
    if (response.status === 504) {
      return "The FRIDAY service timed out. Please try again.";
    }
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
    const trimmed = body.trim();
    if (/^<!doctype html|^<html/i.test(trimmed)) {
      if (response.status === 502) {
        return "The backend returned Bad Gateway. It may be starting or temporarily unavailable. Please try again.";
      }
      if (response.status === 503) {
        return "The backend service is temporarily unavailable. Please try again.";
      }
      if (response.status === 504) {
        return "The backend timed out before completing the request.";
      }
    }
    return trimmed || `API request failed: ${response.status} ${response.statusText}`;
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
  conversationId: string,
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
        conversation_id: conversationId,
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

export async function recordConversationTurn(
  question: string,
  answer: string,
  signal?: AbortSignal,
): Promise<void> {
  await apiRequest(
    "/api/history/record",
    {
      method: "POST",
      body: JSON.stringify({ question, answer }),
      signal,
    },
    30_000,
  );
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

export async function clearChatHistory(): Promise<{ deleted_count: number }> {
  return apiRequest(
    "/api/history/clear",
    { method: "DELETE" },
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
// SMART SHOPPING
// ==========================================

export async function searchShoppingProducts(
  query: string,
  signal?: AbortSignal,
): Promise<ShoppingSearchResponse> {
  return apiRequest<ShoppingSearchResponse>(
    "/api/shopping/search",
    {
      method: "POST",
      body: JSON.stringify({ query }),
      signal,
    },
    45_000,
  );
}

export async function compareShoppingProduct(
  query: string,
  productName: string,
  signal?: AbortSignal,
): Promise<ShoppingCompareResponse> {
  return apiRequest<ShoppingCompareResponse>(
    "/api/shopping/compare",
    {
      method: "POST",
      body: JSON.stringify({ query, product_name: productName }),
      signal,
    },
    90_000,
  );
}

export async function analyzeFile(
  files: File | File[],
  message: string,
  previousInteractionId: string | null,
  systemPrompt?: string,
  signal?: AbortSignal,
): Promise<ChatResponse & { filename: string }> {
  const form = new FormData();
  for (const file of Array.isArray(files) ? files : [files]) {
    form.append("files", file);
  }
  form.append("message", message);
  if (previousInteractionId) {
    form.append("previous_interaction_id", previousInteractionId);
  }
  if (systemPrompt) form.append("system_prompt", systemPrompt);

  return apiRequest<ChatResponse & { filename: string }>(
    "/api/files/analyze",
    {
      method: "POST",
      body: form,
      signal,
    },
    180_000,
  );
}

export async function previewFileContent(
  file: File,
  signal?: AbortSignal,
): Promise<FilePreviewContent> {
  const form = new FormData();
  form.append("file", file);
  return apiRequest<FilePreviewContent>(
    "/api/files/preview",
    {
      method: "POST",
      body: form,
      signal,
    },
    60_000,
  );
}

export async function generateImage(
  prompt: string,
  signal?: AbortSignal,
): Promise<{ image_data_url: string }> {
  return apiRequest(
    "/api/images/generate",
    {
      method: "POST",
      body: JSON.stringify({ prompt }),
      signal,
    },
    180_000,
  );
}

export async function createFileStudy(
  files: File | File[],
  message: string,
  minimum: number,
  maximum: number,
  questionTypes: StudyQuestionType[],
  depth: string,
  systemPrompt?: string,
  signal?: AbortSignal,
  onEvent?: (event: FileStudyStreamEvent) => void,
): Promise<FileStudyResponse> {
  const form = new FormData();
  for (const file of Array.isArray(files) ? files : [files]) {
    form.append("files", file);
  }
  form.append("message", message);
  form.append("minimum", String(minimum));
  form.append("maximum", String(maximum));
  form.append("question_types", questionTypes.join(","));
  form.append("depth", depth);
  if (systemPrompt) form.append("system_prompt", systemPrompt);
  const ticket = await createWebSocketTicket();
  const backendOrigin = new URL(configuredBackendUrl).origin;
  const response = await fetch(`${backendOrigin}/api/files/study/stream`, {
    method: "POST",
    headers: {
      Accept: "application/x-ndjson",
      Authorization: `Bearer ${ticket}`,
    },
    body: form,
    signal,
    cache: "no-store",
    credentials: "omit",
  });
  if (!response.ok) {
    throw new Error(await getErrorMessage(response));
  }
  if (!response.body) {
    throw new Error("The backend did not open the document analysis stream.");
  }

  const sections: FileStudySection[] = [];
  const completion: { value: Omit<FileStudyResponse, "sections"> | null } = {
    value: null,
  };
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = "";

  const handleLine = (line: string) => {
    if (!line.trim()) return;
    let event: FileStudyStreamEvent;
    try {
      event = JSON.parse(line) as FileStudyStreamEvent;
    } catch {
      throw new Error("The backend sent an invalid document analysis event.");
    }
    onEvent?.(event);
    if (event.type === "section") sections.push(event.section);
    if (event.type === "complete") completion.value = event.result;
    if (event.type === "error") throw new Error(event.message);
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      pending += decoder.decode(value, { stream: !done });
      const lines = pending.split("\n");
      pending = lines.pop() ?? "";
      for (const line of lines) handleLine(line);
      if (done) break;
    }
    if (pending.trim()) handleLine(pending);
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }
  const completed = completion.value;
  if (!completed) {
    throw new Error("Document processing ended before a final result was returned.");
  }
  return { ...completed, sections };
}

export async function gradeAssessment(
  submissions: Array<{
    question: string;
    type: StudyQuestionType;
    expected_answer: string;
    response: string;
  }>,
  signal?: AbortSignal,
): Promise<{ results: AssessmentGrade[] }> {
  return apiRequest(
    "/api/files/grade",
    {
      method: "POST",
      body: JSON.stringify({ submissions }),
      signal,
    },
    60_000,
  );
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
      const data = JSON.parse(event.data);
      if (
        typeof data === "object" &&
        data !== null &&
        "type" in data &&
        data.type === "ping"
      ) {
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: "pong", timestamp: new Date().toISOString() }));
        }
      }
      onMessage(data);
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
