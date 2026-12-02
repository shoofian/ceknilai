"use client";

import { useState, useMemo, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { getBonusStarWeight } from "@/lib/bonusStars";

const emptySubscribe = () => () => {};
const getClientMounted = () => true;
const getServerMounted = () => false;
import {
  FlaskConical,
  ClipboardCheck,
  Star,
  SlidersHorizontal,
  ShieldCheck,
  Info,
  Lock,
  Archive,
  X,
  ArrowRight,
  Settings2,
} from "lucide-react";

const REMEDIAL_POLICY_LABELS = {
  max_kkm: "Maksimal KKM",
  average: "Rata-rata Nilai Murni & Perbaikan",
  max_value: "Nilai Tertinggi",
  actual: "Nilai Hasil Perbaikan",
};

function ToggleSwitch({ checked, onChange, disabled = false, size = "md", label }) {
  const isSmall = size === "sm";
  const width = isSmall ? 36 : 44;
  const height = isSmall ? 20 : 24;
  const thumbSize = isSmall ? 14 : 18;
  const padding = 3;
  const translateX = checked ? width - thumbSize - padding * 2 : 0;

  return (
    <button
      type="button"
      role="switch"
      aria-checked={!!checked}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled && onChange) onChange();
      }}
      style={{
        position: "relative",
        width: `${width}px`,
        height: `${height}px`,
        borderRadius: "999px",
        border: "none",
        padding: `${padding}px`,
        backgroundColor: checked ? "#10b981" : "rgba(148, 163, 184, 0.45)",
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.55 : 1,
        transition: "background-color 0.2s ease, opacity 0.2s ease, box-shadow 0.2s ease",
        display: "inline-flex",
        alignItems: "center",
        flexShrink: 0,
        boxShadow: checked ? "0 0 0 1px rgba(16, 185, 129, 0.25)" : "inset 0 1px 2px rgba(0, 0, 0, 0.12)",
      }}
      title={checked ? "Nonaktifkan fitur" : "Aktifkan fitur"}
    >
      <span
        style={{
          width: `${thumbSize}px`,
          height: `${thumbSize}px`,
          borderRadius: "50%",
          backgroundColor: "#ffffff",
          boxShadow: "0 1px 3px rgba(15, 23, 42, 0.28)",
          transform: `translateX(${translateX}px)`,
          transition: "transform 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
          display: "block",
        }}
      />
    </button>
  );
}

function FeatureCard({
  icon: Icon,
  accentBg,
  accentColor,
  title,
  badgeText,
  isActive,
  description,
  onToggle,
  toggleDisabled,
  toggleLabel,
  disabledReason,
  children,
}) {
  return (
    <div
      style={{
        padding: "16px 18px",
        borderRadius: "14px",
        backgroundColor: isActive ? "var(--bg-secondary, #ffffff)" : "var(--bg-secondary, #ffffff)",
        border: isActive
          ? "1.5px solid rgba(16, 185, 129, 0.45)"
          : "1px solid var(--border-color, #e2e8f0)",
        boxShadow: isActive
          ? "0 6px 18px -4px rgba(16, 185, 129, 0.12), 0 2px 6px -1px rgba(15, 23, 42, 0.04)"
          : "0 2px 8px -2px rgba(15, 23, 42, 0.04)",
        transition: "border-color 0.2s ease, box-shadow 0.2s ease",
      }}
    >
      {/* Uniform Card Header */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "14px" }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: "12px", minWidth: 0, flex: 1 }}>
          <div
            style={{
              width: "40px",
              height: "40px",
              borderRadius: "10px",
              backgroundColor: accentBg,
              color: accentColor,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <Icon size={20} strokeWidth={2.2} />
          </div>

          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <h4
                style={{
                  margin: 0,
                  fontSize: "0.95rem",
                  fontWeight: "700",
                  color: "var(--text-primary)",
                  lineHeight: 1.3,
                }}
              >
                {title}
              </h4>
              <span
                style={{
                  fontSize: "0.68rem",
                  fontWeight: "700",
                  padding: "2px 8px",
                  borderRadius: "999px",
                  backgroundColor: isActive ? "rgba(16, 185, 129, 0.14)" : "var(--bg-tertiary, #f1f5f9)",
                  color: isActive ? "#10b981" : "var(--text-muted, #64748b)",
                  letterSpacing: "0.01em",
                  whiteSpace: "nowrap",
                }}
              >
                {badgeText}
              </span>
            </div>

            <p
              style={{
                margin: "4px 0 0 0",
                fontSize: "0.78rem",
                color: "var(--text-secondary)",
                lineHeight: "1.45",
              }}
            >
              {description}
            </p>

            {disabledReason && (
              <p
                style={{
                  margin: "5px 0 0 0",
                  fontSize: "0.72rem",
                  color: "var(--warning, #f59e0b)",
                  fontWeight: "600",
                }}
              >
                {disabledReason}
              </p>
            )}
          </div>
        </div>

        {/* Right ON/OFF Toggle */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "4px", paddingTop: "2px" }}>
          <ToggleSwitch
            checked={isActive}
            onChange={onToggle}
            disabled={toggleDisabled}
            label={toggleLabel}
          />
          <span
            style={{
              fontSize: "0.65rem",
              fontWeight: "700",
              color: isActive ? "#10b981" : "var(--text-muted)",
              letterSpacing: "0.04em",
            }}
          >
            {isActive ? "ON" : "OFF"}
          </span>
        </div>
      </div>

      {/* Uniform Expandable Config Area when Active */}
      {isActive && children && (
        <div
          style={{
            marginTop: "14px",
            padding: "12px 14px",
            borderRadius: "10px",
            backgroundColor: "var(--bg-tertiary, #f1f5f9)",
            border: "1px solid var(--border-color, #e2e8f0)",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
}

export default function AdvancedToolsModal({
  isOpen,
  onClose,
  kelas = {},
  isLocked = false,
  onOpenNormModal,
  onOpenRemedialModal,
  onResetNormalisasi,
  onToggleBonusStars,
  onUpdateSkema,
}) {
  const mounted = useSyncExternalStore(emptySubscribe, getClientMounted, getServerMounted);
  const [selectedRemedialColId, setSelectedRemedialColId] = useState("");
  const currentMaxCap = Number(kelas.skemaPenilaian?.maxCap ?? 100);
  const [maxCapDraft, setMaxCapDraft] = useState(null);
  const [lastCustomCap, setLastCustomCap] = useState(95);
  const currentBonusWeight = getBonusStarWeight(kelas.skemaPenilaian);
  const [bonusWeightDraft, setBonusWeightDraft] = useState(null);
  const [isSavingBonusWeight, setIsSavingBonusWeight] = useState(false);
  const [bonusWeightFeedback, setBonusWeightFeedback] = useState("");

  const maxCapInput = maxCapDraft && maxCapDraft.base === currentMaxCap ? maxCapDraft.value : currentMaxCap;
  const bonusWeightInput =
    bonusWeightDraft && bonusWeightDraft.base === currentBonusWeight
      ? bonusWeightDraft.value
      : currentBonusWeight;

  const kolomNilai = kelas?.kolomNilai;
  const siswaList = kelas?.siswa;

  // Flatten assessment options (excluding presensi) and track existing remedial counts
  const assessmentItems = useMemo(() => {
    const items = [];
    const safeSiswa = siswaList || [];

    const countRemedialForCol = (colId) => {
      const key = `${colId}_remedial`;
      return safeSiswa.reduce((acc, s) => (s.nilai?.[key] ? acc + 1 : acc), 0);
    };

    (kolomNilai || []).forEach((col) => {
      if (col.isGroup && col.subKolom?.length > 0) {
        const subs = col.subKolom
          .filter((sub) => !sub.isPresensi)
          .map((sub) => ({
            id: sub.id,
            label: `${col.nama} › ${sub.nama}`,
            bobot: sub.bobot,
            remedialCount: countRemedialForCol(sub.id),
            targetCol: {
              ...sub,
              id: sub.id,
              nama: `${col.nama} › ${sub.nama}`,
              subNama: sub.nama,
              parentNama: col.nama,
              parentId: col.id,
              parentBobot: col.bobot,
              isSub: true,
            },
          }));
        if (subs.length > 0) {
          items.push({ isGroup: true, groupId: col.id, groupLabel: `${col.nama} (Bobot ${col.bobot}%)`, subs });
        }
      } else if (!col.isPresensi) {
        items.push({
          isGroup: false,
          id: col.id,
          label: `${col.nama} (Bobot ${col.bobot}%)`,
          remedialCount: countRemedialForCol(col.id),
          targetCol: col,
        });
      }
    });

    return items;
  }, [kolomNilai, siswaList]);

  const flatTargetMap = useMemo(() => {
    const map = new Map();
    assessmentItems.forEach((item) => {
      if (item.isGroup) {
        item.subs.forEach((sub) => map.set(sub.id, sub.targetCol));
      } else {
        map.set(item.id, item.targetCol);
      }
    });
    return map;
  }, [assessmentItems]);

  const totalRemedialRecords = useMemo(() => {
    let total = 0;
    assessmentItems.forEach((item) => {
      if (item.isGroup) {
        item.subs.forEach((sub) => {
          total += sub.remedialCount;
        });
      } else {
        total += item.remedialCount;
      }
    });
    return total;
  }, [assessmentItems]);

  const activeRemedialColId = flatTargetMap.has(selectedRemedialColId) ? selectedRemedialColId : "";

  if (!isOpen || !mounted) return null;

  const isDisabled = isLocked || !!kelas?.archived;
  const totalStudents = (kelas?.siswa || []).length;

  // Feature 1: Remedial & Pengayaan
  const isRemedialActive = kelas.skemaPenilaian?.enableRemedial !== false;
  const currentKKM = kelas.skemaPenilaian?.kkm || 75;
  const remedialPolicyLabel = REMEDIAL_POLICY_LABELS[kelas.skemaPenilaian?.remedialPolicy || "max_kkm"] || "Maksimal KKM";

  // Feature 2: Poin Bonus Keaktifan
  const isBonusActive = !!kelas.skemaPenilaian?.enableBonusStars;
  const isBonusAddToFinal = kelas.skemaPenilaian?.bonusStarsAddToFinal !== false;

  // Feature 3: Normalisasi Nilai Akhir
  const normalizedCount = (kelas?.siswa || []).filter(
    (s) => s.nilai?._norm !== undefined && s.nilai?._norm !== null && Number(s.nilai._norm) !== 0
  ).length;
  const isNormActive = normalizedCount > 0;

  // Feature 4: Batas Nilai Akhir (MaxCap)
  const isMaxCapActive = currentMaxCap < 100;

  const activeFeatureCount = [isRemedialActive, isBonusActive, isNormActive, isMaxCapActive].filter(Boolean).length;

  const handleSaveMaxCap = (valToSave) => {
    const val = Number(valToSave !== undefined ? valToSave : maxCapInput);
    if (!isNaN(val) && val >= 50 && val <= 100) {
      if (val < 100) setLastCustomCap(val);
      setMaxCapDraft(null);
      onUpdateSkema({ maxCap: val });
    }
  };

  const handleToggleMaxCap = () => {
    if (isMaxCapActive) {
      if (currentMaxCap < 100) setLastCustomCap(currentMaxCap);
      setMaxCapDraft(null);
      onUpdateSkema({ maxCap: 100 });
    } else {
      const nextCap = lastCustomCap < 100 && lastCustomCap >= 50 ? lastCustomCap : 95;
      setMaxCapDraft(null);
      onUpdateSkema({ maxCap: nextCap });
    }
  };

  const handleOpenSelectedRemedial = () => {
    const targetCol = flatTargetMap.get(activeRemedialColId);
    if (!targetCol) return;
    onClose();
    onOpenRemedialModal(targetCol);
  };

  const handleToggleNormalisasi = () => {
    if (isNormActive) {
      if (onResetNormalisasi) {
        onResetNormalisasi();
      } else {
        onClose();
        onOpenNormModal();
      }
    } else {
      onClose();
      onOpenNormModal();
    }
  };

  const handleSaveBonusWeight = async (valToSave) => {
    const rawStr = String(valToSave !== undefined ? valToSave : bonusWeightInput).trim().replace(",", ".");
    const val = Number(rawStr);
    if (!rawStr || isNaN(val) || val <= 0 || val > 50 || isSavingBonusWeight) return;
    const rounded = Number(val.toFixed(2));
    setIsSavingBonusWeight(true);
    setBonusWeightFeedback("");
    try {
      const ok = await onUpdateSkema({ bonusStarWeight: rounded });
      if (ok !== false) {
        setBonusWeightDraft(null);
        setBonusWeightFeedback(`✓ Tersimpan (+${rounded} poin/⭐)`);
        setTimeout(() => setBonusWeightFeedback(""), 2500);
      }
    } finally {
      setIsSavingBonusWeight(false);
    }
  };

  const normalizedBonusWeightStr = String(bonusWeightInput ?? "").trim().replace(",", ".");
  const parsedBonusWeight = Number(normalizedBonusWeightStr);
  const isBonusWeightInputValid =
    normalizedBonusWeightStr !== "" &&
    !isNaN(parsedBonusWeight) &&
    parsedBonusWeight > 0 &&
    parsedBonusWeight <= 50;

  const isMaxCapInputValid =
    maxCapInput !== "" && !isNaN(Number(maxCapInput)) && Number(maxCapInput) >= 50 && Number(maxCapInput) <= 100;

  const modalContent = (
    <div className="no-print" onClick={onClose} style={backdropStyle}>
      <div
        className="animate-fade-in"
        onClick={(e) => e.stopPropagation()}
        style={containerStyle}
      >
        {/* Modal Header */}
        <div style={headerStyle}>
          <div style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0 }}>
            <div
              style={{
                width: "42px",
                height: "42px",
                borderRadius: "12px",
                backgroundColor: "rgba(59, 130, 246, 0.12)",
                color: "var(--primary, #3b82f6)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <FlaskConical size={22} strokeWidth={2.2} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <h3 style={{ margin: 0, fontSize: "1.1rem", fontWeight: "800", color: "var(--text-primary)" }}>
                  Fitur Lanjutan Kelas
                </h3>
                <span
                  style={{
                    fontSize: "0.7rem",
                    fontWeight: "700",
                    padding: "2px 9px",
                    borderRadius: "999px",
                    backgroundColor: "var(--bg-tertiary, #f1f5f9)",
                    color: "var(--text-secondary)",
                    border: "1px solid var(--border-color, #e2e8f0)",
                  }}
                >
                  {activeFeatureCount}/4 Aktif
                </span>
              </div>
              <p style={{ margin: "3px 0 0 0", fontSize: "0.78rem", color: "var(--text-secondary)" }}>
                Aktifkan atau nonaktifkan fitur tambahan sesuai kebutuhan penilaian kelas ini.
              </p>
            </div>
          </div>
          <button onClick={onClose} style={closeBtnStyle} title="Tutup" aria-label="Tutup modal">
            <X size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div style={bodyStyle}>
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            {/* Read-only / Locked Notice */}
            {isDisabled && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  padding: "10px 14px",
                  borderRadius: "10px",
                  backgroundColor: "rgba(245, 158, 11, 0.1)",
                  border: "1px solid rgba(245, 158, 11, 0.3)",
                  color: "var(--text-primary)",
                  fontSize: "0.78rem",
                  fontWeight: "600",
                }}
              >
                {kelas?.archived ? <Archive size={16} color="#f59e0b" /> : <Lock size={16} color="#f59e0b" />}
                <span>
                  {kelas?.archived
                    ? "Kelas ini berada di Arsip. Pengaturan fitur lanjutan dalam mode baca-saja."
                    : "Masa aktif akun telah berakhir. Perpanjang masa aktif untuk mengubah pengaturan ini."}
                </span>
              </div>
            )}

            {/* 1. Program Remedial & Pengayaan */}
            <FeatureCard
              icon={ClipboardCheck}
              accentBg="rgba(239, 68, 68, 0.12)"
              accentColor="#ef4444"
              title="Program Remedial & Pengayaan"
              badgeText={
                isRemedialActive
                  ? totalRemedialRecords > 0
                    ? `Aktif • ${totalRemedialRecords} catatan`
                    : `Aktif • KKM ${currentKKM}`
                  : "Nonaktif"
              }
              isActive={isRemedialActive}
              description={`Kelola tes remedial siswa di bawah KKM (${currentKKM}) atau pengayaan tanpa menimpa nilai murni.`}
              onToggle={() => onUpdateSkema({ enableRemedial: !isRemedialActive })}
              toggleDisabled={isDisabled}
              toggleLabel="Aktifkan Program Remedial dan Pengayaan"
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "6px" }}>
                <span style={{ fontSize: "0.74rem", fontWeight: "600", color: "var(--text-secondary)" }}>
                  Metode: <strong style={{ color: "var(--text-primary)" }}>{remedialPolicyLabel}</strong> • KKM:{" "}
                  <strong style={{ color: "var(--text-primary)" }}>{currentKKM}</strong>
                </span>
              </div>

              {assessmentItems.length > 0 ? (
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                  <select
                    className="form-select"
                    value={activeRemedialColId}
                    onChange={(e) => setSelectedRemedialColId(e.target.value)}
                    disabled={isDisabled}
                    style={{ ...selectStyle, flex: "1 1 220px" }}
                  >
                    <option value="">-- Pilih kolom asesmen untuk dikelola --</option>
                    {assessmentItems.map((item) => {
                      if (item.isGroup) {
                        return (
                          <optgroup key={item.groupId} label={item.groupLabel}>
                            {item.subs.map((sub) => (
                              <option key={sub.id} value={sub.id}>
                                {sub.label}
                                {sub.remedialCount > 0 ? ` (${sub.remedialCount} siswa)` : ""}
                              </option>
                            ))}
                          </optgroup>
                        );
                      }
                      return (
                        <option key={item.id} value={item.id}>
                          {item.label}
                          {item.remedialCount > 0 ? ` (${item.remedialCount} siswa)` : ""}
                        </option>
                      );
                    })}
                  </select>
                  <button
                    type="button"
                    onClick={handleOpenSelectedRemedial}
                    disabled={isDisabled || !activeRemedialColId}
                    className="btn btn-primary"
                    style={actionBtnStyle}
                  >
                    <span>Buka Remedial</span>
                    <ArrowRight size={15} />
                  </button>
                </div>
              ) : (
                <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                  Belum ada kolom asesmen. Tambahkan komponen nilai terlebih dahulu.
                </span>
              )}
            </FeatureCard>

            {/* 2. Poin Bonus Keaktifan */}
            <FeatureCard
              icon={Star}
              accentBg="rgba(245, 158, 11, 0.14)"
              accentColor="#f59e0b"
              title="Poin Bonus Keaktifan (⭐)"
              badgeText={
                isBonusActive
                  ? isBonusAddToFinal
                    ? `Aktif • +${currentBonusWeight} Poin/⭐`
                    : "Aktif • Rekap Saja"
                  : "Nonaktif"
              }
              isActive={isBonusActive}
              description="Tampilkan kolom bintang (⭐) di tabel nilai untuk mencatat apresiasi keaktifan harian siswa."
              onToggle={onToggleBonusStars}
              toggleDisabled={isDisabled}
              toggleLabel="Aktifkan Poin Bonus Keaktifan"
            >
              <div
                onClick={() => {
                  if (!isDisabled) onUpdateSkema({ bonusStarsAddToFinal: !isBonusAddToFinal });
                }}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "12px",
                  padding: "10px 12px",
                  borderRadius: "8px",
                  backgroundColor: "var(--bg-secondary, #ffffff)",
                  border: "1px solid var(--border-color, #e2e8f0)",
                  cursor: isDisabled ? "not-allowed" : "pointer",
                }}
              >
                <div>
                  <div style={{ fontSize: "0.8rem", fontWeight: "700", color: "var(--text-primary)" }}>
                    Tambahkan Poin Bintang ke Nilai Akhir
                  </div>
                  <div style={{ fontSize: "0.73rem", color: "var(--text-secondary)", marginTop: "2px" }}>
                    {isBonusAddToFinal
                      ? `Setiap 1 ⭐ otomatis menambah +${currentBonusWeight} poin ke N. AKHIR siswa.`
                      : "Jumlah ⭐ tetap direkap di tabel & Excel, namun tidak mengubah N. AKHIR."}
                  </div>
                </div>
                <ToggleSwitch
                  size="sm"
                  checked={isBonusAddToFinal}
                  onChange={() => onUpdateSkema({ bonusStarsAddToFinal: !isBonusAddToFinal })}
                  disabled={isDisabled}
                  label="Tambahkan poin bintang ke nilai akhir"
                />
              </div>

              {isBonusAddToFinal && (
                <div
                  style={{
                    padding: "10px 12px",
                    borderRadius: "8px",
                    backgroundColor: "var(--bg-secondary, #ffffff)",
                    border: "1px solid var(--border-color, #e2e8f0)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
                    <div>
                      <div style={{ fontSize: "0.78rem", fontWeight: "700", color: "var(--text-primary)" }}>
                        Nilai Tambahan per 1 Bintang (⭐)
                      </div>
                      <div style={{ fontSize: "0.71rem", color: "var(--text-secondary)", marginTop: "1px" }}>
                        Contoh: 3 ⭐ akan menambah <strong>+{Number((3 * currentBonusWeight).toFixed(2))}</strong> poin ke N. AKHIR.
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                      {[0.5, 1, 2, 3, 5].map((preset) => {
                        const selected = currentBonusWeight === preset;
                        return (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => handleSaveBonusWeight(preset)}
                            disabled={isDisabled}
                            style={{
                              padding: "4px 9px",
                              fontSize: "0.74rem",
                              borderRadius: "6px",
                              fontWeight: "700",
                              border: selected ? "1px solid var(--primary)" : "1px solid var(--border-color)",
                              backgroundColor: selected ? "var(--primary)" : "var(--bg-tertiary)",
                              color: selected ? "#fff" : "var(--text-primary)",
                              cursor: isDisabled ? "not-allowed" : "pointer",
                            }}
                          >
                            +{preset}
                          </button>
                        );
                      })}

                      <input
                        type="text"
                        inputMode="decimal"
                        value={bonusWeightInput}
                        disabled={isDisabled || isSavingBonusWeight}
                        onChange={(e) => {
                          const clean = e.target.value.replace(/[^0-9.,]/g, "");
                          setBonusWeightDraft({
                            base: currentBonusWeight,
                            value: clean,
                          });
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleSaveBonusWeight();
                          }
                        }}
                        aria-label="Nilai tambahan per bintang kustom"
                        style={{
                          width: "62px",
                          padding: "4px 6px",
                          borderRadius: "6px",
                          border: "1px solid var(--border-color)",
                          fontWeight: "700",
                          textAlign: "center",
                          fontSize: "0.78rem",
                          backgroundColor: "var(--bg-tertiary)",
                          color: "var(--text-primary)",
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveBonusWeight()}
                        className="btn btn-primary"
                        style={{ ...actionBtnStyle, padding: "4px 10px", minHeight: "28px", fontSize: "0.74rem" }}
                        disabled={
                          isDisabled ||
                          isSavingBonusWeight ||
                          !isBonusWeightInputValid ||
                          Number(parsedBonusWeight.toFixed(2)) === currentBonusWeight
                        }
                      >
                        {isSavingBonusWeight ? "Menyimpan..." : "Terapkan"}
                      </button>
                    </div>
                  </div>

                  {bonusWeightFeedback && (
                    <span style={{ fontSize: "0.72rem", color: "#10b981", fontWeight: "700" }}>
                      {bonusWeightFeedback}
                    </span>
                  )}

                  {normalizedBonusWeightStr !== "" &&
                    (isNaN(parsedBonusWeight) ||
                      parsedBonusWeight <= 0 ||
                      parsedBonusWeight > 50) && (
                      <span style={{ fontSize: "0.71rem", color: "var(--danger, #ef4444)", fontWeight: "600" }}>
                        Masukkan angka lebih dari 0 sampai maksimal 50.
                      </span>
                    )}
                </div>
              )}

              <div style={hintRowStyle}>
                <Info size={14} style={{ flexShrink: 0, marginTop: "1px", color: "var(--primary, #3b82f6)" }} />
                <span>
                  Untuk penyesuaian nilai rapor secara tertutup di akhir semester, gunakan fitur{" "}
                  <strong>Katrol Rahasia (🔒)</strong> langsung pada sel kolom <strong>N. AKHIR</strong>.
                </span>
              </div>
            </FeatureCard>

            {/* 3. Normalisasi Nilai Akhir */}
            <FeatureCard
              icon={SlidersHorizontal}
              accentBg="rgba(139, 92, 246, 0.14)"
              accentColor="#8b5cf6"
              title="Normalisasi Nilai Akhir"
              badgeText={isNormActive ? `Aktif • ${normalizedCount} siswa` : "Nonaktif"}
              isActive={isNormActive}
              description="Sesuaikan distribusi Nilai Akhir seluruh kelas secara otomatis (Linear, Min-Max, Scale to Max, atau Rescale)."
              onToggle={handleToggleNormalisasi}
              toggleDisabled={isDisabled || (!isNormActive && (totalStudents === 0 || assessmentItems.length === 0))}
              toggleLabel="Aktifkan Normalisasi Nilai Akhir"
              disabledReason={
                !isNormActive && (totalStudents === 0 || assessmentItems.length === 0)
                  ? "Tambahkan siswa dan komponen nilai terlebih dahulu."
                  : null
              }
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "10px" }}>
                <span style={{ fontSize: "0.76rem", color: "var(--text-secondary)" }}>
                  Penyesuaian aktif pada <strong style={{ color: "var(--text-primary)" }}>{normalizedCount}</strong> dari{" "}
                  <strong style={{ color: "var(--text-primary)" }}>{totalStudents}</strong> siswa. Matikan toggle di kanan atas untuk mereset.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenNormModal();
                  }}
                  disabled={isDisabled}
                  className="btn btn-primary"
                  style={actionBtnStyle}
                >
                  <Settings2 size={15} />
                  <span>Ubah Normalisasi</span>
                </button>
              </div>
            </FeatureCard>

            {/* 4. Batas Nilai Akhir (MaxCap) */}
            <FeatureCard
              icon={ShieldCheck}
              accentBg="rgba(59, 130, 246, 0.14)"
              accentColor="#3b82f6"
              title="Batas Nilai Akhir (MaxCap)"
              badgeText={isMaxCapActive ? `Aktif • Maks ${currentMaxCap}` : "Nonaktif (Maks 100)"}
              isActive={isMaxCapActive}
              description="Batasi nilai maksimal pada kolom N. AKHIR di bawah 100. Jika nonaktif, batas mengikuti skala standar 100."
              onToggle={handleToggleMaxCap}
              toggleDisabled={isDisabled}
              toggleLabel="Aktifkan Batas Nilai Akhir MaxCap"
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "10px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                  <span style={{ fontSize: "0.74rem", fontWeight: "600", color: "var(--text-secondary)", marginRight: "2px" }}>
                    Pilih cepat:
                  </span>
                  {[95, 90, 85, 80].map((preset) => {
                    const selected = currentMaxCap === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => handleSaveMaxCap(preset)}
                        disabled={isDisabled}
                        style={{
                          padding: "5px 11px",
                          fontSize: "0.76rem",
                          borderRadius: "7px",
                          fontWeight: "700",
                          border: selected ? "1px solid var(--primary)" : "1px solid var(--border-color)",
                          backgroundColor: selected ? "var(--primary)" : "var(--bg-secondary)",
                          color: selected ? "#fff" : "var(--text-primary)",
                          cursor: isDisabled ? "not-allowed" : "pointer",
                        }}
                      >
                        {preset}
                      </button>
                    );
                  })}
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  <input
                    type="number"
                    min={50}
                    max={100}
                    value={maxCapInput}
                    disabled={isDisabled}
                    onChange={(e) =>
                      setMaxCapDraft({
                        base: currentMaxCap,
                        value: e.target.value === "" ? "" : Number(e.target.value),
                      })
                    }
                    aria-label="Nilai batas maksimal custom"
                    style={{
                      width: "70px",
                      padding: "6px 8px",
                      borderRadius: "7px",
                      border: "1px solid var(--border-color)",
                      fontWeight: "700",
                      textAlign: "center",
                      fontSize: "0.82rem",
                      backgroundColor: "var(--bg-secondary)",
                      color: "var(--text-primary)",
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => handleSaveMaxCap()}
                    className="btn btn-primary"
                    style={actionBtnStyle}
                    disabled={isDisabled || !isMaxCapInputValid || Number(maxCapInput) === currentMaxCap}
                  >
                    Terapkan
                  </button>
                </div>
              </div>

              {maxCapInput !== "" && (Number(maxCapInput) < 50 || Number(maxCapInput) > 100) && (
                <span style={{ fontSize: "0.72rem", color: "var(--danger, #ef4444)", fontWeight: "600" }}>
                  Masukkan angka antara 50 sampai 100.
                </span>
              )}

              <div style={hintRowStyle}>
                <Info size={14} style={{ flexShrink: 0, marginTop: "1px", color: "var(--primary, #3b82f6)" }} />
                <span>
                  Berlaku otomatis untuk N. AKHIR, katrol, normalisasi, &amp; bonus (terhubung dengan Pengaturan Komponen &amp; KKM). Input tiap kolom tetap 0–100.
                </span>
              </div>
            </FeatureCard>
          </div>
        </div>

        {/* Modal Footer */}
        <div style={footerStyle}>
          <button type="button" onClick={onClose} style={btnSecondaryStyle}>
            Selesai
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modalContent, document.body) : null;
}

const backdropStyle = {
  position: "fixed",
  inset: 0,
  backgroundColor: "rgba(15, 23, 42, 0.65)",
  backdropFilter: "blur(6px)",
  zIndex: 100000,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: "16px",
};

const containerStyle = {
  width: "100%",
  maxWidth: "680px",
  maxHeight: "90vh",
  display: "flex",
  flexDirection: "column",
  padding: 0,
  overflow: "hidden",
  borderRadius: "16px",
  boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.35)",
  backgroundColor: "var(--bg-secondary, #ffffff)",
  border: "1px solid var(--border-color, #cbd5e1)",
};

const headerStyle = {
  padding: "16px 22px",
  borderBottom: "1px solid var(--border-color, #e2e8f0)",
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: "12px",
  backgroundColor: "var(--bg-secondary, #ffffff)",
  flexShrink: 0,
};

const closeBtnStyle = {
  background: "var(--bg-tertiary, #f1f5f9)",
  border: "1px solid var(--border-color, #e2e8f0)",
  cursor: "pointer",
  color: "var(--text-secondary)",
  width: "34px",
  height: "34px",
  borderRadius: "8px",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  flexShrink: 0,
};

const bodyStyle = {
  flex: 1,
  overflowY: "auto",
  padding: "16px 22px",
  backgroundColor: "var(--bg-primary, #f8fafc)",
};

const selectStyle = {
  fontSize: "0.8rem",
  padding: "7px 10px",
  borderRadius: "8px",
  backgroundColor: "var(--bg-secondary, #ffffff)",
  color: "var(--text-primary)",
  border: "1px solid var(--border-color, #cbd5e1)",
  minHeight: "34px",
};

const actionBtnStyle = {
  fontSize: "0.78rem",
  padding: "7px 14px",
  fontWeight: "700",
  borderRadius: "8px",
  display: "inline-flex",
  alignItems: "center",
  gap: "6px",
  whiteSpace: "nowrap",
  minHeight: "34px",
};

const hintRowStyle = {
  display: "flex",
  alignItems: "flex-start",
  gap: "7px",
  fontSize: "0.73rem",
  color: "var(--text-secondary)",
  lineHeight: "1.45",
};

const footerStyle = {
  padding: "12px 22px",
  borderTop: "1px solid var(--border-color, #e2e8f0)",
  display: "flex",
  justifyContent: "flex-end",
  backgroundColor: "var(--bg-secondary, #ffffff)",
  flexShrink: 0,
};

const btnSecondaryStyle = {
  padding: "8px 22px",
  borderRadius: "8px",
  border: "1px solid var(--border-color, #cbd5e1)",
  backgroundColor: "var(--bg-tertiary, #f1f5f9)",
  color: "var(--text-primary)",
  fontSize: "0.84rem",
  fontWeight: "700",
  cursor: "pointer",
};
