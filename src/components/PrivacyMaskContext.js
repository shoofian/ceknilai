"use client";

import { createContext, useContext, useCallback, useMemo, useSyncExternalStore } from "react";
import {
  isShoofianAccount,
  maskStudentName,
  maskStudentInitials,
  maskStudentNisn,
  maskStudentDob,
} from "@/lib/privacyMask";

const STORAGE_KEY = "ceknilai_shoofian_privacy_mask";
const EVENT_NAME = "ceknilai:privacy-mask-changed";

function subscribeStorage(callback) {
  if (typeof window === "undefined") return () => {};
  const onStorage = (e) => {
    if (!e || e.key === STORAGE_KEY) callback();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(EVENT_NAME, callback);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(EVENT_NAME, callback);
  };
}

function getStorageSnapshot() {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

const DEFAULT_CONTEXT = {
  canUsePrivacyMask: false,
  isPrivacyMasked: false,
  togglePrivacyMask: () => {},
  setPrivacyMask: () => {},
  maskName: (val) => val ?? "",
  maskInitials: (val) => maskStudentInitials(val, false),
  maskNisn: (val) => val ?? "",
  maskDob: (val) => val ?? "",
};

const PrivacyMaskContext = createContext(DEFAULT_CONTEXT);

export function PrivacyMaskProvider({ guru, children }) {
  const canUsePrivacyMask = isShoofianAccount(guru);
  const storedEnabled = useSyncExternalStore(
    subscribeStorage,
    getStorageSnapshot,
    () => false
  );
  const isPrivacyMasked = canUsePrivacyMask && storedEnabled;

  const setPrivacyMask = useCallback(
    (nextVal) => {
      if (!canUsePrivacyMask || typeof window === "undefined") return;
      try {
        window.localStorage.setItem(STORAGE_KEY, nextVal ? "true" : "false");
        window.dispatchEvent(new Event(EVENT_NAME));
      } catch {}
    },
    [canUsePrivacyMask]
  );

  const togglePrivacyMask = useCallback(() => {
    setPrivacyMask(!storedEnabled);
  }, [setPrivacyMask, storedEnabled]);

  const value = useMemo(
    () => ({
      canUsePrivacyMask,
      isPrivacyMasked,
      togglePrivacyMask,
      setPrivacyMask,
      maskName: (val) => maskStudentName(val, isPrivacyMasked),
      maskInitials: (val) => maskStudentInitials(val, isPrivacyMasked),
      maskNisn: (val) => maskStudentNisn(val, isPrivacyMasked),
      maskDob: (val) => maskStudentDob(val, isPrivacyMasked),
    }),
    [canUsePrivacyMask, isPrivacyMasked, togglePrivacyMask, setPrivacyMask]
  );

  return (
    <PrivacyMaskContext.Provider value={value}>
      {children}
    </PrivacyMaskContext.Provider>
  );
}

export function usePrivacyMask() {
  return useContext(PrivacyMaskContext);
}
