"use client";

import { useState } from "react";
import { getBonusStarWeight } from "@/lib/bonusStars";
import {
  isValidNormConfig,
  buildNormConfigPayload,
  buildNormSnapshotFromPreview,
  formatNormConfigSummary,
  computeNormalizationPreview,
  normalizeExcludedNisns,
} from "@/lib/normalisasi";
import { usePrivacyMask } from "@/components/PrivacyMaskContext";
import { formatScore, formatSignedScore } from "@/lib/gradeFormat";

export default function NormalisasiModal({
  classId,
  kelas,
  getColScore,
  handleLockedAction,
  triggerConfirm,
  triggerAlert,
  alertAsync,
  fetchClassDetail,
  onUpdateSkema,
  onClose,
}) {
  const { maskName, isPrivacyMasked } = usePrivacyMask();
  const savedConfig = isValidNormConfig(kelas?.skemaPenilaian?.normConfig)
    ? kelas.skemaPenilaian.normConfig
    : null;

  const [normMethod, setNormMethod] = useState(savedConfig?.method || "linear");
  const [normLinearPoin, setNormLinearPoin] = useState(
    savedConfig?.method === "linear" ? String(savedConfig.linearPoin) : ""
  );
  const [normMinTarget, setNormMinTarget] = useState(
    savedConfig?.method === "minmax" ? String(savedConfig.minTarget) : ""
  );
  const [normMaxTarget, setNormMaxTarget] = useState(
    savedConfig?.method === "minmax" ? String(savedConfig.maxTarget) : ""
  );
  const [normMaxOnlyTarget, setNormMaxOnlyTarget] = useState(
    savedConfig?.method === "scalemax" ? String(savedConfig.maxOnlyTarget) : ""
  );
  const [normRescaleMin, setNormRescaleMin] = useState(
    savedConfig?.method === "rescale" ? String(savedConfig.rescaleMin) : ""
  );
  const [normRescaleMax, setNormRescaleMax] = useState(
    savedConfig?.method === "rescale" ? String(savedConfig.rescaleMax) : ""
  );
  const [bonusMode, setBonusMode] = useState(savedConfig?.bonusMode || "include");
  const [excludedNisns, setExcludedNisns] = useState(() =>
    normalizeExcludedNisns(savedConfig?.excludedNisns)
  );
  const [studentSearch, setStudentSearch] = useState("");
  const [studentFilter, setStudentFilter] = useState("all");
  const [resetExistingKatrol, setResetExistingKatrol] = useState(false);
  const [isSavingNorm, setIsSavingNorm] = useState(false);
  const [isUpdatingMaxCap, setIsUpdatingMaxCap] = useState(false);
  const [isPreviewExpanded, setIsPreviewExpanded] = useState(false);

  const classMaxCap = Number(kelas?.skemaPenilaian?.maxCap) || 100;

  const siswaList = kelas?.siswa || [];
  const validNisnSet = new Set(siswaList.map((s) => String(s.nisn)));
  const cleanExcludedNisns = excludedNisns.filter((n) => validNisnSet.has(String(n)));
  const excludedSet = new Set(cleanExcludedNisns);
  const savedExcludedSet = new Set(normalizeExcludedNisns(savedConfig?.excludedNisns));
  const savedExcludedCount = siswaList.filter((s) => savedExcludedSet.has(String(s.nisn))).length;

  const normalizedCount = siswaList.filter(
    (s) => s.nilai?._norm !== undefined && s.nilai?._norm !== null && Number(s.nilai._norm) !== 0
  ).length;
  const isNormCurrentlyActive = normalizedCount > 0 || Boolean(savedConfig);
  const hasBonusPointsFeature = Boolean(
    kelas?.skemaPenilaian?.enableBonusStars && kelas?.skemaPenilaian?.bonusStarsAddToFinal !== false
  );

  const previewData = computeNormalizationPreview(
    kelas,
    {
      method: normMethod,
      linearPoin: normLinearPoin,
      minTarget: normMinTarget,
      maxTarget: normMaxTarget,
      maxOnlyTarget: normMaxOnlyTarget,
      rescaleMin: normRescaleMin,
      rescaleMax: normRescaleMax,
      bonusMode,
      resetExistingKatrol,
      excludedNisns: cleanExcludedNisns,
    },
    getColScore
  );

  // Gunakan input teks numerik (bukan type="number") agar scroll mouse/trackpad
  // tidak pernah mengubah angka meskipun input sedang aktif/fokus.
  const handleNumericChange = (setter, allowNegative = false) => (e) => {
    const normalized = String(e.target.value ?? "").replace(",", ".");
    const pattern = allowNegative ? /^-?\d*\.?\d*$/ : /^\d*\.?\d*$/;
    if (pattern.test(normalized)) {
      setter(normalized);
    }
  };

  const toggleExcludeStudent = (nisn) => {
    const key = String(nisn);
    setExcludedNisns((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const addExcludedStudents = (nisnsToAdd) => {
    const additions = normalizeExcludedNisns(nisnsToAdd).filter((n) => validNisnSet.has(n));
    if (additions.length === 0) return;
    setExcludedNisns((prev) => normalizeExcludedNisns([...prev, ...additions]));
  };

  const clearAllExclusions = () => {
    setExcludedNisns([]);
    if (studentFilter === "excluded") setStudentFilter("all");
  };

  const zeroIncludedNisns = previewData.computedPreview
    .filter((s) => !s.isExcluded && s.normBase === 0)
    .map((s) => String(s.nisn));
  const incompleteIncludedNisns = previewData.computedPreview
    .filter((s) => !s.isExcluded && !s.isComplete)
    .map((s) => String(s.nisn));
  const katrolIncludedNisns = previewData.computedPreview
    .filter((s) => !s.isExcluded && s.katrolLama !== 0)
    .map((s) => String(s.nisn));

  const includedSortedByBase = [...(previewData.computedPreview || [])]
    .filter((s) => !s.isExcluded)
    .sort((a, b) => a.normBase - b.normBase);
  const lowSample = includedSortedByBase[0] || null;
  const midSample = includedSortedByBase[Math.floor(includedSortedByBase.length / 2)] || null;
  const highSample = includedSortedByBase[includedSortedByBase.length - 1] || null;
  const hasMultipleDistinctSamples =
    includedSortedByBase.length > 1 && lowSample && highSample && lowSample.normBase !== highSample.normBase;

  const savedDriftDetected = (() => {
    if (!savedConfig || siswaList.length === 0) return false;
    const savedPreview = computeNormalizationPreview(kelas, savedConfig, getColScore);
    return savedPreview.computedPreview.some(
      (s) => Math.abs((Number(s.normLama) || 0) - (Number(s.newDelta) || 0)) > 0.01
    );
  })();

  const enteredUpperTarget = (() => {
    if (normMethod === "minmax" && normMaxTarget !== "" && !isNaN(Number(normMaxTarget))) {
      return Number(normMaxTarget);
    }
    if (normMethod === "scalemax" && normMaxOnlyTarget !== "" && !isNaN(Number(normMaxOnlyTarget))) {
      return Number(normMaxOnlyTarget);
    }
    if (normMethod === "rescale" && normRescaleMax !== "" && !isNaN(Number(normRescaleMax))) {
      return Number(normRescaleMax);
    }
    return null;
  })();

  const hasUpperTargetConflict = enteredUpperTarget !== null && enteredUpperTarget > classMaxCap;

  const handleSetUpperTargetToMaxCap = () => {
    const capStr = String(classMaxCap);
    if (normMethod === "minmax") setNormMaxTarget(capStr);
    else if (normMethod === "scalemax") setNormMaxOnlyTarget(capStr);
    else if (normMethod === "rescale") setNormRescaleMax(capStr);
  };

  const handleRaiseMaxCap = async (nextCap) => {
    if (handleLockedAction() || isUpdatingMaxCap) return;
    const roundedCap = Math.min(100, Math.max(50, Math.round(Number(nextCap))));
    if (isNaN(roundedCap)) return;

    setIsUpdatingMaxCap(true);
    try {
      if (onUpdateSkema) {
        await onUpdateSkema({ maxCap: roundedCap });
      } else {
        const res = await fetch(`/api/kelas/${classId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            skemaPenilaian: {
              ...(kelas?.skemaPenilaian || {}),
              maxCap: roundedCap,
            },
          }),
        });
        if (!res.ok) throw new Error("Gagal memperbarui MaxCap");
        await fetchClassDetail();
      }
    } catch {
      triggerAlert("Gagal memperbarui batas nilai akhir kelas (MaxCap).", null, { title: "Gagal", isDanger: true });
    } finally {
      setIsUpdatingMaxCap(false);
    }
  };

  const draftNormConfig = buildNormConfigPayload({
    method: normMethod,
    linearPoin: normLinearPoin,
    minTarget: normMinTarget,
    maxTarget: normMaxTarget,
    maxOnlyTarget: normMaxOnlyTarget,
    rescaleMin: normRescaleMin,
    rescaleMax: normRescaleMax,
    bonusMode,
    excludedNisns: cleanExcludedNisns,
  });

  return (
    <div style={{ position: "fixed", top: 0, left: 0, width: "100%", height: "100%", backgroundColor: "rgba(0,0,0,0.6)", backdropFilter: "blur(4px)", zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center", padding: "12px" }}>
      <div className="glass-card norm-modal-card animate-fade-in" style={{ width: "100%", maxWidth: "760px", display: "flex", flexDirection: "column", padding: 0, maxHeight: "90dvh", overflow: "hidden" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "10px", borderBottom: "1px solid var(--border-color)", padding: "clamp(12px, 3vw, 18px) clamp(14px, 4vw, 22px)", flexShrink: 0 }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h3 style={{ fontSize: "clamp(1rem, 3.6vw, 1.18rem)", fontWeight: "800", margin: 0, display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
              <span>📐 Normalisasi Nilai Akhir</span>
              {classMaxCap < 100 ? (
                <span style={{ fontSize: "0.7rem", fontWeight: "700", padding: "2px 8px", borderRadius: "999px", backgroundColor: "rgba(59,130,246,0.12)", color: "#3b82f6", border: "1px solid rgba(59,130,246,0.25)" }}>
                  🔒 Batas Maks Kelas: {classMaxCap}
                </span>
              ) : (
                <span style={{ fontSize: "0.7rem", fontWeight: "700", padding: "2px 8px", borderRadius: "999px", backgroundColor: "var(--bg-tertiary)", color: "var(--text-secondary)", border: "1px solid var(--border-color)" }}>
                  Skala 0–100
                </span>
              )}
            </h3>
            <p style={{ fontSize: "0.74rem", color: "var(--text-secondary)", marginTop: "4px", marginBottom: 0, lineHeight: 1.4 }}>
              Sesuaikan nilai akhir sekelas tanpa mengubah nilai tugas/ulangan per komponen (batas maks. {classMaxCap}).
            </p>
          </div>
          <button onClick={onClose} aria-label="Tutup" style={{ background: "var(--bg-tertiary)", border: "1px solid var(--border-color)", borderRadius: "8px", width: "32px", height: "32px", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--text-muted)", fontSize: "1rem", cursor: "pointer", flexShrink: 0 }}>✕</button>
        </div>

        <div style={{ flex: 1, minHeight: 0, padding: "clamp(12px, 3.2vw, 18px) clamp(14px, 4vw, 22px)", display: "flex", flexDirection: "column", gap: "14px", overflowY: isPreviewExpanded ? "hidden" : "auto" }}>
          {isPreviewExpanded ? (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "8px",
                flexWrap: "wrap",
                padding: "8px 12px",
                borderRadius: "8px",
                backgroundColor: "rgba(59, 130, 246, 0.08)",
                border: "1px solid rgba(59, 130, 246, 0.25)",
                flexShrink: 0,
              }}
            >
              <div style={{ fontSize: "0.78rem", color: "var(--text-primary)", fontWeight: "700", minWidth: 0, display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <span>
                  📐{" "}
                  {draftNormConfig
                    ? formatNormConfigSummary(draftNormConfig)
                    : "Rumus belum lengkap"}
                </span>
                {previewData.excludedCount > 0 && (
                  <span style={{ fontSize: "0.69rem", fontWeight: "700", padding: "1px 8px", borderRadius: "999px", backgroundColor: "rgba(245, 158, 11, 0.14)", color: "#d97706", border: "1px solid rgba(245, 158, 11, 0.3)" }}>
                    {previewData.excludedCount} dikecualikan
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setIsPreviewExpanded(false)}
                style={{
                  padding: "4px 10px",
                  borderRadius: "7px",
                  border: "1px solid var(--primary)",
                  backgroundColor: "var(--bg-primary)",
                  color: "var(--primary)",
                  fontSize: "0.74rem",
                  fontWeight: "700",
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                ✏️ Ubah Metode &amp; Rumus
              </button>
            </div>
          ) : (
            <>
              {/* Active Normalization Status Banner */}
              {isNormCurrentlyActive && (
            <div
              style={{
                backgroundColor: "rgba(139, 92, 246, 0.1)",
                border: "1px solid rgba(139, 92, 246, 0.35)",
                borderRadius: "8px",
                padding: "10px 14px",
                display: "flex",
                flexDirection: "column",
                gap: "4px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                <span style={{ fontSize: "0.8rem", fontWeight: "800", color: "#8b5cf6", display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <span>●</span> Normalisasi Sedang Aktif
                </span>
                <span style={{ fontSize: "0.71rem", fontWeight: "700", padding: "1px 8px", borderRadius: "999px", backgroundColor: "rgba(139, 92, 246, 0.16)", color: "#8b5cf6" }}>
                  {normalizedCount} / {siswaList.length} siswa disesuaikan
                  {savedExcludedCount > 0 ? ` • ${savedExcludedCount} dikecualikan` : ""}
                </span>
              </div>
              {savedConfig ? (
                <div style={{ fontSize: "0.74rem", color: "var(--text-secondary)", lineHeight: "1.45" }}>
                  Aturan aktif: <strong style={{ color: "var(--text-primary)" }}>{formatNormConfigSummary(savedConfig)}</strong>
                  {hasBonusPointsFeature && (
                    <>
                      {" "}• ⭐ {savedConfig.bonusMode === "after" ? "Ditambah setelah normalisasi" : "Disertakan dalam normalisasi"}
                    </>
                  )}
                  <div style={{ marginTop: "2px", fontSize: "0.71rem", color: "#8b5cf6", fontWeight: "600" }}>
                    ↻ Jika ada perubahan nilai komponen, remedial, atau aturan kelas nanti, tombol Penyesuaian Ulang akan muncul di tabel nilai.
                  </div>
                  {savedDriftDetected && (
                    <div style={{ marginTop: "3px", color: "#f59e0b", fontWeight: "700" }}>
                      ⚠️ Ada selisih perhitungan dari versi sebelumnya. Klik &ldquo;Terapkan Normalisasi&rdquo; untuk menyelaraskan ulang.
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ fontSize: "0.74rem", color: "var(--text-secondary)", lineHeight: "1.45" }}>
                  Penyesuaian normalisasi aktif pada <strong>{normalizedCount} siswa</strong> (parameter rumus belum tercatat pada versi sebelumnya). Anda dapat mengatur ulang metode di bawah atau klik <strong>Reset Normalisasi</strong>.
                </div>
              )}
            </div>
          )}

          {incompleteIncludedNisns.length > 0 && (
            <div style={{
              backgroundColor: "rgba(245, 158, 11, 0.1)",
              border: "1px solid rgba(245, 158, 11, 0.35)",
              borderRadius: "8px",
              padding: "10px 14px",
              display: "flex",
              flexDirection: "column",
              gap: "6px"
            }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "6px", color: "#f59e0b", fontWeight: "800", fontSize: "0.82rem" }}>
                  <span>⚠️</span> Perhatian: Komponen Nilai Belum Lengkap ({incompleteIncludedNisns.length} siswa)
                </div>
                <button
                  type="button"
                  onClick={() => addExcludedStudents(incompleteIncludedNisns)}
                  style={{
                    padding: "3px 9px",
                    fontSize: "0.71rem",
                    fontWeight: "700",
                    borderRadius: "6px",
                    border: "1px solid rgba(245, 158, 11, 0.45)",
                    backgroundColor: "var(--bg-primary)",
                    color: "#b45309",
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  Kecualikan Siswa Ini ({incompleteIncludedNisns.length})
                </button>
              </div>
              <p style={{ margin: 0, fontSize: "0.74rem", color: "var(--text-secondary)", lineHeight: "1.45" }}>
                Ada <strong>{incompleteIncludedNisns.length} dari {kelas.siswa.length} siswa</strong> peserta normalisasi yang belum memiliki nilai di seluruh komponen.
                Anda dapat mengecualikan mereka atau tetap menerapkan sekarang lalu klik <em>Penyesuaian Ulang</em> saat nilai dilengkapi nanti.
              </p>
            </div>
          )}

          {/* Method Selector */}
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <label style={{ fontSize: "0.82rem", fontWeight: "700" }}>Pilih Teknik Normalisasi:</label>
              <span style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>
                Perhatikan lencana patokan agar sesuai kebutuhan kelas
              </span>
            </div>
            <div
              className="norm-method-grid"
              role="radiogroup"
              aria-label="Metode Normalisasi"
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                gap: "8px",
              }}
            >
              {[
                {
                  id: "linear",
                  icon: "➕",
                  title: "Tambah Poin Rata",
                  badge: "Poin Tetap",
                  badgeBg: "rgba(16, 185, 129, 0.12)",
                  badgeColor: "#059669",
                  desc: "Semua siswa naik/turun poin yang sama (misal +5)."
                },
                {
                  id: "minmax",
                  icon: "📊",
                  title: "Tarik Rentang Kelas",
                  badge: "Ikut Nilai Kelas",
                  badgeBg: "rgba(59, 130, 246, 0.12)",
                  badgeColor: "#2563eb",
                  desc: "Nilai terendah kelas → Min, tertinggi kelas → Max."
                },
                {
                  id: "scalemax",
                  icon: "🎯",
                  title: "Patok Nilai Puncak",
                  badge: "Ikut Tertinggi Kelas",
                  badgeBg: "rgba(139, 92, 246, 0.12)",
                  badgeColor: "#7c3aed",
                  desc: "Nilai 0 tetap 0; tertinggi kelas diangkat ke Max."
                },
                {
                  id: "rescale",
                  icon: "🔄",
                  title: "Konversi Skala 0–100",
                  badge: "Rumus Statis",
                  badgeBg: "rgba(245, 158, 11, 0.14)",
                  badgeColor: "#b45309",
                  desc: "Skor 0 → Min & 100 → Max (tanpa bandingkan teman)."
                },
              ].map((m) => {
                const active = normMethod === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setNormMethod(m.id)}
                    style={{
                      textAlign: "left",
                      padding: "9px 11px",
                      borderRadius: "10px",
                      border: active ? "1.5px solid var(--primary)" : "1px solid var(--border-color)",
                      backgroundColor: active ? "rgba(59, 130, 246, 0.09)" : "var(--bg-secondary)",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "flex-start",
                      gap: "8px",
                      transition: "all 0.15s ease",
                      minWidth: 0,
                    }}
                  >
                    <span style={{ fontSize: "1rem", lineHeight: 1.2, flexShrink: 0 }}>{m.icon}</span>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", flexWrap: "wrap" }}>
                        <span style={{ fontSize: "0.8rem", fontWeight: "800", color: active ? "var(--primary)" : "var(--text-primary)", lineHeight: 1.25 }}>
                          {m.title}
                        </span>
                        <span style={{ fontSize: "0.62rem", fontWeight: "700", padding: "1px 6px", borderRadius: "999px", backgroundColor: m.badgeBg, color: m.badgeColor, whiteSpace: "nowrap" }}>
                          {m.badge}
                        </span>
                      </div>
                      <div style={{ fontSize: "0.69rem", color: "var(--text-secondary)", marginTop: "3px", lineHeight: 1.35 }}>
                        {m.desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Method Parameters */}
          <div style={{ backgroundColor: "var(--bg-secondary)", padding: "14px 16px", borderRadius: "8px", border: "1px solid var(--border-color)", display: "flex", flexDirection: "column", gap: "10px" }}>
            {normMethod === "linear" && (
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", padding: "8px 10px", backgroundColor: "rgba(16,185,129,0.06)", borderRadius: "6px", border: "1px solid rgba(16,185,129,0.18)", lineHeight: "1.45" }}>
                  <strong>📖 Cara Kerja:</strong> Menambah atau mengurangi poin yang sama rata ke semua siswa. Jarak nilai antar siswa tetap utuh (hasil akhir tetap dibatasi 0–{classMaxCap}).
                </div>
                <div>
                  <label style={{ fontSize: "0.8rem", fontWeight: "700", display: "block", marginBottom: "4px" }}>
                    Poin Tambahan (Bisa positif/negatif):
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    className="form-input"
                    value={normLinearPoin}
                    onChange={handleNumericChange(setNormLinearPoin, true)}
                    placeholder="Contoh: 5 atau -3"
                    style={{ padding: "6px 12px", fontSize: "0.85rem", width: "100%", maxWidth: "160px" }}
                  />
                </div>
              </div>
            )}

            {normMethod === "minmax" && (
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", padding: "8px 10px", backgroundColor: "rgba(59,130,246,0.06)", borderRadius: "6px", border: "1px solid rgba(59,130,246,0.15)", lineHeight: "1.45" }}>
                  <strong>📖 Cara Kerja:</strong> Patokannya adalah <strong>nilai nyata di kelas ini</strong> — siswa terendah (<strong>{formatScore(previewData.minBase)}</strong>) ditarik tepat menjadi <strong>Min</strong> dan tertinggi (<strong>{formatScore(previewData.maxBase)}</strong>) menjadi <strong>Max</strong>. Jika nanti ada nilai baru yang mengubah terendah/tertinggi kelas, klik <em>Penyesuaian Ulang</em>.
                </div>
                {previewData.minBase === 0 && previewData.includedCount > 0 && zeroIncludedNisns.length > 0 && (
                  <div style={{ fontSize: "0.72rem", color: "#b45309", backgroundColor: "rgba(245,158,11,0.1)", border: "1px solid rgba(245,158,11,0.3)", borderRadius: "6px", padding: "7px 10px", lineHeight: 1.45, display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                    <span>
                      💡 <strong>Catatan:</strong> Nilai terendah peserta saat ini adalah <strong>0</strong> ({zeroIncludedNisns.length} siswa). Jika angka 0 tersebut berasal dari siswa yang belum ikut ujian/tugas, kecualikan mereka agar tidak memengaruhi skala siswa lain.
                    </span>
                    <button
                      type="button"
                      onClick={() => addExcludedStudents(zeroIncludedNisns)}
                      style={{
                        padding: "3px 9px",
                        fontSize: "0.7rem",
                        fontWeight: "700",
                        borderRadius: "6px",
                        border: "1px solid rgba(245, 158, 11, 0.45)",
                        backgroundColor: "var(--bg-primary)",
                        color: "#b45309",
                        cursor: "pointer",
                        whiteSpace: "nowrap",
                      }}
                    >
                      Kecualikan Nilai 0 ({zeroIncludedNisns.length})
                    </button>
                  </div>
                )}
                <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
                  <div style={{ flex: 1, minWidth: "130px" }}>
                    <label style={{ fontSize: "0.8rem", fontWeight: "700", display: "block", marginBottom: "4px" }}>
                      Target Nilai Terendah (Min):
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      className="form-input"
                      value={normMinTarget}
                      onChange={handleNumericChange(setNormMinTarget)}
                      placeholder="Contoh: 65"
                      style={{ padding: "6px 12px", fontSize: "0.85rem", width: "100%" }}
                    />
                  </div>
                  <div style={{ flex: 1, minWidth: "130px" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", marginBottom: "4px" }}>
                      <label style={{ fontSize: "0.8rem", fontWeight: "700" }}>
                        Target Nilai Tertinggi (Max):
                      </label>
                      {classMaxCap < 100 && Number(normMaxTarget) !== classMaxCap && (
                        <button
                          type="button"
                          onClick={handleSetUpperTargetToMaxCap}
                          style={{ fontSize: "0.68rem", fontWeight: "700", padding: "1px 7px", borderRadius: "999px", border: "1px solid rgba(59,130,246,0.3)", backgroundColor: "rgba(59,130,246,0.1)", color: "#3b82f6", cursor: "pointer" }}
                        >
                          Ikuti MaxCap ({classMaxCap})
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      className="form-input"
                      value={normMaxTarget}
                      onChange={handleNumericChange(setNormMaxTarget)}
                      placeholder={`Contoh: ${classMaxCap}`}
                      style={{ padding: "6px 12px", fontSize: "0.85rem", width: "100%" }}
                    />
                  </div>
                </div>
              </div>
            )}

            {normMethod === "scalemax" && (
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", padding: "8px 10px", backgroundColor: "rgba(139,92,246,0.06)", borderRadius: "6px", border: "1px solid rgba(139,92,246,0.18)", lineHeight: "1.45" }}>
                  <strong>📖 Cara Kerja:</strong> Nilai <strong>0 tetap 0</strong>, sedangkan peraih nilai tertinggi kelas (<strong>{formatScore(previewData.maxBase)}</strong>) dikali rasio agar menjadi <strong>Target Max</strong>. Cocok bila soal terlalu sulit sehingga tidak ada siswa yang mencapai 90–100 (siswa lain ikut naik proporsional).
                </div>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginBottom: "4px" }}>
                    <label style={{ fontSize: "0.8rem", fontWeight: "700" }}>
                      Target Nilai Tertinggi (Max):
                    </label>
                    {classMaxCap < 100 && Number(normMaxOnlyTarget) !== classMaxCap && (
                      <button
                        type="button"
                        onClick={handleSetUpperTargetToMaxCap}
                        style={{ fontSize: "0.68rem", fontWeight: "700", padding: "1px 7px", borderRadius: "999px", border: "1px solid rgba(59,130,246,0.3)", backgroundColor: "rgba(59,130,246,0.1)", color: "#3b82f6", cursor: "pointer" }}
                      >
                        Ikuti MaxCap ({classMaxCap})
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    className="form-input"
                    value={normMaxOnlyTarget}
                    onChange={handleNumericChange(setNormMaxOnlyTarget)}
                    placeholder={`Contoh: ${classMaxCap}`}
                    style={{ padding: "6px 12px", fontSize: "0.85rem", width: "100%", maxWidth: "160px" }}
                  />
                </div>
              </div>
            )}

            {normMethod === "rescale" && (
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", padding: "8px 10px", backgroundColor: "rgba(245,158,11,0.06)", borderRadius: "6px", border: "1px solid rgba(245,158,11,0.2)", lineHeight: "1.45" }}>
                  <strong>📖 Cara Kerja (Rumus Statis):</strong> Tidak bergantung pada nilai teman sekelas — skor mutlak <strong>0</strong> dipetakan ke <strong>Batas Bawah</strong> dan skor mutlak <strong>100</strong> ke <strong>Batas Atas</strong> (dibulatkan ke bilangan bulat). Nilai tertinggi kelas (<strong>{formatScore(previewData.maxBase)}</strong>) tidak otomatis menjadi Batas Atas kecuali memang bernilai 100.<br/>
                  <span style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>
                    Rumus: <code style={{ fontSize: "0.7rem", padding: "1px 4px", borderRadius: "3px", backgroundColor: "var(--bg-tertiary)" }}>Min + (Nilai / 100) × (Max − Min)</code>
                  </span>
                </div>
                <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
                  <div style={{ flex: 1, minWidth: "130px" }}>
                    <label style={{ fontSize: "0.8rem", fontWeight: "700", display: "block", marginBottom: "4px" }}>
                      Batas Bawah (Untuk Skor 0):
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      className="form-input"
                      value={normRescaleMin}
                      onChange={handleNumericChange(setNormRescaleMin)}
                      placeholder="Contoh: 25"
                      style={{ padding: "6px 12px", fontSize: "0.85rem", width: "100%" }}
                    />
                  </div>
                  <div style={{ flex: 1, minWidth: "130px" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", marginBottom: "4px" }}>
                      <label style={{ fontSize: "0.8rem", fontWeight: "700" }}>
                        Batas Atas (Untuk Skor 100):
                      </label>
                      {classMaxCap < 100 && Number(normRescaleMax) !== classMaxCap && (
                        <button
                          type="button"
                          onClick={handleSetUpperTargetToMaxCap}
                          style={{ fontSize: "0.68rem", fontWeight: "700", padding: "1px 7px", borderRadius: "999px", border: "1px solid rgba(59,130,246,0.3)", backgroundColor: "rgba(59,130,246,0.1)", color: "#3b82f6", cursor: "pointer" }}
                        >
                          Ikuti MaxCap ({classMaxCap})
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      className="form-input"
                      value={normRescaleMax}
                      onChange={handleNumericChange(setNormRescaleMax)}
                      placeholder={`Contoh: ${Math.min(95, classMaxCap)}`}
                      style={{ padding: "6px 12px", fontSize: "0.85rem", width: "100%" }}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Live 3-Point Class Effect Preview */}
            {siswaList.length > 0 && (
              <div style={{
                padding: "8px 11px",
                borderRadius: "7px",
                backgroundColor: "var(--bg-primary)",
                border: "1px dashed var(--border-color)",
                fontSize: "0.73rem",
                color: "var(--text-secondary)",
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: "6px 12px",
                lineHeight: 1.4,
              }}>
                {previewData.includedCount === 0 || !lowSample || !highSample ? (
                  <span style={{ color: "#d97706", fontWeight: "700" }}>
                    ⚠️ Semua siswa sedang dikecualikan. Sertakan minimal 1 siswa di daftar bawah untuk melihat efek normalisasi.
                  </span>
                ) : (
                  <>
                    <strong style={{ color: "var(--text-primary)" }}>
                      {previewData.isParamReady ? "📌 Efek pada Peserta:" : "📌 Patokan Peserta Saat Ini:"}
                    </strong>
                    {previewData.isParamReady ? (
                      <>
                        <span>
                          Terendah (<strong>{formatScore(lowSample.normBase)}</strong> → <strong style={{ color: "var(--primary)" }}>{formatScore(lowSample.normalizedScore)}</strong>)
                        </span>
                        {hasMultipleDistinctSamples && midSample && (
                          <span>
                            • Tengah (<strong>{formatScore(midSample.normBase)}</strong> → <strong style={{ color: "var(--primary)" }}>{formatScore(midSample.normalizedScore)}</strong>)
                          </span>
                        )}
                        {hasMultipleDistinctSamples && (
                          <span>
                            • Tertinggi (<strong>{formatScore(highSample.normBase)}</strong> → <strong style={{ color: "var(--primary)" }}>{formatScore(highSample.normalizedScore)}</strong>)
                          </span>
                        )}
                      </>
                    ) : (
                      <span>
                        Terendah <strong>{formatScore(lowSample.normBase)}</strong>
                        {hasMultipleDistinctSamples && midSample ? <> • Tengah <strong>{formatScore(midSample.normBase)}</strong></> : null}
                        {hasMultipleDistinctSamples ? <> • Tertinggi <strong>{formatScore(highSample.normBase)}</strong></> : null}
                        {" "}— isi parameter di atas untuk membandingkan hasilnya.
                      </span>
                    )}
                  </>
                )}
              </div>
            )}

            {hasUpperTargetConflict && (
              <div
                style={{
                  backgroundColor: "rgba(245, 158, 11, 0.1)",
                  border: "1px solid rgba(245, 158, 11, 0.35)",
                  borderRadius: "7px",
                  padding: "8px 11px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px",
                }}
              >
                <span style={{ fontSize: "0.73rem", color: "#d97706", fontWeight: "700", lineHeight: 1.4 }}>
                  ⚠️ Target batas atas ({enteredUpperTarget}) melebihi Batas Nilai Akhir kelas ({classMaxCap}), sehingga nilai di atas {classMaxCap} akan terpotong.
                </span>
                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={handleSetUpperTargetToMaxCap}
                    disabled={isUpdatingMaxCap}
                    style={{
                      padding: "4px 10px",
                      fontSize: "0.72rem",
                      fontWeight: "700",
                      borderRadius: "6px",
                      border: "1px solid rgba(59, 130, 246, 0.35)",
                      backgroundColor: "var(--bg-primary)",
                      color: "#3b82f6",
                      cursor: "pointer",
                    }}
                  >
                    Sesuaikan Target ke {classMaxCap}
                  </button>
                  {enteredUpperTarget >= 50 && enteredUpperTarget <= 100 && (
                    <button
                      type="button"
                      onClick={() => handleRaiseMaxCap(enteredUpperTarget)}
                      disabled={isUpdatingMaxCap}
                      style={{
                        padding: "4px 10px",
                        fontSize: "0.72rem",
                        fontWeight: "700",
                        borderRadius: "6px",
                        border: "1px solid rgba(245, 158, 11, 0.45)",
                        backgroundColor: "rgba(245, 158, 11, 0.16)",
                        color: "#d97706",
                        cursor: isUpdatingMaxCap ? "not-allowed" : "pointer",
                      }}
                    >
                      {isUpdatingMaxCap ? "Menyimpan..." : `Naikkan MaxCap ke ${Math.round(enteredUpperTarget)}`}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Bonus Stars Interaction Mode (only if Bonus Stars add to final score) */}
          {hasBonusPointsFeature && (
            <div style={{ backgroundColor: "rgba(245, 158, 11, 0.06)", padding: "12px 14px", borderRadius: "8px", border: "1px solid rgba(245, 158, 11, 0.25)", display: "flex", flexDirection: "column", gap: "8px" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "6px" }}>
                <span style={{ fontSize: "0.8rem", fontWeight: "800", color: "#d97706" }}>
                  ⭐ Perlakuan Poin Bintang Keaktifan
                </span>
                <span style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>
                  1 ⭐ = +{getBonusStarWeight(kelas?.skemaPenilaian)} poin
                </span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: "8px" }}>
                {[
                  {
                    id: "include",
                    title: "⭐ Sertakan Bintang dalam Normalisasi",
                    desc: "Bintang digabung ke nilai dasar sebelum dinormalisasi. Target atas & MaxCap aman tidak terlewati, peringkat bintang tetap terjaga."
                  },
                  {
                    id: "after",
                    title: "➕ Tambah Bintang Setelah Normalisasi",
                    desc: "Penyesuaian normalisasi dihitung dari nilai murni saja, lalu poin bintang ditambahkan di atasnya (tetap dibatasi MaxCap)."
                  }
                ].map(opt => {
                  const active = bonusMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setBonusMode(opt.id)}
                      style={{
                        textAlign: "left",
                        padding: "9px 11px",
                        borderRadius: "7px",
                        border: active ? "1.5px solid #d97706" : "1px solid var(--border-color)",
                        backgroundColor: active ? "rgba(245, 158, 11, 0.12)" : "var(--bg-primary)",
                        cursor: "pointer",
                        display: "flex",
                        flexDirection: "column",
                        gap: "3px",
                        transition: "all 0.15s ease"
                      }}
                    >
                      <span style={{ fontSize: "0.76rem", fontWeight: "800", color: active ? "#d97706" : "var(--text-primary)" }}>
                        {opt.title}
                      </span>
                      <span style={{ fontSize: "0.69rem", color: "var(--text-secondary)", lineHeight: 1.35 }}>
                        {opt.desc}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
            </>
          )}

          {/* Calculation & Live Preview Table */}
          {siswaList.length > 0 && (() => {
            const {
              computedPreview,
              minBase,
              maxBase,
              hasAnyBonusStars,
              katrolStudentsCount,
              includedCount,
              excludedCount,
              isParamReady,
              avgCurrent,
              avgPredictedFinal,
              clippedCount,
            } = previewData;

            const effectiveBonusMode = hasBonusPointsFeature ? bonusMode : "after";
            const maxCap = Number(kelas?.skemaPenilaian?.maxCap) || 100;
            const showFormulaCol = Boolean(
              (hasBonusPointsFeature && effectiveBonusMode === "after" && hasAnyBonusStars) ||
                katrolStudentsCount > 0 ||
                clippedCount > 0
            );

            const searchQ = studentSearch.trim().toLowerCase();
            const filteredPreview = [...computedPreview]
              .filter((s) => {
                if (studentFilter === "included" && s.isExcluded) return false;
                if (studentFilter === "excluded" && !s.isExcluded) return false;
                if (!searchQ) return true;
                const rawName = (s.nama || "").toLowerCase();
                const maskedName = maskName(s.nama || "").toLowerCase();
                const nisnStr = isPrivacyMasked ? "" : String(s.nisn || "").toLowerCase();
                return rawName.includes(searchQ) || maskedName.includes(searchQ) || nisnStr.includes(searchQ);
              })
              .sort((a, b) => (a.nama || "").localeCompare(b.nama || ""));

            const visibleIncludedCount = filteredPreview.filter((s) => !s.isExcluded).length;
            const allVisibleIncluded = filteredPreview.length > 0 && visibleIncludedCount === filteredPreview.length;
            const someVisibleIncluded = visibleIncludedCount > 0 && visibleIncludedCount < filteredPreview.length;

            const handleToggleVisibleAll = () => {
              if (filteredPreview.length === 0) return;
              const visibleNisns = filteredPreview.map((s) => String(s.nisn));
              const visibleSet = new Set(visibleNisns);
              if (allVisibleIncluded) {
                setExcludedNisns((prev) => normalizeExcludedNisns([...prev, ...visibleNisns]));
              } else {
                setExcludedNisns((prev) => prev.filter((n) => !visibleSet.has(String(n))));
              }
            };

            const hasQuickActions =
              zeroIncludedNisns.length > 0 ||
              incompleteIncludedNisns.length > 0 ||
              katrolIncludedNisns.length > 0 ||
              excludedCount > 0;

            return (
              <div style={{ display: "flex", flexDirection: "column", gap: "10px", ...(isPreviewExpanded ? { flex: 1, minHeight: 0 } : {}) }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", fontSize: "0.78rem", backgroundColor: "var(--bg-tertiary)", padding: "8px 12px", borderRadius: "8px", flexShrink: 0 }}>
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px 12px" }}>
                    <span>
                      Rata-rata: <strong>{formatScore(avgCurrent)}</strong>
                      {isParamReady ? (
                        <> ➔ <strong style={{ color: "var(--primary)" }}>{formatScore(avgPredictedFinal)}</strong></>
                      ) : (
                        <span style={{ color: "var(--text-muted)", marginLeft: "6px" }}>(Isi parameter untuk simulasi)</span>
                      )}
                    </span>
                    <span style={{ color: "var(--text-secondary)" }}>
                      {effectiveBonusMode === "include" && hasAnyBonusStars ? "Dasar Peserta (Murni+⭐)" : "Murni Peserta"}:{" "}
                      <strong style={{ color: "var(--text-primary)" }}>
                        {includedCount > 0 ? `${formatScore(minBase)}–${formatScore(maxBase)}` : "-"}
                      </strong>
                    </span>
                    <span style={{ fontSize: "0.71rem", fontWeight: "700", padding: "1px 8px", borderRadius: "999px", backgroundColor: excludedCount > 0 ? "rgba(245, 158, 11, 0.14)" : "rgba(16, 185, 129, 0.12)", color: excludedCount > 0 ? "#d97706" : "#059669" }}>
                      {includedCount}/{siswaList.length} ikut{excludedCount > 0 ? ` • ${excludedCount} dikecualikan` : ""}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsPreviewExpanded((prev) => !prev)}
                    style={{
                      padding: "4px 10px",
                      borderRadius: "7px",
                      border: "1px solid var(--border-color)",
                      backgroundColor: isPreviewExpanded ? "var(--primary)" : "var(--bg-primary)",
                      color: isPreviewExpanded ? "#ffffff" : "var(--primary)",
                      fontSize: "0.73rem",
                      fontWeight: "700",
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                    }}
                    title={isPreviewExpanded ? "Kecilkan tabel perkiraan dan tampilkan pengaturan rumus" : "Perluas tabel perkiraan nilai agar muat lebih banyak siswa"}
                  >
                    {isPreviewExpanded ? "⤡ Perkecil Tabel" : "⤢ Perluas Perkiraan"}
                  </button>
                </div>

                {/* IMK Student Exclusion & Filter Toolbar */}
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "7px",
                    padding: "8px 10px",
                    borderRadius: "8px",
                    backgroundColor: "var(--bg-secondary)",
                    border: "1px solid var(--border-color)",
                    flexShrink: 0,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                    <div style={{ position: "relative", flex: "1 1 180px", minWidth: "150px", maxWidth: "280px" }}>
                      <input
                        type="text"
                        className="form-input"
                        value={studentSearch}
                        onChange={(e) => setStudentSearch(e.target.value)}
                        placeholder="Cari nama siswa..."
                        aria-label="Cari siswa untuk pengecualian normalisasi"
                        style={{ padding: "5px 26px 5px 10px", fontSize: "0.76rem", width: "100%" }}
                      />
                      {studentSearch && (
                        <button
                          type="button"
                          onClick={() => setStudentSearch("")}
                          aria-label="Bersihkan pencarian siswa"
                          style={{
                            position: "absolute",
                            right: "6px",
                            top: "50%",
                            transform: "translateY(-50%)",
                            background: "none",
                            border: "none",
                            color: "var(--text-muted)",
                            cursor: "pointer",
                            fontSize: "0.78rem",
                            padding: "2px 4px",
                          }}
                        >
                          ✕
                        </button>
                      )}
                    </div>

                    <div role="tablist" aria-label="Filter keikutsertaan siswa" style={{ display: "flex", alignItems: "center", gap: "4px", flexWrap: "wrap" }}>
                      {[
                        { id: "all", label: `Semua (${siswaList.length})` },
                        { id: "included", label: `Ikut (${includedCount})` },
                        { id: "excluded", label: `Dikecualikan (${excludedCount})` },
                      ].map((tab) => {
                        const active = studentFilter === tab.id;
                        const isExcludedTab = tab.id === "excluded" && excludedCount > 0;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => setStudentFilter(tab.id)}
                            style={{
                              padding: "4px 9px",
                              borderRadius: "999px",
                              fontSize: "0.71rem",
                              fontWeight: "700",
                              cursor: "pointer",
                              border: active
                                ? `1px solid ${isExcludedTab ? "#d97706" : "var(--primary)"}`
                                : "1px solid var(--border-color)",
                              backgroundColor: active
                                ? isExcludedTab
                                  ? "rgba(245, 158, 11, 0.14)"
                                  : "rgba(59, 130, 246, 0.12)"
                                : "var(--bg-primary)",
                              color: active
                                ? isExcludedTab
                                  ? "#b45309"
                                  : "var(--primary)"
                                : "var(--text-secondary)",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {tab.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {hasQuickActions && (
                    <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap", fontSize: "0.7rem" }}>
                      <span style={{ color: "var(--text-muted)", fontWeight: "600" }}>Aksi cepat:</span>
                      {zeroIncludedNisns.length > 0 && (
                        <button
                          type="button"
                          onClick={() => addExcludedStudents(zeroIncludedNisns)}
                          style={{
                            padding: "2px 8px",
                            borderRadius: "6px",
                            border: "1px solid rgba(245, 158, 11, 0.35)",
                            backgroundColor: "rgba(245, 158, 11, 0.08)",
                            color: "#b45309",
                            fontSize: "0.7rem",
                            fontWeight: "700",
                            cursor: "pointer",
                          }}
                          title="Kecualikan siswa yang nilai dasarnya masih 0"
                        >
                          + Kecualikan Nilai 0 ({zeroIncludedNisns.length})
                        </button>
                      )}
                      {incompleteIncludedNisns.length > 0 && (
                        <button
                          type="button"
                          onClick={() => addExcludedStudents(incompleteIncludedNisns)}
                          style={{
                            padding: "2px 8px",
                            borderRadius: "6px",
                            border: "1px solid rgba(59, 130, 246, 0.3)",
                            backgroundColor: "rgba(59, 130, 246, 0.07)",
                            color: "#2563eb",
                            fontSize: "0.7rem",
                            fontWeight: "700",
                            cursor: "pointer",
                          }}
                          title="Kecualikan siswa yang komponen nilainya belum terisi semua"
                        >
                          + Kecualikan Belum Lengkap ({incompleteIncludedNisns.length})
                        </button>
                      )}
                      {katrolIncludedNisns.length > 0 && (
                        <button
                          type="button"
                          onClick={() => addExcludedStudents(katrolIncludedNisns)}
                          style={{
                            padding: "2px 8px",
                            borderRadius: "6px",
                            border: "1px solid rgba(16, 185, 129, 0.3)",
                            backgroundColor: "rgba(16, 185, 129, 0.07)",
                            color: "#059669",
                            fontSize: "0.7rem",
                            fontWeight: "700",
                            cursor: "pointer",
                          }}
                          title="Kecualikan siswa yang sudah memiliki Katrol Rahasia"
                        >
                          + Kecualikan Ber-Katrol 🔒 ({katrolIncludedNisns.length})
                        </button>
                      )}
                      {excludedCount > 0 && (
                        <button
                          type="button"
                          onClick={clearAllExclusions}
                          style={{
                            padding: "2px 8px",
                            borderRadius: "6px",
                            border: "1px solid var(--border-color)",
                            backgroundColor: "var(--bg-primary)",
                            color: "var(--text-primary)",
                            fontSize: "0.7rem",
                            fontWeight: "700",
                            cursor: "pointer",
                            marginLeft: "auto",
                          }}
                          title="Batalkan semua pengecualian dan sertakan seluruh siswa"
                        >
                          ↺ Sertakan Semua ({excludedCount})
                        </button>
                      )}
                    </div>
                  )}

                  {excludedCount > 0 && (
                    <div style={{ fontSize: "0.7rem", color: "var(--text-secondary)", lineHeight: 1.35 }}>
                      ℹ️ Centang pada kolom <strong>Siswa</strong> menentukan keikutsertaan. Siswa yang <strong>dikecualikan</strong> tetap memakai nilai aslinya dan tidak memengaruhi batas terendah/tertinggi kelas.
                    </div>
                  )}
                </div>

                {includedCount === 0 && (
                  <div style={{ fontSize: "0.74rem", color: "#b45309", backgroundColor: "rgba(245, 158, 11, 0.12)", border: "1px solid rgba(245, 158, 11, 0.35)", borderRadius: "7px", padding: "8px 11px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap", flexShrink: 0 }}>
                    <span>
                      ⚠️ <strong>Semua siswa dikecualikan.</strong> Sertakan minimal 1 siswa untuk menerapkan normalisasi, atau klik <strong>Reset Normalisasi</strong> untuk menonaktifkan.
                    </span>
                    <button
                      type="button"
                      onClick={clearAllExclusions}
                      style={{
                        padding: "3px 9px",
                        borderRadius: "6px",
                        border: "1px solid rgba(245, 158, 11, 0.45)",
                        backgroundColor: "var(--bg-primary)",
                        color: "#b45309",
                        fontSize: "0.71rem",
                        fontWeight: "700",
                        cursor: "pointer",
                      }}
                    >
                      Sertakan Semua
                    </button>
                  </div>
                )}

                {clippedCount > 0 && (
                  <div style={{ fontSize: "0.73rem", color: "#f59e0b", backgroundColor: "rgba(245,158,11,0.08)", border: "1px solid rgba(245,158,11,0.28)", borderRadius: "6px", padding: "6px 10px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap", flexShrink: 0 }}>
                    <span>
                      ⚠️ Terdapat <strong>{clippedCount} siswa</strong> yang total akhirnya melampaui batas kelas ({maxCap}), sehingga otomatis dipotong menjadi <strong>{maxCap}</strong>.
                    </span>
                    {!hasUpperTargetConflict && maxCap < 100 && (
                      <button
                        type="button"
                        onClick={() => handleRaiseMaxCap(100)}
                        disabled={isUpdatingMaxCap}
                        style={{
                          padding: "3px 9px",
                          fontSize: "0.7rem",
                          fontWeight: "700",
                          borderRadius: "6px",
                          border: "1px solid rgba(245, 158, 11, 0.45)",
                          backgroundColor: "rgba(245, 158, 11, 0.16)",
                          color: "#d97706",
                          cursor: isUpdatingMaxCap ? "not-allowed" : "pointer",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {isUpdatingMaxCap ? "Menyimpan..." : "Naikkan MaxCap ke 100"}
                      </button>
                    )}
                  </div>
                )}

                {katrolStudentsCount > 0 && (
                  <div style={{ fontSize: "0.73rem", color: resetExistingKatrol ? "var(--text-secondary)" : "#34d399", backgroundColor: resetExistingKatrol ? "var(--bg-secondary)" : "rgba(16,185,129,0.08)", border: resetExistingKatrol ? "1px solid var(--border-color)" : "1px solid rgba(16,185,129,0.22)", borderRadius: "6px", padding: "8px 10px", display: "flex", flexDirection: "column", gap: "6px", flexShrink: 0 }}>
                    <div>
                      🔒 Terdapat <strong>{katrolStudentsCount} siswa</strong> dengan <strong>Katrol Rahasia</strong> aktif. Normalisasi (<code>📐</code>) disimpan terpisah sehingga katrol lama {resetExistingKatrol ? "akan ikut direset ke 0" : "tetap ikut dijumlahkan di atas hasil normalisasi (dibatasi MaxCap)"}.
                    </div>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: "7px", cursor: "pointer", fontWeight: "700", color: "var(--text-primary)", fontSize: "0.74rem" }}>
                      <input
                        type="checkbox"
                        checked={resetExistingKatrol}
                        onChange={(e) => setResetExistingKatrol(e.target.checked)}
                        style={{ accentColor: "var(--primary)", width: "14px", height: "14px", cursor: "pointer" }}
                      />
                      <span>Reset Katrol Rahasia lama agar tidak menumpuk di atas hasil normalisasi</span>
                    </label>
                  </div>
                )}

                <div
                  className={`norm-preview-scroll ${isPreviewExpanded ? "norm-preview-expanded" : ""}`}
                  style={{
                    ...(isPreviewExpanded
                      ? { flex: 1, minHeight: 0, maxHeight: "none" }
                      : { maxHeight: "320px" }),
                    overflowY: "auto",
                    overflowX: "auto",
                    border: "1px solid var(--border-color)",
                    borderRadius: "8px",
                  }}
                >
                  <table style={{ width: "100%", fontSize: "0.76rem", borderCollapse: "collapse", minWidth: "460px" }}>
                    <thead style={{ position: "sticky", top: 0, zIndex: 3, backgroundColor: "var(--bg-tertiary)" }}>
                      <tr style={{ backgroundColor: "var(--bg-tertiary)", borderBottom: "1px solid var(--border-color)", textAlign: "left" }}>
                        <th style={{ padding: "8px 10px", position: "sticky", left: 0, zIndex: 4, backgroundColor: "var(--bg-tertiary)", borderRight: "1px solid var(--border-color)", minWidth: "165px" }}>
                          <label style={{ display: "inline-flex", alignItems: "center", gap: "7px", cursor: filteredPreview.length > 0 ? "pointer" : "default", margin: 0 }}>
                            <input
                              type="checkbox"
                              checked={allVisibleIncluded}
                              ref={(el) => {
                                if (el) el.indeterminate = someVisibleIncluded;
                              }}
                              onChange={handleToggleVisibleAll}
                              disabled={filteredPreview.length === 0}
                              aria-label="Sertakan atau kecualikan semua siswa yang tampil"
                              title={allVisibleIncluded ? "Kecualikan semua siswa yang tampil" : "Sertakan semua siswa yang tampil"}
                              style={{ accentColor: "var(--primary)", width: "15px", height: "15px", cursor: "pointer", flexShrink: 0 }}
                            />
                            <span>Siswa (Ikut)</span>
                          </label>
                        </th>
                        <th style={{ padding: "8px 8px", textAlign: "center" }}>
                          {hasAnyBonusStars ? "Murni (+⭐)" : "Murni"}
                        </th>
                        <th style={{ padding: "8px 8px", textAlign: "center" }}>Saat Ini</th>
                        {showFormulaCol && (
                          <th style={{ padding: "8px 8px", textAlign: "center" }}>Hasil Rumus</th>
                        )}
                        <th style={{ padding: "8px 8px", textAlign: "center" }}>Hasil Akhir</th>
                        <th style={{ padding: "8px 8px", textAlign: "center" }}>Perubahan (+/-)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredPreview.length === 0 ? (
                        <tr>
                          <td colSpan={showFormulaCol ? 6 : 5} style={{ padding: "18px 12px", textAlign: "center", color: "var(--text-muted)" }}>
                            <div>
                              {studentFilter === "excluded" && excludedCount === 0
                                ? "Belum ada siswa yang dikecualikan dari normalisasi."
                                : "Tidak ada siswa yang cocok dengan filter pencarian."}
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setStudentSearch("");
                                setStudentFilter("all");
                              }}
                              style={{
                                marginTop: "6px",
                                padding: "3px 10px",
                                borderRadius: "6px",
                                border: "1px solid var(--border-color)",
                                backgroundColor: "var(--bg-secondary)",
                                color: "var(--primary)",
                                fontSize: "0.72rem",
                                fontWeight: "700",
                                cursor: "pointer",
                              }}
                            >
                              Tampilkan Semua Siswa
                            </button>
                          </td>
                        </tr>
                      ) : (
                        filteredPreview.map((s) => {
                          const rowBg = s.isExcluded ? "rgba(148, 163, 184, 0.08)" : "var(--bg-primary)";
                          const willRemoveOldNorm = s.isExcluded && s.normLama !== 0;
                          return (
                            <tr
                              key={s.nisn}
                              style={{
                                borderBottom: "1px solid var(--border-color)",
                                backgroundColor: s.isExcluded ? "rgba(148, 163, 184, 0.08)" : "transparent",
                              }}
                            >
                              <td
                                style={{
                                  padding: "7px 10px",
                                  fontWeight: "600",
                                  position: "sticky",
                                  left: 0,
                                  zIndex: 1,
                                  backgroundColor: rowBg,
                                  borderRight: "1px solid var(--border-color)",
                                }}
                              >
                                <label
                                  style={{
                                    display: "flex",
                                    alignItems: "flex-start",
                                    gap: "7px",
                                    cursor: "pointer",
                                    margin: 0,
                                  }}
                                >
                                  <input
                                    type="checkbox"
                                    checked={!s.isExcluded}
                                    onChange={() => toggleExcludeStudent(s.nisn)}
                                    aria-label={
                                      s.isExcluded
                                        ? `Sertakan ${maskName(s.nama)} dalam normalisasi`
                                        : `Kecualikan ${maskName(s.nama)} dari normalisasi`
                                    }
                                    style={{
                                      accentColor: "var(--primary)",
                                      width: "15px",
                                      height: "15px",
                                      marginTop: "2px",
                                      cursor: "pointer",
                                      flexShrink: 0,
                                    }}
                                  />
                                  <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: "2px" }}>
                                    <span
                                      style={{
                                        color: s.isExcluded ? "var(--text-muted)" : "var(--text-primary)",
                                        textDecoration: s.isExcluded ? "line-through" : "none",
                                        lineHeight: 1.25,
                                      }}
                                    >
                                      {maskName(s.nama)}
                                    </span>
                                    {(s.isExcluded || !s.isComplete || s.normBase === 0) && (
                                      <div style={{ display: "flex", flexWrap: "wrap", gap: "3px" }}>
                                        {s.isExcluded && (
                                          <span style={{ fontSize: "0.58rem", fontWeight: "700", padding: "0 5px", borderRadius: "4px", backgroundColor: "rgba(245, 158, 11, 0.14)", color: "#b45309", border: "1px solid rgba(245, 158, 11, 0.28)" }}>
                                            Dikecualikan
                                          </span>
                                        )}
                                        {!s.isComplete && (
                                          <span style={{ fontSize: "0.58rem", fontWeight: "700", padding: "0 5px", borderRadius: "4px", backgroundColor: "rgba(59, 130, 246, 0.1)", color: "#2563eb" }}>
                                            Belum lengkap
                                          </span>
                                        )}
                                        {s.normBase === 0 && (
                                          <span style={{ fontSize: "0.58rem", fontWeight: "700", padding: "0 5px", borderRadius: "4px", backgroundColor: "var(--bg-tertiary)", color: "var(--text-muted)" }}>
                                            Nilai 0
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </label>
                              </td>
                              <td style={{ padding: "6px 8px", textAlign: "center", color: "var(--text-muted)", opacity: s.isExcluded ? 0.72 : 1 }}>
                                <span>{formatScore(s.totalMurni)}</span>
                                {s.totalPoinBonus > 0 && (
                                  <span style={{ display: "block", fontSize: "0.66rem", color: "#d97706", fontWeight: "700" }}>
                                    +{formatScore(s.totalPoinBonus)} ⭐
                                  </span>
                                )}
                              </td>
                              <td style={{ padding: "6px 8px", textAlign: "center", opacity: s.isExcluded ? 0.78 : 1 }}>
                                <span>{formatScore(s.finalCurrent)}</span>
                                {s.normLama !== 0 && (
                                  <span style={{ display: "block", fontSize: "0.62rem", color: "#8b5cf6", fontWeight: "700" }}>
                                    📐 {formatSignedScore(s.normLama)}
                                  </span>
                                )}
                              </td>
                              {showFormulaCol && (
                                <td
                                  style={{ padding: "6px 8px", textAlign: "center", fontWeight: "700", color: s.isExcluded || !isParamReady ? "var(--text-muted)" : "var(--text-secondary)" }}
                                  title={s.isExcluded ? "Siswa dikecualikan dari rumus normalisasi" : undefined}
                                >
                                  {s.isExcluded ? "–" : isParamReady ? formatScore(s.normalizedScore) : "-"}
                                </td>
                              )}
                              <td style={{ padding: "6px 8px", textAlign: "center", fontWeight: "800", color: !isParamReady ? "var(--text-muted)" : s.isExcluded ? "var(--text-secondary)" : "var(--primary)" }}>
                                {isParamReady ? (
                                  <div style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", gap: "1px" }}>
                                    <span>{formatScore(s.predictedFinal)}</span>
                                    {s.isExcluded ? (
                                      <span style={{ fontSize: "0.59rem", fontWeight: "700", color: "var(--text-muted)" }}>
                                        Tanpa norm
                                      </span>
                                    ) : (s.effectiveKatrolAfter !== 0 || s.isClippedByCap) && (
                                      <span style={{ fontSize: "0.6rem", fontWeight: "700", color: s.isClippedByCap ? "#f59e0b" : "#34d399" }}>
                                        {s.effectiveKatrolAfter !== 0 ? `🔒${formatSignedScore(s.effectiveKatrolAfter)}` : ""}
                                        {s.effectiveKatrolAfter !== 0 && s.isClippedByCap ? " • " : ""}
                                        {s.isClippedByCap ? "Cap" : ""}
                                      </span>
                                    )}
                                  </div>
                                ) : "-"}
                              </td>
                              <td
                                style={{
                                  padding: "6px 8px",
                                  textAlign: "center",
                                  fontWeight: "700",
                                  color: !isParamReady
                                    ? "var(--text-muted)"
                                    : s.isExcluded
                                      ? willRemoveOldNorm
                                        ? "#d97706"
                                        : "var(--text-muted)"
                                      : s.newDelta >= 0
                                        ? "#10b981"
                                        : "#ef4444",
                                }}
                              >
                                {isParamReady
                                  ? s.isExcluded
                                    ? willRemoveOldNorm
                                      ? `📐 ${formatSignedScore(s.normLama)} → 0`
                                      : "0 (Kecuali)"
                                    : formatSignedScore(s.newDelta)
                                  : "-"}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}
        </div>

        {/* Sticky Footer Action Buttons */}
        {siswaList.length > 0 && (
          <div
            style={{
              display: "flex",
              gap: "8px",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              borderTop: "1px solid var(--border-color)",
              padding: "12px clamp(14px, 4vw, 22px) calc(12px + env(safe-area-inset-bottom, 0px)) clamp(14px, 4vw, 22px)",
              backgroundColor: "var(--bg-secondary)",
              flexShrink: 0,
            }}
          >
            <button
              onClick={async () => {
                if (handleLockedAction()) return;
                triggerConfirm("⚠️ Apakah Anda yakin ingin MERESET semua penyesuaian Normalisasi kelas ini? (Nilai Katrol Rahasia individual 🔒 tetap dipertahankan)", async () => {
                  setIsSavingNorm(true);
                  try {
                    const normStudentsUpdates = (kelas.siswa || [])
                      .filter(s => s.nilai?._norm !== undefined && s.nilai?._norm !== null && Number(s.nilai._norm) !== 0)
                      .map(s => ({ nisn: s.nisn, nilai: { _norm: null } }));

                    if (normStudentsUpdates.length > 0) {
                      const res = await fetch(`/api/kelas/${classId}/siswa/bulk-nilai`, {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ updates: normStudentsUpdates }),
                      });
                      if (!res.ok) throw new Error("Gagal mereset normalisasi");
                    }

                    const nextSkema = { ...(kelas?.skemaPenilaian || {}) };
                    delete nextSkema.normConfig;
                    const resSkema = await fetch(`/api/kelas/${classId}`, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ skemaPenilaian: nextSkema }),
                    });
                    if (!resSkema.ok) throw new Error("Gagal mereset konfigurasi normalisasi");

                    onClose();
                    fetchClassDetail();
                  } catch {
                    triggerAlert("Gagal mereset normalisasi.", null, { title: "Gagal", isDanger: true });
                  } finally {
                    setIsSavingNorm(false);
                  }
                }, { confirmText: "Ya, Reset Normalisasi", isDanger: true });
              }}
              className="btn btn-secondary"
              style={{ padding: "7px 12px", fontSize: "0.78rem", color: "var(--danger)", borderColor: "rgba(239, 68, 68, 0.25)" }}
              disabled={isSavingNorm}
            >
              🗑️ Reset Normalisasi
            </button>

            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginLeft: "auto" }}>
              <button
                onClick={onClose}
                className="btn btn-secondary"
                style={{ padding: "7px 14px", fontSize: "0.82rem" }}
                disabled={isSavingNorm}
              >
                Batal
              </button>
              <button
                onClick={async () => {
                  if (!previewData.isParamReady || previewData.includedCount === 0 || handleLockedAction()) return;

                  const incompleteCount = previewData.computedPreview.filter(
                    (s) => !s.isExcluded && !s.isComplete
                  ).length;

                  const applyAction = async () => {
                    setIsSavingNorm(true);
                    try {
                      const updates = previewData.computedPreview
                        .map(s => {
                          const nextNorm = s.newDelta === 0 ? null : s.newDelta;
                          const prevNorm = s.normLama === 0 ? null : s.normLama;
                          const nilaiPatch = {};
                          if (nextNorm !== prevNorm) {
                            nilaiPatch._norm = nextNorm;
                          }
                          if (resetExistingKatrol && s.katrolLama !== 0) {
                            nilaiPatch._katrol = null;
                          }
                          if (Object.keys(nilaiPatch).length === 0) return null;
                          return {
                            nisn: s.nisn,
                            nilai: nilaiPatch
                          };
                        })
                        .filter(Boolean);

                      if (updates.length > 0) {
                        const res = await fetch(`/api/kelas/${classId}/siswa/bulk-nilai`, {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ updates }),
                        });
                        if (!res.ok) {
                          await alertAsync("Gagal menerapkan normalisasi.");
                          return;
                        }
                      }

                      const normSnapshot = buildNormSnapshotFromPreview(previewData);
                      const nextNormConfig = buildNormConfigPayload({
                        method: normMethod,
                        linearPoin: normLinearPoin,
                        minTarget: normMinTarget,
                        maxTarget: normMaxTarget,
                        maxOnlyTarget: normMaxOnlyTarget,
                        rescaleMin: normRescaleMin,
                        rescaleMax: normRescaleMax,
                        bonusMode,
                        excludedNisns: cleanExcludedNisns,
                        ...(normSnapshot || {}),
                      });
                      const resSkema = await fetch(`/api/kelas/${classId}`, {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          skemaPenilaian: {
                            ...(kelas?.skemaPenilaian || {}),
                            normConfig: nextNormConfig,
                          },
                        }),
                      });
                      if (!resSkema.ok) {
                        await alertAsync("Normalisasi nilai tersimpan, namun gagal menyimpan status aturan normalisasi.");
                      }

                      onClose();
                      fetchClassDetail();
                    } catch {
                      await alertAsync("Gagal menerapkan normalisasi.");
                    } finally {
                      setIsSavingNorm(false);
                    }
                  };

                  if (incompleteCount > 0) {
                    triggerConfirm(
                      `Ada ${incompleteCount} siswa peserta normalisasi yang nilai komponennya belum lengkap. Normalisasi tetap bisa diterapkan sekarang, lalu Anda bisa klik "Penyesuaian Ulang" di tabel saat nilai mereka dilengkapi nanti. Lanjutkan?`,
                      applyAction,
                      { confirmText: "Ya, Terapkan", isDanger: false }
                    );
                  } else {
                    applyAction();
                  }
                }}
                className="btn btn-primary"
                style={{
                  padding: "7px 16px",
                  fontSize: "0.82rem",
                  fontWeight: "700",
                  opacity: previewData.isParamReady && previewData.includedCount > 0 ? 1 : 0.65,
                  cursor: previewData.isParamReady && previewData.includedCount > 0 ? "pointer" : "not-allowed"
                }}
                disabled={isSavingNorm || !previewData.isParamReady || previewData.includedCount === 0}
              >
                {isSavingNorm
                  ? "Terapkan..."
                  : !previewData.isParamReady
                    ? "Isi Parameter di Atas"
                    : previewData.includedCount === 0
                      ? "Pilih Minimal 1 Siswa"
                      : previewData.excludedCount > 0
                        ? `Terapkan Normalisasi (${previewData.includedCount}/${siswaList.length} Siswa)`
                        : `Terapkan Normalisasi (${previewData.includedCount} Siswa)`}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
