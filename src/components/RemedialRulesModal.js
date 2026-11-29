"use client";

import { useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { X, Settings2, Sparkles, Calculator, CheckCircle2, Info } from "lucide-react";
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
    pengayaanDesc: "Program pengayaan memakai nilai tertinggi antara nilai awal dan nilai perbaikan.",
  },
  {
    id: "average",
    title: "Rata-rata (Nilai Awal + Perbaikan) ÷ 2",
    badge: null,
    desc: () => "Menghitung rata-rata bulat dari nilai awal dan nilai perbaikan.",
    pengayaanDesc: "Program pengayaan juga dirata-ratakan dari nilai awal dan nilai perbaikan.",
  },
  {
    id: "max_value",
    title: "Nilai Tertinggi (Max Value)",
    badge: null,
    desc: () => "Mengambil nilai paling tinggi antara nilai awal dan nilai perbaikan.",
    pengayaanDesc: "Program pengayaan memakai nilai tertinggi agar nilai siswa tidak turun.",
  },
  {
    id: "actual",
    title: "Nilai Perbaikan Murni",
    badge: null,
    desc: () => "Langsung mengganti nilai komponen dengan nilai perbaikan apa adanya.",
    pengayaanDesc: "Program pengayaan juga memakai nilai perbaikan apa adanya.",
  },
];

export default function RemedialRulesModal({
  isOpen,
  onClose,
  skemaPenilaian = {},
  isDisabled = false,
  onSave,
}) {
  const mounted = useSyncExternalStore(emptySubscribe, getClientMounted, getServerMounted);
  const initialConfig = getRemedialConfig(skemaPenilaian);

  const [policy, setPolicy] = useState(initialConfig.remedialPolicy);
  const [maxCapInput, setMaxCapInput] = useState(String(initialConfig.effectiveMaxCap));

  const defaultSimAwal = Math.max(0, initialConfig.kkm - 15);
  const defaultSimTes = Math.min(100, initialConfig.kkm + 12);
  const [simAwal, setSimAwal] = useState(String(defaultSimAwal));
  const [simTes, setSimTes] = useState(String(defaultSimTes));

  if (!isOpen || !mounted) return null;

  const kkm = initialConfig.kkm;
  const classMaxCap = initialConfig.classMaxCap;

  const parsedCap = maxCapInput.trim() === "" ? classMaxCap : Number(maxCapInput);
  const isCapValid = !isNaN(parsedCap) && parsedCap >= kkm && parsedCap <= 100;
  const effectiveMaxCap = isCapValid
    ? Math.min(100, Math.max(kkm, parsedCap))
    : initialConfig.effectiveMaxCap;

  const capPresets = Array.from(new Set([kkm, 80, 85, 90, 95, 100]))
    .filter((v) => v >= kkm && v <= 100)
    .sort((a, b) => a - b);

  // Live Interactive Simulation
  const simAwalNum = simAwal === "" || isNaN(Number(simAwal)) ? 0 : Math.min(100, Math.max(0, Number(simAwal)));
  const simTesNum = simTes === "" || isNaN(Number(simTes)) ? null : Math.min(100, Math.max(0, Number(simTes)));
  const simResult =
    simTesNum !== null
      ? computeRemedialOrPengayaanFinal({
          nilaiAwal: simAwalNum,
          tesInput: simTesNum,
          kkm,
          remedialPolicy: policy,
          effectiveMaxCap,
        })
      : null;

  // Dynamic 3-Case Preview Table
  const sampleCases = [
    {
      label: "Remedial Tuntas",
      awal: Math.max(0, kkm - 15),
      tes: Math.min(100, kkm + 15),
    },
    {
      label: "Remedial Belum Tuntas",
      awal: Math.max(0, kkm - 20),
      tes: Math.max(0, kkm - 6),
    },
    {
      label: "Pengayaan (Sudah ≥ KKM)",
      awal: Math.min(95, kkm + 8),
      tes: Math.min(100, kkm + 22),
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

  const handleSave = () => {
    if (isDisabled || !isCapValid) return;
    onSave({
      remedialPolicy: policy,
      remedialMaxCap: effectiveMaxCap,
    });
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
          maxWidth: "660px",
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
                Pilih rumus perhitungan &amp; uji simulasi agar hasil akhir sesuai kebijakan Anda.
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
              <span>1. Pilih Rumus Perhitungan Nilai</span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "8px" }}>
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
                <strong style={{ color: "#10b981" }}>Untuk Pengayaan (Nilai Awal ≥ {kkm}):</strong>{" "}
                {selectedPolicyMeta.pengayaanDesc}
              </span>
            </div>
          </div>

          {/* Section 2: Batas Nilai Maksimal */}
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
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
              <div>
                <div style={{ fontSize: "0.86rem", fontWeight: "800", color: "var(--text-primary)" }}>
                  2. Batas Nilai Maksimal Hasil ({kkm}–100)
                </div>
                <div style={{ fontSize: "0.72rem", color: "var(--text-secondary)", marginTop: "2px" }}>
                  Nilai akhir hasil remedial/pengayaan tidak akan melebihi batas ini (MaxCap kelas: {classMaxCap}).
                </div>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                {capPresets.map((preset) => {
                  const active = isCapValid && effectiveMaxCap === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      disabled={isDisabled}
                      onClick={() => setMaxCapInput(String(preset))}
                      style={{
                        padding: "4px 9px",
                        borderRadius: "6px",
                        fontSize: "0.74rem",
                        fontWeight: "700",
                        border: active ? "1px solid #8b5cf6" : "1px solid var(--border-color)",
                        backgroundColor: active ? "#8b5cf6" : "var(--bg-tertiary)",
                        color: active ? "#ffffff" : "var(--text-primary)",
                        cursor: isDisabled ? "not-allowed" : "pointer",
                      }}
                    >
                      {preset}
                    </button>
                  );
                })}
                <input
                  type="number"
                  min={kkm}
                  max={100}
                  disabled={isDisabled}
                  value={maxCapInput}
                  onChange={(e) => setMaxCapInput(e.target.value)}
                  aria-label="Batas nilai maksimal remedial"
                  style={{
                    width: "62px",
                    padding: "4px 6px",
                    borderRadius: "6px",
                    border: isCapValid ? "1px solid var(--border-color)" : "1.5px solid #ef4444",
                    backgroundColor: "var(--bg-primary)",
                    color: "var(--text-primary)",
                    fontWeight: "700",
                    textAlign: "center",
                    fontSize: "0.8rem",
                  }}
                />
              </div>
            </div>

            {!isCapValid && (
              <span style={{ fontSize: "0.72rem", color: "#ef4444", fontWeight: "600" }}>
                Masukkan angka antara {kkm} (KKM) sampai 100.
              </span>
            )}
          </div>

          {/* Section 3: Simulasi Interaktif & Contoh */}
          <div
            style={{
              padding: "14px",
              borderRadius: "12px",
              backgroundColor: "var(--bg-secondary, #ffffff)",
              border: "1px solid var(--border-color, #e2e8f0)",
              display: "flex",
              flexDirection: "column",
              gap: "12px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.86rem", fontWeight: "800", color: "var(--text-primary)" }}>
              <Calculator size={16} color="#3b82f6" />
              <span>3. Simulasi Coba Sendiri</span>
            </div>

            {/* Interactive Simulator Row */}
            <div
              style={{
                padding: "12px",
                borderRadius: "10px",
                backgroundColor: "var(--bg-tertiary, #f1f5f9)",
                border: "1px solid var(--border-color, #e2e8f0)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: "12px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                <div style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
                  <label style={{ fontSize: "0.7rem", fontWeight: "700", color: "var(--text-secondary)" }}>Nilai Awal</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={simAwal}
                    onChange={(e) => setSimAwal(e.target.value)}
                    style={simInputStyle}
                  />
                </div>
                <span style={{ fontSize: "0.95rem", fontWeight: "800", color: "var(--text-muted)", paddingTop: "14px" }}>+</span>
                <div style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
                  <label style={{ fontSize: "0.7rem", fontWeight: "700", color: "var(--text-secondary)" }}>Nilai Perbaikan</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={simTes}
                    onChange={(e) => setSimTes(e.target.value)}
                    style={simInputStyle}
                  />
                </div>
              </div>

              {simResult && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                    padding: "8px 12px",
                    borderRadius: "8px",
                    backgroundColor: "var(--bg-secondary, #ffffff)",
                    border: "1px solid var(--border-color, #e2e8f0)",
                  }}
                >
                  <div>
                    <div
                      style={{
                        fontSize: "0.66rem",
                        fontWeight: "800",
                        color: simResult.isPengayaan ? "#10b981" : "#ef4444",
                        textTransform: "uppercase",
                      }}
                    >
                      {simResult.isPengayaan ? "🟢 Otomatis Pengayaan (≥ KKM)" : "🔴 Otomatis Remedial (< KKM)"}
                    </div>
                    <div style={{ fontSize: "0.72rem", color: "var(--text-secondary)", marginTop: "1px" }}>
                      {simResult.finalVal >= kkm ? "Tuntas KKM" : "Belum Tuntas KKM"}
                      {effectiveMaxCap < 100 && simResult.finalVal === effectiveMaxCap ? ` • Dibatasi Maks ${effectiveMaxCap}` : ""}
                    </div>
                  </div>
                  <div
                    style={{
                      fontSize: "1.25rem",
                      fontWeight: "900",
                      color: simResult.finalVal >= kkm ? "#10b981" : "#ef4444",
                      paddingLeft: "8px",
                      borderLeft: "1px solid var(--border-color)",
                      minWidth: "40px",
                      textAlign: "center",
                    }}
                  >
                    {simResult.finalVal}
                  </div>
                </div>
              )}
            </div>

            {/* 3 Sample Cases Table */}
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.75rem" }}>
                <thead>
                  <tr style={{ borderBottom: "1px solid var(--border-color)", color: "var(--text-secondary)" }}>
                    <th style={{ textAlign: "left", padding: "6px 8px" }}>Contoh Kasus</th>
                    <th style={{ textAlign: "center", padding: "6px 8px" }}>Awal</th>
                    <th style={{ textAlign: "center", padding: "6px 8px" }}>Perbaikan</th>
                    <th style={{ textAlign: "center", padding: "6px 8px" }}>Jenis</th>
                    <th style={{ textAlign: "center", padding: "6px 8px" }}>Nilai Akhir</th>
                  </tr>
                </thead>
                <tbody>
                  {sampleCases.map((item) => (
                    <tr key={item.label} style={{ borderBottom: "1px solid var(--border-color)" }}>
                      <td style={{ padding: "6px 8px", fontWeight: "600", color: "var(--text-primary)" }}>{item.label}</td>
                      <td style={{ padding: "6px 8px", textAlign: "center", fontWeight: "700", color: item.isPengayaan ? "#10b981" : "#ef4444" }}>
                        {item.awal}
                      </td>
                      <td style={{ padding: "6px 8px", textAlign: "center", fontWeight: "700" }}>{item.tes}</td>
                      <td style={{ padding: "6px 8px", textAlign: "center" }}>
                        <span
                          style={{
                            fontSize: "0.66rem",
                            fontWeight: "700",
                            padding: "1px 6px",
                            borderRadius: "999px",
                            backgroundColor: item.isPengayaan ? "rgba(16, 185, 129, 0.14)" : "rgba(239, 68, 68, 0.14)",
                            color: item.isPengayaan ? "#10b981" : "#ef4444",
                          }}
                        >
                          {item.isPengayaan ? "Pengayaan (P)" : "Remedial (R)"}
                        </span>
                      </td>
                      <td style={{ padding: "6px 8px", textAlign: "center", fontWeight: "800", fontSize: "0.85rem", color: item.finalVal >= kkm ? "#10b981" : "#ef4444" }}>
                        {item.finalVal}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            padding: "12px 20px",
            borderTop: "1px solid var(--border-color, #e2e8f0)",
            display: "flex",
            justifyContent: "flex-end",
            gap: "8px",
            backgroundColor: "var(--bg-secondary, #ffffff)",
            flexShrink: 0,
          }}
        >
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
              disabled={!isCapValid}
              onClick={handleSave}
              className="btn btn-primary"
              style={{
                padding: "8px 18px",
                borderRadius: "8px",
                fontSize: "0.82rem",
                fontWeight: "700",
                opacity: isCapValid ? 1 : 0.6,
                cursor: isCapValid ? "pointer" : "not-allowed",
              }}
            >
              💾 Simpan Aturan
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modalContent, document.body) : null;
}

const simInputStyle = {
  width: "70px",
  padding: "6px 8px",
  borderRadius: "7px",
  border: "1px solid var(--border-color, #cbd5e1)",
  backgroundColor: "var(--bg-secondary, #ffffff)",
  color: "var(--text-primary)",
  fontWeight: "800",
  fontSize: "0.88rem",
  textAlign: "center",
};
