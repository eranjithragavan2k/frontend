"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import Image from "next/image";

import Icon from "@/components/ui/Icon";
import FormattedResponse from "@/components/ui/FormattedResponse";
import GeneratedImageOutput from "@/components/ui/GeneratedImageOutput";
import {
  submitChatGPTImagePrompt,
  type ChatResponse,
  type DesktopApplication,
} from "@/lib/api";
import { getImageGenerationPrompt } from "@/lib/imageGeneration";

type VoiceStatus = "ready" | "listening" | "processing" | "speaking" | "error";

interface SpeechAlternative {
  transcript: string;
}

interface SpeechResult {
  0: SpeechAlternative;
  isFinal: boolean;
}

interface SpeechResultList {
  length: number;
  [index: number]: SpeechResult;
}

interface SpeechResultEvent extends Event {
  results: SpeechResultList;
}

interface SpeechErrorEvent extends Event {
  error: string;
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

interface SpeechWindow extends Window {
  SpeechRecognition?: new () => BrowserSpeechRecognition;
  webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
}

interface Props {
  connected: boolean;
  geminiConfigured: boolean;
  applications: DesktopApplication[];
  speechLanguage: string;
  speakReplies: boolean;
  onSend: (
    message: string,
    previousInteractionId: string | null
  ) => Promise<ChatResponse>;
  onOpenApplication: (
    applicationId: string
  ) => Promise<{ application: string }>;
  onRadioChange: (
    radio: "wifi" | "bluetooth",
    enabled: boolean,
  ) => Promise<string>;
  onConnectDevice: (
    kind: "wifi" | "bluetooth",
    name: string,
  ) => Promise<{ name: string; message: string }>;
}

interface ConsoleMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  editable?: boolean;
  previousInteractionId?: string | null;
  image?: string;
}

function removeWakeWord(value: string): string {
  return value
    .replace(/^(?:(?:hey|okay)\s+)?friday\b[\s,.:!-]*/i, "")
    .trim();
}

export default function VoiceConsole({
  connected,
  geminiConfigured,
  applications,
  speechLanguage,
  speakReplies,
  onSend,
  onOpenApplication,
  onRadioChange,
  onConnectDevice,
}: Props) {
  const [command, setCommand] = useState("");
  const [messages, setMessages] = useState<ConsoleMessage[]>([]);
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus>("ready");
  const [error, setError] = useState("");
  const [interactionId, setInteractionId] = useState<string | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [generatingImage, setGeneratingImage] = useState(false);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const finalHandledRef = useRef(false);
  const conversationRef = useRef<HTMLDivElement | null>(null);
  const commandInputRef = useRef<HTMLInputElement | null>(null);
  const messageSequenceRef = useRef(0);
  const hasConversation = messages.length > 0 || voiceStatus === "processing";

  const copyMessage = async (message: ConsoleMessage) => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard access is unavailable in this browser.");
      }
      await navigator.clipboard.writeText(message.content);
      setCopiedMessageId(message.id);
      setError("");
      window.setTimeout(() => {
        setCopiedMessageId((current) => current === message.id ? null : current);
      }, 1_500);
    } catch (copyError) {
      setError(
        copyError instanceof Error
          ? copyError.message
          : "Could not copy this message. Check browser clipboard permissions.",
      );
    }
  };

  const runCommand = useCallback(async (rawCommand: string) => {
    const message = removeWakeWord(rawCommand);
    if (!message) {
      setVoiceStatus("ready");
      return;
    }

    const editedMessage = editingMessageId
      ? messages.find((item) => item.id === editingMessageId && item.role === "user" && item.editable)
      : undefined;
    if (editingMessageId && !editedMessage) {
      setEditingMessageId(null);
      setError("That conversation message can no longer be edited.");
      return;
    }

    if (editedMessage && !connected) {
      setError("The FRIDAY backend is offline. Start the backend and try again.");
      setVoiceStatus("error");
      return;
    }
    if (editedMessage && !geminiConfigured) {
      setError("Add GEMINI_API_KEY to backend/.env before editing this message.");
      setVoiceStatus("error");
      return;
    }

    const userMessageId = editedMessage?.id ?? String(++messageSequenceRef.current);
    const previousInteractionId = editedMessage
      ? editedMessage.previousInteractionId ?? null
      : interactionId;

    setCommand("");
    setError("");
    if (editedMessage) {
      setMessages((previous) => {
        const index = previous.findIndex((item) => item.id === editedMessage.id);
        if (index < 0) return previous;
        return [
          ...previous.slice(0, index),
          { ...previous[index], content: message },
        ];
      });
      setInteractionId(previousInteractionId);
    } else {
      setMessages((previous) => [
        ...previous,
        { id: userMessageId, role: "user" as const, content: message },
      ].slice(-40));
    }
    setEditingMessageId(null);

    if (!connected) {
      setError("The FRIDAY backend is offline. Start the backend and try again.");
      setVoiceStatus("error");
      return;
    }

    const radioMatch = message.match(
      /^(?:(?:turn|switch)\s+(?:the\s+)?)?(wifi|wi-fi|wireless|bluetooth)\s+(on|off)$/i,
    );
    if (!editedMessage && radioMatch) {
      const radio = radioMatch[1].toLowerCase() === "bluetooth" ? "bluetooth" : "wifi";
      const enabled = radioMatch[2].toLowerCase() === "on";
      setVoiceStatus("processing");
      try {
        const reply = await onRadioChange(radio, enabled);
        const assistantMessage: ConsoleMessage = {
          id: String(++messageSequenceRef.current),
          role: "assistant",
          content: reply,
        };
        setMessages((previous) => [...previous, assistantMessage].slice(-40));
        if (speakReplies) speak(reply, speechLanguage);
        setVoiceStatus("ready");
      } catch (radioError) {
        setError(radioError instanceof Error ? radioError.message : `Could not change ${radio} state.`);
        setVoiceStatus("error");
      }
      return;
    }

    const connectMatch = message.match(
      /^connect\s+(?:to\s+)?(wifi|wi-fi|wireless|bluetooth)\s+(.+)$/i,
    );
    if (!editedMessage && connectMatch) {
      const kind = connectMatch[1].toLowerCase() === "bluetooth" ? "bluetooth" : "wifi";
      const deviceName = connectMatch[2].trim().replace(/^["']|["']$/g, "");
      setVoiceStatus("processing");
      try {
        const result = await onConnectDevice(kind, deviceName);
        const reply = result.message || `Connecting to ${result.name}.`;
        const assistantMessage: ConsoleMessage = {
          id: String(++messageSequenceRef.current),
          role: "assistant",
          content: reply,
        };
        setMessages((previous) => [...previous, assistantMessage].slice(-40));
        if (speakReplies) speak(reply, speechLanguage);
        setVoiceStatus("ready");
      } catch (connectError) {
        setError(connectError instanceof Error ? connectError.message : `Could not connect to that ${kind} device.`);
        setVoiceStatus("error");
      }
      return;
    }

    const openMatch = message.match(/^(?:open|launch|start)\s+(.+)$/i);
    if (!editedMessage && openMatch) {
      const requested = openMatch[1].trim().toLowerCase();
      const application = applications.find((item) =>
        item.available && (
          item.id.toLowerCase() === requested ||
          item.name.toLowerCase() === requested ||
          item.name.toLowerCase().includes(requested) ||
          requested.includes(item.id.toLowerCase())
        )
      );

      if (!application) {
        const names = applications.filter((item) => item.available).map((item) => item.name).join(", ");
        setError(
          names
            ? `That app is unavailable. Installed options: ${names}.`
            : "No approved desktop applications are available from the backend."
        );
        setVoiceStatus("error");
        return;
      }

      setVoiceStatus("processing");
      try {
        const result = await onOpenApplication(application.id);
        const reply = `Opening ${result.application}.`;
        const assistantMessage: ConsoleMessage = {
          id: String(++messageSequenceRef.current),
          role: "assistant",
          content: reply,
        };
        setMessages((previous) => [
          ...previous,
          assistantMessage,
        ].slice(-40));
        if (speakReplies) speak(reply, speechLanguage);
        setVoiceStatus("ready");
      } catch (launchError) {
        const detail =
          launchError instanceof Error
            ? launchError.message
            : "Could not open that application.";
        setError(detail);
        setVoiceStatus("error");
      }
      return;
    }

    const imagePrompt = getImageGenerationPrompt(message);
    if (imagePrompt !== null) {
      if (!imagePrompt) {
        setError("Add a description of the image you want FRIDAY to generate.");
        setVoiceStatus("error");
        return;
      }
      setVoiceStatus("processing");
      setGeneratingImage(true);
      try {
        const result = await submitChatGPTImagePrompt(imagePrompt);
        const assistantMessage: ConsoleMessage = {
          id: String(++messageSequenceRef.current),
          role: "assistant",
          content: `${result.message}\n\nPrompt: ${imagePrompt}`,
        };
        setMessages((previous) => [...previous, assistantMessage].slice(-40));
        setVoiceStatus("ready");
        if (speakReplies) speak(result.message, speechLanguage);
      } catch (generationError) {
        setError(
          generationError instanceof Error
            ? generationError.message
            : "FRIDAY could not generate that image.",
        );
        setVoiceStatus("error");
      } finally {
        setGeneratingImage(false);
      }
      return;
    }

    if (!geminiConfigured) {
      setError("Add GEMINI_API_KEY to backend/.env before using AI chat.");
      setVoiceStatus("error");
      return;
    }

    setVoiceStatus("processing");
    if (!editedMessage) {
      setMessages((previous) => previous.map((item) =>
        item.id === userMessageId
          ? { ...item, editable: true, previousInteractionId: interactionId }
          : item
      ));
    }
    try {
      const result = await onSend(message, previousInteractionId);
      setInteractionId(result.interaction_id);
      if (result.history_saved === false) {
        setError("Reply delivered, but chat history could not be saved. Check the backend database connection.");
      }
      const assistantMessage: ConsoleMessage = {
        id: String(++messageSequenceRef.current),
        role: "assistant",
        content: result.reply,
      };
      setMessages((previous) => [
        ...previous,
        assistantMessage,
      ].slice(-40));
      setVoiceStatus("ready");
      if (speakReplies) speak(result.reply, speechLanguage);
    } catch (sendError) {
      const detail =
        sendError instanceof Error
          ? sendError.message
          : "FRIDAY could not complete that request.";
      setError(detail);
      setVoiceStatus("error");
    }
  }, [
    applications,
    connected,
    geminiConfigured,
    editingMessageId,
    interactionId,
    messages,
    onOpenApplication,
    onRadioChange,
    onConnectDevice,
    onSend,
    speakReplies,
    speechLanguage,
  ]);

  useEffect(() => {
    const conversation = conversationRef.current;
    if (conversation) conversation.scrollTop = conversation.scrollHeight;
  }, [messages, voiceStatus]);

  useEffect(() => () => {
    recognitionRef.current?.abort();
    if (typeof window !== "undefined") window.speechSynthesis?.cancel();
  }, []);

  const toggleMicrophone = () => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      return;
    }

    const speechWindow = window as SpeechWindow;
    const Recognition =
      speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;

    if (!Recognition) {
      setError(
        "Voice recognition is not supported by this browser. Use the command box below."
      );
      setVoiceStatus("error");
      return;
    }

    setError("");
    setVoiceStatus("listening");
    finalHandledRef.current = false;

    const recognition = new Recognition();
    recognition.lang = speechLanguage;
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.onstart = () => setVoiceStatus("listening");
    recognition.onresult = (event) => {
      const result = event.results[event.results.length - 1];
      const heard = result?.[0]?.transcript?.trim() ?? "";

      if (result?.isFinal && heard && !finalHandledRef.current) {
        finalHandledRef.current = true;
        void runCommand(heard);
      }
    };
    recognition.onerror = (event) => {
      setVoiceStatus("error");
      setError(
        event.error === "not-allowed"
          ? "Allow microphone access in your browser to use voice commands."
          : `Voice recognition error: ${event.error}.`
      );
    };
    recognition.onend = () => {
      recognitionRef.current = null;
      setVoiceStatus((current) =>
        current === "listening" ? "ready" : current
      );
    };
    recognitionRef.current = recognition;

    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setVoiceStatus("error");
      setError("Could not start the microphone. Please try again.");
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!command.trim() || voiceStatus === "processing") return;
    void runCommand(command);
  };

  const startNewChat = () => {
    recognitionRef.current?.abort();
    recognitionRef.current = null;
    window.speechSynthesis?.cancel();
    finalHandledRef.current = false;
    setCommand("");
    setMessages([]);
    setInteractionId(null);
    setEditingMessageId(null);
    setError("");
    setVoiceStatus("ready");
  };

  return (
    <section className={`voice-console ${hasConversation ? "has-conversation" : ""}`}>
      <div
        className={`friday-orb ${voiceStatus === "listening" ? "is-listening" : ""} ${voiceStatus === "processing" ? "is-processing" : ""}`}
        aria-label="FRIDAY assistant"
      >
        <div className="orb-ring orb-ring-one" />
        <div className="orb-ring orb-ring-two" />
        <div className="orb-ring orb-ring-three" />
        <div className="orb-particle particle-one" />
        <div className="orb-particle particle-two" />
        <div className="orb-particle particle-three" />
        <Image
          src="/logo.png"
          alt="FRIDAY assistant logo"
          width={264}
          height={264}
          className="orb-logo"
        />
      </div>

      {voiceStatus === "listening" ? (
        <div className="voice-activity" role="status" aria-label="FRIDAY is listening">
          <div className="voice-wave" aria-hidden="true">
            {[0, 1, 2, 3, 4, 5, 6].map((bar) => (
              <span key={bar} style={{ animationDelay: `${bar * 90}ms` }} />
            ))}
          </div>
          <span className="voice-activity-label">FRIDAY IS LISTENING</span>
          <button type="button" className="voice-stop-button" onClick={toggleMicrophone}>
            <Icon name="micOff" size={15} />
            Stop
          </button>
        </div>
      ) : (
        <div className="console-guidance">
          <p className="voice-instruction">
            {voiceStatus === "processing"
              ? generatingImage ? "FRIDAY is submitting your image prompt to ChatGPT" : "FRIDAY is working on it"
              : "Use the mic in the command bar to speak"}
          </p>
          <p className="voice-hint">
            Say “Friday, open Firefox” or type a command below.
          </p>
        </div>
      )}

      {hasConversation && (
        <div
          ref={conversationRef}
          className="console-conversation"
          role="log"
          aria-label="Conversation with FRIDAY"
          aria-live="polite"
          aria-relevant="additions text"
        >
          {messages.map((message) => (
            <div
              key={message.id}
              className={`console-message ${message.role === "assistant" ? "assistant" : "user"}`}
            >
              <div className="console-message-header">
                <span>{message.role === "assistant" ? "FRIDAY" : "YOU"}</span>
                {message.role === "assistant" && (
                  <button
                    type="button"
                    className="console-message-copy"
                    onClick={() => void copyMessage(message)}
                    aria-label={copiedMessageId === message.id ? "FRIDAY reply copied" : "Copy FRIDAY reply"}
                    title={copiedMessageId === message.id ? "Copied" : "Copy reply"}
                  >
                    <Icon name="copy" size={12} />
                    {copiedMessageId === message.id ? "Copied" : "Copy"}
                  </button>
                )}
                {message.role === "user" && message.editable && (
                  <button
                    type="button"
                    className="console-message-edit"
                    disabled={voiceStatus === "processing" || voiceStatus === "listening"}
                    aria-label="Edit and regenerate this message"
                    title="Edit and regenerate"
                    onClick={() => {
                      setCommand(message.content);
                      setEditingMessageId(message.id);
                      setError("");
                      commandInputRef.current?.focus();
                    }}
                  >
                    <Icon name="edit" size={13} />
                    Edit
                  </button>
                )}
              </div>
              {message.role === "assistant" ? (
                <>
                  <FormattedResponse content={message.content} />
                  {message.image && (
                    <GeneratedImageOutput
                      src={message.image}
                      alt="Image generated from your prompt"
                    />
                  )}
                </>
              ) : <p>{message.content}</p>}
            </div>
          ))}
          {voiceStatus === "processing" && (
            <div className="console-message assistant console-thinking">
              <div className="console-message-header"><span>FRIDAY</span></div>
              <p>{generatingImage ? "Opening ChatGPT and submitting your prompt…" : "Thinking…"}</p>
            </div>
          )}
        </div>
      )}
      {error && <p className="console-error" role="alert">{error}</p>}
      {editingMessageId && (
        <p className="console-edit-note" role="status">
          Regenerating replaces this reply and removes later messages in the current chat.
        </p>
      )}

      <form className="command-form" onSubmit={submit}>
        <Icon name="message" size={18} className="command-form-icon" />
        <input
          ref={commandInputRef}
          value={command}
          onChange={(event) => setCommand(event.target.value)}
          placeholder={editingMessageId ? "Edit your message, then regenerate..." : "Type a command or ask FRIDAY..."}
          aria-label="Command for FRIDAY"
          disabled={voiceStatus === "processing"}
        />
        {editingMessageId && (
          <button
            type="button"
            className="command-cancel-edit"
            onClick={() => {
              setEditingMessageId(null);
              setCommand("");
              setError("");
            }}
            aria-label="Cancel editing"
            title="Cancel editing"
          >
            <Icon name="close" size={16} />
          </button>
        )}
        {voiceStatus !== "listening" && (
          <button
            type="button"
            className="command-mic"
            onClick={toggleMicrophone}
            aria-label="Start voice input"
            disabled={voiceStatus === "processing" || editingMessageId !== null}
          >
            <Icon name="mic" size={18} />
          </button>
        )}
        <button
          type="submit"
          className="command-send"
          disabled={voiceStatus === "processing" || !command.trim()}
          aria-label={editingMessageId ? "Regenerate edited message" : "Send command"}
          title={editingMessageId ? "Regenerate edited message" : "Send command"}
        >
          <Icon name="send" size={17} />
        </button>
        {hasConversation && (
          <button
            type="button"
            className="command-new-chat"
            onClick={startNewChat}
            disabled={voiceStatus === "processing"}
            aria-label="Start a new chat"
            title="New chat"
          >
            <Icon name="plus" size={18} />
          </button>
        )}
      </form>
      {!geminiConfigured && connected && (
        <p className="voice-setup-note">
          App launch works now. Add a Gemini API key to enable AI answers.
        </p>
      )}
    </section>
  );
}

function speak(text: string, language: string) {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = language;
  window.speechSynthesis.speak(utterance);
}
