"use client";

import React, { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useConfirm } from "@/components/ConfirmProvider";
import { exportSemesterExcelBundle } from "@/lib/semesterBundleExport";
import { getExpectedAcademicTerm } from "@/lib/semesterPhase";

const emptySubscribe = () => () => {};

const ROMAN_LEVELS = { 7: "VII", 8: "VIII", 9: "IX", 10: "X", 11: "XI", 12: "XII" };

function previewNextClassName(cls, incrementTingkatan) {
  const oldT = Number(cls?.tingkatan);
  if (!incrementTingkatan || !Number.isFinite(oldT) || oldT >= 12) return cls?.nama || "";
  const nextT = oldT + 1;
  let nextName = String(cls?.nama || "");
  const oldR = ROMAN_LEVELS[oldT];
  const nextR = ROMAN_LEVELS[nextT];
  if (oldR && nextR) {
    const romanRegex = new RegExp(`^${oldR}\\b`, "i");
    if (romanRegex.test(nextName.trim())) {
      nextName = nextName.trim().replace(romanRegex, nextR);
    }
  }
  const numRegex = new RegExp(`^${oldT}\\b`);
  if (numRegex.test(nextName.trim())) {
    nextName = nextName.trim().replace(numRegex, String(nextT));
  }
  return nextName;
}

export default function SemesterWizardModal({
  isOpen,
  onClose,
  initialMode = "finalize", // 'finalize' | 'prepare'
  initialSelectedIds = [],
  activeClasses = [],
  readinessByClassId = {},
  onCompleted,
}) {
  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const { alertAsync, showSuccess } = useConfirm();

  const [mode, setMode] = useState(initialMode);
  const [selectedIds, setSelectedIds] = useState(
    () =>
      new Set(
        initialSelectedIds && initialSelectedIds.length > 0
          ? initialSelectedIds
          : activeClasses.map((c) => c.id)
      )
  );

  // Archive loading for 'prepare' mode
  const [includeArchived, setIncludeArchived] = useState(false);
  const [allClassesWithArchive, setAllClassesWithArchive] = useState(null);
  const [loadingArchive, setLoadingArchive] = useState(false);

  // Finalize options
  const [doBackup, setDoBackup] = useState(true);
  const [doPublish, setDoPublish] = useState(true);
  const [doDownloadBundle, setDoDownloadBundle] = useState(true);
  const [doArchive, setDoArchive] = useState(false);
  const [continueToPrepare, setContinueToPrepare] = useState(false);
  const [handoffNotice, setHandoffNotice] = useState("");

  // Prepare (New Semester) options
  const expectedTerm = useMemo(() => getExpectedAcademicTerm(), []);
  const currentYear = new Date().getFullYear();
  const taOptions = useMemo(() => {
    const opts = [];
    for (let i = -1; i <= 2; i++) {
      const y = currentYear + i;
      opts.push(`${y}/${y + 1}`);
    }
    return opts;
  }, [currentYear]);

  const [targetTahunAjaran, setTargetTahunAjaran] = useState(expectedTerm.tahunAjaran);
  const [targetSemester, setTargetSemester] = useState(
    expectedTerm.semester === "Ganjil" ? "Genap" : "Ganjil"
  );
  const [incrementTingkatan, setIncrementTingkatan] = useState(false);
  const [copyComponents, setCopyComponents] = useState(true);
  const [studentMode, setStudentMode] = useState("copy"); // 'copy' | 'bank' | 'empty'

  // Execution states
  const [isRunning, setIsRunning] = useState(false);
  const [progressMsg, setProgressMsg] = useState("");
  const [resultSummary, setResultSummary] = useState(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !isRunning) onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isOpen, isRunning, onClose]);

  const handleToggleIncludeArchived = async (checked) => {
    setIncludeArchived(checked);
    if (checked && !allClassesWithArchive) {
      setLoadingArchive(true);
      try {
        const res = await fetch("/api/kelas?archived=all");
        if (res.ok) {
          const data = await res.json();
          setAllClassesWithArchive(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        console.error("Failed loading archived classes:", err);
      } finally {
        setLoadingArchive(false);
      }
    }
  };

  const sourceList = useMemo(() => {
    if (mode === "prepare" && includeArchived && Array.isArray(allClassesWithArchive)) {
      return allClassesWithArchive;
    }
    return activeClasses;
  }, [mode, includeArchived, allClassesWithArchive, activeClasses]);

  const selectedList = useMemo(
    () => sourceList.filter((c) => selectedIds.has(c.id)),
    [sourceList, selectedIds]
  );

  const toggleOne = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = () => {
    setSelectedIds(new Set(sourceList.map((c) => c.id)));
  };

  const clearAll = () => {
    setSelectedIds(new Set());
  };

  // Pre-flight & exception-based readiness analysis for finalize mode
  const finalizePreFlight = useMemo(() => {
    let incompleteCount = 0;
    let belowKkmTotal = 0;
    let unbackedCount = 0;
    let unpublishedCount = 0;
    let latestBackupMs = 0;
    selectedList.forEach((c) => {
      const r = readinessByClassId[c.id];
      if (!r || r.needsSetup || r.fillRate < 100) incompleteCount++;
      if (r?.belowKkmCount > 0) belowKkmTotal += r.belowKkmCount;
      if (!r?.isPublished) unpublishedCount++;
      if (!r?.lastBackupAt) {
        unbackedCount++;
      } else {
        const ms = new Date(r.lastBackupAt).getTime();
        if (Number.isFinite(ms) && ms > latestBackupMs) latestBackupMs = ms;
      }
    });
    const latestBackupStr = latestBackupMs > 0
      ? new Date(latestBackupMs).toLocaleDateString("id-ID", { day: "numeric", month: "short" })
      : null;
    return {
      totalCount: selectedList.length,
      incompleteCount,
      belowKkmTotal,
      unbackedCount,
      unpublishedCount,
      publishedCount: Math.max(0, selectedList.length - unpublishedCount),
      latestBackupStr,
    };
  }, [selectedList, readinessByClassId]);

  const willPublishNow = doPublish && finalizePreFlight.unpublishedCount > 0;
  const hasFinalizeAction = doBackup || willPublishNow || doDownloadBundle || doArchive;

  const finalizeButtonLabel = useMemo(() => {
    const n = selectedList.length;
    if (n === 0) return "Pilih Minimal 1 Kelas";
    if (!hasFinalizeAction) return "Pilih Minimal 1 Langkah";
    if (doArchive && (doBackup || doDownloadBundle || willPublishNow)) {
      return `🎓 Amankan & Arsipkan (${n} Kelas)`;
    }
    if (doArchive) return `📁 Arsipkan ${n} Kelas`;
    if (willPublishNow && (doBackup || doDownloadBundle)) {
      return `🌐 Rilis & Amankan (${n} Kelas)`;
    }
    if (willPublishNow) return `🌐 Rilis Nilai (${finalizePreFlight.unpublishedCount} Kelas)`;
    return `🛡️ Amankan Dokumen (${n} Kelas)`;
  }, [selectedList.length, hasFinalizeAction, doArchive, doBackup, doDownloadBundle, willPublishNow, finalizePreFlight.unpublishedCount]);

  const handleRunFinalize = async () => {
    if (selectedList.length === 0) {
      await alertAsync("Pilih minimal 1 kelas terlebih dahulu.");
      return;
    }
    if (!hasFinalizeAction) {
      await alertAsync("Pilih minimal 1 langkah penutupan semester yang akan dijalankan.");
      return;
    }

    const ids = selectedList.map((c) => c.id);
    setIsRunning(true);
    setResultSummary(null);
    const logs = [];

    try {
      if (doBackup) {
        setProgressMsg("Menyimpan snapshot cadangan kelas terpilih...");
        const res = await fetch("/api/kelas/batch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "backup", kelasIds: ids }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Gagal mem-backup kelas.");
        logs.push(`💾 Cadangan snapshot disimpan: ${data.successCount} kelas`);
      }

      if (willPublishNow) {
        const privatIds = selectedList
          .filter((c) => !readinessByClassId[c.id]?.isPublished)
          .map((c) => c.id);
        if (privatIds.length > 0) {
          setProgressMsg(`Merilis Nilai Akhir untuk ${privatIds.length} kelas privat...`);
          const res = await fetch("/api/kelas/batch", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "publish", kelasIds: privatIds }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Gagal merilis nilai.");
          logs.push(`🌐 Nilai Akhir dirilis ke portal siswa: ${data.successCount} kelas`);
        }
      }

      if (doDownloadBundle) {
        setProgressMsg("Menyiapkan bundel Leger Excel (.xlsx)...");
        const resAll = await fetch("/api/kelas?archived=all");
        if (resAll.ok) {
          const allData = await resAll.json();
          const idSet = new Set(ids);
          const fullSelected = (allData || []).filter((k) => idSet.has(k.id));
          if (fullSelected.length > 0) {
            exportSemesterExcelBundle(fullSelected);
            logs.push(`📦 Bundel Leger Excel diunduh (${fullSelected.length} kelas, 4 sheet)`);
          }
        }
      }

      if (doArchive) {
        setProgressMsg("Memindahkan kelas terpilih ke Arsip...");
        const res = await fetch("/api/kelas/batch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "archive", kelasIds: ids }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Gagal mengarsipkan kelas.");
        logs.push(`📁 Dipindahkan ke Arsip (dapat dipulihkan kapan saja): ${data.successCount} kelas`);
      }

      if (onCompleted) await onCompleted();

      if (continueToPrepare) {
        if (doArchive) {
          await handleToggleIncludeArchived(true);
        }
        setSelectedIds(new Set(ids));
        setMode("prepare");
        setResultSummary(null);
        setHandoffNotice(logs.join(" • "));
        showSuccess("Penutupan semester selesai! Lanjutkan buat kelas semester baru.");
      } else {
        setResultSummary({
          type: "finalize",
          logs,
          clonedIds: ids,
        });
        showSuccess("Tutup & arsip semester selesai dijalankan!");
      }
    } catch (err) {
      console.error("Finalize wizard failed:", err);
      await alertAsync(err.message || "Terjadi kesalahan saat memproses penutupan semester.");
    } finally {
      setIsRunning(false);
      setProgressMsg("");
    }
  };

  const handleRunPrepare = async () => {
    if (selectedList.length === 0) {
      await alertAsync("Pilih minimal 1 kelas asal terlebih dahulu.");
      return;
    }
    if (!targetTahunAjaran.trim() || !targetSemester.trim()) {
      await alertAsync("Tahun Ajaran dan Semester tujuan wajib diisi.");
      return;
    }

    setIsRunning(true);
    setProgressMsg(`Membuat ${selectedList.length} kelas untuk semester baru...`);
    setResultSummary(null);

    try {
      const res = await fetch("/api/kelas/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "clone",
          kelasIds: selectedList.map((c) => c.id),
          targetTahunAjaran: targetTahunAjaran.trim(),
          targetSemester: targetSemester.trim(),
          incrementTingkatan,
          copyComponents,
          studentMode,
        }),
      });

      const data = await res.json();
      if (!res.ok && (!data.results || data.results.length === 0)) {
        throw new Error(data.error || data.errors?.[0] || "Gagal membuat kelas semester baru.");
      }

      const logs = [
        `🌱 Berhasil membuat ${data.successCount || 0} kelas baru untuk TA ${targetTahunAjaran} (${targetSemester}).`,
      ];
      if (data.errors?.length > 0) {
        logs.push(`⚠️ ${data.errors.length} kelas dilewati: ${data.errors.join(" | ")}`);
      }

      setResultSummary({
        type: "prepare",
        logs,
        createdResults: data.results || [],
      });
      if (onCompleted) await onCompleted();
      if ((data.successCount || 0) > 0) {
        showSuccess(`${data.successCount} kelas semester baru berhasil dibuat!`);
      }
    } catch (err) {
      console.error("Prepare wizard failed:", err);
      await alertAsync(err.message || "Gagal menyiapkan kelas semester baru.");
    } finally {
      setIsRunning(false);
      setProgressMsg("");
    }
  };

  if (!isOpen || !mounted) return null;

  const content = (
    <div
      className="modal-backdrop animate-fade-in"
      onClick={() => !isRunning && onClose()}
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(0,0,0,0.56)",
        backdropFilter: "blur(5px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 99990,
        padding: "clamp(10px, 2vw, 20px)",
      }}
    >
      <div
        className="glass-card"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: "860px",
          maxHeight: "92dvh",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          background: "var(--bg-primary)",
          borderRadius: "16px",
          padding: 0,
          border: "1px solid var(--border-focus)",
          boxShadow: "0 24px 56px rgba(0,0,0,0.28)",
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
          <div>
            <h3 style={{ margin: 0, fontSize: "clamp(1rem, 3vw, 1.2rem)", fontWeight: 800 }}>
              {mode === "finalize" ? "🎓 Tutup & Arsipkan Semester" : "🌱 Siapkan Kelas Semester Baru"}
            </h3>
            <p style={{ margin: "3px 0 0 0", fontSize: "0.78rem", color: "var(--text-muted)" }}>
              {mode === "finalize"
                ? "Pastikan nilai siap, amankan bukti leger Excel & cadangan, lalu arsipkan kelas lama sebelum masuk semester baru."
                : "Gandakan struktur komponen, bobot, & daftar siswa dari kelas sebelumnya agar tidak mengetik ulang dari nol."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => !isRunning && onClose()}
            disabled={isRunning}
            style={{
              background: "var(--bg-tertiary)",
              border: "1px solid var(--border-color)",
              borderRadius: "8px",
              width: "34px",
              height: "34px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: isRunning ? "not-allowed" : "pointer",
              color: "var(--text-secondary)",
              fontSize: "1rem",
            }}
          >
            ✕
          </button>
        </div>

        {/* Mode Switcher */}
        <div
          style={{
            padding: "10px 20px",
            borderBottom: "1px solid var(--border-color)",
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: "8px",
            backgroundColor: "var(--bg-primary)",
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            disabled={isRunning}
            onClick={() => {
              setMode("finalize");
              setResultSummary(null);
              setHandoffNotice("");
            }}
            className={mode === "finalize" ? "btn btn-primary" : "btn btn-secondary"}
            style={{ justifyContent: "center", fontSize: "0.8rem", fontWeight: 700, padding: "8px 10px" }}
          >
            🎓 1. Tutup Semester Lama
          </button>
          <button
            type="button"
            disabled={isRunning}
            onClick={() => {
              setMode("prepare");
              setResultSummary(null);
            }}
            className={mode === "prepare" ? "btn btn-primary" : "btn btn-secondary"}
            style={{
              justifyContent: "center",
              fontSize: "0.8rem",
              fontWeight: 700,
              padding: "8px 10px",
              backgroundColor: mode === "prepare" ? "#10b981" : undefined,
              borderColor: mode === "prepare" ? "#10b981" : undefined,
            }}
          >
            🌱 2. Buka Semester Baru
          </button>
        </div>

        {/* Body */}
        <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "18px 20px", display: "flex", flexDirection: "column", gap: "16px" }}>
          {handoffNotice && mode === "prepare" && !resultSummary && (
            <div
              className="animate-fade-in"
              style={{
                padding: "10px 14px",
                borderRadius: "10px",
                backgroundColor: "rgba(16, 185, 129, 0.1)",
                border: "1px solid rgba(16, 185, 129, 0.3)",
                fontSize: "0.8rem",
                color: "#059669",
                fontWeight: 600,
              }}
            >
              ✅ Penutupan selesai ({handoffNotice}). Sekarang atur kelas untuk semester berikutnya di bawah ini:
            </div>
          )}
          {resultSummary ? (
            <div
              className="animate-fade-in"
              style={{
                padding: "20px",
                borderRadius: "12px",
                backgroundColor: "rgba(16, 185, 129, 0.08)",
                border: "1px solid rgba(16, 185, 129, 0.3)",
                display: "flex",
                flexDirection: "column",
                gap: "12px",
              }}
            >
              <div style={{ fontSize: "1.05rem", fontWeight: 800, color: "#10b981" }}>
                ✅ Proses Selesai!
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "6px", fontSize: "0.86rem", color: "var(--text-primary)" }}>
                {resultSummary.logs.map((line, i) => (
                  <div key={i}>{line}</div>
                ))}
              </div>
              <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", marginTop: "6px" }}>
                {resultSummary.type === "finalize" && (
                  <button
                    type="button"
                    onClick={async () => {
                      await handleToggleIncludeArchived(true);
                      setMode("prepare");
                      setResultSummary(null);
                    }}
                    className="btn btn-primary"
                    style={{ backgroundColor: "#10b981", borderColor: "#10b981", fontSize: "0.84rem" }}
                  >
                    🌱 Lanjut Siapkan Semester Baru dari Kelas Ini →
                  </button>
                )}
                <button type="button" onClick={onClose} className="btn btn-secondary" style={{ fontSize: "0.84rem" }}>
                  Selesai &amp; Tutup
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Step 1: Select Classes */}
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                  <div style={{ fontWeight: 800, fontSize: "0.9rem" }}>
                    1. Pilih Kelas ({selectedList.length} / {sourceList.length} dipilih)
                  </div>
                  <div style={{ display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap" }}>
                    {mode === "prepare" && (
                      <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.78rem", color: "var(--text-secondary)", cursor: "pointer", marginRight: "6px" }}>
                        <input
                          type="checkbox"
                          checked={includeArchived}
                          onChange={(e) => handleToggleIncludeArchived(e.target.checked)}
                          disabled={isRunning || loadingArchive}
                        />
                        <span>{loadingArchive ? "Memuat arsip..." : "Sertakan Kelas Arsip"}</span>
                      </label>
                    )}
                    <button type="button" onClick={selectAll} disabled={isRunning} className="btn btn-secondary" style={{ padding: "4px 10px", fontSize: "0.75rem" }}>
                      Pilih Semua
                    </button>
                    <button type="button" onClick={clearAll} disabled={isRunning} className="btn btn-secondary" style={{ padding: "4px 10px", fontSize: "0.75rem" }}>
                      Kosongkan
                    </button>
                  </div>
                </div>

                <div style={{ maxHeight: "220px", overflowY: "auto", border: "1px solid var(--border-color)", borderRadius: "10px", backgroundColor: "var(--bg-secondary)" }}>
                  {sourceList.length === 0 ? (
                    <div style={{ padding: "24px", textAlign: "center", color: "var(--text-muted)", fontSize: "0.84rem" }}>
                      Tidak ada kelas yang tersedia.
                    </div>
                  ) : (
                    sourceList.map((cls, idx) => {
                      const checked = selectedIds.has(cls.id);
                      const r = readinessByClassId[cls.id];
                      return (
                        <label
                          key={cls.id}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "10px",
                            padding: "10px 12px",
                            borderBottom: idx < sourceList.length - 1 ? "1px solid var(--border-color)" : "none",
                            cursor: isRunning ? "not-allowed" : "pointer",
                            backgroundColor: checked ? "rgba(59, 130, 246, 0.06)" : "transparent",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleOne(cls.id)}
                              disabled={isRunning}
                            />
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontWeight: 700, fontSize: "0.85rem", color: "var(--text-primary)" }}>
                                {cls.nama}{" "}
                                {cls.archived && (
                                  <span style={{ fontSize: "0.68rem", padding: "1px 6px", borderRadius: "4px", backgroundColor: "var(--bg-tertiary)", color: "var(--text-muted)" }}>
                                    Arsip
                                  </span>
                                )}
                              </div>
                              <div style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>
                                {cls.mataPelajaran} • {cls.tahunAjaran} ({cls.semester}) • {(cls.siswa || []).length} siswa
                              </div>
                            </div>
                          </div>

                          {mode === "finalize" && r && (
                            <div style={{ display: "flex", gap: "5px", flexWrap: "wrap", justifyContent: "flex-end", flexShrink: 0 }}>
                              <span
                                style={{
                                  fontSize: "0.68rem",
                                  fontWeight: 700,
                                  padding: "2px 6px",
                                  borderRadius: "5px",
                                  backgroundColor: r.fillRate === 100 ? "rgba(16,185,129,0.12)" : "rgba(59,130,246,0.12)",
                                  color: r.fillRate === 100 ? "#10b981" : "#3b82f6",
                                }}
                              >
                                Terisi {r.fillRate}%
                              </span>
                              {r.belowKkmCount > 0 && (
                                <span style={{ fontSize: "0.68rem", fontWeight: 700, padding: "2px 6px", borderRadius: "5px", backgroundColor: "rgba(239,68,68,0.12)", color: "#ef4444" }}>
                                  {r.belowKkmCount} &lt; KKM
                                </span>
                              )}
                              <span style={{ fontSize: "0.68rem", fontWeight: 700, padding: "2px 6px", borderRadius: "5px", backgroundColor: r.isPublished ? "rgba(16,185,129,0.12)" : "var(--bg-primary)", color: r.isPublished ? "#10b981" : "var(--text-muted)", border: "1px solid var(--border-color)" }}>
                                {r.isPublished ? "Publik" : "Privat"}
                              </span>
                            </div>
                          )}

                          {mode === "prepare" && (
                            <div style={{ fontSize: "0.74rem", fontWeight: 700, color: "#10b981", flexShrink: 0, textAlign: "right" }}>
                              → {previewNextClassName(cls, incrementTingkatan)}
                            </div>
                          )}
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Step 2: Mode Specific Config */}
              {mode === "finalize" ? (
                <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                  {/* 2A. Status Kelayakan & Publikasi (State-Aware) */}
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                    <div style={{ fontWeight: 800, fontSize: "0.88rem" }}>
                      2. Cek Kesiapan &amp; Visibilitas Nilai
                    </div>

                    {selectedList.length > 0 && (
                      finalizePreFlight.unpublishedCount === 0 ? (
                        <div
                          style={{
                            padding: "10px 12px",
                            borderRadius: "10px",
                            backgroundColor: "rgba(16, 185, 129, 0.08)",
                            border: "1px solid rgba(16, 185, 129, 0.25)",
                            fontSize: "0.8rem",
                            color: "#059669",
                            fontWeight: 600,
                          }}
                        >
                          ✅ Semua kelas terpilih ({finalizePreFlight.totalCount}/{finalizePreFlight.totalCount}) sudah berstatus <strong>Publik</strong> — siswa sudah bisa melihat nilainya.
                        </div>
                      ) : (
                        <label
                          style={{
                            display: "flex",
                            gap: "10px",
                            alignItems: "flex-start",
                            padding: "10px 12px",
                            borderRadius: "10px",
                            backgroundColor: doPublish ? "rgba(59, 130, 246, 0.07)" : "var(--bg-secondary)",
                            border: doPublish ? "1px solid rgba(59, 130, 246, 0.35)" : "1px solid var(--border-color)",
                            cursor: isRunning ? "not-allowed" : "pointer",
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={doPublish}
                            onChange={(e) => setDoPublish(e.target.checked)}
                            disabled={isRunning}
                            style={{ marginTop: "3px" }}
                          />
                          <div>
                            <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--text-primary)" }}>
                              🌐 Rilis Nilai Akhir untuk {finalizePreFlight.unpublishedCount} Kelas Privat
                            </div>
                            <div style={{ fontSize: "0.73rem", color: "var(--text-muted)", marginTop: "2px" }}>
                              {finalizePreFlight.publishedCount > 0
                                ? `${finalizePreFlight.publishedCount} kelas lainnya sudah publik. Centang agar siswa di kelas privat juga dapat melihat nilainya.`
                                : "Siswa di kelas terpilih akan langsung dapat melihat Nilai Akhir di portal cek nilai."}
                            </div>
                          </div>
                        </label>
                      )
                    )}

                    {(finalizePreFlight.belowKkmTotal > 0 || finalizePreFlight.incompleteCount > 0) && selectedList.length > 0 && (
                      <div
                        style={{
                          padding: "10px 12px",
                          borderRadius: "10px",
                          backgroundColor: "rgba(245, 158, 11, 0.08)",
                          border: "1px solid rgba(245, 158, 11, 0.3)",
                          fontSize: "0.79rem",
                          color: "var(--text-secondary)",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          flexWrap: "wrap",
                          gap: "8px",
                        }}
                      >
                        <div>
                          <strong style={{ color: "#d97706" }}>⚠️ Catatan Kesiapan:</strong>{" "}
                          {finalizePreFlight.incompleteCount > 0 && `${finalizePreFlight.incompleteCount} kelas belum terisi 100%`}
                          {finalizePreFlight.incompleteCount > 0 && finalizePreFlight.belowKkmTotal > 0 && " • "}
                          {finalizePreFlight.belowKkmTotal > 0 && `${finalizePreFlight.belowKkmTotal} siswa masih < KKM`}
                        </div>
                        {finalizePreFlight.belowKkmTotal > 0 && (
                          <Link href="/guru/remedial" onClick={onClose} style={{ fontSize: "0.75rem", fontWeight: 700, color: "#d97706", textDecoration: "underline" }}>
                            Buka Posko Remedial →
                          </Link>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 2B. Pengamanan Administrasi */}
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                    <div style={{ fontWeight: 800, fontSize: "0.88rem" }}>
                      3. Amankan Bukti &amp; Cadangan Administrasi
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "8px" }}>
                      <label
                        style={{
                          display: "flex",
                          gap: "10px",
                          alignItems: "flex-start",
                          padding: "10px 12px",
                          borderRadius: "10px",
                          backgroundColor: doBackup ? "rgba(59, 130, 246, 0.06)" : "var(--bg-secondary)",
                          border: doBackup ? "1px solid rgba(59, 130, 246, 0.35)" : "1px solid var(--border-color)",
                          cursor: isRunning ? "not-allowed" : "pointer",
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={doBackup}
                          onChange={(e) => setDoBackup(e.target.checked)}
                          disabled={isRunning}
                          style={{ marginTop: "3px" }}
                        />
                        <div>
                          <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--text-primary)" }}>
                            💾 Simpan Cadangan Data di Sistem
                          </div>
                          <div style={{ fontSize: "0.72rem", color: "var(--text-muted)", marginTop: "2px" }}>
                            {finalizePreFlight.unbackedCount > 0
                              ? `${finalizePreFlight.unbackedCount} kelas belum pernah dicadangkan.`
                              : `Cadangan terbaru: ${finalizePreFlight.latestBackupStr || "Tersedia"}. Simpan ulang snapshot terbaru.`}
                          </div>
                        </div>
                      </label>

                      <label
                        style={{
                          display: "flex",
                          gap: "10px",
                          alignItems: "flex-start",
                          padding: "10px 12px",
                          borderRadius: "10px",
                          backgroundColor: doDownloadBundle ? "rgba(59, 130, 246, 0.06)" : "var(--bg-secondary)",
                          border: doDownloadBundle ? "1px solid rgba(59, 130, 246, 0.35)" : "1px solid var(--border-color)",
                          cursor: isRunning ? "not-allowed" : "pointer",
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={doDownloadBundle}
                          onChange={(e) => setDoDownloadBundle(e.target.checked)}
                          disabled={isRunning}
                          style={{ marginTop: "3px" }}
                        />
                        <div>
                          <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--text-primary)" }}>
                            📦 Unduh Bundel Leger Excel (.xlsx)
                          </div>
                          <div style={{ fontSize: "0.72rem", color: "var(--text-muted)", marginTop: "2px" }}>
                            1 file Excel berisi 4 sheet (Ringkasan, Nilai, Remedial, Presensi) untuk arsip/laporan.
                          </div>
                        </div>
                      </label>
                    </div>
                  </div>

                  {/* 2C. Penutupan & Transisi */}
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                    <div style={{ fontWeight: 800, fontSize: "0.88rem" }}>
                      4. Penutupan &amp; Transisi ke Semester Baru
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "8px" }}>
                      <label
                        style={{
                          display: "flex",
                          gap: "10px",
                          alignItems: "flex-start",
                          padding: "10px 12px",
                          borderRadius: "10px",
                          backgroundColor: doArchive ? "rgba(245, 158, 11, 0.08)" : "var(--bg-secondary)",
                          border: doArchive ? "1px solid rgba(245, 158, 11, 0.4)" : "1px solid var(--border-color)",
                          cursor: isRunning ? "not-allowed" : "pointer",
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={doArchive}
                          onChange={(e) => setDoArchive(e.target.checked)}
                          disabled={isRunning}
                          style={{ marginTop: "3px" }}
                        />
                        <div>
                          <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--text-primary)" }}>
                            📁 Pindahkan ke Arsip Setelah Selesai
                          </div>
                          <div style={{ fontSize: "0.72rem", color: "var(--text-muted)", marginTop: "2px" }}>
                            Daftar aktif bersih untuk semester baru. Data tetap utuh &amp; dapat dipulihkan kapan saja dari menu Arsip.
                          </div>
                        </div>
                      </label>

                      <label
                        style={{
                          display: "flex",
                          gap: "10px",
                          alignItems: "flex-start",
                          padding: "10px 12px",
                          borderRadius: "10px",
                          backgroundColor: continueToPrepare ? "rgba(16, 185, 129, 0.08)" : "var(--bg-secondary)",
                          border: continueToPrepare ? "1px solid rgba(16, 185, 129, 0.4)" : "1px solid var(--border-color)",
                          cursor: isRunning ? "not-allowed" : "pointer",
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={continueToPrepare}
                          onChange={(e) => setContinueToPrepare(e.target.checked)}
                          disabled={isRunning}
                          style={{ marginTop: "3px" }}
                        />
                        <div>
                          <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--text-primary)" }}>
                            🌱 Lanjut Duplikat ke Semester Baru
                          </div>
                          <div style={{ fontSize: "0.72rem", color: "var(--text-muted)", marginTop: "2px" }}>
                            Otomatis membuka langkah pembuatan kelas semester berikutnya dari kelas terpilih setelah selesai.
                          </div>
                        </div>
                      </label>
                    </div>
                  </div>

                  {/* Pre-Execution Impact Summary */}
                  {selectedList.length > 0 && (
                    <div
                      style={{
                        padding: "10px 14px",
                        borderRadius: "10px",
                        backgroundColor: "var(--bg-secondary)",
                        border: "1px dashed var(--border-color)",
                        fontSize: "0.77rem",
                        color: "var(--text-secondary)",
                        lineHeight: 1.5,
                      }}
                    >
                      <strong style={{ color: "var(--text-primary)" }}>📋 Ringkasan Dampak ({selectedList.length} kelas):</strong>{" "}
                      {[
                        willPublishNow
                          ? `Merilis nilai ${finalizePreFlight.unpublishedCount} kelas privat`
                          : finalizePreFlight.unpublishedCount === 0
                            ? "Visibilitas siswa tetap (semua sudah Publik)"
                            : `${finalizePreFlight.unpublishedCount} kelas tetap Privat`,
                        doBackup ? "simpan cadangan sistem" : null,
                        doDownloadBundle ? "unduh 1 file Excel" : null,
                        doArchive ? "arsipkan ke menu Arsip (bisa dipulihkan)" : "kelas tetap di daftar aktif",
                        continueToPrepare ? "lanjut buat semester baru" : null,
                      ]
                        .filter(Boolean)
                        .join(" • ")}
                      .
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                  <div style={{ fontWeight: 800, fontSize: "0.9rem" }}>
                    2. Pengaturan Kelas Semester Baru
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "10px" }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Tahun Ajaran Tujuan</label>
                      <select
                        className="form-input"
                        value={targetTahunAjaran}
                        onChange={(e) => setTargetTahunAjaran(e.target.value)}
                        disabled={isRunning}
                      >
                        {taOptions.map((ta) => (
                          <option key={ta} value={ta}>{ta}</option>
                        ))}
                      </select>
                    </div>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Semester Tujuan</label>
                      <select
                        className="form-input"
                        value={targetSemester}
                        onChange={(e) => setTargetSemester(e.target.value)}
                        disabled={isRunning}
                      >
                        <option value="Ganjil">Ganjil</option>
                        <option value="Genap">Genap</option>
                      </select>
                    </div>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Daftar Siswa</label>
                      <select
                        className="form-input"
                        value={studentMode}
                        onChange={(e) => setStudentMode(e.target.value)}
                        disabled={isRunning}
                      >
                        <option value="copy">Salin dari kelas asal (tanpa nilai)</option>
                        <option value="bank">Tarik terbaru dari Bank Data</option>
                        <option value="empty">Kosongkan siswa (isi nanti)</option>
                      </select>
                    </div>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "8px" }}>
                    <label style={{ display: "flex", gap: "8px", alignItems: "center", padding: "9px 12px", borderRadius: "10px", backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border-color)", cursor: "pointer", fontSize: "0.82rem", fontWeight: 600 }}>
                      <input
                        type="checkbox"
                        checked={copyComponents}
                        onChange={(e) => setCopyComponents(e.target.checked)}
                        disabled={isRunning}
                      />
                      <span>Salin struktur komponen, bobot &amp; KKM</span>
                    </label>
                    <label style={{ display: "flex", gap: "8px", alignItems: "center", padding: "9px 12px", borderRadius: "10px", backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border-color)", cursor: "pointer", fontSize: "0.82rem", fontWeight: 600 }}>
                      <input
                        type="checkbox"
                        checked={incrementTingkatan}
                        onChange={(e) => setIncrementTingkatan(e.target.checked)}
                        disabled={isRunning}
                      />
                      <span>Naik tingkatan otomatis (+1, mis. X → XI)</span>
                    </label>
                  </div>
                </div>
              )}

              {isRunning && (
                <div style={{ display: "flex", flexDirection: "column", gap: "8px", padding: "12px", borderRadius: "10px", backgroundColor: "rgba(59, 130, 246, 0.08)", border: "1px solid rgba(59, 130, 246, 0.25)" }}>
                  <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--primary)", display: "flex", alignItems: "center", gap: "8px" }}>
                    <span className="btn-spinner" />
                    <span>{progressMsg || "Sedang memproses..."}</span>
                  </div>
                  <div className="progress-bar-indeterminate" style={{ color: "var(--primary)" }} />
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        {!resultSummary && (
          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              gap: "10px",
              padding: "14px 20px",
              borderTop: "1px solid var(--border-color)",
              backgroundColor: "var(--bg-secondary)",
              flexShrink: 0,
            }}
          >
            <button type="button" onClick={onClose} className="btn btn-secondary" disabled={isRunning}>
              Batal
            </button>
            {mode === "finalize" ? (
              <button
                type="button"
                onClick={handleRunFinalize}
                disabled={isRunning || selectedList.length === 0 || !hasFinalizeAction}
                className="btn btn-primary"
                style={{ fontWeight: 700 }}
              >
                {isRunning ? (
                  <>
                    <span className="btn-spinner" />
                    <span>Memproses...</span>
                  </>
                ) : (
                  finalizeButtonLabel
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleRunPrepare}
                disabled={isRunning || selectedList.length === 0}
                className="btn btn-primary"
                style={{ backgroundColor: "#10b981", borderColor: "#10b981", fontWeight: 700 }}
              >
                {isRunning ? (
                  <>
                    <span className="btn-spinner" />
                    <span>Membuat Kelas...</span>
                  </>
                ) : (
                  `🌱 Buat ${selectedList.length} Kelas Semester Baru`
                )}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(content, document.body) : null;
}
