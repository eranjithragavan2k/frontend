"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";

import Icon from "@/components/ui/Icon";
import FormattedResponse from "@/components/ui/FormattedResponse";
import {
  deleteChatHistoryEntry,
  deleteImageHistoryEntry,
} from "@/lib/api";
import {
  loadChatHistory,
  loadImageHistory,
  type ChatHistoryEntry,
} from "@/lib/chatHistory";

export default function HistoryPanel() {
  const [history, setHistory] = useState<ChatHistoryEntry[]>([]);
  const [images, setImages] = useState<Awaited<ReturnType<typeof loadImageHistory>>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deletingEntry, setDeletingEntry] = useState<string | null>(null);

  const refreshHistory = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [chatEntries, imageEntries] = await Promise.all([
        loadChatHistory(),
        loadImageHistory(),
      ]);
      setHistory(chatEntries);
      setImages(imageEntries);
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

  const deleteImageEntry = async (id: string) => {
    setDeletingEntry(`image-${id}`);
    setDeleteError("");
    try {
      await deleteImageHistoryEntry(id);
      setImages((entries) => entries.filter((entry) => entry.id !== id));
    } catch (deleteFailure) {
      setDeleteError(
        deleteFailure instanceof Error
          ? deleteFailure.message
          : "Could not delete this image.",
      );
    } finally {
      setDeletingEntry(null);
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
        Your recent conversation and generated image are storing.
      </p>

      {loading ? (
        <div className="empty-state">Loading history from MySQL…</div>
      ) : error ? (
        <div className="feature-notice connection-notice-error" role="alert">
          <Icon name="wifiOff" size={18} />
          <span>{error}</span>
          <button type="button" className="text-button" onClick={() => void refreshHistory()}>Retry</button>
        </div>
      ) : history.length === 0 && images.length === 0 ? (
        <div className="empty-state">
          <Icon name="history" size={19} />
          Your chat and generated-image history will appear here.
        </div>
      ) : (
        <div className="history-sections">
          {deleteError && <p className="history-delete-error" role="alert">{deleteError}</p>}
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
          {images.length > 0 && (
            <section aria-labelledby="image-history-heading">
              <h2 className="history-section-title" id="image-history-heading">Generated images</h2>
              <div className="history-list">
                {images.map((entry) => {
                  const imageSource = getImageSource(entry.image);
                  return (
                    <article className="history-entry" key={`image-${entry.id}`}>
                      <div className="history-entry-meta">
                        <time dateTime={entry.createdAt}>
                          {new Date(entry.createdAt).toLocaleString()}
                        </time>
                        <div className="history-entry-actions">
                          <span>Image</span>
                          <button
                            type="button"
                            className="history-delete-button"
                            aria-label={`Delete generated image: ${entry.userChat}`}
                            disabled={deletingEntry !== null}
                            onClick={() => void deleteImageEntry(entry.id)}
                          >
                            <Icon name="trash" size={14} />
                            {deletingEntry === `image-${entry.id}` ? "Deleting…" : "Delete"}
                          </button>
                        </div>
                      </div>
                      <h3 className="history-entry-question">{entry.userChat}</h3>
                      {imageSource ? (
                        <Image
                          className="history-image"
                          src={imageSource}
                          alt={`Generated image: ${entry.userChat}`}
                          width={1024}
                          height={1024}
                          unoptimized
                        />
                      ) : (
                        <p className="history-image-error" role="status">
                          This image record has an unsupported image format.
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
    </section>
  );
}

function getImageSource(value: string): string | null {
  const image = value.trim();
  if (/^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(image)) return image;
  if (/^https?:\/\//i.test(image) || (image.startsWith("/") && !image.startsWith("//"))) {
    return image;
  }

  const base64 = image.replace(/\s/g, "");
  return /^[A-Za-z0-9+/]+={0,2}$/.test(base64)
    ? `data:image/png;base64,${base64}`
    : null;
}
