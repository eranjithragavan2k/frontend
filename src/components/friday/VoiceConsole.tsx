"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import Image from "next/image";

import Icon from "@/components/ui/Icon";
import FormattedResponse from "@/components/ui/FormattedResponse";
import {
  AUDIO_WS_URL,
  createWebSocketTicket,
  recordConversationTurn,
  type ChatResponse,
} from "@/lib/api";
import { THREAD_IDLE_THRESHOLD_MS } from "@/lib/conversation";
import { speakWithVoiceProfile, type VoiceProfileId } from "@/lib/voice";

type VoiceStatus = "ready" | "connecting" | "listening" | "processing" | "error";
const LIVE_AUDIO_JITTER_BUFFER_SECONDS = 0.04;

interface Props {
  visible: boolean;
  connected: boolean;
  geminiConfigured: boolean;
  conversationEpoch: number;
  speakReplies: boolean;
  voiceProfileId: VoiceProfileId;
  systemPrompt: string;
  draft: string;
  onDraftChange: (value: string) => void;
  registerGenerationAbort: (abort: () => void) => () => void;
  onBargeIn: () => void;
  onNewThread: () => void;
  onUserInput: () => void;
  onVoiceModeChange: (active: boolean) => void;
  onSend: (
    message: string,
    previousInteractionId: string | null,
    signal?: AbortSignal,
    file?: File | null,
  ) => Promise<ChatResponse>;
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
  link?: { href: string; label: string };
}

function removeWakeWord(value: string): string {
  return value
    .replace(/^(?:(?:hey|okay)\s+)?friday\b[\s,.:!-]*/i, "")
    .trim();
}

function speechText(text: string): string {
  return text
    .replace(/```[\w+-]*\s*[\s\S]*?(?:```|$)/g, " ")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/^\s*(?:[-*+]\s+|\d{1,3}[.)]\s+)/gm, "")
    .replace(/^\s*(?:\|?[\s:|-]+\|?)\s*$/gm, "")
    .replace(/\*\*/g, "")
    .replace(/\*/g, "")
    .replace(/__([\s\S]*?)__/g, "$1")
    .replace(/(^|[^\w])_([^_\n]+)_([^\w]|$)/g, "$1$2$3")
    .replace(/~~([\s\S]*?)~~/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\|/g, ", ")
    .replace(/\s*\n+\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function mergeTranscript(current: string, update: string): string {
  if (update.startsWith(current)) return update;
  if (current.startsWith(update)) return current;
  return current + update;
}

function encodePcm16(input: Float32Array, sampleRate: number): ArrayBuffer {
  const sampleCount = Math.floor(input.length * 16_000 / sampleRate);
  const output = new ArrayBuffer(sampleCount * 2);
  const view = new DataView(output);
  const scale = sampleRate / 16_000;

  for (let index = 0; index < sampleCount; index += 1) {
    const start = Math.floor(index * scale);
    const end = Math.min(input.length, Math.max(start + 1, Math.floor((index + 1) * scale)));
    let sample = 0;
    for (let sourceIndex = start; sourceIndex < end; sourceIndex += 1) {
      sample += input[sourceIndex];
    }
    sample /= end - start;
    const clipped = Math.max(-1, Math.min(1, sample));
    view.setInt16(index * 2, clipped < 0 ? clipped * 0x8000 : clipped * 0x7fff, true);
  }

  return output;
}

function releaseAudioResources(
  stream?: MediaStream,
  context?: AudioContext,
  processor?: ScriptProcessorNode,
  muteGain?: GainNode,
) {
  if (processor) {
    processor.onaudioprocess = null;
    processor.disconnect();
  }
  muteGain?.disconnect();
  stream?.getTracks().forEach((track) => track.stop());
  if (context && context.state !== "closed") {
    void context.close().catch((error: unknown) => {
      console.warn("Could not close the audio context.", error);
    });
  }
}

export default function VoiceConsole({
  visible,
  connected,
  geminiConfigured,
  conversationEpoch,
  speakReplies,
  voiceProfileId,
  systemPrompt,
  draft: command,
  onDraftChange: setCommand,
  registerGenerationAbort,
  onBargeIn,
  onNewThread,
  onUserInput,
  onVoiceModeChange,
  onSend,
  onRadioChange,
  onConnectDevice,
}: Props) {
  const [messages, setMessages] = useState<ConsoleMessage[]>([]);
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus>("ready");
  const [voiceSessionActive, setVoiceSessionActive] = useState(false);
  const [error, setError] = useState("");
  const [interactionId, setInteractionId] = useState<string | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [requestAbortable, setRequestAbortable] = useState(false);
  const liveSocketRef = useRef<WebSocket | null>(null);
  const pendingSocketRef = useRef<WebSocket | null>(null);
  const audioSessionRotatingRef = useRef(false);
  const rotationAudioBufferRef = useRef<ArrayBuffer[]>([]);
  const microphoneStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const muteGainRef = useRef<GainNode | null>(null);
  const playbackTimeRef = useRef(0);
  const playbackSourcesRef = useRef(new Set<AudioBufferSourceNode>());
  const assistantOutputActiveRef = useRef(false);
  const transcriptMessageIdsRef = useRef<Record<"user" | "assistant", string | null>>({
    user: null,
    assistant: null,
  });
  const startAttemptRef = useRef(0);
  const sessionIdleTimerRef = useRef<number | null>(null);
  const rotateLiveAudioSessionRef = useRef<(() => Promise<void>) | null>(null);
  const resetChatStateOnNextInputRef = useRef(false);
  const conversationEpochRef = useRef(conversationEpoch);
  const activeRequestRef = useRef<AbortController | null>(null);
  const requestSequenceRef = useRef(0);
  const suppressAssistantOutputRef = useRef(false);
  const fallbackModeRef = useRef(false);
  const conversationRef = useRef<HTMLDivElement | null>(null);
  const commandInputRef = useRef<HTMLTextAreaElement | null>(null);
  const focusCommandAfterTurnRef = useRef(false);
  const messageSequenceRef = useRef(0);
  const hasConversation = messages.length > 0 || voiceStatus === "processing";
  const voiceModeActive =
    voiceStatus === "connecting" ||
    voiceStatus === "listening" ||
    voiceSessionActive;

  useEffect(() => {
    onVoiceModeChange(voiceModeActive);
  }, [onVoiceModeChange, voiceModeActive]);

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

  const stopLiveAudio = useCallback(() => {
    startAttemptRef.current += 1;
    if (sessionIdleTimerRef.current !== null) {
      window.clearTimeout(sessionIdleTimerRef.current);
      sessionIdleTimerRef.current = null;
    }
    const sockets = new Set([
      liveSocketRef.current,
      pendingSocketRef.current,
    ]);
    liveSocketRef.current = null;
    pendingSocketRef.current = null;
    audioSessionRotatingRef.current = false;
    rotationAudioBufferRef.current = [];
    setVoiceSessionActive(false);
    for (const socket of sockets) {
      if (socket && socket.readyState < WebSocket.CLOSING) {
        socket.close(1000, "Audio stopped");
      }
    }
    activeRequestRef.current?.abort();
    activeRequestRef.current = null;
    setRequestAbortable(false);
    requestSequenceRef.current += 1;

    for (const source of playbackSourcesRef.current) {
      try {
        source.stop();
      } catch {
        console.warn("Could not stop a completed audio playback source.");
      }
    }
    playbackSourcesRef.current.clear();
    playbackTimeRef.current = 0;

    releaseAudioResources(
      microphoneStreamRef.current ?? undefined,
      audioContextRef.current ?? undefined,
      processorRef.current ?? undefined,
      muteGainRef.current ?? undefined,
    );
    microphoneStreamRef.current = null;
    audioContextRef.current = null;
    processorRef.current = null;
    muteGainRef.current = null;
    transcriptMessageIdsRef.current = { user: null, assistant: null };
    assistantOutputActiveRef.current = false;
    suppressAssistantOutputRef.current = false;
    fallbackModeRef.current = false;
    resetChatStateOnNextInputRef.current = false;
  }, []);

  const stopAssistantPlayback = useCallback(() => {
    suppressAssistantOutputRef.current = true;
    assistantOutputActiveRef.current = false;
    for (const source of playbackSourcesRef.current) {
      try {
        source.stop();
      } catch {
        console.warn("Could not stop interrupted audio playback.");
      }
    }
    playbackSourcesRef.current.clear();
    playbackTimeRef.current = audioContextRef.current?.currentTime ?? 0;
  }, []);

  const handleLiveAudioMessage = useCallback((data: unknown) => {
    if (data instanceof ArrayBuffer) {
      if (suppressAssistantOutputRef.current) return;
      const context = audioContextRef.current;
      if (!context || data.byteLength < 2) return;

      const sampleCount = Math.floor(data.byteLength / 2);
      const audioBuffer = context.createBuffer(1, sampleCount, 24_000);
      const samples = audioBuffer.getChannelData(0);
      const view = new DataView(data);
      for (let index = 0; index < sampleCount; index += 1) {
        samples[index] = view.getInt16(index * 2, true) / 0x8000;
      }

      assistantOutputActiveRef.current = true;
      const source = context.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(context.destination);
      const startAt = Math.max(
        playbackTimeRef.current,
        context.currentTime + LIVE_AUDIO_JITTER_BUFFER_SECONDS,
      );
      source.start(startAt);
      playbackTimeRef.current = startAt + audioBuffer.duration;
      playbackSourcesRef.current.add(source);
      source.onended = () => playbackSourcesRef.current.delete(source);
      return;
    }

    if (typeof data !== "object" || data === null) return;
    const message = data as {
      type?: string;
      role?: string;
      text?: string;
      finished?: boolean;
      message?: string;
      mode?: string;
    };

    if (message.type === "interrupted") {
      stopAssistantPlayback();
      setVoiceStatus("listening");
      return;
    }

    if (message.type === "error") {
      setError(message.message || "Real-time audio connection failed.");
      stopLiveAudio();
      setVoiceStatus("error");
      return;
    }

    if (message.type === "fallback") {
      fallbackModeRef.current = message.mode !== "live";
      setError("");
      const partialAssistantId = transcriptMessageIdsRef.current.assistant;
      if (partialAssistantId) {
        setMessages((previous) => previous.filter((item) => item.id !== partialAssistantId));
        transcriptMessageIdsRef.current.assistant = null;
      }
      setVoiceStatus("listening");
      return;
    }

    if (message.type === "processing") {
      setError("");
      setVoiceStatus("processing");
      return;
    }

    if (message.type === "listening") {
      setVoiceStatus("listening");
      return;
    }

    if (message.type === "turn_error") {
      setError(message.message || "The fallback voice turn could not be completed.");
      setVoiceStatus("listening");
      return;
    }

    if (
      message.type !== "transcript" ||
      (message.role !== "user" && message.role !== "assistant") ||
      !message.text
    ) {
      return;
    }

    const role = message.role;
    if (role === "assistant" && suppressAssistantOutputRef.current) return;
    if (role === "assistant") {
      assistantOutputActiveRef.current = !message.finished;
      if (message.finished && fallbackModeRef.current) {
        assistantOutputActiveRef.current = true;
        const started = speak(
          message.text,
          voiceProfileId,
          () => {
            assistantOutputActiveRef.current = false;
          },
        );
        if (!started) assistantOutputActiveRef.current = false;
      }
    }
    if (role === "user") {
      if (message.finished) {
        suppressAssistantOutputRef.current = false;
        setError("");
      }
      if (sessionIdleTimerRef.current !== null) {
        window.clearTimeout(sessionIdleTimerRef.current);
        sessionIdleTimerRef.current = null;
      }
      if (resetChatStateOnNextInputRef.current) {
        setMessages([]);
        setInteractionId(null);
        transcriptMessageIdsRef.current = { user: null, assistant: null };
        resetChatStateOnNextInputRef.current = false;
      }
      if (message.finished) onUserInput();
    }
    const id = transcriptMessageIdsRef.current[role] ?? `live-${++messageSequenceRef.current}`;
    if (!transcriptMessageIdsRef.current[role]) {
      transcriptMessageIdsRef.current[role] = id;
    }
    setMessages((previous) => {
      const index = previous.findIndex((item) => item.id === id);
      const current = index < 0 ? "" : previous[index].content;
      const transcript: ConsoleMessage = {
        id,
        role,
        content: mergeTranscript(current, message.text ?? ""),
      };
      if (index < 0) return [...previous, transcript].slice(-40);
      return previous.map((item) => item.id === id ? transcript : item);
    });
    if (message.finished) {
      transcriptMessageIdsRef.current[role] = null;
      if (role === "assistant") {
        sessionIdleTimerRef.current = window.setTimeout(() => {
          sessionIdleTimerRef.current = null;
          if (!liveSocketRef.current) return;
          void rotateLiveAudioSessionRef.current?.();
        }, THREAD_IDLE_THRESHOLD_MS);
      }
    }
  }, [
    onUserInput,
    stopAssistantPlayback,
    stopLiveAudio,
    voiceProfileId,
  ]);

  const connectLiveAudioSocket = useCallback(async (attempt: number) => {
    const ticket = await createWebSocketTicket();
    if (attempt !== startAttemptRef.current) return null;

    const audioSocket = new WebSocket(AUDIO_WS_URL);
    audioSocket.binaryType = "arraybuffer";
    pendingSocketRef.current = audioSocket;
    await new Promise<void>((resolve, reject) => {
      let ready = false;
      let settled = false;
      const timeout = window.setTimeout(() => {
        fail(new Error("Timed out connecting to Gemini live audio."));
      }, 20_000);
      const fail = (error: Error) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        if (pendingSocketRef.current === audioSocket) pendingSocketRef.current = null;
        if (audioSocket.readyState < WebSocket.CLOSING) {
          audioSocket.close(1000, "Audio connection failed");
        }
        reject(error);
      };

      audioSocket.onopen = () => {
        if (attempt !== startAttemptRef.current) {
          fail(new Error("Audio connection was canceled."));
          return;
        }
        try {
          audioSocket.send(JSON.stringify({
            type: "start",
            ticket,
            system_prompt: systemPrompt,
            voice_profile: voiceProfileId,
          }));
        } catch {
          fail(new Error("Could not initialize FRIDAY's live-audio session."));
        }
      };
      audioSocket.onmessage = (event: MessageEvent<unknown>) => {
        if (typeof event.data === "string") {
          let payload: unknown;
          try {
            payload = JSON.parse(event.data);
          } catch {
            fail(new Error("FRIDAY received an invalid live-audio message."));
            return;
          }
          if (
            typeof payload === "object" &&
            payload !== null &&
            "type" in payload &&
            payload.type === "ready"
          ) {
            if (!settled) {
              ready = true;
              settled = true;
              window.clearTimeout(timeout);
              if (pendingSocketRef.current === audioSocket) {
                pendingSocketRef.current = null;
              }
              liveSocketRef.current = audioSocket;
              resolve();
            }
            return;
          }
          if (
            !ready &&
            typeof payload === "object" &&
            payload !== null &&
            "type" in payload &&
            payload.type === "error"
          ) {
            const errorMessage = "message" in payload && typeof payload.message === "string"
              ? payload.message
              : "Could not start real-time audio.";
            fail(new Error(errorMessage));
            return;
          }
          if (audioSocket === liveSocketRef.current) {
            handleLiveAudioMessage(payload);
          }
          return;
        }
        if (audioSocket === liveSocketRef.current) {
          handleLiveAudioMessage(event.data);
        }
      };
      audioSocket.onerror = () => {
        if (!ready) {
          fail(new Error("Could not connect to FRIDAY's live-audio WebSocket."));
        } else if (liveSocketRef.current === audioSocket) {
          setError("The live-audio WebSocket encountered a connection error.");
          stopLiveAudio();
          setVoiceStatus("error");
        }
      };
      audioSocket.onclose = () => {
        if (!ready) {
          fail(new Error("FRIDAY closed the live-audio connection before it was ready."));
        } else if (liveSocketRef.current === audioSocket) {
          stopLiveAudio();
          setError("The live-audio connection closed.");
          setVoiceStatus("error");
        }
      };
    });

    if (attempt !== startAttemptRef.current) {
      if (liveSocketRef.current === audioSocket) liveSocketRef.current = null;
      audioSocket.close(1000, "Audio connection canceled");
      return null;
    }
    return audioSocket;
  }, [handleLiveAudioMessage, stopLiveAudio, systemPrompt, voiceProfileId]);

  const rotateLiveAudioSession = useCallback(async () => {
    const oldSocket = liveSocketRef.current;
    if (!oldSocket || !audioContextRef.current) return;
    const attempt = startAttemptRef.current;
    fallbackModeRef.current = false;
    audioSessionRotatingRef.current = true;
    rotationAudioBufferRef.current = [];
    resetChatStateOnNextInputRef.current = true;
    transcriptMessageIdsRef.current = { user: null, assistant: null };
    setInteractionId(null);
    onNewThread();
    for (const source of playbackSourcesRef.current) {
      try {
        source.stop();
      } catch {
        console.warn("Could not stop a completed audio playback source.");
      }
    }
    playbackSourcesRef.current.clear();
    playbackTimeRef.current = audioContextRef.current.currentTime;

    try {
      const nextSocket = await connectLiveAudioSocket(attempt);
      if (!nextSocket || attempt !== startAttemptRef.current) return;
      for (const audio of rotationAudioBufferRef.current) {
        if (nextSocket.readyState === WebSocket.OPEN) nextSocket.send(audio);
      }
      rotationAudioBufferRef.current = [];
      audioSessionRotatingRef.current = false;
      if (oldSocket !== nextSocket && oldSocket.readyState < WebSocket.CLOSING) {
        oldSocket.close(1000, "Starting a new chat");
      }
    } catch (rotationError) {
      if (attempt !== startAttemptRef.current) return;
      audioSessionRotatingRef.current = false;
      rotationAudioBufferRef.current = [];
      stopLiveAudio();
      setError(
        rotationError instanceof Error
          ? rotationError.message
          : "Could not start a new live-audio conversation.",
      );
      setVoiceStatus("error");
    }
  }, [connectLiveAudioSocket, onNewThread, stopLiveAudio]);
  rotateLiveAudioSessionRef.current = rotateLiveAudioSession;

  const startLiveAudio = async () => {
    if (!connected) {
      setError("The FRIDAY backend is offline. Start it before using live audio.");
      setVoiceStatus("error");
      return;
    }
    if (!geminiConfigured) {
      setError("Add GEMINI_API_KEY to the backend before using live audio.");
      setVoiceStatus("error");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("This browser does not support microphone audio capture.");
      setVoiceStatus("error");
      return;
    }

    const attempt = ++startAttemptRef.current;
    let stream: MediaStream | undefined;
    let context: AudioContext | undefined;
    let processor: ScriptProcessorNode | undefined;
    let muteGain: GainNode | undefined;
    audioSessionRotatingRef.current = false;
    rotationAudioBufferRef.current = [];
    fallbackModeRef.current = false;
    setError("");
    setVoiceStatus("connecting");

    try {
      const audioContext = new AudioContext();
      context = audioContext;
      await audioContext.resume();
      const audioStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: { ideal: true },
          noiseSuppression: { ideal: true },
          autoGainControl: { ideal: true },
        },
      });
      stream = audioStream;
      if (attempt !== startAttemptRef.current) {
        releaseAudioResources(audioStream, context);
        return;
      }

      const audioSocket = await connectLiveAudioSocket(attempt);
      if (!audioSocket) {
        releaseAudioResources(audioStream, context);
        return;
      }
      if (attempt !== startAttemptRef.current) {
        releaseAudioResources(audioStream, context);
        return;
      }

      const source = audioContext.createMediaStreamSource(audioStream);
      const audioProcessor = audioContext.createScriptProcessor(512, 1, 1);
      const audioMuteGain = audioContext.createGain();
      processor = audioProcessor;
      muteGain = audioMuteGain;
      audioMuteGain.gain.value = 0;
      const preRollFrames: ArrayBuffer[] = [];
      const vadStartFrames = 3;
      const vadHangoverFrames = 6;
      let noiseFloor = 0.003;
      let speechCandidateFrames = 0;
      let silenceFrames = 0;
      let speechActive = false;

      const sendAudio = (audio: ArrayBuffer) => {
        if (audioSessionRotatingRef.current) {
          if (rotationAudioBufferRef.current.length < 2_000) {
            rotationAudioBufferRef.current.push(audio);
          }
          return;
        }
        const activeSocket = liveSocketRef.current;
        if (
          attempt !== startAttemptRef.current ||
          !activeSocket ||
          activeSocket.readyState !== WebSocket.OPEN
        ) return;
        try {
          activeSocket.send(audio);
        } catch {
          setError("Could not send microphone audio to FRIDAY.");
          stopLiveAudio();
          setVoiceStatus("error");
        }
      };

      audioProcessor.onaudioprocess = (event) => {
        const activeSocket = liveSocketRef.current;
        if (
          attempt !== startAttemptRef.current ||
          !activeSocket ||
          activeSocket.readyState !== WebSocket.OPEN
        ) return;
        const input = event.inputBuffer.getChannelData(0);
        let energy = 0;
        for (const sample of input) energy += sample * sample;
        const rms = Math.sqrt(energy / input.length);
        const pcm = encodePcm16(input, audioContext.sampleRate);
        if (pcm.byteLength === 0) return;

        const threshold = Math.max(0.008, noiseFloor * 2.2);
        const voiceDetected = rms >= threshold;
        const silence = new ArrayBuffer(pcm.byteLength);
        if (!speechActive) {
          preRollFrames.push(pcm);
          if (preRollFrames.length > 5) preRollFrames.shift();

          if (voiceDetected) {
            speechCandidateFrames += 1;
            if (speechCandidateFrames >= vadStartFrames) {
              if (sessionIdleTimerRef.current !== null) {
                window.clearTimeout(sessionIdleTimerRef.current);
                sessionIdleTimerRef.current = null;
              }
              speechActive = true;
              silenceFrames = 0;
              preRollFrames.forEach(sendAudio);
              preRollFrames.length = 0;
              if (assistantOutputActiveRef.current || playbackSourcesRef.current.size > 0) {
                stopAssistantPlayback();
              }
              window.speechSynthesis?.cancel();
              onBargeIn();
              setVoiceStatus("listening");
            } else {
              sendAudio(silence);
            }
          } else {
            speechCandidateFrames = 0;
            noiseFloor = noiseFloor * 0.95 + rms * 0.05;
            sendAudio(silence);
          }
          return;
        }

        if (voiceDetected) {
          silenceFrames = 0;
          sendAudio(pcm);
          return;
        }

        silenceFrames += 1;
        sendAudio(silence);
        if (silenceFrames >= vadHangoverFrames) {
          speechActive = false;
          speechCandidateFrames = 0;
          silenceFrames = 0;
          preRollFrames.length = 0;
          noiseFloor = noiseFloor * 0.95 + rms * 0.05;
        }
      };
      source.connect(audioProcessor);
      audioProcessor.connect(audioMuteGain);
      audioMuteGain.connect(audioContext.destination);

      microphoneStreamRef.current = audioStream;
      audioContextRef.current = audioContext;
      processorRef.current = audioProcessor;
      muteGainRef.current = audioMuteGain;
      suppressAssistantOutputRef.current = false;
      setVoiceSessionActive(true);
      setVoiceStatus("listening");
    } catch (startError) {
      if (attempt !== startAttemptRef.current) {
        releaseAudioResources(stream, context, processor, muteGain);
        return;
      }
      stopLiveAudio();
      releaseAudioResources(stream, context, processor, muteGain);
      setError(startError instanceof Error ? startError.message : "Could not start real-time audio.");
      setVoiceStatus("error");
    }
  };

  const toggleMicrophone = () => {
    if (voiceModeActive) {
      stopLiveAudio();
      window.speechSynthesis?.cancel();
      setError("");
      setVoiceStatus("ready");
      return;
    }
    if (editingMessageId) return;
    if (voiceStatus === "processing") {
      const request = activeRequestRef.current;
      if (!request) return;
      request.abort();
      activeRequestRef.current = null;
      setRequestAbortable(false);
      requestSequenceRef.current += 1;
      window.speechSynthesis?.cancel();
      setVoiceStatus("ready");
    }
    window.speechSynthesis?.cancel();
    void startLiveAudio();
  };

  const runCommand = useCallback(async (
    rawCommand: string,
    clearDraftOnSuccess = false,
  ) => {
    let message = removeWakeWord(rawCommand);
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
    const userMessage: ConsoleMessage = {
      id: userMessageId,
      role: "user",
      content: message,
    };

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
      setMessages((previous) => [...previous, userMessage].slice(-40));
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
        await recordConversationTurn(message, reply);
        onUserInput();
        const assistantMessage: ConsoleMessage = {
          id: String(++messageSequenceRef.current),
          role: "assistant",
          content: reply,
        };
        setMessages((previous) => [...previous, assistantMessage].slice(-40));
        if (clearDraftOnSuccess) setCommand("");
        if (speakReplies) speak(reply, voiceProfileId);
        focusCommandAfterTurnRef.current = true;
        setVoiceStatus("ready");
      } catch (radioError) {
        setError(radioError instanceof Error ? radioError.message : `Could not change ${radio} state.`);
        focusCommandAfterTurnRef.current = true;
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
        await recordConversationTurn(message, reply);
        onUserInput();
        const assistantMessage: ConsoleMessage = {
          id: String(++messageSequenceRef.current),
          role: "assistant",
          content: reply,
        };
        setMessages((previous) => [...previous, assistantMessage].slice(-40));
        if (clearDraftOnSuccess) setCommand("");
        if (speakReplies) speak(reply, voiceProfileId);
        focusCommandAfterTurnRef.current = true;
        setVoiceStatus("ready");
      } catch (connectError) {
        setError(connectError instanceof Error ? connectError.message : `Could not connect to that ${kind} device.`);
        focusCommandAfterTurnRef.current = true;
        setVoiceStatus("error");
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
          ? { ...item, editable: true, previousInteractionId }
          : item
      ));
    }
    const request = new AbortController();
    const requestSequence = ++requestSequenceRef.current;
    activeRequestRef.current = request;
    setRequestAbortable(true);
    const unregisterGenerationAbort = registerGenerationAbort(() => request.abort());
    try {
      const result = await onSend(
        message,
        previousInteractionId,
        request.signal,
      );
      if (request.signal.aborted || requestSequence !== requestSequenceRef.current) return;
      if (activeRequestRef.current === request) activeRequestRef.current = null;
      setInteractionId(null);
      if (clearDraftOnSuccess) setCommand("");
      const assistantMessage: ConsoleMessage = {
        id: String(++messageSequenceRef.current),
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
      };
      setMessages((previous) => (
        result.new_thread
          ? [userMessage, assistantMessage]
          : [...previous, assistantMessage].slice(-40)
      ));
      focusCommandAfterTurnRef.current = true;
      setVoiceStatus("ready");
      if (speakReplies) speak(result.reply, voiceProfileId);
    } catch (sendError) {
      if (request.signal.aborted || requestSequence !== requestSequenceRef.current) return;
      if (activeRequestRef.current === request) activeRequestRef.current = null;
      const detail =
        sendError instanceof Error
          ? sendError.message
          : "FRIDAY could not complete that request.";
      setError(detail);
      focusCommandAfterTurnRef.current = true;
      setVoiceStatus("error");
    } finally {
      unregisterGenerationAbort();
      if (activeRequestRef.current === request) activeRequestRef.current = null;
      setRequestAbortable(false);
    }
  }, [
    connected,
    geminiConfigured,
    editingMessageId,
    interactionId,
    messages,
    onRadioChange,
    onConnectDevice,
    onSend,
    onUserInput,
    registerGenerationAbort,
    setCommand,
    speakReplies,
    voiceProfileId,
  ]);

  useEffect(() => {
    const conversation = conversationRef.current;
    if (conversation) conversation.scrollTop = conversation.scrollHeight;
  }, [messages, voiceStatus]);

  useEffect(() => {
    if (conversationEpochRef.current === conversationEpoch) return;
    conversationEpochRef.current = conversationEpoch;
    setMessages([]);
    setInteractionId(null);
    setEditingMessageId(null);
    transcriptMessageIdsRef.current = { user: null, assistant: null };
  }, [conversationEpoch]);

  useEffect(() => {
    const input = commandInputRef.current;
    if (!input) return;
    input.style.height = "42px";
    input.style.height = `${Math.min(input.scrollHeight, 84)}px`;
  }, [command]);

  useEffect(() => {
    if (
      !focusCommandAfterTurnRef.current ||
      (voiceStatus !== "ready" && voiceStatus !== "error")
    ) return;
    focusCommandAfterTurnRef.current = false;
    commandInputRef.current?.focus();
  }, [voiceStatus]);

  useEffect(() => () => {
    stopLiveAudio();
    if (typeof window !== "undefined") window.speechSynthesis?.cancel();
  }, [stopLiveAudio]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (
      !command.trim() ||
      voiceStatus === "processing" ||
      voiceStatus === "connecting" ||
      voiceStatus === "listening"
    ) return;
    void runCommand(command, true);
  };

  const startNewChat = () => {
    window.speechSynthesis?.cancel();
    const liveAudioActive = liveSocketRef.current !== null;
    if (liveAudioActive) {
      if (sessionIdleTimerRef.current !== null) {
        window.clearTimeout(sessionIdleTimerRef.current);
        sessionIdleTimerRef.current = null;
      }
      void rotateLiveAudioSession();
    } else {
      activeRequestRef.current?.abort();
      activeRequestRef.current = null;
      setRequestAbortable(false);
      onNewThread();
    }
    setMessages([]);
    setInteractionId(null);
    setEditingMessageId(null);
    setError("");
    setVoiceStatus(liveAudioActive ? "listening" : "ready");
  };

  return (
    <section className={`voice-console ${hasConversation ? "has-conversation" : ""} ${visible ? "" : "voice-console-background"}`}>
      {visible && (
        <>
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
              <span className="voice-activity-label">LIVE AUDIO CONNECTED</span>
            </div>
          ) : (
            <div className="console-guidance">
              <p className="voice-instruction">
                {voiceStatus === "connecting"
                  ? "Connecting live audio…"
                  : voiceStatus === "processing"
                    ? "FRIDAY is working on it"
                    : voiceStatus === "error"
                      ? "FRIDAY is ready for text messages"
                      : "Type a message or start live audio"}
              </p>
              <p className="voice-hint">
                {voiceStatus === "connecting"
                  ? "Allow microphone access and keep this connection open."
                  : "Text chat works normally when the microphone is off."}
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
                      {message.link && (
                        <a
                          className="console-navigation-link"
                          href={message.link.href}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {message.link.label}
                        </a>
                      )}
                    </>
                  ) : <p>{message.content}</p>}
                </div>
              ))}
              {voiceStatus === "processing" && (
                <div className="console-message assistant console-thinking">
                  <div className="console-message-header"><span>FRIDAY</span></div>
                  <p>Thinking…</p>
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
        </>
      )}

      <form className="command-form" onSubmit={submit}>
        <Icon name="message" size={18} className="command-form-icon" />
        <textarea
          ref={commandInputRef}
          rows={1}
          value={command}
          onChange={(event) => setCommand(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
          placeholder={editingMessageId ? "Edit your message, then regenerate..." : "Message FRIDAY..."}
          aria-label="Message FRIDAY"
          className="command-textarea"
          disabled={voiceStatus === "processing" || voiceStatus === "connecting" || voiceStatus === "listening"}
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
        <button
          type="button"
          className={`command-mic ${voiceModeActive && voiceStatus !== "processing" ? "is-listening" : ""}`}
          onClick={toggleMicrophone}
          aria-label={voiceModeActive ? "Stop live audio" : "Start live audio"}
          aria-pressed={voiceModeActive}
          title={voiceModeActive ? "Stop live audio" : "Start live audio"}
          disabled={
            (voiceStatus === "processing" && !requestAbortable && !voiceModeActive) ||
            editingMessageId !== null
          }
        >
          <Icon name={voiceModeActive ? "close" : "mic"} size={18} />
        </button>
        {voiceStatus === "listening" && (
          <div className="command-listening-indicator" role="status" aria-label="Listening">
            <div className="voice-wave" aria-hidden="true">
              {[0, 1, 2, 3, 4].map((bar) => (
                <span key={bar} style={{ animationDelay: `${bar * 90}ms` }} />
              ))}
            </div>
          </div>
        )}
        <button
          type="submit"
          className="command-send"
          disabled={voiceStatus === "processing" || voiceStatus === "connecting" || voiceStatus === "listening" || !command.trim()}
          aria-label={editingMessageId ? "Regenerate edited message" : "Send message"}
          title={editingMessageId ? "Regenerate edited message" : "Send message"}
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
          Add a Gemini API key to enable chat and file analysis.
        </p>
      )}
    </section>
  );
}

function speak(
  text: string,
  voiceProfileId: VoiceProfileId,
  onStart?: () => void,
  onEnd?: () => void,
): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;
  const spokenText = speechText(text);
  return speakWithVoiceProfile(
    spokenText,
    voiceProfileId,
    window.speechSynthesis.getVoices(),
    { onStart, onEnd },
  );
}
