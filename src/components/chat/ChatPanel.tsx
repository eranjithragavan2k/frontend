"use client";

import { useEffect, useRef, useState } from "react";

import Icon from "@/components/ui/Icon";
import FormattedResponse from "@/components/ui/FormattedResponse";
import GeneratedImageOutput from "@/components/ui/GeneratedImageOutput";
import { submitChatGPTImagePrompt, type ChatResponse } from "@/lib/api";
import { getImageGenerationPrompt } from "@/lib/imageGeneration";
import usePersistentDraft from "@/hooks/usePersistentDraft";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  image?: string;
  imagePrompt?: string;
  filename?: string;
  storagePath?: string;
  typing?: boolean;
}

interface Props {
  connected: boolean;
  geminiConfigured: boolean;
  draftStorageKey: string;
  registerGenerationAbort: (abort: () => void) => () => void;
  onSend: (
    message: string,
    previousInteractionId: string | null,
    signal?: AbortSignal,
  ) => Promise<ChatResponse>;
}

export default function ChatPanel({
  connected,
  geminiConfigured,
  draftStorageKey,
  registerGenerationAbort,
  onSend,
}: Props) {
  const [message, setMessage] = usePersistentDraft(draftStorageKey);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [interactionId, setInteractionId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [generatingImage, setGeneratingImage] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedMessageKey, setCopiedMessageKey] = useState<string | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const lastInputAtRef = useRef<number | null>(null);
  const activeRequestRef = useRef<AbortController | null>(null);

  useEffect(() => () => activeRequestRef.current?.abort(), []);

  useEffect(() => {
    const chatScroll = chatScrollRef.current;
    if (chatScroll) chatScroll.scrollTop = chatScroll.scrollHeight;
  }, [error, messages, sending]);

  const copyMessage = async (content: string, key: string) => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard access is unavailable in this browser.");
      }
      await navigator.clipboard.writeText(content);
      setCopiedMessageKey(key);
      setError(null);
      window.setTimeout(() => setCopiedMessageKey((current) => current === key ? null : current), 1_500);
    } catch (copyError) {
      setError(
        copyError instanceof Error
          ? copyError.message
          : "Could not copy this message. Check browser clipboard permissions.",
      );
    }
  };

  const submit = async () => {
    const value = message.trim();
    if (!value || sending) return;
    const imagePrompt = getImageGenerationPrompt(value);
    if (imagePrompt !== null && !imagePrompt) {
      setError("Add a description of the image you want FRIDAY to generate.");
      return;
    }

    if (!connected) {
      setError("FRIDAY backend is offline. Start the backend, then try again.");
      return;
    }
    if (imagePrompt === null && !geminiConfigured) {
      setError("Gemini API key is missing. Set GEMINI_API_KEY in backend/.env.");
      return;
    }

    const now = Date.now();
    const startsNewThread =
      lastInputAtRef.current !== null &&
      now - lastInputAtRef.current >= 45_000;
    lastInputAtRef.current = now;
    if (startsNewThread) {
      setMessages([]);
      setInteractionId(null);
    }

    setMessages((previous) => [
      ...previous,
      { role: "user" as const, content: value },
    ].slice(-40));
    setMessage("");
    setError(null);
    setSending(true);
    if (imagePrompt !== null) setGeneratingImage(true);
    const request = new AbortController();
    activeRequestRef.current = request;
    const unregisterGenerationAbort = registerGenerationAbort(() => request.abort());

    try {
      if (imagePrompt !== null) {
        const result = await submitChatGPTImagePrompt(imagePrompt);
        setMessages((previous) => [
          ...previous,
          {
            role: "assistant" as const,
            content: `${result.message}\n\nPrompt: ${imagePrompt}`,
          },
        ].slice(-40));
      } else {
        const result = await onSend(
          value,
          startsNewThread ? null : interactionId,
          request.signal,
        );
        if (request.signal.aborted) return;
        setInteractionId(result.interaction_id);
        if (result.history_saved === false) {
          setError("Reply delivered, but chat history could not be saved. Check the backend database connection.");
        }
        setMessages((previous) => [
          ...previous,
          { role: "assistant" as const, content: "", typing: true },
        ].slice(-40));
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
              setMessages((previous) => previous.map((item) =>
                item.typing ? { ...item, typing: false } : item
              ));
            }
            resolve();
          };
          const handleAbort = () => finishTyping(true);
          const timer = window.setInterval(() => {
            cursor = Math.min(cursor + step, result.reply.length);
            setMessages((previous) =>
              previous.map((item) =>
                item.typing
                  ? { ...item, content: result.reply.slice(0, cursor), typing: cursor < result.reply.length }
                  : item
              ).slice(-40)
            );
            if (cursor >= result.reply.length) finishTyping(false);
          }, 12);
          request.signal.addEventListener("abort", handleAbort, { once: true });
          if (request.signal.aborted) handleAbort();
        });
        if (request.signal.aborted) return;
      }
    } catch (sendError) {
      if (request.signal.aborted) return;
      setError(
        sendError instanceof Error
          ? sendError.message
          : "FRIDAY could not send that message."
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

        <div className="chat-connection-status" aria-live="polite">
          <span className={connected ? "is-online" : "is-offline"}>
            {connected ? "BACKEND CONNECTED" : "BACKEND OFFLINE"}
          </span>
          <span className={connected && geminiConfigured ? "is-online" : "is-offline"}>
            {!connected ? "GEMINI UNAVAILABLE" : geminiConfigured ? "GEMINI KEY FOUND" : "GEMINI KEY MISSING"}
          </span>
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
                Text chat needs GEMINI_API_KEY. Image prompts can be sent to ChatGPT.
            </p>
          </div>
        )}

        {connected && geminiConfigured && messages.length === 0 && (
          <div className="text-center py-10">
            <Icon name="bot" size={32} className="accent-text mx-auto mb-3" />
            <p className="text-sm text-slate-300">
              Ask FRIDAY anything. Replies come from Gemini through the backend.
            </p>
          </div>
        )}

        {messages.map((item, index) => (
          (() => {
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
              {item.role === "assistant"
                ? (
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
                    {item.filename && (
                      <p className="generated-image-location">
                        Saved as {item.filename}
                        {item.storagePath && ` — ${item.storagePath}`}
                      </p>
                    )}
                    {item.typing && <span className="typing-cursor" aria-hidden="true" />}
                  </>
                )
                : item.content}
            </div>
            {item.role === "user" && (
              <Icon name="user" size={16} className="text-blue-400 mt-1 shrink-0" />
            )}
          </div>
            );
          })()
        ))}

        {sending && (
          <div className="flex gap-2 items-start">
            <Icon name="bot" size={16} className="accent-text mt-1" />
            <div className="assistant-bubble chat-bubble text-slate-400">
              {generatingImage ? (
                <span className="generation-status"><span className="generation-spinner" /> Generating image…</span>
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

      <div className="flex gap-2 mt-5 pt-4 border-t border-white/10">
        <input
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void submit();
            }
          }}
          placeholder="Chat with FRIDAY or ask it to create an image..."
          disabled={sending || !connected}
          className="flex-1 min-w-0 bg-slate-900/70 border border-white/10 rounded-xl px-4 py-3 text-sm outline-none focus:border-cyan-500/50"
        />

        <button
          onClick={() => void submit()}
          disabled={sending || !message.trim() || !connected}
          className="primary-button disabled:opacity-40"
          aria-label="Send message"
        >
          <Icon name="send" size={17} />
        </button>
      </div>
    </section>
  );
}
