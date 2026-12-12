"use client";

import Modal from "@/components/Modal";
import { usePrivacyMask } from "@/components/PrivacyMaskContext";

export default function FocusColumnModal({
  focusColumn,
  setFocusColumn,
  kelas,
  isLocked,
  setQuickEditData,
  setQuickEditModalOpen,
  setSelectedRemedialKolom,
  setRemedialModalOpen,
  focusBulkTarget,
  setFocusBulkTarget,
  focusBulkValue,
  setFocusBulkValue,
  triggerConfirm,
  temporaryScores,
  setTemporaryScores,
  sortedStudents,
  handleGradeBlur,
  handleGradeChange,
  handleGradePaste,
  openGradeNoteModal,
  handleOpenFocusStudentFromColumn,
  handlePresensiCellClick,
  handlePresensiContextMenu,
  touchTimerRef,
  openRadialMenu,
}) {
  const { maskName } = usePrivacyMask();
  if (!focusColumn) return null;

  return (
    <Modal
      isOpen={true}
      onClose={() => setFocusColumn(null)}
      title={`Mode Fokus: ${focusColumn.nama}`}
    >
      <div style={{ padding: "0 16px 16px 16px" }}>
        {focusColumn.type === "nilai" && !kelas.archived && !isLocked && (
          <div style={{ marginBottom: "12px", display: "flex", justifyContent: "space-between", alignItems: "center", backgroundColor: "var(--bg-secondary)", borderRadius: "var(--radius-md)", border: "1px solid var(--border-color)", padding: "4px 8px" }}>
            {(() => {
              const parentCol = focusColumn.type === "nilai" ? kelas.kolomNilai.find(c => c.id === focusColumn.id || (c.isGroup && c.subKolom?.some(s => s.id === focusColumn.id))) : null;
              if (!parentCol) return <div />;
              return (
                <div style={{ display: "flex", gap: "4px", alignItems: "center" }}>
                  <button
                    onClick={() => {
                      setFocusColumn(null);
                      setQuickEditData(JSON.parse(JSON.stringify(parentCol)));
                      setQuickEditModalOpen(true);
                    }}
                    className="btn"
                    style={{ padding: "6px 8px", fontSize: "0.85rem", display: "flex", alignItems: "center", gap: "6px", backgroundColor: "transparent", color: "var(--text-secondary)", border: "none", boxShadow: "none" }}
                    title="Pengaturan Komponen"
                  >
                    <span style={{ fontSize: "1.1rem" }}>⚙️</span> <span className="hide-on-mobile" style={{ fontWeight: "600" }}>Pengaturan</span>
                  </button>
                  <button
                    onClick={() => {
                      let colToRemedial = null;
                      if (parentCol.isGroup && parentCol.subKolom) {
                        const foundSub = parentCol.subKolom.find(s => s.id === focusColumn.id);
                        if (foundSub) {
                          colToRemedial = {
                            ...foundSub,
                            id: foundSub.id,
                            nama: `${parentCol.nama} › ${foundSub.nama}`,
                            subNama: foundSub.nama,
                            parentNama: parentCol.nama,
                            parentId: parentCol.id,
                            parentBobot: parentCol.bobot,
                            isSub: true
                          };
                        }
                      } else {
                        colToRemedial = parentCol;
                      }
                      if (colToRemedial) {
                        setFocusColumn(null);
                        setSelectedRemedialKolom(colToRemedial);
                        setRemedialModalOpen(true);
                      }
                    }}
                    className="btn"
                    style={{ padding: "6px 8px", fontSize: "0.85rem", display: "flex", alignItems: "center", gap: "6px", backgroundColor: "transparent", color: "var(--danger, #ef4444)", border: "none", boxShadow: "none", cursor: "pointer" }}
                    title="Program Remedial & Pengayaan untuk Asesmen ini"
                  >
                    <span style={{ fontSize: "1.1rem" }}>✨</span> <span className="hide-on-mobile" style={{ fontWeight: "600" }}>Remedial</span>
                  </button>
                </div>
              );
            })()}
            <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
              <span style={{ fontSize: "1rem", marginRight: "2px", opacity: 0.7 }} title="Isi Cepat">⚡</span>
              <select
                value={focusBulkTarget}
                onChange={(e) => setFocusBulkTarget(e.target.value)}
                style={{ padding: "4px 8px", minHeight: "28px", fontSize: "0.85rem", borderRadius: "6px", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-primary)", color: "var(--text-primary)", outline: "none" }}
                title="Target penerapan nilai"
              >
                <option value="all">Semua Siswa</option>
                <option value="empty">Yang Kosong</option>
              </select>
              <input
                type="text"
                inputMode="numeric"
                placeholder="Nilai"
                value={focusBulkValue}
                onChange={(e) => {
                  let val = e.target.value.replace(/[^0-9]/g, "");
                  if (val !== "") {
                    const num = parseInt(val, 10);
                    if (num > 100) val = val.slice(0, 2);
                    else val = num.toString();
                  }
                  setFocusBulkValue(val);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && focusBulkValue !== "") {
                    e.preventDefault();
                    const targetText = focusBulkTarget === "all" ? "semua siswa" : "siswa yang nilainya masih kosong";
                    triggerConfirm(`Terapkan nilai ${focusBulkValue} ke ${targetText}?`, () => {
                      const newScores = { ...temporaryScores };
                      sortedStudents.forEach(s => {
                        const cellKey = `${s.nisn}-${focusColumn.id}`;
                        const currentVal = temporaryScores[cellKey] !== undefined ? temporaryScores[cellKey] : (s.nilai[focusColumn.id] !== null && s.nilai[focusColumn.id] !== undefined ? s.nilai[focusColumn.id] : "");
                        if (focusBulkTarget === "all" || currentVal === "") {
                          newScores[cellKey] = focusBulkValue;
                          handleGradeBlur(s.nisn, focusColumn.id, focusBulkValue);
                        }
                      });
                      setTemporaryScores(newScores);
                      setFocusBulkValue("");
                    }, { confirmText: "Ya, Terapkan", title: "Terapkan Bulk Fill" });
                  }
                }}
                style={{ width: "60px", textAlign: "center", padding: "4px 8px", minHeight: "28px", fontSize: "0.85rem", borderRadius: "6px", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-primary)", color: "var(--text-primary)" }}
              />
              <button
                className="btn btn-primary"
                onClick={() => {
                  if (focusBulkValue !== "") {
                    const targetText = focusBulkTarget === "all" ? "semua siswa" : "siswa yang nilainya masih kosong";
                    triggerConfirm(`Terapkan nilai ${focusBulkValue} ke ${targetText}?`, () => {
                      const newScores = { ...temporaryScores };
                      sortedStudents.forEach(s => {
                        const cellKey = `${s.nisn}-${focusColumn.id}`;
                        const currentVal = temporaryScores[cellKey] !== undefined ? temporaryScores[cellKey] : (s.nilai[focusColumn.id] !== null && s.nilai[focusColumn.id] !== undefined ? s.nilai[focusColumn.id] : "");
                        if (focusBulkTarget === "all" || currentVal === "") {
                          newScores[cellKey] = focusBulkValue;
                          handleGradeBlur(s.nisn, focusColumn.id, focusBulkValue);
                        }
                      });
                      setTemporaryScores(newScores);
                      setFocusBulkValue("");
                    }, { confirmText: "Ya, Terapkan", title: "Terapkan Bulk Fill" });
                  }
                }}
                disabled={!focusBulkValue}
                style={{ padding: "4px 10px", minHeight: "28px", fontSize: "0.85rem", borderRadius: "6px", display: "flex", alignItems: "center", gap: "4px" }}
                title="Terapkan ke semua siswa"
              >
                <span>✓</span> <span className="hide-on-mobile">Terapkan</span>
              </button>
            </div>
          </div>
        )}

        <div style={{ maxHeight: "58dvh", overflowY: "auto", margin: "0 -16px", padding: "0 16px" }}>
          <table className="premium-table" style={{ width: "100%", margin: 0 }}>
            <thead>
              <tr>
                <th style={{ position: "sticky", top: 0, zIndex: 10, width: "40px", textAlign: "center", backgroundColor: "var(--bg-tertiary)" }}>No</th>
                <th style={{ position: "sticky", top: 0, zIndex: 10, backgroundColor: "var(--bg-tertiary)" }}>Nama Siswa</th>
                <th style={{ position: "sticky", top: 0, zIndex: 10, textAlign: "center", width: "120px", backgroundColor: "var(--bg-tertiary)" }}>
                  {focusColumn.nama}
                </th>
              </tr>
            </thead>
            <tbody>
              {sortedStudents.map((student, idx) => {
                if (focusColumn.type === "nilai") {
                  const cellKey = `${student.nisn}-${focusColumn.id}`;
                  return (
                    <tr key={student.nisn} style={{ backgroundColor: idx % 2 === 0 ? "transparent" : "var(--bg-secondary)" }}>
                      <td style={{ textAlign: "center", color: "var(--text-secondary)", fontWeight: "600" }}>{idx + 1}</td>
                      <td style={{ fontWeight: "600" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                          <span
                            style={{
                              cursor: "pointer",
                              transition: "color 0.15s ease"
                            }}
                            onMouseEnter={(e) => { e.currentTarget.style.color = "var(--primary)"; }}
                            onMouseLeave={(e) => { e.currentTarget.style.color = "inherit"; }}
                            onClick={() => {
                              handleOpenFocusStudentFromColumn(student, focusColumn);
                            }}
                            title={`Buka Mode Fokus Siswa: ${maskName(student.nama)}`}
                          >
                            {maskName(student.nama)}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenFocusStudentFromColumn(student, focusColumn);
                            }}
                            style={{
                              background: "transparent",
                              border: "none",
                              padding: "4px 6px",
                              color: "var(--text-muted)",
                              cursor: "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              opacity: 0.5,
                              borderRadius: "4px",
                              transition: "all 0.15s ease",
                              flexShrink: 0
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.opacity = "1";
                              e.currentTarget.style.color = "var(--primary)";
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.opacity = "0.5";
                              e.currentTarget.style.color = "var(--text-muted)";
                            }}
                            title={`Mode Fokus Siswa: ${maskName(student.nama)}`}
                          >
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>
                          </button>
                        </div>
                      </td>
                      <td style={{ textAlign: "center" }}>
                        <div style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "6px" }}>
                          <div style={{ position: "relative", width: "80px" }}>
                            <input
                              type="text"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              value={temporaryScores[cellKey] !== undefined ? temporaryScores[cellKey] : (student.nilai[focusColumn.id] !== null && student.nilai[focusColumn.id] !== undefined ? student.nilai[focusColumn.id] : "")}
                              onChange={(e) => handleGradeChange(student.nisn, focusColumn.id, e.target.value)}
                              onBlur={(e) => handleGradeBlur(student.nisn, focusColumn.id, e.target.value)}
                              onWheel={(e) => e.target.blur()}
                              onPaste={(e) => handleGradePaste(e, student.nisn, focusColumn.id)}
                              onContextMenu={(e) => {
                                if (e.nativeEvent && (e.nativeEvent.pointerType === "touch" || e.nativeEvent.sourceCapabilities?.firesTouchEvents)) {
                                  e.preventDefault();
                                  return;
                                }
                                e.preventDefault();
                                openGradeNoteModal(student, focusColumn);
                              }}
                              onDoubleClick={() => openGradeNoteModal(student, focusColumn)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  handleGradeBlur(student.nisn, focusColumn.id, e.target.value);
                                  const nextInput = document.getElementById(`focus-grade-${idx + 1}`);
                                  if (nextInput) {
                                    nextInput.focus();
                                    nextInput.select();
                                  }
                                }
                              }}
                              id={`focus-grade-${idx}`}
                              readOnly={kelas.archived || isLocked}
                              className="form-input"
                              title={student.nilai[`${focusColumn.id}_catatan`] ? `Catatan: ${student.nilai[`${focusColumn.id}_catatan`]}` : "Klik ikon 💬 untuk tambah catatan"}
                              style={{
                                padding: "6px 8px",
                                fontSize: "0.95rem",
                                fontWeight: "bold",
                                textAlign: "center",
                                width: "100%",
                                borderRadius: "6px",
                                border: "1.5px solid var(--border-color)",
                                display: "block",
                                boxSizing: "border-box"
                              }}
                            />
                            {student.nilai[`${focusColumn.id}_catatan`] && (
                              <span
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openGradeNoteModal(student, focusColumn);
                                }}
                                title={`Catatan: ${student.nilai[`${focusColumn.id}_catatan`]}`}
                                style={{
                                  position: "absolute",
                                  top: "1px",
                                  right: "1px",
                                  width: 0,
                                  height: 0,
                                  borderTop: "8px solid #f59e0b",
                                  borderLeft: "8px solid transparent",
                                  cursor: "pointer",
                                  zIndex: 3
                                }}
                              />
                            )}
                          </div>
                          <button
                            type="button"
                            className="grade-note-inline-btn"
                            onClick={() => openGradeNoteModal(student, focusColumn)}
                            title={student.nilai[`${focusColumn.id}_catatan`] ? `Catatan: ${student.nilai[`${focusColumn.id}_catatan`]}` : "Beri Catatan Nilai"}
                            style={{
                              background: student.nilai[`${focusColumn.id}_catatan`] ? "rgba(245, 158, 11, 0.15)" : "var(--bg-secondary)",
                              border: student.nilai[`${focusColumn.id}_catatan`] ? "1.5px solid #f59e0b" : "1px solid var(--border-color)",
                              borderRadius: "6px",
                              padding: "5px 7px",
                              cursor: "pointer",
                              fontSize: "0.82rem",
                              lineHeight: 1,
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center"
                            }}
                          >
                            💬
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                } else {
                  const p = kelas.skemaPenilaian.pertemuan.find(pt => pt.id === focusColumn.id);
                  if (!p) return null;
                  const val = student.nilai[`_presensi_${p.id}`] || "";
                  const isUnlocked = !kelas.archived && !isLocked;

                  return (
                    <tr key={student.nisn} style={{ backgroundColor: idx % 2 === 0 ? "transparent" : "var(--bg-secondary)" }}>
                      <td style={{ textAlign: "center", color: "var(--text-secondary)", fontWeight: "600" }}>{idx + 1}</td>
                      <td style={{ fontWeight: "600" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                          <span
                            style={{
                              cursor: "pointer",
                              transition: "color 0.15s ease"
                            }}
                            onMouseEnter={(e) => { e.currentTarget.style.color = "var(--primary)"; }}
                            onMouseLeave={(e) => { e.currentTarget.style.color = "inherit"; }}
                            onClick={() => {
                              handleOpenFocusStudentFromColumn(student, focusColumn);
                            }}
                            title={`Buka Mode Fokus Siswa: ${maskName(student.nama)}`}
                          >
                            {maskName(student.nama)}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenFocusStudentFromColumn(student, focusColumn);
                            }}
                            style={{
                              background: "transparent",
                              border: "none",
                              padding: "4px 6px",
                              color: "var(--text-muted)",
                              cursor: "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              opacity: 0.5,
                              borderRadius: "4px",
                              transition: "all 0.15s ease",
                              flexShrink: 0
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.opacity = "1";
                              e.currentTarget.style.color = "var(--primary)";
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.opacity = "0.5";
                              e.currentTarget.style.color = "var(--text-muted)";
                            }}
                            title={`Mode Fokus Siswa: ${maskName(student.nama)}`}
                          >
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>
                          </button>
                        </div>
                      </td>
                      <td style={{ textAlign: "center" }}>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handlePresensiCellClick(e, student.nisn, student.nama, p.id, val, isUnlocked);
                          }}
                          onContextMenu={(e) => {
                            e.stopPropagation();
                            handlePresensiContextMenu(e, student.nisn, student.nama, p.id, val, isUnlocked);
                          }}
                          onTouchStart={(e) => {
                            if (!isUnlocked) return;
                            const targetEl = e.currentTarget;
                            touchTimerRef.current = setTimeout(() => {
                              openRadialMenu(targetEl, student.nisn, student.nama, p.id, val);
                            }, 450);
                          }}
                          onTouchEnd={() => {
                            if (touchTimerRef.current) {
                              clearTimeout(touchTimerRef.current);
                              touchTimerRef.current = null;
                            }
                          }}
                          onTouchMove={() => {
                            if (touchTimerRef.current) {
                              clearTimeout(touchTimerRef.current);
                              touchTimerRef.current = null;
                            }
                          }}
                          title={!isUnlocked ? "Kolom terkunci." : "Klik 1x untuk Hadir (H). Klik lagi / klik kanan / tahan untuk buka pilihan status lengkap."}
                          style={{
                            width: "42px", height: "42px", borderRadius: "8px", fontWeight: "800",
                            cursor: !isUnlocked ? "not-allowed" : "pointer",
                            fontSize: val === "" ? "1.1rem" : "1rem",
                            backgroundColor: val === "H" ? "#10b981" : val === "I" ? "#f59e0b" : val === "S" ? "#3b82f6" : val === "A" ? "#ef4444" : val === "D" ? "#8b5cf6" : (isUnlocked ? "rgba(59, 130, 246, 0.08)" : "var(--bg-tertiary)"),
                            color: val !== "" ? "#ffffff" : (isUnlocked ? "var(--primary)" : "var(--text-muted)"),
                            border: val !== "" ? "none" : (isUnlocked ? "1.5px dashed var(--primary)" : "1px dashed var(--border-color)"),
                            margin: "0 auto",
                            display: "block",
                            position: "relative"
                          }}
                        >
                          {val || (isUnlocked ? "+" : "-")}
                          {isUnlocked && val !== "" && (
                            <span style={{
                              position: "absolute",
                              top: "4px",
                              right: "5px",
                              width: "6px",
                              height: "6px",
                              borderRadius: "50%",
                              backgroundColor: "rgba(255, 255, 255, 0.75)"
                            }} />
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                }
              })}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
}
