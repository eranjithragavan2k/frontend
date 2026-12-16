"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";

import Icon from "@/components/ui/Icon";
import FormattedResponse from "@/components/ui/FormattedResponse";
import { previewFileContent, type ChatResponse } from "@/lib/api";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  attachment?: {
    name: string;
    contentType: string;
    sizeBytes: number;
  };
  link?: { href: string; label: string };
  typing?: boolean;
}

const TEXT_FILE_EXTENSIONS = new Set([
  ".csv",
  ".json",
  ".log",
  ".md",
  ".txt",
  ".yaml",
  ".yml",
]);

function fileExtension(file: File): string {
  const dot = file.name.lastIndexOf(".");
  return dot >= 0 ? file.name.slice(dot).toLowerCase() : "";
}

function isPdfFile(file: File): boolean {
  return file.type === "application/pdf" || fileExtension(file) === ".pdf";
}

interface Props {
  connected: boolean;
  geminiConfigured: boolean;
  draft: string;
  onDraftChange: (value: string) => void;
  onNewThread: () => void;
  registerGenerationAbort: (abort: () => void) => () => void;
  onSend: (
    message: string,
    previousInteractionId: string | null,
    signal?: AbortSignal,
    file?: File | null,
  ) => Promise<ChatResponse>;
}

export default function ChatPanel({
  connected,
  geminiConfigured,
  draft,
  onDraftChange,
  onNewThread,
  registerGenerationAbort,
  onSend,
}: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [interactionId, setInteractionId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedMessageKey, setCopiedMessageKey] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState<string | null>(null);
  const [fileViewerOpen, setFileViewerOpen] = useState(false);
  const [fileViewerContent, setFileViewerContent] = useState<string | null>(null);
  const [fileViewerLoading, setFileViewerLoading] = useState(false);
  const [fileViewerError, setFileViewerError] = useState<string | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const messageInputRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeRequestRef = useRef<AbortController | null>(null);
  const previewRequestRef = useRef<AbortController | null>(null);

  useEffect(() => () => {
    activeRequestRef.current?.abort();
    previewRequestRef.current?.abort();
  }, []);

  useEffect(() => {
    if (
      !selectedFile
      || (!selectedFile.type.startsWith("image/") && !isPdfFile(selectedFile))
    ) {
      setFilePreviewUrl(null);
      return;
    }
    const previewUrl = URL.createObjectURL(selectedFile);
    setFilePreviewUrl(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [selectedFile]);

  useEffect(() => {
    const chatScroll = chatScrollRef.current;
    if (chatScroll) chatScroll.scrollTop = chatScroll.scrollHeight;
  }, [error, messages, sending]);

  useEffect(() => {
    const input = messageInputRef.current;
    if (!input) return;
    const baseHeight = 42;
    if (selectedFile) {
      input.style.height = `${baseHeight * 6}px`;
      return;
    }
    input.style.height = `${baseHeight}px`;
    input.style.height = `${Math.min(input.scrollHeight, 84)}px`;
  }, [draft, selectedFile]);

  const copyMessage = async (content: string, key: string) => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard access is unavailable in this browser.");
      }
      await navigator.clipboard.writeText(content);
      setCopiedMessageKey(key);
      setError(null);
      window.setTimeout(() => setCopiedMessageKey((current) => (current === key ? null : current)), 1_500);
    } catch (copyError) {
      setError(
        copyError instanceof Error
          ? copyError.message
          : "Could not copy this message. Check browser clipboard permissions.",
      );
    }
  };

  const openFilePreview = async () => {
    const file = selectedFile;
    if (!file) return;
    previewRequestRef.current?.abort();
    const request = new AbortController();
    previewRequestRef.current = request;
    setFileViewerOpen(true);
    setFileViewerContent(null);
    setFileViewerError(null);

    if (file.type.startsWith("image/") || isPdfFile(file)) return;

    setFileViewerLoading(true);
    try {
      const content = TEXT_FILE_EXTENSIONS.has(fileExtension(file))
        ? await file.text()
        : (await previewFileContent(file, request.signal)).content;
      if (!request.signal.aborted) setFileViewerContent(content);
    } catch (previewError) {
      if (!request.signal.aborted) {
        setFileViewerError(
          previewError instanceof Error
            ? previewError.message
            : "Could not preview this file.",
        );
      }
    } finally {
      if (previewRequestRef.current === request) {
        previewRequestRef.current = null;
        setFileViewerLoading(false);
      }
    }
  };

  const closeFilePreview = () => {
    previewRequestRef.current?.abort();
    previewRequestRef.current = null;
    setFileViewerOpen(false);
    setFileViewerLoading(false);
  };

  const submit = async () => {
    const value = draft.trim();
    if (!value || sending) return;
    if (!connected) {
      setError("FRIDAY backend is offline. Start the backend, then try again.");
      return;
    }
    if (!geminiConfigured) {
      setError("Gemini API key is missing. Set GEMINI_API_KEY in backend/.env.");
      return;
    }
    const userMessage: ChatMessage = {
      role: "user",
      content: value,
      ...(selectedFile
        ? {
            attachment: {
              name: selectedFile.name,
              contentType: selectedFile.type || "application/octet-stream",
              sizeBytes: selectedFile.size,
            },
          }
        : {}),
    };
    setMessages((previous) => [...previous, userMessage].slice(-40));
    setError(null);
    setSending(true);
    const request = new AbortController();
    activeRequestRef.current = request;
    const unregisterGenerationAbort = registerGenerationAbort(() => request.abort());

    try {
      const result = await onSend(
        value,
        interactionId,
        request.signal,
        selectedFile,
      );
      if (request.signal.aborted) return;
      onDraftChange("");
      setSelectedFile(null);
      setInteractionId(result.interaction_id);
      const assistantMessage: ChatMessage = {
        role: "assistant",
        content: result.reply,
        ...(result.navigation_url
          ? {
              link: {
                href: result.navigation_url,
                label: `Open ${new URL(result.navigation_url).hostname.replace(/^www\./, "")}`,
              },
            }
          : {}),
        typing: result.reply.length > 0,
      };
      setMessages((previous) =>
        result.new_thread
          ? [userMessage, assistantMessage]
          : [...previous, assistantMessage].slice(-40),
      );
      let cursor = 0;
      const step = Math.max(2, Math.ceil(result.reply.length / 180));
      await new Promise<void>((resolve) => {
        let settled = false;
        const finishTyping = (interrupted: boolean) => {
          if (settled) return;
          settled = true;
          window.clearInterval(timer);
          request.signal.removeEventListener("abort", handleAbort);
          if (interrupted) {
            setMessages((previous) =>
              previous.map((item) => (item.typing ? { ...item, typing: false } : item)),
            );
          }
          resolve();
        };
        const handleAbort = () => finishTyping(true);
        const timer = window.setInterval(() => {
          cursor = Math.min(cursor + step, result.reply.length);
          setMessages((previous) =>
            previous
              .map((item) =>
                item.typing
                  ? { ...item, content: result.reply.slice(0, cursor), typing: cursor < result.reply.length }
                  : item,
              )
              .slice(-40),
          );
          if (cursor >= result.reply.length) finishTyping(false);
        }, 12);
        request.signal.addEventListener("abort", handleAbort, { once: true });
        if (request.signal.aborted) handleAbort();
        if (result.reply.length === 0) finishTyping(false);
      });
      if (request.signal.aborted) return;
    } catch (sendError) {
      if (request.signal.aborted) return;
      setError(
        sendError instanceof Error
          ? sendError.message
          : "FRIDAY could not send that message.",
      );
    } finally {
      unregisterGenerationAbort();
      if (activeRequestRef.current === request) {
        activeRequestRef.current = null;
        setSending(false);
      }
    }
  };

  return (
    <section className="glass-card chat-panel">
      <div className="flex justify-between items-center mb-5">
        <div className="flex items-center gap-2">
          <Icon name="bot" size={18} className="accent-text" />
          <h3 className="font-semibold text-sm">FRIDAY Communication</h3>
        </div>

        <div className="flex items-center gap-4">
          <div className="chat-connection-status" aria-live="polite">
            <span className={connected ? "is-online" : "is-offline"}>
              {connected ? "BACKEND CONNECTED" : "BACKEND OFFLINE"}
            </span>
            <span className={connected && geminiConfigured ? "is-online" : "is-offline"}>
              {!connected ? "GEMINI UNAVAILABLE" : geminiConfigured ? "GEMINI KEY FOUND" : "GEMINI KEY MISSING"}
            </span>
          </div>
          <button
            type="button"
            className="text-button"
            disabled={sending}
            onClick={() => {
              setMessages([]);
              setInteractionId(null);
              onNewThread();
            }}
          >
            New chat
          </button>
        </div>
      </div>

      <div ref={chatScrollRef} className="chat-scroll">
        {!connected && (
          <div className="text-center py-8 text-slate-500">
            <Icon name="wifiOff" size={28} className="mx-auto mb-3" />
            <p className="text-xs">Start the FRIDAY backend to chat.</p>
          </div>
        )}

        {connected && !geminiConfigured && (
          <div className="text-center py-8 text-slate-500">
            <Icon name="bot" size={28} className="mx-auto mb-3" />
            <p className="text-xs">
              Add GEMINI_API_KEY to enable text chat and file analysis.
            </p>
          </div>
        )}

        {connected && messages.length === 0 && (
          <div className="text-center py-10">
            <Icon name="bot" size={32} className="accent-text mx-auto mb-3" />
            <p className="text-sm text-slate-300">
              Ask FRIDAY anything or attach a file.
            </p>
          </div>
        )}

        {messages.map((item, index) => {
          const messageKey = `${item.role}-${index}`;
          return (
            <div
              key={messageKey}
              className={item.role === "user" ? "flex justify-end gap-2 items-start" : "flex gap-2 items-start"}
            >
              {item.role === "assistant" && (
                <Icon name="bot" size={16} className="accent-text mt-1 shrink-0" />
              )}
              <div
                className={`${item.role === "assistant" ? "assistant-bubble" : "user-bubble"} chat-bubble`}
              >
                <div className="chat-message-toolbar">
                  <button
                    type="button"
                    className="chat-copy-button"
                    onClick={() => void copyMessage(item.content, messageKey)}
                    aria-label={`Copy ${item.role} message`}
                    title={`Copy ${item.role} message`}
                  >
                    <Icon name="copy" size={13} />
                    {copiedMessageKey === messageKey ? "Copied" : "Copy"}
                  </button>
                </div>
                {item.role === "assistant" ? (
                  <>
                    <FormattedResponse content={item.content} />
                    {item.link && (
                      <a
                        className="console-navigation-link"
                        href={item.link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {item.link.label}
                      </a>
                    )}
                    {item.typing && <span className="typing-cursor" aria-hidden="true" />}
                  </>
                ) : (
                  <>
                    {item.attachment && (
                      <div className="chat-message-attachment">
                        <Icon name="file" size={14} />
                        <span>{item.attachment.name}</span>
                        <small>
                          {item.attachment.contentType} · {Math.ceil(item.attachment.sizeBytes / 1024)} KB
                        </small>
                      </div>
                    )}
                    <div>{item.content}</div>
                  </>
                )}
              </div>
              {item.role === "user" && (
                <Icon name="user" size={16} className="text-blue-400 mt-1 shrink-0" />
              )}
            </div>
          );
        })}

        {sending && (
          <div className="flex gap-2 items-start">
            <Icon name="bot" size={16} className="accent-text mt-1" />
            <div className="assistant-bubble chat-bubble text-slate-400">
              "FRIDAY is responding…"
            </div>
          </div>
        )}

        {error && (
          <p role="alert" className="text-xs text-red-300">
            {error}
          </p>
        )}
      </div>

      <div
        className="chat-composer mt-5 pt-4 border-t border-white/10"
      >
        {selectedFile && (
          <div className="chat-file-preview" aria-live="polite">
            <button
              type="button"
              className="chat-file-preview-trigger"
              aria-label={`Preview ${selectedFile.name}`}
              onClick={() => void openFilePreview()}
            >
              {filePreviewUrl && selectedFile.type.startsWith("image/") ? (
                <Image
                  src={filePreviewUrl}
                  alt=""
                  width={96}
                  height={72}
                  unoptimized
                />
              ) : (
                <Icon name="file" size={24} />
              )}
              <span className="chat-file-name" title={selectedFile.name}>{selectedFile.name}</span>
            </button>
            <button
              type="button"
              className="chat-file-remove"
              disabled={sending}
              aria-label="Remove attached file"
              onClick={() => {
                previewRequestRef.current?.abort();
                setSelectedFile(null);
                setFileViewerOpen(false);
                setFileViewerContent(null);
                setFileViewerError(null);
              }}
            >
              <Icon name="close" size={14} />
            </button>
          </div>
        )}
        <div className="chat-composer-controls">
          <input
            ref={fileInputRef}
            className="sr-only"
            type="file"
            accept=".pdf,.docx,.pptx,.xlsx,.txt,.md,.csv,.json,.yaml,.yml,.log,.png,.jpg,.jpeg,.gif,.webp"
            disabled={sending || !connected}
            onChange={(event) => {
              setSelectedFile(event.currentTarget.files?.[0] ?? null);
              setFileViewerOpen(false);
              setFileViewerContent(null);
              setFileViewerError(null);
              event.currentTarget.value = "";
            }}
          />
          <button
            type="button"
            className="chat-attachment-button"
            aria-label="Attach a file"
            title="Attach a file"
            disabled={sending || !connected}
            onClick={() => fileInputRef.current?.click()}
          >
            <Icon name="upload" size={17} />
          </button>
          <textarea
            ref={messageInputRef}
            rows={1}
            value={draft}
            onChange={(event) => onDraftChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void submit();
              }
            }}
            placeholder="Type your message…"
            disabled={sending || !connected}
            className={`chat-composer-input ${selectedFile ? "chat-composer-input-expanded" : ""}`}
          />
          <button
            onClick={() => void submit()}
            disabled={sending || !draft.trim() || !connected}
            className="primary-button disabled:opacity-40"
            aria-label="Send message"
          >
            <Icon name="send" size={17} />
          </button>
        </div>
      </div>
      {fileViewerOpen && selectedFile && (
        <div
          className="file-preview-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeFilePreview();
          }}
        >
          <section
            className="file-preview-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="file-preview-title"
          >
            <header className="file-preview-header">
              <h2 id="file-preview-title">{selectedFile.name}</h2>
              <button
                type="button"
                className="chat-file-remove"
                aria-label="Close file preview"
                onClick={closeFilePreview}
              >
                <Icon name="close" size={14} />
              </button>
            </header>
            {selectedFile.type.startsWith("image/") && filePreviewUrl && (
              <Image
                className="file-preview-image"
                src={filePreviewUrl}
                alt={`Full preview of ${selectedFile.name}`}
                width={1600}
                height={1200}
                unoptimized
              />
            )}
            {isPdfFile(selectedFile) && filePreviewUrl && (
              <iframe
                className="file-preview-pdf"
                src={filePreviewUrl}
                title={`Full preview of ${selectedFile.name}`}
              />
            )}
            {fileViewerLoading && <p className="file-preview-status">Loading full file content…</p>}
            {fileViewerError && <p className="file-preview-error" role="alert">{fileViewerError}</p>}
            {fileViewerContent !== null && (
              <pre className="file-preview-content">{fileViewerContent}</pre>
            )}
          </section>
        </div>
      )}
    </section>
  );
}