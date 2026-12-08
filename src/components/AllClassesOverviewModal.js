"use client";

import React, { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { computeAllClassesOverview } from "@/lib/kelasOverview";
import { usePrivacyMask } from "@/components/PrivacyMaskContext";

const emptySubscribe = () => () => {};

const SEVERITY_STYLES = {
  danger: {
    bg: "rgba(239, 68, 68, 0.07)",
    border: "rgba(239, 68, 68, 0.28)",
    accent: "var(--danger)",
  },
  warning: {
    bg: "rgba(245, 158, 11, 0.07)",
    border: "rgba(245, 158, 11, 0.28)",
    accent: "#d97706",
  },
  success: {
    bg: "rgba(16, 185, 129, 0.07)",
    border: "rgba(16, 185, 129, 0.28)",
    accent: "#10b981",
  },
  info: {
    bg: "rgba(59, 130, 246, 0.07)",
    border: "rgba(59, 130, 246, 0.28)",
    accent: "var(--primary)",
  },
};

function StudentRankList({ title, subtitle, students, variant, maskName, onNavigate }) {
  const isTop = variant === "top";
  const accentColor = isTop ? "#10b981" : "#ef4444";
  const accentBg = isTop ? "rgba(16, 185, 129, 0.1)" : "rgba(239, 68, 68, 0.1)";
  const accentBorder = isTop ? "rgba(16, 185, 129, 0.28)" : "rgba(239, 68, 68, 0.28)";

  const getRankBadgeStyle = (idx) => {
    if (isTop) {
      if (idx === 0) return { bg: "rgba(245, 158, 11, 0.18)", color: "#d97706", border: "rgba(245, 158, 11, 0.4)" };
      if (idx === 1) return { bg: "rgba(148, 163, 184, 0.2)", color: "var(--text-primary)", border: "rgba(148, 163, 184, 0.4)" };
      if (idx === 2) return { bg: "rgba(180, 83, 9, 0.16)", color: "#b45309", border: "rgba(180, 83, 9, 0.35)" };
      return { bg: accentBg, color: accentColor, border: accentBorder };
    }
    return { bg: accentBg, color: accentColor, border: accentBorder };
  };

  return (
    <div className="ov-panel">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px" }}>
        <div>
          <h4 style={{ margin: 0, fontSize: "0.92rem", fontWeight: 800, color: "var(--text-primary)" }}>
            {title}
          </h4>
          <p style={{ margin: "2px 0 0 0", fontSize: "0.74rem", color: "var(--text-muted)" }}>
            {subtitle}
          </p>
        </div>
        <span
          style={{
            fontSize: "0.68rem",
            fontWeight: 700,
            padding: "3px 8px",
            borderRadius: "9999px",
            backgroundColor: accentBg,
            color: accentColor,
            border: `1px solid ${accentBorder}`,
            whiteSpace: "nowrap",
          }}
        >
          {students.length} siswa
        </span>
      </div>

      {students.length === 0 ? (
        <div style={{ padding: "18px 12px", textAlign: "center", fontSize: "0.8rem", color: "var(--text-muted)", backgroundColor: "var(--bg-primary)", borderRadius: "10px", border: "1px dashed var(--border-color)" }}>
          Belum ada siswa dengan nilai terisi.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "7px" }}>
          {students.map((s, idx) => {
            const rankStyle = getRankBadgeStyle(idx);
            return (
              <Link
                key={`${variant}-${s.kelasId}-${s.nisn}-${idx}`}
                href={`/guru/kelas/${s.kelasId}`}
                onClick={onNavigate}
                className="ov-student-row"
              >
                <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0, flex: 1 }}>
                  <span
                    style={{
                      width: "26px",
                      height: "26px",
                      borderRadius: "8px",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: "0.74rem",
                      fontWeight: 800,
                      backgroundColor: rankStyle.bg,
                      color: rankStyle.color,
                      border: `1px solid ${rankStyle.border}`,
                      flexShrink: 0,
                    }}
                  >
                    #{idx + 1}
                  </span>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontSize: "0.84rem",
                        fontWeight: 700,
                        color: "var(--text-primary)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {maskName(s.nama)}
                    </div>
                    <div
                      style={{
                        fontSize: "0.71rem",
                        color: "var(--text-muted)",
                        display: "flex",
                        alignItems: "center",
                        gap: "5px",
                        flexWrap: "wrap",
                        marginTop: "2px",
                      }}
                    >
                      <span style={{ fontWeight: 700, color: "var(--primary)" }}>{s.kelasNama}</span>
                      <span>• {s.mataPelajaran}</span>
                      {!s.isComplete && (
                        <span
                          style={{
                            fontSize: "0.65rem",
                            padding: "0px 5px",
                            borderRadius: "4px",
                            backgroundColor: "rgba(245, 158, 11, 0.12)",
                            color: "#d97706",
                            fontWeight: 700,
                          }}
                          title="Nilai belum terisi pada semua komponen"
                        >
                          {s.filledComponents}/{s.totalComponents} komp
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
                  <div style={{ textAlign: "right" }}>
                    <div
                      style={{
                        fontSize: "0.95rem",
                        fontWeight: 900,
                        color: s.belowKkm ? "var(--danger)" : "#10b981",
                        lineHeight: 1.1,
                      }}
                    >
                      {s.finalScore}
                    </div>
                    <div style={{ fontSize: "0.65rem", color: "var(--text-muted)", fontWeight: 600 }}>
                      {s.predikat} • KKM {s.kkm}
                    </div>
                  </div>
                  <span style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>↗</span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function AllClassesOverviewModal({
  isOpen,
  onClose,
  classesData,
  loading,
  error,
  onRefresh,
}) {
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const { maskName } = usePrivacyMask();

  const [activeTab, setActiveTab] = useState("insight"); // 'insight' | 'comparison'
  const [filterTahun, setFilterTahun] = useState("Semua");
  const [filterSemester, setFilterSemester] = useState("Semua");
  const [filterMapel, setFilterMapel] = useState("Semua");
  const [sortBy, setSortBy] = useState("nama");

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  const overview = useMemo(
    () =>
      computeAllClassesOverview(classesData || [], {
        tahunAjaran: filterTahun,
        semester: filterSemester,
        mataPelajaran: filterMapel,
      }),
    [classesData, filterTahun, filterSemester, filterMapel]
  );

  const { filterOptions, summary, top5Students, bottom5Students, subjectBreakdown, insights, classSummaries } = overview;

  const sortedClasses = useMemo(() => {
    const list = [...classSummaries];
    if (sortBy === "avg-desc") {
      list.sort((a, b) => (b.avgScore ?? -1) - (a.avgScore ?? -1));
    } else if (sortBy === "avg-asc") {
      list.sort((a, b) => (a.avgScore ?? 999) - (b.avgScore ?? 999));
    } else if (sortBy === "pass-asc") {
      list.sort((a, b) => (a.passRate ?? 999) - (b.passRate ?? 999));
    } else if (sortBy === "students-desc") {
      list.sort((a, b) => b.studentCount - a.studentCount);
    } else if (sortBy === "fill-asc") {
      list.sort((a, b) => a.fillRate - b.fillRate);
    } else if (sortBy === "att-desc") {
      list.sort((a, b) => (b.attendanceRate ?? -1) - (a.attendanceRate ?? -1));
    } else {
      list.sort((a, b) => (a.nama || "").localeCompare(b.nama || ""));
    }
    return list;
  }, [classSummaries, sortBy]);

  const hasActiveFilter =
    filterTahun !== "Semua" || filterSemester !== "Semua" || filterMapel !== "Semua";

  const totalDistCount =
    summary.gradeDist.A + summary.gradeDist.B + summary.gradeDist.C + summary.gradeDist.D;

  const totalAttCount =
    summary.attCounts.H +
    summary.attCounts.I +
    summary.attCounts.S +
    summary.attCounts.A +
    summary.attCounts.D;

  if (!isOpen || !mounted) return null;

  const content = (
    <div
      className="modal-backdrop animate-fade-in ov-backdrop"
      onClick={onClose}
    >
      <style>{`
        .ov-backdrop {
          position: fixed;
          inset: 0;
          background-color: rgba(0, 0, 0, 0.56);
          backdrop-filter: blur(5px);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 99990;
          padding: 16px;
        }
        .ov-modal {
          width: 100%;
          max-width: 1040px;
          max-height: 92dvh;
          display: flex;
          flex-direction: column;
          overflow: hidden;
          background: var(--bg-primary);
          border-radius: 16px;
          padding: 0;
          border: 1px solid var(--border-focus);
          box-shadow: 0 24px 56px rgba(0, 0, 0, 0.28);
        }
        .ov-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          padding: 16px 20px;
          border-bottom: 1px solid var(--border-color);
          background: var(--bg-secondary);
          flex-shrink: 0;
        }
        .ov-body {
          flex: 1;
          min-height: 0;
          overflow-y: auto;
          padding: 18px 20px;
          display: flex;
          flex-direction: column;
          gap: 16px;
        }
        .ov-controls {
          display: flex;
          justify-content: space-between;
          align-items: center;
          flex-wrap: wrap;
          gap: 10px;
          padding: 10px 12px;
          background-color: var(--bg-secondary);
          border-radius: 12px;
          border: 1px solid var(--border-color);
        }
        .ov-tabs {
          display: flex;
          gap: 6px;
          flex-wrap: wrap;
        }
        .ov-filters {
          display: flex;
          gap: 8px;
          align-items: center;
          flex-wrap: wrap;
        }
        .ov-kpi-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 10px;
        }
        .ov-kpi-card {
          padding: 13px 14px;
          border-radius: 12px;
          background-color: var(--bg-secondary);
          border: 1px solid var(--border-color);
          display: flex;
          flex-direction: column;
          gap: 3px;
          min-width: 0;
        }
        .ov-two-col {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 12px;
        }
        .ov-panel {
          padding: 14px 16px;
          border-radius: 12px;
          background-color: var(--bg-secondary);
          border: 1px solid var(--border-color);
          display: flex;
          flex-direction: column;
          gap: 12px;
          min-width: 0;
        }
        .ov-student-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          padding: 9px 11px;
          border-radius: 10px;
          background-color: var(--bg-primary);
          border: 1px solid var(--border-color);
          text-decoration: none;
          transition: border-color 0.15s ease, transform 0.15s ease;
        }
        .ov-student-row:hover {
          border-color: var(--primary);
          transform: translateY(-1px);
        }
        .ov-insights-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 10px;
        }
        .ov-desktop-table {
          display: block;
        }
        .ov-mobile-cards {
          display: none;
        }
        @media (max-width: 767px) {
          .ov-backdrop {
            padding: 8px;
          }
          .ov-modal {
            max-height: 94dvh;
            border-radius: 14px;
          }
          .ov-header {
            padding: 12px 14px;
            align-items: flex-start;
          }
          .ov-body {
            padding: 12px 14px;
            gap: 14px;
          }
          .ov-controls {
            flex-direction: column;
            align-items: stretch;
            padding: 10px;
          }
          .ov-tabs {
            display: grid;
            grid-template-columns: 1fr 1fr;
            width: 100%;
          }
          .ov-tabs button {
            justify-content: center;
            text-align: center;
          }
          .ov-filters {
            display: grid;
            grid-template-columns: 1fr 1fr;
            width: 100%;
          }
          .ov-filters select {
            width: 100% !important;
            max-width: none !important;
          }
          .ov-kpi-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 8px;
          }
          .ov-kpi-card {
            padding: 11px 12px;
          }
          .ov-two-col {
            grid-template-columns: 1fr;
          }
          .ov-insights-grid {
            grid-template-columns: 1fr;
          }
          .ov-panel {
            padding: 12px;
          }
          .ov-desktop-table {
            display: none;
          }
          .ov-mobile-cards {
            display: flex;
            flex-direction: column;
            gap: 10px;
          }
        }
      `}</style>

      <div className="glass-card ov-modal" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="ov-header">
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <h3 style={{ margin: 0, fontSize: "clamp(1rem, 3vw, 1.25rem)", fontWeight: 800 }}>
                📊 Overview &amp; Insight Keseluruhan Kelas
              </h3>
              {!loading && (
                <span
                  className="badge"
                  style={{
                    fontSize: "0.66rem",
                    padding: "2px 8px",
                    backgroundColor: "rgba(16, 185, 129, 0.12)",
                    color: "#10b981",
                    border: "1px solid rgba(16, 185, 129, 0.25)",
                  }}
                >
                  {summary.totalActiveAll} Aktif{summary.archivedCount > 0 ? ` • ${summary.archivedCount} Arsip` : ""}
                </span>
              )}
            </div>
            <p style={{ margin: "3px 0 0 0", fontSize: "0.78rem", color: "var(--text-muted)" }}>
              Ringkasan statistik nilai, ketuntasan, kehadiran, peringkat siswa, dan insight otomatis seluruh kelas.
            </p>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="btn btn-secondary"
              style={{
                padding: "6px 10px",
                fontSize: "0.78rem",
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
                opacity: loading ? 0.6 : 1,
              }}
              title="Muat ulang statistik terbaru dari server"
            >
              <span>🔄</span>
              <span className="hide-on-mobile">{loading ? "Memuat..." : "Segarkan"}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              style={{
                background: "var(--bg-tertiary)",
                border: "1px solid var(--border-color)",
                borderRadius: "8px",
                width: "34px",
                height: "34px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                color: "var(--text-secondary)",
                fontSize: "1rem",
              }}
              aria-label="Tutup Overview"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="ov-body">
          {loading ? (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "56px 20px", gap: "14px", textAlign: "center" }}>
              <span
                className="spinner"
                style={{
                  width: "36px",
                  height: "36px",
                  border: "3px solid rgba(59, 130, 246, 0.2)",
                  borderTopColor: "var(--primary)",
                  borderRadius: "50%",
                  display: "inline-block",
                  animation: "spin 0.8s linear infinite",
                }}
              />
              <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "var(--text-primary)" }}>
                Menghitung statistik &amp; insight keseluruhan kelas...
              </div>
              <div style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
                Menganalisis nilai, KKM, presensi, peringkat siswa, dan kelengkapan data.
              </div>
            </div>
          ) : error ? (
            <div
              style={{
                padding: "24px",
                borderRadius: "12px",
                backgroundColor: "rgba(239, 68, 68, 0.08)",
                border: "1px solid rgba(239, 68, 68, 0.25)",
                textAlign: "center",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: "10px",
              }}
            >
              <div style={{ fontSize: "1.6rem" }}>⚠️</div>
              <div style={{ fontWeight: 700, color: "var(--danger)" }}>{error}</div>
              <button type="button" onClick={onRefresh} className="btn btn-primary" style={{ padding: "7px 14px", fontSize: "0.84rem" }}>
                🔄 Coba Lagi
              </button>
            </div>
          ) : (
            <>
              {/* Filter Bar + Tab Switcher */}
              <div className="ov-controls">
                <div className="ov-tabs">
                  <button
                    type="button"
                    onClick={() => setActiveTab("insight")}
                    className={activeTab === "insight" ? "btn btn-primary" : "btn btn-secondary"}
                    style={{ padding: "6px 12px", fontSize: "0.8rem", fontWeight: 700 }}
                  >
                    ✨ Ringkasan &amp; Insight
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("comparison")}
                    className={activeTab === "comparison" ? "btn btn-primary" : "btn btn-secondary"}
                    style={{ padding: "6px 12px", fontSize: "0.8rem", fontWeight: 700 }}
                  >
                    📋 Perbandingan ({classSummaries.length})
                  </button>
                </div>

                <div className="ov-filters">
                  <select
                    className="form-input"
                    value={filterTahun}
                    onChange={(e) => setFilterTahun(e.target.value)}
                    aria-label="Filter Tahun Ajaran"
                    style={{ padding: "6px 10px", fontSize: "0.78rem", width: "auto", minWidth: "105px" }}
                  >
                    {filterOptions.tahunAjaran.map((ta) => (
                      <option key={ta} value={ta}>
                        {ta === "Semua" ? "Semua TA" : ta}
                      </option>
                    ))}
                  </select>
                  <select
                    className="form-input"
                    value={filterSemester}
                    onChange={(e) => setFilterSemester(e.target.value)}
                    aria-label="Filter Semester"
                    style={{ padding: "6px 10px", fontSize: "0.78rem", width: "auto", minWidth: "105px" }}
                  >
                    {filterOptions.semester.map((sem) => (
                      <option key={sem} value={sem}>
                        {sem === "Semua" ? "Semua Smt" : sem}
                      </option>
                    ))}
                  </select>
                  <select
                    className="form-input"
                    value={filterMapel}
                    onChange={(e) => setFilterMapel(e.target.value)}
                    aria-label="Filter Mata Pelajaran"
                    style={{ padding: "6px 10px", fontSize: "0.78rem", width: "auto", maxWidth: "160px" }}
                  >
                    {filterOptions.mataPelajaran.map((mp) => (
                      <option key={mp} value={mp}>
                        {mp === "Semua" ? "Semua Mapel" : mp}
                      </option>
                    ))}
                  </select>
                  {hasActiveFilter && (
                    <button
                      type="button"
                      onClick={() => {
                        setFilterTahun("Semua");
                        setFilterSemester("Semua");
                        setFilterMapel("Semua");
                      }}
                      className="btn btn-secondary"
                      style={{ padding: "6px 10px", fontSize: "0.75rem" }}
                    >
                      Reset Filter
                    </button>
                  )}
                </div>
              </div>

              {classSummaries.length === 0 ? (
                <div style={{ padding: "40px 20px", textAlign: "center", backgroundColor: "var(--bg-secondary)", borderRadius: "12px", border: "1px dashed var(--border-color)", color: "var(--text-muted)" }}>
                  Tidak ada kelas aktif yang cocok dengan filter yang dipilih.
                </div>
              ) : activeTab === "insight" ? (
                <>
                  {/* 8 Balanced KPI Stat Cards (4x2 PC, 2x4 Mobile) */}
                  <div className="ov-kpi-grid">
                    <div className="ov-kpi-card">
                      <span style={{ fontSize: "0.7rem", fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase" }}>Total Kelas</span>
                      <span style={{ fontSize: "1.55rem", fontWeight: 900, color: "var(--primary)", lineHeight: 1.15 }}>
                        {summary.totalClasses}
                      </span>
                      <span style={{ fontSize: "0.72rem", color: "var(--text-secondary)" }}>
                        {summary.uniqueSubjectsCount} mapel • {summary.totalComponentsCount} komp.
                      </span>
                    </div>

                    <div className="ov-kpi-card">
                      <span style={{ fontSize: "0.7rem", fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase" }}>Total Siswa</span>
                      <span style={{ fontSize: "1.55rem", fontWeight: 900, color: "var(--text-primary)", lineHeight: 1.15 }}>
                        {summary.totalStudentEntries}
                      </span>
                      <span style={{ fontSize: "0.72rem", color: "var(--text-secondary)" }}>
                        {summary.uniqueStudentsCount} unik • ~{summary.avgStudentsPerClass}/kls
                      </span>
                    </div>

                    <div className="ov-kpi-card">
                      <span style={{ fontSize: "0.7rem", fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase" }}>Rata-rata Nilai</span>
                      <span style={{ fontSize: "1.55rem", fontWeight: 900, color: summary.overallAverage !== null ? (summary.overallAverage >= 75 ? "#10b981" : "#f59e0b") : "var(--text-muted)", lineHeight: 1.15 }}>
                        {summary.overallAverage !== null ? summary.overallAverage : "-"}
                      </span>
                      <span style={{ fontSize: "0.72rem", color: "var(--text-secondary)" }}>
                        Median: {summary.medianScore !== null ? summary.medianScore : "-"} ({summary.globalGradedStudents} siswa)
                      </span>
                    </div>

                    <div className="ov-kpi-card">
                      <span style={{ fontSize: "0.7rem", fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase" }}>Rentang Nilai</span>
                      <span style={{ fontSize: "1.35rem", fontWeight: 900, color: "var(--text-primary)", lineHeight: 1.25 }}>
                        {summary.lowestScore !== null ? `${summary.lowestScore} – ${summary.highestScore}` : "-"}
                      </span>
                      <span style={{ fontSize: "0.72rem", color: "var(--text-secondary)" }}>
                        {summary.lowestScore !== null ? `Selisih ${(summary.highestScore - summary.lowestScore).toFixed(1)} poin` : "Belum ada nilai"}
                      </span>
                    </div>

                    <div className="ov-kpi-card">
                      <span style={{ fontSize: "0.7rem", fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase" }}>Ketuntasan KKM</span>
                      <span style={{ fontSize: "1.55rem", fontWeight: 900, color: summary.overallPassRate !== null ? (summary.overallPassRate >= 80 ? "#10b981" : summary.overallPassRate >= 60 ? "#f59e0b" : "var(--danger)") : "var(--text-muted)", lineHeight: 1.15 }}>
                        {summary.overallPassRate !== null ? `${summary.overallPassRate}%` : "-"}
                      </span>
                      <span style={{ fontSize: "0.72rem", color: "var(--text-secondary)" }}>
                        {summary.globalPassCount} tuntas • {summary.globalBelowKkmCount} &lt; KKM
                      </span>
                    </div>

                    <div className="ov-kpi-card">
                      <span style={{ fontSize: "0.7rem", fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase" }}>Kelengkapan Nilai</span>
                      <span style={{ fontSize: "1.55rem", fontWeight: 900, color: "#3b82f6", lineHeight: 1.15 }}>
                        {summary.overallFillRate}%
                      </span>
                      <span style={{ fontSize: "0.72rem", color: "var(--text-secondary)" }}>
                        {summary.globalCompleteStudents} lengkap 100%
                      </span>
                    </div>

                    <div className="ov-kpi-card">
                      <span style={{ fontSize: "0.7rem", fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase" }}>Kehadiran Global</span>
                      <span style={{ fontSize: "1.55rem", fontWeight: 900, color: summary.overallAttendanceRate !== null ? "#10b981" : "var(--text-muted)", lineHeight: 1.15 }}>
                        {summary.overallAttendanceRate !== null ? `${summary.overallAttendanceRate}%` : "-"}
                      </span>
                      <span style={{ fontSize: "0.72rem", color: "var(--text-secondary)" }}>
                        {summary.totalMeetingsCount} pertemuan • {summary.attCounts.A} Alpha
                      </span>
                    </div>

                    <div className="ov-kpi-card">
                      <span style={{ fontSize: "0.7rem", fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase" }}>Publikasi &amp; Bonus</span>
                      <span style={{ fontSize: "1.55rem", fontWeight: 900, color: "#8b5cf6", lineHeight: 1.15 }}>
                        {summary.publishedClassesCount}/{summary.totalClasses}
                      </span>
                      <span style={{ fontSize: "0.72rem", color: "var(--text-secondary)" }}>
                        Kelas publik • {summary.totalBonusStars} ⭐ bonus
                      </span>
                    </div>
                  </div>

                  {/* Top 5 Highest & Bottom 5 Lowest Students */}
                  <div className="ov-two-col">
                    <StudentRankList
                      title="🏆 5 Siswa Nilai Tertinggi"
                      subtitle="Peraih nilai akhir tertinggi dari seluruh kelas terpilih"
                      students={top5Students}
                      variant="top"
                      maskName={maskName}
                      onNavigate={onClose}
                    />
                    <StudentRankList
                      title="📌 5 Siswa Nilai Terendah"
                      subtitle="Prioritas pendampingan / remedial dari seluruh kelas terpilih"
                      students={bottom5Students}
                      variant="bottom"
                      maskName={maskName}
                      onNavigate={onClose}
                    />
                  </div>

                  {/* Grade Distribution & Attendance Breakdown */}
                  <div className="ov-two-col">
                    <div className="ov-panel">
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <h4 style={{ margin: 0, fontSize: "0.9rem", fontWeight: 800 }}>📈 Distribusi Predikat Nilai</h4>
                        <span style={{ fontSize: "0.74rem", color: "var(--text-muted)" }}>{totalDistCount} siswa</span>
                      </div>

                      {totalDistCount === 0 ? (
                        <div style={{ fontSize: "0.8rem", color: "var(--text-muted)", padding: "12px 0" }}>
                          Belum ada nilai siswa yang terisi untuk dihitung distribusinya.
                        </div>
                      ) : (
                        <>
                          <div style={{ display: "flex", height: "12px", borderRadius: "9999px", overflow: "hidden", backgroundColor: "var(--bg-tertiary)" }}>
                            {[
                              { key: "A", color: "#10b981" },
                              { key: "B", color: "#3b82f6" },
                              { key: "C", color: "#f59e0b" },
                              { key: "D", color: "#ef4444" },
                            ].map((seg) => {
                              const pct = (summary.gradeDist[seg.key] / totalDistCount) * 100;
                              if (pct <= 0) return null;
                              return (
                                <div
                                  key={seg.key}
                                  style={{ width: `${pct}%`, backgroundColor: seg.color }}
                                  title={`Predikat ${seg.key}: ${summary.gradeDist[seg.key]} (${Math.round(pct)}%)`}
                                />
                              );
                            })}
                          </div>
                          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: "8px" }}>
                            {[
                              { key: "A", color: "#10b981" },
                              { key: "B", color: "#3b82f6" },
                              { key: "C", color: "#f59e0b" },
                              { key: "D", color: "#ef4444" },
                            ].map((g) => {
                              const count = summary.gradeDist[g.key];
                              const pct = Math.round((count / totalDistCount) * 100);
                              return (
                                <div key={g.key} style={{ padding: "8px 6px", borderRadius: "8px", backgroundColor: "var(--bg-primary)", border: "1px solid var(--border-color)", textAlign: "center" }}>
                                  <div style={{ fontSize: "0.7rem", fontWeight: 800, color: g.color }}>Pred. {g.key}</div>
                                  <div style={{ fontSize: "1.08rem", fontWeight: 900, color: "var(--text-primary)", marginTop: "2px" }}>{count}</div>
                                  <div style={{ fontSize: "0.66rem", color: "var(--text-muted)" }}>{pct}%</div>
                                </div>
                              );
                            })}
                          </div>
                        </>
                      )}
                    </div>

                    <div className="ov-panel">
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <h4 style={{ margin: 0, fontSize: "0.9rem", fontWeight: 800 }}>📅 Rekap Presensi Keseluruhan</h4>
                        <span style={{ fontSize: "0.74rem", color: "var(--text-muted)" }}>{totalAttCount} entri</span>
                      </div>

                      {totalAttCount === 0 ? (
                        <div style={{ fontSize: "0.8rem", color: "var(--text-muted)", padding: "12px 0" }}>
                          Belum ada data presensi pertemuan yang tercatat di kelas terpilih.
                        </div>
                      ) : (
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: "6px" }}>
                          {[
                            { key: "H", label: "Hadir", color: "#10b981" },
                            { key: "I", label: "Izin", color: "#3b82f6" },
                            { key: "S", label: "Sakit", color: "#f59e0b" },
                            { key: "A", label: "Alpha", color: "#ef4444" },
                            { key: "D", label: "Dispen", color: "#8b5cf6" },
                          ].map((st) => {
                            const count = summary.attCounts[st.key] || 0;
                            const pct = totalAttCount > 0 ? Math.round((count / totalAttCount) * 100) : 0;
                            return (
                              <div key={st.key} style={{ padding: "8px 4px", borderRadius: "8px", backgroundColor: "var(--bg-primary)", border: "1px solid var(--border-color)", textAlign: "center" }}>
                                <div style={{ fontSize: "0.68rem", fontWeight: 800, color: st.color }}>{st.label}</div>
                                <div style={{ fontSize: "1.02rem", fontWeight: 900, color: "var(--text-primary)", marginTop: "2px" }}>{count}</div>
                                <div style={{ fontSize: "0.64rem", color: "var(--text-muted)" }}>{pct}%</div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Actionable Insights */}
                  <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <h4 style={{ margin: 0, fontSize: "0.94rem", fontWeight: 800 }}>
                        💡 Insight &amp; Rekomendasi Otomatis
                      </h4>
                      <span style={{ fontSize: "0.74rem", color: "var(--text-muted)" }}>
                        {insights.length} temuan utama
                      </span>
                    </div>

                    {insights.length === 0 ? (
                      <div style={{ padding: "14px", borderRadius: "10px", backgroundColor: "rgba(16, 185, 129, 0.08)", border: "1px solid rgba(16, 185, 129, 0.25)", fontSize: "0.84rem", color: "var(--text-primary)" }}>
                        ✅ Semua kelas berjalan baik dan tidak ada peringatan khusus saat ini.
                      </div>
                    ) : (
                      <div className="ov-insights-grid">
                        {insights.map((item) => {
                          const st = SEVERITY_STYLES[item.severity] || SEVERITY_STYLES.info;
                          return (
                            <div
                              key={item.id}
                              style={{
                                padding: "12px 14px",
                                borderRadius: "10px",
                                backgroundColor: st.bg,
                                border: `1px solid ${st.border}`,
                                display: "flex",
                                flexDirection: "column",
                                justifyContent: "space-between",
                                gap: "8px",
                              }}
                            >
                              <div style={{ display: "flex", gap: "10px", alignItems: "flex-start" }}>
                                <span style={{ fontSize: "1.1rem", lineHeight: 1.25, flexShrink: 0 }}>{item.icon}</span>
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontSize: "0.84rem", fontWeight: 800, color: st.accent }}>
                                    {item.title}
                                  </div>
                                  <div style={{ fontSize: "0.77rem", color: "var(--text-secondary)", lineHeight: 1.45, marginTop: "3px" }}>
                                    {item.description}
                                  </div>
                                </div>
                              </div>
                              {item.href && (
                                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                                  <Link
                                    href={item.href}
                                    onClick={onClose}
                                    style={{
                                      fontSize: "0.73rem",
                                      fontWeight: 700,
                                      color: st.accent,
                                      textDecoration: "none",
                                      padding: "4px 9px",
                                      borderRadius: "6px",
                                      backgroundColor: "var(--bg-primary)",
                                      border: `1px solid ${st.border}`,
                                    }}
                                  >
                                    {item.actionLabel} →
                                  </Link>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Subject Breakdown & Data Readiness */}
                  <div className="ov-two-col">
                    <div className="ov-panel">
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <h4 style={{ margin: 0, fontSize: "0.9rem", fontWeight: 800 }}>📚 Ringkasan Per Mata Pelajaran</h4>
                        <span style={{ fontSize: "0.74rem", color: "var(--text-muted)" }}>{subjectBreakdown.length} mapel</span>
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: "7px", maxHeight: "220px", overflowY: "auto" }}>
                        {subjectBreakdown.map((subj) => (
                          <div
                            key={subj.mataPelajaran}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: "10px",
                              padding: "8px 10px",
                              borderRadius: "8px",
                              backgroundColor: "var(--bg-primary)",
                              border: "1px solid var(--border-color)",
                            }}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {subj.mataPelajaran}
                              </div>
                              <div style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>
                                {subj.classCount} kelas • {subj.studentCount} siswa
                              </div>
                            </div>
                            <div style={{ textAlign: "right", flexShrink: 0 }}>
                              <div style={{ fontSize: "0.88rem", fontWeight: 800, color: subj.avgScore !== null ? (subj.avgScore >= 75 ? "#10b981" : "#f59e0b") : "var(--text-muted)" }}>
                                {subj.avgScore !== null ? subj.avgScore : "-"}
                              </div>
                              <div style={{ fontSize: "0.68rem", color: "var(--text-muted)" }}>
                                {subj.passRate !== null ? `${subj.passRate}% tuntas` : "Belum dinilai"}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="ov-panel">
                      <h4 style={{ margin: 0, fontSize: "0.9rem", fontWeight: 800 }}>🛡️ Kesiapan Data &amp; Aktivitas Guru</h4>
                      <div style={{ display: "flex", flexDirection: "column", gap: "7px", fontSize: "0.8rem" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 10px", borderRadius: "8px", backgroundColor: "var(--bg-primary)", border: "1px solid var(--border-color)" }}>
                          <span style={{ color: "var(--text-secondary)" }}>Nilai Akhir Dipublikasikan</span>
                          <strong style={{ color: summary.publishedClassesCount > 0 ? "#10b981" : "var(--text-muted)" }}>
                            {summary.publishedClassesCount} / {summary.totalClasses} kelas
                          </strong>
                        </div>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 10px", borderRadius: "8px", backgroundColor: "var(--bg-primary)", border: "1px solid var(--border-color)" }}>
                          <span style={{ color: "var(--text-secondary)" }}>Siswa NISN Sementara (TMP)</span>
                          <strong style={{ color: summary.tempNisnCount > 0 ? "#d97706" : "#10b981" }}>
                            {summary.tempNisnCount} entri
                          </strong>
                        </div>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 10px", borderRadius: "8px", backgroundColor: "var(--bg-primary)", border: "1px solid var(--border-color)" }}>
                          <span style={{ color: "var(--text-secondary)" }}>Siswa Tanpa Tanggal Lahir</span>
                          <strong style={{ color: summary.missingDobCount > 0 ? "#d97706" : "#10b981" }}>
                            {summary.missingDobCount} entri
                          </strong>
                        </div>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 10px", borderRadius: "8px", backgroundColor: "var(--bg-primary)", border: "1px solid var(--border-color)" }}>
                          <span style={{ color: "var(--text-secondary)" }}>Remedial / Katrol / Catatan Guru</span>
                          <strong style={{ color: "var(--text-primary)" }}>
                            {summary.remedialEntriesCount} rem • {summary.adjustedStudentsCount} adj • {summary.notesCount} cat
                          </strong>
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                /* Tab: Perbandingan Per Kelas (Desktop Table + Mobile Cards) */
                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                    <span style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
                      Bandingkan performa setiap kelas dan buka detailnya langsung.
                    </span>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                      <span style={{ fontSize: "0.76rem", color: "var(--text-secondary)", fontWeight: 600 }}>Urutkan:</span>
                      <select
                        className="form-input"
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value)}
                        style={{ padding: "5px 10px", fontSize: "0.78rem", width: "auto" }}
                      >
                        <option value="nama">Nama Kelas (A–Z)</option>
                        <option value="avg-desc">Rata-rata Tertinggi</option>
                        <option value="avg-asc">Rata-rata Terendah</option>
                        <option value="pass-asc">Ketuntasan Terendah</option>
                        <option value="fill-asc">Kelengkapan Nilai Terendah</option>
                        <option value="students-desc">Siswa Terbanyak</option>
                        <option value="att-desc">Kehadiran Tertinggi</option>
                      </select>
                    </div>
                  </div>

                  {/* Desktop Table */}
                  <div className="ov-desktop-table" style={{ overflowX: "auto", border: "1px solid var(--border-color)", borderRadius: "10px", backgroundColor: "var(--bg-secondary)" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.82rem" }}>
                      <thead>
                        <tr style={{ borderBottom: "1px solid var(--border-color)", backgroundColor: "var(--bg-tertiary)", textAlign: "left" }}>
                          <th style={{ padding: "10px 12px", fontWeight: 800 }}>Kelas &amp; Mapel</th>
                          <th style={{ padding: "10px 10px", fontWeight: 800, textAlign: "center" }}>Siswa</th>
                          <th style={{ padding: "10px 10px", fontWeight: 800, textAlign: "center" }}>Kelengkapan</th>
                          <th style={{ padding: "10px 10px", fontWeight: 800, textAlign: "center" }}>Rata-rata</th>
                          <th style={{ padding: "10px 10px", fontWeight: 800, textAlign: "center" }}>Ketuntasan</th>
                          <th style={{ padding: "10px 10px", fontWeight: 800, textAlign: "center" }}>Kehadiran</th>
                          <th style={{ padding: "10px 12px", fontWeight: 800, textAlign: "right" }}>Aksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sortedClasses.map((c, idx) => (
                          <tr
                            key={c.id}
                            style={{
                              borderBottom: idx < sortedClasses.length - 1 ? "1px solid var(--border-color)" : "none",
                            }}
                          >
                            <td style={{ padding: "10px 12px" }}>
                              <div style={{ fontWeight: 800, color: "var(--text-primary)" }}>{c.nama}</div>
                              <div style={{ fontSize: "0.73rem", color: "var(--text-muted)", marginTop: "2px", display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
                                <span>{c.mataPelajaran}</span>
                                <span>• {c.tahunAjaran} ({c.semester})</span>
                                <span
                                  style={{
                                    padding: "1px 6px",
                                    borderRadius: "4px",
                                    fontSize: "0.66rem",
                                    fontWeight: 700,
                                    backgroundColor: c.isPublished ? "rgba(16, 185, 129, 0.12)" : "var(--bg-primary)",
                                    color: c.isPublished ? "#10b981" : "var(--text-muted)",
                                    border: "1px solid var(--border-color)",
                                  }}
                                >
                                  {c.isPublished ? "Publik" : "Privat"}
                                </span>
                              </div>
                            </td>
                            <td style={{ padding: "10px", textAlign: "center", fontWeight: 700 }}>
                              {c.studentCount}
                              <div style={{ fontSize: "0.68rem", fontWeight: 500, color: "var(--text-muted)" }}>
                                {c.componentCount} komp.
                              </div>
                            </td>
                            <td style={{ padding: "10px", textAlign: "center" }}>
                              <div style={{ fontWeight: 700 }}>{c.fillRate}%</div>
                              <div style={{ width: "64px", height: "5px", margin: "4px auto 0", borderRadius: "9999px", backgroundColor: "var(--bg-primary)", overflow: "hidden" }}>
                                <div style={{ width: `${c.fillRate}%`, height: "100%", backgroundColor: c.fillRate === 100 ? "#10b981" : "#3b82f6" }} />
                              </div>
                            </td>
                            <td style={{ padding: "10px", textAlign: "center", fontWeight: 800, color: c.avgScore !== null ? (c.avgScore >= c.kkm ? "#10b981" : "#f59e0b") : "var(--text-muted)" }}>
                              {c.avgScore !== null ? c.avgScore : "-"}
                            </td>
                            <td style={{ padding: "10px", textAlign: "center" }}>
                              {c.passRate !== null ? (
                                <div>
                                  <span style={{ fontWeight: 800, color: c.passRate >= 80 ? "#10b981" : c.passRate >= 60 ? "#f59e0b" : "var(--danger)" }}>
                                    {c.passRate}%
                                  </span>
                                  {c.belowKkmCount > 0 && (
                                    <div style={{ fontSize: "0.68rem", color: "var(--danger)", fontWeight: 600 }}>
                                      {c.belowKkmCount} &lt; KKM {c.kkm}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span style={{ color: "var(--text-muted)" }}>-</span>
                              )}
                            </td>
                            <td style={{ padding: "10px", textAlign: "center", fontWeight: 700, color: c.attendanceRate !== null ? "var(--text-primary)" : "var(--text-muted)" }}>
                              {c.attendanceRate !== null ? `${c.attendanceRate}%` : "-"}
                              {c.meetingCount > 0 && (
                                <div style={{ fontSize: "0.68rem", fontWeight: 500, color: "var(--text-muted)" }}>
                                  {c.meetingCount} pert.
                                </div>
                              )}
                            </td>
                            <td style={{ padding: "10px 12px", textAlign: "right" }}>
                              <Link
                                href={`/guru/kelas/${c.id}`}
                                onClick={onClose}
                                className="btn btn-primary"
                                style={{ padding: "5px 10px", fontSize: "0.75rem", fontWeight: 700 }}
                              >
                                Buka ↗
                              </Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Card List (No horizontal scroll!) */}
                  <div className="ov-mobile-cards">
                    {sortedClasses.map((c) => (
                      <div
                        key={c.id}
                        style={{
                          padding: "12px",
                          borderRadius: "12px",
                          backgroundColor: "var(--bg-secondary)",
                          border: "1px solid var(--border-color)",
                          display: "flex",
                          flexDirection: "column",
                          gap: "10px",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px" }}>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 800, fontSize: "0.92rem", color: "var(--text-primary)" }}>{c.nama}</div>
                            <div style={{ fontSize: "0.73rem", color: "var(--text-muted)", marginTop: "2px" }}>
                              {c.mataPelajaran} • {c.tahunAjaran} ({c.semester})
                            </div>
                          </div>
                          <span
                            style={{
                              padding: "2px 7px",
                              borderRadius: "6px",
                              fontSize: "0.68rem",
                              fontWeight: 700,
                              backgroundColor: c.isPublished ? "rgba(16, 185, 129, 0.12)" : "var(--bg-primary)",
                              color: c.isPublished ? "#10b981" : "var(--text-muted)",
                              border: "1px solid var(--border-color)",
                              flexShrink: 0,
                            }}
                          >
                            {c.isPublished ? "Publik" : "Privat"}
                          </span>
                        </div>

                        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: "6px" }}>
                          <div style={{ padding: "6px", borderRadius: "8px", backgroundColor: "var(--bg-primary)", border: "1px solid var(--border-color)", textAlign: "center" }}>
                            <div style={{ fontSize: "0.62rem", color: "var(--text-muted)", fontWeight: 700 }}>SISWA</div>
                            <div style={{ fontSize: "0.86rem", fontWeight: 800 }}>{c.studentCount}</div>
                          </div>
                          <div style={{ padding: "6px", borderRadius: "8px", backgroundColor: "var(--bg-primary)", border: "1px solid var(--border-color)", textAlign: "center" }}>
                            <div style={{ fontSize: "0.62rem", color: "var(--text-muted)", fontWeight: 700 }}>RATA2</div>
                            <div style={{ fontSize: "0.86rem", fontWeight: 800, color: c.avgScore !== null ? (c.avgScore >= c.kkm ? "#10b981" : "#f59e0b") : "var(--text-muted)" }}>
                              {c.avgScore !== null ? c.avgScore : "-"}
                            </div>
                          </div>
                          <div style={{ padding: "6px", borderRadius: "8px", backgroundColor: "var(--bg-primary)", border: "1px solid var(--border-color)", textAlign: "center" }}>
                            <div style={{ fontSize: "0.62rem", color: "var(--text-muted)", fontWeight: 700 }}>TUNTAS</div>
                            <div style={{ fontSize: "0.86rem", fontWeight: 800, color: c.passRate !== null ? (c.passRate >= 80 ? "#10b981" : c.passRate >= 60 ? "#f59e0b" : "var(--danger)") : "var(--text-muted)" }}>
                              {c.passRate !== null ? `${c.passRate}%` : "-"}
                            </div>
                          </div>
                          <div style={{ padding: "6px", borderRadius: "8px", backgroundColor: "var(--bg-primary)", border: "1px solid var(--border-color)", textAlign: "center" }}>
                            <div style={{ fontSize: "0.62rem", color: "var(--text-muted)", fontWeight: 700 }}>HADIR</div>
                            <div style={{ fontSize: "0.86rem", fontWeight: 800 }}>
                              {c.attendanceRate !== null ? `${c.attendanceRate}%` : "-"}
                            </div>
                          </div>
                        </div>

                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px" }}>
                          <div style={{ flex: 1 }}>
                            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.68rem", color: "var(--text-muted)", marginBottom: "3px" }}>
                              <span>Kelengkapan Input Nilai</span>
                              <strong style={{ color: "var(--text-primary)" }}>{c.fillRate}%</strong>
                            </div>
                            <div style={{ height: "6px", borderRadius: "9999px", backgroundColor: "var(--bg-primary)", overflow: "hidden" }}>
                              <div style={{ width: `${c.fillRate}%`, height: "100%", backgroundColor: c.fillRate === 100 ? "#10b981" : "#3b82f6" }} />
                            </div>
                          </div>
                          <Link
                            href={`/guru/kelas/${c.id}`}
                            onClick={onClose}
                            className="btn btn-primary"
                            style={{ padding: "6px 12px", fontSize: "0.75rem", fontWeight: 700, flexShrink: 0 }}
                          >
                            Buka ↗
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(content, document.body) : null;
}
