export const DEFAULT_VOICE_PROFILE_ID = "asha";

export const VOICE_PROFILE_STORAGE_KEY = "friday-voice-profile-v1";

export const VOICE_PROFILES = [
  {
    id: "asha",
    name: "Asha",
    gender: "Female",
    locale: "en-IN",
    description: "Warm Indian English",
    pitch: 1.08,
    rate: 1,
    geminiVoice: "Aoede",
    openaiVoice: "coral",
    voiceNameHints: ["Aditi", "Heera", "Veena", "Raveena"],
  },
  {
    id: "mira",
    name: "Mira",
    gender: "Female",
    locale: "en-US",
    description: "Bright American English",
    pitch: 1.14,
    rate: 1.02,
    geminiVoice: "Kore",
    openaiVoice: "shimmer",
    voiceNameHints: ["Samantha", "Zira", "Jenny", "Aria"],
  },
  {
    id: "lila",
    name: "Lila",
    gender: "Female",
    locale: "en-GB",
    description: "Calm British English",
    pitch: 1.04,
    rate: 0.96,
    geminiVoice: "Leda",
    openaiVoice: "marin",
    voiceNameHints: ["Serena", "Hazel", "Libby", "Martha"],
  },
  {
    id: "tara",
    name: "Tara",
    gender: "Female",
    locale: "en-AU",
    description: "Easygoing Australian English",
    pitch: 1.18,
    rate: 1,
    geminiVoice: "Zephyr",
    openaiVoice: "sage",
    voiceNameHints: ["Karen", "Catherine", "Moira", "Olivia"],
  },
  {
    id: "arun",
    name: "Arun",
    gender: "Male",
    locale: "en-IN",
    description: "Clear Indian English",
    pitch: 0.92,
    rate: 0.98,
    geminiVoice: "Puck",
    openaiVoice: "ash",
    voiceNameHints: ["Rishi", "Prabhat", "Ravi", "Male"],
  },
  {
    id: "ravi",
    name: "Ravi",
    gender: "Male",
    locale: "en-IN",
    description: "Relaxed Indian English",
    pitch: 0.84,
    rate: 0.94,
    geminiVoice: "Orus",
    openaiVoice: "cedar",
    voiceNameHints: ["Rishi", "Prabhat", "Ravi", "Male"],
  },
  {
    id: "kiran",
    name: "Kiran",
    gender: "Male",
    locale: "en-US",
    description: "Steady American English",
    pitch: 0.98,
    rate: 1,
    geminiVoice: "Charon",
    openaiVoice: "echo",
    voiceNameHints: ["David", "Mark", "Guy", "Christopher"],
  },
  {
    id: "dev",
    name: "Dev",
    gender: "Male",
    locale: "en-GB",
    description: "Friendly British English",
    pitch: 0.88,
    rate: 0.97,
    geminiVoice: "Fenrir",
    openaiVoice: "verse",
    voiceNameHints: ["Daniel", "Oliver", "Arthur", "George"],
  },
] as const;

export type VoiceProfileId = (typeof VOICE_PROFILES)[number]["id"];
export type VoiceProfile = (typeof VOICE_PROFILES)[number];

export function getVoiceProfile(profileId: string): VoiceProfile {
  return VOICE_PROFILES.find((profile) => profile.id === profileId)
    ?? VOICE_PROFILES[0];
}

export function normalizeVoiceProfileId(profileId: string | null): VoiceProfileId {
  return VOICE_PROFILES.find((profile) => profile.id === profileId)?.id
    ?? DEFAULT_VOICE_PROFILE_ID;
}

export function speakWithVoiceProfile(
  text: string,
  profileId: string,
  voices: SpeechSynthesisVoice[],
  handlers: {
    onStart?: () => void;
    onEnd?: () => void;
    onError?: (error: SpeechSynthesisErrorEvent) => void;
  } = {},
): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;
  const spokenText = text.trim();
  if (!spokenText) return false;

  const profile = getVoiceProfile(profileId);
  const isTamil = /[\u0B80-\u0BFF]/u.test(spokenText);
  const preferredLocale = (isTamil ? "ta-IN" : profile.locale).toLowerCase();
  const matchingName = voices.find((voice) =>
    voice.lang.toLowerCase().startsWith(profile.locale.toLowerCase()) &&
    profile.voiceNameHints.some((hint) =>
      voice.name.toLowerCase().includes(hint.toLowerCase()),
    ),
  );
  const matchingGenderAndLocale = matchingName ?? voices.find((voice) =>
    voice.lang.toLowerCase().startsWith(profile.locale.toLowerCase())
  );
  const matchingLocale = voices.find((voice) =>
    voice.lang.toLowerCase().startsWith(preferredLocale),
  );
  const voice = matchingName ?? matchingLocale ?? matchingGenderAndLocale ?? voices.find((item) => item.default) ?? voices[0];
  const utterance = new SpeechSynthesisUtterance(spokenText);
  utterance.voice = voice ?? null;
  utterance.lang = voice?.lang ?? (isTamil ? "ta-IN" : profile.locale);
  utterance.pitch = profile.pitch;
  utterance.rate = profile.rate;
  utterance.onstart = handlers.onStart ?? null;
  utterance.onend = handlers.onEnd ?? null;
  utterance.onerror = (event) => {
    handlers.onError?.(event);
    handlers.onEnd?.();
  };
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
  return true;
}
