"use client";

import { useEffect, useRef, useState } from "react";

import Icon from "@/components/ui/Icon";
import FormattedResponse from "@/components/ui/FormattedResponse";
import GeneratedImageOutput from "@/components/ui/GeneratedImageOutput";
import type { ChatResponse } from "@/lib/api";
import { getImageGenerationPrompt } from "@/lib/imageGeneration";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  image?: string;
  imagePrompt?: string;
  filename?: string;
  storagePath?: string;
  link?: { href: string; label: string };
  typing?: boolean;
}

interface Props {
  connected: boolean;
  geminiConfigured: boolean;
  draft: string;
  onDraftChange: (value: string) => void;
  selectedFile: File | null;
  onFileChange: (file: File | null) => void;
  onNewThread: () => void;
  registerGenerationAbort: (abort: () => void) => () => void;
  onSend: (
    message: string,
    previousInteractionId: string | null,
    signal?: AbortSignal,
    file?: File | null,
  ) => Promise<ChatResponse>;
}

async function renderPdfFirstPage(file: File): Promise<string | null> {
  try {
    const pdfjsLib = await import("pdfjs-dist");
    if (
      typeof window !== "undefined" &&
      pdfjsLib.GlobalWorkerOptions &&
      !pdfjsLib.GlobalWorkerOptions.workerSrc
    ) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
        "pdfjs-dist/build/pdf.worker.min.mjs",
        import.meta.url,
      ).toString();
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const loadingTask = pdfjsLib.getDocument({ data: bytes });
    const pdf = await loadingTask.promise;
    const page = await pdf.getPage(1);
    const viewport = page.getViewport({ scale: 1 });
    const targetWidth = 160;
    const scale = targetWidth / viewport.width;
    const scaledViewport = page.getViewport({ scale });

    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(scaledViewport.width);
    canvas.height = Math.ceil(scaledViewport.height);
    const context = canvas.getContext("2d");
    if (!context) return null;

    await page.render({ canvas, canvasContext: context, viewport: scaledViewport }).promise;
    return canvas.toDataURL("image/png");
  } catch {
    return null;
  }
}

export default function ChatPanel({
  connected,
  geminiConfigured,
  draft,
  onDraftChange,
  selectedFile,
  onFileChange,
  onNewThread,
  registerGenerationAbort,
  onSend,
}: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [interactionId, setInteractionId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [generatingImage, setGeneratingImage] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedMessageKey, setCopiedMessageKey] = useState<string | null>(null);
  const [filePreview, setFilePreview] = useState<{ file: File; url: string } | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messageInputRef = useRef<HTMLTextAreaElement | null>(null);
  const activeRequestRef = useRef<AbortController | null>(null);

  useEffect(() => () => activeRequestRef.current?.abort(), []);

  useEffect(() => {
    if (!selectedFile) return;

    let cancelled = false;
    let objectUrl: string | null = null;

    const buildPreview = async () => {
      if (selectedFile.type.startsWith("image/")) {
        objectUrl = URL.createObjectURL(selectedFile);
        if (!cancelled) {
          setFilePreview({ file: selectedFile, url: objectUrl });
        } else {
          URL.revokeObjectURL(objectUrl);
        }
        return;
      }

      const isPdf =
        selectedFile.type === "application/pdf" ||
        selectedFile.name.toLowerCase().endsWith(".pdf");

      if (isPdf) {
        const thumbnailDataUrl = await renderPdfFirstPage(selectedFile);
        if (!cancelled && thumbnailDataUrl) {
          setFilePreview({ file: selectedFile, url: thumbnailDataUrl });
          return;
        }
      }

      if (!cancelled) {
        setFilePreview(null);
      }
    };

    void buildPreview();

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [selectedFile]);

  useEffect(() => {
    const chatScroll = chatScrollRef.current;
    if (chatScroll) chatScroll.scrollTop = chatScroll.scrollHeight;
  }, [error, messages, sending]);

  useEffect(() => {
    const input = messageInputRef.current;
    if (!input) return;
    const baseHeight = 42;
    const maxHeight = selectedFile ? baseHeight * 6 : 84;
    input.style.height = `${baseHeight}px`;
    input.style.height = `${Math.min(input.scrollHeight, maxHeight)}px`;
  }, [draft, selectedFile]);

  const updateSelectedFile = (file: File | null) => {
    setFilePreview(null);
    onFileChange(file);
  };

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

  const submit = async () => {
    const value = draft.trim();
    if (!value || sending) return;
    const imagePrompt = selectedFile ? null : getImageGenerationPrompt(value);
    if (imagePrompt !== null && !imagePrompt) {
      setError("Add a description of the image you want FRIDAY to generate.");
      return;
    }

    if (!connected) {
      setError("FRIDAY backend is offline. Start the backend, then try again.");
      return;
    }
    if (!geminiConfigured) {
      setError("Gemini API key is missing. Set GEMINI_API_KEY in backend/.env.");
      return;
    }
    if (selectedFile && selectedFile.size > 10 * 1024 * 1024) {
      setError("Files must be 10 MB or smaller.");
      return;
    }

    const userMessage: ChatMessage = {
      role: "user",
      content: value || `Analyze ${selectedFile?.name ?? "the attached file"}`,
      ...(selectedFile ? { filename: selectedFile.name } : {}),
    };
    setMessages((previous) => [...previous, userMessage].slice(-40));
    setError(null);
    setSending(true);
    if (imagePrompt !== null || selectedFile) setGeneratingImage(imagePrompt !== null);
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
      if (selectedFile) updateSelectedFile(null);
      setInteractionId(result.interaction_id);
      const assistantMessage: ChatMessage = {
        role: "assistant",
        content: "",
        ...(result.image ? { image: result.image } : {}),
        ...(result.image_prompt ? { imagePrompt: result.image_prompt } : {}),
        ...(result.filename ? { filename: result.filename } : {}),
        ...(result.storage_path ? { storagePath: result.storage_path } : {}),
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
        setGeneratingImage(false);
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
              Add GEMINI_API_KEY to enable text, file analysis, and Image Studio.
            </p>
          </div>
        )}

        {connected && messages.length === 0 && (
          <div className="text-center py-10">
            <Icon name="bot" size={32} className="accent-text mx-auto mb-3" />
            <p className="text-sm text-slate-300">
              Ask FRIDAY anything, attach a file, or request an image.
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
                    {item.imagePrompt && (
                      <div className="generated-image-prompt">{item.imagePrompt}</div>
                    )}
                    {item.image && (
                      <GeneratedImageOutput
                        src={item.image}
                        alt={item.imagePrompt || "Image generated by FRIDAY"}
                        filename={item.filename}
                      />
                    )}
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
                    {item.filename && (
                      <p className="generated-image-location">
                        Saved as {item.filename}
                        {item.storagePath && ` — ${item.storagePath}`}
                      </p>
                    )}
                    {item.typing && <span className="typing-cursor" aria-hidden="true" />}
                  </>
                ) : (
                  item.content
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
              {generatingImage ? (
                <span className="generation-status">
                  <span className="generation-spinner" /> Generating image…
                </span>
              ) : selectedFile ? (
                <span className="generation-status">
                  <span className="generation-spinner" /> Analyzing {selectedFile.name}…
                </span>
              ) : (
                "FRIDAY is responding…"
              )}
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
        className={`chat-composer mt-5 pt-4 border-t border-white/10${
          selectedFile ? " chat-composer-file-attached" : ""
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          className="sr-only"
          accept=".pdf,.docx,.pptx,.xlsx,.txt,.md,.csv,.json,.yaml,.yml,.log,.png,.jpg,.jpeg,.gif,.webp"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0] ?? null;
            updateSelectedFile(file);
            event.currentTarget.value = "";
            setError(null);
          }}
        />
        {selectedFile && (
          <div className="chat-file-preview flex flex-col items-start gap-1.5" aria-live="polite">
            {filePreview?.file === selectedFile ? (
              <img
                src={filePreview.url}
                alt={`Preview of ${selectedFile.name}`}
                className="max-h-28 w-auto rounded object-contain"
              />
            ) : (
              <Icon name="file" size={24} />
            )}
            <div className="flex items-center gap-2 max-w-full">
              <span className="chat-file-name" title={selectedFile.name}>
                {selectedFile.name}
              </span>
              <button
                type="button"
                className="chat-file-remove"
                aria-label={`Remove ${selectedFile.name}`}
                title="Remove attached file"
                disabled={sending}
                onClick={() => updateSelectedFile(null)}
              >
                <Icon name="close" size={14} />
              </button>
            </div>
          </div>
        )}
        <div className="chat-composer-controls">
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
            placeholder={
              selectedFile
                ? "Type a prompt about the attached file…"
                : "Chat, attach a file, or ask for an image…"
            }
            disabled={sending || !connected}
            className={`chat-composer-input${selectedFile ? " chat-composer-input-expanded" : ""}`}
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
    </section>
  );
}