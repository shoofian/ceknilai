"use client";

export function deriveSaveBadgeState(statusMap = {}) {
  const values = Object.values(statusMap || {});
  let savingCount = 0;
  let failedCount = 0;
  let hasSaved = false;

  for (const val of values) {
    if (val === "saving") {
      savingCount += 1;
    } else if (val === "failed" || val === "error") {
      failedCount += 1;
    } else if (val === "saved") {
      hasSaved = true;
    }
  }

  if (savingCount > 0) {
    return { status: "saving", savingCount, failedCount };
  }
  if (failedCount > 0) {
    return { status: "error", savingCount: 0, failedCount };
  }
  if (hasSaved) {
    return { status: "saved", savingCount: 0, failedCount: 0 };
  }
  return { status: "idle", savingCount: 0, failedCount: 0 };
}

export default function SaveStatusBadge({
  status = "idle",
  savingCount = 0,
  failedCount = 0,
  idleLabel = "Tersimpan otomatis",
  savedLabel = "Tersimpan otomatis",
  onRetry = null,
  compact = false,
}) {
  const pad = compact ? "4px 9px" : "5px 11px";
  const fontSize = compact ? "0.71rem" : "0.75rem";

  if (status === "saving") {
    return (
      <span
        role="status"
        aria-live="polite"
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "6px",
          padding: pad,
          borderRadius: "999px",
          fontSize,
          fontWeight: "700",
          backgroundColor: "rgba(59, 130, 246, 0.12)",
          border: "1px solid rgba(59, 130, 246, 0.3)",
          color: "var(--primary)",
          whiteSpace: "nowrap",
          lineHeight: 1.2,
        }}
      >
        <span aria-hidden="true">⏳</span>
        <span>
          Menyimpan{savingCount > 1 ? ` (${savingCount})` : ""}...
        </span>
      </span>
    );
  }

  if (status === "error") {
    const label =
      failedCount > 0 ? `${failedCount} gagal simpan` : "Gagal menyimpan";
    const commonStyle = {
      display: "inline-flex",
      alignItems: "center",
      gap: "6px",
      padding: pad,
      borderRadius: "999px",
      fontSize,
      fontWeight: "800",
      backgroundColor: "rgba(239, 68, 68, 0.12)",
      border: "1px solid rgba(239, 68, 68, 0.35)",
      color: "var(--danger)",
      whiteSpace: "nowrap",
      lineHeight: 1.2,
    };

    if (typeof onRetry === "function") {
      return (
        <button
          type="button"
          onClick={onRetry}
          role="status"
          aria-live="polite"
          style={{
            ...commonStyle,
            cursor: "pointer",
            fontFamily: "inherit",
          }}
        >
          <span aria-hidden="true">⚠️</span>
          <span>{label} · Coba lagi</span>
        </button>
      );
    }

    return (
      <span role="status" aria-live="polite" style={commonStyle}>
        <span aria-hidden="true">⚠️</span>
        <span>{label}</span>
      </span>
    );
  }

  return (
    <span
      role="status"
      aria-live="polite"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "6px",
        padding: pad,
        borderRadius: "999px",
        fontSize,
        fontWeight: "700",
        backgroundColor: "rgba(16, 185, 129, 0.11)",
        border: "1px solid rgba(16, 185, 129, 0.3)",
        color: "var(--success)",
        whiteSpace: "nowrap",
        lineHeight: 1.2,
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: "8px",
          height: "8px",
          borderRadius: "50%",
          backgroundColor: "var(--success)",
          flexShrink: 0,
        }}
      />
      <span>{status === "saved" ? savedLabel : idleLabel}</span>
    </span>
  );
}
