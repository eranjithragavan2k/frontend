import { getChatHistory, getImageHistory, importChatHistory } from "@/lib/api";

export interface ChatHistoryEntry {
  id: string;
  question: string;
  answer: string;
  model?: string;
  createdAt: string;
}

const STORAGE_KEY = "friday-chat-history-v1";
const MIGRATED_KEY = "friday-chat-history-migrated-to-mysql-v1";
const MAX_HISTORY_ENTRIES = 100;

function isChatHistoryEntry(value: unknown): value is ChatHistoryEntry {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Partial<ChatHistoryEntry>;
  return (
    typeof entry.id === "string" &&
    typeof entry.question === "string" &&
    typeof entry.answer === "string" &&
    typeof entry.model === "string" &&
    typeof entry.createdAt === "string"
  );
}

function readLegacyChatHistory(): ChatHistoryEntry[] {
  if (typeof window === "undefined") return [];

  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (!saved) return [];

    const parsed: unknown = JSON.parse(saved);
    return Array.isArray(parsed)
      ? parsed.filter(isChatHistoryEntry).slice(0, MAX_HISTORY_ENTRIES)
      : [];
  } catch {
    return [];
  }
}

export async function loadChatHistory(): Promise<ChatHistoryEntry[]> {
  if (typeof window === "undefined") return [];

  try {
    if (window.localStorage.getItem(MIGRATED_KEY) !== "true") {
      const legacyEntries = readLegacyChatHistory();
      if (legacyEntries.length > 0) {
        await importChatHistory(legacyEntries.map((entry) => ({
          id: entry.id,
          question: entry.question,
          answer: entry.answer,
          model: entry.model,
          created_at: entry.createdAt,
        })));
      }
      window.localStorage.setItem(MIGRATED_KEY, "true");
    }
  } catch (error) {
    throw new Error(
      error instanceof Error
        ? `Could not migrate browser history to MySQL: ${error.message}`
        : "Could not migrate browser history to MySQL.",
    );
  }

  const entries = await getChatHistory();
  return entries.map((entry) => ({
    id: entry.id,
    question: entry.question,
    answer: entry.answer,
    model: entry.model,
    createdAt: entry.created_at,
  })).slice(0, MAX_HISTORY_ENTRIES);
}

export async function loadImageHistory() {
  const entries = await getImageHistory();
  return entries.slice(0, MAX_HISTORY_ENTRIES).map((entry) => ({
    id: entry.id,
    userChat: entry.user_chat,
    image: entry.gen_image,
    createdAt: entry.created_at,
  }));
}
