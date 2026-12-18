"use client";

import { useEffect, useState } from "react";

import Icon from "@/components/ui/Icon";
import {
  checkGeminiConnection,
  connectSavedDevice,
  getRadioStatus,
  optimizeSystemPrompt,
  setRadio,
  type RadioStatus,
} from "@/lib/api";
import { fridayThemes } from "@/lib/themes";
import {
  getVoiceProfile,
  speakWithVoiceProfile,
  VOICE_PROFILES,
  type VoiceProfileId,
} from "@/lib/voice";

interface Props {
  connected: boolean;
  historyDatabaseConnected: boolean;
  geminiConfigured: boolean;
  speakReplies: boolean;
  voiceProfileId: VoiceProfileId;
  themeId: string;
  systemPrompt: string;
  onThemeChange: (themeId: string) => void;
  onSystemPromptChange: (systemPrompt: string) => void;
  onSpeakReplies: (enabled: boolean) => void;
  onVoiceProfileChange: (profileId: VoiceProfileId) => void;
}

export default function SettingsPanel({
  connected,
  historyDatabaseConnected,
  geminiConfigured,
  speakReplies,
  voiceProfileId,
  themeId,
  systemPrompt,
  onThemeChange,
  onSystemPromptChange,
  onSpeakReplies,
  onVoiceProfileChange,
}: Props) {
  const [checkingGemini, setCheckingGemini] = useState(false);
  const [geminiCheck, setGeminiCheck] = useState("");
  const [geminiError, setGeminiError] = useState("");
  const [radioStatus, setRadioStatus] = useState<RadioStatus | null>(null);
  const [radioError, setRadioError] = useState("");
  const [radioBusy, setRadioBusy] = useState<"wifi" | "bluetooth" | null>(null);
  const [wifiName, setWifiName] = useState("");
  const [bluetoothName, setBluetoothName] = useState("");
  const [deviceBusy, setDeviceBusy] = useState<"wifi" | "bluetooth" | null>(null);
  const [deviceMessage, setDeviceMessage] = useState("");
  const [deviceError, setDeviceError] = useState("");
  const [optimizingPrompt, setOptimizingPrompt] = useState(false);
  const [optimizedPrompt, setOptimizedPrompt] = useState("");
  const [promptError, setPromptError] = useState("");
  const [promptMessage, setPromptMessage] = useState("");
  const [voiceProfileDraft, setVoiceProfileDraft] = useState(voiceProfileId);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [previewingVoiceId, setPreviewingVoiceId] = useState<string | null>(null);
  const [voiceMessage, setVoiceMessage] = useState("");

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const updateVoices = () => setAvailableVoices(window.speechSynthesis.getVoices());
    updateVoices();
    window.speechSynthesis.addEventListener("voiceschanged", updateVoices);
    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", updateVoices);
      window.speechSynthesis.cancel();
    };
  }, []);

  useEffect(() => {
    if (!connected) return;

    let active = true;
    void getRadioStatus()
      .then((status) => {
        if (active) {
          setRadioStatus(status);
          setRadioError("");
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setRadioError(error instanceof Error ? error.message : "Could not read desktop radio status.");
        }
      });
    return () => { active = false; };
  }, [connected]);

  const verifyGemini = async () => {
    setCheckingGemini(true);
    setGeminiCheck("");
    setGeminiError("");
    try {
      const result = await checkGeminiConnection();
      setGeminiCheck(`Gemini connected · ${result.model}`);
    } catch (error) {
      setGeminiError(error instanceof Error ? error.message : "Gemini connection check failed.");
    } finally {
      setCheckingGemini(false);
    }
  };

  const changeRadio = async (radio: "wifi" | "bluetooth", enabled: boolean) => {
    setRadioBusy(radio);
    setRadioError("");
    setDeviceMessage("");
    try {
      const result = await setRadio(radio, enabled);
      if (result.status === "settings_opened") {
        setDeviceMessage(result.message ?? `${radio} settings opened.`);
      } else {
        setRadioStatus(await getRadioStatus());
      }
    } catch (error) {
      setRadioError(error instanceof Error ? error.message : `Could not change ${radio} state.`);
    } finally {
      setRadioBusy(null);
    }
  };

  const connectDevice = async (kind: "wifi" | "bluetooth", name: string) => {
    setDeviceBusy(kind);
    setDeviceMessage("");
    setDeviceError("");
    try {
      const result = await connectSavedDevice(kind, name);
      setDeviceMessage(result.message);
    } catch (error) {
      setDeviceError(error instanceof Error ? error.message : `Could not connect to that ${kind} device.`);
    } finally {
      setDeviceBusy(null);
    }
  };

  const optimizePrompt = async () => {
    setOptimizingPrompt(true);
    setPromptError("");
    setPromptMessage("");
    setOptimizedPrompt("");
    try {
      const result = await optimizeSystemPrompt(systemPrompt);
      setOptimizedPrompt(result.optimized_prompt);
    } catch (error) {
      setPromptError(error instanceof Error ? error.message : "Could not optimize the system prompt.");
    } finally {
      setOptimizingPrompt(false);
    }
  };

  const useOptimizedPrompt = () => {
    onSystemPromptChange(optimizedPrompt);
    setOptimizedPrompt("");
    setPromptMessage("Optimized prompt saved in this browser and will be used for new FRIDAY replies.");
  };

  const resetSystemPrompt = () => {
    onSystemPromptChange("");
    setOptimizedPrompt("");
    setPromptMessage("Using FRIDAY’s built-in system prompt.");
    setPromptError("");
  };

  const previewVoice = (profileId: VoiceProfileId) => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setVoiceMessage("");
    setPreviewingVoiceId(profileId);
    const didSpeak = speakWithVoiceProfile(
      "Hi, naan FRIDAY. Enna help venum?",
      profileId,
      availableVoices,
      {
        onStart: () => setPreviewingVoiceId(profileId),
        onEnd: () => setPreviewingVoiceId(null),
        onError: (error) => {
          setPreviewingVoiceId(null);
          setVoiceMessage(error.error
            ? `Speech preview failed: ${error.error}`
            : "Speech preview failed for this voice.");
        },
      },
    );
    if (!didSpeak) {
      setPreviewingVoiceId(null);
      setVoiceMessage("Speech preview is not available in this browser.");
    }
  };

  const applyVoiceProfile = () => {
    const profile = getVoiceProfile(voiceProfileDraft);
    onVoiceProfileChange(profile.id);
    setVoiceMessage(`${profile.name} is now FRIDAY’s primary voice profile.`);
  };

  const selectedVoice = getVoiceProfile(voiceProfileDraft);
  const activeVoice = getVoiceProfile(voiceProfileId);

  return (
    <section className="feature-page">
      <div className="feature-eyebrow">PREFERENCES & CONNECTIONS</div>
      <h1>Settings</h1>
      <p className="feature-intro">Configure voice output and check your FRIDAY service connections.</p>

      <div className="settings-grid">
        <article className="settings-card theme-settings-card">
          <div className="settings-card-title"><Icon name="sparkles" size={18} /><h2>Appearance</h2></div>
          <p className="theme-description">Choose from {fridayThemes.length} color themes. Your selection is saved on this browser.</p>
          <div className="theme-grid" role="group" aria-label="Color themes">
            {fridayThemes.map((theme) => (
              <button
                className={`theme-option ${themeId === theme.id ? "selected" : ""}`}
                key={theme.id}
                type="button"
                aria-pressed={themeId === theme.id}
                onClick={() => onThemeChange(theme.id)}
              >
                <span className="theme-swatch" style={{ background: `linear-gradient(140deg, ${theme.background} 35%, ${theme.accent})` }} />
                <span>{theme.name}</span>
              </button>
            ))}
          </div>
        </article>
        <article className="settings-card system-prompt-card">
          <div className="settings-card-title"><Icon name="sparkles" size={18} /><h2>System Prompt Optimization</h2></div>
          <p className="theme-description">
            Customize how FRIDAY responds, then ask Gemini to improve the wording. The prompt is stored only in this browser; Gemini receives it when optimizing and when generating replies.
          </p>
          <label className="field-label" htmlFor="friday-system-prompt">
            Custom system prompt <span>{systemPrompt.length}/8000 characters</span>
          </label>
          <textarea
            id="friday-system-prompt"
            className="system-prompt-input"
            value={systemPrompt}
            onChange={(event) => {
              onSystemPromptChange(event.target.value);
              setPromptMessage("");
              setPromptError("");
            }}
            maxLength={8000}
            rows={7}
            placeholder="Leave blank to use FRIDAY’s built-in system prompt."
          />
          <div className="system-prompt-actions">
            <button
              className="feature-action"
              type="button"
              onClick={() => void optimizePrompt()}
              disabled={!connected || !geminiConfigured || optimizingPrompt || systemPrompt.length > 8000}
            >
              <Icon name="sparkles" size={15} />
              {optimizingPrompt ? "Optimizing with Gemini…" : "Optimize prompt"}
            </button>
            <button className="text-button" type="button" onClick={resetSystemPrompt}>
              Use built-in prompt
            </button>
          </div>
          {!geminiConfigured && <p className="feature-footnote">Configure GEMINI_API_KEY and connect the backend to optimize prompts.</p>}
          {optimizedPrompt && (
            <div className="optimized-prompt-preview">
              <label className="field-label" htmlFor="optimized-system-prompt">Gemini’s optimized prompt — review before applying</label>
              <textarea
                id="optimized-system-prompt"
                className="system-prompt-input"
                value={optimizedPrompt}
                onChange={(event) => setOptimizedPrompt(event.target.value)}
                maxLength={8000}
                rows={7}
              />
              <button className="feature-action" type="button" disabled={!optimizedPrompt.trim()} onClick={useOptimizedPrompt}>
                Use optimized prompt
              </button>
            </div>
          )}
          {promptMessage && <p className="feature-success" role="status">{promptMessage}</p>}
          {promptError && <p className="feature-error" role="alert">{promptError}</p>}
        </article>
        <article className="settings-card">
          <div className="settings-card-title"><Icon name="volume" size={18} /><h2>Voice</h2></div>
          <label className="toggle-row"><span><strong>Speak replies</strong><small>Read FRIDAY’s replies aloud in your browser.</small></span><input type="checkbox" checked={speakReplies} onChange={(event) => onSpeakReplies(event.target.checked)} /></label>
        </article>

        <article className="settings-card voice-selection-card">
          <div className="settings-card-title"><Icon name="volume" size={18} /><h2>Voice Selection</h2></div>
          <p className="theme-description">
            Primary profile: <strong>{activeVoice.name}</strong> · {activeVoice.gender}. Preview a profile, then set it for browser speech and live voice sessions.
          </p>
          <div className="voice-profile-grid" role="group" aria-label="Assistant voice profiles">
            {VOICE_PROFILES.map((profile) => (
              <article
                className={`voice-profile-option ${voiceProfileDraft === profile.id ? "selected" : ""}`}
                key={profile.id}
              >
                <button
                  className="voice-profile-select"
                  type="button"
                  aria-pressed={voiceProfileDraft === profile.id}
                  onClick={() => {
                    setVoiceProfileDraft(profile.id);
                    setVoiceMessage("");
                  }}
                >
                  <strong>{profile.name}</strong>
                  <span>{profile.gender} · {profile.description}</span>
                </button>
                <button
                  className="voice-profile-preview"
                  type="button"
                  aria-label={`Preview ${profile.name} voice`}
                  onClick={() => previewVoice(profile.id)}
                >
                  <Icon name="volume" size={15} />
                  {previewingVoiceId === profile.id ? "Playing" : "Preview"}
                </button>
              </article>
            ))}
          </div>
          <div className="voice-profile-footer">
            <span aria-live="polite">
              {voiceMessage || `Selected profile: ${selectedVoice.name} · ${selectedVoice.gender}`}
            </span>
            <button
              className="feature-action voice-profile-set"
              type="button"
              disabled={voiceProfileDraft === voiceProfileId}
              onClick={applyVoiceProfile}
            >
              <Icon name="check" size={16} />
              Set voice
            </button>
          </div>
        </article>

        <article className="settings-card">
          <div className="settings-card-title"><Icon name="radio" size={18} /><h2>Connections</h2></div>
          <div className="connection-row"><span>FRIDAY backend</span><strong className={connected ? "connection-good" : "connection-bad"}>{connected ? "Connected" : "Offline"}</strong></div>
          <div className="connection-row"><span>MySQL chat history</span><strong className={historyDatabaseConnected ? "connection-good" : "connection-bad"}>{historyDatabaseConnected ? "Connected" : "Unavailable"}</strong></div>
          <div className="connection-row"><span>Gemini API key</span><strong className={geminiConfigured ? "connection-good" : "connection-bad"}>{geminiConfigured ? "Detected" : "Missing"}</strong></div>
          <button className="feature-action" type="button" onClick={() => void verifyGemini()} disabled={!connected || !geminiConfigured || checkingGemini}>
            <Icon name="radio" size={15} />
            {checkingGemini ? "Checking Gemini…" : "Verify Gemini connection"}
          </button>
          {geminiCheck && <p className="feature-success" role="status">{geminiCheck}</p>}
          {geminiError && <p className="feature-error" role="alert">{geminiError}</p>}
          <p className="feature-footnote">Verification sends one short request to Gemini. Keep GEMINI_API_KEY in backend/.env; do not place it in frontend files.</p>
        </article>
        <article className="settings-card desktop-control-card">
          <div className="settings-card-title"><Icon name="wifi" size={18} /><h2>Wi-Fi & Bluetooth</h2></div>
          {!connected ? (
            <p className="theme-description">Start the FRIDAY backend to control desktop radios and connect saved devices.</p>
          ) : (
            <>
              {(["wifi", "bluetooth"] as const).map((radio) => {
                const enabled = radio === "wifi" ? radioStatus?.wifi_enabled : radioStatus?.bluetooth_enabled;
                const statusError = radio === "wifi" ? radioStatus?.wifi_error : radioStatus?.bluetooth_error;
                const label = radio === "wifi" ? "Wi-Fi" : "Bluetooth";
                return (
                  <div key={radio}>
                    <div className="connection-row">
                      <span>{label} · {enabled === null || enabled === undefined ? "Status unavailable" : enabled ? "On" : "Off"}</span>
                      <button
                        className="feature-action radio-action"
                        type="button"
                        disabled={radioBusy !== null || radioStatus === null || (!radioStatus.settings_only && enabled == null)}
                        onClick={() => void changeRadio(radio, radioStatus?.settings_only ? true : !enabled)}
                      >
                        {radioBusy === radio
                          ? "Opening…"
                          : radioStatus?.settings_only
                            ? `Open ${label} settings`
                            : enabled ? `Turn ${label} off` : `Turn ${label} on`}
                      </button>
                    </div>
                    {statusError && <p className="feature-error" role="status">{statusError}</p>}
                  </div>
                );
              })}
              {radioError && <p className="feature-error" role="alert">{radioError}</p>}
              <p className="theme-description">
                Connect by name to a previously saved Wi-Fi network or paired Bluetooth device. FRIDAY does not collect or store passwords.
                {radioStatus?.settings_only && " Windows opens the system settings panel for radio toggles."}
                {radioStatus?.settings_only && " Windows Bluetooth device selection must be completed in system settings."}
              </p>
              <div className="device-connect-form">
                <label className="field-label">Saved Wi-Fi network
                  <input value={wifiName} onChange={(event) => setWifiName(event.target.value)} maxLength={128} placeholder="Enter saved network name" />
                </label>
                <button className="feature-action" type="button" disabled={!wifiName.trim() || deviceBusy !== null} onClick={() => void connectDevice("wifi", wifiName)}>
                  {deviceBusy === "wifi" ? "Connecting…" : "Connect Wi-Fi"}
                </button>
                <label className="field-label">Paired Bluetooth device
                  <input value={bluetoothName} onChange={(event) => setBluetoothName(event.target.value)} maxLength={128} placeholder="Enter paired device name" />
                </label>
                <button className="feature-action" type="button" disabled={!bluetoothName.trim() || deviceBusy !== null} onClick={() => void connectDevice("bluetooth", bluetoothName)}>
                  {deviceBusy === "bluetooth" ? "Connecting…" : "Connect Bluetooth"}
                </button>
              </div>
              {deviceMessage && <p className="feature-success" role="status">{deviceMessage}</p>}
              {deviceError && <p className="feature-error" role="alert">{deviceError}</p>}
              <p className="feature-footnote">Voice commands: “Friday, turn Wi-Fi off” or “Friday, connect to Bluetooth headphones”.</p>
            </>
          )}
        </article>
      </div>
    </section>
  );
}
