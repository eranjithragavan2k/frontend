"use client";

import { useEffect, useState } from "react";

export default function usePersistentDraft(storageKey: string) {
  const [draft, setDraft] = useState("");
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setLoaded(false);
    try {
      setDraft(localStorage.getItem(storageKey) ?? "");
    } catch {
      setDraft("");
    }
    setLoaded(true);
  }, [storageKey]);

  useEffect(() => {
    if (!loaded) return;
    try {
      if (draft) localStorage.setItem(storageKey, draft);
      else localStorage.removeItem(storageKey);
    } catch {
      // Draft editing remains available when browser storage is disabled.
    }
  }, [draft, loaded, storageKey]);

  return [draft, setDraft] as const;
}
