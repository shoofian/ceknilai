"use client";

import { useState, useMemo, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { getBonusStarWeight } from "@/lib/bonusStars";
import { useConfirm } from "@/components/ConfirmProvider";
import {
  NORM_METHOD_LABELS,
  isValidNormConfig,
  formatNormConfigSummary,
  applyAdvancedRulesToTargetClass,
  normalizeExcludedNisns,
} from "@/lib/normalisasi";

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
  ArrowLeft,
  ArrowDownToLine,
  ArrowUpFromLine,
  Settings2,
  Check,
  Search,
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

function getClassRuleChips(skema = {}) {
  const chips = [];
  if (skema?.enableRemedial !== false) {
    const policyShort = {
      max_kkm: "Rem: Max KKM",
      average: "Rem: Rata-rata",
      max_value: "Rem: Tertinggi",
      actual: "Rem: Aktual",
    }[skema?.remedialPolicy || "max_kkm"] || "Remedial";
    chips.push({ label: policyShort, color: "#ef4444", bg: "rgba(239, 68, 68, 0.1)" });
  }
  if (skema?.enableBonusStars) {
    const w = getBonusStarWeight(skema);
    const label = skema?.bonusStarsAddToFinal !== false ? `⭐ +${w}` : "⭐ Rekap";
    chips.push({ label, color: "#d97706", bg: "rgba(245, 158, 11, 0.12)" });
  }
  if (isValidNormConfig(skema?.normConfig)) {
    chips.push({
      label: `📐 ${formatNormConfigSummary(skema.normConfig)}`,
      color: "#8b5cf6",
      bg: "rgba(139, 92, 246, 0.12)",
    });
  }
  const cap = Number(skema?.maxCap ?? 100);
  if (cap < 100) {
    chips.push({ label: `Cap ${cap}`, color: "#3b82f6", bg: "rgba(59, 130, 246, 0.12)" });
  }
  return chips;
}

export default function AdvancedToolsModal({
  isOpen,
  onClose,
  classId,
  kelas = {},
  isLocked = false,
  onOpenNormModal,
  onOpenRemedialMode,
  onOpenRemedialRules,
  onResetNormalisasi,
  onToggleBonusStars,
  onUpdateSkema,
  fetchClassDetail,
}) {
  const mounted = useSyncExternalStore(emptySubscribe, getClientMounted, getServerMounted);
  const { triggerConfirm, triggerAlert } = useConfirm();
  const currentMaxCap = Number(kelas.skemaPenilaian?.maxCap ?? 100);
  const [maxCapDraft, setMaxCapDraft] = useState(null);
  const currentBonusWeight = getBonusStarWeight(kelas.skemaPenilaian);
  const [bonusWeightDraft, setBonusWeightDraft] = useState(null);
  const [isSavingBonusWeight, setIsSavingBonusWeight] = useState(false);
  const [bonusWeightFeedback, setBonusWeightFeedback] = useState("");

  // Compact cross-class rule sync state ("main" | "pull" | "push")
  const [viewMode, setViewMode] = useState("main");
  const [otherClasses, setOtherClasses] = useState([]);
  const [loadingClasses, setLoadingClasses] = useState(false);
  const [syncSearch, setSyncSearch] = useState("");
  const [selectedPullId, setSelectedPullId] = useState("");
  const [selectedPushIds, setSelectedPushIds] = useState([]);
  const [syncRules, setSyncRules] = useState({
    remedial: true,
    bonus: true,
    normalisasi: false,
    maxCap: true,
  });
  const [isSyncingRules, setIsSyncingRules] = useState(false);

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

  if (!isOpen || !mounted) return null;

  const currentClassId = classId || kelas?.id;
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
  const savedNormConfig = isValidNormConfig(kelas?.skemaPenilaian?.normConfig)
    ? kelas.skemaPenilaian.normConfig
    : null;
  const normExcludedSet = new Set(normalizeExcludedNisns(savedNormConfig?.excludedNisns));
  const normExcludedCount = (kelas?.siswa || []).filter((s) => normExcludedSet.has(String(s.nisn))).length;
  const isNormActive = normalizedCount > 0 || Boolean(savedNormConfig);

  const activeFeatureCount = [isRemedialActive, isBonusActive, isNormActive].filter(Boolean).length;

  const handleCloseModal = () => {
    if (isSyncingRules) return;
    setViewMode("main");
    setSyncSearch("");
    setSelectedPullId("");
    setSelectedPushIds([]);
    onClose();
  };

  const openSyncView = async (mode) => {
    setViewMode(mode);
    setSyncSearch("");
    setSelectedPullId("");
    setSelectedPushIds([]);
    if (mode === "push") {
      setSyncRules({
        remedial: true,
        bonus: true,
        normalisasi: Boolean(savedNormConfig),
        maxCap: true,
      });
    } else {
      setSyncRules({
        remedial: true,
        bonus: true,
        normalisasi: false,
        maxCap: true,
      });
    }

    setLoadingClasses(true);
    try {
      const url = mode === "pull" ? "/api/kelas?archived=all&summary=true" : "/api/kelas?summary=true";
      const res = await fetch(url);
      if (!res.ok) throw new Error("Gagal memuat daftar kelas");
      const data = await res.json();
      const filtered = (Array.isArray(data) ? data : []).filter(
        (c) => c.id !== currentClassId && (mode === "pull" || !c.archived)
      );
      filtered.sort((a, b) => {
        if (Boolean(a.archived) !== Boolean(b.archived)) return a.archived ? 1 : -1;
        return (a.nama || "").localeCompare(b.nama || "");
      });
      setOtherClasses(filtered);
    } catch {
      triggerAlert("Gagal memuat daftar kelas lain.", null, { title: "Gagal", isDanger: true });
      setViewMode("main");
    } finally {
      setLoadingClasses(false);
    }
  };

  const selectedPullClass = otherClasses.find((c) => c.id === selectedPullId) || null;
  const pullSourceHasNorm = isValidNormConfig(selectedPullClass?.skemaPenilaian?.normConfig);
  const pushSourceLegacyNormOnly = isNormActive && !savedNormConfig;

  const filteredSyncClasses = otherClasses.filter((c) => {
    const q = syncSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      (c.nama || "").toLowerCase().includes(q) ||
      (c.mataPelajaran || "").toLowerCase().includes(q)
    );
  });

  const handleSelectPullClass = (cls) => {
    setSelectedPullId(cls.id);
    const hasNorm = isValidNormConfig(cls.skemaPenilaian?.normConfig);
    setSyncRules({
      remedial: true,
      bonus: true,
      normalisasi: hasNorm,
      maxCap: true,
    });
  };

  const hasAnyRuleSelected = syncRules.remedial || syncRules.bonus || syncRules.normalisasi || syncRules.maxCap;

  const buildRuleNamesList = (rulesObj, sourceSkema = {}) => {
    const names = [];
    if (rulesObj.remedial) names.push("Remedial & Pengayaan");
    if (rulesObj.bonus) names.push("Poin Bonus (⭐)");
    if (rulesObj.normalisasi) {
      names.push(
        isValidNormConfig(sourceSkema.normConfig)
          ? `Normalisasi (${formatNormConfigSummary(sourceSkema.normConfig)})`
          : "Normalisasi (Reset/Nonaktif)"
      );
    }
    if (rulesObj.maxCap) names.push(`MaxCap (${Number(sourceSkema.maxCap ?? 100)})`);
    return names;
  };

  const handleExecutePull = () => {
    if (isDisabled || !selectedPullClass || !hasAnyRuleSelected || isSyncingRules) return;
    const ruleNames = buildRuleNamesList(syncRules, selectedPullClass.skemaPenilaian || {});
    triggerConfirm(
      `Terapkan aturan berikut dari "${selectedPullClass.nama}" ke kelas ini (${kelas.nama})?\n\n• ${ruleNames.join("\n• ")}`,
      async () => {
        setIsSyncingRules(true);
        try {
          const resSrc = await fetch(`/api/kelas/${selectedPullClass.id}`);
          if (!resSrc.ok) throw new Error("Gagal mengambil detail kelas sumber");
          const freshSource = await resSrc.json();

          const { remedialRecalculated, normAppliedCount } = await applyAdvancedRulesToTargetClass({
            targetKelas: kelas,
            sourceSkema: freshSource.skemaPenilaian || {},
            rules: syncRules,
          });

          if (fetchClassDetail) await fetchClassDetail();

          const extras = [];
          if (syncRules.normalisasi && isValidNormConfig(freshSource.skemaPenilaian?.normConfig)) {
            extras.push(`${normAppliedCount} siswa dinormalisasi`);
          }
          if (remedialRecalculated > 0) {
            extras.push(`${remedialRecalculated} catatan remedial disesuaikan`);
          }
          setViewMode("main");
          triggerAlert(
            `Aturan lanjutan dari "${selectedPullClass.nama}" berhasil diterapkan.${extras.length > 0 ? ` (${extras.join(", ")})` : ""}`,
            null,
            { title: "Berhasil" }
          );
        } catch (err) {
          console.error("Error pulling advanced rules:", err);
          triggerAlert(err?.message || "Gagal menerapkan aturan dari kelas lain.", null, { title: "Gagal", isDanger: true });
        } finally {
          setIsSyncingRules(false);
        }
      },
      { title: "📥 Terapkan dari Kelas Lain", confirmText: "Ya, Terapkan" }
    );
  };

  const handleExecutePush = () => {
    if (isLocked || selectedPushIds.length === 0 || !hasAnyRuleSelected || isSyncingRules) return;
    const targets = otherClasses.filter((c) => selectedPushIds.includes(c.id));
    const ruleNames = buildRuleNamesList(syncRules, kelas.skemaPenilaian || {});
    triggerConfirm(
      `Terapkan aturan dari "${kelas.nama}" ke ${targets.length} kelas (${targets.map((t) => t.nama).join(", ")})?\n\n• ${ruleNames.join("\n• ")}`,
      async () => {
        setIsSyncingRules(true);
        let successCount = 0;
        let failCount = 0;
        let totalRemedial = 0;
        try {
          for (const target of targets) {
            try {
              const resTarget = await fetch(`/api/kelas/${target.id}`);
              if (!resTarget.ok) throw new Error("Fetch target gagal");
              const fullTarget = await resTarget.json();

              const { remedialRecalculated } = await applyAdvancedRulesToTargetClass({
                targetKelas: fullTarget,
                sourceSkema: kelas.skemaPenilaian || {},
                rules: syncRules,
              });
              totalRemedial += remedialRecalculated;
              successCount++;
            } catch (errTarget) {
              console.error(`Failed applying rules to ${target.nama}:`, errTarget);
              failCount++;
            }
          }
          setViewMode("main");
          setSelectedPushIds([]);
          triggerAlert(
            `Berhasil menerapkan aturan ke ${successCount} kelas.${failCount > 0 ? ` (${failCount} kelas gagal)` : ""}${totalRemedial > 0 ? ` ${totalRemedial} nilai remedial ikut diselaraskan.` : ""}`,
            null,
            { title: "Berhasil", isDanger: successCount === 0 }
          );
        } finally {
          setIsSyncingRules(false);
        }
      },
      { title: "📤 Terapkan ke Kelas Lain", confirmText: `Terapkan (${targets.length} Kelas)` }
    );
  };

  const handleSaveMaxCap = (valToSave) => {
    const val = Number(valToSave !== undefined ? valToSave : maxCapInput);
    if (!isNaN(val) && val >= 50 && val <= 100) {
      setMaxCapDraft(null);
      if (val === currentMaxCap) return;
      onUpdateSkema({ maxCap: val });
    }
  };

  const handleToggleNormalisasi = () => {
    if (isNormActive) {
      if (onResetNormalisasi) {
        onResetNormalisasi();
      } else {
        handleCloseModal();
        onOpenNormModal();
      }
    } else {
      handleCloseModal();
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

  const renderSyncRuleCheckboxes = (sourceSkema, isPullMode) => {
    const srcNorm = isValidNormConfig(sourceSkema?.normConfig) ? sourceSkema.normConfig : null;
    const items = [
      {
        key: "remedial",
        label: "Remedial",
        sub: sourceSkema?.enableRemedial !== false
          ? REMEDIAL_POLICY_LABELS[sourceSkema?.remedialPolicy || "max_kkm"] || "Aktif"
          : "Nonaktif",
        disabled: false,
      },
      {
        key: "bonus",
        label: "Bonus ⭐",
        sub: sourceSkema?.enableBonusStars
          ? (sourceSkema?.bonusStarsAddToFinal !== false ? `+${getBonusStarWeight(sourceSkema)}/⭐` : "Rekap")
          : "Nonaktif",
        disabled: false,
      },
      {
        key: "normalisasi",
        label: "Normalisasi",
        sub: srcNorm
          ? formatNormConfigSummary(srcNorm)
          : (!isPullMode && pushSourceLegacyNormOnly ? "Rumus lama" : "Nonaktif"),
        disabled: !isPullMode && pushSourceLegacyNormOnly,
      },
      {
        key: "maxCap",
        label: "MaxCap",
        sub: `Maks ${Number(sourceSkema?.maxCap ?? 100)}`,
        disabled: false,
      },
    ];

    return (
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(135px, 1fr))", gap: "6px" }}>
        {items.map((item) => {
          const checked = !!syncRules[item.key];
          return (
            <button
              key={item.key}
              type="button"
              disabled={item.disabled || isSyncingRules}
              onClick={() => setSyncRules((prev) => ({ ...prev, [item.key]: !prev[item.key] }))}
              title={item.disabled ? "Terapkan ulang Normalisasi terlebih dahulu agar rumus dapat disalin" : item.sub}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "7px",
                padding: "7px 9px",
                borderRadius: "8px",
                border: checked ? "1.5px solid var(--primary, #3b82f6)" : "1px solid var(--border-color, #e2e8f0)",
                backgroundColor: checked ? "rgba(59, 130, 246, 0.08)" : "var(--bg-secondary, #ffffff)",
                cursor: item.disabled ? "not-allowed" : "pointer",
                opacity: item.disabled ? 0.55 : 1,
                textAlign: "left",
                minWidth: 0,
              }}
            >
              <span
                style={{
                  width: "16px",
                  height: "16px",
                  borderRadius: "4px",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                  backgroundColor: checked ? "var(--primary, #3b82f6)" : "transparent",
                  border: checked ? "1px solid var(--primary, #3b82f6)" : "1.5px solid var(--border-color, #cbd5e1)",
                  color: "#ffffff",
                }}
              >
                {checked && <Check size={11} strokeWidth={3} />}
              </span>
              <span style={{ minWidth: 0, display: "flex", flexDirection: "column" }}>
                <span style={{ fontSize: "0.75rem", fontWeight: "700", color: "var(--text-primary)", lineHeight: 1.2 }}>
                  {item.label}
                </span>
                <span style={{ fontSize: "0.66rem", color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {item.sub}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    );
  };

  const renderSyncClassRow = (c, isSelected, onClick, isMulti) => {
    const chips = getClassRuleChips(c.skemaPenilaian || {});
    return (
      <button
        key={c.id}
        type="button"
        onClick={onClick}
        style={{
          width: "100%",
          textAlign: "left",
          display: "flex",
          alignItems: "center",
          gap: "10px",
          padding: "8px 11px",
          borderRadius: "9px",
          border: isSelected ? "1.5px solid var(--primary, #3b82f6)" : "1px solid var(--border-color, #e2e8f0)",
          backgroundColor: isSelected ? "rgba(59, 130, 246, 0.08)" : "var(--bg-secondary, #ffffff)",
          cursor: "pointer",
        }}
      >
        <span
          style={{
            width: "16px",
            height: "16px",
            borderRadius: isMulti ? "4px" : "999px",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            backgroundColor: isSelected ? "var(--primary, #3b82f6)" : "transparent",
            border: isSelected ? "1px solid var(--primary, #3b82f6)" : "1.5px solid var(--border-color, #cbd5e1)",
            color: "#ffffff",
          }}
        >
          {isSelected && <Check size={11} strokeWidth={3} />}
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", flexWrap: "wrap" }}>
            <span style={{ fontSize: "0.82rem", fontWeight: "700", color: "var(--text-primary)" }}>
              {c.nama}
              {c.archived && (
                <span style={{ marginLeft: "6px", fontSize: "0.64rem", padding: "1px 6px", borderRadius: "999px", backgroundColor: "rgba(245,158,11,0.14)", color: "#d97706" }}>
                  Arsip
                </span>
              )}
            </span>
            <span style={{ fontSize: "0.69rem", color: "var(--text-muted)" }}>
              {c.mataPelajaran} • {(c.siswa || []).length} siswa
            </span>
          </div>
          {chips.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: "4px", marginTop: "4px" }}>
              {chips.map((ch, idx) => (
                <span
                  key={idx}
                  style={{
                    fontSize: "0.64rem",
                    fontWeight: "700",
                    padding: "1px 6px",
                    borderRadius: "999px",
                    backgroundColor: ch.bg,
                    color: ch.color,
                  }}
                >
                  {ch.label}
                </span>
              ))}
            </div>
          )}
        </div>
      </button>
    );
  };

  const modalContent = (
    <div className="no-print" onClick={handleCloseModal} style={backdropStyle}>
      <div
        className="animate-fade-in"
        onClick={(e) => e.stopPropagation()}
        style={containerStyle}
      >
        {/* Modal Header */}
        <div style={headerStyle}>
          {viewMode === "main" ? (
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
                    {activeFeatureCount}/3 Aktif
                  </span>
                </div>
                <p style={{ margin: "3px 0 0 0", fontSize: "0.78rem", color: "var(--text-secondary)" }}>
                  Aktifkan atau nonaktifkan fitur tambahan sesuai kebutuhan penilaian kelas ini.
                </p>
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
              <button
                type="button"
                onClick={() => setViewMode("main")}
                disabled={isSyncingRules}
                style={closeBtnStyle}
                title="Kembali"
                aria-label="Kembali"
              >
                <ArrowLeft size={17} />
              </button>
              <div style={{ minWidth: 0 }}>
                <h3 style={{ margin: 0, fontSize: "1.02rem", fontWeight: "800", color: "var(--text-primary)" }}>
                  {viewMode === "pull" ? "Terapkan dari Kelas Lain" : "Terapkan ke Kelas Lain"}
                </h3>
                <p style={{ margin: "2px 0 0 0", fontSize: "0.75rem", color: "var(--text-secondary)" }}>
                  {viewMode === "pull"
                    ? `Salin aturan fitur lanjutan dari kelas lain ke ${kelas?.nama || "kelas ini"}.`
                    : `Salin aturan fitur lanjutan dari ${kelas?.nama || "kelas ini"} ke kelas lain.`}
                </p>
              </div>
            </div>
          )}

          <button onClick={handleCloseModal} style={closeBtnStyle} title="Tutup" aria-label="Tutup modal" disabled={isSyncingRules}>
            <X size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div style={bodyStyle}>
          {viewMode === "main" ? (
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
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
                  <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                    <span style={{ fontSize: "0.75rem", fontWeight: "600", color: "var(--text-secondary)" }}>
                      Metode: <strong style={{ color: "var(--text-primary)" }}>{remedialPolicyLabel}</strong> • KKM:{" "}
                      <strong style={{ color: "var(--text-primary)" }}>{currentKKM}</strong>
                    </span>
                    <span style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>
                      Input remedial &amp; pengayaan langsung di tampilan buku nilai kelas.
                    </span>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                    {onOpenRemedialRules && (
                      <button
                        type="button"
                        onClick={() => {
                          handleCloseModal();
                          onOpenRemedialRules();
                        }}
                        disabled={isDisabled}
                        style={syncFooterBtnStyle}
                      >
                        <Settings2 size={14} />
                        <span>Atur Rumus</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        handleCloseModal();
                        if (onOpenRemedialMode) onOpenRemedialMode();
                      }}
                      disabled={isDisabled || assessmentItems.length === 0}
                      className="btn btn-primary"
                      style={actionBtnStyle}
                    >
                      <span>Buka Mode Remedial</span>
                      <ArrowRight size={15} />
                    </button>
                  </div>
                </div>
                {assessmentItems.length === 0 && (
                  <span style={{ fontSize: "0.73rem", color: "var(--text-muted)" }}>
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
                badgeText={
                  isNormActive
                    ? savedNormConfig
                      ? `Aktif • ${NORM_METHOD_LABELS[savedNormConfig.method]}`
                      : `Aktif • ${normalizedCount} siswa`
                    : "Nonaktif"
                }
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
                  <div style={{ display: "flex", flexDirection: "column", gap: "2px", fontSize: "0.76rem", color: "var(--text-secondary)" }}>
                    {savedNormConfig ? (
                      <span>
                        Metode aktif:{" "}
                        <strong style={{ color: "var(--text-primary)" }}>
                          {formatNormConfigSummary(savedNormConfig)}
                        </strong>{" "}
                        • <strong style={{ color: "var(--text-primary)" }}>{normalizedCount}</strong>/{totalStudents} siswa
                        {normExcludedCount > 0 ? ` (${normExcludedCount} dikecualikan)` : ""}
                      </span>
                    ) : (
                      <span>
                        Penyesuaian aktif pada <strong style={{ color: "var(--text-primary)" }}>{normalizedCount}</strong> dari{" "}
                        <strong style={{ color: "var(--text-primary)" }}>{totalStudents}</strong> siswa.
                      </span>
                    )}
                    <span style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>
                      Matikan toggle di kanan atas untuk mereset.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      handleCloseModal();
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

              {/* Pengaturan Batas Nilai Akhir Kelas (MaxCap) - Ringkas & Tersinkron */}
              <div
                style={{
                  padding: "12px 14px",
                  borderRadius: "12px",
                  backgroundColor: "var(--bg-secondary, #ffffff)",
                  border: currentMaxCap < 100
                    ? "1px solid rgba(59, 130, 246, 0.35)"
                    : "1px solid var(--border-color, #e2e8f0)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "8px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
                    <div
                      style={{
                        width: "30px",
                        height: "30px",
                        borderRadius: "8px",
                        backgroundColor: "rgba(59, 130, 246, 0.12)",
                        color: "#3b82f6",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      <ShieldCheck size={16} strokeWidth={2.2} />
                    </div>
                    <div>
                      <div style={{ fontSize: "0.82rem", fontWeight: "700", color: "var(--text-primary)", display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                        <span>Batas Nilai Akhir Kelas (MaxCap)</span>
                        <span
                          style={{
                            fontSize: "0.66rem",
                            fontWeight: "700",
                            padding: "1px 7px",
                            borderRadius: "999px",
                            backgroundColor: currentMaxCap < 100 ? "rgba(59, 130, 246, 0.12)" : "var(--bg-tertiary, #f1f5f9)",
                            color: currentMaxCap < 100 ? "#3b82f6" : "var(--text-muted)",
                          }}
                        >
                          {currentMaxCap < 100 ? `Maks ${currentMaxCap}` : "Standar 100"}
                        </span>
                      </div>
                      <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", marginTop: "1px" }}>
                        Berlaku global untuk N. AKHIR, Remedial, Katrol, &amp; Normalisasi (tersinkron dengan Atur Komponen &amp; KKM).
                      </div>
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "5px", flexWrap: "wrap" }}>
                    {[100, 95, 90, 85].map((preset) => {
                      const selected = currentMaxCap === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => handleSaveMaxCap(preset)}
                          disabled={isDisabled}
                          style={{
                            padding: "4px 9px",
                            fontSize: "0.72rem",
                            borderRadius: "6px",
                            fontWeight: "700",
                            border: selected ? "1px solid var(--primary)" : "1px solid var(--border-color)",
                            backgroundColor: selected ? "var(--primary)" : "var(--bg-tertiary)",
                            color: selected ? "#fff" : "var(--text-primary)",
                            cursor: isDisabled ? "not-allowed" : "pointer",
                          }}
                        >
                          {preset}
                        </button>
                      );
                    })}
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
                        width: "58px",
                        padding: "4px 6px",
                        borderRadius: "6px",
                        border: "1px solid var(--border-color)",
                        fontWeight: "700",
                        textAlign: "center",
                        fontSize: "0.75rem",
                        backgroundColor: "var(--bg-tertiary)",
                        color: "var(--text-primary)",
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveMaxCap()}
                      className="btn btn-primary"
                      style={{ ...actionBtnStyle, padding: "4px 10px", minHeight: "28px", fontSize: "0.73rem" }}
                      disabled={isDisabled || !isMaxCapInputValid || Number(maxCapInput) === currentMaxCap}
                    >
                      Terapkan
                    </button>
                  </div>
                </div>

                {maxCapInput !== "" && (Number(maxCapInput) < 50 || Number(maxCapInput) > 100) && (
                  <span style={{ fontSize: "0.71rem", color: "var(--danger, #ef4444)", fontWeight: "600" }}>
                    Masukkan angka antara 50 sampai 100.
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              {/* Push mode: Rule checkboxes at top */}
              {viewMode === "push" && (
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <span style={{ fontSize: "0.75rem", fontWeight: "700", color: "var(--text-secondary)" }}>
                    Aturan yang diterapkan dari {kelas?.nama}:
                  </span>
                  {renderSyncRuleCheckboxes(kelas?.skemaPenilaian || {}, false)}
                </div>
              )}

              {/* Search & Select All */}
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <div style={{ position: "relative", flex: 1 }}>
                  <Search
                    size={14}
                    style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)" }}
                  />
                  <input
                    type="text"
                    value={syncSearch}
                    onChange={(e) => setSyncSearch(e.target.value)}
                    placeholder="Cari nama kelas atau mapel..."
                    style={{
                      width: "100%",
                      padding: "7px 10px 7px 30px",
                      borderRadius: "8px",
                      border: "1px solid var(--border-color, #cbd5e1)",
                      backgroundColor: "var(--bg-secondary, #ffffff)",
                      color: "var(--text-primary)",
                      fontSize: "0.8rem",
                    }}
                  />
                </div>
                {viewMode === "push" && !loadingClasses && filteredSyncClasses.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const ids = filteredSyncClasses.map((c) => c.id);
                      const allSelected = ids.every((id) => selectedPushIds.includes(id));
                      setSelectedPushIds(
                        allSelected
                          ? selectedPushIds.filter((id) => !ids.includes(id))
                          : Array.from(new Set([...selectedPushIds, ...ids]))
                      );
                    }}
                    style={{
                      background: "none",
                      border: "none",
                      color: "var(--primary, #3b82f6)",
                      fontSize: "0.76rem",
                      fontWeight: "700",
                      cursor: "pointer",
                      padding: "4px 6px",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {filteredSyncClasses.every((c) => selectedPushIds.includes(c.id)) ? "Batal Semua" : "Pilih Semua"}
                  </button>
                )}
              </div>

              {/* Class List */}
              <div
                style={{
                  maxHeight: "240px",
                  overflowY: "auto",
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px",
                  padding: "2px",
                }}
              >
                {loadingClasses ? (
                  <div style={{ padding: "24px", textAlign: "center", fontSize: "0.8rem", color: "var(--text-muted)" }}>
                    Memuat daftar kelas...
                  </div>
                ) : filteredSyncClasses.length === 0 ? (
                  <div style={{ padding: "24px", textAlign: "center", fontSize: "0.8rem", color: "var(--text-muted)" }}>
                    Tidak ada kelas lain yang cocok.
                  </div>
                ) : (
                  filteredSyncClasses.map((c) => {
                    const isSelected =
                      viewMode === "pull" ? selectedPullId === c.id : selectedPushIds.includes(c.id);
                    return renderSyncClassRow(
                      c,
                      isSelected,
                      () => {
                        if (viewMode === "pull") {
                          handleSelectPullClass(c);
                        } else {
                          setSelectedPushIds((prev) =>
                            prev.includes(c.id) ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                          );
                        }
                      },
                      viewMode === "push"
                    );
                  })
                )}
              </div>

              {/* Pull mode: Rule checkboxes after selecting source class */}
              {viewMode === "pull" && selectedPullClass && (
                <div style={{ display: "flex", flexDirection: "column", gap: "6px", paddingTop: "4px", borderTop: "1px dashed var(--border-color, #e2e8f0)" }}>
                  <span style={{ fontSize: "0.75rem", fontWeight: "700", color: "var(--text-secondary)" }}>
                    Aturan yang disalin dari {selectedPullClass.nama}:
                  </span>
                  {renderSyncRuleCheckboxes(selectedPullClass.skemaPenilaian || {}, true)}
                  {syncRules.normalisasi && pullSourceHasNorm && (
                    <span style={{ fontSize: "0.7rem", color: "#8b5cf6", fontWeight: "600" }}>
                      📐 Nilai akhir siswa di kelas ini akan ikut dihitung ulang sesuai rumus normalisasi kelas sumber.
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div style={{ ...footerStyle, justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
          {viewMode === "main" ? (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={() => openSyncView("pull")}
                  disabled={isDisabled}
                  style={syncFooterBtnStyle}
                  title="Terapkan aturan lanjutan dari kelas lain ke kelas ini"
                >
                  <ArrowDownToLine size={14} />
                  <span>Dari Kelas Lain</span>
                </button>
                <button
                  type="button"
                  onClick={() => openSyncView("push")}
                  disabled={isLocked}
                  style={syncFooterBtnStyle}
                  title="Terapkan aturan lanjutan kelas ini ke kelas lain"
                >
                  <ArrowUpFromLine size={14} />
                  <span>Ke Kelas Lain</span>
                </button>
              </div>
              <button type="button" onClick={handleCloseModal} style={btnSecondaryStyle}>
                Selesai
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setViewMode("main")}
                disabled={isSyncingRules}
                style={btnSecondaryStyle}
              >
                Batal
              </button>
              {viewMode === "pull" ? (
                <button
                  type="button"
                  onClick={handleExecutePull}
                  disabled={isDisabled || !selectedPullClass || !hasAnyRuleSelected || isSyncingRules}
                  className="btn btn-primary"
                  style={actionBtnStyle}
                >
                  {isSyncingRules ? "Menerapkan..." : "Terapkan ke Kelas Ini"}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleExecutePush}
                  disabled={isLocked || selectedPushIds.length === 0 || !hasAnyRuleSelected || isSyncingRules}
                  className="btn btn-primary"
                  style={actionBtnStyle}
                >
                  {isSyncingRules ? "Menerapkan..." : `Terapkan (${selectedPushIds.length} Kelas)`}
                </button>
              )}
            </>
          )}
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
  maxHeight: "90dvh",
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
  padding: "clamp(12px, 3vw, 16px) clamp(14px, 3.5vw, 22px)",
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
  minHeight: 0,
  overflowY: "auto",
  padding: "clamp(12px, 3vw, 16px) clamp(14px, 3.5vw, 22px)",
  backgroundColor: "var(--bg-primary, #f8fafc)",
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
  alignItems: "center",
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

const syncFooterBtnStyle = {
  padding: "6px 11px",
  borderRadius: "8px",
  border: "1px solid var(--border-color, #cbd5e1)",
  backgroundColor: "var(--bg-primary, #f8fafc)",
  color: "var(--text-primary)",
  fontSize: "0.75rem",
  fontWeight: "700",
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  gap: "5px",
  whiteSpace: "nowrap",
};
