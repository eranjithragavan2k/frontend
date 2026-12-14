"use client";

import { useCallback, useEffect, useState } from "react";

export default function usePersistentDraft(storageKey: string) {
  const [storedDraft, setStoredDraft] = useState({
    storageKey,
    value: "",
  });
  const draft = storedDraft.storageKey === storageKey ? storedDraft.value : "";

  const updateDraft = useCallback((value: string) => {
    setStoredDraft({ storageKey, value });
    try {
      if (value) localStorage.setItem(storageKey, value);
      else localStorage.removeItem(storageKey);
    } catch {
      // Draft editing remains available when browser storage is disabled.
    }
  }, [storageKey]);

  useEffect(() => {
    let value = "";
    try {
      value = localStorage.getItem(storageKey) ?? "";
    } catch {
      value = "";
    }
    setStoredDraft({ storageKey, value });
  }, [storageKey]);

  return [draft, updateDraft] as const;
}
