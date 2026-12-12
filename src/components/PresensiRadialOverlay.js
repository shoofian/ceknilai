"use client";

import { createPortal } from "react-dom";

const RADIAL_OPTIONS = [
  { val: "H", label: "Hadir", shortLabel: "Hadir", keyHint: "H", bg: "#10b981", angle: -90 },
  { val: "I", label: "Izin", shortLabel: "Izin", keyHint: "I", bg: "#f59e0b", angle: -30 },
  { val: "S", label: "Sakit", shortLabel: "Sakit", keyHint: "S", bg: "#3b82f6", angle: 30 },
  { val: "", label: "Kosongkan", shortLabel: "Hapus", keyHint: "Del/X", bg: "#64748b", angle: 90, icon: "✕" },
  { val: "A", label: "Alpha", shortLabel: "Alpha", keyHint: "A", bg: "#ef4444", angle: 150 },
  { val: "D", label: "Dispensasi", shortLabel: "Disp", keyHint: "D", bg: "#8b5cf6", angle: 210 },
];

export default function PresensiRadialOverlay({
  presensiRadial,
  setPresensiRadial,
  radialHoverStatus,
  setRadialHoverStatus,
  handleApplyPresensi,
}) {
  if (!presensiRadial || typeof document === "undefined") return null;

  const padding = 104;
  const clampedX = Math.max(padding, Math.min(typeof window !== "undefined" ? window.innerWidth - padding : 400, presensiRadial.x));
  const clampedY = Math.max(padding, Math.min(typeof window !== "undefined" ? window.innerHeight - padding : 400, presensiRadial.y));
  const R = 76;

  return createPortal(
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 200000,
        backgroundColor: "rgba(15, 23, 42, 0.4)",
        backdropFilter: "blur(3px)",
        WebkitBackdropFilter: "blur(3px)",
        animation: "fadeIn 0.15s ease-out"
      }}
      onClick={() => {
        setPresensiRadial(null);
        setRadialHoverStatus(null);
      }}
    >
      {/* Container Radial Center */}
      <div
        style={{
          position: "fixed",
          left: clampedX,
          top: clampedY,
          width: 0,
          height: 0,
          zIndex: 200001
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Lingkaran / Badge Pusat */}
        <div
          title="Klik untuk menutup"
          onClick={() => {
            setPresensiRadial(null);
            setRadialHoverStatus(null);
          }}
          style={{
            position: "absolute",
            left: -23,
            top: -23,
            width: 46,
            height: 46,
            borderRadius: "50%",
            backgroundColor: "var(--bg-primary)",
            border: "2px solid rgba(255, 255, 255, 0.2)",
            boxShadow: "0 10px 25px rgba(0,0,0,0.45)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            fontWeight: "800",
            fontSize: "1.1rem",
            color: presensiRadial.currentVal === "H" ? "#10b981" :
                   presensiRadial.currentVal === "I" ? "#f59e0b" :
                   presensiRadial.currentVal === "S" ? "#3b82f6" :
                   presensiRadial.currentVal === "A" ? "#ef4444" :
                   presensiRadial.currentVal === "D" ? "#8b5cf6" : "var(--text-muted)",
            animation: "radialPop 0.18s cubic-bezier(0.34, 1.56, 0.64, 1)"
          }}
        >
          {presensiRadial.currentVal || "-"}
        </div>

        {/* Tombol-tombol Opsi Memancar (Radial) */}
        {RADIAL_OPTIONS.map((opt) => {
          const rad = (opt.angle * Math.PI) / 180;
          const x = R * Math.cos(rad);
          const y = R * Math.sin(rad);
          const isSelected = presensiRadial.currentVal === opt.val;

          return (
            <button
              key={opt.label}
              onClick={(e) => {
                e.stopPropagation();
                handleApplyPresensi(presensiRadial.nisn, presensiRadial.pertemuanId, opt.val);
              }}
              onMouseEnter={() => setRadialHoverStatus(opt)}
              onMouseLeave={() => setRadialHoverStatus(null)}
              title={`${opt.label} (Tekan ${opt.keyHint})`}
              style={{
                position: "absolute",
                left: x - 24,
                top: y - 24,
                width: 48,
                height: 48,
                borderRadius: "50%",
                backgroundColor: opt.bg,
                color: "#ffffff",
                border: isSelected ? "3px solid #ffffff" : "2px solid rgba(255, 255, 255, 0.25)",
                boxShadow: isSelected
                  ? "0 0 0 2px " + opt.bg + ", 0 8px 16px rgba(0,0,0,0.35)"
                  : "0 4px 12px rgba(0,0,0,0.25)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: "1px",
                fontWeight: "800",
                lineHeight: 1,
                cursor: "pointer",
                transform: isSelected ? "scale(1.12)" : "scale(1)",
                transition: "all 0.18s cubic-bezier(0.34, 1.56, 0.64, 1)",
                animation: "radialPop 0.22s cubic-bezier(0.34, 1.56, 0.64, 1)"
              }}
            >
              <span style={{ fontSize: opt.icon ? "0.88rem" : "0.95rem", lineHeight: 1 }}>{opt.icon || opt.val}</span>
              <span style={{ fontSize: "0.48rem", fontWeight: "700", opacity: 0.92, lineHeight: 1, letterSpacing: "0.01em" }}>{opt.shortLabel}</span>
            </button>
          );
        })}

        {/* Info Pill */}
        <div
          style={{
            position: "absolute",
            left: 0,
            top: clampedY + 125 > (typeof window !== "undefined" ? window.innerHeight : 600) ? -130 : 112,
            transform: "translateX(-50%)",
            backgroundColor: "rgba(15, 23, 42, 0.95)",
            border: "1px solid rgba(255, 255, 255, 0.15)",
            borderRadius: "20px",
            padding: "6px 14px",
            boxShadow: "0 8px 20px rgba(0,0,0,0.35)",
            display: "flex",
            alignItems: "center",
            gap: "8px",
            whiteSpace: "nowrap",
            pointerEvents: "none",
            animation: "fadeIn 0.15s ease-out"
          }}
        >
          {radialHoverStatus ? (
            <>
              <span style={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: radialHoverStatus.bg }} />
              <span style={{ color: "#ffffff", fontWeight: "700", fontSize: "0.82rem" }}>{radialHoverStatus.label}</span>
              <span style={{ color: "rgba(255,255,255,0.6)", fontSize: "0.72rem", background: "rgba(255,255,255,0.12)", padding: "1px 6px", borderRadius: "4px" }}>
                {radialHoverStatus.keyHint}
              </span>
            </>
          ) : (
            <>
              <span style={{ color: "#ffffff", fontWeight: "600", fontSize: "0.8rem" }}>
                {presensiRadial.nama ? presensiRadial.nama.split(" ")[0] : "Siswa"}
              </span>
              <span style={{ color: "rgba(255,255,255,0.55)", fontSize: "0.72rem" }}>
                • Ketuk status / H-I-S-A-D-X
              </span>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
