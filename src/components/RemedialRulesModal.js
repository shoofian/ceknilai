"use client";

import { useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { X, Settings2, Sparkles, CheckCircle2, Info, RotateCcw } from "lucide-react";
import { getRemedialConfig, computeRemedialOrPengayaanFinal } from "@/lib/remedial";

const emptySubscribe = () => () => {};
const getClientMounted = () => true;
const getServerMounted = () => false;

const POLICY_OPTIONS = [
  {
    id: "max_kkm",
    title: "Maksimal Nilai KKM",
    badge: "Default",
    desc: (kkm) => `Jika nilai perbaikan ≥ KKM, hasil dibatasi maksimal ${kkm}. Jika masih < KKM, memakai nilai perbaikan.`,
    pengayaanDesc: "Pengayaan memakai nilai tertinggi antara nilai murni dan perbaikan.",
  },
  {
    id: "average",
    title: "Rata-rata (Murni + Perbaikan) ÷ 2",
    badge: null,
    desc: () => "Menghitung rata-rata bulat dari nilai murni dan nilai perbaikan.",
    pengayaanDesc: "Pengayaan juga dirata-ratakan dari nilai murni dan nilai perbaikan.",
  },
  {
    id: "max_value",
    title: "Nilai Tertinggi (Max Value)",
    badge: null,
    desc: () => "Mengambil nilai paling tinggi antara nilai murni dan nilai perbaikan.",
    pengayaanDesc: "Pengayaan memakai nilai tertinggi agar nilai siswa tidak turun.",
  },
  {
    id: "actual",
    title: "Nilai Hasil Perbaikan",
    badge: null,
    desc: () => "Langsung mengganti nilai komponen dengan nilai perbaikan apa adanya.",
    pengayaanDesc: "Pengayaan juga memakai nilai perbaikan apa adanya.",
  },
];

export default function RemedialRulesModal({
  isOpen,
  onClose,
  skemaPenilaian = {},
  isDisabled = false,
  existingRemedialCount = 0,
  onResetAll,
  onSave,
}) {
  const mounted = useSyncExternalStore(emptySubscribe, getClientMounted, getServerMounted);
  const initialConfig = getRemedialConfig(skemaPenilaian);

  const [policy, setPolicy] = useState(initialConfig.remedialPolicy);
  const [recalculateExisting, setRecalculateExisting] = useState(true);

  if (!isOpen || !mounted) return null;

  const kkm = initialConfig.kkm;
  const effectiveMaxCap = initialConfig.effectiveMaxCap;

  const sampleCases = [
    {
      label: "Remedial (< KKM)",
      awal: Math.max(0, kkm - 15),
      tes: Math.min(100, kkm + 15),
    },
    {
      label: "Pengayaan (≥ KKM)",
      awal: Math.min(95, kkm + 8),
      tes: Math.min(100, kkm + 20),
    },
  ].map((c) => ({
    ...c,
    ...computeRemedialOrPengayaanFinal({
      nilaiAwal: c.awal,
      tesInput: c.tes,
      kkm,
      remedialPolicy: policy,
      effectiveMaxCap,
    }),
  }));

  const selectedPolicyMeta = POLICY_OPTIONS.find((opt) => opt.id === policy) || POLICY_OPTIONS[0];

  const policyChanged = policy !== initialConfig.remedialPolicy;

  const handleSave = () => {
    if (isDisabled) return;
    onSave(
      { remedialPolicy: policy },
      { recalculateExisting: policyChanged && existingRemedialCount > 0 && recalculateExisting }
    );
    onClose();
  };

  const modalContent = (
    <div
      className="no-print"
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(15, 23, 42, 0.65)",
        backdropFilter: "blur(6px)",
        zIndex: 100000,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "14px",
      }}
    >
      <div
        className="animate-fade-in"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: "600px",
          maxHeight: "90vh",
          display: "flex",
          flexDirection: "column",
          borderRadius: "16px",
          overflow: "hidden",
          backgroundColor: "var(--bg-secondary, #ffffff)",
          border: "1px solid var(--border-color, #cbd5e1)",
          boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.35)",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "14px 20px",
            borderBottom: "1px solid var(--border-color, #e2e8f0)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "12px",
            backgroundColor: "var(--bg-secondary, #ffffff)",
            flexShrink: 0,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
            <div
              style={{
                width: "38px",
                height: "38px",
                borderRadius: "10px",
                backgroundColor: "rgba(139, 92, 246, 0.14)",
                color: "#8b5cf6",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Settings2 size={20} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <h3 style={{ margin: 0, fontSize: "1.05rem", fontWeight: "800", color: "var(--text-primary)" }}>
                  Aturan &amp; Simulasi Remedial
                </h3>
                <span
                  style={{
                    fontSize: "0.7rem",
                    fontWeight: "700",
                    padding: "2px 8px",
                    borderRadius: "999px",
                    backgroundColor: "rgba(239, 68, 68, 0.12)",
                    color: "#ef4444",
                  }}
                >
                  KKM: {kkm}
                </span>
              </div>
              <p style={{ margin: "2px 0 0 0", fontSize: "0.76rem", color: "var(--text-secondary)" }}>
                Pilih rumus perhitungan nilai remedial &amp; pengayaan sebelum mengisi tabel.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal aturan"
            style={{
              background: "var(--bg-tertiary, #f1f5f9)",
              border: "1px solid var(--border-color, #e2e8f0)",
              cursor: "pointer",
              color: "var(--text-secondary)",
              width: "32px",
              height: "32px",
              borderRadius: "8px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <X size={17} />
          </button>
        </div>

        {/* Body */}
        <div
          style={{
            flex: 1,
            overflowY: "auto",
            padding: "16px 20px",
            backgroundColor: "var(--bg-primary, #f8fafc)",
            display: "flex",
            flexDirection: "column",
            gap: "14px",
          }}
        >
          {/* Section 1: Rumus Perhitungan */}
          <div
            style={{
              padding: "14px",
              borderRadius: "12px",
              backgroundColor: "var(--bg-secondary, #ffffff)",
              border: "1px solid var(--border-color, #e2e8f0)",
              display: "flex",
              flexDirection: "column",
              gap: "10px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.86rem", fontWeight: "800", color: "var(--text-primary)" }}>
              <Sparkles size={16} color="#8b5cf6" />
              <span>Pilih Rumus Perhitungan Nilai</span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: "8px" }}>
              {POLICY_OPTIONS.map((opt) => {
                const selected = policy === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => setPolicy(opt.id)}
                    style={{
                      textAlign: "left",
                      padding: "10px 12px",
                      borderRadius: "10px",
                      border: selected ? "1.5px solid #8b5cf6" : "1px solid var(--border-color, #e2e8f0)",
                      backgroundColor: selected ? "rgba(139, 92, 246, 0.08)" : "var(--bg-primary, #f8fafc)",
                      cursor: isDisabled ? "not-allowed" : "pointer",
                      display: "flex",
                      flexDirection: "column",
                      gap: "4px",
                      transition: "all 0.15s ease",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px" }}>
                      <span style={{ fontSize: "0.8rem", fontWeight: "700", color: selected ? "#8b5cf6" : "var(--text-primary)" }}>
                        {opt.title}
                      </span>
                      {selected ? (
                        <CheckCircle2 size={15} color="#8b5cf6" style={{ flexShrink: 0 }} />
                      ) : opt.badge ? (
                        <span style={{ fontSize: "0.64rem", fontWeight: "700", padding: "1px 6px", borderRadius: "999px", backgroundColor: "var(--bg-tertiary)", color: "var(--text-muted)" }}>
                          {opt.badge}
                        </span>
                      ) : null}
                    </div>
                    <span style={{ fontSize: "0.72rem", color: "var(--text-secondary)", lineHeight: 1.4 }}>
                      {opt.desc(kkm)}
                    </span>
                  </button>
                );
              })}
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: "7px",
                padding: "8px 10px",
                borderRadius: "8px",
                backgroundColor: "rgba(16, 185, 129, 0.08)",
                border: "1px solid rgba(16, 185, 129, 0.2)",
                fontSize: "0.72rem",
                color: "var(--text-secondary)",
                lineHeight: 1.4,
              }}
            >
              <Info size={14} color="#10b981" style={{ flexShrink: 0, marginTop: "1px" }} />
              <span>
                <strong style={{ color: "#10b981" }}>Pengayaan (Nilai Murni ≥ {kkm}):</strong>{" "}
                {selectedPolicyMeta.pengayaanDesc}
              </span>
            </div>
          </div>

          {/* Section 2: Simulasi Contoh Statis Sederhana */}
          <div
            style={{
              padding: "14px",
              borderRadius: "12px",
              backgroundColor: "var(--bg-secondary, #ffffff)",
              border: "1px solid var(--border-color, #e2e8f0)",
              display: "flex",
              flexDirection: "column",
              gap: "8px",
            }}
          >
            <div style={{ fontSize: "0.84rem", fontWeight: "800", color: "var(--text-primary)" }}>
              Simulasi Hasil ({selectedPolicyMeta.title})
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "8px" }}>
              {sampleCases.map((item) => (
                <div
                  key={item.label}
                  style={{
                    padding: "10px 12px",
                    borderRadius: "10px",
                    backgroundColor: "var(--bg-tertiary, #f1f5f9)",
                    border: "1px solid var(--border-color, #e2e8f0)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "10px",
                  }}
                >
                  <div>
                    <div
                      style={{
                        fontSize: "0.7rem",
                        fontWeight: "800",
                        color: item.isPengayaan ? "#10b981" : "#ef4444",
                      }}
                    >
                      {item.isPengayaan ? "🟢" : "🔴"} {item.label}
                    </div>
                    <div style={{ fontSize: "0.74rem", color: "var(--text-secondary)", marginTop: "3px" }}>
                      Murni <strong>{item.awal}</strong> + Perbaikan <strong>{item.tes}</strong>
                    </div>
                  </div>
                  <div
                    style={{
                      fontSize: "1.15rem",
                      fontWeight: "900",
                      color: item.finalVal >= kkm ? "#10b981" : "#ef4444",
                      backgroundColor: "var(--bg-secondary, #ffffff)",
                      padding: "4px 10px",
                      borderRadius: "8px",
                      border: "1px solid var(--border-color, #e2e8f0)",
                    }}
                  >
                    {item.finalVal}
                  </div>
                </div>
              ))}
            </div>

            {existingRemedialCount > 0 && policyChanged && !isDisabled && (
              <label
                style={{
                  marginTop: "4px",
                  padding: "8px 10px",
                  borderRadius: "8px",
                  backgroundColor: "rgba(139, 92, 246, 0.08)",
                  border: "1px solid rgba(139, 92, 246, 0.25)",
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  fontSize: "0.74rem",
                  fontWeight: "600",
                  color: "var(--text-primary)",
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={recalculateExisting}
                  onChange={(e) => setRecalculateExisting(e.target.checked)}
                  style={{ width: "15px", height: "15px", accentColor: "#8b5cf6", cursor: "pointer" }}
                />
                <span>
                  Hitung ulang otomatis <strong>{existingRemedialCount}</strong> nilai perbaikan yang sudah tersimpan sesuai rumus baru
                </span>
              </label>
            )}
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            padding: "12px 20px",
            borderTop: "1px solid var(--border-color, #e2e8f0)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "8px",
            backgroundColor: "var(--bg-secondary, #ffffff)",
            flexShrink: 0,
          }}
        >
          <div>
            {existingRemedialCount > 0 && onResetAll && !isDisabled && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onResetAll();
                }}
                style={{
                  padding: "7px 12px",
                  borderRadius: "8px",
                  border: "1px solid rgba(239, 68, 68, 0.3)",
                  backgroundColor: "rgba(239, 68, 68, 0.08)",
                  color: "#ef4444",
                  fontSize: "0.76rem",
                  fontWeight: "700",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "5px",
                }}
                title="Kembalikan seluruh nilai perbaikan ke nilai murni"
              >
                <RotateCcw size={14} />
                <span>Reset Semua ({existingRemedialCount})</span>
              </button>
            )}
          </div>

          <div style={{ display: "flex", gap: "8px" }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: "8px 16px",
                borderRadius: "8px",
                border: "1px solid var(--border-color, #cbd5e1)",
                backgroundColor: "var(--bg-tertiary, #f1f5f9)",
                color: "var(--text-primary)",
                fontSize: "0.82rem",
                fontWeight: "700",
                cursor: "pointer",
              }}
            >
              {isDisabled ? "Tutup" : "Batal"}
            </button>
            {!isDisabled && (
              <button
                type="button"
                onClick={handleSave}
                className="btn btn-primary"
                style={{
                  padding: "8px 18px",
                  borderRadius: "8px",
                  fontSize: "0.82rem",
                  fontWeight: "700",
                  cursor: "pointer",
                }}
              >
                💾 Terapkan Aturan
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modalContent, document.body) : null;
}
