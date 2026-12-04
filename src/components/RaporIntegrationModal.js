import React, { useState } from "react";
import { createPortal } from "react-dom";
import { analyzeRaporTemplate, fillRaporExcel } from "@/lib/raporExcelEngine";

export default function RaporIntegrationModal({ isOpen, onClose, kelas, students }) {
  const [status, setStatus] = useState("idle"); // idle, analyzing, mapped, processing, error
  const [errorMsg, setErrorMsg] = useState("");
  const [file, setFile] = useState(null);
  const [fileBuffer, setFileBuffer] = useState(null);
  const [excelInfo, setExcelInfo] = useState(null);
  const [tpMapping, setTpMapping] = useState({});
  const [tpPickerMenu, setTpPickerMenu] = useState(null);
  const [expandedGroups, setExpandedGroups] = useState({});

  if (!isOpen) return null;

  const handleFileChange = async (e) => {
    const uploadedFile = e.target.files[0];
    if (!uploadedFile) return;

    setFile(uploadedFile);
    setStatus("analyzing");
    setErrorMsg("");

    try {
      const reader = new FileReader();
      reader.onload = async (event) => {
        const buffer = event.target.result;
        setFileBuffer(buffer);
        try {
          const info = await analyzeRaporTemplate(buffer);
          setExcelInfo(info);
          
          // Inisialisasi default mapping (jika jumlah TP > kolom utama, prioritaskan daftar sub-komponen terurut)
          const topCols = kelas.kolomNilai || [];
          const flattenedCols = [];
          topCols.forEach((col) => {
            if (col.isGroup && Array.isArray(col.subKolom) && col.subKolom.length > 0) {
              col.subKolom.forEach((sub) => flattenedCols.push(sub));
            } else {
              flattenedCols.push(col);
            }
          });
          const defaultPool = topCols.length >= info.tpCols.length ? topCols : flattenedCols;
          const defaultMapping = {};
          info.tpCols.forEach((tpCol, idx) => {
            const matchedAspect = defaultPool[idx];
            defaultMapping[tpCol.index] = matchedAspect ? matchedAspect.id : "";
          });

          setTpMapping(defaultMapping);
          setStatus("mapped");
        } catch (err) {
          setErrorMsg(err.message || "Gagal menganalisis file Excel.");
          setStatus("error");
        }
      };
      reader.readAsArrayBuffer(uploadedFile);
    } catch (err) {
      setErrorMsg("Gagal membaca file.");
      setStatus("error");
    }
  };

  const handleAspectChange = (tpColIndex, aspectId) => {
    setTpMapping(prev => ({
      ...prev,
      [tpColIndex]: aspectId
    }));
    setTpPickerMenu(null);
  };

  const getSelectedComponentLabel = (selectedId) => {
    if (!selectedId) return "-- Pilih Komponen Nilai --";
    for (const col of kelas?.kolomNilai || []) {
      if (col.id === selectedId) {
        return `${col.nama} (${col.bobot}%)`;
      }
      if (col.isGroup && Array.isArray(col.subKolom)) {
        const sub = col.subKolom.find((s) => s.id === selectedId);
        if (sub) {
          return `${col.nama} › ${sub.nama}`;
        }
      }
    }
    return selectedId;
  };

  const toggleTpPicker = (tpColIndex, selectedId, targetEl) => {
    if (tpPickerMenu?.tpColIndex === tpColIndex) {
      setTpPickerMenu(null);
      return;
    }
    if (selectedId) {
      const parentGroup = (kelas?.kolomNilai || []).find(
        (c) => c.isGroup && Array.isArray(c.subKolom) && c.subKolom.some((s) => s.id === selectedId)
      );
      if (parentGroup) {
        setExpandedGroups((prev) => ({ ...prev, [parentGroup.id]: true }));
      }
    }
    if (!targetEl || typeof window === "undefined") return;
    const rect = targetEl.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpwards = spaceBelow < 210 && rect.top > spaceBelow;
    const menuWidth = Math.min(window.innerWidth - 24, Math.max(rect.width, 240));
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - menuWidth - 12));
    const maxHeight = Math.min(260, Math.max(150, openUpwards ? rect.top - 16 : spaceBelow - 16));

    setTpPickerMenu({
      tpColIndex,
      left,
      width: menuWidth,
      top: openUpwards ? undefined : rect.bottom + 4,
      bottom: openUpwards ? window.innerHeight - rect.top + 4 : undefined,
      maxHeight,
    });
  };

  const toggleGroupExpand = (colId) => {
    setExpandedGroups((prev) => ({ ...prev, [colId]: !prev[colId] }));
  };

  const handleProcess = () => {
    if (!fileBuffer || !excelInfo) return;

    setStatus("processing");
    try {
      const kkm = kelas.skemaPenilaian?.kkm || 75;
      const outputBuffer = fillRaporExcel(fileBuffer, kelas, students, tpMapping, kkm);

      // Unduh file hasil pemrosesan
      const blob = new Blob([outputBuffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `e-Rapor_${kelas.nama.replace(/\s+/g, "_")}_${file.name}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setStatus("done");
    } catch (err) {
      setErrorMsg(err.message || "Gagal memproses file Excel.");
      setStatus("error");
    }
  };

  const resetModal = () => {
    setFile(null);
    setFileBuffer(null);
    setExcelInfo(null);
    setTpMapping({});
    setTpPickerMenu(null);
    setExpandedGroups({});
    setStatus("idle");
    setErrorMsg("");
  };

  return (
    <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1100, backdropFilter: "blur(6px)", padding: "12px" }} className="animate-fade-in">
      <div className="glass-card" style={{ width: "100%", maxWidth: "640px", padding: 0, display: "flex", flexDirection: "column", position: "relative", backgroundColor: "var(--bg-primary)", maxHeight: "90dvh", overflow: "hidden" }}>
        
        {/* Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", borderBottom: "1px solid var(--border-color)", padding: "clamp(12px, 3vw, 18px) clamp(14px, 4vw, 24px)", flexShrink: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
            <span style={{ fontSize: "1.3rem" }}>🔌</span>
            <h3 style={{ fontSize: "clamp(1rem, 3.6vw, 1.18rem)", fontWeight: "800", color: "var(--primary)", margin: 0 }}>Ekspor &amp; Perekapan ke E-Rapor</h3>
          </div>
          <button onClick={onClose} aria-label="Tutup" style={{ background: "var(--bg-tertiary)", border: "1px solid var(--border-color)", borderRadius: "8px", width: "32px", height: "32px", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "1rem", cursor: "pointer", color: "var(--text-muted)", flexShrink: 0 }}>✕</button>
        </div>

        <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "clamp(14px, 3.5vw, 22px) clamp(14px, 4vw, 24px)", display: "flex", flexDirection: "column", gap: "16px" }}>

        {/* Content berdasarkan Status */}
        {status === "idle" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "16px", textAlign: "center", padding: "20px 0" }}>
            <div style={{ fontSize: "3rem" }}>📥</div>
            <div>
              <h4 style={{ fontWeight: "700", marginBottom: "6px" }}>Unggah Template Excel E-Rapor</h4>
              <p style={{ fontSize: "0.82rem", color: "var(--text-secondary)", maxWidth: "420px", margin: "0 auto" }}>
                Unggah file Excel kosongan / daftar nama siswa yang telah Anda unduh dari aplikasi e-Rapor sekolah Anda.
              </p>
            </div>
            
            <div style={{ position: "relative", border: "2px dashed var(--border-color)", borderRadius: "var(--radius-sm)", padding: "30px", backgroundColor: "rgba(59,130,246,0.02)", cursor: "pointer" }}>
              <input
                type="file"
                accept=".xlsx, .xls"
                onChange={handleFileChange}
                style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", opacity: 0, cursor: "pointer" }}
              />
              <span style={{ fontSize: "0.85rem", color: "var(--text-secondary)", fontWeight: "600" }}>
                📁 Klik atau seret file Excel e-Rapor ke sini
              </span>
            </div>
          </div>
        )}

        {status === "analyzing" && (
          <div style={{ textAlign: "center", padding: "40px 0", display: "flex", flexDirection: "column", gap: "12px", alignItems: "center" }}>
            <div style={{ width: "30px", height: "30px", border: "3px solid rgba(59, 130, 246, 0.2)", borderTopColor: "var(--primary)", borderRadius: "50%", animation: "spin 0.8s infinite linear" }} />
            <span style={{ fontSize: "0.88rem", color: "var(--text-secondary)", fontWeight: "600" }}>Menganalisis kolom template e-Rapor...</span>
          </div>
        )}

        {status === "mapped" && excelInfo && (
          <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            
            {/* Auto Detection Summary */}
            <div style={{ backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border-color)", borderRadius: "var(--radius-sm)", padding: "12px" }}>
              <span style={{ fontSize: "0.7rem", color: "var(--text-muted)", fontWeight: "700", textTransform: "uppercase", letterSpacing: "0.05em" }}>Konektivitas Kolom</span>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: "10px", marginTop: "8px", fontSize: "0.8rem" }}>
                <div>
                  <span style={{ color: "var(--text-muted)", display: "block" }}>Kolom NISN:</span>
                  <strong style={{ color: "var(--success)" }}>✅ {excelInfo.headers[excelInfo.nisnIdx]}</strong>
                </div>
                <div>
                  <span style={{ color: "var(--text-muted)", display: "block" }}>Kolom Nama:</span>
                  <strong style={{ color: "var(--success)" }}>✅ {excelInfo.headers[excelInfo.namaIdx]}</strong>
                </div>
                <div>
                  <span style={{ color: "var(--text-muted)", display: "block" }}>Nilai Rapor:</span>
                  <strong style={{ color: "var(--success)" }}>✅ {excelInfo.headers[excelInfo.nilaiRaporIdx] || "Tidak Terdeteksi"}</strong>
                </div>
              </div>
            </div>

            {/* TP Columns Mapping */}
            <div>
              <h4 style={{ fontSize: "0.9rem", fontWeight: "700", marginBottom: "6px" }}>Petakan Indikator Tujuan Pembelajaran (TP)</h4>
              <p style={{ fontSize: "0.75rem", color: "var(--text-secondary)", marginBottom: "12px", lineHeight: 1.4 }}>
                Hubungkan setiap kolom Tujuan Pembelajaran di Excel dengan komponen tunggal, nilai grup, atau sub-komponen di CekNilai.
              </p>

              <div
                onScroll={() => { if (tpPickerMenu) setTpPickerMenu(null); }}
                style={{ maxHeight: "36vh", overflowY: "auto", overflowX: "auto", border: "1px solid var(--border-color)", borderRadius: "var(--radius-sm)" }}
              >
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.82rem", minWidth: "320px" }}>
                  <thead style={{ position: "sticky", top: 0, zIndex: 2, backgroundColor: "var(--bg-tertiary)" }}>
                    <tr style={{ backgroundColor: "var(--bg-tertiary)", borderBottom: "1px solid var(--border-color)", textAlign: "left" }}>
                      <th style={{ padding: "8px 12px", color: "var(--text-muted)", fontWeight: "700" }}>Kolom TP (Excel)</th>
                      <th style={{ padding: "8px 12px", color: "var(--text-muted)", fontWeight: "700" }}>Diambil dari Komponen (CekNilai)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {excelInfo.tpCols.map((tpCol) => {
                      const selectedId = tpMapping[tpCol.index] || "";
                      const isPickerOpen = tpPickerMenu?.tpColIndex === tpCol.index;
                      return (
                        <tr key={tpCol.index} style={{ borderBottom: "1px solid var(--border-color)" }}>
                          <td style={{ padding: "8px 12px", fontWeight: "600", maxWidth: "240px", wordBreak: "break-word" }}>
                            {tpCol.name}
                          </td>
                          <td style={{ padding: "8px 12px", minWidth: "170px" }}>
                            <button
                              type="button"
                              className="form-input"
                              onClick={(e) => toggleTpPicker(tpCol.index, selectedId, e.currentTarget)}
                              style={{
                                width: "100%",
                                padding: "5px 8px",
                                fontSize: "0.8rem",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: "6px",
                                textAlign: "left",
                                cursor: "pointer",
                                borderColor: isPickerOpen ? "var(--primary)" : undefined,
                                color: selectedId ? "var(--text-primary)" : "var(--text-muted)",
                              }}
                            >
                              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {getSelectedComponentLabel(selectedId)}
                              </span>
                              <span style={{ fontSize: "0.68rem", color: isPickerOpen ? "var(--primary)" : "var(--text-muted)", flexShrink: 0 }}>
                                {isPickerOpen ? "▲" : "▼"}
                              </span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Smart Fallback Hint */}
            <div style={{ fontSize: "0.74rem", color: "var(--text-muted)", display: "flex", gap: "6px", alignItems: "flex-start", backgroundColor: "rgba(59,130,246,0.03)", padding: "10px", borderRadius: "var(--radius-sm)", border: "1px solid rgba(59,130,246,0.1)" }}>
              <span>💡</span>
              <span>
                <strong>Smart Fallback Aktif:</strong> Jika nilai rapor siswa &lt; 100 tetapi semua komponen mencapai KKM, sistem otomatis memaksa komponen bernilai terendah menjadi status <strong>&ldquo;R&rdquo;</strong> agar file valid diunggah ke e-Rapor.
              </span>
            </div>

            {/* Action Buttons */}
            <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end", flexWrap: "wrap", marginTop: "10px" }}>
              <button onClick={resetModal} className="btn btn-secondary" style={{ padding: "8px 16px", fontSize: "0.85rem" }}>
                Batal
              </button>
              <button onClick={handleProcess} className="btn btn-primary" style={{ padding: "8px 16px", fontSize: "0.85rem" }}>
                💾 Isi & Unduh Rapor Excel
              </button>
            </div>
          </div>
        )}

        {status === "processing" && (
          <div style={{ textAlign: "center", padding: "40px 0", display: "flex", flexDirection: "column", gap: "12px", alignItems: "center" }}>
            <div style={{ width: "30px", height: "30px", border: "3px solid rgba(59, 130, 246, 0.2)", borderTopColor: "var(--primary)", borderRadius: "50%", animation: "spin 0.8s infinite linear" }} />
            <span style={{ fontSize: "0.88rem", color: "var(--text-secondary)", fontWeight: "600" }}>Menulis data nilai ke Excel template...</span>
          </div>
        )}

        {status === "done" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "16px", textAlign: "center", padding: "20px 0" }}>
            <div style={{ fontSize: "3rem" }}>🎉</div>
            <div>
              <h4 style={{ fontWeight: "700", marginBottom: "6px" }}>Excel E-Rapor Berhasil Diunduh!</h4>
              <p style={{ fontSize: "0.82rem", color: "var(--text-secondary)", maxWidth: "420px", margin: "0 auto" }}>
                Seluruh nilai rapor dan status ketercapaian Tujuan Pembelajaran telah terisi otomatis. Anda dapat langsung mengunggah file ini ke aplikasi e-Rapor sekolah Anda.
              </p>
            </div>
            
            <div style={{ display: "flex", gap: "10px", justifyContent: "center", marginTop: "10px" }}>
              <button onClick={resetModal} className="btn btn-secondary" style={{ padding: "8px 16px", fontSize: "0.85rem" }}>
                Proses File Lain
              </button>
              <button onClick={onClose} className="btn btn-primary" style={{ padding: "8px 16px", fontSize: "0.85rem" }}>
                Tutup
              </button>
            </div>
          </div>
        )}

        {status === "error" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "16px", textAlign: "center", padding: "20px 0" }}>
            <div style={{ fontSize: "3rem" }}>⚠️</div>
            <div>
              <h4 style={{ fontWeight: "700", marginBottom: "6px", color: "var(--danger)" }}>Terjadi Kesalahan</h4>
              <p style={{ fontSize: "0.82rem", color: "var(--text-secondary)", maxWidth: "420px", margin: "0 auto" }}>
                {errorMsg}
              </p>
            </div>
            
            <div style={{ display: "flex", gap: "10px", justifyContent: "center", marginTop: "10px" }}>
              <button onClick={resetModal} className="btn btn-secondary" style={{ padding: "8px 16px", fontSize: "0.85rem" }}>
                Coba Lagi
              </button>
              <button onClick={onClose} className="btn btn-primary" style={{ padding: "8px 16px", fontSize: "0.85rem" }}>
                Tutup
              </button>
            </div>
          </div>
        )}
        </div>
      </div>

      {tpPickerMenu && typeof document !== "undefined" && createPortal(
        <>
          <div
            onClick={() => setTpPickerMenu(null)}
            style={{ position: "fixed", inset: 0, zIndex: 1200 }}
          />
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: "fixed",
              left: `${tpPickerMenu.left}px`,
              top: tpPickerMenu.top !== undefined ? `${tpPickerMenu.top}px` : undefined,
              bottom: tpPickerMenu.bottom !== undefined ? `${tpPickerMenu.bottom}px` : undefined,
              width: `${tpPickerMenu.width}px`,
              maxHeight: `${tpPickerMenu.maxHeight}px`,
              overflowY: "auto",
              zIndex: 1201,
              backgroundColor: "var(--bg-primary)",
              border: "1px solid var(--border-color)",
              borderRadius: "8px",
              boxShadow: "0 12px 28px rgba(0, 0, 0, 0.22)",
              display: "flex",
              flexDirection: "column",
            }}
          >
            {(() => {
              const activeTpIdx = tpPickerMenu.tpColIndex;
              const selectedId = tpMapping[activeTpIdx] || "";
              return (
                <>
                  <button
                    type="button"
                    onClick={() => handleAspectChange(activeTpIdx, "")}
                    style={{
                      width: "100%",
                      padding: "7px 10px",
                      border: "none",
                      borderBottom: "1px solid var(--border-color)",
                      backgroundColor: selectedId === "" ? "rgba(59, 130, 246, 0.08)" : "transparent",
                      color: selectedId === "" ? "var(--primary)" : "var(--text-muted)",
                      fontSize: "0.78rem",
                      fontWeight: selectedId === "" ? "700" : "500",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      textAlign: "left",
                    }}
                  >
                    <span>-- Pilih Komponen Nilai --</span>
                    {selectedId === "" && <span>✓</span>}
                  </button>

                  {(kelas.kolomNilai || []).map((col, idx) => {
                    const hasSub = col.isGroup && Array.isArray(col.subKolom) && col.subKolom.length > 0;
                    const isLast = idx === (kelas.kolomNilai || []).length - 1;

                    if (hasSub) {
                      const isGroupExpanded = Boolean(expandedGroups[col.id]);
                      const isGroupSelected = selectedId === col.id;
                      const hasSelectedChild = col.subKolom.some((s) => s.id === selectedId);

                      return (
                        <div key={col.id} style={{ borderBottom: isLast ? "none" : "1px solid var(--border-color)" }}>
                          <div
                            style={{
                              display: "flex",
                              alignItems: "stretch",
                              backgroundColor: isGroupSelected
                                ? "rgba(59, 130, 246, 0.1)"
                                : hasSelectedChild
                                ? "rgba(59, 130, 246, 0.04)"
                                : "transparent",
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => handleAspectChange(activeTpIdx, col.id)}
                              style={{
                                flex: 1,
                                minWidth: 0,
                                padding: "7px 10px",
                                border: "none",
                                background: "none",
                                color: isGroupSelected ? "var(--primary)" : "var(--text-primary)",
                                fontSize: "0.78rem",
                                fontWeight: isGroupSelected ? "700" : "600",
                                cursor: "pointer",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: "6px",
                                textAlign: "left",
                              }}
                            >
                              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {col.nama} ({col.bobot}%)
                              </span>
                              {isGroupSelected && <span style={{ fontWeight: "800", flexShrink: 0 }}>✓</span>}
                            </button>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleGroupExpand(col.id);
                              }}
                              aria-label={isGroupExpanded ? `Tutup sub-komponen ${col.nama}` : `Buka sub-komponen ${col.nama}`}
                              title={isGroupExpanded ? "Tutup sub-komponen" : "Lihat sub-komponen"}
                              style={{
                                padding: "0 10px",
                                border: "none",
                                borderLeft: "1px solid var(--border-color)",
                                background: isGroupExpanded ? "rgba(59, 130, 246, 0.08)" : "transparent",
                                color: isGroupExpanded ? "var(--primary)" : "var(--text-secondary)",
                                fontSize: "0.72rem",
                                cursor: "pointer",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                flexShrink: 0,
                              }}
                            >
                              {isGroupExpanded ? "▲" : "▼"}
                            </button>
                          </div>

                          {isGroupExpanded && (
                            <div
                              style={{
                                backgroundColor: "var(--bg-secondary)",
                                borderTop: "1px solid var(--border-color)",
                                display: "flex",
                                flexDirection: "column",
                              }}
                            >
                              {col.subKolom.map((sub, subIdx) => {
                                const isSubSelected = selectedId === sub.id;
                                return (
                                  <button
                                    key={sub.id}
                                    type="button"
                                    onClick={() => handleAspectChange(activeTpIdx, sub.id)}
                                    style={{
                                      width: "100%",
                                      padding: "6px 10px 6px 20px",
                                      border: "none",
                                      borderTop: subIdx > 0 ? "1px solid var(--border-color)" : "none",
                                      backgroundColor: isSubSelected ? "rgba(59, 130, 246, 0.12)" : "transparent",
                                      color: isSubSelected ? "var(--primary)" : "var(--text-primary)",
                                      fontSize: "0.76rem",
                                      fontWeight: isSubSelected ? "700" : "500",
                                      cursor: "pointer",
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "space-between",
                                      gap: "8px",
                                      textAlign: "left",
                                    }}
                                  >
                                    <span>
                                      ↳ {sub.nama}
                                      {col.hitungMetode === "persentase" ? ` (${sub.bobot || 0}%)` : ""}
                                    </span>
                                    {isSubSelected && <span style={{ fontWeight: "800" }}>✓</span>}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    }

                    const isColSelected = selectedId === col.id;
                    return (
                      <button
                        key={col.id}
                        type="button"
                        onClick={() => handleAspectChange(activeTpIdx, col.id)}
                        style={{
                          width: "100%",
                          padding: "7px 10px",
                          border: "none",
                          borderBottom: isLast ? "none" : "1px solid var(--border-color)",
                          backgroundColor: isColSelected ? "rgba(59, 130, 246, 0.1)" : "transparent",
                          color: isColSelected ? "var(--primary)" : "var(--text-primary)",
                          fontSize: "0.78rem",
                          fontWeight: isColSelected ? "700" : "500",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "8px",
                          textAlign: "left",
                        }}
                      >
                        <span>{col.nama} ({col.bobot}%)</span>
                        {isColSelected && <span style={{ fontWeight: "800" }}>✓</span>}
                      </button>
                    );
                  })}
                </>
              );
            })()}
          </div>
        </>,
        document.body
      )}
    </div>
  );
}
