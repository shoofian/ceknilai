"use client";

import { useState } from "react";
import {
  getRemedialConfig,
  getCellOriginalGrade,
  computeRemedialOrPengayaanFinal,
} from "@/lib/remedial";
import { usePrivacyMask } from "@/components/PrivacyMaskContext";

function buildInitialRemedialData(kolomId, siswaList) {
  const initialData = {};
  (siswaList || []).forEach((s) => {
    const { activeRemedial } = getCellOriginalGrade(s, kolomId);
    initialData[s.nisn] = {
      remedialTes:
        activeRemedial && activeRemedial.status !== "PENGAYAAN" && activeRemedial.nilaiTes !== undefined
          ? activeRemedial.nilaiTes
          : "",
      pengayaanTes:
        activeRemedial && activeRemedial.status === "PENGAYAAN" && activeRemedial.nilaiTes !== undefined
          ? activeRemedial.nilaiTes
          : "",
      catatan: activeRemedial ? (activeRemedial.catatan || "") : "",
    };
  });
  return initialData;
}

export default function RemedialModal({
  isOpen,
  onClose,
  kolom,
  siswaList = [],
  skemaPenilaian = {},
  onSave,
}) {
  if (!isOpen || !kolom) return null;

  const baseCfg = getRemedialConfig(skemaPenilaian);

  return (
    <RemedialModalInner
      key={`${kolom.id}-${baseCfg.kkm}-${baseCfg.remedialPolicy}-${baseCfg.effectiveMaxCap}`}
      onClose={onClose}
      kolom={kolom}
      siswaList={siswaList}
      skemaPenilaian={skemaPenilaian}
      baseCfg={baseCfg}
      onSave={onSave}
    />
  );
}

function RemedialModalInner({
  onClose,
  kolom,
  siswaList = [],
  skemaPenilaian = {},
  baseCfg,
  onSave,
}) {
  const { maskName, maskNisn } = usePrivacyMask();
  const [activeTab, setActiveTab] = useState("remedial"); // 'remedial' | 'pengayaan'
  const [remedialPolicy, setRemedialPolicy] = useState(baseCfg.remedialPolicy);
  const kkm = baseCfg.kkm;

  // Local state for edits
  // Object keyed by student NISN: { remedialTes: number|string, pengayaanTes: number|string, catatan: string }
  const [remedialData, setRemedialData] = useState(() =>
    buildInitialRemedialData(kolom.id, siswaList)
  );

  const { effectiveMaxCap } = getRemedialConfig({ ...skemaPenilaian, kkm, remedialPolicy });

  // Helper function to extract original pre-remedial grade
  const getOriginalGrade = (s) => getCellOriginalGrade(s, kolom.id).originalGrade;

  // Helper calculation functions
  const computeRemedialFinal = (nilaiAwal, tesInput) =>
    computeRemedialOrPengayaanFinal({
      nilaiAwal,
      tesInput,
      kkm,
      remedialPolicy,
      effectiveMaxCap,
    }).finalVal;

  const computePengayaanFinal = (nilaiAwal, tesInput) =>
    computeRemedialOrPengayaanFinal({
      nilaiAwal,
      tesInput,
      kkm,
      remedialPolicy,
      effectiveMaxCap,
    }).finalVal;

  // Group students: candidates based on original pre-remedial grade (exclude blank/susulan cells)
  const siswaRemedial = siswaList.filter((s) => {
    const info = getCellOriginalGrade(s, kolom.id);
    return !info.isBlank && info.originalGrade < kkm;
  });
  const siswaPengayaan = siswaList.filter((s) => {
    const info = getCellOriginalGrade(s, kolom.id);
    return !info.isBlank && info.originalGrade >= kkm;
  });

  const handleInputChange = (nisn, field, val) => {
    setRemedialData((prev) => ({
      ...prev,
      [nisn]: {
        ...prev[nisn],
        [field]: val
      }
    }));
  };

  const handleSaveAll = () => {
    const updatedSiswa = siswaList.map((s) => {
      const data = remedialData[s.nisn] || {};
      const { originalGrade: awal, isBlank } = getCellOriginalGrade(s, kolom.id);
      if (isBlank) return s;
      const newNilai = { ...(s.nilai || {}) };

      const keyRemedial = `${kolom.id}_remedial`;

      if (awal < kkm && data.remedialTes !== "" && data.remedialTes !== null && !isNaN(Number(data.remedialTes))) {
        const finalRem = computeRemedialFinal(awal, data.remedialTes);
        newNilai[kolom.id] = finalRem; // Update main grade column
        newNilai[keyRemedial] = {
          nilaiAwal: awal,
          nilaiTes: Number(data.remedialTes),
          nilaiAkhir: finalRem,
          status: finalRem >= kkm ? "LULUS" : "BELUM LULUS",
          catatan: "Telah mengikuti tes remedial",
          tanggal: s.nilai?.[keyRemedial]?.tanggal || new Date().toISOString().split("T")[0]
        };
      } else if (awal >= kkm && data.pengayaanTes !== "" && data.pengayaanTes !== null && !isNaN(Number(data.pengayaanTes))) {
        const finalPengayaan = computePengayaanFinal(awal, data.pengayaanTes);
        newNilai[kolom.id] = finalPengayaan; // Update main grade column
        newNilai[keyRemedial] = {
          nilaiAwal: awal,
          nilaiTes: Number(data.pengayaanTes),
          nilaiAkhir: finalPengayaan,
          status: "PENGAYAAN",
          catatan: "Telah mengikuti program pengayaan",
          tanggal: s.nilai?.[keyRemedial]?.tanggal || new Date().toISOString().split("T")[0]
        };
      }

      return {
        ...s,
        nilai: newNilai
      };
    });

    onSave(updatedSiswa, {
      remedialPolicy,
      kkm
    });
  };

  return (
    <div className="modal-backdrop no-print" onClick={onClose} style={backdropStyle}>
      <div
        className="modal-content"
        onClick={(e) => e.stopPropagation()}
        style={containerStyle}
      >
        {/* Modal Header */}
        <div style={headerStyle}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span style={{ fontSize: "1.3rem" }}>✨</span>
              <h3 style={{ margin: 0, fontSize: "1.2rem", fontWeight: "700", color: "var(--text-primary)" }}>
                Program Remedial & Pengayaan
              </h3>
            </div>
            <p style={{ margin: "4px 0 0 0", fontSize: "0.85rem", color: "var(--text-secondary)" }}>
              Kolom Penilaian: <strong style={{ color: "var(--primary)" }}>{kolom.nama}</strong> | KKM: <strong style={{ color: "#ef4444" }}>{kkm}</strong>
            </p>
          </div>
          <button onClick={onClose} style={closeBtnStyle}>✕</button>
        </div>

        {/* Dynamic Controls Bar: Policy */}
        <div style={controlsBarStyle}>
          <div style={controlItemStyle}>
            <label style={labelStyle}>Metode Remedial:</label>
            <select
              value={remedialPolicy}
              onChange={(e) => setRemedialPolicy(e.target.value)}
              style={selectStyle}
            >
              <option value="max_kkm">Maksimal Nilai KKM ({kkm}) [Default]</option>
              <option value="average">Rata-rata (Nilai Murni + Remedial / 2)</option>
              <option value="max_value">Nilai Tertinggi (Max Value)</option>
              <option value="actual">Nilai Hasil Perbaikan</option>
            </select>
          </div>
          <span style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>
            Siswa dengan nilai masih kosong (-) perlu diisi di tabel nilai reguler terlebih dahulu.
          </span>
        </div>

        {/* Tab Navigation */}
        <div style={tabContainerStyle}>
          <button
            onClick={() => setActiveTab("remedial")}
            style={tabButtonStyle(activeTab === "remedial", "#ef4444")}
          >
            🔴 Program Remedial ({siswaRemedial.length} Peserta &lt; KKM)
          </button>
          <button
            onClick={() => setActiveTab("pengayaan")}
            style={tabButtonStyle(activeTab === "pengayaan", "#10b981")}
          >
            🟢 Program Pengayaan ({siswaPengayaan.length} Siswa ≥ KKM)
          </button>
        </div>

        {/* Body Content */}
        <div style={{ flex: 1, overflowY: "auto", padding: "16px 20px" }}>
          {activeTab === "remedial" && (
            <div>
              <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", marginBottom: "12px" }}>
                💡 <strong>Remedial Fleksibel / Bertahap:</strong> Nilai murni siswa tetap tersimpan. Anda dapat memasukkan nilai tes remedial kapan saja secara individu per siswa.
              </p>
              {siswaRemedial.length === 0 ? (
                <div style={emptyStateStyle}>
                  🎉 <strong>Selamat!</strong> Tidak ada siswa yang nilai murninya berada di bawah KKM ({kkm}) pada kolom ini.
                </div>
              ) : (
                <table style={tableStyle}>
                  <thead>
                    <tr>
                      <th style={{ ...thStyle, width: "50px", textAlign: "center" }}>No</th>
                      <th style={thStyle}>Nama Siswa</th>
                      <th style={{ ...thStyle, width: "130px", textAlign: "center" }}>Nilai Murni</th>
                      <th style={{ ...thStyle, width: "160px", textAlign: "center" }}>Nilai Tes Remedial</th>
                      <th style={{ ...thStyle, width: "150px", textAlign: "center" }}>Nilai Akhir Hasil</th>
                    </tr>
                  </thead>
                  <tbody>
                    {siswaRemedial.map((s, idx) => {
                      const awal = getOriginalGrade(s);
                      const keyRemedial = `${kolom.id}_remedial`;
                      const existingRem = s.nilai?.[keyRemedial]?.status !== "PENGAYAAN" ? s.nilai[keyRemedial] : null;
                      const inputTes = remedialData[s.nisn]?.remedialTes;
                      
                      const hasRemedial = inputTes !== "" && inputTes !== null && !isNaN(Number(inputTes));
                      const finalVal = hasRemedial ? computeRemedialFinal(awal, inputTes) : (existingRem?.nilaiAkhir !== undefined ? existingRem.nilaiAkhir : awal);
                      const isLulus = finalVal >= kkm;

                      return (
                        <tr key={s.nisn} style={trStyle}>
                          <td style={{ ...tdStyle, textAlign: "center", color: "var(--text-secondary)" }}>{idx + 1}</td>
                          <td style={tdStyle}>
                            <div style={{ fontWeight: "700", color: "var(--text-primary)" }}>{maskName(s.nama)}</div>
                            <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>NISN: {maskNisn(s.nisn)}</div>
                          </td>
                          <td style={{ ...tdStyle, textAlign: "center", color: "var(--danger, #ef4444)", fontWeight: "800", fontSize: "0.95rem" }}>
                            {awal}
                          </td>
                          <td style={{ ...tdStyle, textAlign: "center" }}>
                            <input
                              type="number"
                              min={0}
                              max={100}
                              placeholder="0-100"
                              value={inputTes ?? ""}
                              onChange={(e) => handleInputChange(s.nisn, "remedialTes", e.target.value)}
                              style={tableInputStyle}
                            />
                          </td>
                          <td style={{ ...tdStyle, textAlign: "center" }}>
                            <span style={{
                              fontWeight: "800",
                              fontSize: "1.05rem",
                              color: isLulus ? "var(--success, #10b981)" : "var(--danger, #ef4444)"
                            }}>
                              {finalVal}
                            </span>
                            {effectiveMaxCap < 100 && finalVal === effectiveMaxCap && (
                              <span style={{ fontSize: "0.68rem", display: "block", color: "var(--text-muted)", fontWeight: "600" }}>
                                (MaxCap Kelas {effectiveMaxCap})
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {activeTab === "pengayaan" && (
            <div>
              <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", marginBottom: "12px" }}>
                💡 <strong>Pengayaan Fleksibel:</strong> Nilai murni siswa tetap tersimpan aman. Masukkan nilai pengayaan untuk memperbarui nilai akhir asesmen siswa yang telah tuntas KKM (≥ {kkm}).
              </p>
              {siswaPengayaan.length === 0 ? (
                <div style={emptyStateStyle}>
                  Belum ada siswa yang mencapai KKM ({kkm}) pada kolom ini.
                </div>
              ) : (
                <table style={tableStyle}>
                  <thead>
                    <tr>
                      <th style={{ ...thStyle, width: "50px", textAlign: "center" }}>No</th>
                      <th style={thStyle}>Nama Siswa</th>
                      <th style={{ ...thStyle, width: "130px", textAlign: "center" }}>Nilai Murni</th>
                      <th style={{ ...thStyle, width: "160px", textAlign: "center" }}>Nilai Pengayaan</th>
                      <th style={{ ...thStyle, width: "150px", textAlign: "center" }}>Nilai Akhir Hasil</th>
                    </tr>
                  </thead>
                  <tbody>
                    {siswaPengayaan.map((s, idx) => {
                      const awal = getOriginalGrade(s);
                      const keyRemedial = `${kolom.id}_remedial`;
                      const existingRem = s.nilai?.[keyRemedial]?.status === "PENGAYAAN" ? s.nilai[keyRemedial] : null;
                      const inputTes = remedialData[s.nisn]?.pengayaanTes;

                      const hasPengayaan = inputTes !== "" && inputTes !== null && !isNaN(Number(inputTes));
                      const finalVal = hasPengayaan ? computePengayaanFinal(awal, inputTes) : (existingRem?.nilaiAkhir !== undefined ? existingRem.nilaiAkhir : awal);

                      return (
                        <tr key={s.nisn} style={trStyle}>
                          <td style={{ ...tdStyle, textAlign: "center", color: "var(--text-secondary)" }}>{idx + 1}</td>
                          <td style={tdStyle}>
                            <div style={{ fontWeight: "700", color: "var(--text-primary)" }}>{maskName(s.nama)}</div>
                            <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>NISN: {maskNisn(s.nisn)}</div>
                          </td>
                          <td style={{ ...tdStyle, textAlign: "center", fontWeight: "800", color: "var(--success, #10b981)", fontSize: "0.95rem" }}>
                            {awal}
                          </td>
                          <td style={{ ...tdStyle, textAlign: "center" }}>
                            <input
                              type="number"
                              min={0}
                              max={100}
                              placeholder="0-100"
                              value={inputTes ?? ""}
                              onChange={(e) => handleInputChange(s.nisn, "pengayaanTes", e.target.value)}
                              style={tableInputStyle}
                            />
                          </td>
                          <td style={{ ...tdStyle, textAlign: "center" }}>
                            <span style={{
                              fontWeight: "800",
                              fontSize: "1.05rem",
                              color: "var(--success, #10b981)"
                            }}>
                              {finalVal}
                            </span>
                            {effectiveMaxCap < 100 && finalVal === effectiveMaxCap && (
                              <span style={{ fontSize: "0.68rem", display: "block", color: "var(--text-muted)", fontWeight: "600" }}>
                                (MaxCap Kelas {effectiveMaxCap})
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div style={footerStyle}>
          <div style={{ display: "flex", gap: "10px" }}>
            <button onClick={onClose} style={btnCancelStyle}>
              Batal
            </button>
            <button onClick={handleSaveAll} style={btnPrimaryStyle}>
              💾 Terapkan & Simpan Nilai
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Inline Styles using App Design System Tokens
const backdropStyle = {
  position: "fixed",
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
  backgroundColor: "rgba(0, 0, 0, 0.6)",
  backdropFilter: "blur(4px)",
  zIndex: 9999,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: "16px"
};

const containerStyle = {
  backgroundColor: "var(--bg-primary, #ffffff)",
  borderRadius: "16px",
  width: "100%",
  maxWidth: "920px",
  maxHeight: "90dvh",
  display: "flex",
  flexDirection: "column",
  boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
  border: "1px solid var(--border-color, #e2e8f0)",
  overflow: "hidden"
};

const headerStyle = {
  padding: "clamp(12px, 3vw, 18px) clamp(14px, 4vw, 24px)",
  borderBottom: "1px solid var(--border-color, #e2e8f0)",
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: "10px",
  flexShrink: 0
};

const closeBtnStyle = {
  background: "var(--bg-tertiary, #f1f5f9)",
  border: "1px solid var(--border-color, #e2e8f0)",
  borderRadius: "8px",
  width: "32px",
  height: "32px",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: "1rem",
  cursor: "pointer",
  color: "var(--text-secondary)",
  flexShrink: 0
};

const controlsBarStyle = {
  padding: "10px clamp(14px, 4vw, 24px)",
  backgroundColor: "var(--bg-secondary, #f8fafc)",
  borderBottom: "1px solid var(--border-color, #e2e8f0)",
  display: "flex",
  gap: "10px 20px",
  flexWrap: "wrap",
  alignItems: "center",
  flexShrink: 0
};

const controlItemStyle = {
  display: "flex",
  alignItems: "center",
  flexWrap: "wrap",
  gap: "6px 8px",
  maxWidth: "100%",
  flex: "1 1 260px"
};

const labelStyle = {
  fontSize: "0.82rem",
  fontWeight: "600",
  color: "var(--text-primary)",
  whiteSpace: "nowrap"
};

const selectStyle = {
  padding: "6px 10px",
  borderRadius: "8px",
  border: "1px solid var(--border-color, #cbd5e1)",
  backgroundColor: "var(--bg-primary, #fff)",
  color: "var(--text-primary)",
  fontSize: "0.82rem",
  maxWidth: "100%",
  minWidth: 0,
  flex: "1 1 180px"
};

const tabContainerStyle = {
  display: "flex",
  borderBottom: "1px solid var(--border-color, #e2e8f0)",
  padding: "0 clamp(10px, 3vw, 24px)",
  backgroundColor: "var(--bg-primary)",
  overflowX: "auto",
  flexShrink: 0
};

const tabButtonStyle = (active, color) => ({
  padding: "10px 12px",
  border: "none",
  background: "none",
  borderBottom: active ? `3px solid ${color}` : "3px solid transparent",
  color: active ? color : "var(--text-secondary)",
  fontWeight: active ? "700" : "500",
  fontSize: "0.82rem",
  whiteSpace: "nowrap",
  cursor: "pointer",
  transition: "all 0.2s"
});

const emptyStateStyle = {
  textAlign: "center",
  padding: "40px 20px",
  color: "var(--text-secondary)",
  fontSize: "0.95rem"
};

const tableStyle = {
  width: "100%",
  borderCollapse: "collapse",
  fontSize: "0.85rem"
};

const thStyle = {
  padding: "10px 12px",
  textAlign: "left",
  borderBottom: "2px solid var(--border-color, #e2e8f0)",
  color: "var(--text-secondary)",
  fontWeight: "600"
};

const trStyle = {
  borderBottom: "1px solid var(--border-color, #f1f5f9)"
};

const tdStyle = {
  padding: "10px 12px",
  verticalAlign: "middle"
};

const tableInputStyle = {
  width: "80px",
  padding: "6px 8px",
  borderRadius: "6px",
  border: "1px solid var(--border-color, #cbd5e1)",
  textAlign: "center",
  fontWeight: "700",
  color: "var(--text-primary)"
};

const tableTextInputsStyle = {
  width: "100%",
  padding: "6px 8px",
  borderRadius: "6px",
  border: "1px solid var(--border-color, #cbd5e1)",
  fontSize: "0.8rem",
  color: "var(--text-primary)"
};

const footerStyle = {
  padding: "16px 24px",
  borderTop: "1px solid var(--border-color, #e2e8f0)",
  display: "flex",
  justifyContent: "flex-end",
  alignItems: "center",
  backgroundColor: "var(--bg-secondary, #f8fafc)"
};

const btnCancelStyle = {
  padding: "8px 16px",
  borderRadius: "8px",
  border: "1px solid var(--border-color, #cbd5e1)",
  backgroundColor: "transparent",
  color: "var(--text-secondary)",
  fontSize: "0.85rem",
  fontWeight: "600",
  cursor: "pointer"
};

const btnPrimaryStyle = {
  padding: "8px 20px",
  borderRadius: "8px",
  border: "none",
  backgroundColor: "var(--primary, #3b82f6)",
  color: "#ffffff",
  fontSize: "0.85rem",
  fontWeight: "700",
  cursor: "pointer"
};
