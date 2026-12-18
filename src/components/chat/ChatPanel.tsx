"use client";

import { useEffect, useRef, useState } from "react";

import Icon from "@/components/ui/Icon";
import FormattedResponse from "@/components/ui/FormattedResponse";
import FileAttachmentPreview from "@/components/chat/FileAttachmentPreview";
import RelatedResources from "@/components/chat/RelatedResources";
import {
  searchRelatedResources,
  type ChatResponse,
  type RelatedResourcesResponse,
} from "@/lib/api";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  link?: { href: string; label: string };
  resources?: RelatedResourcesResponse;
  resourcesLoading?: boolean;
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
    attachment?: File,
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
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedMessageKey, setCopiedMessageKey] = useState<string | null>(null);
  const [attachment, setAttachment] = useState<File | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const messageInputRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeRequestRef = useRef<AbortController | null>(null);
  const focusInputAfterRequestRef = useRef(false);

  useEffect(() => () => activeRequestRef.current?.abort(), []);

  useEffect(() => {
    const chatScroll = chatScrollRef.current;
    if (chatScroll) chatScroll.scrollTop = chatScroll.scrollHeight;
  }, [error, messages, sending]);

  useEffect(() => {
    if (sending || !focusInputAfterRequestRef.current) return;
    focusInputAfterRequestRef.current = false;
    messageInputRef.current?.focus();
  }, [sending]);

  useEffect(() => {
    const input = messageInputRef.current;
    if (!input) return;
    input.style.height = "42px";
    input.style.height = attachment ? "252px" : `${Math.min(input.scrollHeight, 84)}px`;
  }, [attachment, draft]);

  const copyMessage = async (content: string, key: string) => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard access is unavailable in this browser.");
      }
      await navigator.clipboard.writeText(content);
      setCopiedMessageKey(key);
      setError(null);
      window.setTimeout(() => {
        setCopiedMessageKey((current) => current === key ? null : current);
      }, 1_500);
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
    if (!value || sending || activeRequestRef.current) return;
    if (!connected) {
      setError("FRIDAY backend is offline. Start the backend, then try again.");
      return;
    }
    if (!geminiConfigured) {
      setError("Gemini API key is missing. Set GEMINI_API_KEY in the backend environment.");
      return;
    }

    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: attachment ? `${value}\n[Attached: ${attachment.name}]` : value,
    };
    setMessages((previous) => [...previous, userMessage].slice(-40));
    setError(null);
    setSending(true);
    const request = new AbortController();
    activeRequestRef.current = request;
    const unregisterGenerationAbort = registerGenerationAbort(() => request.abort());

    try {
      const result = await onSend(value, null, request.signal, attachment ?? undefined);
      if (request.signal.aborted) return;
      onDraftChange("");
      setAttachment(null);
      const assistantMessage: ChatMessage = {
        id: crypto.randomUUID(),
        role: "assistant",
        content: result.reply,
        resourcesLoading: true,
        ...(result.navigation_url
          ? {
              link: {
                href: result.navigation_url,
                label: `Open ${new URL(result.navigation_url).hostname.replace(/^www\./, "")}`,
              },
            }
          : {}),
      };
      setMessages((previous) => result.new_thread
        ? [userMessage, assistantMessage]
        : [...previous, assistantMessage].slice(-40));
      void searchRelatedResources(value).then((resources) => {
        setMessages((previous) => previous.map((item) =>
          item.id === assistantMessage.id
            ? { ...item, resources, resourcesLoading: false }
            : item,
        ));
      }).catch(() => {
        const unavailable: RelatedResourcesResponse = {
          query: "",
          relevant: true,
          images: { status: "unavailable", message: null, items: [] },
          videos: { status: "unavailable", message: null, items: [] },
          web: { status: "unavailable", message: null, items: [] },
        };
        setMessages((previous) => previous.map((item) =>
          item.id === assistantMessage.id
            ? { ...item, resources: unavailable, resourcesLoading: false }
            : item,
        ));
      });
    } catch (sendError) {
      if (!request.signal.aborted) {
        setError(
          sendError instanceof Error
            ? sendError.message
            : "FRIDAY could not send that message.",
        );
      }
    } finally {
      unregisterGenerationAbort();
      if (activeRequestRef.current === request) {
        activeRequestRef.current = null;
        focusInputAfterRequestRef.current = true;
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
              onNewThread();
            }}
          >New chat</button>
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
            <p className="text-xs">Add GEMINI_API_KEY to enable AI chat.</p>
          </div>
        )}
        {connected && messages.length === 0 && (
          <div className="text-center py-10">
            <Icon name="bot" size={32} className="accent-text mx-auto mb-3" />
            <p className="text-sm text-slate-300">Ask FRIDAY anything.</p>
          </div>
        )}

        {messages.map((item, index) => {
          const messageKey = item.id || `${item.role}-${index}`;
          return (
            <div
              key={messageKey}
              className={item.role === "user" ? "flex justify-end gap-2 items-start" : "flex gap-2 items-start"}
            >
              {item.role === "assistant" && <Icon name="bot" size={16} className="accent-text mt-1 shrink-0" />}
              <div className={`${item.role === "assistant" ? "assistant-bubble" : "user-bubble"} chat-bubble`}>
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
                      <a className="console-navigation-link" href={item.link.href} target="_blank" rel="noopener noreferrer">
                        {item.link.label}
                      </a>
                    )}
                    <RelatedResources
                      resources={item.resources}
                      loading={item.resourcesLoading}
                    />
                  </>
                ) : <div>{item.content}</div>}
              </div>
              {item.role === "user" && <Icon name="user" size={16} className="text-blue-400 mt-1 shrink-0" />}
            </div>
          );
        })}
        {sending && (
          <div className="flex gap-2 items-start">
            <Icon name="bot" size={16} className="accent-text mt-1" />
            <div className="assistant-bubble chat-bubble text-slate-400">FRIDAY is responding…</div>
          </div>
        )}
        {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
      </div>

      <div className="chat-composer mt-5 pt-4 border-t border-white/10">
        {attachment && (
          <FileAttachmentPreview
            file={attachment}
            onRemove={() => setAttachment(null)}
          />
        )}
        <div className="chat-composer-controls">
          <input
            ref={fileInputRef}
            className="visually-hidden-file-input"
            type="file"
            accept=".pdf,.doc,.docx,.txt,.csv,.xlsx,.xls,.pptx,.ppt,.png,.jpg,.jpeg"
            aria-hidden="true"
            tabIndex={-1}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (!file) return;
              if (file.size > 12 * 1024 * 1024) {
                setError("Files must be 12 MiB or smaller.");
                return;
              }
              setError(null);
              setAttachment(file);
            }}
          />
          <button
            type="button"
            className="chat-upload-button"
            onClick={() => fileInputRef.current?.click()}
            disabled={sending || !connected}
            aria-label="Attach a document or image"
            title="Attach a document or image"
          >
            <Icon name="paperclip" size={17} />
          </button>
          <textarea
            ref={messageInputRef}
            rows={1}
            value={draft}
            className={`chat-composer-input ${attachment ? "chat-composer-input-expanded" : ""}`}
            onChange={(event) => onDraftChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void submit();
              }
            }}
            placeholder="Type your message…"
            disabled={sending || !connected}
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
