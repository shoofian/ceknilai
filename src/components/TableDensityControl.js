"use client";

import { useSyncExternalStore } from "react";

export const TABLE_DENSITY_STORAGE_KEY = "ceknilai_grade_table_density";
export const TABLE_DENSITY_EVENT = "ceknilai:table-density-changed";

export const TABLE_DENSITY_OPTIONS = [
  {
    id: "small",
    label: "Padat",
    title: "Tampilkan lebih banyak baris & kolom sekaligus",
  },
  {
    id: "normal",
    label: "Standar",
    title: "Ukuran seimbang untuk baca & input cepat",
  },
  {
    id: "comfortable",
    label: "Lega",
    title: "Jarak ekstra besar untuk layar sentuh",
  },
];

export function normalizeTableDensity(val) {
  if (val === "small" || val === "comfortable" || val === "normal") {
    return val;
  }
  return "normal";
}

export function getTableDensityClass(density) {
  if (density === "small") return "table-density-small";
  if (density === "comfortable") return "table-density-comfortable";
  return "";
}

function subscribe(callback) {
  if (typeof window === "undefined") return () => {};
  const handler = () => callback();
  window.addEventListener("storage", handler);
  window.addEventListener(TABLE_DENSITY_EVENT, handler);
  window.addEventListener("resize", handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(TABLE_DENSITY_EVENT, handler);
    window.removeEventListener("resize", handler);
  };
}

function getSnapshot() {
  try {
    if (typeof window === "undefined") return "normal";
    const stored = window.localStorage.getItem(TABLE_DENSITY_STORAGE_KEY);
    if (
      stored === "small" ||
      stored === "normal" ||
      stored === "comfortable"
    ) {
      return stored;
    }
    return window.innerWidth <= 480 ? "small" : "normal";
  } catch {
    return "normal";
  }
}

function getServerSnapshot() {
  return "normal";
}

function setGlobalTableDensity(nextVal) {
  const normalized = normalizeTableDensity(nextVal);
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(TABLE_DENSITY_STORAGE_KEY, normalized);
      window.dispatchEvent(new Event(TABLE_DENSITY_EVENT));
    }
  } catch {
    // Abaikan kegagalan localStorage pada mode privat
  }
}

export function useTableDensity() {
  const density = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot
  );
  return [density, setGlobalTableDensity];
}

export default function TableDensityControl({
  density = "normal",
  onChange,
  compact = false,
  showLabel = false,
}) {
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "6px",
        flexShrink: 0,
      }}
    >
      {showLabel && (
        <span
          style={{
            fontSize: compact ? "0.74rem" : "0.8rem",
            fontWeight: "700",
            color: "var(--text-secondary)",
            whiteSpace: "nowrap",
          }}
        >
          📐 Kepadatan
        </span>
      )}
      <div
        role="group"
        aria-label="Kepadatan tampilan tabel"
        style={{
          display: "inline-flex",
          alignItems: "center",
          padding: "2px",
          borderRadius: "8px",
          backgroundColor: "var(--bg-tertiary)",
          border: "1px solid var(--border-color)",
          gap: "2px",
          minHeight: compact ? "32px" : "36px",
        }}
      >
        {TABLE_DENSITY_OPTIONS.map((opt) => {
          const active = density === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChange?.(opt.id)}
              title={opt.title}
              aria-pressed={active}
              style={{
                padding: compact ? "4px 8px" : "5px 11px",
                minHeight: compact ? "26px" : "30px",
                borderRadius: "6px",
                border: "none",
                fontSize: compact ? "0.71rem" : "0.76rem",
                fontWeight: "700",
                fontFamily: "inherit",
                cursor: "pointer",
                whiteSpace: "nowrap",
                lineHeight: 1.1,
                transition: "all 0.15s ease",
                backgroundColor: active ? "var(--primary)" : "transparent",
                color: active ? "#ffffff" : "var(--text-secondary)",
              }}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
