"use client";

import Link from "next/link";
import {
  REMEDIAL_POLICY_LABELS,
  getRemedialConfig,
  getCellOriginalGrade,
  computeRemedialOrPengayaanFinal,
} from "@/lib/remedial";
import { getBonusStarWeight } from "@/lib/bonusStars";
import { usePrivacyMask } from "@/components/PrivacyMaskContext";
import { formatScore } from "@/lib/gradeFormat";

export default function FocusStudentModal({
  focusStudent,
  currentFocusStudent,
  currentFocusStudentIndex,
  sortedStudents,
  returnToColumn,
  setReturnToColumn,
  setFocusStudent,
  setFocusColumn,
  handlePrevFocusStudent,
  handleNextFocusStudent,
  kelas,
  classInfo = null,
  analyticsData,
  focusPresensiStats,
  getStudentTotalStars,
  getColScore,
  focusStudentTab,
  setFocusStudentTab,
  flatGradeComponents,
  temporaryScores,
  temporaryRemedialScores = {},
  saveStatus,
  isLocked,
  handleGradeChange,
  handleGradeBlur,
  handleRemedialGradeChange,
  handleRemedialGradeBlur,
  handleGradePaste,
  openGradeNoteModal,
  handleQuickRemoveStar,
  handleQuickAddStar,
  triggerConfirm,
  triggerAlert,
  handleApplyPresensi,
  handleApplyBulkPresensi = null,
}) {
  const { maskName, maskInitials, maskNisn, maskDob } = usePrivacyMask();
  if (!focusStudent || !currentFocusStudent) return null;

  const isRemedialTabAllowed =
    kelas.skemaPenilaian?.enableRemedial !== false &&
    !!handleRemedialGradeChange &&
    !!handleRemedialGradeBlur;
  const effectiveFocusTab =
    focusStudentTab === "remedial" && !isRemedialTabAllowed
      ? "nilai"
      : focusStudentTab;

  return (
    <div
      className="animate-fade-in focus-student-overlay"
      onClick={() => { setFocusStudent(null); setReturnToColumn(null); }}
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: "rgba(0,0,0,0.65)",
        backdropFilter: "blur(6px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 99999,
        padding: "16px"
      }}
    >
      <style jsx>{`
        .focus-student-dialog {
          background-color: var(--bg-primary);
          max-width: 780px;
          width: 100%;
          padding: 0;
          max-height: 92dvh;
          display: flex;
          flex-direction: column;
          overflow: hidden;
          border-radius: var(--radius-lg);
          box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.4);
          border: 1px solid var(--border-color);
        }
        .focus-student-header {
          padding: 12px 18px;
          border-bottom: 1px solid var(--border-color);
          display: flex;
          justify-content: space-between;
          align-items: center;
          background-color: var(--bg-tertiary);
          flex-wrap: wrap;
          gap: 10px;
          flex-shrink: 0;
        }
        .focus-student-tabs {
          padding: 8px 18px;
          border-bottom: 1px solid var(--border-color);
          background-color: var(--bg-primary);
          display: flex;
          gap: 8px;
          align-items: center;
          flex-wrap: wrap;
          flex-shrink: 0;
        }
        .focus-student-scroll-body {
          flex: 1 1 auto;
          min-height: 0;
          overflow-y: auto;
          -webkit-overflow-scrolling: touch;
          padding: 14px 18px;
        }
        .focus-student-profile-card {
          padding: 12px 14px;
          margin-bottom: 14px;
          border: 1px solid var(--border-color);
          border-radius: var(--radius-md);
          background-color: var(--bg-secondary);
        }
        @media (max-width: 640px) {
          .focus-student-overlay {
            padding: 0 !important;
            align-items: flex-end !important;
          }
          .focus-student-dialog {
            max-width: 100% !important;
            height: 94dvh !important;
            max-height: 94dvh !important;
            border-radius: 16px 16px 0 0 !important;
            border-left: none !important;
            border-right: none !important;
            border-bottom: none !important;
          }
          .focus-student-header {
            padding: 8px 10px !important;
            gap: 6px !important;
            flex-wrap: nowrap !important;
          }
          .focus-student-mode-badge {
            display: none !important;
          }
          .focus-student-nav-group {
            flex: 1 1 auto;
            min-width: 0;
            justify-content: space-between;
          }
          .focus-student-select {
            flex: 1 1 auto;
            min-width: 0 !important;
            max-width: none !important;
            font-size: 0.8rem !important;
            padding: 5px 6px !important;
          }
          .focus-student-tabs {
            padding: 6px 10px !important;
            gap: 6px !important;
            flex-wrap: nowrap !important;
          }
          .focus-student-tab-btn {
            flex: 1 1 0;
            justify-content: center;
            padding: 7px 6px !important;
            font-size: 0.74rem !important;
            border-radius: 10px !important;
            white-space: nowrap;
            min-width: 0;
          }
          .focus-student-scroll-body {
            padding: 10px 12px 18px !important;
          }
          .focus-student-profile-card {
            padding: 10px 12px !important;
            margin-bottom: 10px !important;
          }
          .focus-student-footer-empty {
            display: none !important;
          }
          .focus-student-footer {
            padding: 8px 12px !important;
            justify-content: center !important;
          }
          .focus-student-footer-close {
            display: none !important;
          }
        }
      `}</style>
      <div
        className="glass-card animate-fade-in focus-student-dialog"
        onClick={e => e.stopPropagation()}
      >
        {/* Header: Mode Fokus Siswa & Navigasi */}
        <div className="focus-student-header">
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <span className="focus-student-mode-badge" style={{
              backgroundColor: "rgba(59, 130, 246, 0.15)",
              color: "var(--primary)",
              padding: "4px 8px",
              borderRadius: "6px",
              fontWeight: "800",
              fontSize: "0.75rem",
              letterSpacing: "0.5px",
              display: "flex",
              alignItems: "center",
              gap: "5px"
            }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>
              MODE FOKUS SISWA
            </span>
            <span style={{ fontSize: "0.8rem", color: "var(--text-secondary)", fontWeight: "700", whiteSpace: "nowrap" }}>
              {currentFocusStudentIndex + 1}/{sortedStudents.length}
            </span>

            {classInfo && (
              <Link
                href={`/guru/kelas/${classInfo.id}`}
                className="hide-on-mobile"
                style={{
                  fontSize: "0.75rem",
                  fontWeight: "700",
                  padding: "3px 9px",
                  borderRadius: "999px",
                  backgroundColor: "var(--bg-primary)",
                  border: "1px solid var(--border-color)",
                  color: "var(--text-primary)",
                  textDecoration: "none",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "5px",
                }}
                title="Buka halaman lengkap kelas ini"
              >
                <span>🏫 {classInfo.nama}</span>
                {classInfo.mataPelajaran && (
                  <span style={{ color: "var(--text-muted)", fontWeight: "600" }}>• {classInfo.mataPelajaran}</span>
                )}
                <span style={{ color: "var(--primary)" }}>↗</span>
              </Link>
            )}

            {returnToColumn && (
              <button
                type="button"
                onClick={() => {
                  const col = returnToColumn;
                  setFocusStudent(null);
                  setReturnToColumn(null);
                  setFocusColumn(col);
                }}
                className="btn btn-secondary hide-on-mobile"
                style={{
                  padding: "3px 8px",
                  fontSize: "0.78rem",
                  fontWeight: "600",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                  borderRadius: "6px",
                  border: "1px solid var(--border-color)",
                  backgroundColor: "var(--bg-primary)",
                  color: "var(--primary)",
                  cursor: "pointer"
                }}
                title={`Kembali ke Mode Fokus Kolom: ${returnToColumn.nama}`}
              >
                ← Kembali ({returnToColumn.nama.length > 14 ? returnToColumn.nama.substring(0, 14) + "..." : returnToColumn.nama})
              </button>
            )}
          </div>

          {/* Navigasi Siswa */}
          <div className="focus-student-nav-group" style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <button
              type="button"
              onClick={handlePrevFocusStudent}
              disabled={currentFocusStudentIndex <= 0}
              className="btn btn-secondary"
              style={{
                padding: "5px 10px",
                fontSize: "0.85rem",
                opacity: currentFocusStudentIndex <= 0 ? 0.35 : 1,
                cursor: currentFocusStudentIndex <= 0 ? "not-allowed" : "pointer",
                display: "flex",
                alignItems: "center",
                gap: "4px",
                flexShrink: 0
              }}
              title="Siswa Sebelumnya (Shortcut: [←])"
              aria-label="Siswa sebelumnya"
            >
              ◀ <span className="hide-on-mobile">Sebelumnya</span>
            </button>

            <select
              value={currentFocusStudent.nisn}
              onChange={(e) => {
                const found = sortedStudents.find(s => s.nisn === e.target.value);
                if (found) setFocusStudent(found);
              }}
              className="focus-student-select"
              style={{
                padding: "5px 10px",
                fontSize: "0.85rem",
                fontWeight: "600",
                borderRadius: "var(--radius-sm)",
                border: "1px solid var(--border-color)",
                backgroundColor: "var(--bg-primary)",
                color: "var(--text-primary)",
                maxWidth: "200px",
                cursor: "pointer"
              }}
              title="Pilih Siswa"
              aria-label="Pilih siswa"
            >
              {sortedStudents.map((s, idx) => (
                <option key={s.nisn} value={s.nisn}>
                  {idx + 1}. {maskName(s.nama)}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleNextFocusStudent}
              disabled={currentFocusStudentIndex >= sortedStudents.length - 1}
              className="btn btn-secondary"
              style={{
                padding: "5px 10px",
                fontSize: "0.85rem",
                opacity: currentFocusStudentIndex >= sortedStudents.length - 1 ? 0.35 : 1,
                cursor: currentFocusStudentIndex >= sortedStudents.length - 1 ? "not-allowed" : "pointer",
                display: "flex",
                alignItems: "center",
                gap: "4px",
                flexShrink: 0
              }}
              title="Siswa Berikutnya (Shortcut: [→])"
              aria-label="Siswa berikutnya"
            >
              <span className="hide-on-mobile">Berikutnya</span> ▶
            </button>

            <button
              onClick={() => { setFocusStudent(null); setReturnToColumn(null); }}
              className="modal-close-btn"
              aria-label="Tutup modal fokus siswa"
              style={{
                background: "none",
                border: "none",
                fontSize: "1.2rem",
                cursor: "pointer",
                color: "var(--text-muted)",
                padding: "4px 8px",
                lineHeight: 1,
                marginLeft: "2px",
                flexShrink: 0
              }}
              title="Tutup (Esc)"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Sub-tab Switcher: 1 Baris Horizontal Kompak */}
        <div className="focus-student-tabs">
          <button
            type="button"
            className="focus-student-tab-btn"
            onClick={() => setFocusStudentTab("nilai")}
            style={{
              padding: "6px 14px",
              fontSize: "0.85rem",
              fontWeight: "700",
              borderRadius: "20px",
              border: "none",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "5px",
              backgroundColor: effectiveFocusTab === "nilai" ? "var(--primary)" : "var(--bg-secondary)",
              color: effectiveFocusTab === "nilai" ? "#ffffff" : "var(--text-secondary)",
              transition: "all 0.15s ease"
            }}
          >
            <span>📝</span>
            <span>Nilai <span className="hide-on-mobile">Akademik </span>({flatGradeComponents.length})</span>
          </button>
          {isRemedialTabAllowed && (
            <button
              type="button"
              className="focus-student-tab-btn"
              onClick={() => setFocusStudentTab("remedial")}
              style={{
                padding: "6px 14px",
                fontSize: "0.85rem",
                fontWeight: "700",
                borderRadius: "20px",
                border: "none",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: "5px",
                backgroundColor: effectiveFocusTab === "remedial" ? "#8b5cf6" : "var(--bg-secondary)",
                color: effectiveFocusTab === "remedial" ? "#ffffff" : "var(--text-secondary)",
                transition: "all 0.15s ease"
              }}
            >
              <span>✨</span>
              <span>Remedial<span className="hide-on-mobile"> &amp; Pengayaan</span></span>
            </button>
          )}
          <button
            type="button"
            className="focus-student-tab-btn"
            onClick={() => setFocusStudentTab("presensi")}
            style={{
              padding: "6px 14px",
              fontSize: "0.85rem",
              fontWeight: "700",
              borderRadius: "20px",
              border: "none",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "5px",
              backgroundColor: effectiveFocusTab === "presensi" ? "var(--primary)" : "var(--bg-secondary)",
              color: effectiveFocusTab === "presensi" ? "#ffffff" : "var(--text-secondary)",
              transition: "all 0.15s ease"
            }}
          >
            <span>📅</span>
            <span><span className="hide-on-mobile">Presensi </span>Hadir ({kelas.skemaPenilaian?.pertemuan?.length || 0})</span>
          </button>
        </div>

        {/* Body Konten Mode Fokus Siswa (Profil ikut terguling agar ruang input lega di HP) */}
        <div className="focus-student-scroll-body">
          {/* Profil Siswa & Ringkasan Performa */}
          <div className="focus-student-profile-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0, flex: "1 1 200px" }}>
                <div style={{
                  width: "38px",
                  height: "38px",
                  borderRadius: "50%",
                  backgroundColor: "var(--primary)",
                  color: "#ffffff",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontWeight: "800",
                  fontSize: "0.95rem",
                  boxShadow: "0 4px 10px rgba(59, 130, 246, 0.25)",
                  flexShrink: 0
                }}>
                  {maskInitials(currentFocusStudent.nama)}
                </div>
                <div style={{ minWidth: 0 }}>
                  <h3 style={{ margin: 0, fontSize: "1.02rem", fontWeight: "700", color: "var(--text-primary)", wordBreak: "break-word" }}>
                    {maskName(currentFocusStudent.nama)}
                  </h3>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "2px", fontSize: "0.75rem", color: "var(--text-secondary)", flexWrap: "wrap" }}>
                    <span style={{ fontFamily: "monospace", backgroundColor: "var(--bg-primary)", padding: "1px 6px", borderRadius: "4px", border: "1px solid var(--border-color)" }}>
                      NISN: {maskNisn(currentFocusStudent.nisn)}
                    </span>
                    {currentFocusStudent.tanggalLahir && currentFocusStudent.tanggalLahir !== "-" && (
                      <span>🎂 {maskDob(currentFocusStudent.tanggalLahir)}</span>
                    )}
                    {classInfo && (
                      <Link href={`/guru/kelas/${classInfo.id}`} style={{ color: "var(--primary)", fontWeight: "700", textDecoration: "none" }}>
                        🏫 {classInfo.nama} ↗
                      </Link>
                    )}
                  </div>
                </div>
              </div>

              {/* Stat Badges */}
              <div style={{ display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap" }}>
                <div style={{
                  padding: "4px 9px",
                  borderRadius: "var(--radius-md)",
                  backgroundColor: "var(--bg-primary)",
                  border: "1px solid var(--border-color)",
                  textAlign: "center"
                }}>
                  <div style={{ fontSize: "0.62rem", color: "var(--text-muted)", fontWeight: "600", textTransform: "uppercase", display: "flex", alignItems: "center", gap: "3px", justifyContent: "center" }}>
                    <span>Nilai Akhir</span>
                    {!kelas.isNilaiAkhirGenerated && (
                      <span title="Masih disembunyikan dari siswa">🔒</span>
                    )}
                  </div>
                  <div style={{ fontSize: "0.95rem", fontWeight: "800", color: currentFocusStudent.finalScore >= (analyticsData?.kkmVal || 75) ? "var(--success)" : "var(--danger)" }}>
                    {formatScore(currentFocusStudent.finalScore)}
                  </div>
                </div>

                {focusPresensiStats.totalPertemuan > 0 && (
                  <div style={{
                    padding: "4px 9px",
                    borderRadius: "var(--radius-md)",
                    backgroundColor: "var(--bg-primary)",
                    border: "1px solid var(--border-color)",
                    textAlign: "center"
                  }}>
                    <div style={{ fontSize: "0.62rem", color: "var(--text-muted)", fontWeight: "600", textTransform: "uppercase" }}>Kehadiran</div>
                    <div style={{ fontSize: "0.95rem", fontWeight: "800", color: focusPresensiStats.pct >= 80 ? "var(--primary)" : "var(--danger)" }}>
                      {focusPresensiStats.pct}% <span style={{ fontSize: "0.7rem", fontWeight: "600", color: "var(--text-secondary)" }}>({focusPresensiStats.H}/{focusPresensiStats.totalPertemuan})</span>
                    </div>
                  </div>
                )}

                {kelas.skemaPenilaian?.enableBonusStars && (
                  <div style={{
                    padding: "4px 9px",
                    borderRadius: "var(--radius-md)",
                    backgroundColor: "rgba(245, 158, 11, 0.1)",
                    border: "1px solid rgba(245, 158, 11, 0.3)",
                    textAlign: "center"
                  }}>
                    <div style={{ fontSize: "0.62rem", color: "#d97706", fontWeight: "700", textTransform: "uppercase" }}>Keaktifan</div>
                    <div style={{ fontSize: "0.95rem", fontWeight: "800", color: "#d97706" }}>
                      ⭐ {getStudentTotalStars(currentFocusStudent)}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Catatan Siswa jika ada */}
            {currentFocusStudent.catatan && (
              <div style={{ marginTop: "8px", padding: "6px 10px", backgroundColor: "rgba(245, 158, 11, 0.08)", border: "1px solid rgba(245, 158, 11, 0.25)", borderRadius: "var(--radius-sm)", fontSize: "0.78rem", color: "var(--text-primary)", display: "flex", alignItems: "center", gap: "6px" }}>
                <span>📌</span>
                <div style={{ flex: 1 }}>
                  <strong style={{ color: "#d97706" }}>Catatan Guru:</strong> {currentFocusStudent.catatan}
                </div>
              </div>
            )}
          </div>
          {/* TAB 1: NILAI AKADEMIK */}
          {effectiveFocusTab === "nilai" && (
            <div>
              {kelas.kolomNilai.length === 0 ? (
                <div style={{ textAlign: "center", padding: "40px 20px", color: "var(--text-muted)", fontStyle: "italic" }}>
                  Belum ada komponen penilaian di kelas ini.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                  {(() => {
                    let globalInputIdx = 0;
                    const hiddenAspekIds = Array.isArray(kelas.skemaPenilaian?.hiddenAspek) ? kelas.skemaPenilaian.hiddenAspek : [];
                    return kelas.kolomNilai.map(col => {
                      const isColHidden = hiddenAspekIds.includes(col.id);
                      if (col.isGroup && col.subKolom?.length > 0) {
                        const groupCalc = getColScore(currentFocusStudent, col, temporaryScores);
                        return (
                          <div key={col.id} style={{ border: isColHidden ? "1px dashed rgba(239, 68, 68, 0.4)" : "1px solid var(--border-color)", borderRadius: "var(--radius-md)", overflow: "hidden", backgroundColor: "var(--bg-secondary)" }}>
                            <div style={{ padding: "8px 14px", backgroundColor: isColHidden ? "rgba(239, 68, 68, 0.06)" : "var(--bg-tertiary)", borderBottom: "1px solid var(--border-color)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "6px" }}>
                              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                                <span style={{ fontSize: "1rem" }}>📁</span>
                                <strong style={{ fontSize: "0.92rem", color: "var(--text-primary)" }}>{col.nama}</strong>
                                <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", backgroundColor: "var(--bg-primary)", padding: "1px 6px", borderRadius: "4px", border: "1px solid var(--border-color)" }}>
                                  Bobot: {col.bobot}% • {col.hitungMetode === "persentase" ? "Tertimbang" : "Rata-rata"}
                                </span>
                                {isColHidden && (
                                  <span style={{ fontSize: "0.66rem", fontWeight: "700", color: "#ef4444", backgroundColor: "rgba(239, 68, 68, 0.12)", border: "1px solid rgba(239, 68, 68, 0.3)", padding: "1px 7px", borderRadius: "999px" }}>
                                    🔒 Tersembunyi
                                  </span>
                                )}
                              </div>
                              {groupCalc.isFilled && (
                                <div style={{ fontSize: "0.85rem", fontWeight: "700", color: "var(--primary)" }}>
                                  Subtotal: {formatScore(groupCalc.score)}
                                </div>
                              )}
                            </div>
                            <div style={{ padding: "10px 14px", display: "flex", flexDirection: "column", gap: "8px" }}>
                              {col.subKolom.map(sub => {
                                const inputIdx = globalInputIdx++;
                                const cellKey = `${currentFocusStudent.nisn}-${sub.id}`;
                                const currentStatus = saveStatus[cellKey] || "idle";
                                const currentVal = temporaryScores[cellKey] !== undefined ? temporaryScores[cellKey] : (currentFocusStudent.nilai?.[sub.id] !== null && currentFocusStudent.nilai?.[sub.id] !== undefined ? currentFocusStudent.nilai[sub.id] : "");
                                const isSubUnlocked = !kelas.archived && !isLocked;

                                return (
                                  <div key={sub.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "6px 10px", backgroundColor: "var(--bg-primary)", borderRadius: "var(--radius-sm)", border: "1px solid var(--border-color)" }}>
                                    <div>
                                      <div style={{ fontWeight: "600", fontSize: "0.88rem", color: "var(--text-primary)" }}>{sub.nama}</div>
                                      {col.hitungMetode === "persentase" && sub.bobot !== undefined && (
                                        <div style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>Bobot komponen: {sub.bobot}%</div>
                                      )}
                                    </div>
                                    <div style={{ display: "flex", alignItems: "center", gap: "8px", position: "relative" }}>
                                      <input
                                        type="text"
                                        inputMode="numeric"
                                        pattern="[0-9]*"
                                        id={`focus-student-grade-${inputIdx}`}
                                        value={currentVal}
                                        disabled={!isSubUnlocked}
                                        placeholder="+"
                                        onChange={(e) => handleGradeChange(currentFocusStudent.nisn, sub.id, e.target.value)}
                                        onBlur={(e) => handleGradeBlur(currentFocusStudent.nisn, sub.id, e.target.value)}
                                        onWheel={(e) => e.target.blur()}
                                        onPaste={(e) => handleGradePaste(e, currentFocusStudent.nisn, sub.id)}
                                        onKeyDown={(e) => {
                                          if (e.key === "Enter") {
                                            e.preventDefault();
                                            handleGradeBlur(currentFocusStudent.nisn, sub.id, e.target.value);
                                            const next = document.getElementById(`focus-student-grade-${inputIdx + 1}`);
                                            if (next) {
                                              next.focus();
                                              next.select();
                                            }
                                          }
                                        }}
                                        className="form-input"
                                        style={{
                                          width: "75px",
                                          textAlign: "center",
                                          fontWeight: "700",
                                          fontSize: "1rem",
                                          padding: "6px 8px",
                                          borderRadius: "6px",
                                          border: currentStatus === "failed" ? "2px solid var(--danger)" : "1.5px solid var(--border-color)",
                                          backgroundColor: currentStatus === "saving" ? "rgba(59,130,246,0.06)" : "var(--bg-primary)"
                                        }}
                                      />
                                      {currentStatus === "saving" && (
                                        <span style={{ width: "6px", height: "6px", backgroundColor: "var(--primary)", borderRadius: "50%", display: "inline-block", animation: "pulse 0.6s infinite" }} title="Menyimpan..."></span>
                                      )}
                                      {currentStatus === "saved" && (
                                        <span style={{ width: "6px", height: "6px", backgroundColor: "var(--success)", borderRadius: "50%", display: "inline-block" }} title="Tersimpan!"></span>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => openGradeNoteModal(currentFocusStudent, sub)}
                                        title={currentFocusStudent.nilai?.[`${sub.id}_catatan`] ? `Catatan: ${currentFocusStudent.nilai[`${sub.id}_catatan`]}` : "Beri Catatan Nilai"}
                                        style={{
                                          background: currentFocusStudent.nilai?.[`${sub.id}_catatan`] ? "rgba(245, 158, 11, 0.15)" : "var(--bg-secondary)",
                                          border: currentFocusStudent.nilai?.[`${sub.id}_catatan`] ? "1.5px solid #f59e0b" : "1px solid var(--border-color)",
                                          borderRadius: "6px",
                                          padding: "5px 7px",
                                          cursor: "pointer",
                                          fontSize: "0.82rem",
                                          lineHeight: 1
                                        }}
                                      >
                                        💬
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      } else {
                        const inputIdx = globalInputIdx++;
                        const cellKey = `${currentFocusStudent.nisn}-${col.id}`;
                        const currentStatus = saveStatus[cellKey] || "idle";
                        const currentVal = temporaryScores[cellKey] !== undefined ? temporaryScores[cellKey] : (currentFocusStudent.nilai?.[col.id] !== null && currentFocusStudent.nilai?.[col.id] !== undefined ? currentFocusStudent.nilai[col.id] : "");
                        const isColUnlocked = !kelas.archived && !isLocked;

                        return (
                          <div key={col.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 14px", backgroundColor: isColHidden ? "rgba(239, 68, 68, 0.04)" : "var(--bg-secondary)", borderRadius: "var(--radius-md)", border: isColHidden ? "1px dashed rgba(239, 68, 68, 0.35)" : "1px solid var(--border-color)" }}>
                            <div>
                              <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                                <span style={{ fontWeight: "700", fontSize: "0.92rem", color: "var(--text-primary)" }}>{col.nama}</span>
                                {isColHidden && (
                                  <span style={{ fontSize: "0.66rem", fontWeight: "700", color: "#ef4444", backgroundColor: "rgba(239, 68, 68, 0.12)", border: "1px solid rgba(239, 68, 68, 0.3)", padding: "1px 7px", borderRadius: "999px" }}>
                                    🔒 Tersembunyi
                                  </span>
                                )}
                              </div>
                              <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>Bobot: {col.bobot}%</div>
                            </div>
                            <div style={{ display: "flex", alignItems: "center", gap: "8px", position: "relative" }}>
                              <input
                                type="text"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                id={`focus-student-grade-${inputIdx}`}
                                value={currentVal}
                                disabled={!isColUnlocked}
                                placeholder="+"
                                onChange={(e) => handleGradeChange(currentFocusStudent.nisn, col.id, e.target.value)}
                                onBlur={(e) => handleGradeBlur(currentFocusStudent.nisn, col.id, e.target.value)}
                                onWheel={(e) => e.target.blur()}
                                onPaste={(e) => handleGradePaste(e, currentFocusStudent.nisn, col.id)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    handleGradeBlur(currentFocusStudent.nisn, col.id, e.target.value);
                                    const next = document.getElementById(`focus-student-grade-${inputIdx + 1}`);
                                    if (next) {
                                      next.focus();
                                      next.select();
                                    }
                                  }
                                }}
                                className="form-input"
                                style={{
                                  width: "75px",
                                  textAlign: "center",
                                  fontWeight: "700",
                                  fontSize: "1rem",
                                  padding: "6px 8px",
                                  borderRadius: "6px",
                                  border: currentStatus === "failed" ? "2px solid var(--danger)" : "1.5px solid var(--border-color)",
                                  backgroundColor: currentStatus === "saving" ? "rgba(59,130,246,0.06)" : "var(--bg-primary)"
                                }}
                              />
                              {currentStatus === "saving" && (
                                <span style={{ width: "6px", height: "6px", backgroundColor: "var(--primary)", borderRadius: "50%", display: "inline-block", animation: "pulse 0.6s infinite" }} title="Menyimpan..."></span>
                              )}
                              {currentStatus === "saved" && (
                                <span style={{ width: "6px", height: "6px", backgroundColor: "var(--success)", borderRadius: "50%", display: "inline-block" }} title="Tersimpan!"></span>
                              )}
                              <button
                                type="button"
                                onClick={() => openGradeNoteModal(currentFocusStudent, col)}
                                title={currentFocusStudent.nilai?.[`${col.id}_catatan`] ? `Catatan: ${currentFocusStudent.nilai[`${col.id}_catatan`]}` : "Beri Catatan Nilai"}
                                style={{
                                  background: currentFocusStudent.nilai?.[`${col.id}_catatan`] ? "rgba(245, 158, 11, 0.15)" : "var(--bg-primary)",
                                  border: currentFocusStudent.nilai?.[`${col.id}_catatan`] ? "1.5px solid #f59e0b" : "1px solid var(--border-color)",
                                  borderRadius: "6px",
                                  padding: "5px 7px",
                                  cursor: "pointer",
                                  fontSize: "0.82rem",
                                  lineHeight: 1
                                }}
                              >
                                💬
                              </button>
                            </div>
                          </div>
                        );
                      }
                    });
                  })()}

                  {/* Keaktifan Star Control jika diaktifkan */}
                  {kelas.skemaPenilaian?.enableBonusStars && (
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 14px", backgroundColor: "rgba(245, 158, 11, 0.05)", borderRadius: "var(--radius-md)", border: "1px dashed rgba(245, 158, 11, 0.3)" }}>
                      <div>
                        <div style={{ fontWeight: "700", fontSize: "0.9rem", color: "#d97706" }}>⭐ Bonus Keaktifan Siswa</div>
                        <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                          {kelas.skemaPenilaian?.bonusStarsAddToFinal !== false
                            ? `1 Bintang (⭐) bernilai +${getBonusStarWeight(kelas.skemaPenilaian)} poin nilai akhir`
                            : "Rekap keaktifan saja (tidak menambah nilai akhir)"}
                        </div>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        {getStudentTotalStars(currentFocusStudent) > 0 && (
                          <button
                            type="button"
                            disabled={kelas.archived || isLocked}
                            onClick={() => handleQuickRemoveStar(currentFocusStudent)}
                            className="btn btn-secondary"
                            style={{ padding: "4px 10px", fontSize: "0.85rem", fontWeight: "bold", color: "#dc2626" }}
                            title="Kurangi 1 Bintang"
                          >
                            - 1 ⭐
                          </button>
                        )}
                        <span style={{ fontWeight: "800", fontSize: "1rem", color: "#d97706", minWidth: "40px", textAlign: "center" }}>
                          {getStudentTotalStars(currentFocusStudent)}
                        </span>
                        <button
                          type="button"
                          disabled={kelas.archived || isLocked}
                          onClick={() => handleQuickAddStar(currentFocusStudent)}
                          className="btn btn-primary"
                          style={{ padding: "4px 10px", fontSize: "0.85rem", fontWeight: "bold" }}
                          title="Tambah 1 Bintang"
                        >
                          + 1 ⭐
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: REMEDIAL & PENGAYAAN MULTI-KOMPONEN */}
          {effectiveFocusTab === "remedial" && (() => {
            const { kkm, remedialPolicy, effectiveMaxCap } = getRemedialConfig(kelas.skemaPenilaian);
            const policyLabel = REMEDIAL_POLICY_LABELS[remedialPolicy] || "Maksimal Nilai KKM";
            const assessmentCols = flatGradeComponents.filter(c => !c.isPresensi);
            const isUnlocked = !kelas.archived && !isLocked;

            if (assessmentCols.length === 0) {
              return (
                <div style={{ textAlign: "center", padding: "40px 20px", color: "var(--text-muted)", fontStyle: "italic" }}>
                  Belum ada komponen asesmen di kelas ini.
                </div>
              );
            }

            return (
              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <div style={{ padding: "10px 14px", borderRadius: "var(--radius-md)", backgroundColor: "rgba(139, 92, 246, 0.08)", border: "1px solid rgba(139, 92, 246, 0.25)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", fontSize: "0.78rem" }}>
                  <span style={{ color: "var(--text-primary)", fontWeight: "600" }}>
                    ✨ Input tes perbaikan sekaligus untuk <strong>{maskName(currentFocusStudent.nama)}</strong>
                  </span>
                  <span style={{ color: "var(--text-secondary)", fontWeight: "600" }}>
                    KKM: <strong>{kkm}</strong> • {policyLabel} • Maks: <strong>{effectiveMaxCap}</strong>
                  </span>
                </div>

                {assessmentCols.map((comp, idx) => {
                  const cellKey = `${currentFocusStudent.nisn}-${comp.id}`;
                  const remSaveKey = `rem-${cellKey}`;
                  const currentStatus = saveStatus[remSaveKey] || "idle";
                  const { originalGrade, isBlank, activeRemedial } = getCellOriginalGrade(currentFocusStudent, comp.id);
                  const isPengayaan = !isBlank && originalGrade >= kkm;
                  const inputVal =
                    !isBlank && temporaryRemedialScores[cellKey] !== undefined
                      ? temporaryRemedialScores[cellKey]
                      : !isBlank && activeRemedial?.nilaiTes !== undefined
                        ? activeRemedial.nilaiTes
                        : "";
                  const hasInput = !isBlank && inputVal !== "" && inputVal !== null && !isNaN(Number(inputVal));
                  const preview = hasInput
                    ? computeRemedialOrPengayaanFinal({
                        nilaiAwal: originalGrade,
                        tesInput: inputVal,
                        kkm,
                        remedialPolicy,
                        effectiveMaxCap,
                      })
                    : null;

                  return (
                    <div
                      key={comp.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: "10px",
                        padding: "10px 14px",
                        backgroundColor: "var(--bg-secondary)",
                        borderRadius: "var(--radius-md)",
                        opacity: isBlank ? 0.72 : 1,
                        border: activeRemedial && !isBlank
                          ? "1.5px solid rgba(16, 185, 129, 0.4)"
                          : "1px solid var(--border-color)",
                      }}
                    >
                      <div style={{ minWidth: "160px", flex: 1 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                          <span style={{ fontWeight: "700", fontSize: "0.9rem", color: "var(--text-primary)" }}>
                            {comp.fullName}
                          </span>
                          <span
                            style={{
                              fontSize: "0.68rem",
                              fontWeight: "700",
                              padding: "1px 7px",
                              borderRadius: "999px",
                              backgroundColor: isBlank
                                ? "rgba(148, 163, 184, 0.18)"
                                : isPengayaan
                                  ? "rgba(16, 185, 129, 0.14)"
                                  : "rgba(239, 68, 68, 0.14)",
                              color: isBlank
                                ? "var(--text-muted)"
                                : isPengayaan
                                  ? "#10b981"
                                  : "#ef4444",
                            }}
                          >
                            {isBlank ? "Kosong" : isPengayaan ? "Pengayaan" : "Remedial"}
                          </span>
                        </div>
                        <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: "2px" }}>
                          Nilai Murni:{" "}
                          <strong style={{ color: isBlank ? "var(--text-muted)" : isPengayaan ? "#10b981" : "#ef4444" }}>
                            {isBlank ? "Kosong (Belum Diisi)" : originalGrade}
                          </strong>
                          {preview && (
                            <span style={{ marginLeft: "8px", color: preview.finalVal >= kkm ? "#10b981" : "#ef4444", fontWeight: "700" }}>
                              → Akhir: {preview.finalVal}
                            </span>
                          )}
                        </div>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          size={4}
                          maxLength={3}
                          id={`focus-student-remedial-${idx}`}
                          value={inputVal}
                          disabled={!isUnlocked || isBlank}
                          placeholder={isBlank ? "-" : "+"}
                          title={isBlank ? "Isi nilai murni terlebih dahulu di tab Nilai Akademik" : (isPengayaan ? "Ketik nilai tes pengayaan" : "Ketik nilai tes remedial")}
                          onChange={(e) => handleRemedialGradeChange(currentFocusStudent.nisn, comp.id, e.target.value)}
                          onBlur={(e) => handleRemedialGradeBlur(currentFocusStudent.nisn, comp.id, e.target.value)}
                          onWheel={(e) => e.target.blur()}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleRemedialGradeBlur(currentFocusStudent.nisn, comp.id, e.target.value);
                              const next = document.getElementById(`focus-student-remedial-${idx + 1}`);
                              if (next) {
                                next.focus();
                                next.select();
                              }
                            }
                          }}
                          className="form-input"
                          style={{
                            width: "75px",
                            textAlign: "center",
                            fontWeight: "700",
                            fontSize: "0.95rem",
                            padding: "6px 8px",
                            borderRadius: "6px",
                            cursor: (!isUnlocked || isBlank) ? "not-allowed" : "text",
                            border: currentStatus === "failed" ? "2px solid var(--danger)" : currentStatus === "saved" ? "2px solid var(--success)" : "1.5px solid var(--border-color)",
                            backgroundColor: isBlank ? "var(--bg-tertiary)" : currentStatus === "saving" ? "rgba(139, 92, 246, 0.08)" : "var(--bg-primary)",
                          }}
                        />
                        {currentStatus === "saving" && (
                          <span style={{ width: "6px", height: "6px", backgroundColor: "#8b5cf6", borderRadius: "50%", display: "inline-block", animation: "pulse 0.6s infinite" }} title="Menyimpan..." />
                        )}
                        {currentStatus === "saved" && (
                          <span style={{ width: "6px", height: "6px", backgroundColor: "var(--success)", borderRadius: "50%", display: "inline-block" }} title="Tersimpan!" />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}

          {/* TAB 3: PRESENSI KEHADIRAN */}
          {effectiveFocusTab === "presensi" && (
            <div>
              {(!kelas.skemaPenilaian?.pertemuan || kelas.skemaPenilaian.pertemuan.length === 0) ? (
                <div style={{ textAlign: "center", padding: "40px 20px", color: "var(--text-muted)", fontStyle: "italic" }}>
                  Belum ada data pertemuan presensi di kelas ini.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                  {/* Presensi Quick Bulk & Stat Bar */}
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", padding: "10px 14px", backgroundColor: "var(--bg-secondary)", borderRadius: "var(--radius-md)", border: "1px solid var(--border-color)" }}>
                    <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
                      <span style={{ fontSize: "0.78rem", fontWeight: "700", color: "#10b981", backgroundColor: "rgba(16, 185, 129, 0.1)", padding: "2px 8px", borderRadius: "12px", border: "1px solid rgba(16, 185, 129, 0.25)" }}>
                        Hadir: {focusPresensiStats.H}
                      </span>
                      <span style={{ fontSize: "0.78rem", fontWeight: "700", color: "#f59e0b", backgroundColor: "rgba(245, 158, 11, 0.1)", padding: "2px 8px", borderRadius: "12px", border: "1px solid rgba(245, 158, 11, 0.25)" }}>
                        Izin: {focusPresensiStats.I}
                      </span>
                      <span style={{ fontSize: "0.78rem", fontWeight: "700", color: "#3b82f6", backgroundColor: "rgba(59, 130, 246, 0.1)", padding: "2px 8px", borderRadius: "12px", border: "1px solid rgba(59, 130, 246, 0.25)" }}>
                        Sakit: {focusPresensiStats.S}
                      </span>
                      <span style={{ fontSize: "0.78rem", fontWeight: "700", color: "#ef4444", backgroundColor: "rgba(239, 68, 68, 0.1)", padding: "2px 8px", borderRadius: "12px", border: "1px solid rgba(239, 68, 68, 0.25)" }}>
                        Alpha: {focusPresensiStats.A}
                      </span>
                      {focusPresensiStats.D > 0 && (
                        <span style={{ fontSize: "0.78rem", fontWeight: "700", color: "#8b5cf6", backgroundColor: "rgba(139, 92, 246, 0.1)", padding: "2px 8px", borderRadius: "12px", border: "1px solid rgba(139, 92, 246, 0.25)" }}>
                          Disp: {focusPresensiStats.D}
                        </span>
                      )}
                    </div>

                    {!kelas.archived && !isLocked && (
                      <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                        <button
                          type="button"
                          onClick={() => {
                            triggerConfirm(
                              `Terapkan status Hadir (H) untuk semua pertemuan (${kelas.skemaPenilaian.pertemuan.length} pertemuan) pada siswa ${maskName(currentFocusStudent.nama)}?`,
                              () => {
                                const ids = kelas.skemaPenilaian.pertemuan.map(p => p.id);
                                if (handleApplyBulkPresensi) {
                                  handleApplyBulkPresensi(currentFocusStudent.nisn, ids, "H");
                                } else {
                                  ids.forEach(pId => handleApplyPresensi(currentFocusStudent.nisn, pId, "H"));
                                }
                              },
                              { title: "Set Semua Hadir", confirmText: "Ya, Terapkan" }
                            );
                          }}
                          className="btn btn-secondary"
                          style={{ padding: "4px 8px", fontSize: "0.78rem", fontWeight: "600", borderRadius: "6px" }}
                          title="Set semua pertemuan menjadi Hadir"
                        >
                          ✓ Semua Hadir
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const emptyMeetings = kelas.skemaPenilaian.pertemuan.filter(p => !currentFocusStudent.nilai?.[`_presensi_${p.id}`]);
                            if (emptyMeetings.length === 0) {
                              triggerAlert("Semua pertemuan sudah memiliki catatan kehadiran.", null, { title: "Presensi Lengkap" });
                              return;
                            }
                            triggerConfirm(
                              `Isi ${emptyMeetings.length} pertemuan yang masih kosong dengan Hadir (H) untuk ${maskName(currentFocusStudent.nama)}?`,
                              () => {
                                const ids = emptyMeetings.map(p => p.id);
                                if (handleApplyBulkPresensi) {
                                  handleApplyBulkPresensi(currentFocusStudent.nisn, ids, "H");
                                } else {
                                  ids.forEach(pId => handleApplyPresensi(currentFocusStudent.nisn, pId, "H"));
                                }
                              },
                              { title: "Isi Yang Kosong", confirmText: "Ya, Terapkan" }
                            );
                          }}
                          className="btn btn-secondary"
                          style={{ padding: "4px 8px", fontSize: "0.78rem", fontWeight: "600", borderRadius: "6px" }}
                          title="Hanya isi pertemuan yang masih kosong menjadi Hadir"
                        >
                          ⚡ Yang Kosong Hadir
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Daftar Pertemuan */}
                  {([...kelas.skemaPenilaian.pertemuan].sort((a, b) => new Date(a.tanggal) - new Date(b.tanggal))).map(p => {
                    const val = currentFocusStudent.nilai?.[`_presensi_${p.id}`] || "";
                    const isUnlocked = !kelas.archived && !isLocked;

                    return (
                      <div key={p.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 14px", backgroundColor: "var(--bg-secondary)", borderRadius: "var(--radius-md)", border: "1px solid var(--border-color)", flexWrap: "wrap", gap: "10px" }}>
                        <div style={{ flex: "1 1 200px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                            <strong style={{ fontSize: "0.92rem", color: "var(--text-primary)" }}>{p.nama}</strong>
                            <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>({p.tanggal})</span>
                          </div>
                          {p.materi && (
                            <div style={{ fontSize: "0.78rem", color: "var(--text-secondary)", marginTop: "2px" }}>
                              <strong>Materi:</strong> {p.materi}
                            </div>
                          )}
                          {p.kegiatan && !p.materi && (
                            <div style={{ fontSize: "0.78rem", color: "var(--text-muted)", marginTop: "2px", fontStyle: "italic" }}>
                              {p.kegiatan}
                            </div>
                          )}
                        </div>

                        {/* Quick Attendance Selector Pills */}
                        <div style={{ display: "flex", alignItems: "center", gap: "5px" }}>
                          {[
                            { key: "H", label: "H", name: "Hadir", bg: "#10b981", activeColor: "#ffffff" },
                            { key: "I", label: "I", name: "Izin", bg: "#f59e0b", activeColor: "#ffffff" },
                            { key: "S", label: "S", name: "Sakit", bg: "#3b82f6", activeColor: "#ffffff" },
                            { key: "A", label: "A", name: "Alpha", bg: "#ef4444", activeColor: "#ffffff" },
                            { key: "D", label: "D", name: "Disp", bg: "#8b5cf6", activeColor: "#ffffff" },
                            { key: "", label: "✕", name: "Kosongkan", bg: "var(--bg-tertiary)", activeColor: "var(--text-primary)" }
                          ].map(opt => {
                            const isSelected = val === opt.key;
                            return (
                              <button
                                key={opt.key || "clear"}
                                type="button"
                                disabled={!isUnlocked}
                                onClick={() => handleApplyPresensi(currentFocusStudent.nisn, p.id, opt.key)}
                                style={{
                                  width: "32px",
                                  height: "32px",
                                  borderRadius: "8px",
                                  fontWeight: "800",
                                  fontSize: "0.82rem",
                                  cursor: !isUnlocked ? "not-allowed" : "pointer",
                                  border: isSelected ? `2px solid ${opt.bg}` : "1px solid var(--border-color)",
                                  backgroundColor: isSelected ? opt.bg : "var(--bg-primary)",
                                  color: isSelected ? opt.activeColor : "var(--text-secondary)",
                                  boxShadow: isSelected ? "0 2px 6px rgba(0,0,0,0.2)" : "none",
                                  transition: "all 0.12s ease",
                                  opacity: !isUnlocked ? 0.5 : 1
                                }}
                                title={`Set ${opt.name}`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Modal: Petunjuk & Tombol Tutup */}
        <div
          className={`focus-student-footer ${!returnToColumn ? "focus-student-footer-empty" : ""}`}
          style={{
            padding: "10px 18px",
            borderTop: "1px solid var(--border-color)",
            backgroundColor: "var(--bg-tertiary)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "8px",
            flexShrink: 0
          }}
        >
          <div className="hide-on-mobile" style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
            💡 <strong>Shortcut:</strong> [← / →] Ganti siswa • [Enter] Komponen berikutnya • [Esc] Tutup
          </div>
          <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
            {returnToColumn && (
              <button
                type="button"
                onClick={() => {
                  const col = returnToColumn;
                  setFocusStudent(null);
                  setReturnToColumn(null);
                  setFocusColumn(col);
                }}
                className="btn btn-primary"
                style={{ padding: "6px 14px", fontSize: "0.85rem", fontWeight: "700", display: "inline-flex", alignItems: "center", gap: "5px" }}
              >
                ◀ Selesai &amp; Kembali ke Kolom
              </button>
            )}
            <button
              type="button"
              onClick={() => { setFocusStudent(null); setReturnToColumn(null); }}
              className="btn btn-secondary focus-student-footer-close"
              style={{ padding: "6px 18px", fontSize: "0.85rem", fontWeight: "600" }}
            >
              Tutup
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
