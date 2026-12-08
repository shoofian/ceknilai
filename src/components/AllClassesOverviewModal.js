"use client";

import React, { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { computeAllClassesOverview } from "@/lib/kelasOverview";

const emptySubscribe = () => () => {};

const SEVERITY_STYLES = {
  danger: {
    bg: "rgba(239, 68, 68, 0.08)",
    border: "rgba(239, 68, 68, 0.28)",
    accent: "var(--danger)",
  },
  warning: {
    bg: "rgba(245, 158, 11, 0.08)",
    border: "rgba(245, 158, 11, 0.28)",
    accent: "#d97706",
  },
  success: {
    bg: "rgba(16, 185, 129, 0.08)",
    border: "rgba(16, 185, 129, 0.28)",
    accent: "#10b981",
  },
  info: {
    bg: "rgba(59, 130, 246, 0.08)",
    border: "rgba(59, 130, 246, 0.28)",
    accent: "var(--primary)",
  },
};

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

  const [activeTab, setActiveTab] = useState("insight"); // 'insight' | 'comparison'
  const [filterTahun, setFilterTahun] = useState("Semua");
  const [filterSemester, setFilterSemester] = useState("Semua");
  const [filterMapel, setFilterMapel] = useState("Semua");
  const [sortBy, setSortBy] = useState("nama"); // 'nama' | 'avg-desc' | 'avg-asc' | 'pass-asc' | 'students-desc' | 'fill-asc' | 'att-desc'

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

  const { filterOptions, summary, insights, classSummaries } = overview;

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

  if (!isOpen || !mounted) return null;

  const content = (
    <div
      className="modal-backdrop animate-fade-in"
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(0, 0, 0, 0.55)",
        backdropFilter: "blur(5px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 99990,
        padding: "clamp(10px, 2.5vw, 20px)",
      }}
    >
      <div
        className="glass-card"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: "980px",
          maxHeight: "92dvh",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          background: "var(--bg-primary)",
          borderRadius: "var(--radius-md)",
          padding: 0,
          border: "1px solid var(--border-focus)",
          boxShadow: "0 20px 50px rgba(0, 0, 0, 0.28)",
        }}
      >
        {/* Header */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "12px",
            padding: "16px 20px",
            borderBottom: "1px solid var(--border-color)",
            background: "var(--bg-secondary)",
            flexShrink: 0,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <h3 style={{ margin: 0, fontSize: "clamp(1.05rem, 3vw, 1.3rem)", fontWeight: 800 }}>
                📊 Overview &amp; Insight Keseluruhan Kelas
              </h3>
              {!loading && (
                <span
                  className="badge"
                  style={{
                    fontSize: "0.68rem",
                    padding: "3px 8px",
                    backgroundColor: "rgba(16, 185, 129, 0.12)",
                    color: "#10b981",
                    border: "1px solid rgba(16, 185, 129, 0.25)",
                  }}
                >
                  {summary.totalActiveAll} Aktif{summary.archivedCount > 0 ? ` • ${summary.archivedCount} Arsip` : ""}
                </span>
              )}
            </div>
            <p style={{ margin: "4px 0 0 0", fontSize: "0.8rem", color: "var(--text-muted)" }}>
              Ringkasan statistik performa nilai, ketuntasan KKM, kehadiran, dan kesiapan data dari seluruh kelas Anda.
            </p>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="btn btn-secondary"
              style={{
                padding: "6px 11px",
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
        <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "18px 20px", display: "flex", flexDirection: "column", gap: "18px" }}>
          {loading ? (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "56px 20px", gap: "14px" }}>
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
              <div style={{ fontSize: "0.9rem", fontWeight: 700, color: "var(--text-primary)" }}>
                Menghitung statistik &amp; insight keseluruhan kelas...
              </div>
              <div style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
                Menganalisis nilai, KKM, presensi, dan kelengkapan data siswa.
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
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "10px",
                  padding: "10px 12px",
                  backgroundColor: "var(--bg-secondary)",
                  borderRadius: "10px",
                  border: "1px solid var(--border-color)",
                }}
              >
                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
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
                    📋 Perbandingan Kelas ({classSummaries.length})
                  </button>
                </div>

                <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                  <select
                    className="form-input"
                    value={filterTahun}
                    onChange={(e) => setFilterTahun(e.target.value)}
                    aria-label="Filter Tahun Ajaran"
                    style={{ padding: "5px 10px", fontSize: "0.78rem", width: "auto", minWidth: "110px" }}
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
                    style={{ padding: "5px 10px", fontSize: "0.78rem", width: "auto", minWidth: "110px" }}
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
                    style={{ padding: "5px 10px", fontSize: "0.78rem", width: "auto", maxWidth: "160px" }}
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
                      style={{ padding: "5px 9px", fontSize: "0.75rem" }}
                    >
                      Reset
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
                  {/* KPI Stat Grid */}
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "10px" }}>
                    <div style={{ padding: "14px", borderRadius: "12px", backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border-color)" }}>
                      <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase" }}>Total Kelas</div>
                      <div style={{ fontSize: "1.65rem", fontWeight: 900, color: "var(--primary)", lineHeight: 1.15, marginTop: "4px" }}>
                        {summary.totalClasses}
                      </div>
                      <div style={{ fontSize: "0.74rem", color: "var(--text-secondary)", marginTop: "4px" }}>
                        {summary.uniqueSubjectsCount} mapel • {summary.totalComponentsCount} komponen
                      </div>
                    </div>

                    <div style={{ padding: "14px", borderRadius: "12px", backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border-color)" }}>
                      <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase" }}>Total Siswa</div>
                      <div style={{ fontSize: "1.65rem", fontWeight: 900, color: "var(--text-primary)", lineHeight: 1.15, marginTop: "4px" }}>
                        {summary.totalStudentEntries}
                      </div>
                      <div style={{ fontSize: "0.74rem", color: "var(--text-secondary)", marginTop: "4px" }}>
                        {summary.uniqueStudentsCount} siswa unik terdata
                      </div>
                    </div>

                    <div style={{ padding: "14px", borderRadius: "12px", backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border-color)" }}>
                      <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase" }}>Rata-rata Nilai</div>
                      <div style={{ fontSize: "1.65rem", fontWeight: 900, color: summary.overallAverage !== null ? (summary.overallAverage >= 75 ? "#10b981" : "#f59e0b") : "var(--text-muted)", lineHeight: 1.15, marginTop: "4px" }}>
                        {summary.overallAverage !== null ? summary.overallAverage : "-"}
                      </div>
                      <div style={{ fontSize: "0.74rem", color: "var(--text-secondary)", marginTop: "4px" }}>
                        {summary.globalGradedStudents} entri siswa ternilai
                      </div>
                    </div>

                    <div style={{ padding: "14px", borderRadius: "12px", backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border-color)" }}>
                      <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase" }}>Ketuntasan KKM</div>
                      <div style={{ fontSize: "1.65rem", fontWeight: 900, color: summary.overallPassRate !== null ? (summary.overallPassRate >= 80 ? "#10b981" : summary.overallPassRate >= 60 ? "#f59e0b" : "var(--danger)") : "var(--text-muted)", lineHeight: 1.15, marginTop: "4px" }}>
                        {summary.overallPassRate !== null ? `${summary.overallPassRate}%` : "-"}
                      </div>
                      <div style={{ fontSize: "0.74rem", color: "var(--text-secondary)", marginTop: "4px" }}>
                        {summary.globalPassCount} tuntas • {summary.globalBelowKkmCount} &lt; KKM
                      </div>
                    </div>

                    <div style={{ padding: "14px", borderRadius: "12px", backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border-color)" }}>
                      <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase" }}>Kelengkapan Nilai</div>
                      <div style={{ fontSize: "1.65rem", fontWeight: 900, color: "#3b82f6", lineHeight: 1.15, marginTop: "4px" }}>
                        {summary.overallFillRate}%
                      </div>
                      <div style={{ fontSize: "0.74rem", color: "var(--text-secondary)", marginTop: "4px" }}>
                        {summary.globalCompleteStudents} siswa lengkap 100%
                      </div>
                    </div>

                    <div style={{ padding: "14px", borderRadius: "12px", backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border-color)" }}>
                      <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase" }}>Kehadiran Global</div>
                      <div style={{ fontSize: "1.65rem", fontWeight: 900, color: summary.overallAttendanceRate !== null ? "#10b981" : "var(--text-muted)", lineHeight: 1.15, marginTop: "4px" }}>
                        {summary.overallAttendanceRate !== null ? `${summary.overallAttendanceRate}%` : "-"}
                      </div>
                      <div style={{ fontSize: "0.74rem", color: "var(--text-secondary)", marginTop: "4px" }}>
                        {summary.totalMeetingsCount} pertemuan tercatat
                      </div>
                    </div>
                  </div>

                  {/* Actionable Insights */}
                  <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <h4 style={{ margin: 0, fontSize: "0.95rem", fontWeight: 800 }}>
                        💡 Insight &amp; Rekomendasi Otomatis
                      </h4>
                      <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                        {insights.length} temuan utama
                      </span>
                    </div>

                    {insights.length === 0 ? (
                      <div style={{ padding: "16px", borderRadius: "10px", backgroundColor: "rgba(16, 185, 129, 0.08)", border: "1px solid rgba(16, 185, 129, 0.25)", fontSize: "0.86rem", color: "var(--text-primary)" }}>
                        ✅ Semua kelas berjalan baik dan tidak ada peringatan khusus saat ini.
                      </div>
                    ) : (
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "10px" }}>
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
                                <span style={{ fontSize: "1.15rem", lineHeight: 1.2, flexShrink: 0 }}>{item.icon}</span>
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontSize: "0.86rem", fontWeight: 800, color: st.accent }}>
                                    {item.title}
                                  </div>
                                  <div style={{ fontSize: "0.78rem", color: "var(--text-secondary)", lineHeight: 1.45, marginTop: "3px" }}>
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
                                      fontSize: "0.74rem",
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

                  {/* Grade Distribution & Readiness Summary */}
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "12px" }}>
                    {/* Distribution Card */}
                    <div style={{ padding: "14px 16px", borderRadius: "12px", backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border-color)", display: "flex", flexDirection: "column", gap: "10px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <h4 style={{ margin: 0, fontSize: "0.9rem", fontWeight: 800 }}>📈 Distribusi Predikat Nilai</h4>
                        <span style={{ fontSize: "0.74rem", color: "var(--text-muted)" }}>{totalDistCount} siswa</span>
                      </div>

                      {totalDistCount === 0 ? (
                        <div style={{ fontSize: "0.82rem", color: "var(--text-muted)", padding: "12px 0" }}>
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
                          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "8px", marginTop: "2px" }}>
                            {[
                              { key: "A", label: "Sangat Baik", color: "#10b981" },
                              { key: "B", label: "Baik", color: "#3b82f6" },
                              { key: "C", label: "Cukup", color: "#f59e0b" },
                              { key: "D", label: "Perlu Bimbingan", color: "#ef4444" },
                            ].map((g) => {
                              const count = summary.gradeDist[g.key];
                              const pct = Math.round((count / totalDistCount) * 100);
                              return (
                                <div key={g.key} style={{ padding: "8px", borderRadius: "8px", backgroundColor: "var(--bg-primary)", border: "1px solid var(--border-color)", textAlign: "center" }}>
                                  <div style={{ fontSize: "0.72rem", fontWeight: 800, color: g.color }}>Predikat {g.key}</div>
                                  <div style={{ fontSize: "1.1rem", fontWeight: 900, color: "var(--text-primary)", marginTop: "2px" }}>{count}</div>
                                  <div style={{ fontSize: "0.68rem", color: "var(--text-muted)" }}>{pct}%</div>
                                </div>
                              );
                            })}
                          </div>
                        </>
                      )}
                    </div>

                    {/* Readiness & Publication Card */}
                    <div style={{ padding: "14px 16px", borderRadius: "12px", backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border-color)", display: "flex", flexDirection: "column", gap: "10px" }}>
                      <h4 style={{ margin: 0, fontSize: "0.9rem", fontWeight: 800 }}>🛡️ Kesiapan Data &amp; Publikasi</h4>
                      <div style={{ display: "flex", flexDirection: "column", gap: "8px", fontSize: "0.82rem" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 10px", borderRadius: "8px", backgroundColor: "var(--bg-primary)", border: "1px solid var(--border-color)" }}>
                          <span style={{ color: "var(--text-secondary)" }}>Nilai Akhir Dipublikasikan</span>
                          <strong style={{ color: summary.publishedClassesCount > 0 ? "#10b981" : "var(--text-muted)" }}>
                            {summary.publishedClassesCount} / {summary.totalClasses} kelas
                          </strong>
                        </div>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 10px", borderRadius: "8px", backgroundColor: "var(--bg-primary)", border: "1px solid var(--border-color)" }}>
                          <span style={{ color: "var(--text-secondary)" }}>Siswa dengan NISN Sementara (TMP)</span>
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
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                /* Tab: Perbandingan Per Kelas */
                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                    <span style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>
                      Klik nama kelas untuk langsung membuka detail &amp; buku nilainya.
                    </span>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                      <span style={{ fontSize: "0.78rem", color: "var(--text-secondary)", fontWeight: 600 }}>Urutkan:</span>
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

                  <div style={{ overflowX: "auto", border: "1px solid var(--border-color)", borderRadius: "10px", backgroundColor: "var(--bg-secondary)" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.82rem", minWidth: "680px" }}>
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
