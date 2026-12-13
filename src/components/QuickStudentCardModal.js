"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { getColPureScore, computePendingAdvancedRecalc } from "@/lib/normalisasi";
import { getStudentTotalStarsCount, getStudentBonusFinalPoints } from "@/lib/bonusStars";
import { getCellOriginalGrade } from "@/lib/remedial";
import { usePrivacyMask } from "@/components/PrivacyMaskContext";
import { roundScore, formatScore, formatSignedScore } from "@/lib/gradeFormat";
import UserAvatar from "@/components/UserAvatar";
import PhotoCropUploadModal from "@/components/PhotoCropUploadModal";
import { isTemporaryNisn } from "@/lib/studentIdentity";

const PRESENSI_META = {
  H: { label: "Hadir", short: "H", color: "#10b981", bg: "rgba(16, 185, 129, 0.12)" },
  I: { label: "Izin", short: "I", color: "#3b82f6", bg: "rgba(59, 130, 246, 0.12)" },
  S: { label: "Sakit", short: "S", color: "#f59e0b", bg: "rgba(245, 158, 11, 0.12)" },
  A: { label: "Alpha", short: "A", color: "#ef4444", bg: "rgba(239, 68, 68, 0.12)" },
  D: { label: "Dispensasi", short: "D", color: "#8b5cf6", bg: "rgba(139, 92, 246, 0.12)" },
};

function getPredikat(score, skema = {}) {
  const s = Number(score);
  const aMin = Number(skema.A ?? 90);
  const bMin = Number(skema.B ?? 80);
  const cMin = Number(skema.C ?? 70);
  if (s >= aMin) return { letter: "A", text: skema.statusA || "Sangat Baik", color: "#10b981" };
  if (s >= bMin) return { letter: "B", text: skema.statusB || "Baik", color: "#3b82f6" };
  if (s >= cMin) return { letter: "C", text: skema.statusC || "Cukup", color: "#f59e0b" };
  return { letter: "D", text: skema.statusD || "Kurang", color: "#ef4444" };
}

function formatTanggal(tgl) {
  if (!tgl) return "";
  try {
    return new Date(tgl).toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return String(tgl);
  }
}

export default function QuickStudentCardModal({
  kelasId,
  initialNisn,
  onClose,
}) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [kelas, setKelas] = useState(null);
  const [activeTab, setActiveTab] = useState("nilai");
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [parentShareState, setParentShareState] = useState({
    loading: false,
    token: "",
    passcode: "",
    copied: false,
    error: "",
  });

  useEffect(() => {
    let active = true;
    fetch(`/api/kelas/${kelasId}`)
      .then(async (res) => {
        if (!res.ok) throw new Error("Gagal memuat data kelas.");
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        setKelas({
          ...data,
          siswa: (data.siswa || []).map((s) => ({ ...s, nilai: s.nilai || {} })),
        });
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err?.message || "Gagal memuat kartu siswa.");
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [kelasId]);

  const { maskName, maskNisn, isPrivacyMasked } = usePrivacyMask();
  const student = useMemo(() => {
    if (!kelas?.siswa) return null;
    return kelas.siswa.find((s) => String(s.nisn) === String(initialNisn)) || null;
  }, [kelas, initialNisn]);

  const handleGenerateParentLink = async () => {
    if (!student || parentShareState.loading) return;
    setParentShareState({ loading: true, token: "", passcode: "", copied: false, error: "" });
    try {
      const res = await fetch(`/api/kelas/${kelasId}/parent-link`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create", nisn: student.nisn }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal membuat link pantau.");
      setParentShareState({
        loading: false,
        token: data.token,
        passcode: data.passcode,
        copied: false,
        error: "",
      });
    } catch (err) {
      setParentShareState({
        loading: false,
        token: "",
        passcode: "",
        copied: false,
        error: err.message || "Gagal membuat link pantau.",
      });
    }
  };

  const kelasSiswa = kelas?.siswa;
  const kelasKolom = kelas?.kolomNilai;
  const kelasSkema = kelas?.skemaPenilaian;

  const hasPendingRecalcForStudent = useMemo(() => {
    if (!student || !kelasSiswa || !kelasKolom) return false;
    const recalc = computePendingAdvancedRecalc({
      siswa: kelasSiswa,
      kolomNilai: kelasKolom,
      skemaPenilaian: kelasSkema,
    });
    return recalc.affectedNisns.includes(String(student.nisn));
  }, [student, kelasSiswa, kelasKolom, kelasSkema]);

  const studentSummary = useMemo(() => {
    if (!student || !kelas) return null;
    const skema = kelas.skemaPenilaian || {};
    const maxCap = Number(skema.maxCap) || 100;
    const kkm = Number(skema.kkm ?? 75);

    let totalNilaiTerisi = 0;
    (kelas.kolomNilai || []).forEach((col) => {
      const { score, isFilled } = getColPureScore(student, col, skema);
      if (isFilled) {
        totalNilaiTerisi += score * ((Number(col.bobot) || 0) / 100);
      }
    });

    const katrol = Number(student.nilai?._katrol) || 0;
    const norm = Number(student.nilai?._norm) || 0;
    const totalStars = getStudentTotalStarsCount(student.nilai);
    const totalBonusPts = getStudentBonusFinalPoints(student.nilai, skema);
    const rawFinal = totalNilaiTerisi + katrol + norm + totalBonusPts;
    const finalScore = Math.min(maxCap, Math.max(0, rawFinal));
    const displayFinalScore = roundScore(finalScore) ?? 0;
    const predikat = getPredikat(displayFinalScore, skema);

    const pertemuan = Array.isArray(skema.pertemuan) ? skema.pertemuan : [];
    const counts = { H: 0, I: 0, S: 0, A: 0, D: 0 };
    let filledCount = 0;
    pertemuan.forEach((p) => {
      const st = student.nilai?.[`_presensi_${p.id}`];
      if (st && Object.prototype.hasOwnProperty.call(counts, st)) {
        counts[st] += 1;
        filledCount += 1;
      }
    });
    const pct =
      filledCount > 0 ? Math.round(((counts.H + counts.D) / filledCount) * 100) : 100;

    return {
      skema,
      kkm,
      maxCap,
      finalScore: displayFinalScore,
      predikat,
      isTuntas: displayFinalScore >= kkm,
      katrol,
      norm,
      totalStars,
      totalBonusPts,
      pertemuan,
      counts,
      filledCount,
      pct,
    };
  }, [student, kelas]);

  const handleBackdropClick = (e) => {
    if (e.target === e.currentTarget) onClose?.();
  };

  return (
    <div
      onClick={handleBackdropClick}
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(15, 23, 42, 0.72)",
        backdropFilter: "blur(6px)",
        WebkitBackdropFilter: "blur(6px)",
        zIndex: 10000,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "12px",
      }}
    >
      <div
        className="animate-fade-in"
        style={{
          width: "100%",
          maxWidth: "500px",
          maxHeight: "88vh",
          overflowY: "auto",
          backgroundColor: "var(--bg-secondary)",
          borderRadius: "18px",
          border: "1px solid var(--border-color)",
          boxShadow: "0 20px 45px rgba(0, 0, 0, 0.35)",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {loading ? (
          <div style={{ padding: "48px 24px", textAlign: "center", color: "var(--text-secondary)" }}>
            <div style={{ fontSize: "1.6rem", marginBottom: "8px" }}>⏳</div>
            <div style={{ fontSize: "0.9rem", fontWeight: "700" }}>Memuat kartu siswa...</div>
          </div>
        ) : loadError || !kelas || !student || !studentSummary ? (
          <div style={{ padding: "32px 20px", textAlign: "center" }}>
            <div style={{ fontSize: "1.6rem", marginBottom: "8px" }}>⚠️</div>
            <p style={{ margin: "0 0 16px 0", color: "var(--danger)", fontSize: "0.9rem", fontWeight: "700" }}>
              {loadError || "Data siswa tidak ditemukan."}
            </p>
            <button type="button" onClick={onClose} className="btn btn-secondary">
              Tutup
            </button>
          </div>
        ) : (
          <>
            {/* Header */}
            <div
              style={{
                padding: "14px 16px 12px 16px",
                borderBottom: "1px solid var(--border-color)",
                display: "flex",
                alignItems: "flex-start",
                justifyContent: "space-between",
                gap: "10px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "11px", minWidth: 0, flex: 1 }}>
                <div style={{ position: "relative", flexShrink: 0 }}>
                  <UserAvatar
                    src={student.fotoUrl}
                    name={student.nama}
                    size={46}
                    rounded="md"
                    masked={isPrivacyMasked}
                    border="1.5px solid rgba(99, 102, 241, 0.35)"
                  />
                  {!kelas.archived && !isTemporaryNisn(student.nisn) && (
                    <button
                      type="button"
                      onClick={() => setPhotoModalOpen(true)}
                      title={student.fotoUrl ? "Ubah / Hapus Foto Siswa" : "Unggah Foto Siswa"}
                      aria-label="Ubah foto siswa"
                      style={{
                        position: "absolute",
                        right: "-5px",
                        bottom: "-5px",
                        width: "22px",
                        height: "22px",
                        borderRadius: "50%",
                        border: "1px solid var(--border-color)",
                        backgroundColor: "var(--bg-primary)",
                        fontSize: "0.68rem",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        cursor: "pointer",
                        boxShadow: "0 2px 6px rgba(0,0,0,0.18)",
                      }}
                    >
                      📷
                    </button>
                  )}
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <h3
                    style={{
                      margin: 0,
                      fontSize: "0.98rem",
                      fontWeight: "800",
                      color: "var(--text-primary)",
                      lineHeight: "1.28",
                      wordBreak: "break-word",
                    }}
                  >
  {maskName(student.nama)}
                  </h3>
                  <div
                    style={{
                      marginTop: "4px",
                      display: "flex",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: "6px",
                      fontSize: "0.72rem",
                      color: "var(--text-secondary)",
                    }}
                  >
                    <span
                      style={{
                        fontFamily: "monospace",
                        fontWeight: "700",
                        padding: "1px 6px",
                        borderRadius: "6px",
                        backgroundColor: "var(--bg-tertiary)",
                        border: "1px solid var(--border-color)",
                      }}
                    >
                      {maskNisn(student.nisn)}
                    </span>
                    <span style={{ fontWeight: "700", color: "var(--primary)" }}>
                      {kelas.nama}
                      {kelas.mataPelajaran ? ` • ${kelas.mataPelajaran}` : ""}
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup"
                style={{
                  width: "30px",
                  height: "30px",
                  borderRadius: "8px",
                  border: "1px solid var(--border-color)",
                  backgroundColor: "var(--bg-primary)",
                  color: "var(--text-secondary)",
                  fontSize: "0.9rem",
                  fontWeight: "700",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                ✕
              </button>
            </div>

            {/* Body */}
            <div style={{ padding: "12px 16px 14px 16px", display: "flex", flexDirection: "column", gap: "12px" }}>
              {/* Summary Strip */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: studentSummary.skema.enableBonusStars
                    ? "repeat(3, minmax(0, 1fr))"
                    : "repeat(2, minmax(0, 1fr))",
                  gap: "8px",
                }}
              >
                <div
                  style={{
                    padding: "10px 11px",
                    borderRadius: "12px",
                    backgroundColor: "var(--bg-primary)",
                    border: "1px solid var(--border-color)",
                  }}
                >
                  <div style={{ fontSize: "0.68rem", fontWeight: "700", color: "var(--text-muted)", textTransform: "uppercase" }}>
                    Nilai Akhir
                  </div>
                  <div style={{ display: "flex", alignItems: "baseline", gap: "6px", marginTop: "3px", flexWrap: "wrap" }}>
                    <span
                      style={{
                        fontSize: "1.22rem",
                        fontWeight: "900",
                        color: studentSummary.isTuntas ? "var(--text-primary)" : "#ef4444",
                        lineHeight: 1.1,
                      }}
                    >
                      {formatScore(studentSummary.finalScore)}
                    </span>
                    <span
                      style={{
                        fontSize: "0.68rem",
                        fontWeight: "800",
                        padding: "1px 6px",
                        borderRadius: "999px",
                        backgroundColor: studentSummary.isTuntas ? "rgba(16, 185, 129, 0.14)" : "rgba(239, 68, 68, 0.14)",
                        color: studentSummary.isTuntas ? "#10b981" : "#ef4444",
                      }}
                    >
                      {studentSummary.predikat.letter} • {studentSummary.isTuntas ? "Tuntas" : "< KKM"}
                    </span>
                  </div>
                </div>

                <div
                  style={{
                    padding: "10px 11px",
                    borderRadius: "12px",
                    backgroundColor: "var(--bg-primary)",
                    border: "1px solid var(--border-color)",
                  }}
                >
                  <div style={{ fontSize: "0.68rem", fontWeight: "700", color: "var(--text-muted)", textTransform: "uppercase" }}>
                    Kehadiran
                  </div>
                  <div style={{ display: "flex", alignItems: "baseline", gap: "6px", marginTop: "3px", flexWrap: "wrap" }}>
                    <span style={{ fontSize: "1.22rem", fontWeight: "900", color: "#10b981", lineHeight: 1.1 }}>
                      {studentSummary.pct}%
                    </span>
                    <span style={{ fontSize: "0.7rem", fontWeight: "600", color: "var(--text-secondary)" }}>
                      ({studentSummary.counts.H + studentSummary.counts.D}/{studentSummary.filledCount || 0})
                    </span>
                  </div>
                </div>

                {studentSummary.skema.enableBonusStars && (
                  <div
                    style={{
                      padding: "10px 11px",
                      borderRadius: "12px",
                      backgroundColor: "var(--bg-primary)",
                      border: "1px solid var(--border-color)",
                    }}
                  >
                    <div style={{ fontSize: "0.68rem", fontWeight: "700", color: "var(--text-muted)", textTransform: "uppercase" }}>
                      Keaktifan
                    </div>
                    <div style={{ display: "flex", alignItems: "baseline", gap: "4px", marginTop: "3px", flexWrap: "wrap" }}>
                      <span style={{ fontSize: "1.15rem", fontWeight: "900", color: "#f59e0b", lineHeight: 1.1 }}>
                        ⭐ {studentSummary.totalStars}
                      </span>
                      {studentSummary.totalBonusPts > 0 && (
                        <span style={{ fontSize: "0.68rem", fontWeight: "700", color: "#d97706" }}>
                          (+{formatScore(studentSummary.totalBonusPts)})
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {hasPendingRecalcForStudent && (
                <div
                  style={{
                    padding: "7px 10px",
                    borderRadius: "9px",
                    backgroundColor: "rgba(245, 158, 11, 0.1)",
                    border: "1px solid rgba(245, 158, 11, 0.3)",
                    fontSize: "0.72rem",
                    fontWeight: "700",
                    color: "#d97706",
                    lineHeight: "1.35",
                  }}
                >
                  ⚡ Nilai siswa ini terpengaruh perubahan di kelas. Klik &ldquo;Penyesuaian Ulang&rdquo; di halaman kelas untuk menyelaraskan.
                </div>
              )}

              {/* Segmented Tabs */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "4px",
                  padding: "3px",
                  borderRadius: "10px",
                  backgroundColor: "var(--bg-primary)",
                  border: "1px solid var(--border-color)",
                }}
              >
                <button
                  type="button"
                  onClick={() => setActiveTab("nilai")}
                  style={{
                    padding: "7px 10px",
                    borderRadius: "8px",
                    border: "none",
                    fontSize: "0.78rem",
                    fontWeight: "700",
                    cursor: "pointer",
                    backgroundColor: activeTab === "nilai" ? "var(--primary)" : "transparent",
                    color: activeTab === "nilai" ? "#ffffff" : "var(--text-secondary)",
                    transition: "all 0.15s ease",
                  }}
                >
                  📝 Nilai ({(kelas.kolomNilai || []).length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("kehadiran")}
                  style={{
                    padding: "7px 10px",
                    borderRadius: "8px",
                    border: "none",
                    fontSize: "0.78rem",
                    fontWeight: "700",
                    cursor: "pointer",
                    backgroundColor: activeTab === "kehadiran" ? "var(--primary)" : "transparent",
                    color: activeTab === "kehadiran" ? "#ffffff" : "var(--text-secondary)",
                    transition: "all 0.15s ease",
                  }}
                >
                  📅 Kehadiran ({studentSummary.pertemuan.length})
                </button>
              </div>

              {/* Tab Content */}
              {activeTab === "nilai" ? (
                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  {(kelas.kolomNilai || []).length === 0 ? (
                    <div
                      style={{
                        padding: "20px",
                        textAlign: "center",
                        borderRadius: "12px",
                        backgroundColor: "var(--bg-primary)",
                        color: "var(--text-muted)",
                        fontSize: "0.82rem",
                      }}
                    >
                      Belum ada komponen nilai di kelas ini.
                    </div>
                  ) : (
                    (kelas.kolomNilai || []).map((col) => {
                      const colRes = getColPureScore(student, col, studentSummary.skema);
                      const groupScoreDisplay =
                        colRes.isFilled && colRes.score !== null
                          ? formatScore(colRes.score)
                          : "—";

                      if (col.isGroup && Array.isArray(col.subKolom)) {
                        return (
                          <div
                            key={col.id}
                            style={{
                              borderRadius: "12px",
                              backgroundColor: "var(--bg-primary)",
                              border: "1px solid var(--border-color)",
                              overflow: "hidden",
                            }}
                          >
                            <div
                              style={{
                                padding: "9px 12px",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: "8px",
                                backgroundColor: "var(--bg-tertiary)",
                                borderBottom: "1px solid var(--border-color)",
                              }}
                            >
                              <div style={{ display: "flex", alignItems: "center", gap: "6px", minWidth: 0 }}>
                                <span style={{ fontSize: "0.8rem", fontWeight: "800", color: "var(--text-primary)" }}>
                                  {col.nama}
                                </span>
                                <span style={{ fontSize: "0.68rem", fontWeight: "700", color: "var(--text-muted)" }}>
                                  ({col.bobot}%)
                                </span>
                              </div>
                              <span
                                style={{
                                  fontSize: "0.84rem",
                                  fontWeight: "800",
                                  color: colRes.isFilled ? "var(--primary)" : "var(--text-muted)",
                                }}
                              >
                                {groupScoreDisplay}
                              </span>
                            </div>

                            <div style={{ display: "flex", flexDirection: "column" }}>
                              {col.subKolom.map((sub, idx) => {
                                const rawVal = student.nilai?.[sub.id];
                                const isFilled = rawVal !== undefined && rawVal !== null && rawVal !== "";
                                const numVal = isFilled ? Number(rawVal) : null;
                                const { activeRemedial } = getCellOriginalGrade(student, sub.id);
                                const note = student.nilai?.[`${sub.id}_catatan`];
                                const belowKkm = isFilled && numVal < studentSummary.kkm;

                                return (
                                  <div
                                    key={sub.id}
                                    style={{
                                      padding: "8px 12px",
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "space-between",
                                      gap: "10px",
                                      borderTop: idx > 0 ? "1px solid var(--border-color)" : "none",
                                    }}
                                  >
                                    <div style={{ minWidth: 0, flex: 1 }}>
                                      <div style={{ fontSize: "0.78rem", fontWeight: "600", color: "var(--text-primary)" }}>
                                        {sub.nama}
                                      </div>
                                      {activeRemedial && (
                                        <div style={{ fontSize: "0.68rem", color: "#8b5cf6", fontWeight: "700", marginTop: "2px" }}>
                                          ✨ Remedial: {formatScore(activeRemedial.nilaiAwal)} → {formatScore(activeRemedial.nilaiAkhir)}
                                        </div>
                                      )}
                                      {note && (
                                        <div style={{ fontSize: "0.69rem", color: "var(--text-muted)", marginTop: "2px", fontStyle: "italic" }}>
                                          💬 {note}
                                        </div>
                                      )}
                                    </div>
                                    <span
                                      style={{
                                        minWidth: "42px",
                                        textAlign: "center",
                                        padding: "3px 8px",
                                        borderRadius: "8px",
                                        fontSize: "0.8rem",
                                        fontWeight: "800",
                                        backgroundColor: !isFilled
                                          ? "var(--bg-tertiary)"
                                          : belowKkm
                                          ? "rgba(239, 68, 68, 0.12)"
                                          : "rgba(16, 185, 129, 0.12)",
                                        color: !isFilled
                                          ? "var(--text-muted)"
                                          : belowKkm
                                          ? "#ef4444"
                                          : "#10b981",
                                      }}
                                    >
                                      {isFilled ? formatScore(numVal) : "—"}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      }

                      const { activeRemedial } = col.isPresensi ? { activeRemedial: null } : getCellOriginalGrade(student, col.id);
                      const note = student.nilai?.[`${col.id}_catatan`];
                      const belowKkm = !col.isPresensi && colRes.isFilled && colRes.score < studentSummary.kkm;

                      return (
                        <div
                          key={col.id}
                          style={{
                            padding: "9px 12px",
                            borderRadius: "12px",
                            backgroundColor: "var(--bg-primary)",
                            border: "1px solid var(--border-color)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "10px",
                          }}
                        >
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                              <span style={{ fontSize: "0.8rem", fontWeight: "700", color: "var(--text-primary)" }}>
                                {col.nama}
                              </span>
                              <span style={{ fontSize: "0.68rem", fontWeight: "700", color: "var(--text-muted)" }}>
                                ({col.bobot}%{col.isPresensi ? " • Presensi" : ""})
                              </span>
                            </div>
                            {activeRemedial && (
                              <div style={{ fontSize: "0.68rem", color: "#8b5cf6", fontWeight: "700", marginTop: "2px" }}>
                                ✨ Remedial: {formatScore(activeRemedial.nilaiAwal)} → {formatScore(activeRemedial.nilaiAkhir)}
                              </div>
                            )}
                            {note && (
                              <div style={{ fontSize: "0.69rem", color: "var(--text-muted)", marginTop: "2px", fontStyle: "italic" }}>
                                💬 {note}
                              </div>
                            )}
                          </div>
                          <span
                            style={{
                              minWidth: "42px",
                              textAlign: "center",
                              padding: "3px 8px",
                              borderRadius: "8px",
                              fontSize: "0.82rem",
                              fontWeight: "800",
                              backgroundColor: !colRes.isFilled
                                ? "var(--bg-tertiary)"
                                : belowKkm
                                ? "rgba(239, 68, 68, 0.12)"
                                : "rgba(16, 185, 129, 0.12)",
                              color: !colRes.isFilled
                                ? "var(--text-muted)"
                                : belowKkm
                                ? "#ef4444"
                                : "#10b981",
                            }}
                          >
                            {groupScoreDisplay}
                          </span>
                        </div>
                      );
                    })
                  )}

                  {(studentSummary.katrol !== 0 || studentSummary.norm !== 0 || studentSummary.totalBonusPts > 0 || student.catatan) && (
                    <div
                      style={{
                        padding: "9px 12px",
                        borderRadius: "12px",
                        backgroundColor: "var(--bg-primary)",
                        border: "1px dashed var(--border-color)",
                        display: "flex",
                        flexDirection: "column",
                        gap: "5px",
                        fontSize: "0.73rem",
                        color: "var(--text-secondary)",
                      }}
                    >
                      {(studentSummary.katrol !== 0 || studentSummary.norm !== 0 || studentSummary.totalBonusPts > 0) && (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                          <span style={{ fontWeight: "700", color: "var(--text-primary)" }}>Penyesuaian:</span>
                          {studentSummary.norm !== 0 && (
                            <span style={{ fontWeight: "700", color: "#3b82f6" }}>
                              📐 Normalisasi {formatSignedScore(studentSummary.norm)}
                            </span>
                          )}
                          {studentSummary.katrol !== 0 && (
                            <span style={{ fontWeight: "700", color: "#8b5cf6" }}>
                              🎚️ Katrol {formatSignedScore(studentSummary.katrol)}
                            </span>
                          )}
                          {studentSummary.totalBonusPts > 0 && (
                            <span style={{ fontWeight: "700", color: "#f59e0b" }}>
                              ⭐ Bonus +{formatScore(studentSummary.totalBonusPts)}
                            </span>
                          )}
                        </div>
                      )}
                      {student.catatan && (
                        <div style={{ lineHeight: "1.4" }}>
                          <strong style={{ color: "var(--text-primary)" }}>Catatan:</strong> {student.catatan}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  {/* Attendance Count Pills */}
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
                      gap: "6px",
                    }}
                  >
                    {["H", "I", "S", "A", "D"].map((code) => {
                      const m = PRESENSI_META[code];
                      return (
                        <div
                          key={code}
                          style={{
                            padding: "6px 4px",
                            borderRadius: "10px",
                            backgroundColor: m.bg,
                            textAlign: "center",
                          }}
                        >
                          <div style={{ fontSize: "0.66rem", fontWeight: "700", color: m.color }}>
                            {m.label}
                          </div>
                          <div style={{ fontSize: "0.92rem", fontWeight: "900", color: m.color }}>
                            {studentSummary.counts[code]}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {studentSummary.pertemuan.length === 0 ? (
                    <div
                      style={{
                        padding: "20px",
                        textAlign: "center",
                        borderRadius: "12px",
                        backgroundColor: "var(--bg-primary)",
                        color: "var(--text-muted)",
                        fontSize: "0.82rem",
                      }}
                    >
                      Belum ada pertemuan yang dicatat di kelas ini.
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                      {studentSummary.pertemuan.map((p, idx) => {
                        const statusCode = student.nilai?.[`_presensi_${p.id}`];
                        const meta = statusCode ? PRESENSI_META[statusCode] : null;
                        return (
                          <div
                            key={p.id}
                            style={{
                              padding: "8px 12px",
                              borderRadius: "11px",
                              backgroundColor: "var(--bg-primary)",
                              border: "1px solid var(--border-color)",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: "10px",
                            }}
                          >
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div style={{ fontSize: "0.8rem", fontWeight: "700", color: "var(--text-primary)" }}>
                                {p.nama || `Pertemuan ${idx + 1}`}
                              </div>
                              {p.tanggal && (
                                <div style={{ fontSize: "0.69rem", color: "var(--text-muted)", marginTop: "1px" }}>
                                  {formatTanggal(p.tanggal)}
                                </div>
                              )}
                            </div>
                            <span
                              style={{
                                padding: "3px 10px",
                                borderRadius: "999px",
                                fontSize: "0.72rem",
                                fontWeight: "800",
                                backgroundColor: meta ? meta.bg : "var(--bg-tertiary)",
                                color: meta ? meta.color : "var(--text-muted)",
                                whiteSpace: "nowrap",
                              }}
                            >
                              {meta ? meta.label : "Kosong"}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Parent Watch Link Preview Box (if generated) */}
            {(parentShareState.token || parentShareState.error) && (
              <div style={{ padding: "10px 14px", borderTop: "1px solid var(--border-color)", backgroundColor: parentShareState.error ? "rgba(239,68,68,0.08)" : "rgba(16,185,129,0.08)", fontSize: "0.76rem", display: "flex", flexDirection: "column", gap: "6px" }}>
                {parentShareState.error ? (
                  <span style={{ color: "#dc2626", fontWeight: "700" }}>{parentShareState.error}</span>
                ) : (
                  <>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <span style={{ fontWeight: "800", color: "#059669" }}>
                        👨‍👩‍👧 Link Pantau Orang Tua Aktif • Kode: <strong style={{ letterSpacing: "1px" }}>{parentShareState.passcode}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          const origin = typeof window !== "undefined" ? window.location.origin : "";
                          const shareUrl = `${origin}/pantau?t=${parentShareState.token}`;
                          const msg = `Halo Bapak/Ibu wali murid ${student.nama}, berikut tautan untuk memantau perkembangan belajar (${kelas.mataPelajaran} - ${kelas.nama}):\n${shareUrl}\n\nKode Akses 4 Digit: ${parentShareState.passcode}`;
                          try {
                            await navigator.clipboard.writeText(msg);
                            setParentShareState((p) => ({ ...p, copied: true }));
                          } catch (_) {}
                        }}
                        style={{ padding: "4px 10px", borderRadius: "7px", border: "1px solid rgba(16,185,129,0.35)", backgroundColor: "var(--bg-primary)", color: "#059669", fontWeight: "700", fontSize: "0.72rem", cursor: "pointer" }}
                      >
                        {parentShareState.copied ? "✅ Tersalin" : "📋 Salin Pesan WA"}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Footer */}
            <div
              style={{
                padding: "11px 16px 14px 16px",
                borderTop: "1px solid var(--border-color)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "8px",
                flexWrap: "wrap",
              }}
            >
              <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                <Link
                  href={`/guru/kelas/${kelas.id}`}
                  style={{
                    padding: "7px 13px",
                    borderRadius: "9px",
                    backgroundColor: "rgba(59, 130, 246, 0.1)",
                    border: "1px solid rgba(59, 130, 246, 0.25)",
                    color: "var(--primary)",
                    fontSize: "0.78rem",
                    fontWeight: "800",
                    textDecoration: "none",
                  }}
                >
                  Buka Kelas ↗
                </Link>
                <button
                  type="button"
                  onClick={handleGenerateParentLink}
                  disabled={parentShareState.loading}
                  style={{
                    padding: "7px 12px",
                    borderRadius: "9px",
                    backgroundColor: "rgba(139, 92, 246, 0.1)",
                    border: "1px solid rgba(139, 92, 246, 0.28)",
                    color: "#7c3aed",
                    fontSize: "0.76rem",
                    fontWeight: "800",
                    cursor: "pointer",
                  }}
                >
                  {parentShareState.loading ? "Menyiapkan..." : "👨‍👩‍👧 Link Ortu"}
                </button>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="btn btn-secondary"
                style={{ padding: "7px 16px", fontSize: "0.78rem", borderRadius: "9px" }}
              >
                Tutup
              </button>
            </div>
          </>
        )}
      </div>

      {photoModalOpen && student && (
        <PhotoCropUploadModal
          isOpen={photoModalOpen}
          onClose={() => setPhotoModalOpen(false)}
          title={`Foto Profil: ${student.nama}`}
          subtitle={`NISN: ${student.nisn} • Disimpan & dikunci otomatis sebagai foto resmi`}
          currentUrl={student.fotoUrl}
          name={student.nama}
          rounded="md"
          allowCamera={true}
          defaultCameraFacing="environment"
          allowBackgroundEdit={true}
          canDelete={Boolean(student.fotoUrl) && !kelas?.archived}
          onUploadFile={async (compressedFile) => {
            const fd = new FormData();
            fd.append("nisn", student.nisn);
            fd.append("lock", "true");
            fd.append("file", compressedFile);
            const res = await fetch(`/api/kelas/${kelasId}/siswa/foto`, {
              method: "POST",
              body: fd,
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || "Gagal mengunggah foto siswa.");
            setKelas((prev) =>
              prev
                ? {
                    ...prev,
                    siswa: (prev.siswa || []).map((s) =>
                      String(s.nisn) === String(student.nisn)
                        ? {
                            ...s,
                            fotoUrl: data.fotoUrl,
                            fotoSource: data.fotoSource || "guru",
                            fotoLocked: Boolean(data.fotoLocked),
                          }
                        : s
                    ),
                  }
                : prev
            );
          }}
          onDeletePhoto={async () => {
            const res = await fetch(`/api/kelas/${kelasId}/siswa/foto`, {
              method: "DELETE",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ nisn: student.nisn, lockAfterDelete: false }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || "Gagal menghapus foto siswa.");
            setKelas((prev) =>
              prev
                ? {
                    ...prev,
                    siswa: (prev.siswa || []).map((s) =>
                      String(s.nisn) === String(student.nisn)
                        ? {
                            ...s,
                            fotoUrl: null,
                            fotoSource: "guru",
                            fotoLocked: Boolean(data.fotoLocked),
                          }
                        : s
                    ),
                  }
                : prev
            );
          }}
        />
      )}
    </div>
  );
}
