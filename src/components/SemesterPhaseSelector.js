"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import {
  SEMESTER_PHASE_STORAGE_KEY,
  SEMESTER_PHASE_EVENT,
  SEMESTER_PHASE_META,
  PHASE_MODE_OPTIONS,
  getCalendarSemesterPhase,
  normalizePhaseOverride,
  resolveBaseSemesterPhase,
} from "@/lib/semesterPhase";

function subscribePhaseStorage(callback) {
  if (typeof window === "undefined") return () => {};
  const onStorage = (e) => {
    if (!e || e.key === SEMESTER_PHASE_STORAGE_KEY) callback();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(SEMESTER_PHASE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(SEMESTER_PHASE_EVENT, callback);
  };
}

function getPhaseSnapshot() {
  if (typeof window === "undefined") return "auto";
  try {
    return normalizePhaseOverride(window.localStorage.getItem(SEMESTER_PHASE_STORAGE_KEY));
  } catch {
    return "auto";
  }
}

export function useSemesterPhase() {
  const overrideMode = useSyncExternalStore(
    subscribePhaseStorage,
    getPhaseSnapshot,
    () => "auto"
  );

  const setPhaseOverride = useCallback((nextMode) => {
    const normalized = normalizePhaseOverride(nextMode);
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(SEMESTER_PHASE_STORAGE_KEY, normalized);
      window.dispatchEvent(new Event(SEMESTER_PHASE_EVENT));
    } catch {}
  }, []);

  return useMemo(() => {
    const calendarPhase = getCalendarSemesterPhase();
    const basePhase = resolveBaseSemesterPhase(overrideMode);
    const meta = SEMESTER_PHASE_META[basePhase] || SEMESTER_PHASE_META.tengah;
    return {
      overrideMode,
      setPhaseOverride,
      calendarPhase,
      basePhase,
      isAuto: overrideMode === "auto",
      meta,
    };
  }, [overrideMode, setPhaseOverride]);
}

export default function SemesterPhaseSelector({ compact = false }) {
  const { overrideMode, setPhaseOverride, calendarPhase, meta, isAuto } = useSemesterPhase();
  const autoHint = SEMESTER_PHASE_META[calendarPhase]?.shortLabel || "Berjalan";

  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: compact ? "6px" : "8px",
        padding: compact ? "3px 8px" : "4px 10px",
        borderRadius: "999px",
        backgroundColor: meta.bg,
        border: `1px solid ${meta.border}`,
        flexWrap: "wrap",
      }}
      title={`${meta.label} — ${meta.description}`}
    >
      <span
        style={{
          fontSize: compact ? "0.72rem" : "0.76rem",
          fontWeight: "800",
          color: meta.color,
          whiteSpace: "nowrap",
        }}
      >
        {meta.badge}
        {isAuto ? ` (Auto)` : ""}
      </span>

      <select
        aria-label="Pilih mode fase semester"
        value={overrideMode}
        onChange={(e) => setPhaseOverride(e.target.value)}
        style={{
          fontSize: compact ? "0.7rem" : "0.74rem",
          fontWeight: "700",
          padding: "2px 6px",
          borderRadius: "999px",
          border: `1px solid ${meta.border}`,
          backgroundColor: "var(--bg-primary)",
          color: "var(--text-primary)",
          cursor: "pointer",
          outline: "none",
        }}
      >
        {PHASE_MODE_OPTIONS.map((opt) => (
          <option key={opt.id} value={opt.id}>
            {opt.id === "auto" ? `Otomatis (${autoHint})` : opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}
