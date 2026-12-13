"use client";

import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { formatNormConfigSummary, isValidNormConfig } from "@/lib/normalisasi";
import {
  getBonusStarWeight,
  getStudentBonusFinalPoints,
  getStudentTotalStarsCount,
} from "@/lib/bonusStars";
import { formatScore, formatSignedScore } from "@/lib/gradeFormat";
import { scanClassPreFlightAnomalies } from "@/lib/klarifikasi";
import { usePrivacyMask } from "@/components/PrivacyMaskContext";
import { useConfirm } from "@/components/ConfirmProvider";

export default function ClassClosingWizardModal({
  isOpen,
  onClose,
  kelas,
  totalBobot,
  getColScore,
  isLocked = false,
  onOpenKolom,
  onOpenClarifications,
  onOpenNorm,
  onTogglePublish,
  onOpenCetakEkspor,
  onRefreshClass,
}) {
  const { maskName } = usePrivacyMask();
  const { alertAsync } = useConfirm();

  const savedMaxCap = Number(kelas?.skemaPenilaian?.maxCap) || 100;
  const savedBonusToFinal = kelas?.skemaPenilaian?.bonusStarsAddToFinal !== false;
  const isReadOnly = Boolean(kelas?.archived) || Boolean(isLocked);

  const [activeTab, setActiveTab] = useState("studio"); // "studio" | "checklist"
  const [showAnomalies, setShowAnomalies] = useState(false);
  const [controlsExpanded, setControlsExpanded] = useState(true);

  const [searchTerm, setSearchTerm] = useState("");
  const [filterMode, setFilterMode] = useState("all"); // "all" | "below_kkm" | "adjusted"
  const [kkmGapThreshold, setKkmGapThreshold] = useState(3);

  const [draftMaxCap, setDraftMaxCap] = useState(() => savedMaxCap);
  const [draftBonusToFinal, setDraftBonusToFinal] = useState(() => savedBonusToFinal);
  const [draftKatrolMap, setDraftKatrolMap] = useState({}); // { [nisn]: string | number }
  const [savingDraft, setSavingDraft] = useState(false);

  const computed = useMemo(() => {
    if (!kelas) return null;
    const siswaList = Array.isArray(kelas.siswa) ? kelas.siswa : [];
    const kolomList = Array.isArray(kelas.kolomNilai) ? kelas.kolomNilai : [];
    const skema = kelas.skemaPenilaian || {};
    const kkm = Number(skema.kkm ?? 75);
    const enableBonusStars = Boolean(skema.enableBonusStars);
    const bonusWeight = getBonusStarWeight(skema);

    const effectiveSkema = {
      ...skema,
      maxCap: draftMaxCap,
      bonusStarsAddToFinal: draftBonusToFinal,
    };

    let missingStudents = 0;
    let openTickets = 0;
    let savedKatrolCount = 0;
    let normCount = 0;
    let bonusStudentCount = 0;
    let simBelowKkmCount = 0;
    let savedBelowKkmCount = 0;
    let simSum = 0;
    let simMin = null;
    let simMax = null;

    const rows = siswaList.map((s) => {
      const nisnKey = String(s.nisn);
      let filled = 0;
      let totalNilaiTerisi = 0;
      kolomList.forEach((col) => {
        const res = getColScore(s, col, null);
        if (res.isAllFilled) filled++;
        if (res.isFilled) {
          totalNilaiTerisi += res.score * ((Number(col.bobot) || 0) / 100);
        }
      });
      if (filled < kolomList.length) missingStudents++;

      const stars = getStudentTotalStarsCount(s.nilai);
      if (stars > 0) bonusStudentCount++;
      const savedBonusPts = getStudentBonusFinalPoints(s.nilai, skema);
      const simBonusPts = getStudentBonusFinalPoints(s.nilai, effectiveSkema);

      const savedKatrol = Number(s.nilai?._katrol) || 0;
      const hasDraftKatrol = Object.prototype.hasOwnProperty.call(draftKatrolMap, nisnKey);
      const rawDraftVal = hasDraftKatrol ? draftKatrolMap[nisnKey] : savedKatrol === 0 ? "" : String(savedKatrol);
      const simKatrol =
        rawDraftVal === "" || rawDraftVal === "-" || Number.isNaN(Number(rawDraftVal))
          ? 0
          : Number(rawDraftVal);

      const norm = Number(s.nilai?._norm) || 0;
      if (norm !== 0) normCount++;
      if (savedKatrol !== 0) savedKatrolCount++;

      const savedRaw = totalNilaiTerisi + savedKatrol + norm + savedBonusPts;
      const savedFinal = Math.min(savedMaxCap, Math.max(0, savedRaw));

      const simUnclamped = totalNilaiTerisi + simKatrol + norm + simBonusPts;
      const simFinal = Math.min(draftMaxCap, Math.max(0, simUnclamped));
      const isCapped = simUnclamped > draftMaxCap;

      if (kolomList.length > 0) {
        if (savedFinal < kkm) savedBelowKkmCount++;
        if (simFinal < kkm) simBelowKkmCount++;
      }

      simSum += simFinal;
      simMin = simMin === null ? simFinal : Math.min(simMin, simFinal);
      simMax = simMax === null ? simFinal : Math.max(simMax, simFinal);

      const tickets = Array.isArray(s.nilai?._klarifikasi) ? s.nilai._klarifikasi : [];
      openTickets += tickets.filter((t) => t.status === "menunggu" || t.status === "diproses").length;

      const isKatrolChanged = Math.abs(simKatrol - savedKatrol) > 0.0001;

      return {
        student: s,
        nisnKey,
        rawScore: totalNilaiTerisi,
        stars,
        simBonusPts,
        norm,
        savedKatrol,
        rawDraftVal,
        simKatrol,
        savedFinal,
        simFinal,
        isCapped,
        isKatrolChanged,
        isBelowKkm: kolomList.length > 0 && simFinal < kkm,
      };
    });

    const savedNorm = isValidNormConfig(skema.normConfig)
      ? formatNormConfigSummary(skema.normConfig)
      : null;
    const anomalies = scanClassPreFlightAnomalies(kelas);

    return {
      rows,
      studentCount: siswaList.length,
      bobotReady: totalBobot === 100,
      missingStudents,
      openTickets,
      savedBelowKkmCount,
      simBelowKkmCount,
      tuntasCount: Math.max(0, siswaList.length - simBelowKkmCount),
      avgScore: siswaList.length > 0 ? simSum / siswaList.length : 0,
      minScore: simMin ?? 0,
      maxScore: simMax ?? 0,
      kkm,
      enableBonusStars,
      bonusWeight,
      savedNorm,
      normCount,
      savedKatrolCount,
      bonusStudentCount,
      anomalies,
      isPublished: Boolean(kelas.isNilaiAkhirGenerated),
    };
  }, [kelas, totalBobot, getColScore, savedMaxCap, draftMaxCap, draftBonusToFinal, draftKatrolMap]);

  if (!isOpen || !computed || typeof document === "undefined") return null;

  const changedKatrolRows = computed.rows.filter((r) => r.isKatrolChanged);
  const maxCapChanged = Number(draftMaxCap) !== Number(savedMaxCap);
  const bonusModeChanged =
    computed.enableBonusStars && Boolean(draftBonusToFinal) !== Boolean(savedBonusToFinal);
  const hasDraftChanges = changedKatrolRows.length > 0 || maxCapChanged || bonusModeChanged;

  const step1Done =
    computed.bobotReady && computed.missingStudents === 0 && computed.openTickets === 0;
  const step2Done = computed.savedBelowKkmCount === 0;
  const step3Done = Boolean(
    computed.savedNorm || computed.normCount > 0 || computed.savedKatrolCount > 0
  );
  const step4Done = computed.isPublished;

  const filteredRows = computed.rows.filter((r) => {
    if (filterMode === "below_kkm" && !r.isBelowKkm) return false;
    if (filterMode === "adjusted" && r.simKatrol === 0 && !r.isKatrolChanged) return false;
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return (
      String(r.student.nama || "").toLowerCase().includes(q) ||
      String(r.student.nisn || "").toLowerCase().includes(q)
    );
  });

  const handleApplyKkmBoost = () => {
    const gap = Math.max(0, Number(kkmGapThreshold) || 0);
    if (gap <= 0) return;
    const nextMap = { ...draftKatrolMap };
    let affected = 0;

    computed.rows.forEach((r) => {
      const diff = computed.kkm - r.simFinal;
      if (diff > 0 && diff <= gap + 0.0001) {
        const added = Number(diff.toFixed(2));
        const nextKatrol = Number((r.simKatrol + added).toFixed(2));
        nextMap[r.nisnKey] = nextKatrol === 0 ? "" : String(nextKatrol);
        affected += 1;
      }
    });

    if (affected === 0) {
      alertAsync(
        `Tidak ada siswa yang nilainya berada di rentang ${Math.max(0, computed.kkm - gap)} – ${(computed.kkm - 0.01).toFixed(1)} (jarak ≤ ${gap} poin dari KKM ${computed.kkm}).`,
        "Tidak Ada yang Berubah"
      );
      return;
    }
    setDraftKatrolMap(nextMap);
  };

  const handleClearAllKatrol = () => {
    const nextMap = { ...draftKatrolMap };
    computed.rows.forEach((r) => {
      if (r.simKatrol !== 0 || r.savedKatrol !== 0) {
        nextMap[r.nisnKey] = "";
      }
    });
    setDraftKatrolMap(nextMap);
  };

  const handleResetDraft = () => {
    setDraftMaxCap(savedMaxCap);
    setDraftBonusToFinal(savedBonusToFinal);
    setDraftKatrolMap({});
  };

  const handleSaveStudioChanges = async () => {
    if (isReadOnly || savingDraft || !hasDraftChanges) return;
    setSavingDraft(true);
    try {
      if (maxCapChanged || bonusModeChanged) {
        const nextSkema = {
          ...(kelas.skemaPenilaian || {}),
          maxCap: Number(draftMaxCap) || 100,
          bonusStarsAddToFinal: Boolean(draftBonusToFinal),
        };
        const resSkema = await fetch(`/api/kelas/${kelas.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ skemaPenilaian: nextSkema }),
        });
        const dataSkema = await resSkema.json().catch(() => ({}));
        if (!resSkema.ok) {
          throw new Error(dataSkema.error || "Gagal menyimpan aturan Batas Nilai / Bonus.");
        }
      }

      if (changedKatrolRows.length > 0) {
        const updates = changedKatrolRows.map((r) => ({
          nisn: r.student.nisn,
          nilai: {
            _katrol: r.simKatrol === 0 ? null : r.simKatrol,
          },
        }));
        const resBulk = await fetch(`/api/kelas/${kelas.id}/siswa/bulk-nilai`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ updates }),
        });
        const dataBulk = await resBulk.json().catch(() => ({}));
        if (!resBulk.ok) {
          throw new Error(dataBulk.error || "Gagal menyimpan penyesuaian katrol siswa.");
        }
      }

      setDraftKatrolMap({});
      await onRefreshClass?.();
    } catch (err) {
      await alertAsync(err?.message || "Gagal menyimpan perubahan olah nilai akhir.", "Gagal Menyimpan");
    } finally {
      setSavingDraft(false);
    }
  };

  const readinessIssuesCount =
    (computed.bobotReady ? 0 : 1) +
    (computed.missingStudents > 0 ? 1 : 0) +
    (computed.openTickets > 0 ? 1 : 0) +
    (computed.anomalies?.totalWarnings > 0 ? 1 : 0);

  return createPortal(
    <>
      <div
        onClick={() => !savingDraft && onClose()}
        className="animate-fade-in studio-overlay"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="glass-card studio-card"
        >
          {/* Header */}
          <div className="studio-header">
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <h3 className="studio-title">
                  ⚡ Studio Olah Nilai Akhir — {kelas.nama}
                </h3>
                {isReadOnly && (
                  <span
                    style={{
                      fontSize: "0.7rem",
                      fontWeight: "700",
                      padding: "2px 8px",
                      borderRadius: "999px",
                      backgroundColor: "rgba(245, 158, 11, 0.14)",
                      color: "#b45309",
                    }}
                  >
                    🔒 Mode Baca
                  </span>
                )}
              </div>
              <p style={{ margin: "3px 0 0 0", fontSize: "0.78rem", color: "var(--text-secondary)", lineHeight: 1.35 }}>
                Simulasikan normalisasi, katrol rahasia, batas nilai, dan publikasi dalam satu layar sebelum dicetak ke rapor.
              </p>
            </div>
            <button
              type="button"
              disabled={savingDraft}
              onClick={onClose}
              aria-label="Tutup Studio Olah Nilai Akhir"
              className="studio-close-btn"
            >
              ✕
            </button>
          </div>

          {/* Primary Tabs */}
          <div className="studio-tabs" role="tablist" aria-label="Mode Studio Olah Nilai Akhir">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "studio"}
              onClick={() => setActiveTab("studio")}
              className={`studio-tab-btn ${activeTab === "studio" ? "is-active" : ""}`}
            >
              ⚡ Olah &amp; Simulasi Nilai
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "checklist"}
              onClick={() => setActiveTab("checklist")}
              className={`studio-tab-btn ${activeTab === "checklist" ? "is-active" : ""}`}
            >
              <span>🧭 Checklist &amp; Anomali</span>
              {readinessIssuesCount > 0 && (
                <span
                  style={{
                    fontSize: "0.68rem",
                    fontWeight: "800",
                    padding: "1px 6px",
                    borderRadius: "999px",
                    backgroundColor: "#d97706",
                    color: "#fff",
                  }}
                >
                  {readinessIssuesCount}
                </span>
              )}
            </button>
          </div>

          {activeTab === "studio" ? (
            <div className="studio-body">
              {/* Alert strip if there are readiness issues */}
              {readinessIssuesCount > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveTab("checklist")}
                  style={{
                    width: "100%",
                    textAlign: "left",
                    padding: "8px 12px",
                    borderRadius: "10px",
                    border: "1px solid rgba(245, 158, 11, 0.4)",
                    backgroundColor: "rgba(245, 158, 11, 0.1)",
                    color: "#b45309",
                    fontSize: "0.76rem",
                    fontWeight: "700",
                    cursor: "pointer",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "8px",
                    flexShrink: 0,
                  }}
                >
                  <span>
                    ⚠️ Perlu perhatian:{" "}
                    {[
                      !computed.bobotReady ? `Bobot ${totalBobot}%` : null,
                      computed.missingStudents > 0 ? `${computed.missingStudents} siswa nilai belum lengkap` : null,
                      computed.openTickets > 0 ? `${computed.openTickets} tiket menunggu` : null,
                      computed.anomalies?.totalWarnings > 0 ? `${computed.anomalies.totalWarnings} anomali input` : null,
                    ]
                      .filter(Boolean)
                      .join(" • ")}
                  </span>
                  <span style={{ whiteSpace: "nowrap", textDecoration: "underline" }}>Periksa →</span>
                </button>
              )}

              {/* KPI Strip */}
              <div className="studio-kpi-grid">
                <div className="studio-kpi-card">
                  <span className="studio-kpi-label">Tuntas KKM ({computed.kkm})</span>
                  <strong
                    className="studio-kpi-value"
                    style={{
                      color: computed.simBelowKkmCount === 0 ? "#059669" : "#d97706",
                    }}
                  >
                    {computed.tuntasCount}/{computed.studentCount}
                    <span style={{ fontSize: "0.72rem", fontWeight: "700", marginLeft: "4px" }}>
                      ({computed.studentCount > 0 ? Math.round((computed.tuntasCount / computed.studentCount) * 100) : 0}%)
                    </span>
                  </strong>
                </div>
                <div className="studio-kpi-card">
                  <span className="studio-kpi-label">Rata-rata Kelas</span>
                  <strong className="studio-kpi-value">{formatScore(computed.avgScore)}</strong>
                </div>
                <div className="studio-kpi-card">
                  <span className="studio-kpi-label">Min – Maks</span>
                  <strong className="studio-kpi-value">
                    {formatScore(computed.minScore)} – {formatScore(computed.maxScore)}
                  </strong>
                </div>
                <div className="studio-kpi-card">
                  <span className="studio-kpi-label">Fitur Aktif</span>
                  <strong className="studio-kpi-value" style={{ fontSize: "0.8rem" }}>
                    {computed.normCount} Norm • {computed.savedKatrolCount} Katrol
                    {computed.enableBonusStars ? ` • ${computed.bonusStudentCount} ⭐` : ""}
                  </strong>
                </div>
              </div>

              {/* Collapsible Controls Drawer */}
              <div className="studio-controls-box">
                <button
                  type="button"
                  onClick={() => setControlsExpanded((prev) => !prev)}
                  style={{
                    width: "100%",
                    background: "none",
                    border: "none",
                    padding: "2px 0",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    cursor: "pointer",
                    color: "var(--text-primary)",
                    fontSize: "0.82rem",
                    fontWeight: "800",
                  }}
                >
                  <span>🛠️ Alat Pengolahan Cepat (Katrol, Batas Nilai, Normalisasi)</span>
                  <span style={{ fontSize: "0.75rem", color: "var(--primary)" }}>
                    {controlsExpanded ? "Sembunyikan ▴" : "Tampilkan ▾"}
                  </span>
                </button>

                {controlsExpanded && (
                  <div className="studio-tools-grid">
                    {/* Tool 1: Katrol Massal Cerdas */}
                    <div className="studio-tool-card">
                      <div style={{ fontSize: "0.8rem", fontWeight: "800", color: "var(--text-primary)" }}>
                        🎛️ Katrol Massal Mendekati KKM
                      </div>
                      <div style={{ fontSize: "0.73rem", color: "var(--text-secondary)", lineHeight: 1.4 }}>
                        Angkat otomatis siswa yang nilainya berjarak tipis di bawah KKM ({computed.kkm}) agar pas KKM.
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap", marginTop: "2px" }}>
                        <span style={{ fontSize: "0.74rem", fontWeight: "700", color: "var(--text-secondary)" }}>Jarak ≤</span>
                        {[1, 2, 3, 5].map((gapVal) => (
                          <button
                            key={gapVal}
                            type="button"
                            disabled={isReadOnly}
                            onClick={() => setKkmGapThreshold(gapVal)}
                            style={{
                              padding: "4px 9px",
                              borderRadius: "7px",
                              border: Number(kkmGapThreshold) === gapVal ? "1px solid var(--primary)" : "1px solid var(--border-color)",
                              backgroundColor: Number(kkmGapThreshold) === gapVal ? "var(--primary)" : "var(--bg-primary)",
                              color: Number(kkmGapThreshold) === gapVal ? "#fff" : "var(--text-secondary)",
                              fontSize: "0.74rem",
                              fontWeight: "700",
                              cursor: isReadOnly ? "not-allowed" : "pointer",
                            }}
                          >
                            {gapVal} pt
                          </button>
                        ))}
                      </div>
                      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginTop: "4px" }}>
                        <button
                          type="button"
                          disabled={isReadOnly}
                          onClick={handleApplyKkmBoost}
                          className="btn btn-primary"
                          style={{ padding: "6px 12px", fontSize: "0.76rem", fontWeight: "700", minHeight: "34px" }}
                        >
                          ⚡ Angkat ke {computed.kkm}
                        </button>
                        <button
                          type="button"
                          disabled={isReadOnly}
                          onClick={handleClearAllKatrol}
                          className="btn btn-secondary"
                          style={{ padding: "6px 10px", fontSize: "0.74rem", fontWeight: "700", minHeight: "34px" }}
                        >
                          🧹 Nol-kan Katrol
                        </button>
                      </div>
                    </div>

                    {/* Tool 2: MaxCap & Bonus */}
                    <div className="studio-tool-card">
                      <div style={{ fontSize: "0.8rem", fontWeight: "800", color: "var(--text-primary)" }}>
                        🔒 Batas Nilai Akhir (MaxCap) &amp; Bonus
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                        <span style={{ fontSize: "0.74rem", fontWeight: "700", color: "var(--text-secondary)" }}>Maks:</span>
                        {[100, 95, 90, 85].map((capVal) => (
                          <button
                            key={capVal}
                            type="button"
                            disabled={isReadOnly}
                            onClick={() => setDraftMaxCap(capVal)}
                            style={{
                              padding: "4px 9px",
                              borderRadius: "7px",
                              border: Number(draftMaxCap) === capVal ? "1px solid var(--primary)" : "1px solid var(--border-color)",
                              backgroundColor: Number(draftMaxCap) === capVal ? "var(--primary)" : "var(--bg-primary)",
                              color: Number(draftMaxCap) === capVal ? "#fff" : "var(--text-secondary)",
                              fontSize: "0.74rem",
                              fontWeight: "700",
                              cursor: isReadOnly ? "not-allowed" : "pointer",
                            }}
                          >
                            {capVal}
                          </button>
                        ))}
                      </div>
                      {computed.enableBonusStars && (
                        <label
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "8px",
                            fontSize: "0.76rem",
                            fontWeight: "600",
                            color: "var(--text-primary)",
                            cursor: isReadOnly ? "not-allowed" : "pointer",
                            marginTop: "2px",
                          }}
                        >
                          <input
                            type="checkbox"
                            disabled={isReadOnly}
                            checked={draftBonusToFinal}
                            onChange={(e) => setDraftBonusToFinal(e.target.checked)}
                            style={{ accentColor: "var(--primary)", width: "16px", height: "16px" }}
                          />
                          <span>
                            Tambahkan Bonus ⭐ ke Nilai Akhir (+{computed.bonusWeight} pt/⭐)
                          </span>
                        </label>
                      )}
                      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginTop: "4px" }}>
                        <button
                          type="button"
                          disabled={kelas.archived}
                          onClick={() => { onClose(); onOpenNorm(); }}
                          className="btn btn-secondary"
                          style={{ padding: "6px 10px", fontSize: "0.74rem", fontWeight: "700", minHeight: "34px" }}
                        >
                          ⚖️ Normalisasi ({computed.savedNorm ? "Aktif" : "Atur"})
                        </button>
                        <Link
                          href="/guru/remedial"
                          className="btn btn-secondary"
                          style={{ padding: "6px 10px", fontSize: "0.74rem", fontWeight: "700", minHeight: "34px", textDecoration: "none", display: "inline-flex", alignItems: "center" }}
                        >
                          ✨ Pusat Remedial
                        </Link>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Search & Filter Row */}
              <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap", flexShrink: 0 }}>
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="🔍 Cari nama atau NISN siswa..."
                  className="form-input studio-search-input"
                />
                <div style={{ display: "flex", gap: "6px", overflowX: "auto", maxWidth: "100%" }}>
                  {[
                    { id: "all", label: `Semua (${computed.studentCount})` },
                    { id: "below_kkm", label: `< KKM (${computed.simBelowKkmCount})` },
                    {
                      id: "adjusted",
                      label: `Dikatrol (${computed.rows.filter((r) => r.simKatrol !== 0 || r.isKatrolChanged).length})`,
                    },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFilterMode(tab.id)}
                      className={`studio-filter-btn ${filterMode === tab.id ? "is-active" : ""}`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Live Preview Table / List */}
              <div className="studio-list-wrap">
                {filteredRows.length === 0 ? (
                  <div style={{ padding: "28px 14px", textAlign: "center", color: "var(--text-muted)", fontSize: "0.84rem" }}>
                    Tidak ada siswa yang sesuai dengan filter ini.
                  </div>
                ) : (
                  filteredRows.map((r) => {
                    const scoreChanged = Math.abs(r.simFinal - r.savedFinal) > 0.01;
                    return (
                      <div key={r.nisnKey} className="studio-student-row">
                        <div style={{ flex: "1 1 200px", minWidth: 0 }}>
                          <div style={{ fontSize: "0.86rem", fontWeight: "700", color: "var(--text-primary)", wordBreak: "break-word" }}>
                            {maskName(r.student.nama)}
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap", marginTop: "3px", fontSize: "0.72rem", color: "var(--text-secondary)" }}>
                            <span>Murni: <strong>{formatScore(r.rawScore)}</strong></span>
                            {r.simBonusPts > 0 && (
                              <span style={{ color: "#d97706", fontWeight: "700" }}>
                                • ⭐+{formatScore(r.simBonusPts)}
                              </span>
                            )}
                            {r.norm !== 0 && (
                              <span style={{ color: "#7c3aed", fontWeight: "700" }}>
                                • 📐{formatSignedScore(r.norm)}
                              </span>
                            )}
                            {r.isCapped && (
                              <span
                                style={{
                                  fontSize: "0.66rem",
                                  fontWeight: "800",
                                  padding: "1px 5px",
                                  borderRadius: "4px",
                                  backgroundColor: "rgba(59, 130, 246, 0.12)",
                                  color: "var(--primary)",
                                }}
                              >
                                Cap {draftMaxCap}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="studio-row-right">
                          <div style={{ display: "flex", alignItems: "center", gap: "5px" }}>
                            <span style={{ fontSize: "0.72rem", fontWeight: "700", color: "var(--text-muted)" }}>Katrol:</span>
                            <input
                              type="number"
                              step="any"
                              disabled={isReadOnly}
                              value={r.rawDraftVal}
                              placeholder="0"
                              onChange={(e) => {
                                const val = e.target.value;
                                setDraftKatrolMap((prev) => ({
                                  ...prev,
                                  [r.nisnKey]: val,
                                }));
                              }}
                              aria-label={`Katrol nilai ${maskName(r.student.nama)}`}
                              className="form-input studio-katrol-input"
                              style={{
                                borderColor: r.isKatrolChanged ? "var(--primary)" : undefined,
                                backgroundColor: r.isKatrolChanged ? "rgba(59, 130, 246, 0.06)" : undefined,
                              }}
                            />
                          </div>

                          <div style={{ minWidth: "82px", textAlign: "right" }}>
                            <div style={{ fontSize: "0.95rem", fontWeight: "800", color: r.isBelowKkm ? "#dc2626" : "#059669", lineHeight: 1.15 }}>
                              {scoreChanged && (
                                <span style={{ fontSize: "0.72rem", color: "var(--text-muted)", textDecoration: "line-through", marginRight: "4px", fontWeight: "600" }}>
                                  {formatScore(r.savedFinal)}
                                </span>
                              )}
                              {formatScore(r.simFinal)}
                            </div>
                            <span
                              style={{
                                fontSize: "0.66rem",
                                fontWeight: "800",
                                color: r.isBelowKkm ? "#dc2626" : "#059669",
                              }}
                            >
                              {r.isBelowKkm ? `< KKM (${computed.kkm})` : "✓ Tuntas"}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ) : (
            <div style={{ padding: "16px 20px", overflowY: "auto", flex: 1, display: "flex", flexDirection: "column", gap: "12px" }}>
              {/* STEP 1 */}
              <div style={{ padding: "12px 14px", borderRadius: "10px", border: `1px solid ${step1Done ? "rgba(16,185,129,0.35)" : "rgba(245,158,11,0.35)"}`, backgroundColor: step1Done ? "rgba(16,185,129,0.06)" : "var(--bg-secondary)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
                <div style={{ flex: "1 1 260px" }}>
                  <div style={{ fontSize: "0.84rem", fontWeight: "800", color: step1Done ? "#059669" : "var(--text-primary)" }}>
                    {step1Done ? "✅" : "1️⃣"} Langkah 1: Kelengkapan Bobot, Nilai &amp; Tiket Klarifikasi
                  </div>
                  <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", marginTop: "3px", lineHeight: 1.45 }}>
                    • Total bobot: <strong>{totalBobot}%</strong> {computed.bobotReady ? "(Pas 100%)" : "(Harus 100%)"}<br />
                    • Siswa nilai belum lengkap: <strong>{computed.missingStudents}</strong> dari {computed.studentCount} siswa<br />
                    • Tiket klarifikasi menunggu: <strong>{computed.openTickets}</strong>
                  </div>
                </div>
                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                  {!computed.bobotReady && (
                    <button type="button" onClick={() => { onClose(); onOpenKolom(); }} className="btn btn-secondary" style={{ padding: "6px 10px", fontSize: "0.74rem", fontWeight: "700" }}>
                      Atur Bobot →
                    </button>
                  )}
                  {computed.openTickets > 0 && (
                    <button type="button" onClick={() => { onClose(); onOpenClarifications(); }} className="btn btn-primary" style={{ padding: "6px 10px", fontSize: "0.74rem", fontWeight: "700" }}>
                      📩 Tanggapi Tiket ({computed.openTickets})
                    </button>
                  )}
                </div>

                {computed.anomalies?.totalWarnings > 0 && (
                  <div style={{ flexBasis: "100%", marginTop: "4px" }}>
                    <button
                      type="button"
                      onClick={() => setShowAnomalies((v) => !v)}
                      style={{
                        width: "100%",
                        textAlign: "left",
                        padding: "8px 10px",
                        borderRadius: "8px",
                        border: "1px solid rgba(245, 158, 11, 0.38)",
                        backgroundColor: "rgba(245, 158, 11, 0.1)",
                        color: "#b45309",
                        fontSize: "0.74rem",
                        fontWeight: "700",
                        cursor: "pointer",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "8px",
                      }}
                    >
                      <span>
                        🔎 Deteksi Pra-Publikasi: {computed.anomalies.totalWarnings} kejanggalan berpotensi salah input
                      </span>
                      <span style={{ whiteSpace: "nowrap", textDecoration: "underline" }}>
                        {showAnomalies ? "Sembunyikan ▲" : "Lihat Rincian ▼"}
                      </span>
                    </button>

                    {showAnomalies && (
                      <div
                        style={{
                          marginTop: "6px",
                          padding: "10px 12px",
                          borderRadius: "8px",
                          backgroundColor: "var(--bg-primary)",
                          border: "1px solid rgba(245, 158, 11, 0.3)",
                          display: "flex",
                          flexDirection: "column",
                          gap: "8px",
                          fontSize: "0.73rem",
                          color: "var(--text-secondary)",
                        }}
                      >
                        <div style={{ fontSize: "0.71rem", color: "var(--text-muted)" }}>
                          Pemeriksaan otomatis ini bersifat saran untuk mencegah tiket salah input setelah nilai dipublikasikan.
                        </div>
                        {(() => {
                          const items = [];
                          computed.anomalies.typoSuspects.forEach((it) =>
                            items.push({
                              key: `typo-${it.nisn}-${it.colName}`,
                              tag: "Indikasi Typo Satuan",
                              color: "#d97706",
                              text: `${maskName(it.studentName)} — ${it.colName}: nilai ${it.score} (rata-rata kelas ${it.classAvg})`,
                            })
                          );
                          computed.anomalies.zeroSuspects.forEach((it) =>
                            items.push({
                              key: `zero-${it.nisn}-${it.colName}`,
                              tag: "Nilai 0 Mencurigakan",
                              color: "#dc2626",
                              text: `${maskName(it.studentName)} — ${it.colName}: bernilai 0 (rata-rata kelas ${it.classAvg})`,
                            })
                          );
                          computed.anomalies.attendanceContradictions.forEach((it) =>
                            items.push({
                              key: `att-${it.nisn}`,
                              tag: "Hadir Rajin Tapi Nilai Kosong",
                              color: "#2563eb",
                              text: `${maskName(it.studentName)} — kehadiran ${it.attendancePct}%, namun ${it.blankMajorCount} kolom utama masih kosong`,
                            })
                          );
                          const visibleItems = items.slice(0, 8);
                          return (
                            <>
                              <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                                {visibleItems.map((row) => (
                                  <div
                                    key={row.key}
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      gap: "6px",
                                      flexWrap: "wrap",
                                      lineHeight: 1.4,
                                    }}
                                  >
                                    <span
                                      style={{
                                        fontSize: "0.65rem",
                                        fontWeight: "800",
                                        padding: "1px 6px",
                                        borderRadius: "999px",
                                        backgroundColor: "var(--bg-secondary)",
                                        border: "1px solid var(--border-color)",
                                        color: row.color,
                                      }}
                                    >
                                      {row.tag}
                                    </span>
                                    <span style={{ color: "var(--text-primary)" }}>{row.text}</span>
                                  </div>
                                ))}
                              </div>
                              {items.length > 8 && (
                                <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", fontStyle: "italic" }}>
                                  +{items.length - 8} temuan lainnya... Periksa di tabel nilai kelas.
                                </div>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* STEP 2 */}
              <div style={{ padding: "12px 14px", borderRadius: "10px", border: `1px solid ${step2Done ? "rgba(16,185,129,0.35)" : "var(--border-color)"}`, backgroundColor: step2Done ? "rgba(16,185,129,0.06)" : "var(--bg-secondary)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
                <div style={{ flex: "1 1 260px" }}>
                  <div style={{ fontSize: "0.84rem", fontWeight: "800", color: step2Done ? "#059669" : "var(--text-primary)" }}>
                    {step2Done ? "✅" : "2️⃣"} Langkah 2: Hak Remedial Siswa (&lt; KKM {computed.kkm})
                  </div>
                  <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", marginTop: "3px", lineHeight: 1.45 }}>
                    {computed.savedBelowKkmCount === 0
                      ? "Seluruh siswa di kelas ini sudah tuntas di atas KKM."
                      : `Saat ini ada ${computed.savedBelowKkmCount} siswa dengan nilai akhir di bawah KKM (${computed.kkm}). Disarankan selesaikan remedial sebelum normalisasi.`}
                  </div>
                </div>
                <Link href="/guru/remedial" className="btn btn-secondary" style={{ padding: "6px 12px", fontSize: "0.74rem", fontWeight: "700", textDecoration: "none" }}>
                  ✨ Pusat Remedial →
                </Link>
              </div>

              {/* STEP 3 */}
              <div style={{ padding: "12px 14px", borderRadius: "10px", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-secondary)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
                <div style={{ flex: "1 1 260px" }}>
                  <div style={{ fontSize: "0.84rem", fontWeight: "800", color: "var(--text-primary)" }}>
                    {step3Done ? "✅" : "3️⃣"} Langkah 3: Penyesuaian Kelas (Normalisasi &amp; Katrol)
                  </div>
                  <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", marginTop: "3px", lineHeight: 1.45 }}>
                    {computed.savedNorm
                      ? `Normalisasi aktif: ${computed.savedNorm} (${computed.normCount} siswa).`
                      : "Belum ada normalisasi sekelas. Gunakan bila soal terlalu sulit atau nilai rata-rata kelas terlalu rendah."}
                    {computed.savedKatrolCount > 0 ? ` • Katrol individu aktif pada ${computed.savedKatrolCount} siswa.` : ""}
                  </div>
                </div>
                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={() => setActiveTab("studio")}
                    className="btn btn-primary"
                    style={{ padding: "6px 12px", fontSize: "0.74rem", fontWeight: "700" }}
                  >
                    ⚡ Buka Simulasi Katrol
                  </button>
                  <button
                    type="button"
                    disabled={kelas.archived}
                    onClick={() => { onClose(); onOpenNorm(); }}
                    className="btn btn-secondary"
                    style={{ padding: "6px 12px", fontSize: "0.74rem", fontWeight: "700", opacity: kelas.archived ? 0.5 : 1 }}
                  >
                    ⚖️ Normalisasi
                  </button>
                </div>
              </div>

              {/* STEP 4 */}
              <div style={{ padding: "12px 14px", borderRadius: "10px", border: `1px solid ${step4Done ? "rgba(16,185,129,0.35)" : "rgba(59,130,246,0.35)"}`, backgroundColor: step4Done ? "rgba(16,185,129,0.06)" : "rgba(59,130,246,0.05)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
                <div style={{ flex: "1 1 260px" }}>
                  <div style={{ fontSize: "0.84rem", fontWeight: "800", color: step4Done ? "#059669" : "var(--primary)" }}>
                    {step4Done ? "✅" : "4️⃣"} Langkah 4: Publikasi Rapor &amp; Sinkron E-Rapor
                  </div>
                  <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", marginTop: "3px", lineHeight: 1.45 }}>
                    Status portal siswa: <strong>{computed.isPublished ? "🌐 Nilai Akhir Sudah Ditampilkan" : "🔒 Masih Disembunyikan (Privat)"}</strong>.
                  </div>
                </div>
                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={(e) => { onTogglePublish(e); }}
                    className={computed.isPublished ? "btn btn-secondary" : "btn btn-primary"}
                    style={{ padding: "6px 12px", fontSize: "0.74rem", fontWeight: "700" }}
                  >
                    {computed.isPublished ? "🔒 Sembunyikan" : "🚀 Tampilkan Nilai"}
                  </button>
                  <button
                    type="button"
                    onClick={() => { onClose(); onOpenCetakEkspor(); }}
                    className="btn btn-secondary"
                    style={{ padding: "6px 12px", fontSize: "0.74rem", fontWeight: "700" }}
                  >
                    🖨️ Ekspor &amp; E-Rapor
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Footer */}
          <div className="studio-footer">
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              {hasDraftChanges ? (
                <>
                  <span style={{ fontSize: "0.76rem", fontWeight: "700", color: "var(--primary)" }}>
                    ● Draf belum disimpan
                  </span>
                  <button
                    type="button"
                    disabled={savingDraft}
                    onClick={handleResetDraft}
                    style={{ background: "none", border: "none", fontSize: "0.75rem", color: "var(--text-muted)", cursor: "pointer", textDecoration: "underline", padding: "2px 4px" }}
                  >
                    Reset Draf
                  </button>
                </>
              ) : (
                <span style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>
                  Portal: <strong>{computed.isPublished ? "🌐 Publik" : "🔒 Privat"}</strong>
                </span>
              )}
            </div>

            <div className="studio-footer-actions">
              {hasDraftChanges ? (
                <button
                  type="button"
                  disabled={isReadOnly || savingDraft}
                  onClick={handleSaveStudioChanges}
                  className="btn btn-primary"
                  style={{ padding: "8px 14px", fontSize: "0.8rem", fontWeight: "700", minHeight: "38px" }}
                >
                  {savingDraft ? "⏳ Menyimpan..." : "💾 Simpan Perubahan"}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={(e) => onTogglePublish(e)}
                  className={computed.isPublished ? "btn btn-secondary" : "btn btn-primary"}
                  style={{ padding: "8px 12px", fontSize: "0.78rem", fontWeight: "700", minHeight: "38px" }}
                >
                  {computed.isPublished ? "🔒 Sembunyikan Nilai" : "🚀 Tampilkan Nilai"}
                </button>
              )}
              <button
                type="button"
                onClick={() => { onClose(); onOpenCetakEkspor(); }}
                className="btn btn-secondary"
                style={{ padding: "8px 12px", fontSize: "0.78rem", fontWeight: "700", minHeight: "38px" }}
              >
                🖨️ Cetak &amp; e-Rapor
              </button>
            </div>
          </div>
        </div>
      </div>

      <style jsx global>{`
        .studio-overlay {
          position: fixed;
          inset: 0;
          background-color: rgba(15, 23, 42, 0.58);
          backdrop-filter: blur(4px);
          z-index: 1300;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 14px;
        }
        .studio-card {
          width: 100%;
          max-width: 900px;
          height: min(90dvh, 800px);
          max-height: 92dvh;
          background-color: var(--bg-primary);
          border-radius: 16px;
          border: 1px solid var(--border-color);
          box-shadow: 0 20px 50px rgba(0, 0, 0, 0.3);
          display: flex;
          flex-direction: column;
          overflow: hidden;
          padding: 0;
        }
        .studio-header {
          padding: 14px 18px;
          border-bottom: 1px solid var(--border-color);
          background-color: var(--bg-tertiary);
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 12px;
          flex-shrink: 0;
        }
        .studio-title {
          margin: 0;
          font-size: 1.08rem;
          font-weight: 800;
          color: var(--text-primary);
          line-height: 1.3;
        }
        .studio-close-btn {
          width: 40px;
          height: 40px;
          min-width: 40px;
          min-height: 40px;
          border-radius: 10px;
          border: 1px solid var(--border-color);
          background-color: var(--bg-secondary);
          color: var(--text-secondary);
          font-size: 1.1rem;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        .studio-tabs {
          display: flex;
          gap: 8px;
          padding: 10px 18px;
          border-bottom: 1px solid var(--border-color);
          background-color: var(--bg-secondary);
          flex-shrink: 0;
        }
        .studio-tab-btn {
          min-height: 38px;
          padding: 6px 14px;
          border-radius: 9px;
          border: 1px solid var(--border-color);
          background-color: var(--bg-primary);
          color: var(--text-secondary);
          font-size: 0.8rem;
          font-weight: 700;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 6px;
        }
        .studio-tab-btn.is-active {
          border-color: var(--primary);
          background-color: rgba(59, 130, 246, 0.12);
          color: var(--primary);
        }
        .studio-body {
          flex: 1;
          min-height: 0;
          padding: 12px 18px;
          display: flex;
          flex-direction: column;
          gap: 10px;
          overflow: hidden;
        }
        .studio-kpi-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 8px;
          flex-shrink: 0;
        }
        .studio-kpi-card {
          padding: 8px 10px;
          border-radius: 10px;
          border: 1px solid var(--border-color);
          background-color: var(--bg-secondary);
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        .studio-kpi-label {
          font-size: 0.68rem;
          font-weight: 700;
          color: var(--text-muted);
          text-transform: uppercase;
        }
        .studio-kpi-value {
          font-size: 0.94rem;
          font-weight: 800;
          color: var(--text-primary);
        }
        .studio-controls-box {
          padding: 10px 12px;
          border-radius: 12px;
          border: 1px solid var(--border-color);
          background-color: var(--bg-secondary);
          display: flex;
          flex-direction: column;
          gap: 8px;
          flex-shrink: 0;
        }
        .studio-tools-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 10px;
        }
        .studio-tool-card {
          padding: 10px 12px;
          border-radius: 10px;
          border: 1px solid var(--border-color);
          background-color: var(--bg-primary);
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .studio-search-input {
          flex: 1 1 200px;
          min-height: 38px;
          padding: 6px 12px;
          font-size: 0.84rem;
        }
        .studio-filter-btn {
          min-height: 36px;
          padding: 5px 10px;
          border-radius: 8px;
          border: 1px solid var(--border-color);
          background-color: var(--bg-secondary);
          color: var(--text-secondary);
          font-size: 0.74rem;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
        }
        .studio-filter-btn.is-active {
          border-color: var(--primary);
          background-color: rgba(59, 130, 246, 0.12);
          color: var(--primary);
        }
        .studio-list-wrap {
          flex: 1;
          min-height: 180px;
          overflow-y: auto;
          display: flex;
          flex-direction: column;
          gap: 6px;
          padding-right: 2px;
        }
        .studio-student-row {
          padding: 8px 12px;
          border-radius: 10px;
          border: 1px solid var(--border-color);
          background-color: var(--bg-secondary);
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }
        .studio-row-right {
          display: flex;
          align-items: center;
          gap: 12px;
          flex-shrink: 0;
        }
        .studio-katrol-input {
          width: 70px;
          padding: 5px 8px;
          min-height: 34px;
          text-align: center;
          font-size: 0.84rem;
          font-weight: 700;
        }
        .studio-footer {
          padding: 10px 18px;
          border-top: 1px solid var(--border-color);
          background-color: var(--bg-secondary);
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
          flex-shrink: 0;
        }
        .studio-footer-actions {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }

        @media (max-width: 720px) {
          .studio-kpi-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .studio-tools-grid {
            grid-template-columns: 1fr;
          }
        }

        @media (max-width: 640px) {
          .studio-overlay {
            padding: 0;
            align-items: flex-end;
          }
          .studio-card {
            height: 94dvh;
            max-height: 94dvh;
            border-radius: 18px 18px 0 0;
            border-bottom: none;
          }
          .studio-header,
          .studio-tabs,
          .studio-body,
          .studio-footer {
            padding-left: 14px;
            padding-right: 14px;
          }
          .studio-search-input,
          .studio-katrol-input {
            font-size: 16px !important;
          }
          .studio-body {
            overflow-y: auto;
          }
          .studio-list-wrap {
            min-height: 220px;
          }
          .studio-row-right {
            width: 100%;
            justify-content: space-between;
          }
          .studio-footer-actions {
            width: 100%;
            display: grid;
            grid-template-columns: 1fr 1fr;
          }
        }
      `}</style>
    </>,
    document.body
  );
}
