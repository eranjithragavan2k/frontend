"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";

import AuthPanel from "@/components/auth/AuthPanel";
import ChatPanel from "@/components/chat/ChatPanel";
import FileUploadPanel from "@/components/features/FileUploadPanel";
import HistoryPanel from "@/components/features/HistoryPanel";
import RemindersPanel from "@/components/features/RemindersPanel";
import SmartShoppingPanel from "@/components/features/SmartShoppingPanel";
import SettingsPanel from "@/components/features/SettingsPanel";
import SystemMonitorPanel from "@/components/features/SystemMonitorPanel";
import WebsiteAnalyzerPanel from "@/components/features/WebsiteAnalyzerPanel";
import FeatureDrawer from "@/components/layout/FeatureDrawer";
import VoiceConsole from "@/components/friday/VoiceConsole";
import Icon from "@/components/ui/Icon";
import { ApiRequestError, analyzeFile, checkBackend, connectSavedDevice, getCurrentAccount, logoutAccount, recordConversationTurn, sendChatMessage, setRadio } from "@/lib/api";
import { features, type FeatureId } from "@/lib/features";
import type { AuthUser, ChatResponse } from "@/lib/api";
import { applyFridayTheme, DEFAULT_THEME_ID, getFridayTheme } from "@/lib/themes";
import { resolveWebsiteUrl } from "@/lib/websiteNavigation";
import { isConversationIdle } from "@/lib/conversation";
import {
  DEFAULT_VOICE_PROFILE_ID,
  normalizeVoiceProfileId,
  VOICE_PROFILE_STORAGE_KEY,
  type VoiceProfileId,
} from "@/lib/voice";
import usePersistentDraft from "@/hooks/usePersistentDraft";

const SPEAK_KEY = "friday-speak-replies-v1";
const THEME_KEY = "friday-theme-v1";
const SYSTEM_PROMPT_KEY = "friday-system-prompt-v1";

function readBoolean(key: string, fallback: boolean): boolean {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : value === "true";
  } catch {
    return fallback;
  }
}

function readString(key: string, fallback: string): string {
  try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
}

function scopedPreferenceKey(key: string, userId: string): string {
  return `${key}:${userId}`;
}

export default function Home() {
  const activeGenerationAbortRef = useRef(new Set<{
    id: symbol;
    abort: () => void;
  }>());
  const conversationRef = useRef<{
    lastInputAt: number | null;
    conversationId: string;
    pendingNewThread: boolean;
  }>({
    lastInputAt: null,
    conversationId: crypto.randomUUID(),
    pendingNewThread: false,
  });
  const [conversationEpoch, setConversationEpoch] = useState(0);
  const [activeFeature, setActiveFeature] = useState<FeatureId>("home");
  const [navigationHistory, setNavigationHistory] = useState<FeatureId[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [backendStatus, setBackendStatus] = useState<"online" | "offline" | "checking">("checking");
  const [historyDatabaseConnected, setHistoryDatabaseConnected] = useState(false);
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [productSearchConfigured, setProductSearchConfigured] = useState(false);
  const [backendError, setBackendError] = useState("");
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [draft, setDraft] = usePersistentDraft(
    `friday-chat-draft:${currentUser?.id ?? "guest"}`,
  );
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [authChecking, setAuthChecking] = useState(true);
  const [authError, setAuthError] = useState("");
  const [speakReplies, setSpeakReplies] = useState(false);
  const [voiceProfileId, setVoiceProfileId] = useState<VoiceProfileId>(
    DEFAULT_VOICE_PROFILE_ID,
  );
  const [voiceAssistedMode, setVoiceAssistedMode] = useState(false);
  const [themeId, setThemeId] = useState(DEFAULT_THEME_ID);
  const [systemPrompt, setSystemPrompt] = useState("");
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [settingsLoadedFor, setSettingsLoadedFor] = useState<string | null>(null);
  const [clock, setClock] = useState("");

  useEffect(() => {
    let active = true;
    const handleAuthExpired = () => {
      setCurrentUser(null);
      setSelectedFiles([]);
      conversationRef.current = {
        lastInputAt: null,
        conversationId: crypto.randomUUID(),
        pendingNewThread: true,
      };
      setAuthChecking(false);
      setActiveFeature("home");
      setAuthError("Your sign-in session is unavailable or has expired. Sign in again to continue.");
    };
    window.addEventListener("friday:auth-expired", handleAuthExpired);
    void getCurrentAccount()
      .then((user) => {
        if (active) {
          setCurrentUser(user);
          setAuthError("");
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setCurrentUser(null);
          if (error instanceof ApiRequestError && error.status !== 401) {
            setAuthError(error.message);
          }
        }
      })
      .finally(() => {
        if (active) setAuthChecking(false);
      });
    return () => {
      active = false;
      window.removeEventListener("friday:auth-expired", handleAuthExpired);
    };
  }, []);

  useEffect(() => {
    if (!currentUser) {
      setSettingsLoaded(false);
      setSettingsLoadedFor(null);
      return;
    }

    setSettingsLoaded(false);
    setSettingsLoadedFor(null);
    const timer = window.setTimeout(() => {
      setSpeakReplies(readBoolean(scopedPreferenceKey(SPEAK_KEY, currentUser.id), false));
      setVoiceProfileId(normalizeVoiceProfileId(
        readString(scopedPreferenceKey(VOICE_PROFILE_STORAGE_KEY, currentUser.id), DEFAULT_VOICE_PROFILE_ID),
      ));
      setThemeId(readString(scopedPreferenceKey(THEME_KEY, currentUser.id), DEFAULT_THEME_ID));
      setSystemPrompt(readString(scopedPreferenceKey(SYSTEM_PROMPT_KEY, currentUser.id), ""));
      setSettingsLoaded(true);
      setSettingsLoadedFor(currentUser.id);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [currentUser]);

  useEffect(() => {
    if (currentUser && settingsLoaded && settingsLoadedFor === currentUser.id) {
      try { localStorage.setItem(scopedPreferenceKey(SPEAK_KEY, currentUser.id), String(speakReplies)); } catch { /* Preferences remain usable without storage. */ }
    }
  }, [currentUser, speakReplies, settingsLoaded, settingsLoadedFor]);

  useEffect(() => {
    if (currentUser && settingsLoaded && settingsLoadedFor === currentUser.id) {
      try {
        localStorage.setItem(
          scopedPreferenceKey(VOICE_PROFILE_STORAGE_KEY, currentUser.id),
          voiceProfileId,
        );
      } catch {
        // The selected voice remains active for this session without storage.
      }
    }
  }, [currentUser, voiceProfileId, settingsLoaded, settingsLoadedFor]);

  useEffect(() => {
    if (!currentUser || !settingsLoaded || settingsLoadedFor !== currentUser.id) return;
    const theme = getFridayTheme(themeId);
    applyFridayTheme(theme);
    try { localStorage.setItem(scopedPreferenceKey(THEME_KEY, currentUser.id), theme.id); } catch { /* Preferences remain usable without storage. */ }
  }, [currentUser, themeId, settingsLoaded, settingsLoadedFor]);

  useEffect(() => {
    if (currentUser && settingsLoaded && settingsLoadedFor === currentUser.id) {
      try { localStorage.setItem(scopedPreferenceKey(SYSTEM_PROMPT_KEY, currentUser.id), systemPrompt); } catch { /* Prompt remains usable for this session. */ }
    }
  }, [currentUser, systemPrompt, settingsLoaded, settingsLoadedFor]);

  useEffect(() => {
    const updateClock = () => setClock(new Date().toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    }));
    updateClock();
    const timer = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    const verify = async () => {
      try {
        const health = await checkBackend();
        if (active) {
          setBackendStatus(health.status === "online" ? "online" : "offline");
          setHistoryDatabaseConnected(health.chat_history_database === "connected");
          setGeminiConfigured(health.gemini === "configured");
          setProductSearchConfigured(health.product_search === "configured");
          setBackendError("");
        }
      } catch (error) {
        if (active) {
          setBackendStatus("offline");
          setHistoryDatabaseConnected(false);
          setGeminiConfigured(false);
          setProductSearchConfigured(false);
          setBackendError(
            error instanceof Error
              ? error.message
              : "Could not reach the FRIDAY backend."
          );
        }
        return;
      }

    };
    void verify();
    const timer = window.setInterval(() => void verify(), 15_000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [drawerOpen]);

  const handleSend = useCallback(
    async (
      message: string,
      _previousInteractionId: string | null,
      signal?: AbortSignal,
      file?: File | File[] | null,
    ): Promise<ChatResponse> => {
      const now = Date.now();
      const session = conversationRef.current;
      const idleBoundary = isConversationIdle(session.lastInputAt, now);
      if (idleBoundary) {
        session.conversationId = crypto.randomUUID();
        session.pendingNewThread = true;
      }
      const startsNewThread = session.pendingNewThread;
      const conversationId = session.conversationId;
      session.lastInputAt = now;
      // Each request is an independent Gemini turn; history is saved separately.
      const interactionId = null;

      let result: ChatResponse;
      if (file) {
        result = await analyzeFile(
          file,
          message,
          interactionId,
          systemPrompt,
          signal,
        );
      } else {
        const websiteUrl = resolveWebsiteUrl(message);
        if (websiteUrl) {
          const tab = window.open("about:blank", "_blank");
          const siteName = new URL(websiteUrl).hostname.replace(/^www\./, "");
          const reply = tab
            ? `Opening ${siteName}.`
            : `Your browser blocked a new tab for ${siteName}. Use the link below.`;
          try {
            await recordConversationTurn(message, reply, signal);
          } catch (error) {
            tab?.close();
            throw error;
          }
          if (tab) {
            tab.opener = null;
            tab.location.replace(websiteUrl);
          }
          result = {
            reply,
            model: "Website navigation",
            interaction_id: interactionId ?? "",
            history_saved: true,
            ...(!tab ? { navigation_url: websiteUrl } : {}),
          };
        } else {
          result = await sendChatMessage(
            message,
            interactionId,
            conversationId,
            systemPrompt,
            signal,
          );
        }
      }

      if (session.conversationId === conversationId) {
        session.lastInputAt = Date.now();
        session.pendingNewThread = false;
      }
      return { ...result, new_thread: startsNewThread };
    },
    [systemPrompt],
  );
  const startNewThread = useCallback(() => {
    conversationRef.current = {
      lastInputAt: null,
      conversationId: crypto.randomUUID(),
      pendingNewThread: true,
    };
    setConversationEpoch((current) => current + 1);
  }, []);
  const markVoiceInput = useCallback(() => {
    const now = Date.now();
    conversationRef.current.lastInputAt = now;
    conversationRef.current.pendingNewThread = false;
  }, []);
  const registerGenerationAbort = useCallback((abort: () => void) => {
    const registration = { id: Symbol("generation"), abort };
    activeGenerationAbortRef.current.add(registration);
    return () => {
      activeGenerationAbortRef.current.delete(registration);
    };
  }, []);
  const interruptGeneration = useCallback(() => {
    for (const request of activeGenerationAbortRef.current) request.abort();
  }, []);
  const handleRadioChange = useCallback(
    async (radio: "wifi" | "bluetooth", enabled: boolean) => {
      const result = await setRadio(radio, enabled);
      return result.message ?? `${radio === "wifi" ? "Wi-Fi" : "Bluetooth"} turned ${enabled ? "on" : "off"}.`;
    },
    [],
  );
  const handleConnectDevice = useCallback(
    (kind: "wifi" | "bluetooth", name: string) => connectSavedDevice(kind, name),
    [],
  );
  const navigateToFeature = useCallback((nextFeature: FeatureId) => {
    if (nextFeature !== activeFeature) {
      setNavigationHistory((history) => [...history, activeFeature]);
      setActiveFeature(nextFeature);
    }
  }, [activeFeature]);
  const handleShoppingProductSend = useCallback(
    (message: string) => handleSend(message, null),
    [handleSend],
  );
  const goBack = useCallback(() => {
    const previousFeature = navigationHistory.at(-1);
    if (!previousFeature) return;
    setActiveFeature(previousFeature);
    setNavigationHistory((history) => history.slice(0, -1));
  }, [navigationHistory]);
  const handleAuthenticated = useCallback((user: AuthUser) => {
    setCurrentUser(user);
    setSelectedFiles([]);
    conversationRef.current = {
      lastInputAt: null,
      conversationId: crypto.randomUUID(),
      pendingNewThread: true,
    };
    setAuthChecking(false);
    setAuthError("");
    setActiveFeature("home");
  }, []);
  const handleLogout = useCallback(async () => {
    try {
      await logoutAccount();
      setCurrentUser(null);
      setSelectedFiles([]);
      conversationRef.current = {
        lastInputAt: null,
        conversationId: crypto.randomUUID(),
        pendingNewThread: true,
      };
      setActiveFeature("home");
      setAuthError("");
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Could not sign out.");
    }
  }, []);

  const feature = features.find((item) => item.id === activeFeature) ?? features[0];
  const title = activeFeature === "home" ? "FRIDAY Console" : feature.label;
  const pageHeaderTitle = activeFeature === "home" ? "Console" : feature.label;

  const renderFeature = () => {
    switch (activeFeature) {
      case "home":
        return null;
      case "chat":
        if (!currentUser) return null;
        return <div className="content-narrow"><ChatPanel key={conversationEpoch} connected={backendStatus === "online"} geminiConfigured={geminiConfigured} draft={draft} onDraftChange={setDraft} onNewThread={startNewThread} registerGenerationAbort={registerGenerationAbort} onSend={handleSend} /></div>;
      case "history":
        return <HistoryPanel />;
      case "shopping":
        return <SmartShoppingPanel connected={backendStatus === "online"} searchConfigured={productSearchConfigured} geminiConfigured={geminiConfigured} voiceAssistedMode={voiceAssistedMode} onSendToChat={handleShoppingProductSend} />;
      case "website":
        return <WebsiteAnalyzerPanel />;
      case "files":
        return <FileUploadPanel connected={backendStatus === "online"} selectedFiles={selectedFiles} onFilesChange={setSelectedFiles} systemPrompt={systemPrompt} />;
      case "reminders":
        return <RemindersPanel />;
      case "system":
        return <SystemMonitorPanel />;
      case "settings":
        return <SettingsPanel connected={backendStatus === "online"} historyDatabaseConnected={historyDatabaseConnected} geminiConfigured={geminiConfigured} speakReplies={speakReplies} voiceProfileId={voiceProfileId} themeId={themeId} systemPrompt={systemPrompt} onSystemPromptChange={setSystemPrompt} onThemeChange={setThemeId} onSpeakReplies={setSpeakReplies} onVoiceProfileChange={setVoiceProfileId} />;
    }
  };

  const accountSetupPending = Boolean(
    currentUser && settingsLoadedFor !== currentUser.id
  );
  if (authChecking || !currentUser || accountSetupPending) {
    return (
      <AuthPanel
        checking={authChecking || accountSetupPending}
        error={authError || (backendStatus === "offline" ? backendError : "")}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const currentUserEmail = currentUser?.email ?? "";

  return (
    <main className="friday-app">
      <header className="topbar">
        <div className="topbar-left">
          <button type="button" className="menu-trigger" aria-label="Open FRIDAY menu" aria-expanded={drawerOpen} onClick={() => setDrawerOpen(true)}>
            <Icon name="menu" size={19} />
          </button>
          <span className={`connection-indicator ${backendStatus}`} />
          <span className="connection-label">{backendStatus === "checking" ? "CONNECTING" : backendStatus === "online" ? "BACKEND · ONLINE" : "BACKEND · OFFLINE"}</span>
        </div>
        <div className="topbar-center" aria-label={`FRIDAY, ${pageHeaderTitle}`}>
          <Image
            src="/logo.png"
            alt="FRIDAY"
            width={30}
            height={30}
            className="topbar-logo"
          />
          <span className="topbar-divider" aria-hidden="true">/</span>
          <span className="topbar-page-title">{pageHeaderTitle}</span>
        </div>
        <div className="topbar-account">
          <span className="topbar-account-email" title={currentUserEmail}>{currentUserEmail}</span>
          <button type="button" className="topbar-signout" onClick={() => void handleLogout()}>Sign out</button>
          <time className="topbar-clock">{clock}</time>
        </div>
      </header>

      <div className={`main-content ${activeFeature === "home" ? "main-content-home" : ""} ${activeFeature === "chat" ? "main-content-wide" : ""}`}>
        {backendStatus === "offline" && backendError && (
          <div className="connection-notice connection-notice-error" role="alert">
            <strong>Backend connection failed.</strong> {backendError}
          </div>
        )}
        {backendStatus === "online" && !geminiConfigured && (
          <div className="connection-notice connection-notice-warning" role="status">
            <strong>Backend online; Gemini is not configured.</strong> Add GEMINI_API_KEY to backend/.env, then restart Uvicorn to enable AI replies.
          </div>
        )}
        {authError && (
          <div className="connection-notice connection-notice-error" role="alert">{authError}</div>
        )}
        {activeFeature !== "home" && (
          <div className="feature-topline">
            {navigationHistory.length > 0 && (
              <button
                type="button"
                className="tab-back-button"
                aria-label={`Go back to ${features.find((item) => item.id === navigationHistory.at(-1))?.label ?? "previous tab"}`}
                onClick={goBack}
              >
                <Icon name="arrowLeft" size={16} />
                <span>Back</span>
              </button>
            )}
            <div><p className="feature-eyebrow">FRIDAY WORKSPACE</p><p className="feature-path">Personal assistant <span>/</span> {title}</p></div>
            <span className={`backend-pill ${backendStatus}`}><i />{backendStatus === "online" ? "Backend online" : backendStatus === "checking" ? "Connecting" : "Backend offline"}</span>
          </div>
        )}
        <div className={`console-home ${activeFeature !== "home" ? "console-home-background" : ""}`}>
          <VoiceConsole
            visible={activeFeature === "home"}
            connected={backendStatus === "online"}
            geminiConfigured={geminiConfigured}
            speakReplies={speakReplies}
            voiceProfileId={voiceProfileId}
            systemPrompt={systemPrompt}
            conversationEpoch={conversationEpoch}
            draft={draft}
            onDraftChange={setDraft}
            registerGenerationAbort={registerGenerationAbort}
            onBargeIn={interruptGeneration}
            onSend={handleSend}
            onNewThread={startNewThread}
            onUserInput={markVoiceInput}
            onVoiceModeChange={setVoiceAssistedMode}
            onRadioChange={handleRadioChange}
            onConnectDevice={handleConnectDevice}
          />
          {activeFeature === "home" && (
            <nav className="quick-actions" aria-label="Quick actions">
              {([
                ["website", "globe", "Website Analyzer"],
              ] as const).map(([id, icon, label]) => (
                <button key={id} type="button" className="quick-action" onClick={() => navigateToFeature(id)}>
                  <Icon name={icon} size={22} />
                  <span>{label}</span>
                </button>
              ))}
            </nav>
          )}
        </div>
        {activeFeature !== "home" && renderFeature()}
      </div>

      <FeatureDrawer open={drawerOpen} active={activeFeature} onNavigate={(id) => { navigateToFeature(id); setDrawerOpen(false); }} onClose={() => setDrawerOpen(false)} />
    </main>
  );
}
