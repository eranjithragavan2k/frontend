"use client";

import { useCallback, useSyncExternalStore } from "react";

const DRAFT_CHANGE_EVENT = "friday:draft-change";

export default function usePersistentDraft(storageKey: string) {
  const subscribe = useCallback((onStoreChange: () => void) => {
    const onDraftChange = (event: Event) => {
      if (event instanceof CustomEvent && event.detail !== storageKey) return;
      onStoreChange();
    };
    window.addEventListener("storage", onStoreChange);
    window.addEventListener(DRAFT_CHANGE_EVENT, onDraftChange);
    return () => {
      window.removeEventListener("storage", onStoreChange);
      window.removeEventListener(DRAFT_CHANGE_EVENT, onDraftChange);
    };
  }, [storageKey]);

  const getSnapshot = useCallback(() => {
    try {
      return typeof window === "undefined" ? "" : localStorage.getItem(storageKey) ?? "";
    } catch {
      return "";
    }
  }, [storageKey]);

  const getServerSnapshot = useCallback(() => "", []);
  const draft = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const updateDraft = useCallback((value: string) => {
    try {
      if (value) localStorage.setItem(storageKey, value);
      else localStorage.removeItem(storageKey);
    } catch {
      // Draft editing remains available when browser storage is disabled.
    }
    window.dispatchEvent(new CustomEvent(DRAFT_CHANGE_EVENT, { detail: storageKey }));
  }, [storageKey]);

  return [draft, updateDraft] as const;
}
