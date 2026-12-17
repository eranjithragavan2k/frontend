"use client";

import { useCallback, useEffect, useState } from "react";

import Icon from "@/components/ui/Icon";
import FormattedResponse from "@/components/ui/FormattedResponse";
import { clearChatHistory, deleteChatHistoryEntry } from "@/lib/api";
import {
  clearLocalChatHistory,
  loadChatHistory,
  type ChatHistoryEntry,
} from "@/lib/chatHistory";

export default function HistoryPanel() {
  const [history, setHistory] = useState<ChatHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deletingEntry, setDeletingEntry] = useState<string | null>(null);
  const [clearingHistory, setClearingHistory] = useState(false);

  const refreshHistory = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setHistory(await loadChatHistory());
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Could not load history from MySQL.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const deleteChatEntry = async (id: string) => {
    setDeletingEntry(`chat-${id}`);
    setDeleteError("");
    try {
      await deleteChatHistoryEntry(id);
      setHistory((entries) => entries.filter((entry) => entry.id !== id));
    } catch (deleteFailure) {
      setDeleteError(
        deleteFailure instanceof Error
          ? deleteFailure.message
          : "Could not delete this conversation.",
      );
    } finally {
      setDeletingEntry(null);
    }
  };

  const clearAllHistory = async () => {
    setClearingHistory(true);
    setDeleteError("");
    try {
      await clearChatHistory();
      setHistory([]);
      clearLocalChatHistory();
    } catch (clearFailure) {
      setDeleteError(
        clearFailure instanceof Error
          ? clearFailure.message
          : "Could not clear conversation history.",
      );
    } finally {
      setClearingHistory(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => void refreshHistory(), 0);
    return () => window.clearTimeout(timer);
  }, [refreshHistory]);

  return (
    <section className="feature-page">
      <h1>History</h1>
      <p className="feature-intro">
        Your recent conversations are stored securely.
      </p>
      <button
        type="button"
        className="history-clear-button"
        disabled={loading || clearingHistory || deletingEntry !== null}
        onClick={() => void clearAllHistory()}
      >
        <Icon name="trash" size={15} />
        {clearingHistory ? "Clearing history…" : "Clear All History"}
      </button>
      {deleteError && <p className="history-delete-error" role="alert">{deleteError}</p>}

      {loading ? (
        <div className="empty-state">Loading history from MySQL…</div>
      ) : error ? (
        <div className="feature-notice connection-notice-error" role="alert">
          <Icon name="wifiOff" size={18} />
          <span>{error}</span>
          <button type="button" className="text-button" onClick={() => void refreshHistory()}>Retry</button>
        </div>
      ) : history.length === 0 ? (
        <div className="empty-state">
          <Icon name="history" size={19} />
          Your conversation history will appear here.
        </div>
      ) : (
        <div className="history-sections">
          {history.length > 0 && (
            <section aria-labelledby="chat-history-heading">
              <h2 className="history-section-title" id="chat-history-heading">Conversations</h2>
              <div className="history-list">
                {history.map((entry) => (
                  <article className="history-entry" key={entry.id}>
                    <div className="history-entry-meta">
                      <time dateTime={entry.createdAt}>
                        {new Date(entry.createdAt).toLocaleString()}
                      </time>
                      <div className="history-entry-actions">
                        {entry.model && <span>{entry.model}</span>}
                        <button
                          type="button"
                          className="history-delete-button"
                          aria-label={`Delete conversation: ${entry.question}`}
                          disabled={deletingEntry !== null}
                          onClick={() => void deleteChatEntry(entry.id)}
                        >
                          <Icon name="trash" size={14} />
                          {deletingEntry === `chat-${entry.id}` ? "Deleting…" : "Delete"}
                        </button>
                      </div>
                    </div>
                    <h3 className="history-entry-question">{entry.question}</h3>
                    <div className="history-entry-answer"><FormattedResponse content={entry.answer} /></div>
                  </article>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </section>
  );
}
