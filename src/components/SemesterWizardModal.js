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
  const [finalizeStep, setFinalizeStep] = useState(1); // 1: Pilih Kelas, 2: Kesiapan & Visibilitas, 3: Amankan & Tutup
  const [prepareStep, setPrepareStep] = useState(1); // 1: Pilih Kelas Asal, 2: Tujuan & Pengaturan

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

  // Finalize options (focused & safe defaults)
  const [doPublish, setDoPublish] = useState(true);
  const [finalizePreset, setFinalizePreset] = useState("archive_full"); // 'archive_full' | 'keep_active'
  const [showCustomFinalize, setShowCustomFinalize] = useState(false);
  const [doBackup, setDoBackup] = useState(true);
  const [doDownloadBundle, setDoDownloadBundle] = useState(true);
  const [doArchive, setDoArchive] = useState(true);
  const [handoffNotice, setHandoffNotice] = useState("");

  // Prepare (New Semester) options — contextual default based on source classes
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

  // Detect transition context for prepare step 2 (Ganjil->Genap vs Genap->Ganjil)
  const prepareTransitionHint = useMemo(() => {
    if (selectedList.length === 0) return null;
    const ganjilCount = selectedList.filter((c) => String(c.semester || "Ganjil").toLowerCase() === "ganjil").length;
    const isMostlyFromGanjil = ganjilCount >= selectedList.length / 2;
    const isTargetGenap = targetSemester === "Genap";
    if (isMostlyFromGanjil && isTargetGenap) {
      return {
        type: "mid_year",
        title: "Transisi Tengah Tahun (Ganjil → Genap)",
        desc: "Siswa tetap berada di rombel dan tingkatan yang sama. Anda umumnya tidak perlu mencentang kenaikan tingkatan.",
      };
    }
    return {
      type: "new_year",
      title: "Transisi Tahun Ajaran Baru",
      desc: "Jika rombel tahun baru sudah diatur, pertimbangkan untuk menaikkan tingkatan (+1) atau menarik daftar siswa terbaru dari Bank Data.",
    };
  }, [selectedList, targetSemester]);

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

  const handleSelectFinalizePreset = (presetId) => {
    setFinalizePreset(presetId);
    setDoBackup(true);
    setDoDownloadBundle(true);
    setDoArchive(presetId === "archive_full");
  };

  // Pre-flight & exception-based readiness analysis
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
    const latestBackupStr =
      latestBackupMs > 0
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
    if (n === 0) return "Pilih Kelas";
    if (!hasFinalizeAction) return "Pilih Aksi";
    if (doArchive) return `🎓 Tutup & Arsip (${n})`;
    if (willPublishNow) return `🚀 Rilis & Simpan (${n})`;
    return `🛡️ Simpan (${n})`;
  }, [selectedList.length, hasFinalizeAction, doArchive, willPublishNow]);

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
        const fullSelected = [];
        for (let i = 0; i < ids.length; i += 6) {
          const chunk = ids.slice(i, i + 6);
          const chunkResults = await Promise.all(
            chunk.map(async (clsId) => {
              const resCls = await fetch(`/api/kelas/${clsId}`);
              if (!resCls.ok) return null;
              return resCls.json();
            })
          );
          fullSelected.push(...chunkResults.filter(Boolean));
        }
        if (fullSelected.length > 0) {
          exportSemesterExcelBundle(fullSelected);
          logs.push(`📦 Bundel Leger Excel diunduh (${fullSelected.length} kelas, 4 sheet)`);
        } else {
          throw new Error("Gagal mengambil data lengkap kelas untuk bundel Excel.");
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

      setResultSummary({
        type: "finalize",
        logs,
        clonedIds: ids,
      });
      showSuccess("Penutupan semester selesai dijalankan!");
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

  const currentStepsMeta =
    mode === "finalize"
      ? [
          { num: 1, label: "Kelas" },
          { num: 2, label: "Visibilitas" },
          { num: 3, label: "Tutup" },
        ]
      : [
          { num: 1, label: "Kelas Asal" },
          { num: 2, label: "Atur Baru" },
        ];
  const activeStepNum = mode === "finalize" ? finalizeStep : prepareStep;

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
        padding: "clamp(8px, 2vw, 20px)",
      }}
    >
      <div
        className="glass-card semester-wizard-dialog"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: "760px",
          maxHeight: "94dvh",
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
        {/* Compact Header */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "10px",
            padding: "12px 16px",
            borderBottom: "1px solid var(--border-color)",
            background: "var(--bg-secondary)",
            flexShrink: 0,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <h3 style={{ margin: 0, fontSize: "clamp(0.98rem, 3vw, 1.15rem)", fontWeight: 800 }}>
              🗓️ Pergantian Semester
            </h3>
            <p className="semester-wizard-subtitle" style={{ margin: "2px 0 0 0", fontSize: "0.74rem", color: "var(--text-muted)" }}>
              {mode === "finalize"
                ? "Rilis nilai, amankan arsip Excel, lalu rapikan kelas semester lama."
                : "Gandakan struktur komponen, bobot, & siswa ke semester baru."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => !isRunning && onClose()}
            disabled={isRunning}
            aria-label="Tutup"
            style={{
              background: "var(--bg-tertiary)",
              border: "1px solid var(--border-color)",
              borderRadius: "8px",
              width: "32px",
              height: "32px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: isRunning ? "not-allowed" : "pointer",
              color: "var(--text-secondary)",
              fontSize: "0.95rem",
              flexShrink: 0,
            }}
          >
            ✕
          </button>
        </div>

        {/* Segmented Mode Switcher + Equal-Width 1-Row Stepper */}
        <div
          style={{
            padding: "8px 16px",
            borderBottom: "1px solid var(--border-color)",
            display: "flex",
            flexDirection: "column",
            gap: "8px",
            backgroundColor: "var(--bg-primary)",
            flexShrink: 0,
          }}
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: "4px",
              padding: "3px",
              borderRadius: "10px",
              backgroundColor: "var(--bg-secondary)",
              border: "1px solid var(--border-color)",
            }}
          >
            <button
              type="button"
              disabled={isRunning}
              onClick={() => {
                setMode("finalize");
                setFinalizeStep(1);
                setResultSummary(null);
                setHandoffNotice("");
              }}
              style={{
                padding: "6px 8px",
                borderRadius: "7px",
                border: "none",
                fontSize: "0.78rem",
                fontWeight: 700,
                cursor: isRunning ? "not-allowed" : "pointer",
                whiteSpace: "nowrap",
                backgroundColor: mode === "finalize" ? "var(--primary)" : "transparent",
                color: mode === "finalize" ? "#ffffff" : "var(--text-secondary)",
                transition: "all 0.15s ease",
              }}
            >
              🎓 Tutup Semester
            </button>
            <button
              type="button"
              disabled={isRunning}
              onClick={() => {
                setMode("prepare");
                setPrepareStep(1);
                setResultSummary(null);
              }}
              style={{
                padding: "6px 8px",
                borderRadius: "7px",
                border: "none",
                fontSize: "0.78rem",
                fontWeight: 700,
                cursor: isRunning ? "not-allowed" : "pointer",
                whiteSpace: "nowrap",
                backgroundColor: mode === "prepare" ? "#10b981" : "transparent",
                color: mode === "prepare" ? "#ffffff" : "var(--text-secondary)",
                transition: "all 0.15s ease",
              }}
            >
              🌱 Semester Baru
            </button>
          </div>

          {!resultSummary && (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: `repeat(${currentStepsMeta.length}, minmax(0, 1fr))`,
                gap: "6px",
              }}
            >
              {currentStepsMeta.map((st) => {
                const isDone = st.num < activeStepNum;
                const isActive = st.num === activeStepNum;
                return (
                  <button
                    key={st.num}
                    type="button"
                    disabled={isRunning || st.num > activeStepNum}
                    onClick={() => {
                      if (st.num <= activeStepNum) {
                        if (mode === "finalize") setFinalizeStep(st.num);
                        else setPrepareStep(st.num);
                      }
                    }}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "5px",
                      padding: "5px 6px",
                      borderRadius: "8px",
                      border: isActive
                        ? `1px solid ${mode === "prepare" ? "#10b981" : "var(--primary)"}`
                        : "1px solid var(--border-color)",
                      backgroundColor: isActive
                        ? mode === "prepare"
                          ? "rgba(16,185,129,0.12)"
                          : "rgba(59,130,246,0.1)"
                        : isDone
                        ? "rgba(16,185,129,0.08)"
                        : "var(--bg-secondary)",
                      color: isActive
                        ? mode === "prepare"
                          ? "#059669"
                          : "var(--primary)"
                        : isDone
                        ? "#059669"
                        : "var(--text-muted)",
                      fontSize: "0.72rem",
                      fontWeight: 700,
                      cursor: st.num <= activeStepNum ? "pointer" : "default",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    <span>{isDone ? "✓" : `${st.num}.`}</span>
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{st.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Body (Focused 1-step-at-a-time) */}
        <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "18px 20px", display: "flex", flexDirection: "column", gap: "14px" }}>
          {handoffNotice && mode === "prepare" && !resultSummary && (
            <div
              className="animate-fade-in"
              style={{
                padding: "10px 14px",
                borderRadius: "10px",
                backgroundColor: "rgba(16, 185, 129, 0.1)",
                border: "1px solid rgba(16, 185, 129, 0.3)",
                fontSize: "0.78rem",
                color: "#059669",
                fontWeight: 600,
              }}
            >
              ✅ Penutupan selesai. Kelas yang baru Anda tutup sudah dipilih otomatis di bawah ini.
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
                ✅ Selesai!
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
                      if (doArchive) await handleToggleIncludeArchived(true);
                      if (resultSummary.clonedIds) setSelectedIds(new Set(resultSummary.clonedIds));
                      setMode("prepare");
                      setPrepareStep(2);
                      setResultSummary(null);
                      setHandoffNotice("done");
                    }}
                    className="btn btn-primary"
                    style={{ backgroundColor: "#10b981", borderColor: "#10b981", fontSize: "0.84rem" }}
                  >
                    🌱 Lanjut Buat Kelas Semester Baru →
                  </button>
                )}
                <button type="button" onClick={onClose} className="btn btn-secondary" style={{ fontSize: "0.84rem" }}>
                  Selesai &amp; Tutup
                </button>
              </div>
            </div>
          ) : activeStepNum === 1 ? (
            /* ================= STEP 1: PILIH KELAS ================= */
            <div className="animate-fade-in" style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: "0.95rem" }}>
                    {mode === "finalize" ? "Kelas mana saja yang akan ditutup?" : "Pilih kelas asal untuk diduplikat"}
                  </div>
                  <div style={{ fontSize: "0.74rem", color: "var(--text-muted)" }}>
                    {selectedList.length} dari {sourceList.length} kelas dipilih
                  </div>
                </div>
                <div style={{ display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap" }}>
                  {mode === "prepare" && (
                    <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.76rem", color: "var(--text-secondary)", cursor: "pointer", marginRight: "4px" }}>
                      <input
                        type="checkbox"
                        checked={includeArchived}
                        onChange={(e) => handleToggleIncludeArchived(e.target.checked)}
                        disabled={isRunning || loadingArchive}
                      />
                      <span>{loadingArchive ? "Memuat arsip..." : "Tampilkan Arsip"}</span>
                    </label>
                  )}
                  <button type="button" onClick={selectAll} disabled={isRunning} className="btn btn-secondary" style={{ padding: "4px 10px", fontSize: "0.74rem" }}>
                    Pilih Semua
                  </button>
                  <button type="button" onClick={clearAll} disabled={isRunning} className="btn btn-secondary" style={{ padding: "4px 10px", fontSize: "0.74rem" }}>
                    Kosongkan
                  </button>
                </div>
              </div>

              <div className="semester-class-grid" style={{ maxHeight: "340px", overflowY: "auto", border: "1px solid var(--border-color)", borderRadius: "10px", backgroundColor: "var(--bg-secondary)" }}>
                {sourceList.length === 0 ? (
                  <div style={{ gridColumn: "1 / -1", padding: "28px", textAlign: "center", color: "var(--text-muted)", fontSize: "0.84rem" }}>
                    Tidak ada kelas yang tersedia.
                  </div>
                ) : (
                  sourceList.map((cls) => {
                    const checked = selectedIds.has(cls.id);
                    const r = readinessByClassId[cls.id];
                    const isReady = r && !r.needsSetup && r.fillRate === 100;
                    return (
                      <label
                        key={cls.id}
                        className="semester-class-item"
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "10px",
                          padding: "10px 12px",
                          borderBottom: "1px solid var(--border-color)",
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
                            <div style={{ fontWeight: 700, fontSize: "0.88rem", color: "var(--text-primary)" }}>
                              {cls.nama}{" "}
                              {cls.archived && (
                                <span style={{ fontSize: "0.68rem", padding: "1px 6px", borderRadius: "4px", backgroundColor: "var(--bg-tertiary)", color: "var(--text-muted)" }}>
                                  Arsip
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: "0.73rem", color: "var(--text-muted)" }}>
                              {cls.mataPelajaran} • {cls.tahunAjaran} ({cls.semester}) • {(cls.siswa || []).length} siswa
                            </div>
                          </div>
                        </div>

                        {mode === "finalize" && r && (
                          <span
                            style={{
                              fontSize: "0.7rem",
                              fontWeight: 700,
                              padding: "3px 8px",
                              borderRadius: "999px",
                              flexShrink: 0,
                              backgroundColor: isReady ? "rgba(16,185,129,0.12)" : "rgba(245,158,11,0.12)",
                              color: isReady ? "#059669" : "#b45309",
                            }}
                          >
                            {isReady ? "✅ Siap" : `Terisi ${r.fillRate}%`}
                          </span>
                        )}
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          ) : mode === "finalize" && finalizeStep === 2 ? (
            /* ================= FINALIZE STEP 2: KESIAPAN & VISIBILITAS (ANSWER FIRST) ================= */
            <div className="animate-fade-in" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <div>
                <div style={{ fontWeight: 800, fontSize: "0.95rem" }}>
                  Apakah nilai {selectedList.length} kelas ini siap dilihat siswa?
                </div>
                <p style={{ margin: "2px 0 0 0", fontSize: "0.76rem", color: "var(--text-secondary)" }}>
                  Pastikan visibilitas portal siswa sebelum menutup semester.
                </p>
              </div>

              {/* PRIMARY ANSWER FIRST */}
              {finalizePreFlight.unpublishedCount === 0 ? (
                <div
                  style={{
                    padding: "12px 14px",
                    borderRadius: "10px",
                    backgroundColor: "rgba(16, 185, 129, 0.08)",
                    border: "1px solid rgba(16, 185, 129, 0.28)",
                    fontSize: "0.82rem",
                    color: "#059669",
                    fontWeight: 600,
                    lineHeight: 1.45,
                  }}
                >
                  ✅ Semua kelas terpilih ({finalizePreFlight.totalCount}/{finalizePreFlight.totalCount}) sudah berstatus <strong>Publik</strong> — siswa sudah dapat melihat nilainya di portal.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  {[
                    {
                      val: true,
                      icon: "🚀",
                      title: `Rilis Nilai untuk ${finalizePreFlight.unpublishedCount} Kelas Privat`,
                      desc: "Siswa di portal langsung dapat melihat Nilai Akhir semester mereka.",
                    },
                    {
                      val: false,
                      icon: "🔒",
                      title: "Biarkan Tetap Privat Dulu",
                      desc: "Nilai Akhir belum tampil ke siswa (cocok jika masih menunggu rapat guru).",
                    },
                  ].map((opt) => {
                    const active = doPublish === opt.val;
                    return (
                      <button
                        key={String(opt.val)}
                        type="button"
                        onClick={() => setDoPublish(opt.val)}
                        style={{
                          textAlign: "left",
                          padding: "11px 13px",
                          borderRadius: "10px",
                          border: active ? "1.5px solid var(--primary)" : "1px solid var(--border-color)",
                          backgroundColor: active ? "rgba(59, 130, 246, 0.08)" : "var(--bg-secondary)",
                          cursor: "pointer",
                          display: "flex",
                          gap: "10px",
                          alignItems: "flex-start",
                        }}
                      >
                        <span style={{ fontSize: "1.05rem", lineHeight: 1.2 }}>{opt.icon}</span>
                        <div>
                          <div style={{ fontSize: "0.84rem", fontWeight: 800, color: active ? "var(--primary)" : "var(--text-primary)" }}>
                            {opt.title}
                          </div>
                          <div style={{ fontSize: "0.73rem", color: "var(--text-secondary)", marginTop: "2px", lineHeight: 1.4 }}>
                            {opt.desc}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* SECONDARY READINESS NOTE BELOW */}
              {(finalizePreFlight.belowKkmTotal > 0 || finalizePreFlight.incompleteCount > 0) && (
                <div
                  style={{
                    padding: "10px 13px",
                    borderRadius: "10px",
                    backgroundColor: "rgba(245, 158, 11, 0.08)",
                    border: "1px solid rgba(245, 158, 11, 0.3)",
                    fontSize: "0.78rem",
                    color: "var(--text-secondary)",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "8px",
                  }}
                >
                  <div>
                    <strong style={{ color: "#b45309" }}>⚠️ Catatan Kesiapan:</strong>{" "}
                    {finalizePreFlight.incompleteCount > 0 && `${finalizePreFlight.incompleteCount} kelas belum 100%`}
                    {finalizePreFlight.incompleteCount > 0 && finalizePreFlight.belowKkmTotal > 0 && " • "}
                    {finalizePreFlight.belowKkmTotal > 0 && `${finalizePreFlight.belowKkmTotal} siswa < KKM`}
                  </div>
                  {finalizePreFlight.belowKkmTotal > 0 && (
                    <Link href="/guru/remedial" onClick={onClose} style={{ fontSize: "0.74rem", fontWeight: 700, color: "#b45309", textDecoration: "underline", whiteSpace: "nowrap" }}>
                      Posko Remedial →
                    </Link>
                  )}
                </div>
              )}
            </div>
          ) : mode === "finalize" && finalizeStep === 3 ? (
            /* ================= FINALIZE STEP 3: AMANKAN & TUTUP ================= */
            <div className="animate-fade-in" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <div>
                <div style={{ fontWeight: 800, fontSize: "0.95rem" }}>
                  Pilih cara menutup {selectedList.length} kelas terpilih:
                </div>
                <p style={{ margin: "3px 0 0 0", fontSize: "0.78rem", color: "var(--text-secondary)" }}>
                  Semua paket otomatis mengamankan bukti nilai sebelum menutup kelas.
                </p>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                {[
                  {
                    id: "archive_full",
                    icon: "🎓",
                    badge: "Rekomendasi",
                    title: "Tutup Penuh & Pindahkan ke Arsip",
                    desc: "Unduh Leger Excel + simpan cadangan di sistem + pindahkan kelas ke menu Arsip agar beranda bersih (bisa dipulihkan kapan saja).",
                  },
                  {
                    id: "keep_active",
                    icon: "🛡️",
                    badge: "Kelas Tetap Aktif",
                    title: "Amankan Dokumen Saja (Jangan Arsipkan)",
                    desc: "Unduh Leger Excel + simpan cadangan di sistem, tetapi biarkan kelas tetap berada di beranda aktif.",
                  },
                ].map((pkg) => {
                  const active = finalizePreset === pkg.id;
                  return (
                    <button
                      key={pkg.id}
                      type="button"
                      disabled={isRunning}
                      onClick={() => handleSelectFinalizePreset(pkg.id)}
                      style={{
                        textAlign: "left",
                        padding: "13px 15px",
                        borderRadius: "10px",
                        border: active ? "1.5px solid var(--primary)" : "1px solid var(--border-color)",
                        backgroundColor: active ? "rgba(59, 130, 246, 0.08)" : "var(--bg-secondary)",
                        cursor: "pointer",
                        display: "flex",
                        gap: "12px",
                        alignItems: "flex-start",
                      }}
                    >
                      <span style={{ fontSize: "1.25rem", lineHeight: 1.2 }}>{pkg.icon}</span>
                      <div style={{ flex: 1 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                          <span style={{ fontSize: "0.86rem", fontWeight: 800, color: active ? "var(--primary)" : "var(--text-primary)" }}>
                            {pkg.title}
                          </span>
                          <span style={{ fontSize: "0.65rem", fontWeight: 700, padding: "1px 7px", borderRadius: "999px", backgroundColor: active ? "var(--primary)" : "var(--bg-tertiary)", color: active ? "#fff" : "var(--text-muted)" }}>
                            {pkg.badge}
                          </span>
                        </div>
                        <div style={{ fontSize: "0.74rem", color: "var(--text-secondary)", marginTop: "4px", lineHeight: 1.45 }}>
                          {pkg.desc}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Optional Custom Override (Collapsed by default) */}
              <div>
                <button
                  type="button"
                  onClick={() => setShowCustomFinalize((p) => !p)}
                  style={{ background: "none", border: "none", padding: "4px 0", fontSize: "0.74rem", fontWeight: 700, color: "var(--text-muted)", cursor: "pointer" }}
                >
                  ⚙️ {showCustomFinalize ? "Sembunyikan pengaturan rincian ▲" : "Sesuaikan rincian langkah secara manual ▼"}
                </button>
                {showCustomFinalize && (
                  <div style={{ marginTop: "8px", padding: "10px 12px", borderRadius: "8px", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-secondary)", display: "flex", flexDirection: "column", gap: "8px", fontSize: "0.78rem" }}>
                    <label style={{ display: "flex", gap: "8px", alignItems: "center", cursor: "pointer" }}>
                      <input type="checkbox" checked={doBackup} onChange={(e) => setDoBackup(e.target.checked)} disabled={isRunning} />
                      <span>💾 Simpan cadangan snapshot di sistem ({finalizePreFlight.unbackedCount > 0 ? `${finalizePreFlight.unbackedCount} kelas belum di-backup` : `terbaru ${finalizePreFlight.latestBackupStr || "tersedia"}`})</span>
                    </label>
                    <label style={{ display: "flex", gap: "8px", alignItems: "center", cursor: "pointer" }}>
                      <input type="checkbox" checked={doDownloadBundle} onChange={(e) => setDoDownloadBundle(e.target.checked)} disabled={isRunning} />
                      <span>📦 Unduh bundel Leger Excel (.xlsx)</span>
                    </label>
                    <label style={{ display: "flex", gap: "8px", alignItems: "center", cursor: "pointer" }}>
                      <input type="checkbox" checked={doArchive} onChange={(e) => setDoArchive(e.target.checked)} disabled={isRunning} />
                      <span>📁 Pindahkan ke menu Arsip setelah selesai</span>
                    </label>
                  </div>
                )}
              </div>

              {/* Crisp 1-Line Impact Recap */}
              <div style={{ padding: "9px 12px", borderRadius: "8px", border: "1px dashed var(--border-color)", backgroundColor: "var(--bg-secondary)", fontSize: "0.76rem", color: "var(--text-secondary)" }}>
                <strong style={{ color: "var(--text-primary)" }}>Ringkasan Aksi ({selectedList.length} kelas):</strong>{" "}
                {[
                  willPublishNow ? `Rilis nilai ${finalizePreFlight.unpublishedCount} kelas` : null,
                  doBackup ? "simpan cadangan" : null,
                  doDownloadBundle ? "unduh Leger Excel" : null,
                  doArchive ? "arsipkan kelas" : "tetap aktif di beranda",
                ].filter(Boolean).join(" • ")}.
              </div>
            </div>
          ) : (
            /* ================= PREPARE STEP 2: ATUR SEMESTER BARU ================= */
            <div className="animate-fade-in" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <div>
                <div style={{ fontWeight: 800, fontSize: "0.95rem" }}>
                  Atur Kelas Baru dari {selectedList.length} Kelas Asal
                </div>
              </div>

              {prepareTransitionHint && (
                <div
                  style={{
                    padding: "10px 12px",
                    borderRadius: "8px",
                    backgroundColor: prepareTransitionHint.type === "mid_year" ? "rgba(59,130,246,0.07)" : "rgba(16,185,129,0.08)",
                    border: `1px solid ${prepareTransitionHint.type === "mid_year" ? "rgba(59,130,246,0.22)" : "rgba(16,185,129,0.28)"}`,
                    fontSize: "0.76rem",
                    lineHeight: 1.45,
                  }}
                >
                  <strong style={{ color: prepareTransitionHint.type === "mid_year" ? "var(--primary)" : "#059669" }}>
                    💡 {prepareTransitionHint.title}:
                  </strong>{" "}
                  <span style={{ color: "var(--text-secondary)" }}>{prepareTransitionHint.desc}</span>
                </div>
              )}

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: "10px" }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Tahun Ajaran Tujuan</label>
                  <select className="form-input" value={targetTahunAjaran} onChange={(e) => setTargetTahunAjaran(e.target.value)} disabled={isRunning}>
                    {taOptions.map((ta) => (
                      <option key={ta} value={ta}>{ta}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Semester Tujuan</label>
                  <select className="form-input" value={targetSemester} onChange={(e) => setTargetSemester(e.target.value)} disabled={isRunning}>
                    <option value="Ganjil">Ganjil</option>
                    <option value="Genap">Genap</option>
                  </select>
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Daftar Siswa</label>
                  <select className="form-input" value={studentMode} onChange={(e) => setStudentMode(e.target.value)} disabled={isRunning}>
                    <option value="copy">Salin dari kelas asal (tanpa nilai)</option>
                    <option value="bank">Tarik terbaru dari Bank Data</option>
                    <option value="empty">Kosongkan siswa (isi nanti)</option>
                  </select>
                </div>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <label style={{ display: "flex", gap: "8px", alignItems: "center", padding: "9px 12px", borderRadius: "8px", backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border-color)", cursor: "pointer", fontSize: "0.8rem", fontWeight: 600 }}>
                  <input type="checkbox" checked={copyComponents} onChange={(e) => setCopyComponents(e.target.checked)} disabled={isRunning} />
                  <span>Salin struktur komponen, bobot &amp; KKM</span>
                </label>
                <label style={{ display: "flex", gap: "8px", alignItems: "center", padding: "9px 12px", borderRadius: "8px", backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border-color)", cursor: "pointer", fontSize: "0.8rem", fontWeight: 600 }}>
                  <input type="checkbox" checked={incrementTingkatan} onChange={(e) => setIncrementTingkatan(e.target.checked)} disabled={isRunning} />
                  <span>Naik tingkatan otomatis (+1, mis. X → XI, khusus kenaikan kelas)</span>
                </label>
              </div>

              {selectedList.length > 0 && (
                <div style={{ padding: "8px 12px", borderRadius: "8px", border: "1px dashed var(--border-color)", backgroundColor: "var(--bg-secondary)", fontSize: "0.75rem", color: "var(--text-secondary)" }}>
                  <strong style={{ color: "var(--text-primary)" }}>Contoh hasil nama kelas:</strong>{" "}
                  {selectedList
                    .slice(0, 3)
                    .map((cls) => `${cls.nama} → ${previewNextClassName(cls, incrementTingkatan)}`)
                    .join(" • ")}
                  {selectedList.length > 3 ? ` (+${selectedList.length - 3} kelas lainnya)` : ""}
                </div>
              )}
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
        </div>

        {/* Footer Navigation — Compact & Always Single-Row */}
        {!resultSummary && (
          <div
            className="semester-wizard-footer"
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "8px",
              padding: "11px 16px",
              borderTop: "1px solid var(--border-color)",
              backgroundColor: "var(--bg-secondary)",
              flexShrink: 0,
              flexWrap: "nowrap",
            }}
          >
            <div style={{ flexShrink: 0 }}>
              {activeStepNum > 1 ? (
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => {
                    if (mode === "finalize") setFinalizeStep((s) => Math.max(1, s - 1));
                    else setPrepareStep(1);
                  }}
                  className="btn btn-secondary"
                  style={{ padding: "8px 12px", fontSize: "0.8rem", whiteSpace: "nowrap" }}
                >
                  ← Kembali
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="btn btn-secondary"
                  disabled={isRunning}
                  style={{ padding: "8px 12px", fontSize: "0.8rem", whiteSpace: "nowrap" }}
                >
                  Batal
                </button>
              )}
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", minWidth: 0 }}>
              {mode === "finalize" ? (
                finalizeStep < 3 ? (
                  <button
                    type="button"
                    disabled={isRunning || selectedList.length === 0}
                    onClick={() => setFinalizeStep((s) => Math.min(3, s + 1))}
                    className="btn btn-primary"
                    style={{ fontWeight: 700, padding: "8px 14px", fontSize: "0.8rem", whiteSpace: "nowrap" }}
                  >
                    {finalizeStep === 1
                      ? `Lanjut (${selectedList.length} Kelas) →`
                      : "Lanjut →"}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleRunFinalize}
                    disabled={isRunning || selectedList.length === 0 || !hasFinalizeAction}
                    className="btn btn-primary"
                    style={{ fontWeight: 700, padding: "8px 14px", fontSize: "0.8rem", whiteSpace: "nowrap" }}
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
                )
              ) : prepareStep === 1 ? (
                <button
                  type="button"
                  disabled={isRunning || selectedList.length === 0}
                  onClick={() => setPrepareStep(2)}
                  className="btn btn-primary"
                  style={{ backgroundColor: "#10b981", borderColor: "#10b981", fontWeight: 700, padding: "8px 14px", fontSize: "0.8rem", whiteSpace: "nowrap" }}
                >
                  Lanjut ({selectedList.length} Kelas) →
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleRunPrepare}
                  disabled={isRunning || selectedList.length === 0}
                  className="btn btn-primary"
                  style={{ backgroundColor: "#10b981", borderColor: "#10b981", fontWeight: 700, padding: "8px 14px", fontSize: "0.8rem", whiteSpace: "nowrap" }}
                >
                  {isRunning ? (
                    <>
                      <span className="btn-spinner" />
                      <span>Membuat...</span>
                    </>
                  ) : (
                    `🌱 Buat ${selectedList.length} Kelas`
                  )}
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <style jsx global>{`
        .semester-class-grid {
          display: grid;
          grid-template-columns: 1fr;
        }
        @media (min-width: 640px) {
          .semester-class-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .semester-class-item {
            border-right: 1px solid var(--border-color);
          }
          .semester-class-item:nth-child(2n) {
            border-right: none;
          }
        }
        @media (max-width: 520px) {
          .semester-wizard-subtitle {
            display: none;
          }
        }
      `}</style>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(content, document.body) : null;
}
