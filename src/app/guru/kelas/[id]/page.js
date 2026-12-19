"use client";

import React, { useState, useEffect, useRef, useMemo, useCallback, use, Fragment, Suspense } from "react";
import { useConfirm } from "@/components/ConfirmProvider";
import { createPortal } from "react-dom";
import Modal from '@/components/Modal';
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import * as XLSX from "xlsx";
import html2canvas from "html2canvas";
import dynamic from "next/dynamic";

import { ASPEK_PRESETS } from '@/lib/presets';
import {
  getRemedialConfig,
  getCellOriginalGrade,
  computeRemedialOrPengayaanFinal,
  buildRemedialCellPayload,
  recalculateAllRemedialUpdates,
  buildResetAllRemedialUpdates,
} from '@/lib/remedial';

const SYNCABLE_SKEMA_KEYS = [
  'kkm', 'maxCap', 'A', 'B', 'C', 'D',
  'statusA', 'statusB', 'statusC', 'statusD',
  'remedialPolicy', 'enableRemedial',
  'enableBonusStars', 'bonusStarsAddToFinal', 'bonusStarWeight',
];
import {
  getBonusStarWeight,
  getStudentTotalStarsCount,
  getStudentBonusFinalPoints,
} from '@/lib/bonusStars';
import {
  isTemporaryNisn,
  generateTempNisn,
  normalizeStudentName,
  parseBulkStudentNamesText,
} from '@/lib/studentIdentity';
import {
  computePendingAdvancedRecalc,
  isValidNormConfig,
  normalizeExcludedNisns,
} from '@/lib/normalisasi';
import { roundScore, formatScore, formatSignedScore } from '@/lib/gradeFormat';
import { autoCloseMatchingTickets } from '@/lib/klarifikasi';
import { generateClassStudentNarrative } from '@/lib/catatanGenerator';
import { usePrivacyMask } from '@/components/PrivacyMaskContext';
import { useSemesterPhase } from '@/components/SemesterPhaseSelector';
import { resolveEffectiveClassPhase } from '@/lib/semesterPhase';

const ClassClarificationModal = dynamic(() => import("@/components/ClassClarificationModal"), { ssr: false });
const ClassClosingWizardModal = dynamic(() => import("@/components/ClassClosingWizardModal"), { ssr: false });
const RaporIntegrationModal = dynamic(() => import("@/components/RaporIntegrationModal"), { ssr: false });
const RemedialModal = dynamic(() => import("@/components/RemedialModal"), { ssr: false });
const RemedialRulesModal = dynamic(() => import("@/components/RemedialRulesModal"), { ssr: false });
const GradeNoteModal = dynamic(() => import("@/components/GradeNoteModal"), { ssr: false });
const AdvancedToolsModal = dynamic(() => import("@/components/AdvancedToolsModal"), { ssr: false });
const BackupManagerModal = dynamic(() => import("@/components/BackupManagerModal"), { ssr: false });
const CetakEksporModal = dynamic(() => import("@/components/CetakEksporModal"), { ssr: false });
const QrScannerModal = dynamic(() => import("@/components/QrScannerModal"), { ssr: false });
const QrCardGeneratorModal = dynamic(() => import("@/components/QrCardGeneratorModal"), { ssr: false });
const PanduanModal = dynamic(() => import("@/components/PanduanModal"), { ssr: false });
const StudentKhsPrintView = dynamic(() => import("@/components/StudentKhsPrintView"), { ssr: false });
const KatrolModal = dynamic(() => import("@/components/KatrolModal"), { ssr: false });
const NormalisasiModal = dynamic(() => import("@/components/NormalisasiModal"), { ssr: false });
const FocusStudentModal = dynamic(() => import("@/components/FocusStudentModal"), { ssr: false });
const ExcelImportPreviewModal = dynamic(() => import("@/components/ExcelImportPreviewModal"), { ssr: false });
const SyncBankDataModal = dynamic(() => import("@/components/SyncBankDataModal"), { ssr: false });
const FocusColumnSettingsPanel = dynamic(() => import("@/components/FocusColumnSettingsPanel"), { ssr: false });
const AnalitikTab = dynamic(() => import("@/components/kelas/AnalitikTab"), { ssr: false });
const KendalaTab = dynamic(() => import("@/components/kelas/KendalaTab"), { ssr: false });
const PresensiTab = dynamic(() => import("@/components/kelas/PresensiTab"), { ssr: false });
const StudentPhotoManagerModal = dynamic(() => import("@/components/StudentPhotoManagerModal"), { ssr: false });
const AgendaModal = dynamic(() => import("@/components/AgendaModal"), { ssr: false });
import SaveStatusBadge, { deriveSaveBadgeState } from "@/components/SaveStatusBadge";
import { ContextualHelpToggle, ContextualHelpPanel } from "@/components/ContextualHelpBar";
import TableDensityControl, { useTableDensity, getTableDensityClass, TABLE_DENSITY_OPTIONS } from "@/components/TableDensityControl";


function DetailKelasContent({ params: paramsPromise }) {
  const params = use(paramsPromise);
  const classId = params.id;
  const router = useRouter();
  const searchParams = useSearchParams();
  const quickAttendanceTriggered = useRef(false);
  const quickExportTriggered = useRef(false);
  const quickJurnalTriggered = useRef(false);
  const quickQrCardTriggered = useRef(false);
  const quickFocusTodayTriggered = useRef(false);
  const skemaRef = useRef(null);
  const pertemuanQueueRef = useRef(Promise.resolve());

  const { isPrivacyMasked, maskName, maskNisn, maskDob } = usePrivacyMask();
  const { overrideMode } = useSemesterPhase();
  const [loading, setLoading] = useState(true);
  const [kelas, setKelas] = useState(null);
  const effectiveClassPhase = useMemo(
    () => resolveEffectiveClassPhase(overrideMode, kelas),
    [overrideMode, kelas]
  );
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const studentsWithoutBirthDate = useMemo(() => {
    if (!kelas || !kelas.siswa) return [];
    return kelas.siswa.filter(s => {
      const dob = s.tanggalLahir ? s.tanggalLahir.toString().trim() : "";
      return !dob || dob === "-" || dob === "1900-01-01";
    });
  }, [kelas]);
  
  // State Onboarding
  const [onboardingModalOpen, setOnboardingModalOpen] = useState(false);
  
  // State Print Preview
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const iframeRef = useRef(null);
  const lastClickRef = useRef({});
  const [presensiRadial, setPresensiRadial] = useState(null);
  const [radialHoverStatus, setRadialHoverStatus] = useState(null);
  const touchTimerRef = useRef(null);
  
  // States untuk Siswa
  const [siswaModalOpen, setSiswaModalOpen] = useState(false);
  const [isSubmittingSiswa, setIsSubmittingSiswa] = useState(false);
  const [selectedNisns, setSelectedNisns] = useState([]);
  const [isEditingSiswa, setIsEditingSiswa] = useState(false);
  const [oldNisn, setOldNisn] = useState("");
  const [nisn, setNisn] = useState("");
  const [namaSiswa, setNamaSiswa] = useState("");
  const [tanggalLahir, setTanggalLahir] = useState("");
  const [focusColumn, setFocusColumn] = useState(null);
  const [focusColumnSettingsOpen, setFocusColumnSettingsOpen] = useState(false);
  const [focusBulkValue, setFocusBulkValue] = useState("");
  const [focusBulkTarget, setFocusBulkTarget] = useState("all");
  const [quickAddModalOpen, setQuickAddModalOpen] = useState(false);
  const [quickAddData, setQuickAddData] = useState({ nama: "", bobot: 0, isGroup: false, subCount: 1, hitungMetode: 'rata-rata', isPresensi: false, subKolom: [] });
  const [quickEditModalOpen, setQuickEditModalOpen] = useState(false);
  const [quickEditData, setQuickEditData] = useState(null);
  const [targetClassId, setTargetClassId] = useState("");
  const [nilaiKatrol, setNilaiKatrol] = useState("");
  const [siswaError, setSiswaError] = useState("");

  // States & Handlers untuk Remedial, Pengayaan & Bonus
  const [remedialModalOpen, setRemedialModalOpen] = useState(false);
  const [selectedRemedialKolom, setSelectedRemedialKolom] = useState(null);
  const [advancedToolsModalOpen, setAdvancedToolsModalOpen] = useState(false);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [gradeNoteModal, setGradeNoteModal] = useState(null); // { student, col, note }
  const gradeTouchTimerRef = useRef(null);
  const gradeTouchStartPosRef = useRef({ x: 0, y: 0, hasMoved: false });

  const openGradeNoteModal = (student, col) => {
    if (gradeTouchTimerRef.current) {
      clearTimeout(gradeTouchTimerRef.current);
      gradeTouchTimerRef.current = null;
    }
    if (!student || !col) return;
    const currentNote = student.nilai?.[`${col.id}_catatan`] || "";
    setGradeNoteModal({
      student,
      col,
      note: currentNote
    });
  };

  const getGradeNoteEventHandlers = (student, col) => ({
    onContextMenu: (e) => {
      // Hanya untuk klik kanan mouse (desktop); abaikan jika dipicu touch/tekan lama di layar sentuh HP
      if (e.nativeEvent && (e.nativeEvent.pointerType === 'touch' || e.nativeEvent.sourceCapabilities?.firesTouchEvents)) {
        e.preventDefault();
        return;
      }
      if (gradeTouchStartPosRef.current?.hasMoved) return;
      e.preventDefault();
      openGradeNoteModal(student, col);
    },
    onDoubleClick: () => {
      openGradeNoteModal(student, col);
    },
    onTouchStart: (e) => {
      if (e.touches && e.touches[0]) {
        gradeTouchStartPosRef.current = {
          x: e.touches[0].clientX,
          y: e.touches[0].clientY,
          hasMoved: false,
        };
      }
      if (gradeTouchTimerRef.current) {
        clearTimeout(gradeTouchTimerRef.current);
      }
      // Timer hanya aktif jika jari sengaja ditekan lama tanpa digeser sama sekali (750ms)
      gradeTouchTimerRef.current = setTimeout(() => {
        if (!gradeTouchStartPosRef.current?.hasMoved) {
          if (typeof navigator !== 'undefined' && navigator.vibrate) {
            try { navigator.vibrate(40); } catch (_) {}
          }
          openGradeNoteModal(student, col);
        }
      }, 750);
    },
    onTouchMove: (e) => {
      // Jika jari bergerak (guru sedang menggeser/scroll tabel), batalkan timer segera!
      if (e.touches && e.touches[0]) {
        const dx = Math.abs(e.touches[0].clientX - gradeTouchStartPosRef.current.x);
        const dy = Math.abs(e.touches[0].clientY - gradeTouchStartPosRef.current.y);
        if (dx > 6 || dy > 6) {
          gradeTouchStartPosRef.current.hasMoved = true;
          if (gradeTouchTimerRef.current) {
            clearTimeout(gradeTouchTimerRef.current);
            gradeTouchTimerRef.current = null;
          }
        }
      } else {
        gradeTouchStartPosRef.current.hasMoved = true;
        if (gradeTouchTimerRef.current) {
          clearTimeout(gradeTouchTimerRef.current);
          gradeTouchTimerRef.current = null;
        }
      }
    },
    onTouchEnd: () => {
      if (gradeTouchTimerRef.current) {
        clearTimeout(gradeTouchTimerRef.current);
        gradeTouchTimerRef.current = null;
      }
    },
    onTouchCancel: () => {
      if (gradeTouchStartPosRef.current) {
        gradeTouchStartPosRef.current.hasMoved = true;
      }
      if (gradeTouchTimerRef.current) {
        clearTimeout(gradeTouchTimerRef.current);
        gradeTouchTimerRef.current = null;
      }
    },
  });

  const handleSaveGradeNote = async (newNote) => {
    if (!gradeNoteModal) return;
    const { student, col } = gradeNoteModal;
    const studentNisn = student.nisn;
    const colId = col.id;
    const cleanNote = (newNote || "").trim();
    const noteKey = `${colId}_catatan`;

    // Optimistic update state lokal
    setKelas(prevKelas => {
      if (!prevKelas) return prevKelas;
      const updatedSiswa = prevKelas.siswa.map(s => {
        if (s.nisn === studentNisn) {
          const newNilai = { ...s.nilai };
          if (cleanNote) {
            newNilai[noteKey] = cleanNote;
          } else {
            delete newNilai[noteKey];
          }
          return { ...s, nilai: newNilai };
        }
        return s;
      });
      return { ...prevKelas, siswa: updatedSiswa };
    });

    setGradeNoteModal(null);

    try {
      const res = await fetch(`/api/kelas/${classId}/siswa/${studentNisn}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nilai: {
            [noteKey]: cleanNote || null
          }
        })
      });

      if (!res.ok) {
        triggerAlert("Gagal menyimpan catatan nilai ke server.", null, { isDanger: true });
      }
    } catch (err) {
      console.error("Error saving grade note:", err);
      triggerAlert("Terjadi kesalahan jaringan saat menyimpan catatan.", null, { isDanger: true });
    }
  };
  const [latestBackupDate, setLatestBackupDate] = useState("");
  const [isApplyingAdvancedRecalc, setIsApplyingAdvancedRecalc] = useState(false);
  const [recentEditedNisns, setRecentEditedNisns] = useState([]);

  const recordEditedStudentNisns = useCallback((nisns) => {
    const arr = (Array.isArray(nisns) ? nisns : [nisns])
      .map((n) => String(n || "").trim())
      .filter(Boolean);
    if (arr.length === 0) return;
    setRecentEditedNisns((prev) => {
      const next = new Set(prev);
      let added = false;
      arr.forEach((n) => {
        if (!next.has(n)) {
          next.add(n);
          added = true;
        }
      });
      return added ? Array.from(next) : prev;
    });
  }, []);

  const kelasSiswaForRecalc = kelas?.siswa;
  const kelasKolomForRecalc = kelas?.kolomNilai;
  const kelasSkemaForRecalc = kelas?.skemaPenilaian;

  const normExcludedSet = useMemo(() => {
    if (!isValidNormConfig(kelasSkemaForRecalc?.normConfig)) return new Set();
    return new Set(normalizeExcludedNisns(kelasSkemaForRecalc.normConfig.excludedNisns));
  }, [kelasSkemaForRecalc]);

  const pendingAdvancedRecalc = useMemo(() => {
    if (!kelasSiswaForRecalc || !kelasKolomForRecalc) {
      return {
        hasPending: false,
        normChangedCount: 0,
        remedialChangedCount: 0,
        affectedNisnCount: 0,
        affectedNisns: [],
        updates: [],
        updatedSiswaList: [],
        reasons: [],
        full: null,
        selective: { available: false },
      };
    }
    return computePendingAdvancedRecalc(
      {
        siswa: kelasSiswaForRecalc,
        kolomNilai: kelasKolomForRecalc,
        skemaPenilaian: kelasSkemaForRecalc,
      },
      { editedNisns: recentEditedNisns }
    );
  }, [kelasSiswaForRecalc, kelasKolomForRecalc, kelasSkemaForRecalc, recentEditedNisns]);

  const handleApplyPendingAdvancedRecalc = async (scope = "full") => {
    if (handleLockedAction()) return;
    if (!pendingAdvancedRecalc.hasPending || isApplyingAdvancedRecalc) return;

    const useSelective = scope === "changed_only" && pendingAdvancedRecalc.selective?.available;
    const activePlan = useSelective
      ? pendingAdvancedRecalc.selective
      : pendingAdvancedRecalc.full || pendingAdvancedRecalc;

    setIsApplyingAdvancedRecalc(true);
    try {
      if (activePlan.updates && activePlan.updates.length > 0) {
        const res = await fetch(`/api/kelas/${classId}/siswa/bulk-nilai`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ updates: activePlan.updates }),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || "Gagal menyesuaikan ulang nilai lanjutan.");
        }
      }

      let nextSkema = kelas?.skemaPenilaian || {};
      if (activePlan.nextNormConfig && kelas?.skemaPenilaian?.normConfig) {
        nextSkema = {
          ...(kelas.skemaPenilaian || {}),
          normConfig: activePlan.nextNormConfig,
        };
        const resSkema = await fetch(`/api/kelas/${classId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ skemaPenilaian: nextSkema }),
        });
        if (!resSkema.ok) {
          const errData = await resSkema.json().catch(() => ({}));
          throw new Error(errData.error || "Gagal memperbarui aturan normalisasi kelas.");
        }
      }

      const prevReasons = (activePlan.reasons || pendingAdvancedRecalc.reasons || []).join(" & ") || "Lanjutan";
      const count = activePlan.affectedNisnCount ?? pendingAdvancedRecalc.affectedNisnCount;

      setKelas((prev) =>
        prev
          ? {
              ...prev,
              siswa: activePlan.updatedSiswaList || pendingAdvancedRecalc.updatedSiswaList,
              skemaPenilaian: nextSkema,
            }
          : prev
      );
      setRecentEditedNisns([]);

      triggerAlert(
        useSelective
          ? `✅ Penyesuaian selektif diterapkan untuk ${count} siswa yang nilainya berubah (${activePlan.otherAffectedCount} siswa lain tetap tidak berubah).`
          : `✅ Penyesuaian ulang (${prevReasons}) selesai untuk ${count} siswa.`,
        null,
        { title: "Penyesuaian Ulang Berhasil" }
      );
    } catch (err) {
      console.error("Gagal penyesuaian ulang:", err);
      triggerAlert(
        err.message || "Terjadi kesalahan saat menyimpan penyesuaian ulang.",
        null,
        { title: "Gagal Menyesuaikan", isDanger: true }
      );
    } finally {
      setIsApplyingAdvancedRecalc(false);
    }
  };

  const fetchLatestBackupDate = async () => {
    try {
      const res = await fetch(`/api/kelas/${classId}/backup`);
      const data = await res.json();
      if (data.backups && data.backups.length > 0) {
        setLatestBackupDate(new Date(data.backups[0].created_at).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }));
      } else {
        setLatestBackupDate("");
      }
    } catch (err) {
      console.error("Gagal mengambil data backup:", err);
    }
  };

  const handleSaveRemedial = async (updatedSiswaList, newSkemaConfig) => {
    if (handleLockedAction()) return;
    try {
      const updatedSkema = {
        ...(kelas.skemaPenilaian || {}),
        ...newSkemaConfig
      };

      const colId = selectedRemedialKolom?.id;
      const remKey = colId ? `${colId}_remedial` : null;
      const prevByNisn = new Map((kelas?.siswa || []).map(s => [s.nisn, s]));
      const bulkUpdates = [];
      const changedNisnSet = new Set();

      if (colId && remKey) {
        updatedSiswaList.forEach((s) => {
          const prevStudent = prevByNisn.get(s.nisn);
          const prevVal = prevStudent?.nilai?.[colId];
          const nextVal = s.nilai?.[colId];
          const prevRem = prevStudent?.nilai?.[remKey];
          const nextRem = s.nilai?.[remKey];
          const remChanged = JSON.stringify(prevRem || null) !== JSON.stringify(nextRem || null);

          if (prevVal !== nextVal || remChanged) {
            const nilaiPatch = { [colId]: nextVal };
            if (nextRem) {
              nilaiPatch[remKey] = nextRem;
            }
            bulkUpdates.push({ nisn: s.nisn, nilai: nilaiPatch });
            if (nextVal !== null && nextVal !== undefined && nextVal !== "" && !isNaN(Number(nextVal))) {
              changedNisnSet.add(s.nisn);
            }
          }
        });
      }

      const syncedSiswaList =
        colId && changedNisnSet.size > 0
          ? updatedSiswaList.map((s) => {
              if (!changedNisnSet.has(s.nisn) || !Array.isArray(s.nilai?._klarifikasi)) return s;
              const nextNilai = { ...(s.nilai || {}) };
              autoCloseMatchingTickets(
                nextNilai,
                [colId],
                "Nilai perbaikan/remedial telah disimpan"
              );
              return { ...s, nilai: nextNilai };
            })
          : updatedSiswaList;

      setKelas((prev) => ({
        ...prev,
        siswa: syncedSiswaList,
        skemaPenilaian: updatedSkema
      }));

      // Bersihkan temporaryScores & temporaryRemedialScores untuk kolom/sub-kolom terkait agar input langsung ter-update
      if (colId) {
        setTemporaryScores((prev) => {
          const next = { ...prev };
          updatedSiswaList.forEach((s) => {
            delete next[`${s.nisn}-${colId}`];
          });
          return next;
        });
        setTemporaryRemedialScores((prev) => {
          const next = { ...prev };
          updatedSiswaList.forEach((s) => {
            delete next[`${s.nisn}-${colId}`];
          });
          return next;
        });
      }

      setRemedialModalOpen(false);

      const resSkema = await fetch(`/api/kelas/${classId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skemaPenilaian: updatedSkema })
      });
      if (!resSkema.ok) throw new Error("Gagal menyimpan aturan skema remedial");

      if (bulkUpdates.length > 0) {
        const resBulk = await fetch(`/api/kelas/${classId}/siswa/bulk-nilai`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ updates: bulkUpdates })
        });
        if (!resBulk.ok) throw new Error("Gagal menyimpan pembaruan nilai remedial");
        recordEditedStudentNisns(bulkUpdates.map((u) => u.nisn));
      }
    } catch (err) {
      console.error("Gagal menyimpan data remedial:", err);
      triggerAlert("Sebagian atau seluruh perubahan remedial gagal disimpan ke server. Silakan muat ulang atau coba lagi.", null, { title: "Gagal Menyimpan", isDanger: true });
    }
  };

  // States untuk Kolom Nilai
  const [presetSelectionModalOpen, setPresetSelectionModalOpen] = useState(false);
  const [kolomModalOpen, setKolomModalOpen] = useState(false);

  const handleOpenKolomModal = () => {
    if (!kelas?.kolomNilai || kelas.kolomNilai.length === 0) {
      setPresetSelectionModalOpen(true);
    } else {
      setKolomModalOpen(true);
    }
  };
  const [fabOpen, setFabOpen] = useState(false);
  const [newAspects, setNewAspects] = useState([{ id: Date.now(), nama: "", bobot: "", isGroup: false, subKolom: [] }]);
  const [kolomError, setKolomError] = useState("");
  const [activeAspectId, setActiveAspectId] = useState(null);
  const [initialHiddenAspek, setInitialHiddenAspek] = useState([]);
  const [showUnsavedConfirm, setShowUnsavedConfirm] = useState(false);
  const { triggerConfirm, triggerAlert, confirmAsync, alertAsync, promptAsync, showSuccess } = useConfirm();
  
  // Status penyimpanan otomatis tabel nilai
  const [saveStatus, setSaveStatus] = useState({}); // { [nisn-colId]: 'idle' | 'saving' | 'saved' }
  const pendingSaveRequests = useRef({}); // AbortController per cell key
  const saveSequenceRef = useRef({});     // Sequence counter per cell key
  const debounceSaveTimers = useRef({});  // Debounce 5s auto-save timer per cell key


  // States untuk Status Nilai
  const [rangeModalOpen, setRangeModalOpen] = useState(false);
  const [gradeA, setGradeA] = useState(85);
  const [gradeB, setGradeB] = useState(75);
  const [gradeC, setGradeC] = useState(65);
  const [gradeD, setGradeD] = useState(50);
  const [kkm, setKkm] = useState("");
  const [maxCap, setMaxCap] = useState(100);
  const [initialMaxCap, setInitialMaxCap] = useState(100);
  // Label status untuk setiap rentang
  const [statusA, setStatusA] = useState('A');
  const [statusB, setStatusB] = useState('B');
  const [statusC, setStatusC] = useState('C');
  const [statusD, setStatusD] = useState('D');


  // States untuk Impor CSV
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [previewList, setPreviewList] = useState([]);
  const [importing, setImporting] = useState(false);
  const [importWarnings, setImportWarnings] = useState([]);
  const [rombelSelectModalOpen, setRombelSelectModalOpen] = useState(false);
  const [tempParsedSiswa, setTempParsedSiswa] = useState([]);
  const [availableRombels, setAvailableRombels] = useState([]);
  const [selectedRombelFilter, setSelectedRombelFilter] = useState("");

  // State loading saat simpan komponen & bobot
  const [isSavingBobot, setIsSavingBobot] = useState(false);

  // States untuk Presensi
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrCardModalOpen, setQrCardModalOpen] = useState(false);
  const [unlockedPertemuanIds, setUnlockedPertemuanIds] = useState([]);
  const autoUnlockTodayRef = useRef(false);
  const [liveToast, setLiveToast] = useState(null);
  const liveToastTimerRef = useRef(null);
  const [isMarkingAllPresent, setIsMarkingAllPresent] = useState(false);

  const showLiveToast = (payload, durationMs = 4200) => {
    if (liveToastTimerRef.current) {
      clearTimeout(liveToastTimerRef.current);
      liveToastTimerRef.current = null;
    }
    setLiveToast(payload);
    if (durationMs > 0) {
      liveToastTimerRef.current = setTimeout(() => {
        setLiveToast(null);
        liveToastTimerRef.current = null;
      }, durationMs);
    }
  };

  useEffect(() => {
    return () => {
      if (liveToastTimerRef.current) {
        clearTimeout(liveToastTimerRef.current);
      }
    };
  }, []);

  const togglePertemuanLock = (pertemuanId) => {
    setUnlockedPertemuanIds(prev => 
      prev.includes(pertemuanId) 
        ? [] 
        : [pertemuanId]
    );
  };

  // States untuk Pertemuan
  const [pertemuanModalOpen, setPertemuanModalOpen] = useState(false);
  const [isEditingPertemuan, setIsEditingPertemuan] = useState(false);
  const [selectedPertemuanId, setSelectedPertemuanId] = useState("");
  const [pertemuanNama, setPertemuanNama] = useState("");
  const [pertemuanTanggal, setPertemuanTanggal] = useState("");
  const [isSavingPertemuan, setIsSavingPertemuan] = useState(false);
  const [pertemuanMateri, setPertemuanMateri] = useState("");
  const [pertemuanKegiatan, setPertemuanKegiatan] = useState("");
  const [agendaModalOpen, setAgendaModalOpen] = useState(false);
  const [showContextHelp, setShowContextHelp] = useState(false);
  const [studentActionModal, setStudentActionModal] = useState(null);
  const [defaultBulkStatus, setDefaultBulkStatus] = useState(""); // empty/blank by default

  const [panduanModalOpen, setPanduanModalOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);


  // States untuk Hub Modal Operasi Data
  const [kelolaSiswaModalOpen, setKelolaSiswaModalOpen] = useState(false);
  const [kelolaSiswaTab, setKelolaSiswaTab] = useState('tambah'); // 'tambah' | 'tempel' | 'impor' | 'sync'
  const [bulkPasteNamesText, setBulkPasteNamesText] = useState("");
  const [isSubmittingBulkNames, setIsSubmittingBulkNames] = useState(false);
  const [isExportingPDF, setIsExportingPDF] = useState(false);
  const [isSyncingBankData, setIsSyncingBankData] = useState(false);
  const [showSyncModal, setShowSyncModal] = useState(false);
  const [syncPreviewData, setSyncPreviewData] = useState(null);
  const [cetakEksporModalOpen, setCetakEksporModalOpen] = useState(false);
  const [cetakEksporTab, setCetakEksporTab] = useState('laporan'); // 'laporan' | 'kartu' | 'erapor' | 'excel'

  const [isFocusCard, setIsFocusCard] = useState(false);
  const enteredNativeFullscreenRef = useRef(false);

  const setFocusCardMode = useCallback((nextVal) => {
    const target = typeof nextVal === "function" ? nextVal(isFocusCard) : Boolean(nextVal);
    setIsFocusCard(target);

    if (typeof document !== "undefined") {
      if (target) {
        const el = document.documentElement;
        const reqFs = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
        if (typeof reqFs === "function" && !document.fullscreenElement && !document.webkitFullscreenElement) {
          try {
            const maybePromise = reqFs.call(el);
            enteredNativeFullscreenRef.current = true;
            if (maybePromise && typeof maybePromise.catch === "function") {
              maybePromise.catch(() => {
                enteredNativeFullscreenRef.current = false;
              });
            }
          } catch {
            enteredNativeFullscreenRef.current = false;
          }
        }
      } else {
        enteredNativeFullscreenRef.current = false;
        const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
        const exitFs = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
        if (fsEl && typeof exitFs === "function") {
          try {
            const maybePromise = exitFs.call(document);
            if (maybePromise && typeof maybePromise.catch === "function") {
              maybePromise.catch(() => {});
            }
          } catch {}
        }
      }
    }
  }, [isFocusCard]);

  // Keyboard shortcut Esc & sinkronisasi exit browser native fullscreen
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && isFocusCard) {
        setFocusCardMode(false);
      }
    };
    const handleFullscreenChange = () => {
      const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
      if (!isFs && enteredNativeFullscreenRef.current) {
        enteredNativeFullscreenRef.current = false;
        setIsFocusCard(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("webkitfullscreenchange", handleFullscreenChange);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", handleFullscreenChange);
    };
  }, [isFocusCard, setFocusCardMode]);

  // Lock body scroll & sembunyikan chrome navigasi saat Mode Fokus Layar Penuh aktif
  useEffect(() => {
    if (isFocusCard) {
      document.body.style.overflow = "hidden";
      document.body.classList.add("buku-nilai-fullscreen-active");
    } else {
      document.body.style.overflow = "";
      document.body.classList.remove("buku-nilai-fullscreen-active");
    }
    return () => {
      document.body.style.overflow = "";
      document.body.classList.remove("buku-nilai-fullscreen-active");
    };
  }, [isFocusCard]);

  // Listener untuk trigger aksi dari kontekstual bottom-nav mobile
  useEffect(() => {
    const onKelolaSiswa = () => {
      setKelolaSiswaTab('tambah');
      setKelolaSiswaModalOpen(true);
    };
    const onKelolaKomponen = () => {
      handleOpenKolomModal();
    };
    const onCetakEkspor = () => {
      setCetakEksporTab('laporan');
      setCetakEksporModalOpen(true);
    };
    const onToggleSwitcher = () => {
      setSwitcherOpen(prev => !prev);
    };

    window.addEventListener("ceknilai:kelola-siswa", onKelolaSiswa);
    window.addEventListener("ceknilai:kelola-komponen", onKelolaKomponen);
    window.addEventListener("ceknilai:cetak-ekspor", onCetakEkspor);
    window.addEventListener("ceknilai:toggle-switcher", onToggleSwitcher);

    return () => {
      window.removeEventListener("ceknilai:kelola-siswa", onKelolaSiswa);
      window.removeEventListener("ceknilai:kelola-komponen", onKelolaKomponen);
      window.removeEventListener("ceknilai:cetak-ekspor", onCetakEkspor);
      window.removeEventListener("ceknilai:toggle-switcher", onToggleSwitcher);
    };
  }, []);

  const [panelKontrolExpanded, setPanelKontrolExpanded] = useState(() => {
    if (typeof window !== "undefined") {
      if (window.innerWidth <= 768) return false; // Selalu paksa tertutup di mobile/tablet kecil (<= 768px)
      const saved = sessionStorage.getItem("panelKontrolExpanded");
      if (saved !== null) return saved === "true";
    }
    return true;
  });

  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth <= 768) {
      setPanelKontrolExpanded(false);
    }
    return () => {
      Object.values(debounceSaveTimers.current).forEach(timer => clearTimeout(timer));
    };
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      sessionStorage.setItem("panelKontrolExpanded", String(panelKontrolExpanded));
    }
  }, [panelKontrolExpanded]);





  // State untuk profile guru
  const [guruProfile, setGuruProfile] = useState(null);
  const [sessionUsername, setSessionUsername] = useState("");
  const isLocked = !!(guruProfile && guruProfile.is_locked);

  // State untuk Mode Fokus Siswa
  const [focusStudent, setFocusStudent] = useState(null);
  const [focusStudentTab, setFocusStudentTab] = useState("nilai"); // "nilai" | "presensi"
  const [returnToColumn, setReturnToColumn] = useState(null);

  // State & handler untuk deteksi mobile screen & compact input mode untuk tablet/mobile
  const [isMobile, setIsMobile] = useState(false);
  const compactInputTouchedRef = useRef(false);
  useEffect(() => {
    const handleResize = () => {
      const w = window.innerWidth;
      setIsMobile(w <= 640);
      if (w <= 1024 && !compactInputTouchedRef.current) {
        setCompactInputMode(true);
      }
    };
    handleResize();
    window.addEventListener("resize", handleResize);

    const handleWindowBlur = () => {
      if (document.activeElement && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
        document.activeElement.blur();
      }
    };
    window.addEventListener("blur", handleWindowBlur);

    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("blur", handleWindowBlur);
    };
  }, []);

  const formatNameForMobile = (name, isExpanded) => {
    if (!name) return "";
    if (isPrivacyMasked) return maskName(name);
    if (isExpanded) return name;
    if (!isMobile) return name;

    const originalName = name.trim();
    const words = originalName.split(/\s+/);

    if (words.length > 2 && /^muhammad\b/i.test(originalName)) {
      const word1 = "M.";
      const word2 = words[1];
      const word3 = words[2];
      const remainingInitials = words.slice(3).map(w => w ? w[0].toUpperCase() + "." : "").filter(Boolean).join(" ");
      return `${word1} ${word2} ${word3}${remainingInitials ? " " + remainingInitials : ""}`;
    }

    let displayName = originalName;
    if (/^muhammad\b/i.test(displayName)) {
      displayName = displayName.replace(/^muhammad\b/i, 'M.');
    }

    const currentWords = displayName.split(/\s+/);
    if (currentWords.length <= 2) return displayName;

    const firstTwo = currentWords.slice(0, 2).join(" ");
    const remainingInitials = currentWords.slice(2).map(w => w ? w[0].toUpperCase() + "." : "").filter(Boolean).join(" ");
    return `${firstTwo} ${remainingInitials}`;
  };

  // States untuk Bagikan Overview
  const [isGeneratingOverview, setIsGeneratingOverview] = useState(false);
  const [generatedOverviewImage, setGeneratedOverviewImage] = useState(null);

  // States untuk Catatan Siswa
  const [openCatatan, setOpenCatatan] = useState({}); // { [nisn]: boolean }
  const [catatanSiswaTerpilih, setCatatanSiswaTerpilih] = useState(null); // Siswa yang sedang diedit catatannya di modal
  const [isNamaColumnExpanded, setIsNamaColumnExpanded] = useState(false);
  const [compactInputMode, setCompactInputMode] = useState(false);
  const [tableDensity, handleChangeTableDensity] = useTableDensity();
  const [filterMissingDobOnly, setFilterMissingDobOnly] = useState(false);
  const [catatanDraft, setCatatanDraft] = useState({}); // { [nisn]: string }
  const [savingCatatan, setSavingCatatan] = useState({}); // { [nisn]: boolean }
  const [temporaryScores, setTemporaryScores] = useState({}); // For real-time updates while typing
  const [gradeTableMode, setGradeTableMode] = useState("regular"); // "regular" | "remedial"
  const [remedialFilterMode, setRemedialFilterMode] = useState("all"); // "all" | "below_kkm" | "has_remedial"
  const [temporaryRemedialScores, setTemporaryRemedialScores] = useState({});
  const [remedialRulesModalOpen, setRemedialRulesModalOpen] = useState(false);

  // States untuk Fitur Duplikasi Aspek
  const [duplicateModalOpen, setDuplicateModalOpen] = useState(false);
  const [duplicateSyncBobot, setDuplicateSyncBobot] = useState(true);
  const [duplicateRemoveMissing, setDuplicateRemoveMissing] = useState(false);
  const [duplicateSyncSkema, setDuplicateSyncSkema] = useState(true);
  const [availableClasses, setAvailableClasses] = useState([]);
  const [fetchingClasses, setFetchingClasses] = useState(false);
  const [initialKolomNilai, setInitialKolomNilai] = useState([]);
  const [deletedKolomIds, setDeletedKolomIds] = useState([]);

  // States untuk Fitur Terapkan Komponen ke Kelas Lain
  const [applyToOtherModalOpen, setApplyToOtherModalOpen] = useState(false);
  const [applySelectedClassIds, setApplySelectedClassIds] = useState([]);
  const [applySearchQuery, setApplySearchQuery] = useState("");
  const [isApplyingToOther, setIsApplyingToOther] = useState(false);
  const [applyMode, setApplyMode] = useState("add"); // "add" | "replace"
  const [applySyncBobot, setApplySyncBobot] = useState(true);
  const [applyRemoveMissing, setApplyRemoveMissing] = useState(false);

  // States untuk Katrol Nilai Baru
  const [katrolModalOpen, setKatrolModalOpen] = useState(false);
  const [katrolSiswa, setKatrolSiswa] = useState(null);

  // States untuk Alat Lanjutan & Normalisasi Nilai
  const [showAdvancedTools, setShowAdvancedTools] = useState(false);
  const [normModalOpen, setNormModalOpen] = useState(false);
  const [clarificationModalOpen, setClarificationModalOpen] = useState(false);
  const [closingWizardOpen, setClosingWizardOpen] = useState(false);

  // States untuk Tempat Sampah (Recycle Bin) Siswa Terhapus
  const [deletedSiswaList, setDeletedSiswaList] = useState([]);
  const [loadingDeletedSiswa, setLoadingDeletedSiswa] = useState(false);
  const [restoringNisn, setRestoringNisn] = useState(null);

  // States untuk Papan Pengumuman Kelas
  const [announcementModalOpen, setAnnouncementModalOpen] = useState(false);
  const [announcementDraft, setAnnouncementDraft] = useState("");
  const [savingAnnouncement, setSavingAnnouncement] = useState(false);
  const [photoManagerOpen, setPhotoManagerOpen] = useState(false);

  // States & Refs untuk Undo / Redo Nilai Cepat (Ctrl+Z / Ctrl+Y)
  const [gradeUndoStack, setGradeUndoStack] = useState([]);
  const [gradeRedoStack, setGradeRedoStack] = useState([]);
  const [undoRedoToast, setUndoRedoToast] = useState("");
  const isApplyingUndoRedoRef = useRef(false);
  const undoRedoToastTimerRef = useRef(null);
  const handleUndoRedoRef = useRef(null);
  const temporaryScoresRef = useRef(temporaryScores);

  useEffect(() => {
    temporaryScoresRef.current = temporaryScores;
  }, [temporaryScores]);

  const pushGradeHistory = useCallback((entry) => {
    if (!entry || !Array.isArray(entry.changes) || entry.changes.length === 0) return;
    setGradeUndoStack((prev) => [...prev.slice(-29), entry]);
    setGradeRedoStack([]);
  }, []);

  const pendingClarificationCount = useMemo(() => {
    if (!kelas?.siswa) return 0;
    return kelas.siswa.reduce((acc, s) => {
      const tickets = Array.isArray(s.nilai?._klarifikasi) ? s.nilai._klarifikasi : [];
      return acc + tickets.filter((t) => t.status === "menunggu" || t.status === "diproses").length;
    }, 0);
  }, [kelas]);

  const studentPhotoInsights = useMemo(() => {
    const list = Array.isArray(kelas?.siswa) ? kelas.siswa : [];
    let studentUploaded = 0;
    let missing = 0;
    list.forEach((s) => {
      if (!s.fotoUrl) missing += 1;
      else if (s.fotoSource === "siswa") studentUploaded += 1;
    });
    return { total: list.length, studentUploaded, missing };
  }, [kelas]);

  // State untuk Navigasi Panel Mobile di Modal Atur Komponen
  const [mobileActiveView, setMobileActiveView] = useState("list"); // "list" atau "detail"
  const [mobileKomponenTab, setMobileKomponenTab] = useState("komponen"); // "komponen" | "aturan"
  const [groupSelectMode, setGroupSelectMode] = useState(false);

  useEffect(() => {
    if (kolomModalOpen && kelas) {
      setInitialKolomNilai(JSON.parse(JSON.stringify(kelas.kolomNilai)));
      setInitialHiddenAspek(JSON.parse(JSON.stringify(kelas.skemaPenilaian?.hiddenAspek || [])));
      const currentCap = kelas.skemaPenilaian?.maxCap !== undefined ? Number(kelas.skemaPenilaian.maxCap) : 100;
      setMaxCap(currentCap);
      setInitialMaxCap(currentCap);
      setDeletedKolomIds([]);
      setMobileActiveView("list"); // Reset ke daftar komponen di mobile
      if (kelas.kolomNilai && kelas.kolomNilai.length > 0) {
        setActiveAspectId(kelas.kolomNilai[0].id);
        setNewAspects([]);
      } else {
        const newId = 'col-' + Date.now() + '-' + Math.random().toString(36).substr(2, 5);
        setNewAspects([{ id: newId, nama: "", bobot: "", isGroup: false, subKolom: [] }]);
        setActiveAspectId(newId);
        setMobileActiveView("detail"); // Tampilkan form jika belum ada komponen sama sekali
      }
    }
  }, [kolomModalOpen]);

  const hasUnsavedChanges = () => {
    if (deletedKolomIds.length > 0) return true;

    const activeNewAspects = newAspects.filter(a => a.nama.trim() !== "" || (a.bobot !== "" && a.bobot !== 0) || (a.subKolom && a.subKolom.length > 0));
    if (activeNewAspects.length > 0) return true;

    if (kelas.kolomNilai.length !== initialKolomNilai.length) return true;
    for (let i = 0; i < kelas.kolomNilai.length; i++) {
      const col = kelas.kolomNilai[i];
      if (!initialKolomNilai[i] || col.id !== initialKolomNilai[i].id) return true;
      const initCol = initialKolomNilai.find(c => c.id === col.id);
      if (!initCol) return true;
      if (col.nama !== initCol.nama) return true;
      if (Number(col.bobot) !== Number(initCol.bobot)) return true;
      if (col.isGroup !== initCol.isGroup) return true;
      if (col.hitungMetode !== initCol.hitungMetode) return true;
      
      const sub = col.subKolom || [];
      const initSub = initCol.subKolom || [];
      if (sub.length !== initSub.length) return true;
      for (let j = 0; j < sub.length; j++) {
        const s = sub[j];
        if (!initSub[j] || s.id !== initSub[j].id) return true;
        const isSub = initSub.find(x => x.id === s.id);
        if (!isSub) return true;
        if (s.nama !== isSub.nama) return true;
        if (Number(s.bobot) !== Number(isSub.bobot)) return true;
      }
    }

    const currentHidden = kelas.skemaPenilaian?.hiddenAspek || [];
    if (JSON.stringify(currentHidden) !== JSON.stringify(initialHiddenAspek)) return true;

    const normalizedMaxCap = maxCap === "" || isNaN(Number(maxCap)) ? 100 : Number(maxCap);
    if (normalizedMaxCap !== Number(initialMaxCap)) return true;

    return false;
  };

  const handleCloseKolomModal = () => {
    if (hasUnsavedChanges()) {
      setShowUnsavedConfirm(true);
    } else {
      forceCloseKolomModal();
    }
  };

  const forceCloseKolomModal = () => {
    setKolomModalOpen(false);
    setShowUnsavedConfirm(false);
    setFabOpen(false);
    setDeletedKolomIds([]);
    setMobileKomponenTab("komponen");
    setGroupSelectMode(false);
    setSelectedForGroup(new Set());
    fetchClassDetail(); // Restore original database state
  };

  // States untuk Log Aktifitas Siswa
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [selectedHistorySiswa, setSelectedHistorySiswa] = useState(null);

  // States untuk Cetak KHS / Rapor Bayangan PDF
  const [selectedPrintStudent, setSelectedPrintStudent] = useState(null);

  const handlePrintStudentKHS = (student) => {
    setSelectedPrintStudent(student);
    
    setTimeout(() => {
      // 1. Tambahkan style element untuk set size: A4 portrait
      const printStyle = document.createElement("style");
      printStyle.id = "dynamic-print-portrait-style";
      printStyle.innerHTML = "@media print { @page { size: A4 portrait !important; margin: 15mm 15mm 15mm 15mm !important; } }";
      document.head.appendChild(printStyle);

      // 2. Tambahkan class print-portrait-mode pada body
      document.body.classList.add("print-portrait-mode");

      // 3. Panggil print dialog
      window.print();

      // 4. Bersihkan setelah dialog print ditutup
      setTimeout(() => {
        document.body.classList.remove("print-portrait-mode");
        const styleEl = document.getElementById("dynamic-print-portrait-style");
        if (styleEl) styleEl.remove();
      }, 500);
    }, 150);
  };

  // State untuk Integrasi E-Rapor
  const [raporModalOpen, setRaporModalOpen] = useState(false);

  // States untuk Gabung Komponen ke Kelompok
  const [selectedForGroup, setSelectedForGroup] = useState(new Set());
  const [syncSelectedAdded, setSyncSelectedAdded] = useState(new Set());
  const [syncSelectedUpdated, setSyncSelectedUpdated] = useState(new Set());
  const [syncSelectedRemoved, setSyncSelectedRemoved] = useState(new Set());
  const [bankRombelModalOpen, setBankRombelModalOpen] = useState(false);
  const [bankAvailableRombels, setBankAvailableRombels] = useState([]);
  const [selectedBankRombel, setSelectedBankRombel] = useState("");
  const [mergeModalOpen, setMergeModalOpen] = useState(false);
  const [mergeGroupName, setMergeGroupName] = useState("");
  const [isMerging, setIsMerging] = useState(false);

  const handleOpenHistory = (student) => {
    setSelectedHistorySiswa(student);
    setHistoryModalOpen(true);
  };

  const handleMergeToGroup = async () => {
    if (!mergeGroupName.trim()) {
      await alertAsync("Masukkan nama kelompok terlebih dahulu!");
      return;
    }
    if (selectedForGroup.size < 2) {
      await alertAsync("Pilih minimal 2 komponen untuk digabung!");
      return;
    }
    setIsMerging(true);
    try {
      const response = await fetch(`/api/kelas/${classId}/kolom/merge`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          groupName: mergeGroupName.trim(),
          colIds: Array.from(selectedForGroup)
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Gagal menggabungkan aspek");
      setMergeModalOpen(false);
      setMergeGroupName("");
      setSelectedForGroup(new Set());
      await fetchClassDetail();
    } catch (err) {
      console.error("Merge failed", err);
      await alertAsync(err.message || "Terjadi kesalahan.");
    } finally {
      setIsMerging(false);
    }
  };

  // State tab aktif: 'nilai' | 'ranking' | 'analitik'
  const [viewMode, setViewMode] = useState('tabs');
  const [activeTab, setActiveTab] = useState('nilai'); // Default harus match dengan default viewMode agar tidak blank

  // Load activeTab and viewMode from sessionStorage/localStorage on mount
  useEffect(() => {
    const loadSettings = () => {
      if (typeof window !== "undefined" && classId) {
        const savedTab = sessionStorage.getItem(`activeTab_${classId}`);
        const savedViewMode = localStorage.getItem('ceknilai_view_mode') || 'tabs';
        
        setViewMode(savedViewMode);
        
        if (savedViewMode === 'tabs') {
          if (!savedTab || savedTab === 'dashboard') {
            setActiveTab('nilai');
          } else {
            setActiveTab(savedTab);
          }
        } else if (savedViewMode === 'dashboard') {
          if (!savedTab) {
            setActiveTab('dashboard');
          } else {
            setActiveTab(savedTab);
          }
        }
      }
    };

    loadSettings();
    window.addEventListener('ceknilai_view_mode_changed', loadSettings);
    
    return () => {
      window.removeEventListener('ceknilai_view_mode_changed', loadSettings);
    };
  }, [classId]);

  // Persist activeTab on refresh
  useEffect(() => {
    if (typeof window !== "undefined" && activeTab && classId) {
      sessionStorage.setItem(`activeTab_${classId}`, activeTab);
    }
  }, [activeTab, classId]);



  const handleViewModeChange = (mode) => {
    setViewMode(mode);
    localStorage.setItem('ceknilai_view_mode', mode);
    if (mode === 'dashboard') {
      setActiveTab('dashboard');
    } else {
      if (activeTab === 'dashboard') setActiveTab('nilai');
    }
  };

  const [showKehadiran, setShowKehadiran] = useState(false);
  const [laporanTheme, setLaporanTheme] = useState("dark");
  const [showStatusNilaiAkhir, setShowStatusNilaiAkhir] = useState(true);
  const [laporanKendalaMode, setLaporanKendalaMode] = useState("detail"); // 'detail' | 'ringkas'
  const [selectedKendalaKomponenIds, setSelectedKendalaKomponenIds] = useState(null); // null = all selected
  const [isFilterKendalaOpen, setIsFilterKendalaOpen] = useState(false);
  const filterKendalaRef = useRef(null);

  // Close filter kendala dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (filterKendalaRef.current && !filterKendalaRef.current.contains(e.target)) {
        setIsFilterKendalaOpen(false);
      }
    };
    if (isFilterKendalaOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("touchstart", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
    };
  }, [isFilterKendalaOpen]);

  // List semua komponen nilai untuk filter laporan kendala akademik
  const allKendalaKomponen = useMemo(() => {
    if (!kelas?.kolomNilai) return [];
    const list = [];
    kelas.kolomNilai.forEach(col => {
      if (col.isGroup && col.subKolom?.length > 0) {
        col.subKolom.forEach(sub => {
          list.push({
            id: sub.id,
            nama: sub.nama,
            label: `${col.nama} › ${sub.nama}`,
            grupNama: col.nama,
            grupId: col.id
          });
        });
      } else {
        list.push({
          id: col.id,
          nama: col.nama,
          label: col.nama,
          grupNama: null,
          grupId: null
        });
      }
    });
    return list;
  }, [kelas?.kolomNilai]);

  const activeKendalaKomponenIds = useMemo(() => {
    if (selectedKendalaKomponenIds === null) {
      return allKendalaKomponen.map(k => k.id);
    }
    return selectedKendalaKomponenIds;
  }, [selectedKendalaKomponenIds, allKendalaKomponen]);

  const isFilterKendalaActive = !showStatusNilaiAkhir || (selectedKendalaKomponenIds !== null && selectedKendalaKomponenIds.length < allKendalaKomponen.length);

  const toggleKendalaKomponen = (id) => {
    const current = activeKendalaKomponenIds;
    if (current.includes(id)) {
      setSelectedKendalaKomponenIds(current.filter(x => x !== id));
    } else {
      setSelectedKendalaKomponenIds([...current, id]);
    }
  };

  const selectAllKendalaKomponen = () => {
    setSelectedKendalaKomponenIds(allKendalaKomponen.map(k => k.id));
    setShowStatusNilaiAkhir(true);
  };

  const deselectAllKendalaKomponen = () => {
    setSelectedKendalaKomponenIds([]);
  };

  const getVisibleProblematicStudents = () => {
    return (analyticsData?.problematicStudents || [])
      .map(s => {
        const filteredIssues = s.issues.filter(issue => activeKendalaKomponenIds.includes(issue.id));
        return { ...s, filteredIssues };
      })
      .filter(s => {
        if (showStatusNilaiAkhir && analyticsData?.kkmVal !== null && analyticsData?.kkmVal !== undefined && s.finalScore < analyticsData.kkmVal) return true;
        return s.filteredIssues.length > 0;
      });
  };
  const [shareDropdownOpen, setShareDropdownOpen] = useState(false);
  const [settingsDropdownOpen, setSettingsDropdownOpen] = useState(false);
  const [activeRowAction, setActiveRowAction] = useState(null);

  // State untuk Scroll & Touch Cancel Tabel
  const tableContainerRef = useRef(null);

  const handleTableScroll = () => {
    // Batalkan timer catatan nilai jika tabel sedang di-scroll / digeser
    if (gradeTouchTimerRef.current) {
      clearTimeout(gradeTouchTimerRef.current);
      gradeTouchTimerRef.current = null;
    }
    if (gradeTouchStartPosRef.current) {
      gradeTouchStartPosRef.current.hasMoved = true;
    }

    if (tableContainerRef.current) {
      const { scrollLeft } = tableContainerRef.current;

      // Efek bayangan (freeze pane) untuk scroll horizontal
      if (scrollLeft > 5) {
        tableContainerRef.current.classList.add('is-scrolled-x');
      } else {
        tableContainerRef.current.classList.remove('is-scrolled-x');
      }
    }
  };
  // States untuk Sort Tabel
  const [sortConfig, setSortConfig] = useState({ key: 'nama', direction: 'asc' });

  const handleSort = (key) => {
    let direction = 'asc';
    if (sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  const getStudentAttendancePercentage = (student) => {
    const pertemuanList = kelas?.skemaPenilaian?.pertemuan || [];
    const totalP = pertemuanList.length;
    if (totalP === 0) return null;

    // Status yang dianggap "hadir" ditentukan oleh pengaturan guru, default hanya H
    const statusDianggapHadir = kelas?.skemaPenilaian?.presensi?.statusHitung || ['H'];

    let countHadir = 0;
    let totalDiisi = 0;

    pertemuanList.forEach(p => {
      const val = student.nilai[`_presensi_${p.id}`];
      if (val) {
        totalDiisi++;
        if (statusDianggapHadir.includes(val)) countHadir++;
      }
    });

    if (totalDiisi === 0) return null; // Belum pernah diabsen sama sekali
    return (countHadir / totalP) * 100;
  };

  const getColScore = (student, col, tempScores = null) => {
    if (col.isPresensi) {
      const attPercent = getStudentAttendancePercentage(student);
      return {
        score: attPercent,
        isFilled: attPercent !== null,
        isAllFilled: attPercent !== null
      };
    }

    if (col.isGroup && col.subKolom) {
      let subTotal = 0;
      let subFilledCount = 0;
      let subFilledWeight = 0;
      
      col.subKolom.forEach(sub => {
        let sc = student.nilai[sub.id];
        if (tempScores) {
          const cellKey = `${student.nisn}-${sub.id}`;
          if (tempScores[cellKey] !== undefined) {
            sc = tempScores[cellKey] === "" ? null : Number(tempScores[cellKey]);
          }
        }
        if (sc !== undefined && sc !== null && sc !== "") {
          const scNum = Number(sc);
          if (col.hitungMetode === "persentase") {
            const subBobot = sub.bobot !== undefined && sub.bobot !== null ? Number(sub.bobot) : 0;
            subTotal += scNum * subBobot;
            subFilledWeight += subBobot;
          } else {
            subTotal += scNum;
          }
          subFilledCount++;
        }
      });
      
      if (subFilledCount === 0) return { score: null, isFilled: false, isAllFilled: false };
      
      const score = col.hitungMetode === "persentase"
        ? (subFilledWeight > 0 ? subTotal / subFilledWeight : 0)
        : (subTotal / subFilledCount);
        
      return {
        score,
        isFilled: true,
        isAllFilled: subFilledCount === col.subKolom.length
      };
    } else {
      let sc = student.nilai[col.id];
      if (tempScores) {
        const cellKey = `${student.nisn}-${col.id}`;
        if (tempScores[cellKey] !== undefined) {
          sc = tempScores[cellKey] === "" ? null : Number(tempScores[cellKey]);
        }
      }
      const isFilled = sc !== undefined && sc !== null && sc !== "";
      return {
        score: isFilled ? Number(sc) : null,
        isFilled,
        isAllFilled: isFilled
      };
    }
  };

  const sortedStudents = useMemo(() => {
    if (!kelas?.siswa) return [];
    
    // First map with computed final scores
    const mapped = kelas.siswa.map(student => {
      let totalNilaiTerisi = 0;
      let jumlahAspekTerisi = 0;
      
      kelas.kolomNilai.forEach(col => {
        const { score, isFilled, isAllFilled } = getColScore(student, col, temporaryScores);
        if (isFilled) {
          totalNilaiTerisi += score * (col.bobot / 100);
          if (isAllFilled) {
            jumlahAspekTerisi++;
          }
        }
      });
      const totalPoinBonus = getStudentBonusFinalPoints(student.nilai, kelas.skemaPenilaian);
      const maxCap = Number(kelas.skemaPenilaian?.maxCap) || 100;
      const rawFinalScore = totalNilaiTerisi + (Number(student.nilai?._katrol) || 0) + (Number(student.nilai?._norm) || 0) + totalPoinBonus;
      const finalScore = Math.min(maxCap, Math.max(0, rawFinalScore));

      return {
        ...student,
        finalScore: finalScore,
        isSelesai: jumlahAspekTerisi === kelas.kolomNilai.length,
        jumlahAspekTerisi
      };
    });

    // Always use a stable sort with secondary tie-breaker (nama / nisn)
    const key = sortConfig.key || 'nama';
    const dir = sortConfig.direction === 'desc' ? -1 : 1;

    mapped.sort((a, b) => {
      let cmp = 0;
      if (key === 'nama') {
        const nameA = a.nama || "";
        const nameB = b.nama || "";
        cmp = nameA.localeCompare(nameB, 'id', { numeric: true, sensitivity: 'base' });
      } else if (key === 'nisn') {
        const nisnA = a.nisn || "";
        const nisnB = b.nisn || "";
        cmp = nisnA.localeCompare(nisnB, 'id', { numeric: true });
      } else if (key === 'finalScore') {
        const scoreA = Number(a.finalScore) || 0;
        const scoreB = Number(b.finalScore) || 0;
        cmp = scoreA - scoreB;
      } else {
        let valA = a[key];
        let valB = b[key];
        if (typeof valA === 'string') valA = valA.toLowerCase();
        if (typeof valB === 'string') valB = valB.toLowerCase();
        if (valA < valB) cmp = -1;
        else if (valA > valB) cmp = 1;
      }

      if (cmp !== 0) return cmp * dir;

      // Secondary tie-breaker: Always fall back to alphabetical name (A-Z) so student order is 100% stable
      const fallbackNameA = a.nama || "";
      const fallbackNameB = b.nama || "";
      const nameCmp = fallbackNameA.localeCompare(fallbackNameB, 'id', { numeric: true, sensitivity: 'base' });
      if (nameCmp !== 0) return nameCmp;

      // Tertiary tie-breaker: nisn
      return (a.nisn || "").localeCompare(b.nisn || "");
    });

    mapped.forEach((student, index) => {
      student.absenNo = index + 1;
    });

    return mapped;
  }, [kelas?.siswa, kelas?.kolomNilai, kelas?.skemaPenilaian, temporaryScores, sortConfig]);

  // Filter siswa multi-nama untuk penilaian kelompok / pencarian cepat
  const [studentFilterQuery, setStudentFilterQuery] = useState(
    () => searchParams?.get("cari") || ""
  );

  useEffect(() => {
    const onFocusStudentFilter = (e) => {
      const detail = e?.detail;
      if (detail && String(detail.kelasId) === String(classId) && detail.query) {
        setStudentFilterQuery(String(detail.query));
      }
    };
    window.addEventListener("ceknilai:focus-student-filter", onFocusStudentFilter);
    return () => window.removeEventListener("ceknilai:focus-student-filter", onFocusStudentFilter);
  }, [classId]);

  const displayedStudents = useMemo(() => {
    let base = sortedStudents;
    if (filterMissingDobOnly) {
      base = base.filter(s => {
        const dob = s.tanggalLahir ? s.tanggalLahir.toString().trim() : "";
        return !dob || dob === "-" || dob === "1900-01-01";
      });
    }
    if (!studentFilterQuery.trim()) return base;
    const terms = studentFilterQuery
      .split(/[,;]/)
      .map(t => t.trim().toLowerCase())
      .filter(Boolean);
    if (terms.length === 0) return base;

    return base.filter(student => {
      const name = (student.nama || "").toLowerCase();
      const nisn = (student.nisn || "").toLowerCase();
      return terms.some(term => name.includes(term) || nisn.includes(term));
    });
  }, [sortedStudents, studentFilterQuery, filterMissingDobOnly]);

  // === MODE FOKUS SISWA ===
  const handleOpenFocusStudent = useCallback((student, preferredTab = null) => {
    setReturnToColumn(null);
    setFocusStudent(student);
    if (preferredTab) {
      setFocusStudentTab(preferredTab);
    } else if (activeTab === "presensi") {
      setFocusStudentTab("presensi");
    } else {
      setFocusStudentTab("nilai");
    }
  }, [activeTab]);

  const handleOpenFocusStudentFromColumn = useCallback((student, col) => {
    setReturnToColumn(col);
    setFocusColumn(null);
    setFocusColumnSettingsOpen(false);
    setFocusStudent(student);
    if (col && col.type === "presensi") {
      setFocusStudentTab("presensi");
    } else {
      setFocusStudentTab("nilai");
    }
  }, []);

  const currentFocusStudentIndex = useMemo(() => {
    if (!focusStudent || !sortedStudents) return -1;
    return sortedStudents.findIndex(s => s.nisn === focusStudent.nisn);
  }, [focusStudent, sortedStudents]);

  const currentFocusStudent = useMemo(() => {
    if (currentFocusStudentIndex === -1) return focusStudent;
    return sortedStudents[currentFocusStudentIndex];
  }, [currentFocusStudentIndex, sortedStudents, focusStudent]);

  const handlePrevFocusStudent = useCallback(() => {
    if (currentFocusStudentIndex > 0) {
      setFocusStudent(sortedStudents[currentFocusStudentIndex - 1]);
    }
  }, [currentFocusStudentIndex, sortedStudents]);

  const handleNextFocusStudent = useCallback(() => {
    if (currentFocusStudentIndex < sortedStudents.length - 1) {
      setFocusStudent(sortedStudents[currentFocusStudentIndex + 1]);
    }
  }, [currentFocusStudentIndex, sortedStudents]);

  const flatGradeComponents = useMemo(() => {
    if (!kelas?.kolomNilai) return [];
    const list = [];
    kelas.kolomNilai.forEach(col => {
      if (col.isGroup && col.subKolom?.length > 0) {
        col.subKolom.forEach(sub => {
          list.push({
            ...sub,
            parentGroup: col,
            isSub: true,
            groupName: col.nama,
            fullName: `${col.nama} - ${sub.nama}`
          });
        });
      } else {
        list.push({
          ...col,
          parentGroup: null,
          isSub: false,
          fullName: col.nama
        });
      }
    });
    return list;
  }, [kelas?.kolomNilai]);

  const isRemedialEnabled = kelas?.skemaPenilaian?.enableRemedial !== false;
  const isRemedialTableMode = gradeTableMode === "remedial" && isRemedialEnabled;
  const remedialConfig = useMemo(
    () => getRemedialConfig(kelas?.skemaPenilaian),
    [kelas?.skemaPenilaian]
  );

  const remedialFilterStats = useMemo(() => {
    const assessmentCols = flatGradeComponents.filter(c => !c.isPresensi);
    let belowKkmCount = 0;
    let hasRemedialCount = 0;

    displayedStudents.forEach(student => {
      let hasBelow = false;
      let hasRem = false;
      assessmentCols.forEach(col => {
        const { originalGrade, isBlank, activeRemedial } = getCellOriginalGrade(student, col.id);
        if (!isBlank && originalGrade < remedialConfig.kkm) hasBelow = true;
        if (activeRemedial) hasRem = true;
      });
      if (hasBelow) belowKkmCount++;
      if (hasRem) hasRemedialCount++;
    });

    return { belowKkmCount, hasRemedialCount };
  }, [displayedStudents, flatGradeComponents, remedialConfig.kkm]);

  const kelasSiswaList = kelas?.siswa;
  const existingRemedialCount = useMemo(() => {
    const assessmentCols = flatGradeComponents.filter(c => !c.isPresensi);
    let count = 0;
    (kelasSiswaList || []).forEach(student => {
      assessmentCols.forEach(col => {
        if (getCellOriginalGrade(student, col.id).activeRemedial !== null) {
          count++;
        }
      });
    });
    return count;
  }, [kelasSiswaList, flatGradeComponents]);
  const hasAnyRemedialRecord = existingRemedialCount > 0;

  const tempIdentityCount = useMemo(
    () => (kelasSiswaList || []).filter(s => isTemporaryNisn(s.nisn)).length,
    [kelasSiswaList]
  );

  const bulkPastePreview = useMemo(() => {
    const { names, skippedDuplicates } = parseBulkStudentNamesText(bulkPasteNamesText);
    const existingNamesSet = new Set(
      (kelasSiswaList || []).map(s => normalizeStudentName(s.nama)).filter(Boolean)
    );
    const validNewNames = [];
    const alreadyInClassNames = [];

    names.forEach((n) => {
      if (existingNamesSet.has(normalizeStudentName(n))) {
        alreadyInClassNames.push(n);
      } else {
        validNewNames.push(n);
      }
    });

    return {
      totalParsed: names.length,
      validNewNames,
      alreadyInClassNames,
      skippedDuplicates,
    };
  }, [bulkPasteNamesText, kelasSiswaList]);

  const tableDisplayedStudents = useMemo(() => {
    if (!isRemedialTableMode || remedialFilterMode === "all") return displayedStudents;
    const assessmentCols = flatGradeComponents.filter(c => !c.isPresensi);

    return displayedStudents.filter(student => {
      if (remedialFilterMode === "below_kkm") {
        return assessmentCols.some(col => {
          const { originalGrade, isBlank } = getCellOriginalGrade(student, col.id);
          return !isBlank && originalGrade < remedialConfig.kkm;
        });
      }
      if (remedialFilterMode === "has_remedial") {
        return assessmentCols.some(col => {
          const { activeRemedial } = getCellOriginalGrade(student, col.id);
          return Boolean(activeRemedial);
        });
      }
      return true;
    });
  }, [isRemedialTableMode, remedialFilterMode, displayedStudents, flatGradeComponents, remedialConfig.kkm]);

  const focusPresensiStats = useMemo(() => {
    if (!currentFocusStudent || !kelas?.skemaPenilaian?.pertemuan) {
      return { H: 0, I: 0, S: 0, A: 0, D: 0, totalPertemuan: 0, totalTerisi: 0, pct: 0 };
    }
    const pList = kelas.skemaPenilaian.pertemuan;
    let H = 0, I = 0, S = 0, A = 0, D = 0;
    pList.forEach(p => {
      const val = currentFocusStudent.nilai?.[`_presensi_${p.id}`];
      if (val === 'H') H++;
      else if (val === 'I') I++;
      else if (val === 'S') S++;
      else if (val === 'A') A++;
      else if (val === 'D') D++;
    });
    const totalPertemuan = pList.length;
    const totalTerisi = H + I + S + A + D;
    const statusDianggapHadir = kelas?.skemaPenilaian?.presensi?.statusHitung || ['H'];
    const countDianggapHadir = pList.reduce((acc, p) => {
      const val = currentFocusStudent.nilai?.[`_presensi_${p.id}`];
      return acc + (val && statusDianggapHadir.includes(val) ? 1 : 0);
    }, 0);
    const pct = totalPertemuan > 0 ? Math.round((countDianggapHadir / totalPertemuan) * 100) : 0;
    return { H, I, S, A, D, totalPertemuan, totalTerisi, pct };
  }, [currentFocusStudent, kelas?.skemaPenilaian?.pertemuan]);

  useEffect(() => {
    if (!focusStudent) return;
    const handleKeyNav = (e) => {
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrevFocusStudent();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNextFocusStudent();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setFocusStudent(null);
        setReturnToColumn(null);
      }
    };
    window.addEventListener("keydown", handleKeyNav);
    return () => window.removeEventListener("keydown", handleKeyNav);
  }, [focusStudent, handlePrevFocusStudent, handleNextFocusStudent]);

  // === COMPUTED ANALYTICS & RANKING ===
  const analyticsData = useMemo(() => {
    if (!kelas || !kelas.siswa || kelas.siswa.length === 0 || kelas.kolomNilai.length === 0) return null;

    const skema = kelas.skemaPenilaian || { A: 85, B: 75, C: 65, D: 50, kkm: "" };
    const kkmVal = (skema.kkm !== undefined && skema.kkm !== null && skema.kkm !== "") ? Number(skema.kkm) : null;

    // Calculate full score for each student
    const studentScores = kelas.siswa.map(student => {
      let total = 0;
      let filledCount = 0;
      kelas.kolomNilai.forEach(col => {
        const { score, isFilled, isAllFilled } = getColScore(student, col, null);
        if (isFilled) {
          total += score * (col.bobot / 100);
          if (isAllFilled) {
            filledCount++;
          }
        }
      });
      
      const pertemuanList = skema.pertemuan || [];
      let complete = filledCount === kelas.kolomNilai.length;
      
      let attSummary = { H: 0, I: 0, S: 0, A: 0, D: 0 };
      pertemuanList.forEach(p => {
        const val = student.nilai[`_presensi_${p.id}`];
        if (val && attSummary[val] !== undefined) {
          attSummary[val]++;
        }
      });
      
      // Tambahkan Nilai Katrol & Bonus jika ada
      const totalPoinBonus = getStudentBonusFinalPoints(student.nilai, skema);
      total += (Number(student.nilai?._katrol) || 0) + (Number(student.nilai?._norm) || 0) + totalPoinBonus;
      
      const maxCap = Number(skema.maxCap) || 100;
      total = Math.min(maxCap, Math.max(0, total));
      const displayFinal = roundScore(total);

      let predikat = "-";
      if (complete) {
        if (displayFinal >= skema.A) predikat = skema.statusA || "A";
        else if (displayFinal >= skema.B) predikat = skema.statusB || "B";
        else if (displayFinal >= skema.C) predikat = skema.statusC || "C";
        else predikat = skema.statusD || "D";
      }

      return { ...student, finalScore: displayFinal, rawFinalScore: total, complete, predikat, lulus: complete && (kkmVal !== null ? displayFinal >= kkmVal : false), attSummary };
    });

    // Ranking: sort complete students descending by rawFinalScore; incomplete students placed at end with null rank
    let nextRank = 1;
    const ranked = [...studentScores]
      .sort((a, b) => {
        if (a.complete !== b.complete) return a.complete ? -1 : 1;
        return b.rawFinalScore - a.rawFinalScore;
      })
      .map((s) => ({
        ...s,
        rank: s.complete ? nextRank++ : null,
      }));

    const completeStudents = studentScores.filter(s => s.complete);
    const classAvg = completeStudents.length > 0
      ? roundScore(completeStudents.reduce((sum, s) => sum + s.rawFinalScore, 0) / completeStudents.length)
      : null;
    const highest = completeStudents.length > 0 ? completeStudents.reduce((max, s) => s.rawFinalScore > max.rawFinalScore ? s : max, completeStudents[0]) : null;
    const lowest = completeStudents.length > 0 ? completeStudents.reduce((min, s) => s.rawFinalScore < min.rawFinalScore ? s : min, completeStudents[0]) : null;
    const passCount = completeStudents.filter(s => s.lulus).length;
    const passRate = completeStudents.length > 0 ? Math.round((passCount / completeStudents.length) * 100) : 0;

    // Grade distribution
    const gradeDist = { A: 0, B: 0, C: 0, D: 0 };
    completeStudents.forEach(s => {
      if (s.finalScore >= skema.A) gradeDist.A++;
      else if (s.finalScore >= skema.B) gradeDist.B++;
      else if (s.finalScore >= skema.C) gradeDist.C++;
      else gradeDist.D++;
    });

    // Per-aspect averages (using studentScores so rawFinalScore tie-breaker works accurately)
    const aspectAvg = kelas.kolomNilai.map(col => {
      const scores = studentScores
        .map(s => {
          const { score, isFilled } = getColScore(s, col, null);
          return { nama: s.nama, rawFinalScore: s.rawFinalScore, val: isFilled ? score : null };
        })
        .filter(s => s.val !== undefined && s.val !== null && s.val !== "");
        
      const avg = scores.length > 0
        ? roundScore(scores.reduce((a, b) => a + Number(b.val), 0) / scores.length)
        : null;
        
      const topStudent = scores.length > 0 
        ? scores.reduce((max, s) => Number(s.val) > Number(max.val) ? s : (Number(s.val) === Number(max.val) && s.rawFinalScore > max.rawFinalScore ? s : max), scores[0]) 
        : null;

      return { ...col, avg, filled: scores.length, topStudent: topStudent?.nama || "-" };
    });

    // Problematic Students for Wali Kelas Report
    const problematicStudents = studentScores.map(s => {
      const issues = [];
      const classifyScoreIssue = (id, label, rawScore) => {
        if (rawScore === undefined || rawScore === null || rawScore === "") {
          issues.push({ id, komponen: label, aspek: label, kind: "kosong", status: "Kosong (Belum Mengerjakan)" });
        } else if (Number(rawScore) === 0) {
          issues.push({ id, komponen: label, aspek: label, kind: "nol", status: "Nilai 0" });
        } else if (kkmVal !== null && Number(rawScore) < kkmVal) {
          issues.push({ id, komponen: label, aspek: label, kind: "bawah_kkm", status: "Di bawah KKM" });
        }
      };

      kelas.kolomNilai.forEach(col => {
        if (col.isGroup && col.subKolom?.length > 0) {
          // Untuk kolom grup: periksa tiap sub-komponen secara individual
          col.subKolom.forEach(sub => {
            classifyScoreIssue(sub.id, `${col.nama} › ${sub.nama}`, s.nilai[sub.id]);
          });
        } else {
          const { score, isFilled } = getColScore(s, col, null);
          classifyScoreIssue(col.id, col.nama, isFilled ? score : null);
        }
      });
      return { ...s, issues };
    }).filter(s => s.issues.length > 0);

    return { 
      kkmVal, ranked, classAvg, highest, lowest, passCount, passRate, gradeDist, 
      aspectAvg, completeCount: completeStudents.length, totalCount: studentScores.length,
      problematicStudents
    };
  }, [kelas?.siswa, kelas?.kolomNilai, kelas?.skemaPenilaian]);

  const sortedPertemuan = useMemo(() => {
    return [...(kelas?.skemaPenilaian?.pertemuan || [])].sort(
      (a, b) => new Date(a.tanggal) - new Date(b.tanggal)
    );
  }, [kelas?.skemaPenilaian?.pertemuan]);

  const presensiStats = useMemo(() => {
    if (!kelas || !kelas.siswa) {
      return { totalH: 0, totalI: 0, totalS: 0, totalA: 0, totalD: 0, avgAttendance: 0, totalPertemuan: 0 };
    }

    const pertemuanList = kelas.skemaPenilaian?.pertemuan || [];
    const totalP = pertemuanList.length;
    const statusDianggapHadir = kelas.skemaPenilaian?.presensi?.statusHitung || ['H'];
    let totalH = 0, totalI = 0, totalS = 0, totalA = 0, totalD = 0, totalDianggapHadir = 0;
    
    kelas.siswa.forEach(siswa => {
      pertemuanList.forEach(p => {
        const status = siswa.nilai[`_presensi_${p.id}`];
        if (status === 'H') totalH++;
        else if (status === 'I') totalI++;
        else if (status === 'S') totalS++;
        else if (status === 'A') totalA++;
        else if (status === 'D') totalD++;
        if (status && statusDianggapHadir.includes(status)) totalDianggapHadir++;
      });
    });

    const totalPossible = kelas.siswa.length * totalP;
    const avgAttendance = totalPossible > 0 ? Math.round((totalDianggapHadir / totalPossible) * 100) : 0;

    return { totalH, totalI, totalS, totalA, totalD, avgAttendance, totalPertemuan: totalP };
  }, [kelas]);

  const toggleCatatanRow = (studentNisn) => {
    setOpenCatatan(prev => {
      const isOpen = !prev[studentNisn];
      if (isOpen && catatanDraft[studentNisn] === undefined) {
        const student = kelas?.siswa.find(s => s.nisn === studentNisn);
        setCatatanDraft(drafts => ({
          ...drafts,
          [studentNisn]: student?.catatan || ""
        }));
      }
      return { ...prev, [studentNisn]: isOpen };
    });
  };
  const toggleNamaExpand = () => {
    setIsNamaColumnExpanded(prev => !prev);
  };

  const saveCatatan = async (studentNisn) => {
    if (handleLockedAction()) return;
    const draftText = catatanDraft[studentNisn] || "";
    setSavingCatatan(prev => ({ ...prev, [studentNisn]: true }));
    try {
      const response = await fetch(`/api/kelas/${classId}/siswa/${studentNisn}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ catatan: draftText })
      });
      if (response.ok) {
        fetchClassDetail();
        // Tutup modal catatan setelah berhasil menyimpan
        setCatatanSiswaTerpilih(null);
      } else {
        await alertAsync("Gagal menyimpan catatan.");
      }
    } catch (err) {
      console.error(err);
      await alertAsync("Terjadi kesalahan.");
    } finally {
      setSavingCatatan(prev => ({ ...prev, [studentNisn]: false }));
    }
  };

  const fetchClassDetail = async () => {
    try {
      const response = await fetch(`/api/kelas/${classId}`);
      if (response.ok) {
        const data = await response.json();
        if (data.siswa && Array.isArray(data.siswa)) {
          data.siswa = data.siswa.map(s => ({ ...s, nilai: s.nilai || {} }));
          data.siswa.sort((a, b) => (a.nama || "").localeCompare(b.nama || ""));
        }
        setKelas(data);
        if (!autoUnlockTodayRef.current && !data?.archived) {
          const nowLocal = new Date();
          const todayIsoLocal = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, "0")}-${String(nowLocal.getDate()).padStart(2, "0")}`;
          const todayMeeting = (data?.skemaPenilaian?.pertemuan || []).find(
            (p) => String(p?.tanggal || "").trim().slice(0, 10) === todayIsoLocal
          );
          if (todayMeeting) {
            autoUnlockTodayRef.current = true;
            setUnlockedPertemuanIds((prev) =>
              prev.length === 0 ? [todayMeeting.id] : prev
            );
          }
        }
// Initialize grade range states from class skemaPenilaian or defaults
        if (data.skemaPenilaian) {
          setGradeA(data.skemaPenilaian.A ?? 85);
          setGradeB(data.skemaPenilaian.B ?? 75);
          setGradeC(data.skemaPenilaian.C ?? 65);
          setGradeD(data.skemaPenilaian.D ?? 50);
          setKkm(data.skemaPenilaian.kkm ?? "");
          setMaxCap(data.skemaPenilaian.maxCap !== undefined ? Number(data.skemaPenilaian.maxCap) : 100);
          setStatusA(data.skemaPenilaian.statusA ?? 'A');
          setStatusB(data.skemaPenilaian.statusB ?? 'B');
          setStatusC(data.skemaPenilaian.statusC ?? 'C');
          setStatusD(data.skemaPenilaian.statusD ?? 'D');
        }

      } else {
        await alertAsync("Gagal memuat detail kelas.");
        router.push("/guru/kelas");
      }
    } catch (err) {
      console.error("Error loading class detail", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchClassDetail();
    fetchLatestBackupDate();
    // Fetch guru profile
    fetch('/api/profil')
      .then(res => res.json())
      .then(data => {
        if (!data.error) setGuruProfile(data);
      })
      .catch(err => console.error("Error fetching guru profile:", err));

    // Fetch auth session to verify username
    fetch('/api/auth/session')
      .then(res => res.json())
      .then(data => {
        if (data.loggedIn && data.user?.username) {
          setSessionUsername(data.user.username);
        }
      })
      .catch(err => console.error("Error fetching session:", err));

    // Fetch classes for transfer dropdown
    fetch("/api/kelas")
      .then(res => res.json())
      .then(data => {
        setAvailableClasses(data.filter(c => c.id !== classId));
      })
      .catch(err => console.error("Gagal memuat daftar kelas:", err));
  }, [classId]);

  // Efek untuk memunculkan onboarding modal
  useEffect(() => {
    if (kelas && !kelas.archived && Array.isArray(kelas.siswa) && kelas.siswa.length === 0 && Array.isArray(kelas.kolomNilai) && kelas.kolomNilai.length === 0) {
      const seen = sessionStorage.getItem(`onboarding_seen_${classId}`);
      if (!seen) {
        setOnboardingModalOpen(true);
        sessionStorage.setItem(`onboarding_seen_${classId}`, 'true');
      }
    }
  }, [kelas, classId]);

  useEffect(() => {
    if (!kelas || !searchParams) return;
    const action = searchParams.get('action');
    if (action === 'quick-attendance' && !quickAttendanceTriggered.current) {
      quickAttendanceTriggered.current = true;
      setActiveTab('presensi');
      handleOpenAddPertemuan();

      // Bersihkan url query param agar tidak looping
      const cleanUrl = window.location.pathname;
      window.history.replaceState({ ...window.history.state, as: cleanUrl, url: cleanUrl }, '', cleanUrl);
    } else if (action === 'export' && !quickExportTriggered.current) {
      quickExportTriggered.current = true;
      setCetakEksporTab('laporan');
      setCetakEksporModalOpen(true);

      const cleanUrl = window.location.pathname;
      window.history.replaceState({ ...window.history.state, as: cleanUrl, url: cleanUrl }, '', cleanUrl);
    } else if (action === 'jurnal' && !quickJurnalTriggered.current) {
      quickJurnalTriggered.current = true;
      setActiveTab('presensi');
      setAgendaModalOpen(true);

      const cleanUrl = window.location.pathname;
      window.history.replaceState({ ...window.history.state, as: cleanUrl, url: cleanUrl }, '', cleanUrl);
    } else if (action === 'qr-card' && !quickQrCardTriggered.current) {
      quickQrCardTriggered.current = true;
      setQrCardModalOpen(true);

      const cleanUrl = window.location.pathname;
      window.history.replaceState({ ...window.history.state, as: cleanUrl, url: cleanUrl }, '', cleanUrl);
    } else if (action === 'focus-today' && !quickFocusTodayTriggered.current) {
      quickFocusTodayTriggered.current = true;
      const now = new Date();
      const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const todayMeeting = (kelas.skemaPenilaian?.pertemuan || []).find(
        (p) => String(p?.tanggal || '').trim().slice(0, 10) === todayIso
      );
      queueMicrotask(() => {
        setActiveTab('presensi');
        if (todayMeeting) {
          setUnlockedPertemuanIds((prev) =>
            prev.includes(todayMeeting.id) ? prev : [...prev, todayMeeting.id]
          );
          setFocusColumn({
            type: 'presensi',
            id: todayMeeting.id,
            nama: todayMeeting.nama,
            kegiatan: todayMeeting.kegiatan || todayMeeting.keterangan || '',
          });
        } else {
          handleOpenAddPertemuan();
        }
      });

      const cleanUrl = window.location.pathname;
      window.history.replaceState({ ...window.history.state, as: cleanUrl, url: cleanUrl }, '', cleanUrl);
    }
  }, [kelas, searchParams]);

  useEffect(() => {
    skemaRef.current = kelas?.skemaPenilaian || null;
  }, [kelas?.skemaPenilaian]);

  useEffect(() => {
    if (kelas?.id && !kelas?.archived) {
      try {
        localStorage.setItem("ceknilai_hero_kelas_id", String(kelas.id));
      } catch (_) {}
    }
  }, [kelas?.id, kelas?.archived]);

  // === DYNAMIC WEIGHT COMPUTATIONS ===  // Derived values for validation
  const totalBobot = (kelas ? kelas.kolomNilai.reduce((sum, col) => sum + (Number(col.bobot) || 0), 0) : 0) 
    + newAspects.filter(a => a.nama.trim() !== "").reduce((sum, a) => sum + (Number(a.bobot) || 0), 0)
    + (kelas?.skemaPenilaian?.presensi?.digunakan ? Number(kelas.skemaPenilaian.presensi.bobot) || 0 : 0);

  // === HANDLERS BAGIKAN OVERVIEW ===
  const handleDownloadOverview = async () => {
    const element = document.getElementById(`export-class-dashboard-${classId}`);
    if (!element) return;
    
    setIsGeneratingOverview(true);
    try {
      const canvas = await html2canvas(element, {
        scale: 2, 
        backgroundColor: "#0f172a",
        logging: false,
        useCORS: true
      });
      
      const image = canvas.toDataURL("image/png");
      setGeneratedOverviewImage({ url: image, filename: `Overview_Kelas_${kelas?.namaKelas?.replace(/\s+/g, '_')}_${kelas?.mataPelajaran?.replace(/\s+/g, '_')}.png` });
    } catch (err) {
      console.error(err);
      await alertAsync("Gagal memproses gambar. Silakan coba kembali.");
    } finally {
      setIsGeneratingOverview(false);
    }
  };

  // === HANDLERS SISWA ===
  const handleOpenAddSiswa = () => {
    setIsEditingSiswa(false);
    setNisn("");
    setOldNisn(null);
    setNamaSiswa("");
    setTanggalLahir("");
    setNilaiKatrol("");
    setSiswaError("");
    setSiswaModalOpen(true);
  };

  const handleTogglePublish = async () => {
    const newStatus = !kelas.isNilaiAkhirGenerated;
    let confirmMsg = "🔒 Apakah Anda yakin ingin MENARIK KEMBALI Nilai Akhir? Nilai akhir akan kembali disembunyikan dari siswa.";

    if (newStatus) {
      const siswaList = kelas?.siswa || [];
      const rankedList = analyticsData?.ranked || [];
      const incompleteCount = rankedList.length > 0
        ? rankedList.filter(s => !s.complete).length
        : siswaList.filter(s => (kelas?.kolomNilai || []).some(col => {
            const val = s.nilai?.[col.id];
            return !col.isGroup && !col.isPresensi && (val === undefined || val === null || val === "");
          })).length;
      const belowKkmCount = analyticsData?.kkmVal !== null && analyticsData?.kkmVal !== undefined
        ? rankedList.filter(s => s.complete && s.finalScore < analyticsData.kkmVal).length
        : 0;
      const tempNisnCount = siswaList.filter(s => isTemporaryNisn(s.nisn)).length;

      const warnings = [];
      if (incompleteCount > 0) warnings.push(`• ${incompleteCount} siswa masih memiliki komponen nilai yang belum lengkap`);
      if (belowKkmCount > 0) warnings.push(`• ${belowKkmCount} siswa memiliki nilai akhir di bawah KKM (${analyticsData.kkmVal})`);
      if (tempNisnCount > 0) warnings.push(`• ${tempNisnCount} siswa masih memakai NISN sementara (TMP)`);

      confirmMsg = warnings.length > 0
        ? `⚠️ Pemeriksaan Sebelum Publikasi:\n${warnings.join("\n")}\n\nApakah Anda tetap ingin mempublikasikan Nilai Akhir ke portal siswa?`
        : "🚀 Semua komponen nilai terisi penuh & siap!\nApakah Anda yakin ingin MENAMPILKAN dan MEMPUBLIKASIKAN Nilai Akhir ke portal siswa?";
    }

    triggerConfirm(confirmMsg, async () => {
      try {
        const response = await fetch(`/api/kelas/${classId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isNilaiAkhirGenerated: newStatus }),
        });
        
        if (response.ok) {
           await fetchClassDetail();
        } else {
           const data = await response.json();
           triggerAlert(data.error || "Gagal mengubah status publikasi.", null, { title: "Gagal", isDanger: true });
           return false;
        }
      } catch (err) {
        triggerAlert("Terjadi kesalahan pada jaringan.", null, { title: "Gagal", isDanger: true });
        return false;
      }
    }, { title: newStatus ? "Publikasikan Nilai" : "Tarik Kembali Nilai", confirmText: "Ya, Lanjutkan", successText: newStatus ? "Nilai akhir berhasil dipublikasikan ke siswa!" : "Nilai akhir berhasil ditarik kembali." });
  };

  const handleOpenAddPertemuan = () => {
    setIsEditingPertemuan(false);
    setSelectedPertemuanId("");
    setPertemuanNama(`Pert. ${(kelas.skemaPenilaian?.pertemuan?.length || 0) + 1}`);
    setPertemuanTanggal(new Date().toISOString().split('T')[0]);
    setPertemuanMateri("");
    setPertemuanKegiatan("");
    setDefaultBulkStatus(""); // default to empty/blank
    setPertemuanModalOpen(true);
  };

  const handleOpenEditPertemuan = (pertemuan) => {
    setIsEditingPertemuan(true);
    setSelectedPertemuanId(pertemuan.id);
    setPertemuanNama(pertemuan.nama);
    setPertemuanTanggal(pertemuan.tanggal || new Date().toISOString().split('T')[0]);
    setPertemuanMateri(pertemuan.materi || "");
    setPertemuanKegiatan(pertemuan.kegiatan || pertemuan.keterangan || "");
    setPertemuanModalOpen(true);
  };

  const handleSavePertemuan = async () => {
    if (handleLockedAction()) return;
    if (!pertemuanNama.trim()) {
      await alertAsync("Nama pertemuan harus diisi.");
      return;
    }
    if (!pertemuanTanggal) {
      await alertAsync("Tanggal pertemuan harus diisi.");
      return;
    }

    setIsSavingPertemuan(true);
    let updatedPertemuan = [];

    if (isEditingPertemuan) {
      // Update existing
      updatedPertemuan = (kelas.skemaPenilaian?.pertemuan || []).map(p => 
        p.id === selectedPertemuanId 
          ? { ...p, nama: pertemuanNama.trim(), tanggal: pertemuanTanggal, materi: pertemuanMateri.trim(), kegiatan: pertemuanKegiatan.trim() } 
          : p
      );
      
      const updatedSkema = { ...kelas.skemaPenilaian, pertemuan: updatedPertemuan };

      try {
        const response = await fetch(`/api/kelas/${kelas.id}`, { 
          method: 'PATCH', 
          headers: { 'Content-Type': 'application/json' }, 
          body: JSON.stringify({ skemaPenilaian: updatedSkema }) 
        });

        if (response.ok) {
          setKelas({ ...kelas, skemaPenilaian: updatedSkema });
          setPertemuanModalOpen(false);
          showSuccess("Data pertemuan berhasil diperbarui!");
        } else {
          await alertAsync("Gagal menyimpan pertemuan.");
        }
      } catch (e) {
        console.error("Error saving pertemuan", e);
        await alertAsync("Terjadi kesalahan.");
      } finally {
        setIsSavingPertemuan(false);
      }
    } else {
      // Add new
      const newPertemuanId = Date.now().toString();
      const newPertemuan = { 
        id: newPertemuanId, 
        nama: pertemuanNama.trim(), 
        tanggal: pertemuanTanggal,
        materi: pertemuanMateri.trim(),
        kegiatan: pertemuanKegiatan.trim()
      };
      updatedPertemuan = [...(kelas.skemaPenilaian?.pertemuan || []), newPertemuan];

      const updatedSkema = { ...kelas.skemaPenilaian, pertemuan: updatedPertemuan };
      const defaultStatus = defaultBulkStatus === "" ? null : defaultBulkStatus;

      // Update state locally immediately
      const updatedSiswa = kelas.siswa.map(s => ({
        ...s,
        nilai: {
          ...s.nilai,
          [`_presensi_${newPertemuanId}`]: defaultStatus
        }
      }));

      try {
        // Save to backend: class update first, then single bulk-nilai if defaultStatus is not null
        const classRes = await fetch(`/api/kelas/${kelas.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ skemaPenilaian: updatedSkema })
        });

        if (classRes.ok) {
          if (defaultStatus !== null && kelas.siswa && kelas.siswa.length > 0) {
            await fetch(`/api/kelas/${classId}/siswa/bulk-nilai`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                updates: kelas.siswa.map(s => ({
                  nisn: s.nisn,
                  nilai: { [`_presensi_${newPertemuanId}`]: defaultStatus }
                }))
              })
            });
          }

          setKelas({ ...kelas, siswa: updatedSiswa, skemaPenilaian: updatedSkema });
          // Otomatis buka kunci pertemuan baru agar guru bisa langsung mengisi
          setUnlockedPertemuanIds([newPertemuanId]);
          setPertemuanModalOpen(false);
          showSuccess("Pertemuan baru berhasil ditambahkan!");
        } else {
          await alertAsync("Gagal menambahkan pertemuan.");
        }
      } catch (e) {
        console.error("Error adding pertemuan", e);
        await alertAsync("Terjadi kesalahan.");
      } finally {
        setIsSavingPertemuan(false);
      }
    }
  };

  const handleSyncBankDataInit = async () => {
    if (handleLockedAction()) return;
    if (isSyncingBankData || isLocked) return;
    setIsSyncingBankData(true);
    try {
      const response = await fetch("/api/kelas/sync-bank", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kelasId: classId, action: 'get-rombels' })
      });
      const data = await response.json();
      if (response.ok && data.rombels) {
        setBankAvailableRombels(data.rombels);
        // Default selection: try to match current class tingkatan and rombel_nama if exists, else first one
        const currentMatch = data.rombels.find(r => 
          String(r.tahun) === String(kelas?.tahun_ajaran || '2024/2025') &&
          String(r.tingkatan) === String(kelas?.tingkatan) && 
          String(r.rombel).toLowerCase() === String(kelas?.rombel_nama).toLowerCase()
        );
        if (currentMatch) {
          setSelectedBankRombel(`${currentMatch.tahun}|${currentMatch.tingkatan}|${currentMatch.rombel}`);
        } else if (data.rombels.length > 0) {
          setSelectedBankRombel(`${data.rombels[0].tahun}|${data.rombels[0].tingkatan}|${data.rombels[0].rombel}`);
        } else {
          setSelectedBankRombel("");
        }
        setBankRombelModalOpen(true);
      } else {
        await alertAsync(data.error || "Gagal mendapatkan daftar rombel dari Bank Data.");
      }
    } catch (err) {
      console.error(err);
      await alertAsync("Terjadi kesalahan koneksi saat mencoba mengambil daftar rombel.");
    } finally {
      setIsSyncingBankData(false);
    }
  };

  const handleSyncBankData = async () => {
    if (isSyncingBankData || isLocked) return;
    if (!selectedBankRombel) {
      await alertAsync("Silakan pilih rombel tujuan dari Bank Data.");
      return;
    }
    const [targetTahun, targetTingkatan, targetRombel] = selectedBankRombel.split("|");
    setIsSyncingBankData(true);
    try {
      const response = await fetch("/api/kelas/sync-bank", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kelasId: classId, action: 'preview', targetTahun, targetTingkatan, targetRombel })
      });
      const data = await response.json();
      if (response.ok) {
        if (data.preview) {
          setSyncPreviewData(data);
          setSyncSelectedAdded(new Set((data.added || []).map(s => s.nisn)));
          setSyncSelectedUpdated(new Set((data.updated || []).filter(s => !(s.nisnChanged && s.nameChanged)).map(s => s.nisnLama)));
          setSyncSelectedRemoved(new Set());
          setShowSyncModal(true);
          setBankRombelModalOpen(false); // Close selection modal if preview is shown
        } else {
          await alertAsync(data.message || "Tidak ada perubahan yang perlu disinkronkan.");
        }
      } else {
        await alertAsync(data.error || "Gagal memuat pratinjau sinkronisasi.");
      }
    } catch (err) {
      console.error(err);
      await alertAsync("Terjadi kesalahan koneksi saat mencoba pratinjau sinkronisasi.");
    } finally {
      setIsSyncingBankData(false);
    }
  };

  const handleSeparateStudent = (s) => {
    // 1. Remove from updated
    const newUpdated = (syncPreviewData.updated || []).filter(u => u.nisnLama !== s.nisnLama);
    
    // 2. Add to removed (the old student)
    const newRemoved = [...(syncPreviewData.removed || []), { nisn: s.nisnLama, nama: s.namaLama }];
    
    // 3. Add to added (the new student)
    const newAdded = [...(syncPreviewData.added || []), { nisn: s.nisnBaru, nama: s.namaBaru, tanggalLahir: s.tanggalLahirBaru }];
    
    // Update state
    setSyncPreviewData({
      ...syncPreviewData,
      updated: newUpdated,
      removed: newRemoved,
      added: newAdded
    });
    
    // Auto check them in the new categories
    const nextSelectedRemoved = new Set(syncSelectedRemoved);
    nextSelectedRemoved.add(s.nisnLama);
    setSyncSelectedRemoved(nextSelectedRemoved);
    
    const nextSelectedAdded = new Set(syncSelectedAdded);
    nextSelectedAdded.add(s.nisnBaru);
    setSyncSelectedAdded(nextSelectedAdded);
  };

  const handleManualMerge = (removedSiswa, addedSiswa) => {
    // 1. Remove from removed
    const newRemoved = (syncPreviewData.removed || []).filter(r => r.nisn !== removedSiswa.nisn);
    
    // 2. Remove from added
    const newAdded = (syncPreviewData.added || []).filter(a => a.nisn !== addedSiswa.nisn);
    
    // 3. Add to updated
    // Need to find old tanggalLahir. If we don't have it in removedSiswa, try to find it in kelas.siswa
    const oldSiswaFull = kelas.siswa?.find(s => s.nisn === removedSiswa.nisn) || {};
    
    const nisnChanged = removedSiswa.nisn !== addedSiswa.nisn;
    const nameChanged = removedSiswa.nama !== addedSiswa.nama;
    const dobChanged = oldSiswaFull.tanggalLahir !== addedSiswa.tanggalLahir;
    
    const newUpdatedItem = {
      nisnLama: removedSiswa.nisn,
      nisnBaru: addedSiswa.nisn,
      namaLama: removedSiswa.nama,
      namaBaru: addedSiswa.nama,
      tanggalLahirLama: oldSiswaFull.tanggalLahir || null,
      tanggalLahirBaru: addedSiswa.tanggalLahir,
      nisnChanged,
      nameChanged,
      dobChanged
    };
    
    const newUpdated = [...(syncPreviewData.updated || []), newUpdatedItem];
    
    // Update state
    setSyncPreviewData({
      ...syncPreviewData,
      updated: newUpdated,
      removed: newRemoved,
      added: newAdded
    });
    
    // Auto check the new updated item
    const nextSelectedUpdated = new Set(syncSelectedUpdated);
    nextSelectedUpdated.add(newUpdatedItem.nisnLama);
    setSyncSelectedUpdated(nextSelectedUpdated);
  };

  const handleCommitSyncBankData = async () => {
    if (isSyncingBankData || isLocked || !syncPreviewData) return;
    setIsSyncingBankData(true);
    try {
      const filteredPreviewData = {
        added: (syncPreviewData.added || []).filter(s => syncSelectedAdded.has(s.nisn)),
        updated: (syncPreviewData.updated || []).filter(s => syncSelectedUpdated.has(s.nisnLama)),
        removed: (syncPreviewData.removed || []).filter(s => syncSelectedRemoved.has(s.nisn)),
      };

      const response = await fetch("/api/kelas/sync-bank", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          kelasId: classId, 
          action: 'commit', 
          previewData: filteredPreviewData 
        })
      });
      const data = await response.json();
      if (response.ok) {
        await alertAsync("Sinkronisasi Bank Data berhasil dilakukan!");
        setShowSyncModal(false);
        setSyncPreviewData(null);
        setKelolaSiswaModalOpen(false);
        fetchClassDetail();
      } else {
        await alertAsync(data.error || "Gagal menyimpan hasil sinkronisasi.");
      }
    } catch (err) {
      console.error(err);
      await alertAsync("Terjadi kesalahan koneksi saat menyimpan sinkronisasi.");
    } finally {
      setIsSyncingBankData(false);
    }
  };

  const handleSaveScore = async (studentNisn, colId, value) => {
    try {
      const res = await fetch(`/api/kelas/${classId}/siswa/${studentNisn}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nilai: {
            [colId]: value === "" ? null : value
          }
        }),
      });
      if (!res.ok) throw new Error("Gagal menyimpan perubahan.");
      return true;
    } catch (err) {
      console.error("Score save failed", err);
      return false;
    }
  };

  const handleQrMarkPresence = async (studentNisn, pertemuanId, status) => {
    if (!kelas || !kelas.siswa) return;

    const prevSiswa = kelas.siswa;
    // 1. Update state secara lokal langsung agar responsif
    const updatedSiswa = prevSiswa.map(s => {
      if (s.nisn === studentNisn) {
        return {
          ...s,
          nilai: {
            ...s.nilai,
            [`_presensi_${pertemuanId}`]: status
          }
        };
      }
      return s;
    });
    
    setKelas({ ...kelas, siswa: updatedSiswa });

    // 2. Simpan ke backend
    const ok = await handleSaveScore(studentNisn, `_presensi_${pertemuanId}`, status);
    if (!ok) {
      setKelas(prev => (prev ? { ...prev, siswa: prevSiswa } : prev));
      triggerAlert("Gagal menyimpan presensi QR ke server.", null, { title: "Gagal Menyimpan", isDanger: true });
    }
  };

  const handleBulkPresensi = async (pertemuanId, status) => {
    if (!kelas || !kelas.siswa) return;

    const prevSiswa = kelas.siswa;
    // 1. Update state secara lokal langsung agar responsif
    const updatedSiswa = prevSiswa.map(s => ({
      ...s,
      nilai: {
        ...s.nilai,
        [`_presensi_${pertemuanId}`]: status === "" ? null : status
      }
    }));
    
    setKelas({ ...kelas, siswa: updatedSiswa });
    setPertemuanModalOpen(false);

    // 2. Simpan dalam satu bulk-nilai ke backend Supabase
    try {
      const bulkUpdates = prevSiswa.map(s => ({
        nisn: s.nisn,
        nilai: {
          [`_presensi_${pertemuanId}`]: status === "" ? null : status
        }
      }));
      if (bulkUpdates.length > 0) {
        const res = await fetch(`/api/kelas/${classId}/siswa/bulk-nilai`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ updates: bulkUpdates })
        });
        if (!res.ok) throw new Error("Bulk presensi failed");
      }
    } catch (err) {
      console.error("Bulk presensi failed", err);
      setKelas(prev => (prev ? { ...prev, siswa: prevSiswa } : prev));
      await alertAsync("Data presensi massal gagal disimpan ke server dan dikembalikan ke keadaan semula.");
    }
  };

  const handleApplyPresensi = async (studentNisn, pertemuanId, nextStatus) => {
    const colKey = `_presensi_${pertemuanId}`;
    const cellKey = `${studentNisn}-${colKey}`;
    const normalizedNext = nextStatus === "" ? null : nextStatus;
    const prevValue = kelas?.siswa?.find(s => s.nisn === studentNisn)?.nilai?.[colKey] ?? null;

    setKelas(prev => {
      if (!prev || !prev.siswa) return prev;
      return {
        ...prev,
        siswa: prev.siswa.map(s => {
          if (s.nisn === studentNisn) {
            return {
              ...s,
              nilai: {
                ...s.nilai,
                [colKey]: normalizedNext
              }
            };
          }
          return s;
        })
      };
    });
    setPresensiRadial(null);
    setRadialHoverStatus(null);
    setSaveStatus(prev => ({ ...prev, [cellKey]: "saving" }));

    const ok = await handleSaveScore(studentNisn, colKey, nextStatus);
    if (ok) {
      setSaveStatus(prev => ({ ...prev, [cellKey]: "saved" }));
      setTimeout(() => {
        setSaveStatus(prev => (prev[cellKey] === "saved" ? { ...prev, [cellKey]: "idle" } : prev));
      }, 1500);
    } else {
      setSaveStatus(prev => ({ ...prev, [cellKey]: "failed" }));
      setKelas(prev => {
        if (!prev || !prev.siswa) return prev;
        return {
          ...prev,
          siswa: prev.siswa.map(s => (s.nisn === studentNisn ? { ...s, nilai: { ...s.nilai, [colKey]: prevValue } } : s))
        };
      });
      triggerAlert("Gagal menyimpan perubahan presensi ke server. Data dikembalikan ke semula.", null, { title: "Gagal Menyimpan", isDanger: true });
    }
  };

  const handleApplyBulkPresensi = async (studentNisn, pertemuanIds = [], nextStatus = "H") => {
    if (!pertemuanIds || pertemuanIds.length === 0) return;
    const nilaiPatch = {};
    pertemuanIds.forEach(pId => {
      nilaiPatch[`_presensi_${pId}`] = nextStatus === "" ? null : nextStatus;
    });

    setKelas(prev => {
      if (!prev || !prev.siswa) return prev;
      return {
        ...prev,
        siswa: prev.siswa.map(s => {
          if (s.nisn === studentNisn) {
            return {
              ...s,
              nilai: {
                ...s.nilai,
                ...nilaiPatch
              }
            };
          }
          return s;
        })
      };
    });

    try {
      const res = await fetch(`/api/kelas/${classId}/siswa/${studentNisn}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nilai: nilaiPatch }),
      });
      if (!res.ok) throw new Error("Bulk student presensi failed");
    } catch (err) {
      console.error("Bulk student presensi save failed", err);
      triggerAlert("Gagal menyimpan pembaruan presensi massal siswa.", null, { title: "Gagal", isDanger: true });
    }
  };

  const openRadialMenu = (targetEl, studentNisn, studentNama, pertemuanId, currentVal) => {
    if (!targetEl) return;
    const rect = targetEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    setPresensiRadial({
      nisn: studentNisn,
      nama: studentNama,
      pertemuanId,
      currentVal: currentVal || "",
      x: cx,
      y: cy
    });
    setRadialHoverStatus(null);
  };

  const handleMarkAllPresentForPertemuan = async (pertemuanId) => {
    if (handleLockedAction() || isMarkingAllPresent || !pertemuanId) return;
    const prevSiswa = kelas?.siswa || [];
    const blankStudents = prevSiswa.filter((s) => {
      const v = s?.nilai?.[`_presensi_${pertemuanId}`];
      return v === undefined || v === null || v === "";
    });
    if (blankStudents.length === 0) {
      showLiveToast({
        icon: "✓",
        message: "Semua siswa di pertemuan ini sudah terisi",
        tone: "success",
      }, 2800);
      return;
    }

    const blankNisnSet = new Set(blankStudents.map((s) => s.nisn));
    setIsMarkingAllPresent(true);
    setKelas((prev) => {
      if (!prev || !prev.siswa) return prev;
      return {
        ...prev,
        siswa: prev.siswa.map((s) =>
          blankNisnSet.has(s.nisn)
            ? {
                ...s,
                nilai: {
                  ...(s.nilai || {}),
                  [`_presensi_${pertemuanId}`]: "H",
                },
              }
            : s
        ),
      };
    });

    try {
      const res = await fetch(`/api/kelas/${classId}/siswa/bulk-nilai`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          updates: blankStudents.map((s) => ({
            nisn: s.nisn,
            nilai: { [`_presensi_${pertemuanId}`]: "H" },
          })),
        }),
      });
      if (!res.ok) throw new Error("Mark all present failed");
      showLiveToast(
        {
          icon: "✅",
          message: `${blankStudents.length} siswa ditandai Hadir · masuk ke Jurnal`,
          tone: "success",
          actionLabel: "📖 Buka Jurnal",
          onAction: () => {
            setLiveToast(null);
            setAgendaModalOpen(true);
          },
        },
        5000
      );
    } catch (err) {
      console.error("Failed to mark all present", err);
      setKelas((prev) => (prev ? { ...prev, siswa: prevSiswa } : prev));
      triggerAlert("Gagal menyimpan presensi massal. Data dikembalikan ke semula.", null, { title: "Gagal", isDanger: true });
    } finally {
      setIsMarkingAllPresent(false);
    }
  };

  const handlePresensiCellClick = (e, studentNisn, studentNama, pertemuanId, currentVal, isUnlocked) => {
    if (!isUnlocked) {
      const pert = (kelas?.skemaPenilaian?.pertemuan || []).find(
        (p) => String(p.id) === String(pertemuanId)
      );
      const shortName = (pert?.nama || "Pertemuan").replace(/Pertemuan/i, "Pert.");
      showLiveToast(
        {
          icon: "🔒",
          message: `${shortName} terkunci`,
          tone: "warning",
          actionLabel: "🔓 Buka Sekarang",
          onAction: () => {
            setUnlockedPertemuanIds((prev) =>
              prev.includes(pertemuanId) ? prev : [...prev, pertemuanId]
            );
            setLiveToast(null);
          },
        },
        4000
      );
      return;
    }

    e.currentTarget?.blur();

    // Model Hybrid B + C:
    // Jika belum diisi (masih kosong): 1x klik langsung Hadir (H)
    if (!currentVal) {
      handleApplyPresensi(studentNisn, pertemuanId, "H");
      return;
    }

    // Jika sudah ada status: klik membuka menu radial speed-dial
    openRadialMenu(e.currentTarget, studentNisn, studentNama, pertemuanId, currentVal);
  };

  const handlePresensiContextMenu = (e, studentNisn, studentNama, pertemuanId, currentVal, isUnlocked) => {
    e.preventDefault();
    if (!isUnlocked) return;
    e.currentTarget?.blur();
    openRadialMenu(e.currentTarget, studentNisn, studentNama, pertemuanId, currentVal);
  };

  // Keyboard shortcut ketika radial speed-dial presensi sedang terbuka
  useEffect(() => {
    if (!presensiRadial) return;
    const handleKeyDown = (e) => {
      if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
      const key = e.key.toLowerCase();
      if (key === 'h') {
        e.preventDefault();
        handleApplyPresensi(presensiRadial.nisn, presensiRadial.pertemuanId, "H");
      } else if (key === 'i') {
        e.preventDefault();
        handleApplyPresensi(presensiRadial.nisn, presensiRadial.pertemuanId, "I");
      } else if (key === 's') {
        e.preventDefault();
        handleApplyPresensi(presensiRadial.nisn, presensiRadial.pertemuanId, "S");
      } else if (key === 'a') {
        e.preventDefault();
        handleApplyPresensi(presensiRadial.nisn, presensiRadial.pertemuanId, "A");
      } else if (key === 'd') {
        e.preventDefault();
        handleApplyPresensi(presensiRadial.nisn, presensiRadial.pertemuanId, "D");
      } else if (key === 'x' || key === 'delete' || key === 'backspace') {
        e.preventDefault();
        handleApplyPresensi(presensiRadial.nisn, presensiRadial.pertemuanId, "");
      } else if (key === 'escape') {
        e.preventDefault();
        setPresensiRadial(null);
        setRadialHoverStatus(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [presensiRadial]);

  const handleOpenEditSiswa = (siswa) => {
    setIsEditingSiswa(true);
    setOldNisn(siswa.nisn);
    setNisn(siswa.nisn);
    setNamaSiswa(siswa.nama);
    setTanggalLahir(siswa.tanggalLahir);
    setNilaiKatrol(siswa.nilai?._katrol !== undefined ? siswa.nilai._katrol : "");
    setTargetClassId("");
    setSiswaError("");
    setSiswaModalOpen(true);

    // Fetch classes for transfer dropdown
    fetch("/api/kelas")
      .then(res => res.json())
      .then(data => {
        setAvailableClasses(data.filter(c => c.id !== classId));
      })
      .catch(err => console.error("Gagal memuat daftar kelas:", err));
  };

  const handleSiswaSubmit = async (e) => {
    e.preventDefault();
    if (handleLockedAction()) return;
    if (!namaSiswa.trim()) {
      setSiswaError("Nama Siswa harus diisi.");
      return;
    }

    const payloadNisn = isEditingSiswa
      ? (nisn.trim() || oldNisn)
      : nisn.trim();

    try {
      setIsSubmittingSiswa(true);
      const response = await fetch(`/api/kelas/${classId}/siswa${isEditingSiswa ? `/${oldNisn}` : ""}`, {
        method: isEditingSiswa ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nisn: payloadNisn,
          nama: namaSiswa.trim(),
          tanggalLahir: tanggalLahir || null,
          ...(isEditingSiswa && targetClassId ? { kelasIdBaru: targetClassId } : {})
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Gagal memproses data siswa");
      }

      setSiswaModalOpen(false);
      await fetchClassDetail();
      showSuccess(isEditingSiswa ? "Biodata siswa berhasil diperbarui!" : "Siswa baru berhasil ditambahkan!");
    } catch (err) {
      setSiswaError(err.message || "Terjadi kesalahan.");
    } finally {
      setIsSubmittingSiswa(false);
    }
  };

  const handleBulkPasteNamesSubmit = async () => {
    if (handleLockedAction()) return;
    if (bulkPastePreview.validNewNames.length === 0) {
      await alertAsync("Tidak ada nama siswa baru yang valid untuk ditambahkan.");
      return;
    }

    setIsSubmittingBulkNames(true);
    try {
      const siswaListPayload = bulkPastePreview.validNewNames.map((namaItem, idx) => ({
        nisn: generateTempNisn(idx),
        nama: namaItem,
        tanggalLahir: "",
        nilai: {},
      }));

      const res = await fetch(`/api/kelas/${classId}/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ siswaList: siswaListPayload }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal menambahkan daftar nama siswa.");
      }

      const skippedCount = bulkPastePreview.alreadyInClassNames.length + bulkPastePreview.skippedDuplicates;
      setBulkPasteNamesText("");
      setKelolaSiswaModalOpen(false);
      await fetchClassDetail();
      triggerAlert(
        `✅ Berhasil menambahkan ${bulkPastePreview.validNewNames.length} siswa dengan ID Sementara (TMP...).${skippedCount > 0 ? ` (${skippedCount} nama duplikat/sudah terdaftar dilewati.)` : ""}\n\nAnda sudah bisa langsung input nilai atau presensi sekarang, lalu melengkapi NISN asli ketika data operator turun.`,
        null,
        { title: "Daftar Nama Ditambahkan" }
      );
    } catch (err) {
      console.error("Bulk paste names failed:", err);
      triggerAlert(err.message || "Terjadi kesalahan saat menyimpan daftar nama siswa.", null, { title: "Gagal Menyimpan", isDanger: true });
    } finally {
      setIsSubmittingBulkNames(false);
    }
  };

  const handleShareClassJoinCode = async () => {
    const code = kelas?.id || classId;
    const shareLink = `${window.location.origin}/?kelas=${code}`;
    try {
      await navigator.clipboard.writeText(shareLink);
      triggerAlert(
        `🔗 Tautan gabung kelas berhasil disalin!\n\nKode Kelas: ${code}\nTautan: ${shareLink}\n\nBagikan ke grup kelas agar siswa dapat mendaftar mandiri memakai NISN & tanggal lahir masing-masing.`,
        null,
        { title: "Siap Dibagikan ke Siswa" }
      );
    } catch {
      triggerAlert(
        `Kode Kelas Anda adalah: ${code}\n\nMinta siswa membuka halaman utama CekNilai dan memilih Gabung Kelas menggunakan kode di atas.`,
        null,
        { title: "Kode Gabung Kelas" }
      );
    }
  };

  const renderQuickStartWizard = () => {
    const hasKolom = (kelas?.kolomNilai || []).length > 0;
    return (
      <div
        style={{
          padding: "24px",
          borderRadius: "var(--radius-md)",
          backgroundColor: "var(--bg-secondary)",
          border: "1px dashed rgba(59, 130, 246, 0.35)",
          display: "flex",
          flexDirection: "column",
          gap: "16px",
          textAlign: "left",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "10px" }}>
          <div>
            <h4 style={{ margin: 0, fontSize: "1.05rem", fontWeight: "800", color: "var(--text-primary)" }}>
              🚀 Mulai Cepat Kelas {kelas?.nama}
            </h4>
            <p style={{ margin: "4px 0 0 0", fontSize: "0.84rem", color: "var(--text-secondary)" }}>
              Belum punya NISN/tanggal lahir dari operator? Tidak masalah — pilih cara paling praktis untuk memulai hari ini:
            </p>
          </div>
          {!hasKolom && (
            <button
              type="button"
              onClick={handleOpenKolomModal}
              className="btn btn-primary"
              style={{ fontSize: "0.8rem", padding: "8px 14px", whiteSpace: "nowrap" }}
            >
              ⚙️ Langkah 1: Atur Komponen Nilai
            </button>
          )}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px" }}>
          <button
            type="button"
            disabled={!!kelas?.archived || isLocked}
            onClick={() => {
              if (handleLockedAction()) return;
              setKelolaSiswaTab("tempel");
              setKelolaSiswaModalOpen(true);
            }}
            style={{
              textAlign: "left",
              padding: "14px",
              borderRadius: "10px",
              border: "1.5px solid rgba(59, 130, 246, 0.45)",
              backgroundColor: "rgba(59, 130, 246, 0.06)",
              cursor: (kelas?.archived || isLocked) ? "not-allowed" : "pointer",
              display: "flex",
              flexDirection: "column",
              gap: "6px",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "6px" }}>
              <span style={{ fontWeight: "800", fontSize: "0.9rem", color: "var(--primary)" }}>📋 Tempel Daftar Nama Saja</span>
              <span style={{ fontSize: "0.65rem", fontWeight: "700", padding: "2px 6px", borderRadius: "999px", backgroundColor: "var(--primary)", color: "#fff" }}>Tercepat</span>
            </div>
            <span style={{ fontSize: "0.78rem", color: "var(--text-secondary)", lineHeight: 1.45 }}>
              Salin daftar nama siswa dari WhatsApp/absen tanpa perlu NISN &amp; tanggal lahir. ID sementara dibuat otomatis.
            </span>
          </button>

          <button
            type="button"
            disabled={!!kelas?.archived || isLocked}
            onClick={() => {
              if (handleLockedAction()) return;
              setKelolaSiswaTab("impor");
              setKelolaSiswaModalOpen(true);
            }}
            style={{
              textAlign: "left",
              padding: "14px",
              borderRadius: "10px",
              border: "1px solid var(--border-color)",
              backgroundColor: "var(--bg-primary)",
              cursor: (kelas?.archived || isLocked) ? "not-allowed" : "pointer",
              display: "flex",
              flexDirection: "column",
              gap: "6px",
            }}
          >
            <span style={{ fontWeight: "800", fontSize: "0.9rem", color: "var(--text-primary)" }}>📤 Sudah Ada File Excel?</span>
            <span style={{ fontSize: "0.78rem", color: "var(--text-secondary)", lineHeight: 1.45 }}>
              Unggah Excel/CSV dari operator. Jika nanti mengimpor NISN resmi, siswa TMP otomatis dipasangkan tanpa hapus nilai.
            </span>
          </button>

          <button
            type="button"
            onClick={handleShareClassJoinCode}
            style={{
              textAlign: "left",
              padding: "14px",
              borderRadius: "10px",
              border: "1px solid var(--border-color)",
              backgroundColor: "var(--bg-primary)",
              cursor: "pointer",
              display: "flex",
              flexDirection: "column",
              gap: "6px",
            }}
          >
            <span style={{ fontWeight: "800", fontSize: "0.9rem", color: "var(--text-primary)" }}>🔗 Siswa Sudah Tahu NISN?</span>
            <span style={{ fontSize: "0.78rem", color: "var(--text-secondary)", lineHeight: 1.45 }}>
              Salin tautan &amp; Kode Kelas (<strong style={{ fontFamily: "monospace" }}>{kelas?.id || classId}</strong>) agar siswa daftar mandiri.
            </span>
          </button>
        </div>
      </div>
    );
  };

  const handleDeleteSiswa = async (studentNisn, studentName) => {
    triggerConfirm(
      `Apakah Anda yakin ingin menghapus siswa "${studentName}" (NISN: ${studentNisn}) dari kelas ini? Semua nilainya akan terhapus secara permanen.`,
      async () => {
        try {
          const response = await fetch(`/api/kelas/${classId}/siswa/${studentNisn}`, {
            method: "DELETE",
          });
          if (response.ok) {
            await fetchClassDetail();
          } else {
            const data = await response.json();
            await alertAsync(data.error || "Gagal menghapus siswa.");
            return false;
          }
        } catch (err) {
          console.error("Delete student failed", err);
          await alertAsync("Terjadi kesalahan koneksi saat menghapus siswa.");
          return false;
        }
      },
      {
        title: "🗑️ Hapus Siswa",
        confirmText: "Ya, Hapus",
        loadingText: "Menghapus siswa...",
        successText: `Siswa "${studentName}" berhasil dihapus.`,
        isDanger: true
      }
    );
  };
  const handleSelectStudent = (studentNisn) => {
    setSelectedNisns((prev) =>
      prev.includes(studentNisn)
        ? prev.filter((id) => id !== studentNisn)
        : [...prev, studentNisn]
    );
  };

  const handleSelectAllStudents = () => {
    if (!kelas || !kelas.siswa) return;
    if (selectedNisns.length === kelas.siswa.length) {
      setSelectedNisns([]);
    } else {
      setSelectedNisns(kelas.siswa.map((s) => s.nisn));
    }
  };

  const handleBulkDeleteStudents = () => {
    if (selectedNisns.length === 0) return;
    
    triggerConfirm(
      `⚠️ PERINGATAN MASAL!\nApakah Anda yakin ingin menghapus ${selectedNisns.length} siswa secara sekaligus?\nTindakan ini bersifat PERMANEN dan akan menghapus semua data siswa beserta nilai mereka di kelas ini!`,
      async () => {
        try {
          const deletePromises = selectedNisns.map((studentNisn) =>
            fetch(`/api/kelas/${classId}/siswa/${studentNisn}`, {
              method: "DELETE",
            })
          );
          
          await Promise.all(deletePromises);
          
          setSelectedNisns([]);
          await fetchClassDetail();
          showSuccess(`${deletePromises.length} siswa berhasil dihapus.`);
        } catch (err) {
          console.error("Bulk delete failed", err);
          await alertAsync("Gagal melakukan hapus massal.");
          return false;
        }
      },
      { title: "⚠️ Hapus Massal Siswa", confirmText: "Hapus Sekaligus", cancelText: "Batal", loadingText: "Menghapus siswa...", isDanger: true }
    );
  };

  const handleBulkTransferStudents = (targetClassId) => {
    if (selectedNisns.length === 0 || !targetClassId) return;
    const targetClass = availableClasses.find(c => c.id === targetClassId);
    if (!targetClass) return;

    triggerConfirm(
      `Apakah Anda yakin ingin memindahkan ${selectedNisns.length} siswa terpilih ke kelas "${targetClass.nama}"?`,
      async () => {
        try {
          let successCount = 0;
          let failCount = 0;
          let errorMessage = "";

          const transferPromises = selectedNisns.map(async (studentNisn) => {
            const res = await fetch(`/api/kelas/${classId}/siswa/${studentNisn}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                kelasIdBaru: targetClassId
              })
            });
            if (res.ok) {
              successCount++;
            } else {
              failCount++;
              const errData = await res.json();
              errorMessage = errData.error || errorMessage;
            }
          });

          await Promise.all(transferPromises);

          setSelectedNisns([]);
          await fetchClassDetail();

          if (failCount === 0) {
            showSuccess(`${successCount} siswa berhasil dipindahkan ke kelas "${targetClass.nama}".`);
          } else {
            triggerConfirm(`Selesai memproses pemindahan. Berhasil: ${successCount}, Gagal: ${failCount}.${errorMessage ? `\n\nCatatan Error: ${errorMessage}` : ""}`, null, { title: "Hasil Pemindahan", confirmText: "OK", cancelText: "" });
          }
        } catch (err) {
          console.error("Bulk transfer failed", err);
          await alertAsync("Gagal melakukan pemindahan massal.");
        }
      },
      { title: "🔄 Pindahkan Siswa Massal", confirmText: "Pindahkan", cancelText: "Batal", loadingText: "Memindahkan siswa..." }
    );
  };

  // === HANDLERS KOLOM NILAI ===

  const handleNewAspectChange = (id, field, value) => {
    const updated = newAspects.map(a => {
      if (a.id === id) {
        if (field === 'isGroup') {
          return {
            ...a,
            isGroup: value,
            subKolom: value ? (a.subKolom || []) : [],
            hitungMetode: value ? (a.hitungMetode || "rata-rata") : "rata-rata"
          };
        }
        return { ...a, [field]: value };
      }
      return a;
    });
    setNewAspects(updated);
  };
  
  const handleRemoveNewAspect = (id) => {
    const updated = newAspects.filter(a => a.id !== id);
    setNewAspects(updated);

    // Auto select another aspect if we deleted the active one
    if (activeAspectId === id) {
      if (kelas.kolomNilai.length > 0) {
        setActiveAspectId(kelas.kolomNilai[0].id);
      } else if (updated.length > 0) {
        setActiveAspectId(updated[0].id);
      } else {
        setActiveAspectId(null);
      }
    }
  };

  const handleMoveKolom = (index, direction) => {
    if (!kelas || !kelas.kolomNilai) return;
    const newKolom = [...kelas.kolomNilai];
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= newKolom.length) return;
    
    // Swap target and index items
    const temp = newKolom[index];
    newKolom[index] = newKolom[targetIndex];
    newKolom[targetIndex] = temp;
    
    // Perbarui state lokal; penyimpanan ke server dilakukan bersama tombol "Simpan Semua Pengaturan"
    setKelas({ ...kelas, kolomNilai: newKolom });
  };

  const handleMoveNewAspect = (index, direction) => {
    if (direction === 'up') {
      if (index > 0) {
        // Swap within newAspects
        const newAspectsCopy = [...newAspects];
        const temp = newAspectsCopy[index];
        newAspectsCopy[index] = newAspectsCopy[index - 1];
        newAspectsCopy[index - 1] = temp;
        setNewAspects(newAspectsCopy);
      } else if (kelas?.kolomNilai?.length > 0) {
        // Move first new aspect up into existing kolomNilai (append to end of existing)
        const aspectToMove = newAspects[0];
        const updatedKolom = [...kelas.kolomNilai, aspectToMove];
        // Remove from newAspects
        const updatedNew = newAspects.slice(1);
        setKelas({ ...kelas, kolomNilai: updatedKolom });
        setNewAspects(updatedNew);
        setActiveAspectId(aspectToMove.id);
      }
    } else {
      const targetIndex = index + 1;
      if (targetIndex < newAspects.length) {
        // Swap within newAspects
        const newAspectsCopy = [...newAspects];
        const temp = newAspectsCopy[index];
        newAspectsCopy[index] = newAspectsCopy[targetIndex];
        newAspectsCopy[targetIndex] = temp;
        setNewAspects(newAspectsCopy);
      }
    }
  };

  const handleAddBlankAspect = () => {
    const newId = 'col-' + Date.now() + '-' + Math.random().toString(36).substr(2, 5);
    const newAspect = { id: newId, nama: "", bobot: "", isGroup: false, subKolom: [] };
    setNewAspects(prev => [...prev, newAspect]);
    setActiveAspectId(newId);
  };

  const handleMoveSubAspect = (subId, direction) => {
    if (!activeAspectId) return;
    const isNew = newAspects.some(a => a.id === activeAspectId);
    const activeAspect = isNew 
      ? newAspects.find(a => a.id === activeAspectId)
      : kelas.kolomNilai.find(c => c.id === activeAspectId);
      
    if (!activeAspect) return;
    const subList = [...(activeAspect.subKolom || [])];
    const index = subList.findIndex(s => s.id === subId);
    if (index === -1) return;

    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= subList.length) return;

    // Swap elements
    const temp = subList[index];
    subList[index] = subList[targetIndex];
    subList[targetIndex] = temp;

    if (isNew) {
      handleNewAspectChange(activeAspect.id, 'subKolom', subList);
    } else {
      const newCols = kelas.kolomNilai.map(c => 
        c.id === activeAspect.id ? { ...c, subKolom: subList } : c
      );
      setKelas({ ...kelas, kolomNilai: newCols });
    }
  };

  const handleToggleGroupType = (col, nextIsGroup) => {
    // Jika centang dihilangkan dan ada sub-komponen di dalamnya
    if (!nextIsGroup && col.subKolom && col.subKolom.length > 0) {
      triggerConfirm(
        `Apakah Anda yakin ingin membongkar kelompok "${col.nama}"?\n\n${col.subKolom.length} sub-komponen di dalamnya akan otomatis dinaikkan menjadi komponen mandiri tingkat teratas agar nilai siswa tidak hilang.`,
        async () => {
          // Hitung pembagian bobot proporsional (integer) agar tidak memicu error tipe data integer di database (PostgreSQL)
          const B = Number(col.bobot) || 0;
          const N = col.subKolom.length;
          let distributedBobots = [];

          if (col.hitungMetode !== "persentase") {
            // Rata-rata: Bagi rata ke bilangan bulat terdekat
            const base = Math.floor(B / N);
            const remainder = B % N;
            distributedBobots = col.subKolom.map((_, idx) => base + (idx < remainder ? 1 : 0));
          } else {
            // Kustom/Persentase: Gunakan Largest Remainder Method
            const w = col.subKolom.map(sub => (Number(sub.bobot) || 0) / 100 * B);
            const f = w.map(val => Math.floor(val));
            const sumF = f.reduce((sum, val) => sum + val, 0);
            const remainder = B - sumF;
            const fracs = w.map((val, idx) => ({ idx, frac: val - f[idx] }));
            fracs.sort((a, b) => b.frac - a.frac);
            for (let i = 0; i < remainder; i++) {
              f[fracs[i % N].idx] += 1;
            }
            distributedBobots = f;
          }

          const promotedCols = col.subKolom.map((sub, idx) => {
            return {
              id: sub.id, // Pertahankan ID sub-komponen asli agar nilainya langsung terpeta otomatis
              nama: `${col.nama} - ${sub.nama || "sub-komponen"}`,
              bobot: distributedBobots[idx],
              isGroup: false,
              subKolom: [],
              hitungMetode: "rata-rata"
            };
          });

          // Ganti kolom kelompok dengan kumpulan kolom pecahan baru
          const updatedCols = [];
          for (const c of kelas.kolomNilai) {
            if (c.id === col.id) {
              updatedCols.push(...promotedCols);
            } else {
              updatedCols.push(c);
            }
          }

          setKelas({ ...kelas, kolomNilai: updatedCols });
          
          // Auto select the first promoted aspect
          if (promotedCols.length > 0) {
            setActiveAspectId(promotedCols[0].id);
          }

          await alertAsync(`💡 Berhasil membongkar kelompok!\nsub-komponen berikut kini menjadi komponen mandiri:\n` + promotedCols.map(p => `- ${p.nama} (${p.bobot}%)`).join("\n"));
        },
        {
          title: "Bongkar Kelompok",
          confirmText: "Ya, Bongkar",
          isDanger: true
        }
      );
      return;
    }

    const newCols = kelas.kolomNilai.map(c => {
      if (c.id === col.id) {
        return {
          ...c,
          isGroup: nextIsGroup,
          subKolom: nextIsGroup ? (c.subKolom || []) : [],
          hitungMetode: nextIsGroup ? (c.hitungMetode || "rata-rata") : "rata-rata"
        };
      }
      return c;
    });
    setKelas({ ...kelas, kolomNilai: newCols });
  };

  const handleOpenDuplicate = async () => {
    setFetchingClasses(true);
    setDuplicateModalOpen(true);
    try {
      const res = await fetch("/api/kelas");
      if (res.ok) {
        const data = await res.json();
        setAvailableClasses(data.filter(c => c.id !== classId));
      } else {
        await alertAsync("Gagal memuat daftar kelas");
      }
    } catch (err) {
      console.error(err);
      await alertAsync("Terjadi kesalahan.");
    } finally {
      setFetchingClasses(false);
    }
  };

  const handleDuplicateFromClass = (sourceClass) => {
    let confirmMsg = `Apakah Anda yakin ingin menyalin komponen dari kelas "${sourceClass.nama}" ke kelas ini?\n\n`;
    confirmMsg += `Ketentuan:\n• Komponen baru dari kelas "${sourceClass.nama}" akan ditambahkan.\n`;
    if (duplicateSyncBobot) {
      confirmMsg += `• Bobot komponen yang sudah ada akan disesuaikan sama persis dengan kelas "${sourceClass.nama}".\n`;
    }
    if (duplicateRemoveMissing) {
      confirmMsg += `• ⚠️ Komponen di kelas ini yang sudah tidak ada di kelas "${sourceClass.nama}" akan DIHAPUS.\n`;
    } else {
      confirmMsg += `• Komponen yang sudah ada di kelas ini tetap dipertahankan.\n`;
    }
    if (duplicateSyncSkema && sourceClass.skemaPenilaian) {
      confirmMsg += `• KKM, rentang predikat (A–D), MaxCap, serta aturan remedial & bonus bintang ikut disalin dari "${sourceClass.nama}".\n`;
    }

    triggerConfirm(
      confirmMsg,
      () => {
        const sourceColMap = new Map();
        (sourceClass.kolomNilai || []).forEach((col, idx) => {
          sourceColMap.set(col.nama.trim().toLowerCase(), { ...col, sourceIndex: idx });
        });

        const currentTargetCols = kelas.kolomNilai || [];
        const updatedExistingCols = [];

        // 1. Periksa komponen yang sudah ada di kelas ini
        currentTargetCols.forEach(targetCol => {
          const trimmedTargetName = targetCol.nama.trim().toLowerCase();
          const matchingSourceCol = sourceColMap.get(trimmedTargetName);

          if (matchingSourceCol) {
            let newBobot = targetCol.bobot;
            let isGroup = targetCol.isGroup;
            let hitungMetode = targetCol.hitungMetode;

            if (duplicateSyncBobot) {
              newBobot = Number(matchingSourceCol.bobot) || 0;
              if (matchingSourceCol.isGroup) {
                isGroup = true;
                hitungMetode = matchingSourceCol.hitungMetode || 'rata-rata';
              }
            }

            let updatedSubKolom = targetCol.subKolom || [];

            if (matchingSourceCol.isGroup && matchingSourceCol.subKolom) {
              const sourceSubMap = new Map();
              matchingSourceCol.subKolom.forEach((sub, sIdx) => {
                sourceSubMap.set(sub.nama.trim().toLowerCase(), { ...sub, sourceIndex: sIdx });
              });

              const currentSubs = [];
              (targetCol.subKolom || []).forEach(targetSub => {
                const trimmedSubName = targetSub.nama.trim().toLowerCase();
                const matchingSourceSub = sourceSubMap.get(trimmedSubName);

                if (matchingSourceSub) {
                  currentSubs.push({
                    ...targetSub,
                    bobot: (duplicateSyncBobot && matchingSourceSub.bobot !== undefined && matchingSourceSub.bobot !== null)
                      ? Number(matchingSourceSub.bobot)
                      : targetSub.bobot
                  });
                } else {
                  if (!duplicateRemoveMissing) {
                    currentSubs.push(targetSub);
                  }
                }
              });

              const existingSubNames = new Set(currentSubs.map(s => s.nama.trim().toLowerCase()));
              matchingSourceCol.subKolom.forEach((sub, i) => {
                if (!existingSubNames.has(sub.nama.trim().toLowerCase())) {
                  currentSubs.push({
                    ...sub,
                    id: `${targetCol.id}-sub-${Date.now()}-${i}-${Math.random().toString(36).substr(2, 4)}`,
                    bobot: sub.bobot !== undefined && sub.bobot !== null ? Number(sub.bobot) : null
                  });
                }
              });

              currentSubs.sort((a, b) => {
                const aSubName = a.nama.trim().toLowerCase();
                const bSubName = b.nama.trim().toLowerCase();
                const aMatch = sourceSubMap.get(aSubName);
                const bMatch = sourceSubMap.get(bSubName);
                if (aMatch && bMatch) return aMatch.sourceIndex - bMatch.sourceIndex;
                if (aMatch) return -1;
                if (bMatch) return 1;
                return 0;
              });

              updatedSubKolom = currentSubs;
            }

            updatedExistingCols.push({
              ...targetCol,
              bobot: newBobot,
              isGroup,
              hitungMetode,
              subKolom: updatedSubKolom
            });
          } else {
            if (!duplicateRemoveMissing) {
              updatedExistingCols.push(targetCol);
            }
          }
        });

        // 2. Tambahkan komponen dari sourceClass yang belum ada di kelas ini
        const existingTargetNames = new Set(currentTargetCols.map(c => c.nama.trim().toLowerCase()));
        const aspectsToAdd = [];
        (sourceClass.kolomNilai || []).forEach(col => {
          if (!existingTargetNames.has(col.nama.trim().toLowerCase())) {
            const newColId = 'col-' + Date.now() + '-' + Math.random().toString(36).substr(2, 5);
            aspectsToAdd.push({
              ...col,
              id: newColId,
              bobot: Number(col.bobot) || 0,
              subKolom: col.subKolom ? col.subKolom.map((sub, i) => ({
                ...sub,
                id: `${newColId}-sub-${Date.now()}-${i}-${Math.random().toString(36).substr(2, 4)}`,
                bobot: sub.bobot !== undefined && sub.bobot !== null ? Number(sub.bobot) : null
              })) : []
            });
          }
        });

        const updatedCols = [...updatedExistingCols, ...aspectsToAdd];

        // 3. Urutkan sesuai urutan kelas asal
        const sourceOrderMap = new Map();
        (sourceClass.kolomNilai || []).forEach((col, idx) => {
          sourceOrderMap.set(col.nama.trim().toLowerCase(), idx);
        });

        const originalTargetOrderMap = new Map();
        currentTargetCols.forEach((col, idx) => {
          originalTargetOrderMap.set(col.id, idx);
        });

        updatedCols.sort((a, b) => {
          const aName = a.nama.trim().toLowerCase();
          const bName = b.nama.trim().toLowerCase();
          const aInSource = sourceOrderMap.has(aName);
          const bInSource = sourceOrderMap.has(bName);

          if (aInSource && bInSource) {
            return sourceOrderMap.get(aName) - sourceOrderMap.get(bName);
          }
          if (aInSource) return -1;
          if (bInSource) return 1;

          const aOrigIdx = originalTargetOrderMap.has(a.id) ? originalTargetOrderMap.get(a.id) : 999999;
          const bOrigIdx = originalTargetOrderMap.has(b.id) ? originalTargetOrderMap.get(b.id) : 999999;
          return aOrigIdx - bOrigIdx;
        });

        let nextSkemaPenilaian = kelas.skemaPenilaian;
        if (duplicateSyncSkema && sourceClass.skemaPenilaian) {
          const srcSkema = sourceClass.skemaPenilaian;
          const syncedSkemaFields = {};
          SYNCABLE_SKEMA_KEYS.forEach((key) => {
            if (srcSkema[key] !== undefined) {
              syncedSkemaFields[key] = srcSkema[key];
            }
          });
          nextSkemaPenilaian = {
            ...(kelas.skemaPenilaian || {}),
            ...syncedSkemaFields
          };
          if (srcSkema.A !== undefined) setGradeA(srcSkema.A ?? 85);
          if (srcSkema.B !== undefined) setGradeB(srcSkema.B ?? 75);
          if (srcSkema.C !== undefined) setGradeC(srcSkema.C ?? 65);
          if (srcSkema.D !== undefined) setGradeD(srcSkema.D ?? 50);
          if (srcSkema.kkm !== undefined) setKkm(srcSkema.kkm ?? "");
          if (srcSkema.maxCap !== undefined) setMaxCap(Number(srcSkema.maxCap));
          if (srcSkema.statusA !== undefined) setStatusA(srcSkema.statusA ?? 'A');
          if (srcSkema.statusB !== undefined) setStatusB(srcSkema.statusB ?? 'B');
          if (srcSkema.statusC !== undefined) setStatusC(srcSkema.statusC ?? 'C');
          if (srcSkema.statusD !== undefined) setStatusD(srcSkema.statusD ?? 'D');
        }

        setKelas({ ...kelas, kolomNilai: updatedCols, skemaPenilaian: nextSkemaPenilaian });
        setNewAspects([]);
        if (aspectsToAdd.length > 0) {
          setActiveAspectId(aspectsToAdd[0].id);
        }

        setDuplicateModalOpen(false);

        triggerAlert(
          `Berhasil menyalin komponen dari "${sourceClass.nama}"!${duplicateSyncBobot ? " Bobot komponen telah disesuaikan." : ""}${duplicateRemoveMissing ? " Komponen yang tidak ada telah dibersihkan." : ""}${duplicateSyncSkema && sourceClass.skemaPenilaian ? " KKM, predikat (A–D), MaxCap, serta aturan remedial & bonus bintang ikut disalin." : ""}`,
          null,
          { title: "📋 SALIN KOMPONEN SELESAI" }
        );
      },
      {
        title: "📋 SALIN ASPEK DARI KELAS LAIN",
        confirmText: "Ya, Salin & Sesuaikan",
        cancelText: "Batal"
      }
    );
  };

  const handleOpenApplyToOther = async () => {
    setFetchingClasses(true);
    setApplySelectedClassIds([]);
    setApplySearchQuery("");
    setApplyToOtherModalOpen(true);
    try {
      const res = await fetch("/api/kelas");
      if (res.ok) {
        const data = await res.json();
        setAvailableClasses(data.filter(c => c.id !== classId));
      } else {
        await alertAsync("Gagal memuat daftar kelas");
      }
    } catch (err) {
      console.error(err);
      await alertAsync("Terjadi kesalahan.");
    } finally {
      setFetchingClasses(false);
    }
  };

  const handleApplyToOtherClasses = async () => {
    if (applySelectedClassIds.length === 0) {
      await alertAsync("Silakan pilih minimal 1 kelas tujuan.");
      return;
    }

    if (!kelas?.kolomNilai || kelas.kolomNilai.length === 0) {
      await alertAsync("Kelas ini belum memiliki komponen nilai untuk diterapkan ke kelas lain.");
      return;
    }

    const selectedTargetClasses = availableClasses.filter(c => applySelectedClassIds.includes(c.id));
    const targetNames = selectedTargetClasses.map(c => c.nama).join(", ");

    const confirmationMsg = applyMode === "replace"
      ? `⚠️ PERINGATAN: Apakah Anda yakin ingin menggantikan seluruh struktur komponen penilaian di ${applySelectedClassIds.length} kelas berikut dengan konfigurasi kelas "${kelas.nama}"?\n\n- ${targetNames}\n\n*Komponen dengan nama sama akan mempertahankan nilai siswa yang sudah ada; komponen lama yang tidak ada di kelas ini akan dihapus, dan KKM/predikat/MaxCap/aturan remedial & bonus ikut diselaraskan.`
      : (() => {
          let msg = `Apakah Anda yakin ingin menerapkan komponen dari kelas "${kelas.nama}" ke ${applySelectedClassIds.length} kelas berikut?\n\n- ${targetNames}\n\nKetentuan penerapan:\n• Komponen baru dari kelas "${kelas.nama}" akan ditambahkan ke kelas tujuan.\n`;
          if (applySyncBobot) {
            msg += `• Bobot komponen yang sudah ada akan disesuaikan sama persis dengan kelas "${kelas.nama}".\n`;
          } else {
            msg += `• Bobot komponen yang sudah ada tetap dipertahankan.\n`;
          }
          if (applyRemoveMissing) {
            msg += `• ⚠️ Komponen di kelas tujuan yang sudah tidak ada di kelas "${kelas.nama}" akan DIHAPUS.\n`;
          } else {
            msg += `• Komponen yang sudah ada di kelas tujuan tetap dipertahankan.\n`;
          }
          msg += `• KKM, rentang predikat (A–D), MaxCap, serta aturan remedial & bonus bintang ikut diselaraskan.\n`;
          return msg;
        })();

    triggerConfirm(
      confirmationMsg,
      async () => {
        setIsApplyingToOther(true);
        let successCount = 0;
        let failCount = 0;

        try {
          // Komponen yang akan diterapkan berasal dari kelas.kolomNilai aktif saat ini
          const currentAspects = kelas.kolomNilai;

          for (const targetClass of selectedTargetClasses) {
            try {
              // Ambil data detail kelas target terbaru
              const resTarget = await fetch(`/api/kelas/${targetClass.id}`);
              if (!resTarget.ok) throw new Error("Gagal mengambil data kelas target");
              const fullTargetClass = await resTarget.json();

              let updatedKolomNilai = [];

              if (applyMode === "replace") {
                // Gantikan seluruhnya: pertahankan ID komponen/sub-komponen yang namanya cocok agar nilai siswa tidak terhapus
                const targetByName = new Map();
                (fullTargetClass.kolomNilai || []).forEach(tc => {
                  targetByName.set(tc.nama.trim().toLowerCase(), tc);
                });

                updatedKolomNilai = currentAspects.map((col, i) => {
                  const matchedCol = targetByName.get(col.nama.trim().toLowerCase());
                  const resolvedColId = matchedCol ? matchedCol.id : ('col-' + Date.now() + '-' + i + '-' + Math.random().toString(36).substr(2, 5));
                  const targetSubByName = new Map();
                  if (matchedCol && Array.isArray(matchedCol.subKolom)) {
                    matchedCol.subKolom.forEach(ts => {
                      targetSubByName.set(ts.nama.trim().toLowerCase(), ts);
                    });
                  }
                  return {
                    ...col,
                    id: resolvedColId,
                    bobot: Number(col.bobot) || 0,
                    subKolom: col.subKolom ? col.subKolom.map((sub, j) => {
                      const matchedSub = targetSubByName.get(sub.nama.trim().toLowerCase());
                      return {
                        ...sub,
                        id: matchedSub ? matchedSub.id : `${resolvedColId}-sub-${Date.now()}-${j}-${Math.random().toString(36).substr(2, 4)}`,
                        bobot: sub.bobot !== undefined && sub.bobot !== null ? Number(sub.bobot) : null
                      };
                    }) : []
                  };
                });
              } else {
                // Gabungkan komponen dengan penyesuaian bobot & opsi pembersihan
                const sourceColMap = new Map();
                currentAspects.forEach((col, idx) => {
                  sourceColMap.set(col.nama.trim().toLowerCase(), { ...col, sourceIndex: idx });
                });

                const currentTargetCols = fullTargetClass.kolomNilai || [];
                const updatedExistingCols = [];

                // 1. Periksa komponen yang sudah ada di kelas tujuan
                currentTargetCols.forEach(targetCol => {
                  const trimmedTargetName = targetCol.nama.trim().toLowerCase();
                  const matchingSourceCol = sourceColMap.get(trimmedTargetName);

                  if (matchingSourceCol) {
                    let newBobot = targetCol.bobot;
                    let isGroup = targetCol.isGroup;
                    let hitungMetode = targetCol.hitungMetode;

                    if (applySyncBobot) {
                      newBobot = Number(matchingSourceCol.bobot) || 0;
                      if (matchingSourceCol.isGroup) {
                        isGroup = true;
                        hitungMetode = matchingSourceCol.hitungMetode || 'rata-rata';
                      }
                    }

                    let updatedSubKolom = targetCol.subKolom || [];

                    if (matchingSourceCol.isGroup && matchingSourceCol.subKolom) {
                      const sourceSubMap = new Map();
                      matchingSourceCol.subKolom.forEach((sub, sIdx) => {
                        sourceSubMap.set(sub.nama.trim().toLowerCase(), { ...sub, sourceIndex: sIdx });
                      });

                      const currentSubs = [];
                      (targetCol.subKolom || []).forEach(targetSub => {
                        const trimmedSubName = targetSub.nama.trim().toLowerCase();
                        const matchingSourceSub = sourceSubMap.get(trimmedSubName);

                        if (matchingSourceSub) {
                          currentSubs.push({
                            ...targetSub,
                            bobot: applySyncBobot && matchingSourceSub.bobot !== undefined && matchingSourceSub.bobot !== null
                              ? Number(matchingSourceSub.bobot)
                              : targetSub.bobot
                          });
                        } else {
                          if (!applyRemoveMissing) {
                            currentSubs.push(targetSub);
                          }
                        }
                      });

                      const existingTargetSubNames = new Set((targetCol.subKolom || []).map(s => s.nama.trim().toLowerCase()));
                      matchingSourceCol.subKolom.forEach((sub, i) => {
                        if (!existingTargetSubNames.has(sub.nama.trim().toLowerCase())) {
                          currentSubs.push({
                            ...sub,
                            id: `${targetCol.id}-sub-${Date.now()}-${i}-${Math.random().toString(36).substr(2, 4)}`,
                            bobot: sub.bobot !== undefined && sub.bobot !== null ? Number(sub.bobot) : null
                          });
                        }
                      });

                      currentSubs.sort((a, b) => {
                        const aSubName = a.nama.trim().toLowerCase();
                        const bSubName = b.nama.trim().toLowerCase();
                        const aMatch = sourceSubMap.get(aSubName);
                        const bMatch = sourceSubMap.get(bSubName);
                        if (aMatch && bMatch) return aMatch.sourceIndex - bMatch.sourceIndex;
                        if (aMatch) return -1;
                        if (bMatch) return 1;
                        return 0;
                      });

                      updatedSubKolom = currentSubs;
                    }

                    updatedExistingCols.push({
                      ...targetCol,
                      bobot: newBobot,
                      isGroup,
                      hitungMetode,
                      subKolom: updatedSubKolom
                    });
                  } else {
                    if (!applyRemoveMissing) {
                      updatedExistingCols.push(targetCol);
                    }
                  }
                });

                // 2. Tambahkan komponen dari kelas asal yang belum ada di kelas tujuan
                const existingTargetNames = new Set(currentTargetCols.map(c => c.nama.trim().toLowerCase()));
                const aspectsToAdd = [];
                currentAspects.forEach((col, idx) => {
                  if (!existingTargetNames.has(col.nama.trim().toLowerCase())) {
                    const newColId = 'col-' + Date.now() + '-' + idx + '-' + Math.random().toString(36).substr(2, 5);
                    aspectsToAdd.push({
                      ...col,
                      id: newColId,
                      bobot: Number(col.bobot) || 0,
                      subKolom: col.subKolom ? col.subKolom.map((sub, i) => ({
                        ...sub,
                        id: `${newColId}-sub-${Date.now()}-${i}-${Math.random().toString(36).substr(2, 4)}`,
                        bobot: sub.bobot !== undefined && sub.bobot !== null ? Number(sub.bobot) : null
                      })) : []
                    });
                  }
                });

                updatedKolomNilai = [...updatedExistingCols, ...aspectsToAdd];

                // 3. Urutkan komponen sesuai urutan kelas asal
                const originalTargetOrderMap = new Map();
                currentTargetCols.forEach((col, idx) => {
                  originalTargetOrderMap.set(col.id, idx);
                });

                const sourceOrderMap = new Map();
                currentAspects.forEach((col, idx) => {
                  sourceOrderMap.set(col.nama.trim().toLowerCase(), idx);
                });

                updatedKolomNilai.sort((a, b) => {
                  const aName = a.nama.trim().toLowerCase();
                  const bName = b.nama.trim().toLowerCase();
                  const aInSource = sourceOrderMap.has(aName);
                  const bInSource = sourceOrderMap.has(bName);

                  if (aInSource && bInSource) {
                    return sourceOrderMap.get(aName) - sourceOrderMap.get(bName);
                  }
                  if (aInSource) return -1;
                  if (bInSource) return 1;

                  const aOrigIdx = originalTargetOrderMap.has(a.id) ? originalTargetOrderMap.get(a.id) : 999999;
                  const bOrigIdx = originalTargetOrderMap.has(b.id) ? originalTargetOrderMap.get(b.id) : 999999;
                  return aOrigIdx - bOrigIdx;
                });
              }
              
              // Kirim update ke API kelas target (selaraskan KKM, predikat, MaxCap, remedial, dan bonus secara utuh)
              const skemaToSync = {};
              if (kelas.skemaPenilaian) {
                SYNCABLE_SKEMA_KEYS.forEach((key) => {
                  if (kelas.skemaPenilaian[key] !== undefined) {
                    skemaToSync[key] = kelas.skemaPenilaian[key];
                  }
                });
              }
              const resPatch = await fetch(`/api/kelas/${targetClass.id}/kolom`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  kolomNilai: updatedKolomNilai,
                  skemaPenilaian: {
                    ...(fullTargetClass.skemaPenilaian || {}),
                    ...skemaToSync
                  }
                }),
              });

              if (resPatch.ok) {
                successCount++;
              } else {
                failCount++;
              }
            } catch (errTarget) {
              console.error(`Error applying to class ${targetClass.nama}:`, errTarget);
              failCount++;
            }
          }

          setApplyToOtherModalOpen(false);
          setApplySelectedClassIds([]);

          setTimeout(() => {
            triggerAlert(
              `Berhasil menerapkan komponen & bobot penilaian ke ${successCount} kelas!${failCount > 0 ? ` (${failCount} kelas gagal)` : ''}`,
              null,
              { title: "🚀 TERAPKAN ASPEK SELESAI" }
            );
          }, 300);

        } catch (err) {
          console.error("Apply to other classes error:", err);
          await alertAsync("Terjadi kesalahan saat menerapkan komponen ke kelas lain.");
        } finally {
          setIsApplyingToOther(false);
        }
      },
      {
        title: "📤 TERAPKAN ASPEK KE KELAS LAIN",
        confirmText: "Ya, Terapkan",
        cancelText: "Batal"
      }
    );
  };

  const handleDeleteKolom = (colId, colName) => {
    const hasData = kelas.siswa.some(s => s.nilai && s.nilai[colId] !== undefined && s.nilai[colId] !== null && s.nilai[colId] !== "");
    
    const executeDelete = () => {
      // Remove locally
      const updated = kelas.kolomNilai.filter(c => c.id !== colId);
      setKelas({ ...kelas, kolomNilai: updated });
      
      // Add to deletion queue if it is an existing column from DB
      const isExisting = initialKolomNilai.some(c => c.id === colId);
      if (isExisting) {
        setDeletedKolomIds(prev => {
          if (!prev.includes(colId)) return [...prev, colId];
          return prev;
        });
      }

      // Auto select another aspect if we deleted the active one
      if (activeAspectId === colId) {
        if (updated.length > 0) {
          setActiveAspectId(updated[0].id);
        } else if (newAspects.length > 0) {
          setActiveAspectId(newAspects[0].id);
        } else {
          setActiveAspectId(null);
        }
      }
    };

    if (hasData) {
      triggerConfirm(
        `Komponen "${colName}" sudah memiliki data nilai siswa!\n\nJika dihapus, nilai siswa di komponen ini akan dihapus secara permanen saat Anda menekan Simpan.\n\nApakah Anda yakin ingin menghapus secara visual dari daftar?`,
        executeDelete,
        {
          title: "⚠️ PERINGATAN!",
          confirmText: "Ya, Hapus",
          isDanger: true
        }
      );
    } else {
      triggerConfirm(
        `Apakah Anda yakin ingin menghapus komponen "${colName}"?`,
        executeDelete,
        {
          title: "Hapus Aspek",
          confirmText: "Ya, Hapus",
          isDanger: true
        }
      );
    }
  };

  // Save grade range and KKM configuration
  const handleSaveRange = async () => {
    // Validate grade ordering
    if (gradeA < gradeB || gradeB < gradeC || gradeC < gradeD) {
      await alertAsync('Pastikan nilai A ≥ B ≥ C ≥ D.');
      return;
    }
    try {
      const payload = {
        skemaPenilaian: {
          ...(kelas?.skemaPenilaian || {}),
          A: gradeA,
          B: gradeB,
          C: gradeC,
          D: gradeD,
          kkm: kkm,
          statusA: statusA.trim() || 'A',
          statusB: statusB.trim() || 'B',
          statusC: statusC.trim() || 'C',
          statusD: statusD.trim() || 'D',
        },
      };
      const response = await fetch(`/api/kelas/${classId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Gagal menyimpan skema penilaian');
      }
      await alertAsync('Skema penilaian berhasil disimpan!');
      setRangeModalOpen(false);
      fetchClassDetail();
    } catch (err) {
      console.error(err);
      await alertAsync(err.message || 'Terjadi kesalahan saat menyimpan skema penilaian.');
    }
  };


  // === BATCH UPDATE BOBOT PERSENTASE ===
  const handleBobotChange = (colId, value) => {
    // Simpan sebagai string mentah agar field bisa dikosongkan tanpa otomatis jadi 0
    const updatedKolom = kelas.kolomNilai.map(col => {
      if (col.id === colId) {
        return { ...col, bobot: value === "" ? "" : value };
      }
      return col;
    });
    setKelas({ ...kelas, kolomNilai: updatedKolom });
  };

  const handleColumnNameChange = (colId, value) => {
    const updatedKolom = kelas.kolomNilai.map(col => {
      if (col.id === colId) {
        return { ...col, nama: value };
      }
      return col;
    });
    setKelas({ ...kelas, kolomNilai: updatedKolom });
  };

  const handleIsPresensiChange = (colId, value) => {
    const updatedKolom = kelas.kolomNilai.map(col => {
      if (col.id === colId) {
        return { ...col, isPresensi: value };
      }
      // Pastikan hanya 1 komponen yang aktif presensinya
      if (value === true) {
        return { ...col, isPresensi: false };
      }
      return col;
    });
    setKelas({ ...kelas, kolomNilai: updatedKolom });
  };

  const toggleAspectVisibility = (colId) => {
    const currentHidden = kelas.skemaPenilaian?.hiddenAspek || [];
    let newHidden;
    if (currentHidden.includes(colId)) {
      newHidden = currentHidden.filter(id => id !== colId);
    } else {
      newHidden = [...currentHidden, colId];
    }
    setKelas({
      ...kelas,
      skemaPenilaian: {
        ...(kelas.skemaPenilaian || {}),
        hiddenAspek: newHidden
      }
    });
  };

  const saveAllBobot = async () => {
    if (handleLockedAction()) return;
    // Validasi bobot kelompok sub-komponen kustom
    for (const col of kelas.kolomNilai) {
      if (col.isGroup && col.hitungMetode === "persentase") {
        const sum = (col.subKolom || []).reduce((s, sub) => s + (Number(sub.bobot) || 0), 0);
        if (sum !== 100) {
          await alertAsync(`⚠️ Gagal menyimpan: Komponen kelompok "${col.nama}" menggunakan Bobot Kustom, tetapi total bobot sub-komponennya saat ini adalah ${sum}% (harus pas 100%).`);
          return;
        }
        // Pastikan tidak ada nama sub-komponen yang kosong
        if ((col.subKolom || []).some(sub => sub.nama.trim() === "")) {
          await alertAsync(`⚠️ Gagal menyimpan: Terdapat nama sub-komponen yang kosong pada kelompok "${col.nama}".`);
          return;
        }
      }
    }

    const validNewAspects = newAspects.filter(a => a.nama.trim() !== "");
    for (const aspect of validNewAspects) {
      if (aspect.isGroup && aspect.hitungMetode === "persentase") {
        const sum = (aspect.subKolom || []).reduce((s, sub) => s + (Number(sub.bobot) || 0), 0);
        if (sum !== 100) {
          await alertAsync(`⚠️ Gagal menyimpan: Komponen kelompok baru "${aspect.nama}" menggunakan Bobot Kustom, tetapi total bobot sub-komponennya saat ini adalah ${sum}% (harus pas 100%).`);
          return;
        }
        if ((aspect.subKolom || []).some(sub => sub.nama.trim() === "")) {
          await alertAsync(`⚠️ Gagal menyimpan: Terdapat nama sub-komponen yang kosong pada kelompok baru "${aspect.nama}".`);
          return;
        }
      }
    }

    if (totalBobot > 100) {
      await alertAsync(`⚠️ Total bobot persentase saat ini adalah ${totalBobot}%, melebihi 100%. Kurangi bobot komponen yang ada agar totalnya tidak melebihi 100% sebelum menyimpan.`);
      return;
    }

    // Safety check for data loss
    const changedToGroup = [];
    const changedToSingle = [];
    const deletedSubAspects = [];
    const deletedColumnsWithValues = [];

    // Detect deleted columns with values
    for (const colId of deletedKolomIds) {
      const initial = initialKolomNilai.find(c => c.id === colId);
      if (initial) {
        const hasData = kelas.siswa.some(s => s.nilai && s.nilai[colId] !== undefined && s.nilai[colId] !== null && s.nilai[colId] !== "");
        if (hasData) {
          deletedColumnsWithValues.push(initial.nama);
        }
      }
    }

    for (const col of kelas.kolomNilai) {
      const initial = initialKolomNilai.find(c => c.id === col.id);
      if (initial) {
        // 1. Single -> Group
        if (!initial.isGroup && col.isGroup) {
          const hasData = kelas.siswa.some(s => s.nilai && s.nilai[col.id] !== undefined && s.nilai[col.id] !== null && s.nilai[col.id] !== "");
          if (hasData) {
            changedToGroup.push(col.nama);
          }
        }
        // 2. Group -> Single
        if (initial.isGroup && !col.isGroup) {
          const subIds = (initial.subKolom || []).map(s => s.id);
          const hasData = kelas.siswa.some(s => s.nilai && subIds.some(sid => s.nilai[sid] !== undefined && s.nilai[sid] !== null && s.nilai[sid] !== ""));
          if (hasData) {
            changedToSingle.push(col.nama);
          }
        }
        // 3. Deleted Sub-columns inside group
        if (initial.isGroup && col.isGroup) {
          for (const initialSub of (initial.subKolom || [])) {
            const stillExists = (col.subKolom || []).some(s => s.id === initialSub.id);
            if (!stillExists) {
              const hasData = kelas.siswa.some(s => s.nilai && s.nilai[initialSub.id] !== undefined && s.nilai[initialSub.id] !== null && s.nilai[initialSub.id] !== "");
              if (hasData) {
                deletedSubAspects.push(`sub-komponen "${initialSub.nama}" di kelompok "${col.nama}"`);
              }
            }
          }
        }
      }
    }

    if (changedToGroup.length > 0 || changedToSingle.length > 0 || deletedSubAspects.length > 0 || deletedColumnsWithValues.length > 0) {
      let warningMessage = "⚠️ PERINGATAN KESELAMATAN DATA NILAI!\n\n" +
        "Sistem mendeteksi adanya perubahan struktur komponen yang berpotensi menghilangkan nilai siswa yang sudah diisi:\n\n";

      if (deletedColumnsWithValues.length > 0) {
        warningMessage += `• Komponen berikut telah dihapus secara permanen: \n  - ${deletedColumnsWithValues.join("\n  - ")}\n` +
          "  (Seluruh nilai siswa di komponen ini akan dihapus secara permanen!)\n\n";
      }

      if (changedToGroup.length > 0) {
        warningMessage += `• Komponen tunggal berikut diubah menjadi kelompok: ${changedToGroup.join(", ")}\n` +
          "  (Nilai mandiri saat ini tidak akan terbaca karena nilai harus diisi ulang pada sub-komponen yang baru)\n\n";
      }

      if (changedToSingle.length > 0) {
        warningMessage += `• Komponen kelompok berikut diubah menjadi tunggal: ${changedToSingle.join(", ")}\n` +
          "  (Seluruh sub-komponen beserta nilainya di dalamnya akan dihapus secara permanen!)\n\n";
      }

      if (deletedSubAspects.length > 0) {
        warningMessage += `• sub-komponen berikut telah dihapus: \n  - ${deletedSubAspects.join("\n  - ")}\n` +
          "  (Seluruh nilai siswa di sub-komponen tersebut akan dihapus secara permanen!)\n\n";
      }

      warningMessage += "Apakah Anda yakin ingin melanjutkan dan menyimpan perubahan ini?";
      
      triggerConfirm(warningMessage, () => {
        doSaveBobot();
      }, { title: "Konfirmasi Perubahan Data", confirmText: "Ya, Simpan", cancelText: "Batal", isDanger: true });
      return;
    }

    doSaveBobot();

    async function doSaveBobot() {
      setIsSavingBobot(true);
      try {
        // Dapatkan daftar komponen akhir (komponen lama yang tidak dihapus + komponen baru yang valid)
        const existingRemainingCols = kelas.kolomNilai.filter(col => !deletedKolomIds.includes(col.id));
        const validNewAspects = newAspects.filter(a => a.nama.trim() !== "");
        
        const updatedKolomNilai = [...existingRemainingCols, ...validNewAspects];
        const kolomToSave = updatedKolomNilai.map(col => ({ ...col, bobot: Number(col.bobot) || 0 }));

        // Konfigurasi TP baru & bersihkan TP dari komponen yang dihapus
        let updatedTpConfig = { ...(kelas.skemaPenilaian?.tpConfig || {}) };
        const idsToDelete = deletedKolomIds || [];
        idsToDelete.forEach(id => {
          delete updatedTpConfig[id];
          const oldCol = kelas.kolomNilai.find(c => c.id === id);
          if (oldCol && oldCol.isGroup && oldCol.subKolom) {
            oldCol.subKolom.forEach(sub => {
              delete updatedTpConfig[sub.id];
            });
          }
        });

        // Tambahkan TP komponen & sub-komponen baru
        for (const aspect of validNewAspects) {
          if (aspect.tp) {
            updatedTpConfig[aspect.id] = aspect.tp;
          }
          if (aspect.isGroup && aspect.subKolom) {
            aspect.subKolom.forEach(sub => {
              if (sub.tp) {
                updatedTpConfig[sub.id] = sub.tp;
              }
            });
          }
        }

        // Validasi urutan KKM sebelum menyimpan
        if (gradeA < gradeB || gradeB < gradeC || gradeC < gradeD) {
          triggerAlert('Gagal menyimpan: Pastikan urutan nilai KKM adalah A ≥ B ≥ C ≥ D.', null, { title: "Kesalahan Input", isDanger: true });
          setIsSavingBobot(false);
          return;
        }

        const parsedMaxCap = maxCap === "" ? 100 : Number(maxCap);
        if (isNaN(parsedMaxCap) || parsedMaxCap < 50 || parsedMaxCap > 100) {
          triggerAlert('Gagal menyimpan: Batas Nilai Akhir (MaxCap) harus di antara 50 sampai 100.', null, { title: "Kesalahan Input", isDanger: true });
          setIsSavingBobot(false);
          return;
        }

        const prevKkm = kelas.skemaPenilaian?.kkm ?? "";
        const prevMaxCap = Number(kelas.skemaPenilaian?.maxCap ?? 100);
        const kkmChanged = Number(kkm === "" ? 75 : kkm) !== Number(prevKkm === "" ? 75 : prevKkm);
        const maxCapChanged = parsedMaxCap !== prevMaxCap;
        const nextSkemaForBobot = {
          ...(kelas.skemaPenilaian || {}),
          A: gradeA,
          B: gradeB,
          C: gradeC,
          D: gradeD,
          kkm: kkm,
          maxCap: parsedMaxCap,
          statusA: statusA.trim() || 'A',
          statusB: statusB.trim() || 'B',
          statusC: statusC.trim() || 'C',
          statusD: statusD.trim() || 'D',
          tpConfig: updatedTpConfig
        };
        const currentSiswaSnapshot = kelas?.siswa || [];

        // Kirim satu permintaan PATCH untuk melakukan semua perubahan (tambah, hapus, update) secara sekaligus di database
        const response = await fetch(`/api/kelas/${classId}/kolom`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ 
            kolomNilai: kolomToSave,
            skemaPenilaian: nextSkemaForBobot
          }),
        });

        if (!response.ok) {
          const data = await response.json();
          throw new Error(data.error || "Gagal memperbarui bobot.");
        }

        setDeletedKolomIds([]);
        setNewAspects([{ id: Date.now(), nama: "", bobot: "", isGroup: false, subKolom: [] }]); // Reset form tambah
        setKolomModalOpen(false); // Close modal on success
        await fetchClassDetail();

        if (kkmChanged || maxCapChanged) {
          const nextAssessmentIds = [];
          kolomToSave.forEach(c => {
            if (c.isPresensi) return;
            if (c.isGroup && c.subKolom?.length > 0) {
              c.subKolom.forEach(sub => nextAssessmentIds.push(sub.id));
            } else {
              nextAssessmentIds.push(c.id);
            }
          });
          const reasonLabel = kkmChanged && maxCapChanged ? "KKM & MaxCap" : kkmChanged ? "KKM" : "MaxCap";
          promptRecalculateRemedialIfNeeded(nextSkemaForBobot, reasonLabel, nextAssessmentIds, currentSiswaSnapshot);
        } else {
          showSuccess("Komponen & bobot nilai berhasil disimpan!");
        }
      } catch (err) {
        triggerAlert(err.message || "Gagal menyimpan.", null, { title: "Gagal", isDanger: true });
      } finally {
        setIsSavingBobot(false);
      }
    }
  };
  // === HELPER UNTUK MENCEGAH AKSI SAAT TERKUNCI ===
  const handleLockedAction = () => {
    if (kelas?.archived) {
      triggerConfirm("Kelas ini sudah diarsipkan. Anda tidak dapat mengubah datanya.", null, { title: "Akses Ditolak", confirmText: "Tutup", isAlert: true });
      return true;
    }
    if (isLocked) {
      triggerConfirm(
        guruProfile?.lock_message || "Masa aktif premium/trial Anda telah habis. Silakan perpanjang lisensi Anda untuk mengedit data ini.",
        () => router.push('/guru/masa-aktif'),
        {
          title: "⚠️ Akses Terkunci",
          cancelText: "Tutup",
          confirmText: "🚀 Perpanjang Sekarang",
        }
      );
      return true;
    }
    return false;
  };

  // === JURNAL MENGAJAR 1-KLIK (TERHUBUNG PRESENSI) ===
  const getLocalIsoDate = () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  };

  const handlePatchPertemuan = async (pertemuanId, patch) => {
    if (handleLockedAction()) return false;
    const run = async () => {
      const prevSkema = skemaRef.current || kelas?.skemaPenilaian || {};
      const prevList = Array.isArray(prevSkema.pertemuan) ? prevSkema.pertemuan : [];
      const nextList = prevList.map((p) =>
        String(p.id) === String(pertemuanId) ? { ...p, ...patch } : p
      );
      const updatedSkema = { ...prevSkema, pertemuan: nextList };
      skemaRef.current = updatedSkema;
      setKelas((prev) =>
        prev ? { ...prev, skemaPenilaian: updatedSkema } : prev
      );

      try {
        const res = await fetch(`/api/kelas/${kelas.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ skemaPenilaian: updatedSkema }),
        });
        if (!res.ok) throw new Error("Gagal menyimpan jurnal");
        return true;
      } catch (err) {
        console.error("Error patching pertemuan", err);
        skemaRef.current = prevSkema;
        setKelas((prev) =>
          prev ? { ...prev, skemaPenilaian: prevSkema } : prev
        );
        return false;
      }
    };

    const resultPromise = pertemuanQueueRef.current.then(run, run);
    pertemuanQueueRef.current = resultPromise.catch(() => {});
    return resultPromise;
  };

  const handleQuickAddPertemuanToday = async () => {
    if (handleLockedAction()) return null;
    const run = async () => {
      const prevSkema = skemaRef.current || kelas?.skemaPenilaian || {};
      const prevList = Array.isArray(prevSkema.pertemuan) ? prevSkema.pertemuan : [];
      const newPertemuanId = Date.now().toString();
      const newPertemuan = {
        id: newPertemuanId,
        nama: `Pert. ${prevList.length + 1}`,
        tanggal: getLocalIsoDate(),
        materi: "",
        kegiatan: "",
        statusJurnal: "",
      };
      const updatedSkema = {
        ...prevSkema,
        pertemuan: [...prevList, newPertemuan],
      };

      try {
        const res = await fetch(`/api/kelas/${kelas.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ skemaPenilaian: updatedSkema }),
        });
        if (!res.ok) return null;
        skemaRef.current = updatedSkema;
        setKelas((prev) =>
          prev ? { ...prev, skemaPenilaian: updatedSkema } : prev
        );
        setUnlockedPertemuanIds((prev) =>
          prev.includes(newPertemuanId) ? prev : [...prev, newPertemuanId]
        );
        return newPertemuan;
      } catch (err) {
        console.error("Error quick-adding pertemuan", err);
        return null;
      }
    };

    const resultPromise = pertemuanQueueRef.current.then(run, run);
    pertemuanQueueRef.current = resultPromise.catch(() => {});
    return resultPromise;
  };

  const handleGoToAttendanceFromJurnal = (pertemuan) => {
    setAgendaModalOpen(false);
    setActiveTab("presensi");
    setUnlockedPertemuanIds((prev) =>
      prev.includes(pertemuan.id) ? prev : [...prev, pertemuan.id]
    );
    setFocusColumn({
      type: "presensi",
      id: pertemuan.id,
      nama: pertemuan.nama,
      kegiatan: pertemuan.kegiatan || pertemuan.keterangan || "",
    });
  };

  // === SPREADSHEET AUTO SAVE ON BLUR & DEBOUNCE (5 DETIK) ===
  const handleGradeChange = (studentNisn, colId, rawVal) => {
    let val = rawVal;
    if (val !== "") {
      val = val.replace(/[^0-9]/g, '');
      if (val !== "") {
        const num = parseInt(val, 10);
        // Hanya izinkan 3 digit jika hasilnya tepat 100; selain itu batasi 2 digit
        if (num > 100) val = val.slice(0, 2);
        else val = num.toString();
      }
    }
    const key = `${studentNisn}-${colId}`;
    setTemporaryScores(prev => ({ ...prev, [key]: val }));

    // Reset dan pasang timer debounce 5 detik: simpan otomatis jika kursor tidak berpindah
    if (debounceSaveTimers.current[key]) {
      clearTimeout(debounceSaveTimers.current[key]);
    }
    debounceSaveTimers.current[key] = setTimeout(() => {
      delete debounceSaveTimers.current[key];
      handleGradeBlur(studentNisn, colId, val);
    }, 5000);
  };

  const handleGradeBlur = async (studentNisn, colId, value) => {
    const key = `${studentNisn}-${colId}`;

    // Batalkan timer debounce jika ada, karena proses simpan langsung dieksekusi sekarang (blur / enter)
    if (debounceSaveTimers.current[key]) {
      clearTimeout(debounceSaveTimers.current[key]);
      delete debounceSaveTimers.current[key];
    }
    
    // Jangan lakukan apa-apa jika nilainya kosong dan awalnya memang kosong
    const student = kelas.siswa.find(s => s.nisn === studentNisn);
    const originalValue = student.nilai[colId];
    
    const parsedValue = value === "" ? null : Number(value);
    
    if (parsedValue === originalValue) {
      setTemporaryScores(prev => { const next = { ...prev }; delete next[key]; return next; });
      return;
    }

    if (parsedValue !== null && (isNaN(parsedValue) || parsedValue < 0 || parsedValue > 100)) {
      await alertAsync("Nilai harus berupa angka di antara 0 sampai 100!");
      return;
    }

    // Batalkan request sebelumnya untuk sel yang sama jika masih berjalan
    if (pendingSaveRequests.current[key]) {
      pendingSaveRequests.current[key].abort();
    }
    const controller = new AbortController();
    pendingSaveRequests.current[key] = controller;

    // Sequence counter agar respon jaringan yang terlambat tidak menimpa nilai terbaru
    const seq = (saveSequenceRef.current[key] || 0) + 1;
    saveSequenceRef.current[key] = seq;

    setSaveStatus(prev => ({ ...prev, [key]: "saving" }));

    const keyRemedial = `${colId}_remedial`;
    const payloadNilai = {
      [colId]: parsedValue
    };
    if (student?.nilai?.[keyRemedial]) {
      payloadNilai[keyRemedial] = null;
    }

    try {
      const response = await fetch(`/api/kelas/${classId}/siswa/${studentNisn}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nilai: payloadNilai
        }),
        signal: controller.signal
      });

      // Abaikan jika sudah ada request yang lebih baru untuk sel ini
      if (saveSequenceRef.current[key] !== seq) return;

      if (response.ok) {
        const resData = await response.json().catch(() => null);
        setSaveStatus(prev => ({ ...prev, [key]: "saved" }));
        recordEditedStudentNisns(studentNisn);
        if (!isApplyingUndoRedoRef.current) {
          pushGradeHistory({
            label: `Ubah nilai ${student?.nama || studentNisn}`,
            changes: [
              {
                nisn: studentNisn,
                colId,
                prevVal:
                  originalValue !== undefined && originalValue !== null && originalValue !== ""
                    ? originalValue
                    : null,
                nextVal: parsedValue,
                prevRemedial: student?.nilai?.[keyRemedial] || null,
                nextRemedial: null,
              },
            ],
          });
        }

        // Perbarui state lokal nilai siswa secara langsung agar nilai akhir terhitung otomatis tanpa re-fetch lambat
        setKelas(prevKelas => {
          if (!prevKelas) return prevKelas;
          const updatedSiswa = prevKelas.siswa.map(s => {
            if (s.nisn === studentNisn) {
              if (resData?.siswa?.nilai) {
                return { ...s, nilai: resData.siswa.nilai };
              }
              const newNilai = {
                ...s.nilai,
                [colId]: parsedValue
              };
              if (newNilai[keyRemedial]) {
                delete newNilai[keyRemedial];
              }
              return {
                ...s,
                nilai: newNilai
              };
            }
            return s;
          });
          return { ...prevKelas, siswa: updatedSiswa };
        });

        setTemporaryScores(prev => {
          const next = { ...prev };
          delete next[key];
          return next;
        });

        // Kembalikan ke status idle setelah 1.5 detik jika tidak ada request baru
        setTimeout(() => {
          if (saveSequenceRef.current[key] === seq) {
            setSaveStatus(prev => ({ ...prev, [key]: "idle" }));
          }
        }, 1500);
      } else {
        setSaveStatus(prev => ({ ...prev, [key]: "failed" }));
      }
    } catch (err) {
      if (err.name === 'AbortError') return; // Request dibatalkan oleh perubahan nilai lebih baru
      console.error("Grade update failed", err);
      setSaveStatus(prev => ({ ...prev, [key]: "failed" }));
    }
  };

  // === REMEDIAL & PENGAYAAN INLINE SPREADSHEET AUTO-SAVE ===
  const handleRemedialGradeChange = (studentNisn, colId, rawVal) => {
    let val = rawVal;
    if (val !== "") {
      val = val.replace(/[^0-9]/g, '');
      if (val !== "") {
        const num = parseInt(val, 10);
        if (num > 100) val = val.slice(0, 2);
        else val = num.toString();
      }
    }
    const cellKey = `${studentNisn}-${colId}`;
    const timerKey = `rem-${cellKey}`;
    setTemporaryRemedialScores(prev => ({ ...prev, [cellKey]: val }));

    if (debounceSaveTimers.current[timerKey]) {
      clearTimeout(debounceSaveTimers.current[timerKey]);
    }
    debounceSaveTimers.current[timerKey] = setTimeout(() => {
      delete debounceSaveTimers.current[timerKey];
      handleRemedialGradeBlur(studentNisn, colId, val);
    }, 5000);
  };

  const handleRemedialGradeBlur = async (studentNisn, colId, value) => {
    const cellKey = `${studentNisn}-${colId}`;
    const remKey = `rem-${cellKey}`;

    if (debounceSaveTimers.current[remKey]) {
      clearTimeout(debounceSaveTimers.current[remKey]);
      delete debounceSaveTimers.current[remKey];
    }

    const student = kelas?.siswa?.find(s => s.nisn === studentNisn);
    if (!student) return;

    const { activeRemedial } = getCellOriginalGrade(student, colId);
    const existingTes = activeRemedial?.nilaiTes !== undefined ? String(activeRemedial.nilaiTes) : "";
    const normalizedInput = value === null || value === undefined ? "" : String(value).trim();

    if (normalizedInput === existingTes) {
      setTemporaryRemedialScores(prev => { const next = { ...prev }; delete next[cellKey]; return next; });
      return;
    }

    if (normalizedInput !== "") {
      const numVal = Number(normalizedInput);
      if (isNaN(numVal) || numVal < 0 || numVal > 100) {
        await alertAsync("Nilai tes remedial/pengayaan harus antara 0 sampai 100!");
        return;
      }
    }

    const payloadNilai = buildRemedialCellPayload({
      student,
      colId,
      tesInput: normalizedInput,
      skemaPenilaian: kelas?.skemaPenilaian || {},
    });

    if (!payloadNilai) {
      setTemporaryRemedialScores(prev => { const next = { ...prev }; delete next[cellKey]; return next; });
      return;
    }

    if (pendingSaveRequests.current[remKey]) {
      pendingSaveRequests.current[remKey].abort();
    }
    const controller = new AbortController();
    pendingSaveRequests.current[remKey] = controller;

    const seq = (saveSequenceRef.current[remKey] || 0) + 1;
    saveSequenceRef.current[remKey] = seq;

    setSaveStatus(prev => ({ ...prev, [remKey]: "saving" }));

    try {
      const response = await fetch(`/api/kelas/${classId}/siswa/${studentNisn}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nilai: payloadNilai }),
        signal: controller.signal
      });

      if (saveSequenceRef.current[remKey] !== seq) return;

      if (response.ok) {
        setSaveStatus(prev => ({ ...prev, [remKey]: "saved" }));
        recordEditedStudentNisns(studentNisn);
        setKelas(prevKelas => {
          if (!prevKelas) return prevKelas;
          const updatedSiswa = prevKelas.siswa.map(s => {
            if (s.nisn !== studentNisn) return s;
            const nextNilai = { ...(s.nilai || {}), ...payloadNilai };
            if (payloadNilai[`${colId}_remedial`] === null) {
              delete nextNilai[`${colId}_remedial`];
            }
            return { ...s, nilai: nextNilai };
          });
          return { ...prevKelas, siswa: updatedSiswa };
        });

        setTemporaryRemedialScores(prev => {
          const next = { ...prev };
          delete next[cellKey];
          return next;
        });

        setTimeout(() => {
          if (saveSequenceRef.current[remKey] === seq) {
            setSaveStatus(prev => ({ ...prev, [remKey]: "idle" }));
          }
        }, 1500);
      } else {
        setSaveStatus(prev => ({ ...prev, [remKey]: "failed" }));
      }
    } catch (err) {
      if (err.name === 'AbortError') return;
      console.error("Remedial grade update failed", err);
      setSaveStatus(prev => ({ ...prev, [remKey]: "failed" }));
    }
  };

  const executeRecalculateRemedial = async (skemaForCalc, assessmentColIdsOverride = null, siswaListOverride = null) => {
    const assessmentColIds = assessmentColIdsOverride || flatGradeComponents
      .filter(c => !c.isPresensi)
      .map(c => c.id);
    const { updates, updatedSiswaList, changedCount } = recalculateAllRemedialUpdates({
      siswaList: siswaListOverride || kelas?.siswa || [],
      assessmentColIds,
      skemaPenilaian: skemaForCalc,
    });

    if (updates.length === 0) return 0;

    setKelas(prev => (prev ? { ...prev, siswa: updatedSiswaList } : prev));
    setTemporaryRemedialScores({});
    const resBulk = await fetch(`/api/kelas/${classId}/siswa/bulk-nilai`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ updates }),
    });
    if (!resBulk.ok) throw new Error("Bulk recalculate remedial failed");
    return changedCount;
  };

  const promptRecalculateRemedialIfNeeded = (updatedSkema, reasonLabel, assessmentColIdsOverride = null, siswaListOverride = null) => {
    const assessmentColIds = assessmentColIdsOverride || flatGradeComponents
      .filter(c => !c.isPresensi)
      .map(c => c.id);
    const { updates, changedCount } = recalculateAllRemedialUpdates({
      siswaList: siswaListOverride || kelas?.siswa || [],
      assessmentColIds,
      skemaPenilaian: updatedSkema,
    });
    if (updates.length === 0) return;

    triggerConfirm(
      `Pengaturan ${reasonLabel} telah diubah dan ada ${changedCount} catatan nilai remedial/pengayaan yang terpengaruh.\n\nApakah Anda ingin menghitung ulang nilai remedial/pengayaan tersebut sekarang agar sesuai dengan aturan terbaru?`,
      async () => {
        try {
          const recalculated = await executeRecalculateRemedial(updatedSkema, assessmentColIds, siswaListOverride);
          if (recalculated > 0) {
            triggerAlert(
              `✅ Sebanyak ${recalculated} catatan nilai remedial/pengayaan berhasil dihitung ulang sesuai ${reasonLabel} terbaru.`,
              null,
              { title: "Hitung Ulang Selesai" }
            );
          }
        } catch (err) {
          console.error("Gagal menghitung ulang remedial:", err);
          triggerAlert("Gagal menghitung ulang nilai remedial. Silakan coba lagi melalui menu Aturan & Simulasi.", null, { title: "Gagal Hitung Ulang", isDanger: true });
        }
      },
      { title: "🔄 HITUNG ULANG REMEDIAL?", confirmText: "Ya, Hitung Ulang", cancelText: "Biarkan Nilai Lama" }
    );
  };

  const handleUpdateRemedialSchema = async (patch, options = {}) => {
    if (handleLockedAction()) return;
    const updatedSkema = {
      ...(kelas?.skemaPenilaian || {}),
      ...patch
    };
    setKelas(prev => (prev ? { ...prev, skemaPenilaian: updatedSkema } : prev));
    try {
      const resSkema = await fetch(`/api/kelas/${classId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skemaPenilaian: updatedSkema })
      });
      if (!resSkema.ok) throw new Error("Gagal memperbarui skema remedial");

      if (options?.recalculateExisting) {
        const changedCount = await executeRecalculateRemedial(updatedSkema);
        if (changedCount > 0) {
          triggerAlert(
            `✅ Aturan disimpan dan ${changedCount} catatan nilai remedial/pengayaan telah dihitung ulang sesuai rumus terbaru.`,
            null,
            { title: "Hitung Ulang Selesai" }
          );
        }
      }
    } catch (err) {
      console.error("Gagal memperbarui pengaturan remedial:", err);
      triggerAlert("Terjadi kesalahan saat memperbarui pengaturan atau menghitung ulang nilai remedial.", null, { title: "Gagal Memperbarui" });
    }
  };

  const handleResetAllRemedial = () => {
    if (handleLockedAction()) return;
    const assessmentColIds = flatGradeComponents
      .filter(c => !c.isPresensi)
      .map(c => c.id);
    const { updates, updatedSiswaList, resetCount } = buildResetAllRemedialUpdates({
      siswaList: kelas?.siswa || [],
      assessmentColIds,
    });
    if (resetCount === 0) return;

    triggerConfirm(
      `Apakah Anda yakin ingin mereset semua (${resetCount}) data remedial & pengayaan di kelas ini?\n\nNilai siswa pada komponen tersebut akan dikembalikan ke Nilai Murni masing-masing.`,
      async () => {
        setKelas(prev => (prev ? { ...prev, siswa: updatedSiswaList } : prev));
        setTemporaryRemedialScores({});
        try {
          const resBulk = await fetch(`/api/kelas/${classId}/siswa/bulk-nilai`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ updates }),
          });
          if (!resBulk.ok) throw new Error("Bulk reset remedial failed");
          setRemedialRulesModalOpen(false);
          triggerAlert(
            `🔄 Sebanyak ${resetCount} data remedial/pengayaan berhasil direset ke Nilai Murni.`,
            null,
            { title: "Reset Remedial Selesai" }
          );
        } catch (err) {
          console.error("Gagal mereset remedial:", err);
          triggerAlert("Gagal menyimpan perubahan reset ke server. Silakan coba lagi.", null, { title: "Gagal Reset" });
        }
      },
      { title: "🔄 RESET DATA REMEDIAL" }
    );
  };

  // === 1-CLICK QUICK STAR ⭐ FOR ACTIVE STUDENTS ===
  const [starToast, setStarToast] = useState(null);

  const getStudentTotalStars = (student) => {
    return getStudentTotalStarsCount(student?.nilai);
  };

  const handleToggleEnableBonusStars = async () => {
    if (handleLockedAction()) return;
    const currentSkema = kelas.skemaPenilaian || {};
    const newStatus = !currentSkema.enableBonusStars;
    const updatedSkema = {
      ...currentSkema,
      enableBonusStars: newStatus
    };

    setKelas((prev) => ({
      ...prev,
      skemaPenilaian: updatedSkema
    }));

    try {
      const res = await fetch(`/api/kelas/${classId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skemaPenilaian: updatedSkema })
      });
      if (!res.ok) throw new Error("Gagal menyimpan status fitur bonus");
    } catch (e) {
      console.error("Gagal memperbarui status fitur bonus:", e);
      triggerAlert("Gagal menyimpan pengaturan Poin Bonus ke server.", null, { title: "Gagal Menyimpan", isDanger: true });
    }
  };

  const handleUpdateAdvancedSkema = async (newSkema) => {
    if (handleLockedAction()) return false;
    const prevSkema = kelas?.skemaPenilaian || {};
    const prevMaxCap = Number(prevSkema.maxCap ?? 100);
    const updatedSkema = {
      ...prevSkema,
      ...newSkema
    };
    if (newSkema.maxCap !== undefined) {
      setMaxCap(Number(newSkema.maxCap));
      setInitialMaxCap(Number(newSkema.maxCap));
    }
    setKelas(prev => ({ ...prev, skemaPenilaian: updatedSkema }));
    try {
      const res = await fetch(`/api/kelas/${classId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skemaPenilaian: updatedSkema })
      });
      if (!res.ok) throw new Error("Gagal menyimpan pengaturan");
      if (newSkema.maxCap !== undefined && Number(newSkema.maxCap) !== prevMaxCap) {
        promptRecalculateRemedialIfNeeded(updatedSkema, "MaxCap");
      }
      return true;
    } catch (err) {
      console.error("Gagal memperbarui fitur lanjutan:", err);
      setKelas(prev => ({ ...prev, skemaPenilaian: prevSkema }));
      if (newSkema.maxCap !== undefined) {
        setMaxCap(prevMaxCap);
        setInitialMaxCap(prevMaxCap);
      }
      triggerAlert("Gagal menyimpan perubahan pengaturan ke server.", null, { title: "Gagal Menyimpan", isDanger: true });
      return false;
    }
  };

  const handleQuickStarDelta = async (student, delta) => {
    if (handleLockedAction()) return;
    if (!student) return;

    const currentTotal = getStudentTotalStarsCount(student.nilai);
    const newPoin = Math.max(0, currentTotal + delta);
    if (newPoin === currentTotal) return;

    const bonusKey = "_kelas_bonus";
    const bonusPayload = {
      poin: newPoin,
      catatan: delta > 0 ? "Apresiasi Bonus Keaktifan Kelas ⭐" : "Penyesuaian Bonus Keaktifan Kelas ⭐",
      tanggal: new Date().toISOString().split("T")[0]
    };

    // Migrasikan key *_bonus lama milik kolom ke key kelas _kelas_bonus agar tahan penghapusan kolom
    const patchNilai = { [bonusKey]: bonusPayload };
    const nextLocalNilai = { ...(student.nilai || {}), [bonusKey]: bonusPayload };
    Object.keys(student.nilai || {}).forEach((k) => {
      if (k.endsWith("_bonus") && k !== bonusKey) {
        patchNilai[k] = null;
        delete nextLocalNilai[k];
      }
    });

    setKelas((prev) => ({
      ...prev,
      siswa: prev.siswa.map((s) => (s.nisn === student.nisn ? { ...s, nilai: nextLocalNilai } : s))
    }));

    const shortName = (student.nama || "Siswa").split(" ")[0];
    if (delta > 0) {
      const addBonusToFinal = kelas.skemaPenilaian?.bonusStarsAddToFinal !== false;
      const bonusWeight = getBonusStarWeight(kelas.skemaPenilaian);
      setStarToast(
        addBonusToFinal
          ? `⭐ +1 Bonus (+${bonusWeight} Poin) untuk ${shortName}! (Total: ${newPoin} ⭐)`
          : `⭐ +1 Bintang untuk ${shortName}! (Total: ${newPoin} ⭐)`
      );
    } else {
      setStarToast(`⭐ Bonus ${shortName} diperbarui (Total: ${newPoin} ⭐)`);
    }
    setTimeout(() => setStarToast(null), 2500);

    try {
      const res = await fetch(`/api/kelas/${classId}/siswa/${student.nisn}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nilai: patchNilai })
      });
      if (!res.ok) throw new Error("Gagal memperbarui bintang siswa");
    } catch (e) {
      console.error("Gagal simpan bonus:", e);
      triggerAlert("Gagal menyimpan bintang keaktifan ke server.", null, { title: "Gagal Menyimpan", isDanger: true });
    }
  };

  const handleQuickAddStar = (student) => handleQuickStarDelta(student, 1);
  const handleQuickRemoveStar = (student) => handleQuickStarDelta(student, -1);

  // === SMART CLIPBOARD PASTE (FROM EXCEL / GOOGLE SHEETS) ===
  const handleGradePaste = (e, startStudentNisn, colId, isRemedial = false, sourceList = sortedStudents) => {
    const pastedText = e.clipboardData ? e.clipboardData.getData("text/plain") : "";
    if (!pastedText) return;

    const lines = pastedText
      .split(/\r?\n/)
      .map(l => l.trim())
      .filter(l => l !== "");

    if (lines.length <= 1) {
      // Biarkan paste 1 nilai biasa berjalan secara bawaan
      return;
    }

    // Jika paste berisi banyak baris dari Excel/Sheets
    e.preventDefault();

    const targetList = Array.isArray(sourceList) ? sourceList : sortedStudents;
    const startRowIdx = targetList.findIndex(s => s.nisn === startStudentNisn);
    if (startRowIdx === -1) return;

    let updatedCount = 0;
    let skippedBlankCount = 0;
    const newTemp = {};
    const bulkUpdates = [];
    const historyChanges = [];
    const statusPending = {};
    const statusSaved = {};

    lines.forEach((lineVal, offset) => {
      const targetStudent = targetList[startRowIdx + offset];
      if (!targetStudent) return;

      // Konversi koma desimal Indonesia menjadi titik (misal: 85,5 -> 85.5)
      const normalizedValStr = lineVal.replace(/,/g, ".");
      const numVal = Number(normalizedValStr);

      if (isNaN(numVal) || normalizedValStr === "") return;

      const scoreClamped = isRemedial
        ? Math.round(Math.min(100, Math.max(0, numVal)))
        : Math.min(100, Math.max(0, numVal));
      const valStr = scoreClamped.toString();
      const cellKey = `${targetStudent.nisn}-${colId}`;
      const statusKey = isRemedial ? `rem-${cellKey}` : cellKey;
      const rawPrevVal = targetStudent.nilai?.[colId];
      const prevValNormalized =
        rawPrevVal !== undefined && rawPrevVal !== null && rawPrevVal !== ""
          ? rawPrevVal
          : null;
      const prevRem = targetStudent.nilai?.[`${colId}_remedial`] || null;

      if (isRemedial) {
        const payloadNilai = buildRemedialCellPayload({
          student: targetStudent,
          colId,
          tesInput: valStr,
          skemaPenilaian: kelas?.skemaPenilaian || {},
        });
        if (!payloadNilai) {
          skippedBlankCount++;
          return;
        }
        newTemp[cellKey] = valStr;
        statusPending[statusKey] = "saving";
        statusSaved[statusKey] = "saved";
        bulkUpdates.push({ nisn: targetStudent.nisn, nilai: payloadNilai });
        historyChanges.push({
          nisn: targetStudent.nisn,
          colId,
          prevVal: prevValNormalized,
          nextVal: payloadNilai[colId],
          prevRemedial: prevRem,
          nextRemedial: payloadNilai[`${colId}_remedial`] || null,
        });
        updatedCount++;
      } else {
        newTemp[cellKey] = valStr;
        statusPending[statusKey] = "saving";
        statusSaved[statusKey] = "saved";
        bulkUpdates.push({ nisn: targetStudent.nisn, nilai: { [colId]: scoreClamped } });
        historyChanges.push({
          nisn: targetStudent.nisn,
          colId,
          prevVal: prevValNormalized,
          nextVal: scoreClamped,
          prevRemedial: prevRem,
          nextRemedial: null,
        });
        updatedCount++;
      }
    });

    if (bulkUpdates.length === 0) {
      if (isRemedial && skippedBlankCount > 0) {
        triggerAlert("Tidak ada nilai yang ditempel karena seluruh sel tujuan masih kosong nilai murninya.", null, { title: "Tempel Remedial Dilewati" });
      }
      return;
    }

    if (isRemedial) {
      setTemporaryRemedialScores(prev => ({ ...prev, ...newTemp }));
    } else {
      setTemporaryScores(prev => ({ ...prev, ...newTemp }));
    }
    setSaveStatus(prev => ({ ...prev, ...statusPending }));
    setKelas(prev => ({
      ...prev,
      siswa: (prev.siswa || []).map(s => {
        const match = bulkUpdates.find(u => u.nisn === s.nisn);
        if (!match) return s;
        const nextNilai = { ...(s.nilai || {}), ...match.nilai };
        const remKey = `${colId}_remedial`;
        if (!isRemedial && nextNilai[remKey] && Number(nextNilai[remKey].nilaiAkhir) !== Number(match.nilai[colId])) {
          delete nextNilai[remKey];
        } else if (isRemedial && nextNilai[remKey] === null) {
          delete nextNilai[remKey];
        }
        return { ...s, nilai: nextNilai };
      })
    }));

    if (historyChanges.length > 0 && !isApplyingUndoRedoRef.current) {
      pushGradeHistory({
        label: `Tempel ${updatedCount} ${isRemedial ? "nilai perbaikan" : "nilai"}`,
        changes: historyChanges,
      });
    }

    triggerAlert(
      `📋 Berhasil menempelkan (${updatedCount} ${isRemedial ? "nilai perbaikan" : "nilai"}) dari Excel secara otomatis!${skippedBlankCount > 0 ? ` (${skippedBlankCount} siswa berstatus kosong dilewati)` : ""}`,
      null,
      { title: isRemedial ? "Salin-Tempel Remedial Cepat" : "Salin-Tempel Excel Cepat" }
    );

    fetch(`/api/kelas/${classId}/siswa/bulk-nilai`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ updates: bulkUpdates })
    })
      .then(async res => {
        if (!res.ok) throw new Error("Bulk save failed");
        setSaveStatus(prev => ({ ...prev, ...statusSaved }));
        recordEditedStudentNisns(bulkUpdates.map((u) => u.nisn));
        if (isRemedial) {
          setTemporaryRemedialScores(prev => {
            const next = { ...prev };
            Object.keys(newTemp).forEach(k => { delete next[k]; });
            return next;
          });
        } else {
          setTemporaryScores(prev => {
            const next = { ...prev };
            Object.keys(newTemp).forEach(k => { delete next[k]; });
            return next;
          });
        }
      })
      .catch(err => {
        console.error("Gagal bulk save nilai:", err);
        const statusFailed = {};
        Object.keys(statusPending).forEach(k => { statusFailed[k] = "failed"; });
        setSaveStatus(prev => ({ ...prev, ...statusFailed }));
      });
  };

  // === TEMPAT SAMPAH (RECYCLE BIN) SISWA TERHAPUS ===
  const fetchDeletedSiswa = async () => {
    setLoadingDeletedSiswa(true);
    try {
      const res = await fetch(`/api/kelas/${classId}/siswa?deleted=true`);
      if (res.ok) {
        const data = await res.json();
        setDeletedSiswaList(Array.isArray(data.deletedSiswa) ? data.deletedSiswa : []);
      }
    } catch (err) {
      console.error("Gagal memuat siswa terhapus:", err);
    } finally {
      setLoadingDeletedSiswa(false);
    }
  };

  const handleRestoreSiswaList = async (nisns) => {
    if (handleLockedAction() || !Array.isArray(nisns) || nisns.length === 0) return;
    setRestoringNisn(nisns.length === 1 ? nisns[0] : "__all__");
    try {
      const res = await fetch(`/api/kelas/${classId}/siswa`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "restore", nisns }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Gagal memulihkan siswa.");
      const nisnSet = new Set(nisns.map(String));
      setDeletedSiswaList((prev) => prev.filter((s) => !nisnSet.has(String(s.nisn))));
      await fetchClassDetail();
      showSuccess(`${data.count || nisns.length} siswa beserta nilainya berhasil dipulihkan.`);
    } catch (err) {
      triggerAlert(err.message || "Gagal memulihkan siswa.", null, { isDanger: true });
    } finally {
      setRestoringNisn(null);
    }
  };

  const handleHardDeleteSiswaList = async (nisns, labelText) => {
    if (handleLockedAction() || !Array.isArray(nisns) || nisns.length === 0) return;
    const confirmed = await confirmAsync(
      `Hapus permanen ${labelText}? Seluruh data nilai dan kehadiran siswa ini di kelas "${kelas?.nama}" akan hilang selamanya dan tidak dapat dipulihkan.`,
      {
        title: "Hapus Permanen Siswa",
        confirmText: "Ya, Hapus Permanen",
        cancelText: "Batal",
        isDanger: true,
      }
    );
    if (!confirmed) return;

    setRestoringNisn(nisns.length === 1 ? nisns[0] : "__all__");
    try {
      const res = await fetch(`/api/kelas/${classId}/siswa`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "permanent_delete", nisns }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Gagal menghapus permanen.");
      const nisnSet = new Set(nisns.map(String));
      setDeletedSiswaList((prev) => prev.filter((s) => !nisnSet.has(String(s.nisn))));
      showSuccess("Data siswa berhasil dihapus permanen.");
    } catch (err) {
      triggerAlert(err.message || "Gagal menghapus permanen siswa.", null, { isDanger: true });
    } finally {
      setRestoringNisn(null);
    }
  };

  // === PAPAN PENGUMUMAN KELAS ===
  const handleSaveAnnouncement = async (rawText) => {
    if (handleLockedAction()) return;
    const cleanText = String(rawText || "").trim().slice(0, 400);
    setSavingAnnouncement(true);
    try {
      const nextAnnouncement = cleanText
        ? { teks: cleanText, updatedAt: new Date().toISOString() }
        : null;
      const updatedSkema = {
        ...(kelas?.skemaPenilaian || {}),
        pengumumanKelas: nextAnnouncement,
      };
      const res = await fetch(`/api/kelas/${classId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skemaPenilaian: updatedSkema }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan pengumuman kelas.");
      setKelas((prev) => (prev ? { ...prev, skemaPenilaian: updatedSkema } : prev));
      setAnnouncementModalOpen(false);
      showSuccess(cleanText ? "Pengumuman kelas diperbarui." : "Pengumuman kelas dihapus.");
    } catch (err) {
      triggerAlert(err.message || "Gagal menyimpan pengumuman kelas.", null, { isDanger: true });
    } finally {
      setSavingAnnouncement(false);
    }
  };

  // === UNDO / REDO NILAI CEPAT (CTRL+Z / CTRL+Y) ===
  const handleUndoRedoGrade = async (direction) => {
    if (isApplyingUndoRedoRef.current || isLocked || kelas?.archived) return;
    const sourceStack = direction === "undo" ? gradeUndoStack : gradeRedoStack;
    if (!sourceStack || sourceStack.length === 0) return;

    const entry = sourceStack[sourceStack.length - 1];
    if (!entry || !Array.isArray(entry.changes) || entry.changes.length === 0) return;

    isApplyingUndoRedoRef.current = true;
    try {
      const groupedByNisn = new Map();
      const affectedCellKeys = [];
      entry.changes.forEach((c) => {
        const cellKey = `${c.nisn}-${c.colId}`;
        affectedCellKeys.push({ nisn: c.nisn, colId: c.colId, cellKey });

        if (debounceSaveTimers.current[cellKey]) {
          clearTimeout(debounceSaveTimers.current[cellKey]);
          delete debounceSaveTimers.current[cellKey];
        }
        if (debounceSaveTimers.current[`rem-${cellKey}`]) {
          clearTimeout(debounceSaveTimers.current[`rem-${cellKey}`]);
          delete debounceSaveTimers.current[`rem-${cellKey}`];
        }
        if (pendingSaveRequests.current[cellKey]) {
          pendingSaveRequests.current[cellKey].abort();
          delete pendingSaveRequests.current[cellKey];
        }

        const targetVal = direction === "undo" ? c.prevVal : c.nextVal;
        const targetRem = direction === "undo" ? c.prevRemedial : c.nextRemedial;

        if (!groupedByNisn.has(c.nisn)) groupedByNisn.set(c.nisn, {});
        const patch = groupedByNisn.get(c.nisn);
        patch[c.colId] = targetVal;
        if (targetRem) {
          patch[`${c.colId}_remedial`] = targetRem;
        } else if (c.prevRemedial || c.nextRemedial) {
          patch[`${c.colId}_remedial`] = null;
        }
      });

      const updates = Array.from(groupedByNisn.entries()).map(([nisn, nilai]) => ({ nisn, nilai }));
      if (updates.length === 0) return;

      setTemporaryScores((prev) => {
        const next = { ...prev };
        affectedCellKeys.forEach(({ cellKey }) => delete next[cellKey]);
        return next;
      });
      setTemporaryRemedialScores((prev) => {
        const next = { ...prev };
        affectedCellKeys.forEach(({ cellKey }) => delete next[cellKey]);
        return next;
      });

      setKelas((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          siswa: (prev.siswa || []).map((s) => {
            const patch = groupedByNisn.get(s.nisn);
            if (!patch) return s;
            const nextNilai = { ...(s.nilai || {}) };
            Object.keys(patch).forEach((k) => {
              if (patch[k] === null && k.endsWith("_remedial")) {
                delete nextNilai[k];
              } else {
                nextNilai[k] = patch[k];
              }
            });
            return { ...s, nilai: nextNilai };
          }),
        };
      });

      if (updates.length === 1) {
        const res = await fetch(
          `/api/kelas/${classId}/siswa/${encodeURIComponent(updates[0].nisn)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ nilai: updates[0].nilai }),
          }
        );
        if (!res.ok) throw new Error("Gagal menyinkronkan Undo/Redo.");
      } else {
        const res = await fetch(`/api/kelas/${classId}/siswa/bulk-nilai`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ updates }),
        });
        if (!res.ok) throw new Error("Gagal menyinkronkan Undo/Redo massal.");
      }

      if (direction === "undo") {
        setGradeUndoStack((prev) => prev.slice(0, -1));
        setGradeRedoStack((prev) => [...prev.slice(-29), entry]);
      } else {
        setGradeRedoStack((prev) => prev.slice(0, -1));
        setGradeUndoStack((prev) => [...prev.slice(-29), entry]);
      }
      recordEditedStudentNisns(updates.map((u) => u.nisn));

      const toastText =
        direction === "undo" ? `↩️ Dibatalkan: ${entry.label}` : `↪️ Diulang: ${entry.label}`;
      setUndoRedoToast(toastText);
      if (undoRedoToastTimerRef.current) clearTimeout(undoRedoToastTimerRef.current);
      undoRedoToastTimerRef.current = setTimeout(() => {
        setUndoRedoToast("");
      }, 2500);
    } catch (err) {
      console.error("Undo/Redo grade error:", err);
      await fetchClassDetail();
      triggerAlert("Gagal menyinkronkan perubahan Undo/Redo ke server.", null, { isDanger: true });
    } finally {
      isApplyingUndoRedoRef.current = false;
    }
  };

  useEffect(() => {
    handleUndoRedoRef.current = handleUndoRedoGrade;
  });

  useEffect(() => {
    const onUndoRedoKeyDown = (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const keyLower = e.key.toLowerCase();
      const isUndo = keyLower === "z" && !e.shiftKey;
      const isRedo = keyLower === "y" || (keyLower === "z" && e.shiftKey);
      if (!isUndo && !isRedo) return;

      if (activeTab !== "nilai" || isLocked || kelas?.archived) return;
      if (
        kelolaSiswaModalOpen ||
        kolomModalOpen ||
        clarificationModalOpen ||
        closingWizardOpen ||
        announcementModalOpen ||
        photoManagerOpen ||
        remedialModalOpen ||
        cetakEksporModalOpen
      ) {
        return;
      }

      const activeEl = document.activeElement;
      const tag = activeEl?.tagName?.toLowerCase();
      const isGradeCellInput = Boolean(activeEl?.classList?.contains("grade-cell-input"));
      if (tag === "textarea" || tag === "select" || (tag === "input" && !isGradeCellInput)) {
        return;
      }
      if (isGradeCellInput && activeEl?.id?.startsWith("grade-")) {
        const cellIdPrefix = activeEl.id.slice(6);
        if (temporaryScoresRef.current?.[cellIdPrefix] !== undefined) {
          return;
        }
      }

      e.preventDefault();
      handleUndoRedoRef.current?.(isUndo ? "undo" : "redo");
    };

    window.addEventListener("keydown", onUndoRedoKeyDown);
    return () => window.removeEventListener("keydown", onUndoRedoKeyDown);
  }, [
    activeTab,
    isLocked,
    kelas?.archived,
    kelolaSiswaModalOpen,
    kolomModalOpen,
    clarificationModalOpen,
    closingWizardOpen,
    announcementModalOpen,
    photoManagerOpen,
    remedialModalOpen,
    cetakEksporModalOpen,
  ]);

  // === DYNAMIC EXCEL TEMPLATE EXPORTER ===
  const downloadExcelTemplate = async () => {
    const hasBonusStars = !!kelas.skemaPenilaian?.enableBonusStars;
    const addBonusToFinal = kelas.skemaPenilaian?.bonusStarsAddToFinal !== false;
    const maxCap = Number(kelas.skemaPenilaian?.maxCap) || 100;
    const assessmentCols = flatGradeComponents.filter(c => !c.isPresensi);

    // Susun header
    const headers = ["NISN", "Nama", "Tanggal Lahir (YYYY-MM-DD)"];
    kelas.kolomNilai.forEach(col => {
      if (col.isGroup && col.subKolom?.length > 0) {
        col.subKolom.forEach(sub => {
          headers.push(`${col.nama} - ${sub.nama}`);
        });
      } else {
        headers.push(`${col.nama} (${col.bobot}%)`);
      }
    });
    if (hasBonusStars) {
      headers.push("Bintang (⭐)");
      if (addBonusToFinal) {
        headers.push("Poin Bonus (+)");
      }
    }
    headers.push("Nilai Akhir");
    headers.push("Predikat");
    if (hasAnyRemedialRecord) {
      headers.push("Keterangan Remedial/Pengayaan");
    }
    
    // Susun baris berdasarkan siswa yang sudah ada (urut abjad A–Z sesuai Buku Nilai)
    const rows = [headers];
    if (kelas.siswa.length > 0) {
      const exportSiswaList = [...kelas.siswa].sort((a, b) => {
        const nameCmp = String(a.nama || "").localeCompare(String(b.nama || ""), "id", { numeric: true, sensitivity: "base" });
        if (nameCmp !== 0) return nameCmp;
        return String(a.nisn || "").localeCompare(String(b.nisn || ""), "id", { numeric: true });
      });
      exportSiswaList.forEach(siswa => {
        const row = [siswa.nisn, siswa.nama, siswa.tanggalLahir];
        let totalNilaiTerisi = 0;
        kelas.kolomNilai.forEach(col => {
          if (col.isGroup && col.subKolom?.length > 0) {
            col.subKolom.forEach(sub => {
              const val = siswa.nilai[sub.id];
              const isNum = val !== null && val !== undefined && val !== "" && !isNaN(Number(val));
              row.push(isNum ? roundScore(val) : (val !== null && val !== undefined ? val : ""));
            });
          } else {
            let val;
            if (col.isPresensi) {
              const attPercent = getStudentAttendancePercentage(siswa);
              val = attPercent !== null ? Math.round(attPercent) : "";
            } else {
              val = siswa.nilai[col.id];
            }
            const isNum = val !== null && val !== undefined && val !== "" && !isNaN(Number(val));
            row.push(isNum ? roundScore(val) : (val !== null && val !== undefined && val !== "" ? val : ""));
          }
          
          const { score, isFilled } = getColScore(siswa, col, null);
          if (isFilled) {
            totalNilaiTerisi += score * (col.bobot / 100);
          }
        });

        let totalPoinBonus = 0;
        if (hasBonusStars) {
          const totalStars = getStudentTotalStars(siswa);
          row.push(totalStars);
          if (addBonusToFinal) {
            totalPoinBonus = getStudentBonusFinalPoints(siswa.nilai, kelas.skemaPenilaian);
            row.push(roundScore(totalPoinBonus) ?? 0);
          }
        }

        const rawFinalScore = totalNilaiTerisi + (Number(siswa.nilai?._katrol) || 0) + (Number(siswa.nilai?._norm) || 0) + totalPoinBonus;
        const finalScore = Math.min(maxCap, Math.max(0, rawFinalScore));
        const displayFinalScore = roundScore(finalScore);
        
        row.push(displayFinalScore);
        
        // Calculate predikat
        const A = gradeA || 85;
        const B = gradeB || 75;
        const C = gradeC || 65;
        let predikat = statusD || 'D';
        if (displayFinalScore >= A) predikat = statusA || 'A';
        else if (displayFinalScore >= B) predikat = statusB || 'B';
        else if (displayFinalScore >= C) predikat = statusC || 'C';
        
        row.push(predikat);

        if (hasAnyRemedialRecord) {
          const remedialSummary = assessmentCols
            .map(col => {
              const { activeRemedial } = getCellOriginalGrade(siswa, col.id);
              if (!activeRemedial) return null;
              const tag = activeRemedial.status === "PENGAYAAN" ? "P" : "R";
              return `${col.fullName}: ${tag} (${formatScore(activeRemedial.nilaiAwal)}→${formatScore(activeRemedial.nilaiAkhir)})`;
            })
            .filter(Boolean)
            .join("; ");
          row.push(remedialSummary);
        }

        rows.push(row);
      });
    } else {
      // Row contoh jika kelas masih kosong
      const placeholder = ["1234567890", "Aditya Pratama", "2010-01-15"];
      kelas.kolomNilai.forEach(col => {
        if (col.isGroup && col.subKolom?.length > 0) {
          col.subKolom.forEach(() => placeholder.push(""));
        } else {
          placeholder.push("");
        }
      });
      if (hasBonusStars) {
        placeholder.push(""); // Bintang
        if (addBonusToFinal) {
          placeholder.push(""); // Poin Bonus (+)
        }
      }
      placeholder.push(""); // Nilai Akhir
      placeholder.push(""); // Predikat
      if (hasAnyRemedialRecord) {
        placeholder.push(""); // Keterangan Remedial/Pengayaan
      }
      rows.push(placeholder);
    }
    
    const ws = XLSX.utils.aoa_to_sheet(rows);
    
    // Atur lebar kolom agar rapi dan tidak terpotong (wch = width in characters)
    const colWidths = [
      { wch: 18 }, // NISN
      { wch: 28 }, // Nama
      { wch: 25 }, // Tanggal Lahir
    ];
    kelas.kolomNilai.forEach(col => {
      if (col.isGroup && col.subKolom?.length > 0) {
        col.subKolom.forEach(() => colWidths.push({ wch: 16 }));
      } else {
        colWidths.push({ wch: 16 });
      }
    });
    if (hasBonusStars) {
      colWidths.push({ wch: 14 }); // Bintang
      if (addBonusToFinal) {
        colWidths.push({ wch: 16 }); // Poin Bonus (+)
      }
    }
    colWidths.push({ wch: 14 }); // Nilai Akhir
    colWidths.push({ wch: 18 }); // Predikat
    if (hasAnyRemedialRecord) {
      colWidths.push({ wch: 36 }); // Keterangan Remedial/Pengayaan
    }
    
    ws['!cols'] = colWidths;
    
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Daftar Nilai Siswa");
    
    XLSX.writeFile(wb, `Ekspor_Nilai_${kelas.nama.replace(/\s+/g, "_")}.xlsx`);
  };
 
  // === DYNAMIC EXCEL PARSER ===
  const handleExcelUpload = (e) => {
    if (handleLockedAction()) {
      e.target.value = "";
      return;
    }
    const file = e.target.files[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const data = new Uint8Array(event.target.result);
        const workbook = XLSX.read(data, { type: 'array' });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        
        // Convert worksheet to a 2D array (header: 1 returns array of arrays, defval: "" to handle empty cells)
        const rows = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: "" });
        
        if (rows.length === 0) {
          await alertAsync("Berkas Excel kosong!");
          return;
        }
        
        // Parse header
        const headers = rows[0].map(h => String(h).trim());
        const nisnIdx = headers.findIndex(h => {
          const l = h.toLowerCase().trim();
          return l === "nisn" || l === "no induk siswa nasional" || l === "nomor induk siswa nasional";
        });
        const namaIdx = headers.findIndex(h => {
          const l = h.toLowerCase().trim();
          return l === "nama" || l === "nama siswa" || l === "nama lengkap" || l === "nama peserta didik";
        });
        const tglIdx = headers.findIndex(h => {
          const l = h.toLowerCase().trim();
          return l.includes("tanggal lahir") || l.includes("tgl lahir");
        });
        
        if (namaIdx === -1) {
          await alertAsync("Format berkas Excel tidak valid! Harus mempunyai kolom header: Nama");
          return;
        }

        // Coba cari kolom Rombel/Rombongan Belajar/Kelas di sheet
        const rombelIdx = headers.findIndex(h => {
          const l = h.toLowerCase();
          return l === "rombel" || l === "rombongan belajar" || l === "kelas" || l.includes("rombel") || l.includes("rombongan belajar") || l.includes("kelas");
        });
        
        // === Helper: normalize all known Dapodik/Excel date formats to YYYY-MM-DD ===
        const BULAN_ID_CLIENT = {
          januari: "01", februari: "02", maret: "03", april: "04",
          mei: "05", juni: "06", juli: "07", agustus: "08",
          september: "09", oktober: "10", november: "11", desember: "12",
        };

        const normalizeTanggal = (raw) => {
          if (!raw && raw !== 0) return "";
          const s = String(raw).trim();
          if (!s || s === "-") return "";

          // Already YYYY-MM-DD
          if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

          // DD/MM/YYYY or DD-MM-YYYY
          const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
          if (dmy) return `${dmy[3]}-${dmy[2].padStart(2,"0")}-${dmy[1].padStart(2,"0")}`;

          // YYYY/MM/DD
          const ymd = s.match(/^(\d{4})[\/](\d{1,2})[\/](\d{1,2})$/);
          if (ymd) return `${ymd[1]}-${ymd[2].padStart(2,"0")}-${ymd[3].padStart(2,"0")}`;

          // Excel serial number (pure integer, e.g. 40200)
          if (/^\d+$/.test(s)) {
            const serial = parseInt(s, 10);
            if (serial > 1 && serial < 80000) {
              const epoch = new Date(Date.UTC(1899, 11, 30));
              const d = new Date(epoch.getTime() + serial * 86400000);
              if (!isNaN(d.getTime())) {
                return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,"0")}-${String(d.getUTCDate()).padStart(2,"0")}`;
              }
            }
          }

          // Indonesian long format: "15 Januari 2009"
          const idLong = s.match(/^(\d{1,2})\s+([a-zA-Z]+)\s+(\d{4})$/);
          if (idLong) {
            const m = BULAN_ID_CLIENT[idLong[2].toLowerCase()];
            if (m) return `${idLong[3]}-${m}-${idLong[1].padStart(2,"0")}`;
          }

          // Fallback
          const parsed = new Date(s);
          if (!isNaN(parsed.getTime())) {
            return `${parsed.getFullYear()}-${String(parsed.getMonth()+1).padStart(2,"0")}-${String(parsed.getDate()).padStart(2,"0")}`;
          }

          return s; // return as-is, server will re-attempt parsing
        };

        const parsedSiswa = [];
        const warnings = [];
        
        for (let i = 1; i < rows.length; i++) {
          const cols = rows[i];
          if (!cols || cols.length === 0) continue;

          // Check if row is entirely empty cells
          const isRowEmpty = cols.every(cell => String(cell).trim() === "");
          if (isRowEmpty) continue;
          
          const nisnVal = nisnIdx !== -1 && cols[nisnIdx] !== undefined ? String(cols[nisnIdx]).replace(/[,.\s]/g, "").trim() : "";
          const namaVal = namaIdx !== -1 && cols[namaIdx] !== undefined ? String(cols[namaIdx]).trim() : "";
          const tglRaw = tglIdx !== -1 && cols[tglIdx] !== undefined ? cols[tglIdx] : "";
          const tglVal = normalizeTanggal(tglRaw);
          const rombelVal = rombelIdx !== -1 && cols[rombelIdx] !== undefined ? String(cols[rombelIdx]).trim() : "";

          let finalNisn = nisnVal;
          if (!finalNisn) {
            finalNisn = `TMP${Math.floor(Date.now() / 1000).toString(36).toUpperCase()}${Math.floor(Math.random() * 1000).toString().padStart(3, '0')}${i}`;
          }

          // Pengecekan data tidak lengkap
          const missingFields = [];
          if (!namaVal) missingFields.push("Nama");

          if (missingFields.length > 0) {
            const identifier = namaVal || nisnVal || `Baris ${i + 1}`;
            const rombelDesc = rombelVal ? `Rombel: ${rombelVal}` : `Kelas saat ini: ${kelas?.nama || 'tidak diketahui'}`;
            warnings.push(`Siswa "${identifier}" (${rombelDesc}) (Baris ${i + 1}) dilewati karena data tidak lengkap: ${missingFields.join(", ")} tidak ditemukan.`);
            continue;
          }
          
          const nilaiObj = {};
          kelas.kolomNilai.forEach(col => {
            if (col.isGroup && col.subKolom?.length > 0) {
              col.subKolom.forEach(sub => {
                // Coba match header dengan format "NamaGrup - NamaSub"
                const headerName = `${col.nama} - ${sub.nama}`;
                const headerCol = headers.find(h => h === headerName || h.startsWith(`${headerName} (`));
                const colIdx = headerCol ? headers.indexOf(headerCol) : -1;
 
                if (colIdx !== -1 && cols[colIdx] !== "" && cols[colIdx] !== undefined && cols[colIdx] !== null) {
                  const parsedVal = Number(String(cols[colIdx]).replace(/,/g, "."));
                  if (!isNaN(parsedVal)) {
                    // Simpan dengan sub.id sebagai key agar API tidak perlu matching nama
                    nilaiObj[sub.id] = Math.min(100, Math.max(0, parsedVal));
                  }
                }
              });
            } else {
              const headerCol = headers.find(h => h === col.nama || h.startsWith(`${col.nama} (`));
              const colIdx = headerCol ? headers.indexOf(headerCol) : -1;
 
              if (colIdx !== -1 && cols[colIdx] !== "" && cols[colIdx] !== undefined && cols[colIdx] !== null) {
                const parsedVal = Number(String(cols[colIdx]).replace(/,/g, "."));
                if (!isNaN(parsedVal)) {
                  // Simpan dengan col.id sebagai key agar API tidak perlu matching nama
                  nilaiObj[col.id] = Math.min(100, Math.max(0, parsedVal));
                }
              }
            }
          });
          
          parsedSiswa.push({
            nisn: finalNisn,
            nama: namaVal,
            tanggalLahir: tglVal,
            rombel: rombelVal,
            nilai: nilaiObj
          });
        }
        
        if (parsedSiswa.length === 0) {
          let errorMsg = "Tidak ada data siswa yang valid untuk diimpor.";
          if (warnings.length > 0) {
            errorMsg += " Semua baris dilewati karena data tidak lengkap.";
          }
          await alertAsync(errorMsg);
          setImportWarnings(warnings);
          return;
        }
        
        // Cek Rombel
        const uniqueRombels = [...new Set(parsedSiswa.map(s => s.rombel).filter(r => r))];
        if (uniqueRombels.length > 1) {
          setAvailableRombels(uniqueRombels);
          setTempParsedSiswa(parsedSiswa);
          setSelectedRombelFilter(uniqueRombels.includes(kelas.rombelNama) ? kelas.rombelNama : uniqueRombels[0]);
          setImportWarnings(warnings);
          setRombelSelectModalOpen(true);
        } else {
          setImportWarnings(warnings);
          setPreviewList(parsedSiswa);
          setPreviewModalOpen(true);
        }
        
        // Reset file input agar bisa upload file yang sama lagi jika butuh
        e.target.value = null;
      } catch (parseError) {
        console.error(parseError);
        await alertAsync("Gagal membaca file Excel. Pastikan format file benar.");
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const confirmImport = async () => {
    setImporting(true);
    try {
      const response = await fetch(`/api/kelas/${classId}/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ siswaList: previewList }),
      });
      
      const data = await response.json();
      if (response.ok) {
        let msg = data.message || "Impor data berhasil!";
        if (data.skipped && data.skipped.length > 0) {
          msg += "\n\nCatatan (Beberapa siswa dilewati):\n" + data.skipped.map(s => `- ${s.name}: ${s.reason}`).join("\n");
        }
        triggerAlert(msg, () => {
          setPreviewModalOpen(false);
          fetchClassDetail();
        }, { title: data.skipped && data.skipped.length > 0 ? "Impor Berhasil dengan Catatan" : "Impor Berhasil" });
      } else {
        triggerAlert(data.error || "Gagal mengimpor data.", null, { title: "Impor Gagal", isDanger: true });
      }
    } catch (err) {
      console.error(err);
      triggerAlert("Terjadi kesalahan koneksi server saat mengimpor.", null, { title: "Galat Koneksi", isDanger: true });
    } finally {
      setImporting(false);
    }
  };

  if (loading) {
    return (
      <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <span className="spinner" style={{ width: "30px", height: "30px", border: "3px solid var(--primary)", borderTopColor: "transparent", borderRadius: "50%", display: "inline-block", animation: "spin 0.8s linear infinite" }}></span>
      </div>
    );
  }

  return (
    <>
      <div className="kelas-detail-stack" style={{ display: "flex", flexDirection: "column", gap: "24px", paddingBottom: "40px" }}>
      
      {/* Breadcrumbs */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
        <div style={{ display: "flex", gap: "8px", fontSize: "0.85rem", color: "var(--text-muted)", fontWeight: "500" }}>
          <Link href="/guru/kelas">📚 Daftar Kelas</Link>
          <span>/</span>
          <span style={{ color: "var(--text-primary)" }}>{kelas.nama}</span>
        </div>
        <button 
          onClick={() => setBackupModalOpen(true)}
          style={{ padding: "6px 12px", backgroundColor: "var(--bg-primary)", border: "1px solid var(--border-color)", borderRadius: "var(--radius-md)", display: "flex", alignItems: "center", gap: "6px", cursor: "pointer", transition: "all 0.2s", color: "var(--text-primary)", fontSize: "0.85rem", fontWeight: "600", boxShadow: "var(--shadow-sm)" }}
          onMouseOver={e => e.currentTarget.style.backgroundColor = "var(--bg-secondary)"}
          onMouseOut={e => e.currentTarget.style.backgroundColor = "var(--bg-primary)"}
          title="Backup & Pemulihan"
        >
          🛡️ <span className="hide-on-mobile">{latestBackupDate ? `Backup: ${latestBackupDate}` : 'Belum dibackup'}</span>
        </button>
      </div>

      {/* Warning Banner for Archived Class */}
      {kelas.archived && (
        <div style={{
          padding: "16px 20px",
          borderRadius: "var(--radius-sm)",
          backgroundColor: "rgba(100, 116, 139, 0.1)",
          border: "1px solid var(--border-color)",
          color: "var(--text-secondary)",
          display: "flex",
          alignItems: "center",
          gap: "12px",
          fontSize: "0.9rem",
          fontWeight: "600",
          boxShadow: "var(--shadow-sm)"
        }} className="animate-fade-in">
          <span style={{ fontSize: "1.4rem" }}>📁</span>
          <div>
            <strong>Kelas ini telah diarsipkan.</strong> Anda hanya dapat melihat data kelas dan tidak dapat melakukan pengeditan atau perubahan nilai.
          </div>
        </div>
      )}

      {/* Warning Banner for Missing Birth Dates */}
      {studentsWithoutBirthDate.length > 0 && (
        <div style={{
          padding: "14px 18px",
          borderRadius: "var(--radius-sm)",
          backgroundColor: "var(--warning-glow)",
          border: "1px solid rgba(245, 158, 11, 0.25)",
          color: "var(--text-primary)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "12px",
          fontSize: "0.9rem",
          fontWeight: "500",
          boxShadow: "var(--shadow-sm)"
        }} className="animate-fade-in">
          <div style={{ display: "flex", alignItems: "center", gap: "12px", flex: "1 1 280px" }}>
            <span style={{ fontSize: "1.4rem" }}>⚠️</span>
            <div>
              <strong>Lengkapi Tanggal Lahir Siswa!</strong> Terdapat <strong>{studentsWithoutBirthDate.length} siswa</strong> di kelas ini yang belum memiliki tanggal lahir yang valid. Silakan lengkapi agar siswa dapat melakukan <strong>cek nilai mandiri</strong> menggunakan NISN dan tanggal lahir mereka.
            </div>
          </div>
          <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => {
                setFilterMissingDobOnly(prev => !prev);
                if (activeTab !== "nilai") setActiveTab("nilai");
              }}
              className="btn"
              style={{
                padding: "7px 12px",
                fontSize: "0.78rem",
                fontWeight: "700",
                borderRadius: "var(--radius-sm)",
                backgroundColor: filterMissingDobOnly ? "var(--bg-primary)" : "#d97706",
                color: filterMissingDobOnly ? "var(--text-primary)" : "#ffffff",
                border: filterMissingDobOnly ? "1px solid var(--border-color)" : "none",
                cursor: "pointer",
                whiteSpace: "nowrap"
              }}
            >
              {filterMissingDobOnly ? "✕ Tampilkan Semua Siswa" : `🔍 Filter ${studentsWithoutBirthDate.length} Siswa Ini`}
            </button>
          </div>
        </div>
      )}

      {/* Main Header Card */}
      <div className="glass-card mobile-compact" style={{ position: "relative", zIndex: 50, display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "20px", borderLeft: "5px solid var(--primary)" }}>
        <div style={{ flex: "1 1 min-content" }}>
          <h2 style={{ fontSize: "1.8rem", fontWeight: "800", display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", lineHeight: "1.2", position: "relative" }}>
            <div className="class-switcher-dropdown" style={{ position: "relative" }}>
              <span 
                style={{ cursor: "pointer", display: "flex", alignItems: "center", gap: "6px", padding: "4px 8px", margin: "-4px -8px", borderRadius: "var(--radius-sm)", transition: "background 0.2s" }}
                onClick={() => setSwitcherOpen(!switcherOpen)}
                onMouseOver={e => e.currentTarget.style.backgroundColor = "var(--bg-secondary)"}
                onMouseOut={e => e.currentTarget.style.backgroundColor = "transparent"}
                title="Pindah Kelas Lain"
              >
                {kelas.nama} <span style={{ fontSize: "1rem", color: "var(--text-muted)" }}>▼</span>
              </span>
              
              {/* Desktop Class Switcher Dropdown */}
              {switcherOpen && (
                <div 
                  className="hide-on-mobile"
                  style={{
                    position: "absolute",
                    top: "100%",
                    left: 0,
                    marginTop: "8px",
                    background: "var(--bg-primary)",
                    border: "1px solid var(--border-color)",
                    borderRadius: "var(--radius-md)",
                    boxShadow: "var(--shadow-lg)",
                    zIndex: 1000,
                    width: "max-content",
                    minWidth: "220px",
                    maxHeight: "50vh",
                    overflowY: "auto"
                  }}
                >
                  <div style={{ padding: "10px 16px", borderBottom: "1px solid var(--border-color)", fontSize: "0.8rem", color: "var(--text-muted)", fontWeight: "700", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                    🚀 Pindah Kelas
                  </div>
                  {availableClasses.length > 0 ? availableClasses.map(c => (
                    <div 
                      key={c.id}
                      onClick={() => window.location.href = `/guru/kelas/${c.id}`}
                      style={{
                        padding: "12px 16px",
                        cursor: "pointer",
                        borderBottom: "1px solid var(--border-color)",
                        transition: "background 0.2s",
                        display: "flex",
                        flexDirection: "column",
                        gap: "2px"
                      }}
                      onMouseOver={e => e.currentTarget.style.backgroundColor = "var(--bg-secondary)"}
                      onMouseOut={e => e.currentTarget.style.backgroundColor = "transparent"}
                    >
                      <div style={{ fontWeight: "800", fontSize: "0.95rem", color: "var(--text-primary)" }}>{c.nama}</div>
                      <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", fontWeight: "500" }}>{c.mataPelajaran}</div>
                    </div>
                  )) : (
                    <div style={{ padding: "16px", fontSize: "0.85rem", color: "var(--text-muted)", textAlign: "center" }}>Tidak ada kelas lain</div>
                  )}
                </div>
              )}
            </div>
            
            {/* Desktop Click away listener overlay */}
            {switcherOpen && (
              <div 
                className="hide-on-mobile"
                style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, zIndex: 999 }}
                onClick={() => setSwitcherOpen(false)}
              />
            )}

            {/* Mobile Bottom Sheet Portal for Class Switcher */}
            {switcherOpen && typeof document !== 'undefined' && createPortal(
              <div className="hide-on-desktop" style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, zIndex: 99999 }}>
                <div 
                  style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.5)", backdropFilter: "blur(2px)" }}
                  onClick={() => setSwitcherOpen(false)}
                />
                <div style={{
                  position: "absolute",
                  bottom: 0,
                  left: 0,
                  right: 0,
                  maxHeight: "75vh",
                  background: "var(--bg-primary)",
                  borderRadius: "20px 20px 0 0",
                  display: "flex",
                  flexDirection: "column",
                  overflow: "hidden",
                  boxShadow: "0 -4px 25px rgba(0,0,0,0.25)",
                  animation: "slideUp 0.25s cubic-bezier(0.16, 1, 0.3, 1)"
                }}>
                  {/* Bottom sheet header */}
                  <div style={{ padding: "14px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid var(--border-color)", flexShrink: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <span style={{ fontSize: "1.1rem" }}>🚀</span>
                      <span style={{ fontWeight: "800", fontSize: "1rem", color: "var(--text-primary)" }}>Pindah Kelas Cepat</span>
                    </div>
                    <button 
                      onClick={() => setSwitcherOpen(false)}
                      style={{ background: "none", border: "none", fontSize: "1.2rem", color: "var(--text-muted)", cursor: "pointer", padding: "4px 8px", lineHeight: 1 }}
                    >
                      ✕
                    </button>
                  </div>
                  {/* Scrollable classes list */}
                  <div style={{ overflowY: "auto", flex: 1, WebkitOverflowScrolling: "touch", paddingBottom: "calc(20px + env(safe-area-inset-bottom, 16px))" }}>
                    {availableClasses.length > 0 ? availableClasses.map(c => (
                      <div 
                        key={c.id}
                        onClick={() => window.location.href = `/guru/kelas/${c.id}`}
                        style={{
                          padding: "16px 20px",
                          cursor: "pointer",
                          borderBottom: "1px solid var(--border-color)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          backgroundColor: "transparent",
                          transition: "background 0.15s"
                        }}
                        onMouseOver={e => e.currentTarget.style.backgroundColor = "var(--bg-secondary)"}
                        onMouseOut={e => e.currentTarget.style.backgroundColor = "transparent"}
                      >
                        <div style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
                          <span style={{ fontWeight: "800", fontSize: "1rem", color: "var(--text-primary)" }}>{c.nama}</span>
                          <span style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>{c.mataPelajaran || "Mata Pelajaran"}</span>
                        </div>
                        <span style={{ fontSize: "1.2rem", color: "var(--text-muted)" }}>›</span>
                      </div>
                    )) : (
                      <div style={{ padding: "30px 20px", fontSize: "0.9rem", color: "var(--text-muted)", textAlign: "center" }}>
                        Tidak ada kelas aktif lain yang tersedia.
                      </div>
                    )}
                  </div>
                </div>
              </div>,
              document.body
            )}
            

            <div style={{ position: "relative" }}>
              <button 
                onClick={() => setShareDropdownOpen(!shareDropdownOpen)}
                style={{ padding: "6px 10px", backgroundColor: "var(--bg-tertiary)", border: "1px solid var(--border-color)", borderRadius: "var(--radius-sm)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", transition: "background 0.2s", color: "var(--text-primary)" }}
                onMouseOver={e => e.currentTarget.style.backgroundColor = "var(--bg-secondary)"}
                onMouseOut={e => e.currentTarget.style.backgroundColor = "var(--bg-tertiary)"}
                title="Bagikan Kelas ke Siswa"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
                </svg>
              </button>
              
              {shareDropdownOpen && (
                <div style={{
                  position: "absolute",
                  top: "100%",
                  left: 0,
                  marginTop: "8px",
                  background: "var(--bg-primary)",
                  border: "1px solid var(--border-color)",
                  borderRadius: "var(--radius-md)",
                  boxShadow: "var(--shadow-lg)",
                  zIndex: 100,
                  width: "max-content",
                  minWidth: "200px",
                  display: "flex",
                  flexDirection: "column",
                  overflow: "hidden"
                }}>
                  <div style={{ padding: "10px 16px", borderBottom: "1px solid var(--border-color)", fontSize: "0.75rem", color: "var(--text-muted)", fontWeight: "700", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                    Kode: <span style={{ fontFamily: "monospace", color: "var(--primary)" }}>{kelas.id}</span>
                  </div>
                  <div 
                    onClick={async () => {
                      navigator.clipboard.writeText(kelas.id);
                      await alertAsync("Kode Kelas disalin!");
                      setShareDropdownOpen(false);
                    }}
                    style={{ padding: "12px 16px", cursor: "pointer", fontSize: "0.85rem", fontWeight: "600", display: "flex", alignItems: "center", gap: "8px", borderBottom: "1px solid var(--border-color)" }}
                    onMouseOver={e => e.currentTarget.style.backgroundColor = "var(--bg-secondary)"}
                    onMouseOut={e => e.currentTarget.style.backgroundColor = "transparent"}
                  >
                    📋 Salin Kode Kelas
                  </div>
                  <div 
                    onClick={async () => {
                      const shareLink = `${window.location.origin}/?kelas=${kelas.id}`;
                      navigator.clipboard.writeText(shareLink);
                      await alertAsync("Tautan Kelas disalin!");
                      setShareDropdownOpen(false);
                    }}
                    style={{ padding: "12px 16px", cursor: "pointer", fontSize: "0.85rem", fontWeight: "600", display: "flex", alignItems: "center", gap: "8px" }}
                    onMouseOver={e => e.currentTarget.style.backgroundColor = "var(--bg-secondary)"}
                    onMouseOut={e => e.currentTarget.style.backgroundColor = "transparent"}
                  >
                    🔗 Salin Tautan (Link)
                  </div>
                </div>
              )}
            </div>

            {shareDropdownOpen && (
              <div 
                style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, zIndex: 99 }}
                onClick={() => setShareDropdownOpen(false)}
              />
            )}

          </h2>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "8px", flexWrap: "wrap" }}>
            <p style={{ color: "var(--text-secondary)", margin: 0, fontWeight: "500", fontSize: "0.85rem" }}>
              {kelas.mataPelajaran} &bull; {kelas.tahunAjaran} ({kelas.semester || "Ganjil"})
            </p>
            {totalBobot === 100 && (
              <span
                className="badge badge-success"
                style={{ fontSize: "0.68rem", padding: "2px 8px", fontWeight: "700" }}
                title="Total bobot seluruh komponen sudah tepat 100%"
              >
                ✓ Bobot 100%
              </span>
            )}
          </div>
        </div>

        {/* Weights warning overview — hanya menonjol bila bobot belum 100% (Management by Exception) */}
        {totalBobot !== 100 && (
          <div style={{ display: "flex", alignItems: "flex-end", gap: "16px", flex: "0 0 auto" }}>
            <button
              type="button"
              onClick={handleOpenKolomModal}
              className="mobile-compact-stats"
              style={{ textAlign: "right", backgroundColor: "rgba(245, 158, 11, 0.08)", padding: "10px 14px", borderRadius: "var(--radius-md)", border: "1px solid rgba(245, 158, 11, 0.35)", cursor: "pointer" }}
              title="Klik untuk menyesuaikan bobot komponen agar totalnya tepat 100%"
            >
              <span style={{ fontSize: "0.7rem", color: "#d97706", fontWeight: "800", display: "block" }}>⚠️ TOTAL BOBOT BELUM 100%</span>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", justifyContent: "flex-end", marginTop: "3px", flexWrap: "wrap" }}>
                <span style={{ fontSize: "1.35rem", fontWeight: "800", color: "var(--warning)", lineHeight: "1" }}>
                  {totalBobot}%
                </span>
                <span className="badge badge-warning" style={{ fontSize: "0.65rem" }}>
                  Atur Bobot →
                </span>
              </div>
            </button>
          </div>
        )}
      </div>

      {/* Alert Komponen Nilai Belum Diatur */}
      {kelas.kolomNilai.length === 0 && (
        <div style={{
          padding: "24px",
          borderRadius: "var(--radius-sm)",
          backgroundColor: "var(--warning-glow)",
          border: "1px dashed rgba(245, 158, 11, 0.3)",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
          boxShadow: "0 4px 12px rgba(245, 158, 11, 0.05)"
        }} className="animate-fade-in">
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <span style={{ fontSize: "1.6rem", display: "flex", alignItems: "center" }}>⚠️</span>
            <div>
              <h4 style={{ fontSize: "1.05rem", fontWeight: "800", color: "var(--warning)" }}>
                Komponen Nilai Belum Dikonfigurasi
              </h4>
              <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", marginTop: "2px" }}>
                Kelas ini belum memiliki komponen atau kolom nilai (seperti UTS, UAS, Tugas) sehingga penilaian belum dapat diisi.
              </p>
            </div>
          </div>
          
          <div style={{ height: "1px", backgroundColor: "rgba(245, 158, 11, 0.15)", margin: "4px 0" }}></div>
          
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "12px" }}>
            <span style={{ fontSize: "0.8rem", color: "var(--text-muted)", fontWeight: "500" }}>
              💡 <strong>Langkah cepat:</strong> Klik tombol "Mulai Atur Komponen Sekarang" di sebelah kanan untuk menambahkan aspek/kolom baru.
            </span>
            <button
              onClick={() => {

                handleOpenKolomModal();
                const configCard = document.getElementById("konfigurasi-kelas");
                if (configCard) {
                  configCard.scrollIntoView({ behavior: 'smooth' });
                }
              }}
              className="btn"
              style={{
                padding: "8px 18px",
                fontSize: "0.85rem",
                backgroundColor: "var(--warning)",
                color: "#ffffff",
                border: "none",
                borderRadius: "var(--radius-sm)",
                fontWeight: "700",
                cursor: isLocked ? "not-allowed" : "pointer",
                opacity: isLocked ? 0.6 : 1,
                boxShadow: isLocked ? "none" : "0 4px 10px rgba(245, 158, 11, 0.2)"
              }}
            >
              ⚙️ Mulai Atur Komponen Sekarang
            </button>
          </div>
        </div>
      )}


      {/* Tab Navigation - Single Line Grid (No Scroll) */}
      {viewMode === 'tabs' ? (
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", width: "100%" }}>
          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))",
            gap: "4px",
            backgroundColor: "var(--bg-secondary)",
            padding: "4px",
            borderRadius: "var(--radius-md)",
            border: "1px solid var(--border-color)",
            flex: "1 1 320px",
            minWidth: 0
          }}>
            {[{ id: "nilai", label: "📊 Nilai" }, { id: "presensi", label: "📅 Presensi" }, { id: "analitik", label: "📈 Analitik" }, { id: "tindak-lanjut", label: "📢 Kendala" }].map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className="btn"
                style={{
                  padding: "8px",
                  fontSize: "0.8rem",
                  fontWeight: "700",
                  borderRadius: "var(--radius-sm)",
                  border: "none",
                  cursor: "pointer",
                  transition: "all 0.2s",
                  backgroundColor: activeTab === tab.id ? "var(--primary)" : "transparent",
                  color: activeTab === tab.id ? "#ffffff" : "var(--text-secondary)",
                  boxShadow: activeTab === tab.id ? "0 2px 8px rgba(59,130,246,0.35)" : "none",
                  whiteSpace: "nowrap",
                  justifyContent: "center",
                  display: "flex",
                  alignItems: "center"
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <ContextualHelpToggle
            isOpen={showContextHelp}
            onToggle={() => setShowContextHelp(prev => !prev)}
            label="Panduan Tab Ini"
          />
        </div>
      ) : (
        <div style={{ display: "flex", justifyContent: "flex-end", width: "100%" }}>
          <ContextualHelpToggle
            isOpen={showContextHelp}
            onToggle={() => setShowContextHelp(prev => !prev)}
            label="Panduan Tab Ini"
          />
        </div>
      )}

      {showContextHelp && (() => {
        const helpByTab = {
          nilai: {
            title: "Panduan Tab Buku Nilai",
            flowSummary: "Nilai yang Anda ketik di sini tersimpan otomatis, langsung dihitung ke Nilai Akhir, tampil di Analitik & Posko Remedial, serta siap dipetakan ke e-Rapor.",
            steps: [
              { title: "Atur Komponen & Bobot", desc: "Siapkan komponen (Tugas, UH, UTS, UAS) agar total bobot tepat 100%." },
              { title: "Ketik Nilai atau Mode Fokus", desc: "Isi langsung pada tabel, atau klik judul kolom untuk pengisian fokus di HP/laptop." },
              { title: "Cetak & Ekspor", desc: "Gunakan menu Cetak & Ekspor saat siap mencetak PDF, Excel, atau kirim ke e-Rapor." },
            ],
            tip: "Gunakan tombol Undo/Redo (↩️/↪️) atau Ctrl+Z bila salah mengetik nilai.",
          },
          presensi: {
            title: "Panduan Tab Presensi & Jurnal",
            flowSummary: "Absen harian Wali Kelas otomatis tampil di atas tabel. Data S/I/A/D langsung ditarik ke rekap nilai dan lembar Jurnal Mengajar.",
            steps: [
              { title: "Tambah Pertemuan", desc: "Klik ➕ Tambah Pertemuan atau gunakan 📷 Scan QR untuk absensi cepat." },
              { title: "Buka Gembok / Mode Fokus", desc: "Buka ikon gembok atau klik judul pertemuan agar tidak salah ketuk sel lain." },
              { title: "Catat Jurnal 1-Klik", desc: "Buka tombol 📖 Jurnal untuk menandai Terlaksana & mencetak PDF Jurnal siap tanda tangan." },
            ],
            tip: "Di HP, klik judul pertemuan untuk masuk ke tampilan daftar vertikal ramah jempol.",
          },
          analitik: {
            title: "Panduan Tab Analitik Kelas",
            flowSummary: "Grafik dan ringkasan dihitung otomatis dari Buku Nilai kelas ini — tidak perlu menghitung rata-rata manual di Excel.",
            steps: [
              { title: "Pantau Ketuntasan KKM", desc: "Lihat seberapa banyak siswa yang sudah tuntas dan distribusi predikat kelas." },
              { title: "Cek Komponen Terendah", desc: "Kenali materi/ujian mana yang nilainya paling banyak di bawah KKM." },
              { title: "Langsung Tindak Lanjut", desc: "Klik siswa atau komponen bermasalah untuk membuka Mode Fokus perbaikan." },
            ],
            tip: "Gunakan Mode Samaran (🙈) di bilah atas saat menampilkan layar lewat proyektor.",
          },
          "tindak-lanjut": {
            title: "Panduan Tab Kendala & Tindak Lanjut",
            flowSummary: "Daftar siswa yang belum tuntas atau mengajukan klarifikasi ditarik langsung dari Buku Nilai dan Portal Siswa.",
            steps: [
              { title: "Periksa Antrean Kendala", desc: "Lihat tiket klarifikasi nilai, nilai kosong, dan siswa yang memerlukan perhatian." },
              { title: "Tindak Lanjut / Remedial", desc: "Perbaiki nilai atau tanggapi kendala langsung tanpa berpindah-pindah menu." },
              { title: "Sinkron Otomatis", desc: "Setelah nilai diperbaiki, tiket terkait otomatis tertutup dan status siswa diperbarui." },
            ],
            tip: "Untuk menangani remedial dari banyak kelas sekaligus, buka menu Posko Remedial.",
          },
        };
        const cfg = helpByTab[activeTab] || helpByTab.nilai;
        return (
          <ContextualHelpPanel
            isOpen={showContextHelp}
            title={cfg.title}
            flowSummary={cfg.flowSummary}
            steps={cfg.steps}
            tip={cfg.tip}
            onClose={() => setShowContextHelp(false)}
            actionSlot={
              <button
                type="button"
                onClick={() => setPanduanModalOpen(true)}
                className="btn btn-secondary"
                style={{ padding: "4px 10px", fontSize: "0.74rem", fontWeight: "700" }}
              >
                📖 Panduan Lengkap
              </button>
            }
          />
        );
      })()}

      {/* Back Button for Dashboard Mode */}
      {viewMode === 'dashboard' && activeTab !== 'dashboard' && (
        <div style={{ display: "flex", marginBottom: "8px" }}>
          <button 
            onClick={() => setActiveTab('dashboard')}
            className="btn"
            style={{ display: "inline-flex", alignItems: "center", gap: "8px", padding: "8px 16px", backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border-color)", color: "var(--text-primary)", fontWeight: "600", borderRadius: "var(--radius-md)" }}
          >
            ← Kembali ke Menu Kelas
          </button>
        </div>
      )}

      {/* Dashboard Cards Content */}
      {activeTab === 'dashboard' && viewMode === 'dashboard' && (
        <div className="animate-fade-in" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: "20px", marginTop: "12px" }}>
          {[
            { id: "nilai", icon: "📊", title: "Manajemen Nilai", desc: "Kelola kolom, aspek penilaian, dan daftar nilai siswa." },
            { id: "presensi", icon: "📅", title: "Presensi Siswa", desc: "Isi dan pantau kehadiran siswa untuk mapel Anda." },
            { id: "analitik", icon: "📈", title: "Analitik Kelas", desc: "Lihat statistik, peringkat, dan tren nilai." },
            { id: "tindak-lanjut", label: "📢 Kendala", icon: "📢", title: "Kendala & Tindak Lanjut", desc: "Daftar siswa perlu perhatian, laporan wali kelas, dan rekap aksi." }
          ].map(menu => (
            <div 
              key={menu.id}
              onClick={() => setActiveTab(menu.id)}
              className="glass-card"
              style={{ padding: "24px", cursor: "pointer", transition: "all 0.2s", display: "flex", alignItems: "center", gap: "16px", border: "1px solid var(--border-color)" }}
              onMouseOver={(e) => { e.currentTarget.style.borderColor = "var(--primary)"; e.currentTarget.style.transform = "translateY(-2px)"; }}
              onMouseOut={(e) => { e.currentTarget.style.borderColor = "var(--border-color)"; e.currentTarget.style.transform = "none"; }}
            >
              <div style={{ fontSize: "2.5rem", backgroundColor: "var(--bg-secondary)", width: "64px", height: "64px", borderRadius: "var(--radius-md)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                {menu.icon}
              </div>
              <div>
                <h4 style={{ margin: "0 0 6px", fontSize: "1.05rem", fontWeight: "800", color: "var(--text-primary)", lineHeight: "1.2" }}>{menu.title}</h4>
                <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--text-muted)", lineHeight: "1.4" }}>{menu.desc}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ============= ANALITIK & PERINGKAT TAB ============= */}
      {activeTab === "analitik" && (
        <AnalitikTab
          kelas={kelas}
          analyticsData={analyticsData}
          maskName={maskName}
          maskNisn={maskNisn}
          isGeneratingOverview={isGeneratingOverview}
          handleDownloadOverview={handleDownloadOverview}
          onOpenFocusStudent={(s) => handleOpenFocusStudent(s, "nilai")}
          onOpenFocusColumn={(col, target) => {
            setFocusColumnSettingsOpen(false);
            const targetName = col.isGroup ? `${col.nama} - ${target.nama}` : target.nama;
            setFocusColumn({ type: "nilai", id: target.id, nama: targetName, maxVal: 100 });
          }}
        />
      )}

      {/* ============= TINDAK LANJUT TAB ============= */}
      {activeTab === "tindak-lanjut" && (
        <KendalaTab
          kelas={kelas}
          analyticsData={analyticsData}
          guruProfile={guruProfile}
          totalBobot={totalBobot}
          maskName={maskName}
          laporanKendalaMode={laporanKendalaMode}
          setLaporanKendalaMode={setLaporanKendalaMode}
          allKendalaKomponen={allKendalaKomponen}
          activeKendalaKomponenIds={activeKendalaKomponenIds}
          isFilterKendalaActive={isFilterKendalaActive}
          isFilterKendalaOpen={isFilterKendalaOpen}
          setIsFilterKendalaOpen={setIsFilterKendalaOpen}
          filterKendalaRef={filterKendalaRef}
          toggleKendalaKomponen={toggleKendalaKomponen}
          selectAllKendalaKomponen={selectAllKendalaKomponen}
          deselectAllKendalaKomponen={deselectAllKendalaKomponen}
          showStatusNilaiAkhir={showStatusNilaiAkhir}
          setShowStatusNilaiAkhir={setShowStatusNilaiAkhir}
          showKehadiran={showKehadiran}
          setShowKehadiran={setShowKehadiran}
          laporanTheme={laporanTheme}
          setLaporanTheme={setLaporanTheme}
          getVisibleProblematicStudents={getVisibleProblematicStudents}
          onOpenFocusStudent={(s) => handleOpenFocusStudent(s, "nilai")}
          onOpenSkemaSettings={handleOpenKolomModal}
          alertAsync={alertAsync}
        />
      )}

      {/* ============= PRESENSI TAB ============= */}
      {activeTab === "presensi" && (
        <PresensiTab
          kelas={kelas}
          setKelas={setKelas}
          sortedStudents={sortedStudents}
          sortedPertemuan={sortedPertemuan}
          presensiStats={presensiStats}
          saveStatus={saveStatus}
          selectedNisns={selectedNisns}
          handleSelectAllStudents={handleSelectAllStudents}
          handleSelectStudent={handleSelectStudent}
          isNamaColumnExpanded={isNamaColumnExpanded}
          toggleNamaExpand={toggleNamaExpand}
          formatNameForMobile={formatNameForMobile}
          unlockedPertemuanIds={unlockedPertemuanIds}
          togglePertemuanLock={togglePertemuanLock}
          onMarkAllPresent={handleMarkAllPresentForPertemuan}
          isMarkingAllPresent={isMarkingAllPresent}
          onLockAllPertemuan={() => setUnlockedPertemuanIds([])}
          handleLockedAction={handleLockedAction}
          handleOpenAddPertemuan={handleOpenAddPertemuan}
          handleOpenEditPertemuan={handleOpenEditPertemuan}
          handlePresensiCellClick={handlePresensiCellClick}
          handlePresensiContextMenu={handlePresensiContextMenu}
          openRadialMenu={openRadialMenu}
          touchTimerRef={touchTimerRef}
          setQrModalOpen={setQrModalOpen}
          setAgendaModalOpen={setAgendaModalOpen}
          setFocusColumn={setFocusColumn}
          alertAsync={alertAsync}
          triggerConfirm={triggerConfirm}
          triggerAlert={triggerAlert}
          renderQuickStartWizard={renderQuickStartWizard}
        />
      )}

      {/* ============= NILAI TAB (existing gradebook) ============= */}
      {activeTab !== "nilai" ? null : (
      <>
      {/* Table: Main Spreadsheet Gradebook */}
      <div 
        className={`glass-card buku-nilai-card ${isFocusCard ? "buku-nilai-focus-card" : ""}`} 
        style={{ 
          padding: isFocusCard ? "16px 0 0 0" : "20px 0", 
          overflow: "hidden",
          ...(isFocusCard ? {
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            width: "100vw",
            height: "100dvh",
            maxHeight: "100dvh",
            maxWidth: "100vw",
            zIndex: 250,
            borderRadius: 0,
            margin: 0,
            backgroundColor: "var(--bg-primary)",
            display: "flex",
            flexDirection: "column",
          } : {})
        }}
      >
        
        <div className="buku-nilai-header" style={{ padding: "0 24px 16px 24px", display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px", flexShrink: 0 }}>
          <div className="buku-nilai-title" style={{ flex: "1 1 200px" }}>
            {(() => {
              const badgeState = deriveSaveBadgeState(saveStatus);
              return (
                <>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginBottom: "4px" }}>
                    <h4 style={{ fontSize: "1.25rem", fontWeight: "800", margin: 0 }}>📊 Buku Nilai Kelas</h4>
                    {isFocusCard && (
                      <span style={{ fontSize: "0.72rem", padding: "2px 8px", borderRadius: "12px", backgroundColor: "var(--primary-glow)", color: "var(--primary)", fontWeight: "700" }}>
                        Mode Fokus
                      </span>
                    )}
                    <SaveStatusBadge
                      status={badgeState.status}
                      savingCount={badgeState.savingCount}
                      failedCount={badgeState.failedCount}
                      idleLabel="Tersimpan otomatis"
                      savedLabel="Tersimpan otomatis"
                      compact
                    />
                    {undoRedoToast && (
                      <span style={{ fontSize: "0.7rem", padding: "2px 8px", borderRadius: "999px", backgroundColor: "rgba(59, 130, 246, 0.12)", color: "var(--primary)", fontWeight: "700" }}>
                        {undoRedoToast}
                      </span>
                    )}
                    {!kelas?.archived && !isLocked && (
                      <div style={{ display: "inline-flex", alignItems: "center", gap: "4px", marginLeft: "2px" }}>
                        <button
                          type="button"
                          onClick={() => handleUndoRedoGrade("undo")}
                          disabled={gradeUndoStack.length === 0}
                          title={gradeUndoStack.length > 0 ? `Urungkan: ${gradeUndoStack[gradeUndoStack.length - 1].label} (Ctrl+Z)` : "Urungkan perubahan nilai (Ctrl+Z)"}
                          aria-label="Urungkan perubahan nilai"
                          style={{
                            padding: "2px 7px",
                            borderRadius: "6px",
                            border: "1px solid var(--border-color)",
                            backgroundColor: "var(--bg-secondary)",
                            color: gradeUndoStack.length > 0 ? "var(--text-primary)" : "var(--text-muted)",
                            fontSize: "0.72rem",
                            fontWeight: "700",
                            cursor: gradeUndoStack.length > 0 ? "pointer" : "not-allowed",
                            opacity: gradeUndoStack.length > 0 ? 1 : 0.45,
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "3px",
                          }}
                        >
                          <span>↩️</span>
                          {gradeUndoStack.length > 0 && <span>{gradeUndoStack.length}</span>}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUndoRedoGrade("redo")}
                          disabled={gradeRedoStack.length === 0}
                          title={gradeRedoStack.length > 0 ? `Ulangi: ${gradeRedoStack[gradeRedoStack.length - 1].label} (Ctrl+Y)` : "Ulangi perubahan nilai (Ctrl+Y)"}
                          aria-label="Ulangi perubahan nilai"
                          style={{
                            padding: "2px 7px",
                            borderRadius: "6px",
                            border: "1px solid var(--border-color)",
                            backgroundColor: "var(--bg-secondary)",
                            color: gradeRedoStack.length > 0 ? "var(--text-primary)" : "var(--text-muted)",
                            fontSize: "0.72rem",
                            fontWeight: "700",
                            cursor: gradeRedoStack.length > 0 ? "pointer" : "not-allowed",
                            opacity: gradeRedoStack.length > 0 ? 1 : 0.45,
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "3px",
                          }}
                        >
                          <span>↪️</span>
                          {gradeRedoStack.length > 0 && <span>{gradeRedoStack.length}</span>}
                        </button>
                      </div>
                    )}
                  </div>
                </>
              );
            })()}
          </div>
          
          {/* Action Toolbar — Adaptif cerdas sesuai fase semester & status aktual kelas */}
          {(() => {
            const isPhaseAwal = effectiveClassPhase.phase === "awal";
            const isPhaseAkhir = effectiveClassPhase.phase === "akhir";
            const showAddSiswaOnBar =
              isPhaseAwal || !kelas?.siswa || kelas.siswa.length === 0;
            const showAddKomponenOnBar =
              !isPhaseAkhir || !kelas?.kolomNilai || kelas.kolomNilai.length === 0;
            const showPhotoOnBar =
              studentPhotoInsights.studentUploaded > 0 ||
              (isPhaseAwal &&
                studentPhotoInsights.total > 0 &&
                studentPhotoInsights.missing > 0);
            const hasActiveAnnouncement = Boolean(
              kelas?.skemaPenilaian?.pengumumanKelas?.teks
            );
            const openAnnouncementModal = () => {
              setAnnouncementDraft(
                kelas?.skemaPenilaian?.pengumumanKelas?.teks || ""
              );
              setAnnouncementModalOpen(true);
            };

            return (
              <div
                className="buku-nilai-actions"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  flexWrap: "wrap",
                  overflow: "visible",
                  paddingBottom: "4px",
                }}
              >
                {isFocusCard && (
                  <button
                    onClick={() => setFocusCardMode(false)}
                    className="btn btn-outline"
                    style={{
                      width: "auto",
                      padding: "6px 10px",
                      fontSize: "0.78rem",
                      fontWeight: "700",
                      borderRadius: "6px",
                      display: "flex",
                      alignItems: "center",
                      gap: "4px",
                      color: "var(--danger)",
                      borderColor: "var(--danger)",
                    }}
                    title="Keluar dari Mode Fokus Layar Penuh (Esc)"
                  >
                    ✕ <span className="hide-on-mobile">Keluar Fokus</span>
                  </button>
                )}

                {showAddSiswaOnBar && (
                  <button
                    onClick={() => {
                      setKelolaSiswaTab("tambah");
                      setKelolaSiswaModalOpen(true);
                    }}
                    className={`hide-on-mobile ${
                      !kelas?.siswa || kelas.siswa.length === 0
                        ? "btn btn-primary"
                        : "btn btn-outline"
                    }`}
                    style={{
                      width: "auto",
                      padding: "6px 11px",
                      fontSize: "0.78rem",
                      fontWeight: "700",
                      borderRadius: "6px",
                      display: "flex",
                      alignItems: "center",
                      gap: "5px",
                      whiteSpace: "nowrap",
                      boxShadow:
                        !kelas?.siswa || kelas.siswa.length === 0
                          ? "0 0 0 4px rgba(59,130,246,0.2)"
                          : "none",
                      animation:
                        !kelas?.siswa || kelas.siswa.length === 0
                          ? "pulse-soft 2s infinite"
                          : "none",
                    }}
                  >
                    + Siswa
                  </button>
                )}

                {showAddKomponenOnBar && (
                  <button
                    onClick={() => {
                      handleOpenKolomModal();
                    }}
                    className={`hide-on-mobile ${
                      !kelas?.kolomNilai || kelas.kolomNilai.length === 0
                        ? "btn btn-primary"
                        : "btn btn-outline"
                    }`}
                    style={{
                      width: "auto",
                      padding: "6px 11px",
                      fontSize: "0.78rem",
                      fontWeight: "700",
                      borderRadius: "6px",
                      display: "flex",
                      alignItems: "center",
                      gap: "5px",
                      whiteSpace: "nowrap",
                      boxShadow:
                        !kelas?.kolomNilai || kelas.kolomNilai.length === 0
                          ? "0 0 0 4px rgba(59,130,246,0.2)"
                          : "none",
                      animation:
                        !kelas?.kolomNilai || kelas.kolomNilai.length === 0
                          ? "pulse-soft 2s infinite"
                          : "none",
                    }}
                  >
                    + Tugas / Nilai
                  </button>
                )}

                {isPhaseAkhir && (
                  <>
                    <button
                      onClick={() => {
                        setCetakEksporTab("laporan");
                        setCetakEksporModalOpen(true);
                      }}
                      className="hide-on-mobile btn btn-primary"
                      style={{
                        width: "auto",
                        padding: "6px 12px",
                        fontSize: "0.78rem",
                        fontWeight: "700",
                        borderRadius: "6px",
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                        whiteSpace: "nowrap",
                      }}
                      title="Cetak laporan, kartu, integrasi e-Rapor & ekspor Excel"
                    >
                      🖨️ Cetak &amp; Ekspor
                    </button>
                    <button
                      onClick={() => setNormModalOpen(true)}
                      disabled={kelas.archived}
                      className="hide-on-mobile btn btn-outline"
                      style={{
                        width: "auto",
                        padding: "6px 11px",
                        fontSize: "0.78rem",
                        fontWeight: "700",
                        borderRadius: "6px",
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                        whiteSpace: "nowrap",
                        opacity: kelas.archived ? 0.5 : 1,
                      }}
                      title="Buka Normalisasi Nilai Akhir"
                    >
                      ⚖️ Normalisasi
                    </button>
                    <button
                      onClick={() => setClosingWizardOpen(true)}
                      className="hide-on-mobile btn btn-outline"
                      style={{
                        width: "auto",
                        padding: "6px 10px",
                        fontSize: "0.78rem",
                        fontWeight: "700",
                        borderRadius: "6px",
                        display: "flex",
                        alignItems: "center",
                        gap: "5px",
                        whiteSpace: "nowrap",
                      }}
                      title="Studio Olah Nilai Akhir, Simulasi Katrol & Alur Semester"
                    >
                      ⚡ Olah Nilai
                    </button>
                  </>
                )}

                {showPhotoOnBar && (
                  <button
                    onClick={() => setPhotoManagerOpen(true)}
                    className="hide-on-mobile btn btn-outline"
                    style={{
                      width: "auto",
                      padding: "6px 10px",
                      fontSize: "0.78rem",
                      fontWeight: "700",
                      borderRadius: "6px",
                      display: "flex",
                      alignItems: "center",
                      gap: "5px",
                      whiteSpace: "nowrap",
                      borderColor:
                        studentPhotoInsights.studentUploaded > 0
                          ? "rgba(16, 185, 129, 0.45)"
                          : undefined,
                      backgroundColor:
                        studentPhotoInsights.studentUploaded > 0
                          ? "rgba(16, 185, 129, 0.08)"
                          : undefined,
                      color:
                        studentPhotoInsights.studentUploaded > 0
                          ? "#059669"
                          : undefined,
                    }}
                    title="Kelola & upload massal foto profil siswa"
                  >
                    📷 <span>Foto Siswa</span>
                    {studentPhotoInsights.studentUploaded > 0 && (
                      <span
                        style={{
                          fontSize: "0.68rem",
                          fontWeight: "800",
                          padding: "1px 6px",
                          borderRadius: "999px",
                          backgroundColor: "#10b981",
                          color: "#fff",
                        }}
                      >
                        {studentPhotoInsights.studentUploaded}
                      </span>
                    )}
                  </button>
                )}

                <button
                  onClick={() => setClarificationModalOpen(true)}
                  className="btn btn-outline"
                  style={{
                    width: "auto",
                    padding: pendingClarificationCount > 0 ? "6px 10px" : "6px 9px",
                    fontSize: "0.78rem",
                    fontWeight: "700",
                    borderRadius: "6px",
                    display: "flex",
                    alignItems: "center",
                    gap: "5px",
                    whiteSpace: "nowrap",
                    borderColor:
                      pendingClarificationCount > 0
                        ? "rgba(245, 158, 11, 0.55)"
                        : undefined,
                    backgroundColor:
                      pendingClarificationCount > 0
                        ? "rgba(245, 158, 11, 0.1)"
                        : undefined,
                    color: pendingClarificationCount > 0 ? "#b45309" : undefined,
                  }}
                  title={
                    pendingClarificationCount > 0
                      ? `${pendingClarificationCount} tiket klarifikasi / susulan menunggu`
                      : "Tiket klarifikasi & pengajuan susulan siswa (tidak ada antrean)"
                  }
                  aria-label="Tiket klarifikasi dan susulan siswa"
                >
                  📩
                  {pendingClarificationCount > 0 && (
                    <>
                      <span className="hide-on-mobile">Tiket</span>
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
                        {pendingClarificationCount}
                      </span>
                    </>
                  )}
                </button>

                <TableDensityControl
                  density={tableDensity}
                  onChange={handleChangeTableDensity}
                  compact
                />

                <button
                  type="button"
                  onClick={() => {
                    compactInputTouchedRef.current = true;
                    setCompactInputMode((prev) => !prev);
                  }}
                  className="btn btn-secondary hide-on-mobile"
                  style={{
                    width: "auto",
                    padding: "6px 9px",
                    fontSize: "0.74rem",
                    fontWeight: "700",
                    borderRadius: "7px",
                    whiteSpace: "nowrap",
                    flexShrink: 0,
                    minHeight: "32px",
                    backgroundColor: !compactInputMode
                      ? "var(--primary-glow)"
                      : undefined,
                    color: !compactInputMode ? "var(--primary)" : undefined,
                    borderColor: !compactInputMode
                      ? "var(--primary)"
                      : undefined,
                  }}
                  title="Tampilkan/sembunyikan kolom NISN & Tanggal Lahir agar lebih banyak kolom nilai muat di layar"
                  aria-pressed={!compactInputMode}
                >
                  🪪 NISN &amp; Tgl
                </button>

                <button
                  onClick={() => setFocusCardMode((prev) => !prev)}
                  className="btn btn-secondary"
                  style={{
                    width: "auto",
                    padding: "6px 10px",
                    fontSize: "0.85rem",
                    fontWeight: "700",
                    borderRadius: "6px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    whiteSpace: "nowrap",
                    flexShrink: 0,
                    backgroundColor: isFocusCard
                      ? "var(--primary-glow)"
                      : undefined,
                    color: isFocusCard ? "var(--primary)" : undefined,
                    borderColor: isFocusCard ? "var(--primary)" : undefined,
                  }}
                  title={
                    isFocusCard
                      ? "Keluar Mode Fokus Layar Penuh (Esc)"
                      : "Mode Fokus Layar Penuh / Kiosk"
                  }
                  aria-pressed={isFocusCard}
                  aria-label={
                    isFocusCard
                      ? "Keluar Mode Fokus Layar Penuh"
                      : "Aktifkan Mode Fokus Layar Penuh"
                  }
                >
                  {isFocusCard ? "🗗" : "⛶"}
                </button>

                <div style={{ position: "relative" }}>
                  <button
                    onClick={() =>
                      setSettingsDropdownOpen(!settingsDropdownOpen)
                    }
                    className="btn btn-secondary"
                    style={{
                      width: "auto",
                      padding: "6px 9px",
                      fontSize: "0.9rem",
                      borderRadius: "6px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                    title="Menu & Tampilan"
                    aria-label="Menu lainnya dan tampilan"
                  >
                    ⋮
                  </button>

                  {settingsDropdownOpen && (
                    <>
                      {/* Desktop Backdrop */}
                      <div
                        className="hide-on-mobile"
                        onClick={() => setSettingsDropdownOpen(false)}
                        style={{ position: "fixed", inset: 0, zIndex: 99 }}
                      />
                      {/* Desktop Dropdown */}
                      <div
                        className="hide-on-mobile"
                        style={{
                          position: "absolute",
                          top: "100%",
                          right: 0,
                          marginTop: "8px",
                          background: "var(--bg-primary)",
                          border: "1px solid var(--border-color)",
                          borderRadius: "var(--radius-md)",
                          boxShadow: "var(--shadow-lg)",
                          zIndex: 100,
                          width: "max-content",
                          minWidth: "260px",
                          maxHeight: "75vh",
                          overflowY: "auto",
                          display: "flex",
                          flexDirection: "column",
                        }}
                      >
                        <div
                          style={{
                            padding: "10px 14px",
                            borderBottom: "1px solid var(--border-color)",
                            backgroundColor: "var(--bg-secondary)",
                          }}
                        >
                          <div
                            style={{
                              fontSize: "0.68rem",
                              fontWeight: "800",
                              textTransform: "uppercase",
                              letterSpacing: "0.04em",
                              color: "var(--text-muted)",
                              marginBottom: "8px",
                            }}
                          >
                            Tampilan Tabel
                          </div>
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: "10px",
                              marginBottom: "8px",
                            }}
                          >
                            <span
                              style={{
                                fontSize: "0.82rem",
                                fontWeight: "600",
                                color: "var(--text-primary)",
                              }}
                            >
                              📐 Ukuran
                            </span>
                            <div
                              role="group"
                              aria-label="Ukuran tampilan tabel nilai"
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                padding: "2px",
                                borderRadius: "7px",
                                backgroundColor: "var(--bg-tertiary)",
                                border: "1px solid var(--border-color)",
                                gap: "2px",
                              }}
                            >
                              {TABLE_DENSITY_OPTIONS.map((opt) => {
                                const active = tableDensity === opt.id;
                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() =>
                                      handleChangeTableDensity(opt.id)
                                    }
                                    title={opt.title}
                                    style={{
                                      padding: "4px 9px",
                                      borderRadius: "5px",
                                      border: "none",
                                      fontSize: "0.72rem",
                                      fontWeight: "700",
                                      cursor: "pointer",
                                      backgroundColor: active
                                        ? "var(--primary)"
                                        : "transparent",
                                      color: active
                                        ? "#ffffff"
                                        : "var(--text-secondary)",
                                    }}
                                  >
                                    {opt.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              compactInputTouchedRef.current = true;
                              setCompactInputMode((prev) => !prev);
                            }}
                            style={{
                              width: "100%",
                              padding: "6px 9px",
                              borderRadius: "7px",
                              border: compactInputMode
                                ? "1px solid var(--primary)"
                                : "1px solid var(--border-color)",
                              backgroundColor: compactInputMode
                                ? "var(--primary-glow)"
                                : "var(--bg-primary)",
                              color: compactInputMode
                                ? "var(--primary)"
                                : "var(--text-primary)",
                              fontSize: "0.78rem",
                              fontWeight: "700",
                              cursor: "pointer",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: "8px",
                            }}
                          >
                            <span>⚡ Mode Ringkas (Sembunyikan NISN)</span>
                            <span
                              style={{ fontSize: "0.68rem", fontWeight: "800" }}
                            >
                              {compactInputMode ? "ON" : "OFF"}
                            </span>
                          </button>
                        </div>

                        {(!showAddSiswaOnBar ||
                          !showAddKomponenOnBar ||
                          !isPhaseAkhir) && (
                          <div
                            style={{
                              padding: "7px 14px 4px",
                              fontSize: "0.66rem",
                              fontWeight: "800",
                              textTransform: "uppercase",
                              letterSpacing: "0.05em",
                              color: "var(--text-muted)",
                              backgroundColor: "var(--bg-secondary)",
                              borderBottom: "1px solid var(--border-color)",
                            }}
                          >
                            Kelola Kelas
                          </div>
                        )}
                        {!showAddSiswaOnBar && (
                          <div
                            onClick={() => {
                              setSettingsDropdownOpen(false);
                              setKelolaSiswaTab("tambah");
                              setKelolaSiswaModalOpen(true);
                            }}
                            style={{
                              padding: "10px 14px",
                              cursor: "pointer",
                              fontSize: "0.84rem",
                              fontWeight: "600",
                              display: "flex",
                              alignItems: "center",
                              gap: "10px",
                              borderBottom: "1px solid var(--border-color)",
                              color: "var(--text-primary)",
                            }}
                            onMouseOver={(e) =>
                              (e.currentTarget.style.backgroundColor =
                                "var(--bg-secondary)")
                            }
                            onMouseOut={(e) =>
                              (e.currentTarget.style.backgroundColor =
                                "transparent")
                            }
                          >
                            <span style={{ width: "22px", textAlign: "center", flexShrink: 0 }}>👤</span>
                            <span>+ Siswa</span>
                          </div>
                        )}
                        {!showAddKomponenOnBar && (
                          <div
                            onClick={() => {
                              setSettingsDropdownOpen(false);
                              handleOpenKolomModal();
                            }}
                            style={{
                              padding: "10px 14px",
                              cursor: "pointer",
                              fontSize: "0.84rem",
                              fontWeight: "600",
                              display: "flex",
                              alignItems: "center",
                              gap: "10px",
                              borderBottom: "1px solid var(--border-color)",
                              color: "var(--text-primary)",
                            }}
                            onMouseOver={(e) =>
                              (e.currentTarget.style.backgroundColor =
                                "var(--bg-secondary)")
                            }
                            onMouseOut={(e) =>
                              (e.currentTarget.style.backgroundColor =
                                "transparent")
                            }
                          >
                            <span style={{ width: "22px", textAlign: "center", flexShrink: 0 }}>📊</span>
                            <span>+ Komponen</span>
                          </div>
                        )}
                        {!isPhaseAkhir && (
                          <>
                            <div
                              onClick={() => {
                                setSettingsDropdownOpen(false);
                                setCetakEksporTab("laporan");
                                setCetakEksporModalOpen(true);
                              }}
                              style={{
                                padding: "10px 14px",
                                cursor: "pointer",
                                fontSize: "0.84rem",
                                fontWeight: "600",
                                display: "flex",
                                alignItems: "center",
                                gap: "10px",
                                borderBottom: "1px solid var(--border-color)",
                                color: "var(--text-primary)",
                              }}
                              onMouseOver={(e) =>
                                (e.currentTarget.style.backgroundColor =
                                  "var(--bg-secondary)")
                              }
                              onMouseOut={(e) =>
                                (e.currentTarget.style.backgroundColor =
                                  "transparent")
                              }
                            >
                              <span style={{ width: "22px", textAlign: "center", flexShrink: 0 }}>🖨️</span>
                              <span>Cetak &amp; Ekspor</span>
                            </div>
                            <div
                              onClick={() => {
                                setSettingsDropdownOpen(false);
                                if (!kelas.archived) setNormModalOpen(true);
                              }}
                              style={{
                                padding: "10px 14px",
                                cursor: kelas.archived
                                  ? "not-allowed"
                                  : "pointer",
                                fontSize: "0.84rem",
                                fontWeight: "600",
                                display: "flex",
                                alignItems: "center",
                                gap: "10px",
                                borderBottom: "1px solid var(--border-color)",
                                color: "var(--text-primary)",
                                opacity: kelas.archived ? 0.5 : 1,
                              }}
                              onMouseOver={(e) => {
                                if (!kelas.archived)
                                  e.currentTarget.style.backgroundColor =
                                    "var(--bg-secondary)";
                              }}
                              onMouseOut={(e) =>
                                (e.currentTarget.style.backgroundColor =
                                  "transparent")
                              }
                            >
                              <span style={{ width: "22px", textAlign: "center", flexShrink: 0 }}>⚖️</span>
                              <span>Normalisasi Nilai</span>
                            </div>
                            <div
                              onClick={() => {
                                setSettingsDropdownOpen(false);
                                setClosingWizardOpen(true);
                              }}
                              style={{
                                padding: "10px 14px",
                                cursor: "pointer",
                                fontSize: "0.84rem",
                                fontWeight: "600",
                                display: "flex",
                                alignItems: "center",
                                gap: "10px",
                                borderBottom: "1px solid var(--border-color)",
                                color: "var(--text-primary)",
                              }}
                              onMouseOver={(e) =>
                                (e.currentTarget.style.backgroundColor =
                                  "var(--bg-secondary)")
                              }
                              onMouseOut={(e) =>
                                (e.currentTarget.style.backgroundColor =
                                  "transparent")
                              }
                            >
                              <span style={{ width: "22px", textAlign: "center", flexShrink: 0 }}>⚡</span>
                              <span>Studio Olah Nilai Akhir</span>
                            </div>
                          </>
                        )}

                        <div
                          style={{
                            padding: "7px 14px 4px",
                            fontSize: "0.66rem",
                            fontWeight: "800",
                            textTransform: "uppercase",
                            letterSpacing: "0.05em",
                            color: "var(--text-muted)",
                            backgroundColor: "var(--bg-secondary)",
                            borderBottom: "1px solid var(--border-color)",
                          }}
                        >
                          Komunikasi &amp; Alat
                        </div>
                        <div
                          onClick={() => {
                            setSettingsDropdownOpen(false);
                            openAnnouncementModal();
                          }}
                          style={{
                            padding: "10px 14px",
                            cursor: "pointer",
                            fontSize: "0.84rem",
                            fontWeight: "600",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "10px",
                            borderBottom: "1px solid var(--border-color)",
                            color: "var(--text-primary)",
                          }}
                          onMouseOver={(e) =>
                            (e.currentTarget.style.backgroundColor =
                              "var(--bg-secondary)")
                          }
                          onMouseOut={(e) =>
                            (e.currentTarget.style.backgroundColor =
                              "transparent")
                          }
                        >
                          <span style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                            <span style={{ width: "22px", textAlign: "center", flexShrink: 0 }}>📢</span>
                            <span>Info / Pengumuman Kelas</span>
                          </span>
                          {hasActiveAnnouncement && (
                            <span
                              style={{
                                fontSize: "0.68rem",
                                fontWeight: "800",
                                padding: "1px 6px",
                                borderRadius: "999px",
                                backgroundColor: "rgba(59, 130, 246, 0.14)",
                                color: "var(--primary)",
                              }}
                            >
                              Aktif
                            </span>
                          )}
                        </div>
                        {!showPhotoOnBar && (
                          <div
                            onClick={() => {
                              setSettingsDropdownOpen(false);
                              setPhotoManagerOpen(true);
                            }}
                            style={{
                              padding: "10px 14px",
                              cursor: "pointer",
                              fontSize: "0.84rem",
                              fontWeight: "600",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: "10px",
                              borderBottom: "1px solid var(--border-color)",
                              color: "var(--text-primary)",
                            }}
                            onMouseOver={(e) =>
                              (e.currentTarget.style.backgroundColor =
                                "var(--bg-secondary)")
                            }
                            onMouseOut={(e) =>
                              (e.currentTarget.style.backgroundColor =
                                "transparent")
                            }
                          >
                            <span style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                              <span style={{ width: "22px", textAlign: "center", flexShrink: 0 }}>📷</span>
                              <span>Foto Profil Siswa</span>
                            </span>
                          </div>
                        )}
                        <div
                          onClick={() => {
                            setSettingsDropdownOpen(false);
                            window.dispatchEvent(
                              new CustomEvent("ceknilai:open-ai-assistant")
                            );
                          }}
                          style={{
                            padding: "10px 14px",
                            cursor: "pointer",
                            fontSize: "0.84rem",
                            fontWeight: "600",
                            display: "flex",
                            alignItems: "center",
                            gap: "10px",
                            borderBottom: "1px solid var(--border-color)",
                            color: "var(--text-primary)",
                          }}
                          onMouseOver={(e) =>
                            (e.currentTarget.style.backgroundColor =
                              "var(--bg-secondary)")
                          }
                          onMouseOut={(e) =>
                            (e.currentTarget.style.backgroundColor =
                              "transparent")
                          }
                        >
                          <span style={{ width: "22px", textAlign: "center", flexShrink: 0 }}>🤖</span>
                          <span>Asisten AI &amp; Panduan</span>
                        </div>
                        <div
                          onClick={() => {
                            setSettingsDropdownOpen(false);
                            setAdvancedToolsModalOpen(true);
                          }}
                          style={{
                            padding: "10px 14px",
                            cursor: "pointer",
                            fontSize: "0.84rem",
                            fontWeight: "600",
                            display: "flex",
                            alignItems: "center",
                            gap: "10px",
                            color: "var(--text-primary)",
                          }}
                          onMouseOver={(e) =>
                            (e.currentTarget.style.backgroundColor =
                              "var(--bg-secondary)")
                          }
                          onMouseOut={(e) =>
                            (e.currentTarget.style.backgroundColor =
                              "transparent")
                          }
                        >
                          <span style={{ width: "22px", textAlign: "center", flexShrink: 0 }}>🧪</span>
                          <span>Fitur Lanjutan (Eksperimental)</span>
                        </div>
                      </div>

                      {/* Mobile Bottom Sheet */}
                      {typeof document !== "undefined" &&
                        createPortal(
                          <div
                            className="hide-on-desktop"
                            style={{
                              position: "fixed",
                              top: 0,
                              left: 0,
                              right: 0,
                              bottom: 0,
                              zIndex: 9999,
                            }}
                          >
                            <div
                              className="settings-dropdown-overlay"
                              style={{
                                position: "absolute",
                                top: 0,
                                left: 0,
                                right: 0,
                                bottom: 0,
                                backgroundColor: "rgba(0,0,0,0.5)",
                              }}
                              onClick={() => setSettingsDropdownOpen(false)}
                            />
                            <div
                              className="settings-dropdown-menu"
                              style={{
                                position: "absolute",
                                bottom: 0,
                                left: 0,
                                right: 0,
                                maxHeight: "86dvh",
                                background: "var(--bg-primary)",
                                borderRadius: "16px 16px 0 0",
                                paddingBottom:
                                  "env(safe-area-inset-bottom, 20px)",
                                display: "flex",
                                flexDirection: "column",
                                overflow: "hidden",
                                boxShadow: "0 -4px 20px rgba(0,0,0,0.15)",
                              }}
                            >
                              <div
                                style={{
                                  padding: "14px 20px 10px 20px",
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  borderBottom:
                                    "1px solid var(--border-color)",
                                  flexShrink: 0,
                                }}
                              >
                                <span
                                  style={{
                                    fontWeight: "800",
                                    fontSize: "0.95rem",
                                    color: "var(--text-secondary)",
                                  }}
                                >
                                  Menu Buku Nilai
                                </span>
                                <button
                                  onClick={() => setSettingsDropdownOpen(false)}
                                  style={{
                                    background: "none",
                                    border: "none",
                                    fontSize: "1.1rem",
                                    color: "var(--text-muted)",
                                    cursor: "pointer",
                                    padding: "4px 8px",
                                  }}
                                >
                                  ✕
                                </button>
                              </div>
                              <div
                                style={{ overflowY: "auto", flex: 1 }}
                              >
                                <div
                                  style={{
                                    padding: "12px 20px",
                                    borderBottom:
                                      "1px solid var(--border-color)",
                                    backgroundColor: "var(--bg-secondary)",
                                    display: "flex",
                                    flexDirection: "column",
                                    gap: "10px",
                                  }}
                                >
                                  <div
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "space-between",
                                      gap: "10px",
                                    }}
                                  >
                                    <span
                                      style={{
                                        fontSize: "0.9rem",
                                        fontWeight: "600",
                                        color: "var(--text-primary)",
                                      }}
                                    >
                                      📐 Ukuran Tabel
                                    </span>
                                    <div
                                      role="group"
                                      aria-label="Ukuran tampilan tabel nilai"
                                      style={{
                                        display: "inline-flex",
                                        alignItems: "center",
                                        padding: "2px",
                                        borderRadius: "8px",
                                        backgroundColor: "var(--bg-tertiary)",
                                        border:
                                          "1px solid var(--border-color)",
                                        gap: "2px",
                                      }}
                                    >
                                      {TABLE_DENSITY_OPTIONS.map((opt) => {
                                        const active = tableDensity === opt.id;
                                        return (
                                          <button
                                            key={opt.id}
                                            type="button"
                                            onClick={() =>
                                              handleChangeTableDensity(opt.id)
                                            }
                                            title={opt.title}
                                            style={{
                                              padding: "5px 12px",
                                              borderRadius: "6px",
                                              border: "none",
                                              fontSize: "0.78rem",
                                              fontWeight: "700",
                                              cursor: "pointer",
                                              backgroundColor: active
                                                ? "var(--primary)"
                                                : "transparent",
                                              color: active
                                                ? "#ffffff"
                                                : "var(--text-secondary)",
                                            }}
                                          >
                                            {opt.label}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      compactInputTouchedRef.current = true;
                                      setCompactInputMode((prev) => !prev);
                                    }}
                                    style={{
                                      width: "100%",
                                      padding: "8px 12px",
                                      borderRadius: "8px",
                                      border: compactInputMode
                                        ? "1px solid var(--primary)"
                                        : "1px solid var(--border-color)",
                                      backgroundColor: compactInputMode
                                        ? "var(--primary-glow)"
                                        : "var(--bg-primary)",
                                      color: compactInputMode
                                        ? "var(--primary)"
                                        : "var(--text-primary)",
                                      fontSize: "0.85rem",
                                      fontWeight: "700",
                                      cursor: "pointer",
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "space-between",
                                      gap: "8px",
                                    }}
                                  >
                                    <span>
                                      ⚡ Mode Ringkas (Sembunyikan NISN)
                                    </span>
                                    <span
                                      style={{
                                        fontSize: "0.74rem",
                                        fontWeight: "800",
                                      }}
                                    >
                                      {compactInputMode ? "ON" : "OFF"}
                                    </span>
                                  </button>
                                </div>
                                <div
                                  onClick={() => {
                                    setSettingsDropdownOpen(false);
                                    setFocusCardMode((prev) => !prev);
                                  }}
                                  style={{
                                    padding: "15px 20px",
                                    cursor: "pointer",
                                    fontSize: "0.95rem",
                                    fontWeight: "600",
                                    display: "flex",
                                    alignItems: "center",
                                    gap: "12px",
                                    borderBottom:
                                      "1px solid var(--border-color)",
                                    color: isFocusCard
                                      ? "var(--primary)"
                                      : "var(--text-primary)",
                                  }}
                                >
                                  {isFocusCard
                                    ? "🗗 Keluar Mode Fokus"
                                    : "⛶ Mode Fokus Layar Penuh"}
                                </div>
                                {isPhaseAkhir ? (
                                  <>
                                    <div
                                      onClick={() => {
                                        setSettingsDropdownOpen(false);
                                        setCetakEksporTab("laporan");
                                        setCetakEksporModalOpen(true);
                                      }}
                                      style={{
                                        padding: "15px 20px",
                                        cursor: "pointer",
                                        fontSize: "0.95rem",
                                        fontWeight: "700",
                                        display: "flex",
                                        alignItems: "center",
                                        gap: "12px",
                                        borderBottom:
                                          "1px solid var(--border-color)",
                                        color: "var(--primary)",
                                      }}
                                    >
                                      🖨️ Cetak &amp; Ekspor
                                    </div>
                                    <div
                                      onClick={() => {
                                        setSettingsDropdownOpen(false);
                                        if (!kelas.archived)
                                          setNormModalOpen(true);
                                      }}
                                      style={{
                                        padding: "15px 20px",
                                        cursor: kelas.archived
                                          ? "not-allowed"
                                          : "pointer",
                                        fontSize: "0.95rem",
                                        fontWeight: "600",
                                        display: "flex",
                                        alignItems: "center",
                                        gap: "12px",
                                        borderBottom:
                                          "1px solid var(--border-color)",
                                        color: "var(--text-primary)",
                                        opacity: kelas.archived ? 0.5 : 1,
                                      }}
                                    >
                                      ⚖️ Normalisasi Nilai
                                    </div>
                                    <div
                                      onClick={() => {
                                        setSettingsDropdownOpen(false);
                                        setKelolaSiswaTab("tambah");
                                        setKelolaSiswaModalOpen(true);
                                      }}
                                      style={{
                                        padding: "15px 20px",
                                        cursor: "pointer",
                                        fontSize: "0.95rem",
                                        fontWeight: "600",
                                        display: "flex",
                                        alignItems: "center",
                                        gap: "12px",
                                        borderBottom:
                                          "1px solid var(--border-color)",
                                        color: "var(--text-primary)",
                                      }}
                                    >
                                      👤 + Siswa
                                    </div>
                                    <div
                                      onClick={() => {
                                        setSettingsDropdownOpen(false);
                                        handleOpenKolomModal();
                                      }}
                                      style={{
                                        padding: "15px 20px",
                                        cursor: "pointer",
                                        fontSize: "0.95rem",
                                        fontWeight: "600",
                                        display: "flex",
                                        alignItems: "center",
                                        gap: "12px",
                                        borderBottom:
                                          "1px solid var(--border-color)",
                                        color: "var(--text-primary)",
                                      }}
                                    >
                                      📊 + Komponen
                                    </div>
                                  </>
                                ) : (
                                  <>
                                    <div
                                      onClick={() => {
                                        setSettingsDropdownOpen(false);
                                        setKelolaSiswaTab("tambah");
                                        setKelolaSiswaModalOpen(true);
                                      }}
                                      style={{
                                        padding: "15px 20px",
                                        cursor: "pointer",
                                        fontSize: "0.95rem",
                                        fontWeight: "600",
                                        display: "flex",
                                        alignItems: "center",
                                        gap: "12px",
                                        borderBottom:
                                          "1px solid var(--border-color)",
                                        color: "var(--text-primary)",
                                      }}
                                    >
                                      👤 + Siswa
                                    </div>
                                    <div
                                      onClick={() => {
                                        setSettingsDropdownOpen(false);
                                        handleOpenKolomModal();
                                      }}
                                      style={{
                                        padding: "15px 20px",
                                        cursor: "pointer",
                                        fontSize: "0.95rem",
                                        fontWeight: "600",
                                        display: "flex",
                                        alignItems: "center",
                                        gap: "12px",
                                        borderBottom:
                                          "1px solid var(--border-color)",
                                        color: "var(--text-primary)",
                                      }}
                                    >
                                      📊 + Komponen
                                    </div>
                                    <div
                                      onClick={() => {
                                        setSettingsDropdownOpen(false);
                                        setCetakEksporTab("laporan");
                                        setCetakEksporModalOpen(true);
                                      }}
                                      style={{
                                        padding: "15px 20px",
                                        cursor: "pointer",
                                        fontSize: "0.95rem",
                                        fontWeight: "600",
                                        display: "flex",
                                        alignItems: "center",
                                        gap: "12px",
                                        borderBottom:
                                          "1px solid var(--border-color)",
                                        color: "var(--text-primary)",
                                      }}
                                    >
                                      🖨️ Cetak &amp; Ekspor
                                    </div>
                                  </>
                                )}
                                <div
                                  onClick={() => {
                                    setSettingsDropdownOpen(false);
                                    setClosingWizardOpen(true);
                                  }}
                                  style={{
                                    padding: "15px 20px",
                                    cursor: "pointer",
                                    fontSize: "0.95rem",
                                    fontWeight: "700",
                                    display: "flex",
                                    alignItems: "center",
                                    gap: "12px",
                                    borderBottom:
                                      "1px solid var(--border-color)",
                                    color: "var(--primary)",
                                  }}
                                >
                                  ⚡ Studio Olah Nilai Akhir
                                </div>
                                <div
                                  onClick={() => {
                                    setSettingsDropdownOpen(false);
                                    openAnnouncementModal();
                                  }}
                                  style={{
                                    padding: "15px 20px",
                                    cursor: "pointer",
                                    fontSize: "0.95rem",
                                    fontWeight: "600",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    gap: "12px",
                                    borderBottom:
                                      "1px solid var(--border-color)",
                                    color: "var(--text-primary)",
                                  }}
                                >
                                  <span>📢 Info / Pengumuman Kelas</span>
                                  {hasActiveAnnouncement && (
                                    <span
                                      style={{
                                        fontSize: "0.72rem",
                                        fontWeight: "800",
                                        padding: "2px 8px",
                                        borderRadius: "999px",
                                        backgroundColor:
                                          "rgba(59, 130, 246, 0.14)",
                                        color: "var(--primary)",
                                      }}
                                    >
                                      Aktif
                                    </span>
                                  )}
                                </div>
                                <div
                                  onClick={() => {
                                    setSettingsDropdownOpen(false);
                                    setPhotoManagerOpen(true);
                                  }}
                                  style={{
                                    padding: "15px 20px",
                                    cursor: "pointer",
                                    fontSize: "0.95rem",
                                    fontWeight: "600",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    gap: "12px",
                                    borderBottom:
                                      "1px solid var(--border-color)",
                                    color: "var(--text-primary)",
                                  }}
                                >
                                  <span>📷 Foto Profil Siswa</span>
                                  {studentPhotoInsights.studentUploaded > 0 && (
                                    <span
                                      style={{
                                        fontSize: "0.72rem",
                                        fontWeight: "800",
                                        padding: "2px 8px",
                                        borderRadius: "999px",
                                        backgroundColor:
                                          "rgba(16, 185, 129, 0.14)",
                                        color: "#059669",
                                      }}
                                    >
                                      {studentPhotoInsights.studentUploaded}{" "}
                                      baru
                                    </span>
                                  )}
                                </div>
                                <div
                                  onClick={() => {
                                    setSettingsDropdownOpen(false);
                                    window.dispatchEvent(
                                      new CustomEvent(
                                        "ceknilai:open-ai-assistant"
                                      )
                                    );
                                  }}
                                  style={{
                                    padding: "15px 20px",
                                    cursor: "pointer",
                                    fontSize: "0.95rem",
                                    fontWeight: "600",
                                    display: "flex",
                                    alignItems: "center",
                                    gap: "12px",
                                    borderBottom:
                                      "1px solid var(--border-color)",
                                    color: "var(--text-primary)",
                                  }}
                                >
                                  🤖 Asisten AI &amp; Panduan
                                </div>
                                <div
                                  onClick={() => {
                                    setSettingsDropdownOpen(false);
                                    setAdvancedToolsModalOpen(true);
                                  }}
                                  style={{
                                    padding: "15px 20px",
                                    cursor: "pointer",
                                    fontSize: "0.95rem",
                                    fontWeight: "600",
                                    display: "flex",
                                    alignItems: "center",
                                    gap: "12px",
                                    color: "var(--text-primary)",
                                  }}
                                >
                                  🧪 Fitur Lanjutan (Eksperimental)
                                </div>
                              </div>
                            </div>
                          </div>,
                          document.body
                        )}
                    </>
                  )}
                </div>
              </div>
            );
          })()}
        </div>

        {/* Active Class Announcement Strip */}
        {kelas?.skemaPenilaian?.pengumumanKelas?.teks && (
          <div style={{ margin: "0 16px 10px 16px", padding: "8px 12px", borderRadius: "8px", backgroundColor: "rgba(59, 130, 246, 0.08)", border: "1px solid rgba(59, 130, 246, 0.25)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            <div style={{ fontSize: "0.78rem", color: "var(--text-primary)", flex: 1, minWidth: "200px", lineHeight: 1.4 }}>
              <strong style={{ color: "var(--primary)" }}>📢 Pengumuman aktif ke Portal Siswa:</strong>{" "}
              &ldquo;{kelas.skemaPenilaian.pengumumanKelas.teks}&rdquo;
            </div>
            {!kelas?.archived && !isLocked && (
              <button
                type="button"
                onClick={() => {
                  setAnnouncementDraft(kelas.skemaPenilaian.pengumumanKelas.teks);
                  setAnnouncementModalOpen(true);
                }}
                className="btn btn-outline"
                style={{ padding: "3px 9px", fontSize: "0.72rem", fontWeight: "700", borderRadius: "6px" }}
              >
                ✏️ Ubah
              </button>
            )}
          </div>
        )}

        {/* Filter Siswa / Mode Penilaian Kelompok & Switch Mode Remedial */}
        {kelas?.siswa?.length > 0 && (
          <div style={{ padding: "0 16px 10px 16px", display: "flex", flexDirection: "column", gap: "8px", flexShrink: 0 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
              <div style={{ position: "relative", flex: "1 1 200px", maxWidth: "460px", minWidth: 0 }}>
                <span style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)", fontSize: "0.82rem", opacity: 0.6, pointerEvents: "none" }}>
                  👥
                </span>
                <input
                  type="text"
                  placeholder="Cari siswa / kelompok (pisah koma)..."
                  value={studentFilterQuery}
                  onChange={(e) => setStudentFilterQuery(e.target.value)}
                  className="form-input"
                  style={{
                    width: "100%",
                    padding: "6px 26px 6px 30px",
                    fontSize: "0.82rem",
                    borderRadius: "8px",
                    backgroundColor: studentFilterQuery ? "rgba(59,130,246,0.06)" : "var(--bg-primary)",
                    border: studentFilterQuery ? "1.5px solid var(--primary)" : "1px solid var(--border-color)",
                    transition: "all 0.2s",
                    boxSizing: "border-box"
                  }}
                />
                {studentFilterQuery && (
                  <button
                    type="button"
                    onClick={() => setStudentFilterQuery("")}
                    style={{
                      position: "absolute",
                      right: "6px",
                      top: "50%",
                      transform: "translateY(-50%)",
                      background: "none",
                      border: "none",
                      cursor: "pointer",
                      fontSize: "0.9rem",
                      color: "var(--text-muted)",
                      padding: "2px 6px"
                    }}
                    title="Bersihkan filter"
                  >
                    ✕
                  </button>
                )}
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", maxWidth: "100%", flex: "0 1 auto" }}>
                {filterMissingDobOnly && (
                  <button
                    type="button"
                    onClick={() => setFilterMissingDobOnly(false)}
                    className="btn"
                    style={{
                      padding: "4px 9px",
                      fontSize: "0.74rem",
                      fontWeight: "700",
                      borderRadius: "6px",
                      backgroundColor: "rgba(245, 158, 11, 0.14)",
                      color: "#d97706",
                      border: "1px solid rgba(245, 158, 11, 0.35)",
                      cursor: "pointer"
                    }}
                    title="Klik untuk menampilkan seluruh siswa kembali"
                  >
                    ⚠️ Tanpa Tgl Lahir ({tableDisplayedStudents.length}) ✕
                  </button>
                )}

                {(studentFilterQuery.trim() !== "" || filterMissingDobOnly) && (
                  <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.76rem", color: "var(--text-secondary)" }}>
                    <span>
                      <strong>{tableDisplayedStudents.length}</strong>/{sortedStudents.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => { setStudentFilterQuery(""); setFilterMissingDobOnly(false); }}
                      className="btn btn-outline"
                      style={{ padding: "2px 7px", fontSize: "0.72rem", borderRadius: "6px" }}
                    >
                      Reset
                    </button>
                  </div>
                )}

                {/* Quick Vertical 1-Column Input Mode Trigger (Eliminates 2D Mobile Scroll) */}
                {(() => {
                  const assessmentCols = flatGradeComponents.filter(c => !c.isPresensi);
                  if (assessmentCols.length === 0) return null;
                  return (
                    <select
                      aria-label="Input nilai 1 komponen secara vertikal"
                      value=""
                      onChange={(e) => {
                        const target = assessmentCols.find(c => c.id === e.target.value);
                        if (target) {
                          setFocusColumnSettingsOpen(false);
                          setFocusColumn({
                            type: 'nilai',
                            id: target.id,
                            nama: target.fullName || target.nama,
                            maxVal: 100
                          });
                        }
                      }}
                      title="Pilih 1 komponen untuk mengisi nilai ke bawah tanpa geser kanan-kiri (nyaman di HP)"
                      style={{
                        padding: "6px 10px",
                        borderRadius: "8px",
                        border: "1px solid rgba(59, 130, 246, 0.35)",
                        backgroundColor: "rgba(59, 130, 246, 0.08)",
                        color: "var(--primary)",
                        fontSize: "0.78rem",
                        fontWeight: "700",
                        cursor: "pointer",
                        outline: "none",
                        whiteSpace: "nowrap",
                        maxWidth: "165px",
                      }}
                    >
                      <option value="" disabled>🎯 Input 1 Kolom...</option>
                      {assessmentCols.map(c => (
                        <option key={c.id} value={c.id}>
                          {c.fullName || c.nama}
                        </option>
                      ))}
                    </select>
                  );
                })()}

                {/* Dropdown Mode Tabel: Reguler vs Remedial/Pengayaan */}
                {isRemedialEnabled && (
                  <select
                    aria-label="Mode tampilan tabel nilai"
                    value={gradeTableMode}
                    onChange={(e) => {
                      const nextMode = e.target.value;
                      setGradeTableMode(nextMode);
                      if (nextMode === "remedial" && !hasAnyRemedialRecord) {
                        setRemedialRulesModalOpen(true);
                      }
                    }}
                    title="Pilih mode tampilan tabel nilai"
                    style={{
                      padding: "6px 10px",
                      borderRadius: "8px",
                      border: isRemedialTableMode ? "1.5px solid #8b5cf6" : "1px solid var(--border-color)",
                      backgroundColor: isRemedialTableMode ? "rgba(139, 92, 246, 0.12)" : "var(--bg-secondary)",
                      color: isRemedialTableMode ? "#7c3aed" : "var(--text-primary)",
                      fontSize: "0.78rem",
                      fontWeight: "700",
                      cursor: "pointer",
                      outline: "none",
                      whiteSpace: "nowrap",
                    }}
                  >
                    <option value="regular">📊 Mode Reguler</option>
                    <option value="remedial">✨ Mode Remedial</option>
                  </select>
                )}
              </div>
            </div>

            {/* Compact Remedial Mode Control Bar */}
            {isRemedialTableMode && (() => {
              const shortPolicyMap = {
                max_kkm: "Maks KKM",
                average: "Rata-rata",
                max_value: "Tertinggi",
                actual: "Nilai Perbaikan",
              };
              const shortPolicy = shortPolicyMap[remedialConfig.remedialPolicy] || "Maks KKM";

              return (
                <div
                  className="animate-fade-in"
                  style={{
                    padding: "7px 10px",
                    borderRadius: "8px",
                    backgroundColor: "rgba(139, 92, 246, 0.07)",
                    border: "1px solid rgba(139, 92, 246, 0.25)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                  }}
                >
                  {/* Row 1: Quick Filter Pills + Aturan Toggle */}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "6px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "4px", flexWrap: "wrap" }}>
                      {[
                        { id: "all", label: `Semua (${displayedStudents.length})` },
                        { id: "below_kkm", label: `< KKM (${remedialFilterStats.belowKkmCount})` },
                        { id: "has_remedial", label: `Terisi (${remedialFilterStats.hasRemedialCount})` },
                      ].map(f => {
                        const active = remedialFilterMode === f.id;
                        return (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setRemedialFilterMode(f.id)}
                            style={{
                              padding: "4px 9px",
                              borderRadius: "999px",
                              fontSize: "0.72rem",
                              fontWeight: "700",
                              border: active ? "1px solid #8b5cf6" : "1px solid var(--border-color)",
                              backgroundColor: active ? "#8b5cf6" : "var(--bg-secondary)",
                              color: active ? "#ffffff" : "var(--text-secondary)",
                              cursor: "pointer",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {f.label}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => setRemedialRulesModalOpen(true)}
                      style={{
                        padding: "4px 10px",
                        borderRadius: "7px",
                        border: "1px solid rgba(139, 92, 246, 0.35)",
                        backgroundColor: "var(--bg-secondary)",
                        color: "var(--text-primary)",
                        fontSize: "0.72rem",
                        fontWeight: "700",
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "5px",
                        whiteSpace: "nowrap",
                      }}
                      title="Buka pengaturan rumus & simulasi nilai remedial/pengayaan"
                    >
                      <span>⚙️ Aturan &amp; Simulasi</span>
                    </button>
                  </div>

                  {/* Row 2: Ultra-clear 1-line Rule Summary */}
                  <div
                    onClick={() => setRemedialRulesModalOpen(true)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: "4px 10px",
                      fontSize: "0.71rem",
                      color: "var(--text-secondary)",
                      lineHeight: 1.3,
                      cursor: "pointer",
                    }}
                    title="Klik untuk membuka pengaturan & simulasi aturan"
                  >
                    <span>
                      KKM <strong style={{ color: "var(--text-primary)" }}>{remedialConfig.kkm}</strong>
                    </span>
                    <span>•</span>
                    <span>
                      Rumus: <strong style={{ color: "var(--text-primary)" }}>{shortPolicy}</strong>
                    </span>
                    <span>•</span>
                    <span>
                      <strong style={{ color: "#ef4444" }}>R</strong> &lt; KKM &nbsp;
                      <strong style={{ color: "#10b981" }}>P</strong> ≥ KKM
                    </span>
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* Deteksi Perubahan untuk Penyesuaian Ulang Aturan Lanjutan */}
        {pendingAdvancedRecalc.hasPending && !kelas.archived && !isLocked && (
          <div
            className="animate-fade-in"
            style={{
              margin: "0 16px 10px 16px",
              padding: "8px 12px",
              borderRadius: "10px",
              backgroundColor: "rgba(245, 158, 11, 0.1)",
              border: "1px solid rgba(245, 158, 11, 0.35)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "8px",
              flexShrink: 0,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", fontSize: "0.76rem", color: "var(--text-primary)", minWidth: 0 }}>
              <span style={{ fontWeight: "800", color: "#d97706", whiteSpace: "nowrap" }}>
                ⚡ Perubahan Terdeteksi (
                {pendingAdvancedRecalc.selective?.available
                  ? `${pendingAdvancedRecalc.selective.affectedNisnCount} berubah • ${pendingAdvancedRecalc.selective.otherAffectedCount} terdampak skala`
                  : `${pendingAdvancedRecalc.affectedNisnCount} siswa`}
                )
              </span>
              <span style={{ color: "var(--text-secondary)", lineHeight: "1.35" }}>
                {pendingAdvancedRecalc.selective?.available
                  ? "Pilih terapkan ke siswa yang nilainya berubah saja atau hitung ulang skala semua siswa."
                  : `Nilai/aturan berubah & memengaruhi perhitungan ${pendingAdvancedRecalc.reasons.join(" & ") || "lanjutan"}.`}
              </span>
            </div>
            {pendingAdvancedRecalc.selective?.available ? (
              <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  disabled={isApplyingAdvancedRecalc}
                  onClick={() => handleApplyPendingAdvancedRecalc("changed_only")}
                  title="Sesuaikan hanya siswa yang nilainya berubah (mengunci skala normalisasi lama agar siswa lain tidak bergeser)"
                  style={{
                    padding: "5px 11px",
                    borderRadius: "8px",
                    border: "none",
                    backgroundColor: "#d97706",
                    color: "#ffffff",
                    fontSize: "0.74rem",
                    fontWeight: "800",
                    cursor: isApplyingAdvancedRecalc ? "wait" : "pointer",
                    whiteSpace: "nowrap",
                    boxShadow: "0 2px 6px rgba(217, 119, 6, 0.28)",
                    opacity: isApplyingAdvancedRecalc ? 0.7 : 1,
                  }}
                >
                  {isApplyingAdvancedRecalc
                    ? "Menyesuaikan..."
                    : `✓ Hanya ${pendingAdvancedRecalc.selective.affectedNisnCount} Siswa Berubah`}
                </button>
                <button
                  type="button"
                  disabled={isApplyingAdvancedRecalc}
                  onClick={() => handleApplyPendingAdvancedRecalc("full")}
                  title="Hitung ulang normalisasi untuk seluruh siswa mengikuti min/max terbaru"
                  style={{
                    padding: "4px 10px",
                    borderRadius: "8px",
                    border: "1px solid rgba(217, 119, 6, 0.45)",
                    backgroundColor: "var(--bg-primary)",
                    color: "#d97706",
                    fontSize: "0.74rem",
                    fontWeight: "700",
                    cursor: isApplyingAdvancedRecalc ? "wait" : "pointer",
                    whiteSpace: "nowrap",
                    opacity: isApplyingAdvancedRecalc ? 0.7 : 1,
                  }}
                >
                  ↻ Hitung Ulang Semua ({pendingAdvancedRecalc.affectedNisnCount})
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={isApplyingAdvancedRecalc}
                onClick={() => handleApplyPendingAdvancedRecalc("full")}
                style={{
                  padding: "5px 12px",
                  borderRadius: "8px",
                  border: "none",
                  backgroundColor: "#d97706",
                  color: "#ffffff",
                  fontSize: "0.75rem",
                  fontWeight: "800",
                  cursor: isApplyingAdvancedRecalc ? "wait" : "pointer",
                  whiteSpace: "nowrap",
                  boxShadow: "0 2px 6px rgba(217, 119, 6, 0.28)",
                  opacity: isApplyingAdvancedRecalc ? 0.7 : 1,
                }}
              >
                {isApplyingAdvancedRecalc ? "Menyesuaikan..." : "↻ Penyesuaian Ulang"}
              </button>
            )}
          </div>
        )}

        {/* Indikator ringkas komponen yang disembunyikan dari siswa */}
        {(() => {
          const hiddenIds = Array.isArray(kelas.skemaPenilaian?.hiddenAspek) ? kelas.skemaPenilaian.hiddenAspek : [];
          const hiddenCols = kelas.kolomNilai.filter(c => hiddenIds.includes(c.id));
          if (hiddenCols.length === 0) return null;
          return (
            <div
              style={{
                margin: "0 16px 10px 16px",
                padding: "7px 12px",
                borderRadius: "8px",
                backgroundColor: "rgba(239, 68, 68, 0.06)",
                border: "1px dashed rgba(239, 68, 68, 0.35)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: "8px",
                fontSize: "0.76rem",
                flexShrink: 0,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", color: "var(--text-secondary)" }}>
                <span style={{ fontWeight: "800", color: "#ef4444" }}>
                  🔒 {hiddenCols.length} komponen disembunyikan dari siswa:
                </span>
                <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
                  {hiddenCols.map(c => (
                    <span
                      key={c.id}
                      style={{
                        padding: "1px 7px",
                        borderRadius: "999px",
                        backgroundColor: "var(--bg-primary)",
                        border: "1px solid rgba(239, 68, 68, 0.3)",
                        color: "var(--text-primary)",
                        fontWeight: "700",
                        fontSize: "0.7rem",
                      }}
                    >
                      {c.nama}
                    </span>
                  ))}
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleOpenKolomModal()}
                style={{
                  background: "none",
                  border: "none",
                  color: "var(--primary)",
                  fontSize: "0.74rem",
                  fontWeight: "700",
                  cursor: "pointer",
                  padding: "2px 4px",
                  whiteSpace: "nowrap",
                }}
              >
                ⚙️ Atur Visibilitas →
              </button>
            </div>
          );
        })()}

        {(kelas.siswa.length > 0 || kelas.kolomNilai.length > 0) ? (
          <div 
            className={isFocusCard ? "buku-nilai-focus-table-wrapper" : ""}
            style={{ 
              position: "relative",
              ...(isFocusCard ? {
                flex: "1 1 auto",
                minHeight: 0,
                display: "flex",
                flexDirection: "column",
                overflow: "hidden"
              } : {})
            }}
          >
            <div 
              className="table-container" 
              ref={tableContainerRef}
              onScroll={handleTableScroll}
              style={{ 
                margin: 0, 
                borderRadius: 0, 
                borderRight: "none", 
                borderLeft: "none", 
                maxHeight: isFocusCard ? "none" : "76dvh", 
                height: isFocusCard ? "100%" : undefined,
                flex: isFocusCard ? "1 1 auto" : undefined,
                minHeight: 0,
                overflowY: "auto", 
                overflowX: "auto" 
              }}
            >
              {(() => {
                const hasGroups = kelas.kolomNilai.some(col => col.isGroup && col.subKolom?.length > 0);
                const hiddenAspekIds = Array.isArray(kelas.skemaPenilaian?.hiddenAspek) ? kelas.skemaPenilaian.hiddenAspek : [];
                const groupPalette = [
                  { bg: "rgba(59, 130, 246, 0.14)", subBg: "rgba(59, 130, 246, 0.08)", border: "#3b82f6" },
                  { bg: "rgba(16, 185, 129, 0.14)", subBg: "rgba(16, 185, 129, 0.08)", border: "#10b981" },
                  { bg: "rgba(139, 92, 246, 0.14)", subBg: "rgba(139, 92, 246, 0.08)", border: "#8b5cf6" },
                  { bg: "rgba(245, 158, 11, 0.14)", subBg: "rgba(245, 158, 11, 0.08)", border: "#f59e0b" },
                ];
                let groupIdxCounter = 0;
                const groupThemeMap = {};
                kelas.kolomNilai.forEach(col => {
                  if (col.isGroup && col.subKolom?.length > 0) {
                    groupThemeMap[col.id] = groupPalette[groupIdxCounter % groupPalette.length];
                    groupIdxCounter++;
                  }
                });
              return (
                <table className={`premium-table crosshair-highlight ${getTableDensityClass(tableDensity)}`} style={{ width: "100%", minWidth: compactInputMode ? "100%" : "680px" }}>
                  <thead style={{ position: "sticky", top: 0, zIndex: 20 }}>
                    <tr>
                      <th className="col-select" rowSpan={hasGroups ? 2 : 1} style={{ width: "44px", minWidth: "44px", textAlign: "center", backgroundColor: "var(--bg-tertiary)", position: "sticky", left: 0, top: 0, zIndex: 35 }}>
                        <input
                          type="checkbox"
                          checked={kelas.siswa.length > 0 && selectedNisns.length === kelas.siswa.length}
                          onChange={handleSelectAllStudents}
                          style={{ cursor: "pointer", width: "16px", height: "16px" }}
                        />
                      </th>
                      <th data-col="no" className="col-no" rowSpan={hasGroups ? 2 : 1} style={{ width: "40px", minWidth: "40px", textAlign: "center", backgroundColor: "var(--bg-tertiary)", position: "sticky", left: "44px", top: 0, zIndex: 35 }}>
                        No
                      </th>
                      <th className="sticky-nama" rowSpan={hasGroups ? 2 : 1} style={{ position: "sticky", left: "84px", top: 0, zIndex: 35, backgroundColor: "var(--bg-tertiary)", boxShadow: "4px 0 8px rgba(0,0,0,0.05)", cursor: "pointer", userSelect: "none" }} onClick={() => handleSort('nama')}>
                        Nama Siswa {sortConfig.key === 'nama' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : '↕'}
                      </th>
                      {!compactInputMode && (
                        <>
                          <th rowSpan={hasGroups ? 2 : 1} style={{ width: "112px", minWidth: "108px", cursor: "pointer", userSelect: "none", backgroundColor: "var(--bg-tertiary)" }} onClick={() => handleSort('nisn')}>
                            NISN {sortConfig.key === 'nisn' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : '↕'}
                          </th>
                          <th rowSpan={hasGroups ? 2 : 1} style={{ width: "102px", minWidth: "98px", backgroundColor: "var(--bg-tertiary)" }}>Tanggal Lahir</th>
                        </>
                      )}
                      
                      {/* Dynamic Headers based on columns */}
                      {kelas.kolomNilai.map(col => {
                        const isColHidden = hiddenAspekIds.includes(col.id);
                        if (col.isGroup && col.subKolom?.length > 0) {
                          const gTheme = groupThemeMap[col.id] || groupPalette[0];
                          return (
                            <th
                              key={col.id}
                              colSpan={col.subKolom.length}
                              style={{
                                position: "relative",
                                textAlign: "center",
                                backgroundColor: "var(--bg-tertiary)",
                                backgroundImage: `linear-gradient(${isColHidden ? "rgba(239, 68, 68, 0.12)" : gTheme.bg}, ${isColHidden ? "rgba(239, 68, 68, 0.12)" : gTheme.bg})`,
                                borderBottom: `2px solid ${isColHidden ? "rgba(239, 68, 68, 0.45)" : gTheme.border}`,
                                borderLeft: `2px solid ${isColHidden ? "rgba(239, 68, 68, 0.45)" : gTheme.border}`,
                                paddingBottom: "4px"
                              }}
                              title={isColHidden ? "Grup komponen ini disembunyikan dari siswa (atur lewat + Komponen Nilai)" : col.nama}
                            >
                              <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", flexWrap: "wrap", justifyContent: "center" }}>
                                <span>{col.nama} ({col.bobot}%)</span>
                                {isColHidden && (
                                  <span style={{
                                    fontSize: "0.6rem",
                                    fontWeight: "800",
                                    padding: "1px 6px",
                                    borderRadius: "999px",
                                    backgroundColor: "rgba(239, 68, 68, 0.14)",
                                    color: "#ef4444",
                                    border: "1px solid rgba(239, 68, 68, 0.35)",
                                    whiteSpace: "nowrap"
                                  }}>
                                    🔒 Tersembunyi
                                  </span>
                                )}
                              </div>
                            </th>
                          );
                        }
                        return (
                          <th 
                            key={col.id} 
                            className="grade-col-header"
                            rowSpan={hasGroups ? 2 : 1} 
                            onClick={() => { setFocusColumnSettingsOpen(false); setFocusColumn({ type: 'nilai', id: col.id, nama: col.nama, maxVal: 100 }); }}
                            style={{
                              position: "relative",
                              textAlign: "center",
                              minWidth: "80px",
                              backgroundColor: "var(--bg-tertiary)",
                              backgroundImage: isColHidden ? "linear-gradient(rgba(239, 68, 68, 0.1), rgba(239, 68, 68, 0.1))" : undefined,
                              cursor: "pointer",
                              borderLeft: isColHidden ? "2px solid rgba(239, 68, 68, 0.45)" : "1px solid var(--border-color)"
                            }}
                            title={isColHidden ? "Tugas ini disembunyikan dari siswa — Klik untuk isi nilai 1 kolom ke bawah" : "Klik untuk isi nilai 1 tugas ke bawah (Mode Fokus)"}
                          >
                            {true && (
                              <>

                                <span style={{ position: "absolute", top: "4px", right: "6px", color: "var(--primary)", opacity: 0.8, display: "flex", alignItems: "center", justifyContent: "center" }} title="Isi nilai 1 tugas ke bawah (Mode Fokus)">
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>
                                </span>
                              </>
                            )}
                            <div>{col.nama} ({col.bobot}%)</div>
                            {isColHidden && (
                              <div style={{ marginTop: "3px" }}>
                                <span style={{
                                  fontSize: "0.58rem",
                                  fontWeight: "800",
                                  padding: "1px 6px",
                                  borderRadius: "999px",
                                  backgroundColor: "rgba(239, 68, 68, 0.14)",
                                  color: "#ef4444",
                                  border: "1px solid rgba(239, 68, 68, 0.35)",
                                  whiteSpace: "nowrap"
                                }}>
                                  🔒 Tersembunyi
                                </span>
                              </div>
                            )}
                          </th>
                        );
                      })}

                      {/* Shortcut Quick Add Column */}
                      {true && (
                        <th className="col-add" rowSpan={hasGroups ? 2 : 1} style={{ textAlign: "center", minWidth: "45px", backgroundColor: "var(--bg-tertiary)", padding: 0, border: "1px dashed var(--border-color)" }}>
                          <button 
                            onClick={() => {
                              if (handleLockedAction()) return;
                              setQuickAddData({ nama: "", bobot: 0, isGroup: false, subCount: 1, hitungMetode: 'rata-rata', isPresensi: false, subKolom: [{ id: "temp_1", nama: "1", bobot: 100 }] });
                              setQuickAddModalOpen(true);
                            }}
                            style={{ width: "100%", height: "100%", minHeight: "45px", background: "rgba(59, 130, 246, 0.05)", border: "none", color: "var(--primary)", cursor: (kelas.archived || isLocked) ? "not-allowed" : "pointer", fontSize: "1.2rem", fontWeight: "bold", display: "flex", alignItems: "center", justifyContent: "center", transition: "background 0.2s" }}
                            onMouseOver={e => { if(!kelas.archived && !isLocked) e.currentTarget.style.background = "rgba(59, 130, 246, 0.15)"; }}
                            onMouseOut={e => e.currentTarget.style.background = "rgba(59, 130, 246, 0.05)"}
                            title="Tambah Komponen Penilaian Baru (Shortcut)"
                          >
                            +
                          </button>
                        </th>
                      )}
 
                      {/* Optional Dedicated Column for Star Bonus */}
                      {kelas.skemaPenilaian?.enableBonusStars && (
                        <th className="col-bonus" rowSpan={hasGroups ? 2 : 1} style={{ textAlign: "center", width: "98px", minWidth: "98px", backgroundColor: "var(--bg-tertiary)" }}>
                          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "2px" }}>
                            <span style={{ fontWeight: "700", color: "#d97706", lineHeight: 1.15 }}>⭐ Bonus</span>
                            <span
                              style={{ fontSize: "0.6rem", fontWeight: "700", color: "var(--text-muted)", lineHeight: 1.1, whiteSpace: "nowrap" }}
                              title={
                                kelas.skemaPenilaian?.bonusStarsAddToFinal !== false
                                  ? `1 ⭐ menambah +${getBonusStarWeight(kelas.skemaPenilaian)} poin ke Nilai Akhir`
                                  : "Bintang catatan keaktifan siswa (tidak menambah Nilai Akhir)"
                              }
                            >
                              {kelas.skemaPenilaian?.bonusStarsAddToFinal !== false
                                ? `+1 ⭐ = +${getBonusStarWeight(kelas.skemaPenilaian)} pt`
                                : "Catatan saja"}
                            </span>
                          </div>
                        </th>
                      )}
 
                      <th className="col-final" rowSpan={hasGroups ? 2 : 1} style={{ textAlign: "center", width: "100px", minWidth: "96px", paddingTop: "6px", paddingBottom: "6px", backgroundColor: "var(--bg-tertiary)", cursor: "pointer", userSelect: "none" }} onClick={() => handleSort('finalScore')}>
                        <div style={{ display: "flex", flexDirection: "column", gap: "4px", alignItems: "center" }}>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", lineHeight: 1.2 }}>
                            N. AKHIR {sortConfig.key === 'finalScore' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : '↕'}
                            {!kelas.isNilaiAkhirGenerated && (
                              <span
                                style={{ fontSize: "0.62rem", opacity: 0.75 }}
                                title="Nilai akhir masih disembunyikan dari siswa (Privat)"
                              >
                                🔒
                              </span>
                            )}
                          </span>
                          <button 
                            onClick={(e) => {
                              e.stopPropagation();
                              if (handleLockedAction()) return;
                              handleTogglePublish(e);
                            }}
                            className={`btn ${kelas.isNilaiAkhirGenerated ? "btn-secondary" : "btn-primary"}`}
                            style={{ 
                              padding: "3px 8px", 
                              fontSize: "0.64rem",
                              borderColor: kelas.isNilaiAkhirGenerated ? "var(--border-color)" : "transparent",
                              color: kelas.isNilaiAkhirGenerated ? "var(--text-primary)" : "#fff",
                              width: "100%",
                              whiteSpace: "nowrap"
                            }}
                            title={kelas.isNilaiAkhirGenerated ? "Klik untuk menyembunyikan Nilai Akhir dari portal siswa" : "Klik untuk menampilkan Nilai Akhir ke portal siswa"}
                          >
                            {kelas.isNilaiAkhirGenerated ? "🔒 Sembunyikan" : "🚀 Tampilkan"}
                          </button>
                        </div>
                      </th>
                      <th className="col-aksi" rowSpan={hasGroups ? 2 : 1} style={{ textAlign: "center", width: "58px", minWidth: "54px", backgroundColor: "var(--bg-tertiary)" }}>Aksi</th>
                    </tr>
                    {hasGroups && (
                      <tr>
                        {kelas.kolomNilai.map(col => {
                          const isColHidden = hiddenAspekIds.includes(col.id);
                          if (col.isGroup && col.subKolom?.length > 0) {
                            const gTheme = groupThemeMap[col.id] || groupPalette[0];
                            return col.subKolom.map((sub, subIdx) => (
                              <th 
                                key={sub.id} 
                                className="grade-subcol-header"
                                onClick={() => { setFocusColumnSettingsOpen(false); setFocusColumn({ type: 'nilai', id: sub.id, nama: `${col.nama} - ${sub.nama}`, maxVal: 100 }); }}
                                style={{
                                  position: "relative",
                                  textAlign: "center",
                                  minWidth: "70px",
                                  backgroundColor: "var(--bg-tertiary)",
                                  backgroundImage: `linear-gradient(${isColHidden ? "rgba(239, 68, 68, 0.08)" : gTheme.subBg}, ${isColHidden ? "rgba(239, 68, 68, 0.08)" : gTheme.subBg})`,
                                  fontSize: "0.75rem",
                                  padding: "6px 8px",
                                  color: "var(--text-secondary)",
                                  fontWeight: "600",
                                  cursor: "pointer",
                                  borderLeft: subIdx === 0 ? `2px solid ${isColHidden ? "rgba(239, 68, 68, 0.45)" : gTheme.border}` : "1px solid var(--border-color)"
                                }}
                                title={isColHidden ? `${col.nama} (Disembunyikan dari siswa) — Klik untuk Mode Fokus` : `${col.nama} — Klik untuk masuk ke Mode Fokus`}
                              >
                                {true && (
                                  <span style={{ position: "absolute", top: "2px", right: "4px", color: "var(--primary)", opacity: 0.8, display: "flex", alignItems: "center", justifyContent: "center" }} title="Mode Fokus">
                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>
                                  </span>
                                )}
                                <div>{isColHidden ? `🔒 ${sub.nama}` : sub.nama}</div>
                                {col.hitungMetode === "persentase" && (
                                  <div style={{ fontSize: "0.62rem", color: "var(--text-muted)", fontWeight: "700", marginTop: "1px" }}>
                                    Porsi {sub.bobot || 0}%
                                  </div>
                                )}
                              </th>
                            ));
                          }
                          return null;
                        })}
                      </tr>
                    )}
                  </thead>
                  <tbody>
                  {tableDisplayedStudents.length > 0 ? (
                    tableDisplayedStudents.map((student, idx) => {
                      
                      // Nilai akhir sudah dihitung di useMemo
                      const finalScore = student.finalScore;
                      const isSelesai = student.isSelesai;
                      const jumlahAspekTerisi = student.jumlahAspekTerisi;

                  return (
                    <Fragment key={student.nisn}>
                      <tr style={{ backgroundColor: idx % 2 === 0 ? "var(--bg-secondary)" : "var(--bg-primary)" }}>
                        <td data-label="Pilih" className="col-select" style={{ width: "44px", minWidth: "44px", textAlign: "center", position: "sticky", left: 0, zIndex: 6, backgroundColor: idx % 2 === 0 ? "var(--bg-secondary)" : "var(--bg-primary)" }}>
                          <input
                            type="checkbox"
                            checked={selectedNisns.includes(student.nisn)}
                            onChange={() => handleSelectStudent(student.nisn)}
                            style={{ cursor: "pointer", width: "16px", height: "16px" }}
                          />
                        </td>
                        <td data-col="no" className="col-no" data-label="No" style={{ width: "40px", minWidth: "40px", textAlign: "center", color: "var(--text-secondary)", fontWeight: "bold", position: "sticky", left: "44px", zIndex: 6, backgroundColor: idx % 2 === 0 ? "var(--bg-secondary)" : "var(--bg-primary)" }}>
                          {student.absenNo || (idx + 1)}
                        </td>
                        <td 
                          data-label="Nama Siswa"
                          className={`sticky-nama ${isNamaColumnExpanded ? 'expanded-active' : ''}`}
                          onClick={toggleNamaExpand}
                          title="Klik nama untuk memperlebar kolom, atau klik ikon kartu di kanan untuk detail siswa"
                          style={{ fontWeight: "600", position: "sticky", left: "84px", zIndex: 6, backgroundColor: idx % 2 === 0 ? "var(--bg-secondary)" : "var(--bg-primary)", boxShadow: "4px 0 8px rgba(0,0,0,0.05)", cursor: "pointer" }}
                        >
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "4px", width: "100%", overflow: "hidden" }}>
                            <span style={{ textOverflow: "ellipsis", overflow: "hidden", whiteSpace: "nowrap", flex: 1, minWidth: 0, display: "block" }}>{formatNameForMobile(student.nama, isNamaColumnExpanded)}</span>
                            <button
                              type="button"
                              className="grade-student-card-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenFocusStudent(student, "nilai");
                              }}
                              title={`Buka kartu nilai & catatan ${maskName(student.nama)}`}
                              aria-label={`Buka kartu siswa ${maskName(student.nama)}`}
                              style={{
                                background: "var(--bg-primary)",
                                border: "1px solid var(--border-color)",
                                borderRadius: "5px",
                                padding: "2px 4px",
                                fontSize: "0.68rem",
                                lineHeight: 1,
                                cursor: "pointer",
                                color: "var(--primary)",
                                flexShrink: 0,
                              }}
                            >
                              🪪
                            </button>
                          </div>
                        </td>
                        {!compactInputMode && (
                          <>
                            <td data-label="NISN" style={{ width: "112px", minWidth: "108px", fontFamily: "monospace", fontSize: "0.82rem", fontWeight: "600" }}>
                              {isTemporaryNisn(student.nisn) ? (
                                <div
                                  style={{ display: "inline-flex", flexDirection: "column", alignItems: "flex-start", gap: "2px" }}
                                  title="Masih memakai ID Sementara. Anda dapat melengkapi NISN asli via Edit Siswa atau Impor Excel resmi nanti."
                                >
                                  <span style={{ fontSize: "0.68rem", padding: "1px 6px", borderRadius: "999px", backgroundColor: "rgba(245, 158, 11, 0.14)", color: "#d97706", fontWeight: "700", fontFamily: "sans-serif" }}>
                                    ⏳ ID Sementara
                                  </span>
                                  <span style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>{maskNisn(student.nisn)}</span>
                                </div>
                              ) : (
                                maskNisn(student.nisn)
                              )}
                            </td>
                            <td data-label="Tgl Lahir" style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>
                              {student.tanggalLahir ? maskDob(student.tanggalLahir) : <span style={{ color: "var(--text-muted)", fontStyle: "italic", fontSize: "0.78rem" }}>Belum diisi</span>}
                            </td>
                          </>
                        )}

                        {/* Dynamic Inputs for Grades */}
                        {kelas.kolomNilai.map(col => {
                          const colsToRender = col.isGroup && col.subKolom?.length > 0 ? col.subKolom : [col];
                          const isColHidden = hiddenAspekIds.includes(col.id);
                          
                          return colsToRender.map((sub, subIdx) => {
                            const cellKey = `${student.nisn}-${sub.id}`;
                            const remSaveKey = `rem-${cellKey}`;
                            const currentStatus = isRemedialTableMode
                              ? (saveStatus[remSaveKey] || "idle")
                              : (saveStatus[cellKey] || "idle");
                            const isFirstInGroup = subIdx === 0;
                            const { originalGrade, isBlank, activeRemedial } = getCellOriginalGrade(student, sub.id);
                            const isPengayaanCell = !isBlank && originalGrade >= remedialConfig.kkm;
                            const remedialInputVal =
                              temporaryRemedialScores[cellKey] !== undefined
                                ? temporaryRemedialScores[cellKey]
                                : activeRemedial?.nilaiTes !== undefined
                                  ? activeRemedial.nilaiTes
                                  : "";
                            const hasRemedialInput =
                              remedialInputVal !== "" &&
                              remedialInputVal !== null &&
                              !isNaN(Number(remedialInputVal));
                            const remedialPreview =
                              isRemedialTableMode && !sub.isPresensi && hasRemedialInput
                                ? computeRemedialOrPengayaanFinal({
                                    nilaiAwal: originalGrade,
                                    tesInput: remedialInputVal,
                                    kkm: remedialConfig.kkm,
                                    remedialPolicy: remedialConfig.remedialPolicy,
                                    effectiveMaxCap: remedialConfig.effectiveMaxCap,
                                  })
                                : null;

                            return (
                              <td
                                data-label={`${isColHidden ? "🔒 " : ""}${sub.nama || col.nama}`}
                                key={sub.id}
                                style={{
                                  textAlign: "center",
                                  position: "relative",
                                  borderLeft: isFirstInGroup && col.isGroup ? `2px solid ${isColHidden ? "rgba(239, 68, 68, 0.35)" : "var(--border-focus)"}` : isColHidden ? "1px dashed rgba(239, 68, 68, 0.35)" : undefined,
                                  backgroundColor: isColHidden ? "rgba(239, 68, 68, 0.025)" : undefined
                                }}
                              >
                                <div className="grade-input-wrap" style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", justifyContent: "center", position: "relative", width: "66px", gap: isRemedialTableMode && !sub.isPresensi ? "2px" : 0 }}>
                                  {sub.isPresensi ? (
                                    <div 
                                      className="form-input" 
                                      style={{ 
                                        width: "100%", 
                                        padding: "6px 8px", 
                                        fontSize: "0.85rem",
                                        textAlign: "center",
                                        backgroundColor: "rgba(16, 185, 129, 0.05)", 
                                        color: "var(--success)", 
                                        fontWeight: "800",
                                        border: "1px dashed rgba(16, 185, 129, 0.4)",
                                        borderRadius: "var(--radius-md)",
                                        cursor: "not-allowed",
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        minHeight: "33px"
                                      }}
                                      title="Otomatis terisi dari persentase kehadiran"
                                    >
                                      {getColScore(student, sub, null).score !== null ? Math.round(getColScore(student, sub, null).score) : "-"}
                                    </div>
                                  ) : isRemedialTableMode ? (
                                    <>
                                      <div style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "0.64rem", fontWeight: "700", lineHeight: 1.1 }}>
                                        <span style={{ color: isBlank ? "var(--text-muted)" : isPengayaanCell ? "#10b981" : "#ef4444" }}>
                                          {isBlank ? "-" : `Murni ${originalGrade}`}
                                        </span>
                                        <span
                                          style={{
                                            padding: "0 4px",
                                            borderRadius: "4px",
                                            fontSize: "0.6rem",
                                            backgroundColor: isBlank
                                              ? "rgba(148, 163, 184, 0.16)"
                                              : isPengayaanCell
                                                ? "rgba(16, 185, 129, 0.14)"
                                                : "rgba(239, 68, 68, 0.14)",
                                            color: isBlank
                                              ? "var(--text-muted)"
                                              : isPengayaanCell
                                                ? "#10b981"
                                                : "#ef4444",
                                          }}
                                          title={
                                            isBlank
                                              ? "Nilai murni masih kosong — isi di Mode Reguler terlebih dahulu"
                                              : isPengayaanCell
                                                ? "Program Pengayaan (≥ KKM)"
                                                : "Program Remedial (< KKM)"
                                          }
                                        >
                                          {isBlank ? "Kosong" : isPengayaanCell ? "P" : "R"}
                                        </span>
                                      </div>
                                      <input
                                        id={`rem-grade-${student.nisn}-${sub.id}`}
                                        type="text"
                                        inputMode="numeric"
                                        pattern="[0-9]*"
                                        size={4}
                                        maxLength={3}
                                        disabled={isBlank}
                                        value={isBlank ? "" : remedialInputVal}
                                        onChange={(e) => handleRemedialGradeChange(student.nisn, sub.id, e.target.value)}
                                        onBlur={(e) => handleRemedialGradeBlur(student.nisn, sub.id, e.target.value)}
                                        onWheel={(e) => e.target.blur()}
                                        onPaste={(e) => handleGradePaste(e, student.nisn, sub.id, true, tableDisplayedStudents)}
                                        {...getGradeNoteEventHandlers(student, sub)}
                                        onKeyDown={(e) => {
                                          if (e.key === "Enter") {
                                            e.preventDefault();
                                            handleRemedialGradeBlur(student.nisn, sub.id, e.target.value);
                                            const currentRowIdx = tableDisplayedStudents.findIndex(s => s.nisn === student.nisn);
                                            const nextStudent = tableDisplayedStudents[currentRowIdx + 1];
                                            if (nextStudent) {
                                              const nextInput = document.getElementById(`rem-grade-${nextStudent.nisn}-${sub.id}`);
                                              if (nextInput) {
                                                nextInput.focus();
                                                nextInput.select();
                                              }
                                            }
                                          }
                                        }}
                                        readOnly={kelas.archived || isLocked || isBlank}
                                        onClick={() => handleLockedAction()}
                                        className="form-input grade-cell-input grade-cell-remedial"
                                        title={
                                          isBlank
                                            ? "Nilai murni masih kosong — isi di Mode Reguler terlebih dahulu"
                                            : isPengayaanCell
                                              ? "Ketik nilai tes pengayaan (Klik kanan / 2x untuk catatan)"
                                              : "Ketik nilai tes remedial (Klik kanan / 2x untuk catatan)"
                                        }
                                        style={{
                                          padding: "6px 6px",
                                          fontSize: "0.86rem",
                                          fontWeight: "bold",
                                          textAlign: "center",
                                          border: isBlank
                                            ? "1.5px dashed var(--border-color)"
                                            : currentStatus === "saved"
                                              ? "2px solid var(--success)"
                                              : currentStatus === "saving"
                                                ? "2px solid #8b5cf6"
                                                : currentStatus === "failed"
                                                  ? "2px solid var(--danger)"
                                                  : activeRemedial
                                                    ? "1.5px solid rgba(16, 185, 129, 0.55)"
                                                    : "1.5px solid var(--border-color)",
                                          backgroundColor: isBlank
                                            ? "var(--bg-tertiary)"
                                            : currentStatus === "saving"
                                              ? "rgba(139, 92, 246, 0.08)"
                                              : activeRemedial
                                                ? "rgba(16, 185, 129, 0.05)"
                                                : "var(--bg-primary)",
                                          opacity: isBlank ? 0.65 : 1,
                                          transition: "all 0.15s ease",
                                          cursor: (kelas.archived || isLocked || isBlank) ? "not-allowed" : "text",
                                          borderRadius: "var(--radius-sm)",
                                          width: "100%",
                                          boxSizing: "border-box",
                                        }}
                                        placeholder={isBlank ? "-" : "+"}
                                      />
                                      {!isBlank && remedialPreview && (
                                        <span
                                          style={{
                                            fontSize: "0.63rem",
                                            fontWeight: "800",
                                            color: remedialPreview.finalVal >= remedialConfig.kkm ? "#10b981" : "#ef4444",
                                            lineHeight: 1.1,
                                          }}
                                        >
                                          → {remedialPreview.finalVal}
                                        </span>
                                      )}
                                    </>
                                  ) : (
                                    <input
                                      id={`grade-${student.nisn}-${sub.id}`}
                                      type="text"
                                      inputMode="numeric"
                                      pattern="[0-9]*"
                                      value={temporaryScores[cellKey] !== undefined ? temporaryScores[cellKey] : (student.nilai[sub.id] !== null && student.nilai[sub.id] !== undefined ? student.nilai[sub.id] : "")}
                                      onChange={(e) => handleGradeChange(student.nisn, sub.id, e.target.value)}
                                      onBlur={(e) => handleGradeBlur(student.nisn, sub.id, e.target.value)}
                                      onWheel={(e) => e.target.blur()}
                                      onPaste={(e) => handleGradePaste(e, student.nisn, sub.id)}
                                      {...getGradeNoteEventHandlers(student, sub)}
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter") {
                                          e.preventDefault();
                                          handleGradeBlur(student.nisn, sub.id, e.target.value);
                                          const currentRowIdx = tableDisplayedStudents.findIndex(s => s.nisn === student.nisn);
                                          const nextStudent = tableDisplayedStudents[currentRowIdx + 1];
                                          if (nextStudent) {
                                            const nextInput = document.getElementById(`grade-${nextStudent.nisn}-${sub.id}`);
                                            if (nextInput) {
                                              nextInput.focus();
                                              nextInput.select();
                                            }
                                          }
                                        }
                                      }}
                                      readOnly={kelas.archived || isLocked}
                                      onClick={() => handleLockedAction()}
                                      className="form-input grade-cell-input"
                                      title={[
                                        activeRemedial ? `${activeRemedial.status === "PENGAYAAN" ? "Pengayaan" : "Remedial"}: Murni ${activeRemedial.nilaiAwal} → Perbaikan ${activeRemedial.nilaiTes}` : null,
                                        student.nilai[`${sub.id}_catatan`] ? `Catatan: ${student.nilai[`${sub.id}_catatan`]} (Klik kanan/dobel-klik untuk edit)` : "Klik kanan atau dobel-klik untuk tambah catatan nilai",
                                      ].filter(Boolean).join(" • ")}
                                      style={{
                                        padding: "8px 8px",
                                        fontSize: "0.9rem",
                                        fontWeight: "bold",
                                        textAlign: "center",
                                        border: currentStatus === "saved" 
                                          ? "2px solid var(--success)" 
                                          : currentStatus === "saving"
                                            ? "2px solid var(--primary)" 
                                            : currentStatus === "failed"
                                              ? "2px solid var(--danger)"
                                              : "2px solid var(--border-color)",
                                        backgroundColor: currentStatus === "saving" ? "rgba(59,130,246,0.05)" : "var(--bg-primary)",
                                        transition: "all 0.15s ease",
                                        cursor: (kelas.archived || isLocked) ? "not-allowed" : "text",
                                        boxShadow: "inset 0 1px 3px rgba(0,0,0,0.05)",
                                        borderRadius: "var(--radius-sm)",
                                        width: "100%",
                                        boxSizing: "border-box"
                                      }}
                                      placeholder="+"
                                      min={0}
                                      max={100}
                                    />
                                  )}

                                  {!isRemedialTableMode && !sub.isPresensi && activeRemedial && (
                                    <span
                                      className="grade-remedial-pill"
                                      style={{
                                        position: "absolute",
                                        bottom: "-7px",
                                        left: "50%",
                                        transform: "translateX(-50%)",
                                        fontSize: "0.56rem",
                                        fontWeight: "800",
                                        color: activeRemedial.status === "PENGAYAAN" ? "#10b981" : "#7c3aed",
                                        backgroundColor: "var(--bg-secondary)",
                                        border: activeRemedial.status === "PENGAYAAN" ? "1px solid rgba(16, 185, 129, 0.35)" : "1px solid rgba(139, 92, 246, 0.35)",
                                        padding: "0 4px",
                                        borderRadius: "999px",
                                        lineHeight: 1.25,
                                        whiteSpace: "nowrap",
                                        pointerEvents: "none",
                                        zIndex: 2,
                                        boxShadow: "0 1px 2px rgba(0,0,0,0.06)",
                                      }}
                                      title={`${activeRemedial.status === "PENGAYAAN" ? "Pengayaan" : "Remedial"}: Murni ${activeRemedial.nilaiAwal} → Perbaikan ${activeRemedial.nilaiTes}`}
                                    >
                                      {activeRemedial.status === "PENGAYAAN" ? "P" : "R"}:{activeRemedial.nilaiAwal}→{activeRemedial.nilaiAkhir}
                                    </span>
                                  )}

                                  {/* Corner Marker for Grade Note & Touch Pill */}
                                  {student.nilai[`${sub.id}_catatan`] && (
                                    <button
                                      type="button"
                                      className="grade-note-corner-btn"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openGradeNoteModal(student, sub);
                                      }}
                                      title={`Catatan: ${student.nilai[`${sub.id}_catatan`]} (Klik untuk edit)`}
                                      aria-label={`Edit catatan nilai ${maskName(student.nama)}`}
                                      style={{
                                        top: isRemedialTableMode ? "16px" : "2px",
                                      }}
                                    />
                                  )}
                                  {!sub.isPresensi && !kelas.archived && !isLocked && !(isRemedialTableMode && isBlank) && (
                                    <button
                                      type="button"
                                      className="grade-note-touch-pill"
                                      onPointerDown={(e) => e.preventDefault()}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openGradeNoteModal(student, sub);
                                      }}
                                      title={student.nilai[`${sub.id}_catatan`] ? `Edit catatan: ${student.nilai[`${sub.id}_catatan`]}` : "Tambah catatan nilai"}
                                      aria-label={`Catatan nilai ${maskName(student.nama)}`}
                                    >
                                      💬
                                    </button>
                                  )}

                                  {/* Small status dots for auto-saving indicator */}
                                  {currentStatus === "saving" && (
                                    <span style={{ position: "absolute", right: "-12px", width: "6px", height: "6px", backgroundColor: "var(--primary)", borderRadius: "50%", display: "inline-block", animation: "pulse 0.6s infinite" }} title="Menyimpan..."></span>
                                  )}
                                  {currentStatus === "saved" && (
                                    <span style={{ position: "absolute", right: "-12px", width: "6px", height: "6px", backgroundColor: "var(--success)", borderRadius: "50%", display: "inline-block" }} title="Tersimpan!"></span>
                                  )}
                                  {currentStatus === "failed" && (
                                    <span style={{ position: "absolute", right: "-12px", width: "6px", height: "6px", backgroundColor: "var(--danger)", borderRadius: "50%", display: "inline-block" }} title="Gagal Menyimpan"></span>
                                  )}
                                </div>
                              </td>
                            );
                          });
                        })}

                        {/* Shortcut Quick Add Column Spacer */}
                        {true && (
                          <td style={{ backgroundColor: "var(--bg-secondary)", borderLeft: "1px dashed var(--border-color)", borderRight: "1px dashed var(--border-color)" }}></td>
                        )}

                        {/* Optional Dedicated Cell for Star Bonus (Bonus Keaktifan) */}
                        {kelas.skemaPenilaian?.enableBonusStars && (
                          <td data-label="Keaktifan (+)" className="col-bonus" style={{ textAlign: "center", backgroundColor: "rgba(245, 158, 11, 0.03)", padding: "6px 8px" }}>
                            <div style={{ display: "inline-flex", alignItems: "center", gap: "5px", justifyContent: "center" }}>
                              {getStudentTotalStars(student) > 0 && (
                                <button
                                  type="button"
                                  className="grade-star-btn"
                                  disabled={kelas.archived || isLocked}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleQuickRemoveStar(student);
                                  }}
                                  style={{
                                    background: "rgba(239, 68, 68, 0.12)",
                                    border: "1px solid rgba(239, 68, 68, 0.4)",
                                    borderRadius: "6px",
                                    padding: "2px 6px",
                                    cursor: (kelas.archived || isLocked) ? "not-allowed" : "pointer",
                                    opacity: (kelas.archived || isLocked) ? 0.5 : 1,
                                    fontSize: "0.75rem",
                                    fontWeight: "800",
                                    color: "#dc2626",
                                    lineHeight: "1"
                                  }}
                                  aria-label={`Kurangi 1 bonus ${maskName(student.nama)}`}
                                >
                                  −
                                </button>
                              )}
                              <button
                                type="button"
                                className="grade-star-btn"
                                disabled={kelas.archived || isLocked}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleQuickAddStar(student);
                                }}
                                style={{
                                  background: "rgba(245, 158, 11, 0.15)",
                                  border: "1px solid rgba(245, 158, 11, 0.4)",
                                  borderRadius: "6px",
                                  padding: "2px 7px",
                                  cursor: (kelas.archived || isLocked) ? "not-allowed" : "pointer",
                                  opacity: (kelas.archived || isLocked) ? 0.6 : 1,
                                  fontSize: "0.75rem",
                                  fontWeight: "700",
                                  color: "#d97706",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "3px",
                                  whiteSpace: "nowrap",
                                }}
                                aria-label={
                                  (kelas.archived || isLocked)
                                    ? "Kelas terkunci / diarsipkan"
                                    : kelas.skemaPenilaian?.bonusStarsAddToFinal !== false
                                      ? `Tambah 1 Bonus untuk ${maskName(student.nama)} (+1 bintang = +${getBonusStarWeight(kelas.skemaPenilaian)} Poin)`
                                      : `Tambah 1 Bintang untuk ${maskName(student.nama)}`
                                }
                              >
                                <span>⭐ {getStudentTotalStars(student) > 0 ? getStudentTotalStars(student) : "+"}</span>
                                {getStudentTotalStars(student) > 0 && (
                                  <span aria-hidden="true" style={{ fontSize: "0.7rem", fontWeight: "800", opacity: 0.72 }}>+</span>
                                )}
                              </button>
                            </div>
                          </td>
                        )}

                        {/* Weighted Final Score (always visible to teacher; status privat ditandai di header) */}
                        <td 
                          data-label="Nilai Akhir"
                          className="col-final"
                          onClick={() => {
                            if (!kelas.archived && !isLocked) {
                              setKatrolSiswa(student);
                              setKatrolModalOpen(true);
                            }
                          }}
                          style={{ 
                            textAlign: "center", 
                            fontWeight: "800", 
                            color: kelas.isNilaiAkhirGenerated ? "var(--primary)" : "var(--text-primary)", 
                            backgroundColor: "rgba(59,130,246,0.02)", 
                            padding: "6px 8px",
                            cursor: (!kelas.archived && !isLocked) ? "pointer" : "default",
                            position: "relative"
                          }}
                          title={(!kelas.archived && !isLocked) ? "Klik untuk penyesuaian nilai akhir (Katrol Rahasia)" : ""}
                        >
                          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "3px" }} className="final-score-cell">
                            <span style={{ position: "relative", display: "inline-flex", alignItems: "center", justifyContent: "center", lineHeight: 1.15 }}>
                              <span>{formatScore(finalScore)}</span>
                              {!student.nilai?._katrol && !kelas.archived && !isLocked && (
                                <span className="katrol-hint-icon" aria-hidden="true">🎛️</span>
                              )}
                            </span>

                            {(student.nilai?._norm || normExcludedSet.has(String(student.nisn)) || student.nilai?._katrol || (!isSelesai && kelas.kolomNilai.length > 0)) && (
                              <div style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", flexWrap: "wrap", gap: "3px" }}>
                                {student.nilai?._norm ? (
                                  <span style={{ 
                                    fontSize: "0.6rem", 
                                    backgroundColor: "rgba(139, 92, 246, 0.14)", 
                                    color: "#7c3aed", 
                                    border: "1px solid rgba(139, 92, 246, 0.28)", 
                                    padding: "0 4px", 
                                    borderRadius: "4px",
                                    fontWeight: "700",
                                    whiteSpace: "nowrap"
                                  }} title="Penyesuaian Normalisasi Kelas Aktif">
                                    📐{formatSignedScore(student.nilai._norm)}
                                  </span>
                                ) : normExcludedSet.has(String(student.nisn)) ? (
                                  <span style={{ 
                                    fontSize: "0.58rem", 
                                    backgroundColor: "rgba(148, 163, 184, 0.14)", 
                                    color: "var(--text-muted)", 
                                    border: "1px solid rgba(148, 163, 184, 0.28)", 
                                    padding: "0 4px", 
                                    borderRadius: "4px",
                                    fontWeight: "700",
                                    whiteSpace: "nowrap"
                                  }} title="Siswa ini dikecualikan dari normalisasi kelas">
                                    📐 Kecuali
                                  </span>
                                ) : null}
                                {student.nilai?._katrol ? (
                                  <span style={{ 
                                    fontSize: "0.6rem", 
                                    backgroundColor: "rgba(16, 185, 129, 0.14)", 
                                    color: "#059669", 
                                    border: "1px solid rgba(16, 185, 129, 0.28)", 
                                    padding: "0 4px", 
                                    borderRadius: "4px",
                                    fontWeight: "700",
                                    whiteSpace: "nowrap"
                                  }} title="Nilai Katrol Rahasia Aktif">
                                    🔒{formatSignedScore(student.nilai._katrol)}
                                  </span>
                                ) : null}
                                {!isSelesai && kelas.kolomNilai.length > 0 && (
                                  <span style={{ 
                                    fontSize: "0.59rem", 
                                    color: (student.nilai?._katrol || student.nilai?._norm) ? "#d97706" : "var(--text-muted)", 
                                    backgroundColor: (student.nilai?._katrol || student.nilai?._norm) ? "rgba(245, 158, 11, 0.12)" : "transparent", 
                                    border: (student.nilai?._katrol || student.nilai?._norm) ? "1px solid rgba(245, 158, 11, 0.28)" : "none", 
                                    padding: (student.nilai?._katrol || student.nilai?._norm) ? "0 4px" : "0 2px", 
                                    borderRadius: "4px", 
                                    fontWeight: "700",
                                    whiteSpace: "nowrap"
                                  }} title={(student.nilai?._katrol || student.nilai?._norm)
                                    ? `Komponen baru terisi ${jumlahAspekTerisi} dari ${kelas.kolomNilai.length}. Nilai baru yang diisi nanti akan menambah di atas penyesuaian ini.`
                                    : `Nilai kumulatif terisi: ${jumlahAspekTerisi} dari ${kelas.kolomNilai.length} komponen`
                                  }>
                                    {(student.nilai?._katrol || student.nilai?._norm) ? `⚠️ ${jumlahAspekTerisi}/${kelas.kolomNilai.length}` : `${jumlahAspekTerisi}/${kelas.kolomNilai.length}`}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </td>

                        {/* Row actions */}
                        <td data-label="Aksi" className="col-aksi" style={{ textAlign: "center" }}>
                          <div style={{ position: "relative", display: "inline-flex", justifyContent: "center" }}>
                            <button 
                              onClick={(e) => { 
                                e.stopPropagation(); 
                                const rect = e.currentTarget.getBoundingClientRect();
                                setStudentActionModal({ student, x: rect.right, y: rect.bottom }); 
                              }} 
                              className="btn btn-secondary student-row-action-btn" 
                              style={{ padding: "4px 8px", fontSize: "1.1rem", borderRadius: "6px", lineHeight: 1 }}
                              title="Aksi Siswa"
                            >
                              ⋮
                            </button>
                            {/* Aksi dropdown dipindahkan ke Modal untuk mencegah terpotong oleh tabel */}
                          </div>
                        </td>
                      </tr>

                    </Fragment>
                  );
                })
              ) : kelas.siswa.length > 0 && isRemedialTableMode && remedialFilterMode !== "all" ? (
                <tr>
                  <td colSpan={(compactInputMode ? 5 : 7) + kelas.kolomNilai.reduce((sum, col) => sum + (col.isGroup && col.subKolom?.length > 0 ? col.subKolom.length : 1), 0)} style={{ padding: "40px", textAlign: "center", color: "var(--text-muted)" }}>
                    <div style={{ fontSize: "1.1rem", marginBottom: "8px" }}>
                      {remedialFilterMode === "below_kkm" ? "🎉 Tidak ada siswa yang perlu remedial (< KKM)" : "Belum ada nilai perbaikan yang diisi"}
                    </div>
                    <button
                      type="button"
                      onClick={() => setRemedialFilterMode("all")}
                      className="btn btn-outline"
                      style={{ fontSize: "0.82rem", padding: "6px 14px", borderRadius: "6px", marginTop: "8px" }}
                    >
                      Tampilkan Semua Siswa
                    </button>
                  </td>
                </tr>
              ) : kelas.siswa.length > 0 && (studentFilterQuery.trim() !== "" || filterMissingDobOnly) ? (
                <tr>
                  <td colSpan={(compactInputMode ? 5 : 7) + kelas.kolomNilai.reduce((sum, col) => sum + (col.isGroup && col.subKolom?.length > 0 ? col.subKolom.length : 1), 0)} style={{ padding: "40px", textAlign: "center", color: "var(--text-muted)" }}>
                    <div style={{ fontSize: "1.1rem", marginBottom: "8px" }}>🔍 Tidak ditemukan siswa yang cocok</div>
                    <div style={{ fontSize: "0.85rem", color: "var(--text-secondary)", marginBottom: "16px" }}>
                      {filterMissingDobOnly
                        ? "Semua siswa yang cocok sudah memiliki tanggal lahir yang valid."
                        : <>Tidak ada siswa yang cocok dengan kata kunci: <strong>&ldquo;{studentFilterQuery}&rdquo;</strong></>}
                    </div>
                    <button
                      type="button"
                      onClick={() => { setStudentFilterQuery(""); setFilterMissingDobOnly(false); }}
                      className="btn btn-outline"
                      style={{ fontSize: "0.82rem", padding: "6px 14px", borderRadius: "6px" }}
                    >
                      ✕ Tampilkan Semua Siswa
                    </button>
                  </td>
                </tr>
              ) : (
                <tr>
                  <td colSpan={(compactInputMode ? 5 : 7) + kelas.kolomNilai.reduce((sum, col) => sum + (col.isGroup && col.subKolom?.length > 0 ? col.subKolom.length : 1), 0)} style={{ padding: kelas.siswa.length === 0 ? "20px" : "40px", textAlign: "center", color: "var(--text-muted)" }}>
                    {kelas.siswa.length === 0
                      ? renderQuickStartWizard()
                      : <span style={{ fontStyle: "italic" }}>Tidak ada siswa yang sesuai dengan filter atau pencarian saat ini.</span>}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        );
      })()}
    </div>
  </div>
    ) : kelas.siswa.length > 0 ? (
      <div
        style={{
          padding: "24px",
          borderRadius: "var(--radius-md)",
          backgroundColor: "var(--bg-secondary)",
          border: "1px solid rgba(16, 185, 129, 0.35)",
          display: "flex",
          flexDirection: "column",
          gap: "14px",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
          <div>
            <h4 style={{ margin: 0, fontSize: "1.05rem", fontWeight: "800", color: "var(--text-primary)" }}>
              ✅ {kelas.siswa.length} Siswa Sudah Masuk — Tinggal 1 Langkah Lagi!
            </h4>
            <p style={{ margin: "4px 0 0 0", fontSize: "0.84rem", color: "var(--text-secondary)" }}>
              Komponen penilaian (seperti Tugas, UTS, UAS) belum dibuat. Atur komponen &amp; bobot nilai sekarang agar tabel buku nilai langsung tampil dan siap diisi.
              {tempIdentityCount > 0 ? ` (${tempIdentityCount} siswa masih memakai ID Sementara.)` : ""}
            </p>
          </div>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => {
                setKelolaSiswaTab("tambah");
                setKelolaSiswaModalOpen(true);
              }}
              className="btn btn-secondary"
              style={{ fontSize: "0.82rem", padding: "8px 14px" }}
            >
              👥 Kelola Siswa ({kelas.siswa.length})
            </button>
            <button
              type="button"
              onClick={handleOpenKolomModal}
              className="btn btn-primary"
              style={{ fontSize: "0.85rem", padding: "8px 16px" }}
            >
              ⚙️ Atur Komponen &amp; Bobot Nilai
            </button>
          </div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", paddingTop: "6px", borderTop: "1px dashed var(--border-color)" }}>
          {kelas.siswa.slice(0, 18).map((s) => (
            <span
              key={s.nisn}
              style={{
                fontSize: "0.75rem",
                padding: "3px 9px",
                borderRadius: "999px",
                backgroundColor: "var(--bg-primary)",
                border: "1px solid var(--border-color)",
                color: "var(--text-primary)",
                fontWeight: "600",
              }}
            >
              {maskName(s.nama)}{isTemporaryNisn(s.nisn) ? " ⏳" : ""}
            </span>
          ))}
          {kelas.siswa.length > 18 && (
            <span style={{ fontSize: "0.75rem", padding: "3px 9px", color: "var(--text-muted)", fontWeight: "600" }}>
              +{kelas.siswa.length - 18} siswa lainnya
            </span>
          )}
        </div>
      </div>
    ) : (
      <div style={{ padding: "12px 0" }}>
        {renderQuickStartWizard()}
      </div>
    )}
      <BackupManagerModal
        isOpen={backupModalOpen}
        onClose={() => setBackupModalOpen(false)}
        kelasId={classId}
        onSuccess={() => { fetchClassDetail(); fetchLatestBackupDate(); }}
      />

      {/* Advanced Tools & Settings Modal */}
      <AdvancedToolsModal
        isOpen={advancedToolsModalOpen}
        onClose={() => setAdvancedToolsModalOpen(false)}
        classId={classId}
        kelas={kelas}
        isLocked={isLocked}
        fetchClassDetail={fetchClassDetail}
        onOpenNormModal={() => setNormModalOpen(true)}
        onOpenRemedialMode={() => {
          setActiveTab("nilai");
          setGradeTableMode("remedial");
        }}
        onOpenRemedialRules={() => setRemedialRulesModalOpen(true)}
        onResetNormalisasi={() => {
          if (handleLockedAction()) return;
          triggerConfirm(
            "Nonaktifkan Normalisasi Nilai? Semua penyesuaian normalisasi di kelas ini akan direset ke 0 (nilai asli & katrol rahasia tetap dipertahankan).",
            async () => {
              try {
                const normUpdates = (kelas.siswa || [])
                  .filter(s => s.nilai?._norm !== undefined && s.nilai?._norm !== null && Number(s.nilai._norm) !== 0)
                  .map(s => ({ nisn: s.nisn, nilai: { _norm: null } }));

                if (normUpdates.length > 0) {
                  const res = await fetch(`/api/kelas/${classId}/siswa/bulk-nilai`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ updates: normUpdates }),
                  });
                  if (!res.ok) throw new Error("Gagal mereset normalisasi");
                }

                const nextSkema = { ...(kelas?.skemaPenilaian || {}) };
                if (nextSkema.normConfig !== undefined) {
                  delete nextSkema.normConfig;
                  const resSkema = await fetch(`/api/kelas/${classId}`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ skemaPenilaian: nextSkema }),
                  });
                  if (!resSkema.ok) throw new Error("Gagal menghapus status normalisasi");
                }

                await fetchClassDetail();
              } catch {
                triggerAlert("Gagal menonaktifkan normalisasi.", null, { title: "Gagal", isDanger: true });
              }
            },
            { confirmText: "Ya, Nonaktifkan", isDanger: true }
          );
        }}
        onToggleBonusStars={handleToggleEnableBonusStars}
        onUpdateSkema={handleUpdateAdvancedSkema}
      />

      </div>



      </>
      )}
      </div>

      {/* Bulk Action Bar */}
      {mounted && selectedNisns.length > 0 && typeof document !== "undefined" && createPortal(
        <div
          className="no-print animate-fade-in"
          style={{
            position: "fixed",
            bottom: "24px",
            left: "50%",
            transform: "translateX(-50%)",
            backgroundColor: "rgba(15, 23, 42, 0.9)",
            backdropFilter: "blur(16px)",
            border: "1px solid rgba(255, 255, 255, 0.15)",
            borderRadius: "20px",
            padding: "12px 24px",
            display: "flex",
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "center",
            gap: "16px",
            boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.6), 0 0 40px rgba(59, 130, 246, 0.3)",
            zIndex: 9999,
            color: "#fff",
            width: "calc(100% - 32px)",
            maxWidth: "680px",
          }}
        >
          <span style={{ fontSize: "0.95rem", fontWeight: "700", display: "flex", alignItems: "center", gap: "6px", whiteSpace: "nowrap" }}>
            📋 {selectedNisns.length} Siswa Terpilih
          </span>
          
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: "10px" }}>
            <select
              style={{
                backgroundColor: "rgba(30, 41, 59, 0.9)",
                color: "#fff",
                border: "1px solid rgba(255, 255, 255, 0.2)",
                borderRadius: "8px",
                padding: "8px 12px",
                fontSize: "0.85rem",
                cursor: isLocked ? "not-allowed" : "pointer",
                outline: "none",
                maxWidth: "200px"
              }}
              defaultValue=""
              onChange={(e) => {
                if (handleLockedAction()) {
                  e.target.value = "";
                  return;
                }
                const targetId = e.target.value;
                if (targetId) {
                  handleBulkTransferStudents(targetId);
                  e.target.value = "";
                }
              }}
            >
              <option value="" disabled>🔄 Pindahkan ke kelas...</option>
              {availableClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nama} ({c.mataPelajaran})
                </option>
              ))}
            </select>

            <button
              onClick={(e) => {
                if (handleLockedAction()) return;
                handleBulkDeleteStudents(e);
              }}
              className="btn btn-primary"
              style={{
                backgroundColor: "var(--danger)",
                borderColor: "transparent",
                color: "#fff",
                padding: "8px 16px",
                fontSize: "0.85rem",
                fontWeight: "700",
                borderRadius: "8px",
                display: "flex",
                alignItems: "center",
                gap: "6px",
                cursor: isLocked ? "not-allowed" : "pointer",
              }}
            >
              🗑️ Hapus Massal
            </button>
            <button
              onClick={() => setSelectedNisns([])}
              className="btn btn-secondary"
              style={{
                padding: "8px 16px",
                fontSize: "0.85rem",
                fontWeight: "600",
                borderRadius: "8px",
                color: "#ccc",
                borderColor: "rgba(255, 255, 255, 0.2)",
                backgroundColor: "transparent",
              }}
            >
              Batal
            </button>
          </div>
        </div>,
        document.body
      )}

            {/* Off-Screen Dashboard for Overview Kelas Export (1080x1920 - 16:9 Portrait) */}
      <div id={`export-class-dashboard-${classId}`} style={{
        position: "absolute", left: "-9999px", top: 0, width: "1080px", height: "1920px", overflow: "hidden",
        backgroundColor: "#0f172a", padding: "80px 100px", 
        boxSizing: "border-box", display: "flex", flexDirection: "column", gap: "40px",
        color: "#f8fafc", fontFamily: "sans-serif"
      }}>
        {/* Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: "10px", borderBottom: "2px solid #334155", paddingBottom: "24px" }}>
          <div>
            <h2 style={{ fontSize: "3.2rem", fontWeight: "900", color: "#10b981", margin: 0, letterSpacing: "-1px" }}>OVERVIEW KELAS</h2>
            <p style={{ fontSize: "1.4rem", color: "#94a3b8", margin: "8px 0 0 0", fontWeight: "600" }}>
              Tahun Ajaran {kelas?.tahunAjaran || ""} &bull; Semester {kelas?.semester || "Ganjil"}
            </p>
          </div>
          <div style={{ textAlign: "right" }}>
            <h3 style={{ fontSize: "2.6rem", fontWeight: "900", margin: 0, letterSpacing: "-1.5px", background: "linear-gradient(135deg, #f8fafc 30%, #38bdf8)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>CekNilai</h3>
            <p style={{ fontSize: "1rem", color: "#64748b", margin: "4px 0 0 0", fontWeight: "700", letterSpacing: "1px" }}>ANALYTICS REPORT</p>
          </div>
        </div>

        {/* SECTION 1: Identitas & Top Metrics */}
        <div style={{ display: "grid", gridTemplateColumns: "1.2fr 0.8fr", gap: "24px" }}>
          <div style={{ backgroundColor: "#1e293b", padding: "30px 40px", borderRadius: "24px", border: "1px solid #334155", display: "flex", flexDirection: "column", justifyContent: "center" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "20px" }}>
              <div>
                <p style={{ color: "#94a3b8", fontSize: "1.1rem", margin: "0 0 4px 0", fontWeight: "700", letterSpacing: "1px" }}>NAMA KELAS</p>
                <p style={{ fontSize: "2.2rem", fontWeight: "800", margin: 0, color: "#f8fafc" }}>{kelas?.nama || "-"}</p>
              </div>
              <div style={{ textAlign: "right" }}>
                <p style={{ color: "#94a3b8", fontSize: "1.1rem", margin: "0 0 4px 0", fontWeight: "700", letterSpacing: "1px" }}>MATA PELAJARAN</p>
                <p style={{ fontSize: "1.8rem", fontWeight: "700", margin: 0, color: "#38bdf8" }}>{kelas?.mataPelajaran || "-"}</p>
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
              <div>
                <p style={{ color: "#94a3b8", fontSize: "1.1rem", margin: "0 0 4px 0", fontWeight: "700", letterSpacing: "1px" }}>GURU PENGAMPU</p>
                <p style={{ fontSize: "1.6rem", fontWeight: "700", margin: 0, color: "#e2e8f0" }}>{guruProfile?.nama || kelas?.userId || "Guru Pengampu"}</p>
              </div>
              <div style={{ textAlign: "right" }}>
                <p style={{ color: "#94a3b8", fontSize: "1.1rem", margin: "0 0 4px 0", fontWeight: "700", letterSpacing: "1px" }}>TOTAL SISWA</p>
                <p style={{ fontSize: "2.2rem", fontWeight: "800", margin: 0, color: "#f8fafc" }}>{analyticsData?.totalCount ?? 0}</p>
              </div>
            </div>
          </div>

          <div style={{ backgroundColor: "#1e293b", padding: "30px 40px", borderRadius: "24px", border: "1px solid #334155", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", position: "relative", overflow: "hidden" }}>
             <div style={{ position: "absolute", right: "-20px", top: "-20px", fontSize: "8rem", opacity: 0.05 }}>📊</div>
             <p style={{ color: "#38bdf8", fontSize: "1.2rem", margin: "0 0 10px 0", fontWeight: "800", letterSpacing: "1.5px", textTransform: "uppercase" }}>Rata-Rata Kelas</p>
             <h1 style={{ fontSize: "6rem", fontWeight: "900", margin: 0, lineHeight: 1, color: "#10b981" }}>{analyticsData?.classAvg ?? "-"}</h1>
             <p style={{ color: "#94a3b8", fontSize: "1.1rem", margin: "16px 0 0 0", fontWeight: "600" }}>Dari {analyticsData?.completeCount ?? 0} siswa bernilai lengkap</p>
          </div>
        </div>

        {/* SECTION 2: Kelulusan & Nilai Ekstrem */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "24px" }}>
          {/* Donut Chart Kelulusan */}
          <div style={{ backgroundColor: "#1e293b", padding: "30px 40px", borderRadius: "24px", border: "1px solid #334155", display: "flex", alignItems: "center", gap: "30px" }}>
             {(() => {
               const pass = analyticsData?.passCount ?? 0;
               const total = analyticsData?.completeCount || 1; // avoid div by 0
               const fail = total - pass;
               const passPct = Math.round((pass / total) * 100);
               const failPct = 100 - passPct;
               const R = 70;
               const C = 2 * Math.PI * R;
               const passDash = (passPct / 100) * C;
               return (
                 <>
                   <div style={{ position: "relative", width: "160px", height: "160px" }}>
                     <svg width="160" height="160" viewBox="0 0 160 160">
                        {/* Circle Background */}
                        <circle cx="80" cy="80" r={R} fill="none" stroke="#f43f5e" strokeWidth="16" />
                        {/* Circle Pass */}
                        <circle cx="80" cy="80" r={R} fill="none" stroke="#10b981" strokeWidth="16" strokeDasharray={`${passDash} ${C}`} strokeLinecap="round" transform="rotate(-90 80 80)" />
                     </svg>
                     <div style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
                        <span style={{ fontSize: "2rem", fontWeight: "900", color: "#f8fafc", lineHeight: 1 }}>{passPct}%</span>
                        <span style={{ fontSize: "0.8rem", color: "#94a3b8", fontWeight: "700" }}>LULUS</span>
                     </div>
                   </div>
                   <div style={{ flex: 1 }}>
                     <p style={{ color: "#38bdf8", fontSize: "1.1rem", margin: "0 0 16px 0", fontWeight: "800", letterSpacing: "1px", textTransform: "uppercase" }}>Tingkat Kelulusan</p>
                     <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "12px" }}>
                       <div style={{ width: "16px", height: "16px", borderRadius: "4px", backgroundColor: "#10b981" }}></div>
                       <div style={{ flex: 1, fontSize: "1.1rem", fontWeight: "700", color: "#e2e8f0" }}>Lulus (≥ {kelas?.skemaPenilaian?.kkm !== undefined && kelas?.skemaPenilaian?.kkm !== null && kelas?.skemaPenilaian?.kkm !== "" ? kelas.skemaPenilaian.kkm : "Belum Diatur ⚠️"})</div>
                       <div style={{ fontSize: "1.4rem", fontWeight: "800", color: "#10b981" }}>{pass}</div>
                     </div>
                     <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                       <div style={{ width: "16px", height: "16px", borderRadius: "4px", backgroundColor: "#f43f5e" }}></div>
                       <div style={{ flex: 1, fontSize: "1.1rem", fontWeight: "700", color: "#e2e8f0" }}>Belum Lulus</div>
                       <div style={{ fontSize: "1.4rem", fontWeight: "800", color: "#f43f5e" }}>{fail}</div>
                     </div>
                   </div>
                 </>
               );
             })()}
          </div>

          {/* Extremes */}
          <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
            <div style={{ backgroundColor: "#1e293b", padding: "26px 30px", borderRadius: "24px", border: "1px solid #334155", display: "flex", justifyContent: "space-between", alignItems: "center", flex: 1 }}>
               <div>
                 <p style={{ color: "#eab308", fontSize: "1rem", margin: "0 0 6px 0", fontWeight: "700", letterSpacing: "1px" }}>NILAI TERTINGGI</p>
                 <h3 style={{ fontSize: "2.5rem", fontWeight: "900", margin: 0, color: "#f8fafc" }}>{analyticsData?.highest?.finalScore ?? "-"}</h3>
                 <p style={{ color: "#94a3b8", fontSize: "1.1rem", margin: "6px 0 0 0", fontWeight: "600" }}>{analyticsData?.highest?.nama ? maskName(analyticsData.highest.nama) : ""}</p>
               </div>
               <div style={{ fontSize: "3rem" }}>🏆</div>
            </div>
            <div style={{ backgroundColor: "#1e293b", padding: "26px 30px", borderRadius: "24px", border: "1px solid #334155", display: "flex", justifyContent: "space-between", alignItems: "center", flex: 1 }}>
               <div>
                 <p style={{ color: "#f43f5e", fontSize: "1rem", margin: "0 0 6px 0", fontWeight: "700", letterSpacing: "1px" }}>NILAI TERENDAH</p>
                 <h3 style={{ fontSize: "2.5rem", fontWeight: "900", margin: 0, color: "#f8fafc" }}>{analyticsData?.lowest?.finalScore ?? "-"}</h3>
                 <p style={{ margin: "6px 0 0 0", height: "1.1rem" }}></p>
               </div>
               <div style={{ fontSize: "3rem" }}>📉</div>
            </div>
          </div>
        </div>

        {/* SECTION 3: Radar Chart & Predikat */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "24px", flex: 1 }}>
           
           {/* Radar Chart: Rata-rata per Komponen */}
           <div style={{ backgroundColor: "#1e293b", padding: "30px", borderRadius: "24px", border: "1px solid #334155", display: "flex", flexDirection: "column", alignItems: "center" }}>
             <p style={{ color: "#38bdf8", fontSize: "1.2rem", margin: "0 0 20px 0", fontWeight: "800", letterSpacing: "1px", textTransform: "uppercase", alignSelf: "flex-start", paddingLeft: "10px" }}>Rata-Rata per Aspek</p>
             {(() => {
                const aspects = analyticsData?.aspectAvg || [];
                if (aspects.length < 3) {
                  return (
                    <div style={{ width: "100%", flex: 1, display: "flex", flexDirection: "column", gap: "16px", justifyContent: "center" }}>
                      {aspects.map(aspect => (
                        <div key={aspect.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "20px", backgroundColor: "#0f172a", borderRadius: "16px", border: "1px solid #334155" }}>
                           <div>
                             <div style={{ fontSize: "1.3rem", fontWeight: "700", color: "#f8fafc" }}>{aspect.nama}</div>
                             <div style={{ fontSize: "1rem", color: "#94a3b8", fontWeight: "600", marginTop: "4px" }}>Bobot {aspect.bobot}%</div>
                           </div>
                           <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "4px" }}>
                             <div style={{ fontSize: "2.5rem", fontWeight: "900", lineHeight: 1, color: (kelas?.skemaPenilaian?.kkm !== undefined && kelas?.skemaPenilaian?.kkm !== null && kelas?.skemaPenilaian?.kkm !== "" && aspect.avg >= kelas.skemaPenilaian.kkm) ? "#10b981" : "#f43f5e" }}>
                               {aspect.avg}
                             </div>
                             <div style={{ fontSize: "0.85rem", color: "#eab308", fontWeight: "700" }}>🏆 {aspect.topStudent && aspect.topStudent !== "-" ? maskName(aspect.topStudent) : "-"}</div>
                           </div>
                        </div>
                      ))}
                    </div>
                  );
                }

                const N = aspects.length;
                const CX = 170, CY = 160, R = 100; // Smaller radius to fit tighter column
                const toXY = (i, val) => {
                  const angle = (Math.PI * 2 * i) / N - Math.PI / 2;
                  const r = (val / 100) * R;
                  return [CX + r * Math.cos(angle), CY + r * Math.sin(angle)];
                };
                const gridLevels = [20, 40, 60, 80, 100];
                
                // Helper to abbreviate long aspect names (e.g., "Ujian Tengah Semester" -> "UTS")
                const abbreviate = (name) => {
                  if (name.length <= 12) return name;
                  const words = name.split(/[\s_-]+/);
                  if (words.length > 1) {
                     return words.map(w => w.charAt(0).toUpperCase() + (/\d+/.test(w) ? w.replace(/\D/g, '') : '')).join("");
                  }
                  return name.substring(0, 10) + "..";
                };

                return (
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", flex: 1, width: "100%" }}>
                    <div style={{ display: "flex", justifyContent: "center", alignItems: "center", width: "100%" }}>
                      <svg width="340" height="320" viewBox="0 0 340 320" xmlns="http://www.w3.org/2000/svg">
                        {/* Grid polygons */}
                        {gridLevels.map(level => (
                          <polygon
                            key={level}
                            points={Array.from({ length: N }, (_, i) => {
                              const angle = (Math.PI * 2 * i) / N - Math.PI / 2;
                              const r = (level / 100) * R;
                              return `${CX + r * Math.cos(angle)},${CY + r * Math.sin(angle)}`;
                            }).join(" ")}
                            fill="none" stroke={level === 100 ? "#475569" : "#1e3a5f"} strokeWidth={level === 100 ? "1.5" : "1"}
                          />
                        ))}
                        {/* Grid lines */}
                        {aspects.map((_, i) => {
                          const [x, y] = toXY(i, 100);
                          return <line key={i} x1={CX} y1={CY} x2={x} y2={y} stroke="#334155" strokeWidth="1" />;
                        })}
                        {/* Data polygon */}
                        <polygon
                          points={aspects.map((col, i) => toXY(i, col.avg).join(",")).join(" ")}
                          fill="rgba(16, 185, 129, 0.2)" stroke="#10b981" strokeWidth="3"
                        />
                        {/* Data points */}
                        {aspects.map((col, i) => {
                          const [x, y] = toXY(i, col.avg);
                          return <circle key={i} cx={x} cy={y} r="6" fill="#10b981" stroke="#f8fafc" strokeWidth="2.5" />;
                        })}
                        {/* Data labels (values) */}
                        {aspects.map((col, i) => {
                          const [x, y] = toXY(i, col.avg);
                          const offsetY = y < CY ? -14 : 22;
                          return <text key={i} x={x} y={y + offsetY} fill="#38bdf8" fontSize="16" fontWeight="800" textAnchor="middle">{col.avg}</text>;
                        })}
                        {/* Axis labels (names) */}
                        {aspects.map((col, i) => {
                          const angle = (Math.PI * 2 * i) / N - Math.PI / 2;
                          const lr = R + 25; // Label radius
                          const lx = CX + lr * Math.cos(angle);
                          const ly = CY + lr * Math.sin(angle);
                          const label = abbreviate(col.nama);
                          return (
                            <text key={i} x={lx} y={ly} fill="#cbd5e1" fontSize="12" fontWeight="700" textAnchor="middle" dominantBaseline="middle">
                              {label}
                            </text>
                          );
                        })}
                      </svg>
                    </div>

                    {/* Top Achievers per Aspect */}
                    <div style={{ marginTop: "auto", display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", width: "100%", padding: "10px 0 0 0" }}>
                      {aspects.slice(0, 10).map(col => (
                         <div key={col.id} style={{ display: "flex", flexDirection: "column", gap: "6px", backgroundColor: "#0f172a", padding: "12px 14px", borderRadius: "10px", border: "1px solid #334155" }}>
                            <div style={{ fontSize: "0.95rem", color: "#94a3b8", fontWeight: "700", whiteSpace: "normal", wordBreak: "break-word", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                              {col.nama}
                            </div>
                            <div style={{ display: "flex", alignItems: "flex-start", gap: "6px", width: "100%" }}>
                              <span style={{ fontSize: "1.1rem", marginTop: "1px" }}>🏆</span>
                              <div style={{ fontSize: "1.1rem", color: "#eab308", fontWeight: "800", whiteSpace: "normal", wordBreak: "break-word", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", flex: 1, lineHeight: "1.3" }}>
                                {col.topStudent && col.topStudent !== "-" ? maskName(col.topStudent) : "-"}
                              </div>
                            </div>
                         </div>
                      ))}
                    </div>
                  </div>
                );
             })()}
           </div>

           {/* Bar Chart: Distribusi Predikat */}
           <div style={{ backgroundColor: "#1e293b", padding: "30px", borderRadius: "24px", border: "1px solid #334155", display: "flex", flexDirection: "column" }}>
             <p style={{ color: "#38bdf8", fontSize: "1.2rem", margin: "0 0 30px 0", fontWeight: "800", letterSpacing: "1px", textTransform: "uppercase" }}>Distribusi Predikat</p>
             <div style={{ display: "flex", flexDirection: "column", gap: "36px", flex: 1 }}>
                {analyticsData?.gradeDist && Object.entries(analyticsData.gradeDist).map(([pred, count]) => {
                  const maxCount = Math.max(...Object.values(analyticsData.gradeDist), 1);
                  const pct = Math.round((count / maxCount) * 100);
                  const color = pred === 'A' || pred === 'B' ? '#10b981' : pred === 'C' ? '#f59e0b' : '#f43f5e';
                  return (
                    <div key={pred} style={{ display: "flex", alignItems: "center", gap: "20px" }}>
                       <div style={{ width: "50px", height: "50px", borderRadius: "12px", backgroundColor: "rgba(15,23,42,0.5)", border: `2px solid ${color}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: "1.8rem", fontWeight: "900", color }}>
                         {pred}
                       </div>
                       <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "8px" }}>
                         <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
                           <span style={{ fontSize: "1rem", color: "#94a3b8", fontWeight: "700" }}>
                             {pred === 'A' ? "Sangat Baik" : pred === 'B' ? "Baik" : pred === 'C' ? "Cukup" : "Kurang"}
                           </span>
                           <span style={{ fontSize: "1.4rem", fontWeight: "900", color: "#f8fafc" }}>{count} <span style={{ fontSize: "1rem", fontWeight: "600", color: "#64748b" }}>siswa</span></span>
                         </div>
                         <div style={{ width: "100%", backgroundColor: "#0f172a", height: "16px", borderRadius: "8px", overflow: "hidden" }}>
                            <div style={{ width: `${pct}%`, height: "100%", backgroundColor: color, borderRadius: "8px", position: "relative" }}>
                              <div style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundImage: "linear-gradient(90deg, rgba(255,255,255,0.1) 0%, rgba(255,255,255,0) 100%)" }}></div>
                            </div>
                         </div>
                       </div>
                    </div>
                  );
                })}
             </div>
           </div>
        </div>
        
        {/* Footer / Watermark */}
        <div style={{ textAlign: "center", marginTop: "auto", borderTop: "1px solid #334155", paddingTop: "20px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ color: "#64748b", fontSize: "1rem", fontWeight: "600", letterSpacing: "1px" }}>
            Di-generate otomatis dari CekNilai App
          </div>
          <div style={{ color: "#475569", fontSize: "0.9rem", fontWeight: "600", fontFamily: "monospace" }}>
            ID: {classId.substring(0, 8).toUpperCase()} / {new Date().toLocaleDateString('id-ID')}
          </div>
        </div>
      </div>
      
      {/* Modal Download Generated Overview */}
      {generatedOverviewImage && (
        <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.85)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, backdropFilter: "blur(4px)" }} className="animate-fade-in">
          <div className="glass-card" style={{ width: "95%", maxWidth: "600px", padding: "30px", display: "flex", flexDirection: "column", alignItems: "center", position: "relative", maxHeight: "90vh", overflowY: "auto", border: "1px solid rgba(255,255,255,0.1)", background: "var(--bg-primary)" }}>
            <button onClick={() => setGeneratedOverviewImage(null)} style={{ position: "absolute", top: "15px", right: "15px", background: "rgba(255,255,255,0.1)", border: "none", width: "32px", height: "32px", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "1rem", cursor: "pointer", color: "var(--text-primary)", transition: "all 0.2s" }}>✕</button>
            
            <div style={{ textAlign: "center", marginBottom: "20px" }}>
              <div style={{ fontSize: "3rem", marginBottom: "10px" }}>✅</div>
              <h3 style={{ fontSize: "1.5rem", fontWeight: "800", margin: "0 0 8px 0" }}>Overview Berhasil Dibuat!</h3>
              <p style={{ color: "var(--text-secondary)", fontSize: "0.9rem", margin: 0 }}>Klik tombol unduh di bawah untuk menyimpannya ke perangkat Anda.</p>
            </div>
            
            <div style={{ width: "100%", borderRadius: "12px", overflowY: "auto", overflowX: "hidden", border: "1px solid rgba(255,255,255,0.1)", marginBottom: "24px", boxShadow: "0 20px 40px rgba(0,0,0,0.4)", maxHeight: "40vh" }}>
              <img src={generatedOverviewImage.url} alt="Overview Kelas" style={{ width: "100%", height: "auto", display: "block" }} />
            </div>
            
            <div style={{ display: "flex", gap: "12px", width: "100%" }}>
              <button onClick={() => setGeneratedOverviewImage(null)} className="btn btn-secondary" style={{ flex: 1, padding: "12px", fontSize: "0.95rem" }}>Tutup</button>
              <a href={generatedOverviewImage.url} download={generatedOverviewImage.filename} className="btn btn-primary" style={{ flex: 2, padding: "12px", fontSize: "0.95rem", textAlign: "center", display: "flex", alignItems: "center", justifyContent: "center", gap: "8px" }} onClick={() => setTimeout(() => setGeneratedOverviewImage(null), 500)}>
                ⬇️ Unduh Gambar (PNG)
              </a>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ADD/EDIT STUDENT */}
      {siswaModalOpen && (
        <div style={{ position: "fixed", top: 0, left: 0, width: "100%", height: "100%", backgroundColor: "rgba(0,0,0,0.5)", backdropFilter: "blur(4px)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}>
          <div className="glass-card animate-fade-in modal-content-scroll" style={{ width: "100%", maxWidth: "450px" }}>
            <h3 style={{ fontSize: "1.4rem", fontWeight: "800", marginBottom: "20px" }}>
              {isEditingSiswa ? "✏️ Edit Biodata Siswa" : "👤 Tambah Siswa Baru"}
            </h3>

            <form onSubmit={handleSiswaSubmit} style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">
                  NISN Siswa{" "}
                  <span style={{ fontWeight: "500", color: "var(--text-muted)", fontSize: "0.78rem" }}>
                    {isEditingSiswa ? "(10-digit)" : "(Opsional jika belum ada)"}
                  </span>
                </label>
                <input
                  type="text"
                  placeholder="Contoh: 1234567890 (atau kosongkan dulu)"
                  className="form-input"
                  value={nisn}
                  onChange={(e) => setNisn(e.target.value)}
                  maxLength={20}
                />
                {!isEditingSiswa ? (
                  <small style={{ color: "var(--text-muted)", fontSize: "0.75rem", marginTop: "4px", display: "block" }}>
                    Kosongkan jika belum mendapat NISN dari operator — sistem otomatis membuatkan ID Sementara (TMP...).
                  </small>
                ) : isTemporaryNisn(oldNisn) ? (
                  <small style={{ color: "#d97706", fontSize: "0.75rem", marginTop: "4px", display: "block", fontWeight: "600" }}>
                    ⏳ Siswa ini masih memakai ID Sementara. Anda dapat menggantinya dengan NISN resmi tanpa menghapus nilai.
                  </small>
                ) : null}
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Nama Lengkap Siswa</label>
                <input
                  type="text"
                  placeholder="Contoh: Aditya Pratama"
                  className="form-input"
                  value={namaSiswa}
                  onChange={(e) => setNamaSiswa(e.target.value)}
                  required
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">
                  Tanggal Lahir{" "}
                  <span style={{ fontWeight: "500", color: "var(--text-muted)", fontSize: "0.78rem" }}>(Opsional)</span>
                </label>
                <input
                  type="date"
                  className="form-input"
                  value={tanggalLahir}
                  onChange={(e) => setTanggalLahir(e.target.value)}
                />
              </div>

              {isEditingSiswa && (
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Pindahkan ke Kelas Lain (Opsional)</label>
                  <select
                    className="form-input"
                    value={targetClassId}
                    onChange={(e) => setTargetClassId(e.target.value)}
                    style={{ backgroundColor: "var(--bg-primary)", color: "var(--text-primary)" }}
                  >
                    <option value="">-- Tetap di kelas saat ini --</option>
                    {availableClasses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nama} - {c.mataPelajaran} ({c.tahunAjaran})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {siswaError && (
                <div style={{ padding: "10px", borderRadius: "var(--radius-sm)", backgroundColor: "var(--danger-glow)", color: "var(--danger)", fontSize: "0.85rem" }}>
                  ❌ {siswaError}
                </div>
              )}

              <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
                <button type="button" onClick={() => setSiswaModalOpen(false)} className="btn btn-secondary" disabled={isSubmittingSiswa}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary" disabled={isSubmittingSiswa}>
                  {isSubmittingSiswa ? (
                    <>
                      <span className="btn-spinner" />
                      <span>Menyimpan...</span>
                    </>
                  ) : "Simpan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}




      {/* MODAL: ROMBEL SELECTION */}
      {rombelSelectModalOpen && (
        <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.5)", backdropFilter: "blur(4px)", zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center", padding: "16px" }}>
          <div className="glass-card animate-fade-in" style={{ width: "100%", maxWidth: "480px", display: "flex", flexDirection: "column", gap: "16px", padding: "24px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "12px", borderBottom: "1px solid var(--border-color)", paddingBottom: "12px" }}>
              <span style={{ fontSize: "1.5rem" }}>👥</span>
              <h3 style={{ fontSize: "1.1rem", fontWeight: "800", color: "var(--primary)", margin: 0 }}>Pilih Rombongan Belajar</h3>
            </div>
            
            <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--text-secondary)", lineHeight: "1.5" }}>
              File Excel/Dapodik yang Anda unggah mengandung data siswa dari <strong>beberapa kelas sekaligus</strong> ({availableRombels.length} rombel terdeteksi).
              <br/><br/>
              Anda saat ini sedang mengimpor ke kelas <strong style={{ color: "var(--text-primary)" }}>{kelas.nama}</strong>. Silakan pilih satu rombel yang datanya ingin diekstrak:
            </p>

            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              <label style={{ fontSize: "0.8rem", fontWeight: "600", color: "var(--text-secondary)" }}>Pilih Rombel / Kelas:</label>
              <select 
                value={selectedRombelFilter}
                onChange={(e) => setSelectedRombelFilter(e.target.value)}
                className="form-input"
                style={{ fontSize: "0.9rem", padding: "10px" }}
              >
                {availableRombels.map(r => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "12px", marginTop: "8px" }}>
              <button 
                onClick={() => setRombelSelectModalOpen(false)} 
                className="btn btn-secondary"
                style={{ padding: "8px 16px", fontSize: "0.85rem" }}
              >
                Batal
              </button>
              <button 
                onClick={() => {
                  const filtered = tempParsedSiswa.filter(s => s.rombel === selectedRombelFilter);
                  setPreviewList(filtered);
                  setRombelSelectModalOpen(false);
                  setPreviewModalOpen(true);
                }} 
                className="btn btn-primary"
                style={{ padding: "8px 24px", fontSize: "0.85rem", fontWeight: "700" }}
              >
                Lanjutkan Ekstrak &rarr;
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: PREMIUM EXCEL IMPORT PREVIEW & CONFIRMATION */}
      <ExcelImportPreviewModal
        isOpen={previewModalOpen}
        onClose={() => setPreviewModalOpen(false)}
        importWarnings={importWarnings}
        kelas={kelas}
        previewList={previewList}
        importing={importing}
        confirmImport={confirmImport}
      />

      {/* Global pulse CSS helper */}
      <style jsx global>{`
        @keyframes pulse {
          0% { opacity: 0.3; transform: scale(0.9); }
          50% { opacity: 1; transform: scale(1.1); }
          100% { opacity: 0.3; transform: scale(0.9); }
        }
        
        .presensi-stats-grid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 16px;
          padding: 0 24px;
          margin-bottom: 12px;
        }

        .presensi-stats-card {
          display: flex;
          align-items: center;
          gap: 16px;
          padding: 16px 20px;
          background-color: var(--bg-tertiary);
          border: 1px solid var(--border-color);
        }

        .presensi-accum-card {
          grid-column: span 2;
        }

        .mobile-scroll-hint {
          display: none;
        }
        
        @media (max-width: 1024px) {
          .presensi-stats-grid {
            grid-template-columns: repeat(2, 1fr);
            gap: 14px;
          }
        }

        .sticky-nama {
          position: sticky !important;
          left: 0;
          max-width: 150px !important;
          min-width: 150px !important;
          width: 150px !important;
          font-size: 0.88rem !important;
          white-space: nowrap !important;
          overflow: hidden !important;
          text-overflow: ellipsis !important;
          box-shadow: 4px 0 8px rgba(0,0,0,0.08) !important;
          z-index: 10 !important;
          transition: all 0.2s ease;
          border-right: 2px solid var(--border-color) !important;
          padding-right: 16px !important;
        }
        
        .sticky-nama.expanded-active {
          max-width: 250px !important;
          min-width: 250px !important;
          width: 250px !important;
          white-space: normal !important;
          word-break: break-word !important;
          z-index: 15 !important;
          overflow: visible !important;
        }
        
        .sticky-nama.expanded-active span {
          white-space: normal !important;
          overflow: visible !important;
          text-overflow: clip !important;
        }

        th.sticky-nama {
          background-color: var(--bg-tertiary) !important;
          z-index: 30 !important;
        }

        @media (max-width: 768px) {
          .mobile-scroll-hint {
            display: block;
            font-size: 0.72rem;
            color: var(--text-muted);
            text-align: center;
            margin-top: 4px;
            margin-bottom: 12px;
            font-style: italic;
          }
        }
        body.buku-nilai-fullscreen-active .sidebar,
        body.buku-nilai-fullscreen-active .header,
        body.buku-nilai-fullscreen-active .desktop-header,
        body.buku-nilai-fullscreen-active .mobile-header,
        body.buku-nilai-fullscreen-active .bottom-nav {
          display: none !important;
        }
        body.buku-nilai-fullscreen-active .main-content {
          margin-left: 0 !important;
          padding: 0 !important;
        }
        .buku-nilai-focus-card {
          animation: focusFadeIn 0.2s ease-out;
          padding-top: env(safe-area-inset-top, 0px) !important;
          padding-bottom: env(safe-area-inset-bottom, 0px) !important;
          overflow: hidden !important;
          display: flex !important;
          flex-direction: column !important;
          height: 100dvh !important;
          max-height: 100dvh !important;
          width: 100vw !important;
          max-width: 100vw !important;
          border: none !important;
          border-top: none !important;
          border-radius: 0 !important;
          backdrop-filter: none !important;
          -webkit-backdrop-filter: none !important;
          box-shadow: none !important;
          z-index: 250 !important;
        }
        .buku-nilai-focus-card:hover {
          transform: none !important;
          box-shadow: none !important;
        }

        .buku-nilai-focus-card .buku-nilai-header {
          flex-shrink: 0 !important;
        }

        .buku-nilai-focus-card .buku-nilai-focus-table-wrapper {
          flex: 1 1 auto !important;
          min-height: 0 !important;
          display: flex !important;
          flex-direction: column !important;
          overflow: hidden !important;
        }

        .buku-nilai-focus-card .table-container {
          flex: 1 1 auto !important;
          height: 100% !important;
          max-height: none !important;
          min-height: 0 !important;
          overflow-y: auto !important;
          overflow-x: auto !important;
        }

        .buku-nilai-focus-card .table-container thead {
          position: sticky !important;
          top: 0 !important;
          z-index: 20 !important;
        }

        .buku-nilai-focus-card .table-container thead th {
          background-color: var(--bg-tertiary) !important;
        }

        .buku-nilai-focus-card .col-select,
        .buku-nilai-focus-card th.col-select {
          position: sticky !important;
          left: 0 !important;
          z-index: 35 !important;
        }

        .buku-nilai-focus-card td.col-select {
          position: sticky !important;
          left: 0 !important;
          z-index: 6 !important;
        }

        .buku-nilai-focus-card .sticky-nama {
          left: 84px !important;
        }

        .buku-nilai-focus-card th.sticky-nama {
          top: 0 !important;
          left: 84px !important;
          z-index: 35 !important;
        }

        .buku-nilai-focus-card th[data-col="no"] {
          position: sticky !important;
          top: 0 !important;
          left: 44px !important;
          z-index: 35 !important;
        }

        .buku-nilai-focus-card td[data-col="no"] {
          position: sticky !important;
          left: 44px !important;
          z-index: 6 !important;
        }

        @media (min-width: 641px) and (max-width: 1024px) {
          .col-select,
          .col-no,
          .buku-nilai-focus-card .col-select,
          .buku-nilai-focus-card th.col-select,
          .buku-nilai-focus-card td.col-select,
          .buku-nilai-focus-card th[data-col="no"],
          .buku-nilai-focus-card td[data-col="no"] {
            position: static !important;
            left: auto !important;
          }
          .sticky-nama,
          .buku-nilai-focus-card .sticky-nama,
          .buku-nilai-focus-card th.sticky-nama {
            left: 0 !important;
            width: 175px !important;
            min-width: 175px !important;
            max-width: 175px !important;
          }
          .sticky-nama.expanded-active,
          .buku-nilai-focus-card .sticky-nama.expanded-active {
            width: 240px !important;
            min-width: 240px !important;
            max-width: 240px !important;
          }
          .grade-input-wrap {
            width: 76px !important;
          }
          .col-aksi {
            width: 72px !important;
            min-width: 72px !important;
          }
        }

        @media (max-width: 640px) {
          .col-select,
          .col-no,
          .buku-nilai-focus-card .col-select,
          .buku-nilai-focus-card th.col-select,
          .buku-nilai-focus-card td.col-select,
          .buku-nilai-focus-card th[data-col="no"],
          .buku-nilai-focus-card td[data-col="no"] {
            position: static !important;
            left: auto !important;
            width: 30px !important;
            min-width: 30px !important;
            padding: 6px 3px !important;
          }
          .sticky-nama,
          .buku-nilai-focus-card .sticky-nama,
          .buku-nilai-focus-card th.sticky-nama {
            left: 0 !important;
            width: clamp(98px, 31vw, 122px) !important;
            min-width: clamp(98px, 31vw, 122px) !important;
            max-width: clamp(98px, 31vw, 122px) !important;
            font-size: 0.74rem !important;
            padding: 6px 5px !important;
            white-space: normal !important;
            line-height: 1.2 !important;
          }
          .sticky-nama.expanded-active,
          .buku-nilai-focus-card .sticky-nama.expanded-active {
            width: clamp(128px, 40vw, 160px) !important;
            min-width: clamp(128px, 40vw, 160px) !important;
            max-width: clamp(128px, 40vw, 160px) !important;
          }
          .sticky-nama > div > span {
            white-space: normal !important;
            display: -webkit-box !important;
            -webkit-line-clamp: 2 !important;
            -webkit-box-orient: vertical !important;
            overflow: hidden !important;
          }
          .grade-col-header,
          .grade-subcol-header {
            min-width: 74px !important;
            padding: 6px 4px !important;
            font-size: 0.7rem !important;
            line-height: 1.2 !important;
          }
          .grade-input-wrap {
            width: 62px !important;
          }
          .premium-table td {
            padding: 6px 4px !important;
          }
          .col-bonus {
            width: 82px !important;
            min-width: 82px !important;
          }
          .col-final {
            width: 82px !important;
            min-width: 82px !important;
            padding: 6px 4px !important;
          }
          .col-aksi {
            width: 86px !important;
            min-width: 86px !important;
          }
        }

        .katrol-hint-icon {
          position: absolute;
          left: 100%;
          margin-left: 4px;
          font-size: 0.66rem;
          opacity: 0;
          pointer-events: none;
          transition: opacity 0.15s ease;
        }

        .col-final:hover .katrol-hint-icon,
        .col-final:focus-within .katrol-hint-icon {
          opacity: 0.72;
        }

        .premium-table.table-density-small .grade-remedial-pill {
          font-size: 0.5rem !important;
          padding: 0 3px !important;
          letter-spacing: -0.02em;
        }

        @keyframes focusFadeIn {
          from { opacity: 0.8; transform: scale(0.99); }
          to { opacity: 1; transform: scale(1); }
        }

        .settings-dropdown-menu {
          right: 0;
        }

        @media (max-width: 576px) {
          .kelas-detail-stack {
            gap: 14px !important;
          }

          .presensi-actions-grid {
            display: grid !important;
            grid-template-columns: repeat(3, minmax(0, 1fr));
            gap: 6px !important;
            width: 100%;
            margin-top: 2px;
          }

          .buku-nilai-header {
            padding: 0 16px 12px 16px !important;
            flex-direction: row !important;
            align-items: flex-start !important;
            justify-content: space-between !important;
            gap: 8px !important;
            flex-wrap: wrap !important;
          }
          
          .buku-nilai-title {
            flex: 1 1 100% !important;
          }

          .buku-nilai-title h4 {
            font-size: 1.05rem !important;
          }
          
          .buku-nilai-title p {
            font-size: 0.72rem !important;
          }

          .buku-nilai-actions {
            width: 100% !important;
            justify-content: space-between !important;
            flex-wrap: wrap !important;
            gap: 6px !important;
            flex-shrink: 0 !important;
            padding-bottom: 0 !important;
            margin-top: 2px !important;
          }
          
          .buku-nilai-actions .btn {
            padding: 6px 10px !important;
            font-size: 0.75rem !important;
            flex: 0 0 auto !important;
            justify-content: center;
          }
          
          .buku-nilai-actions .btn-secondary {
            flex: 0 0 auto !important;
          }

        .settings-dropdown-menu {
            position: fixed !important;
            bottom: 0 !important;
            top: auto !important;
            left: 0 !important;
            right: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
            border-radius: 16px 16px 0 0 !important;
            border: none !important;
            box-shadow: 0 -4px 20px rgba(0,0,0,0.15) !important;
            z-index: 9999 !important;
            padding-bottom: 20px !important;
            margin: 0 !important;
            transform: none !important;
            animation: slideUp 0.3s cubic-bezier(0.16, 1, 0.3, 1) !important;
          }
          
          @keyframes slideUp {
            from { transform: translateY(100%); }
            to { transform: translateY(0); }
          }
          
          .settings-dropdown-overlay {
            background-color: rgba(0,0,0,0.5) !important;
            z-index: 9998 !important;
          }
          .mobile-hide {
            display: none !important;
          }
          
          .sticky-nama {
            width: clamp(96px, 31vw, 118px) !important;
            min-width: clamp(96px, 31vw, 118px) !important;
            max-width: clamp(96px, 31vw, 118px) !important;
            left: 0 !important;
            font-size: 0.73rem !important;
            padding: 6px 4px !important;
          }
          
          .sticky-nama.expanded-active {
            width: clamp(124px, 39vw, 152px) !important;
            min-width: clamp(124px, 39vw, 152px) !important;
            max-width: clamp(124px, 39vw, 152px) !important;
          }
          .buku-nilai-card:not(.buku-nilai-focus-card) {
            margin-left: -8px;
            margin-right: -8px;
            border-radius: var(--radius-sm) !important;
          }
          .presensi-stats-grid {
            grid-template-columns: repeat(2, 1fr);
            padding: 0 16px;
            gap: 8px;
          }
          .presensi-accum-card {
            grid-column: span 2;
          }
          .presensi-stats-card {
            padding: 10px 12px;
            gap: 8px;
          }
          .presensi-stats-card > div:first-child {
            font-size: 1.4rem !important;
          }
        }
      `}</style>
      
      {/* MODAL: ACTIVITY LOG */}
      {historyModalOpen && selectedHistorySiswa && (
        <div style={{ position: "fixed", top: 0, left: 0, width: "100%", height: "100%", backgroundColor: "rgba(0,0,0,0.5)", backdropFilter: "blur(4px)", zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}>
          <div className="glass-card animate-fade-in" style={{ width: "100%", maxWidth: "450px", display: "flex", flexDirection: "column", gap: "20px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid var(--border-color)", paddingBottom: "12px" }}>
              <div>
                <h3 style={{ fontSize: "1.2rem", fontWeight: "800" }}>👁️ Riwayat Akses</h3>
                <p style={{ fontSize: "0.8rem", color: "var(--text-secondary)", marginTop: "4px" }}>
                  Siswa: <strong>{maskName(selectedHistorySiswa.nama)}</strong> ({maskNisn(selectedHistorySiswa.nisn)})
                </p>
              </div>
              <button onClick={() => setHistoryModalOpen(false)} style={{ background: "none", border: "none", fontSize: "1.2rem", cursor: "pointer", color: "var(--text-muted)" }}>✕</button>
            </div>

            <div style={{ maxHeight: "300px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "8px" }}>
              {(!selectedHistorySiswa.nilai || !selectedHistorySiswa.nilai._login_history || selectedHistorySiswa.nilai._login_history.length === 0) ? (
                <div style={{ textAlign: "center", padding: "30px 0", color: "var(--text-muted)", fontSize: "0.85rem" }}>
                  <div style={{ fontSize: "2rem", marginBottom: "8px", opacity: 0.5 }}>😴</div>
                  Siswa ini belum pernah mengecek nilainya di portal.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column-reverse" }}>
                  {selectedHistorySiswa.nilai._login_history.map((timestamp, idx) => {
                    const dateObj = new Date(timestamp);
                    const formattedDate = dateObj.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
                    const formattedTime = dateObj.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) + ' WIB';
                    
                    return (
                      <div key={idx} style={{ display: "flex", alignItems: "flex-start", gap: "12px", padding: "10px", borderBottom: idx === 0 ? "none" : "1px solid var(--border-color)" }}>
                        <div style={{ width: "8px", height: "8px", borderRadius: "50%", backgroundColor: "var(--success)", marginTop: "6px" }}></div>
                        <div>
                          <div style={{ fontSize: "0.85rem", fontWeight: "700", color: "var(--text-primary)" }}>{formattedDate}</div>
                          <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>Pukul {formattedTime}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", borderTop: "1px solid var(--border-color)", paddingTop: "16px" }}>
              <button onClick={() => setHistoryModalOpen(false)} className="btn btn-secondary">
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Duplicate Modal */}
      {duplicateModalOpen && (
        <div className="modal-overlay animate-fade-in" style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: "20px" }}>
          <div className="glass-card" style={{ width: "100%", maxWidth: "500px", padding: "24px", display: "flex", flexDirection: "column", gap: "20px", maxHeight: "85vh" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid var(--border-color)", paddingBottom: "12px" }}>
              <h3 style={{ fontSize: "1.2rem", fontWeight: "800" }}>📋 Salin dari Kelas Lain</h3>
              <button onClick={() => setDuplicateModalOpen(false)} style={{ background: "none", border: "none", fontSize: "1.2rem", cursor: "pointer", color: "var(--text-muted)" }}>✕</button>
            </div>

            <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>Pilih kelas sumber untuk menyalin konfigurasi komponen dan bobotnya ke kelas ini.</p>

            {/* Opsi Penyesuaian Salin */}
            <div style={{ display: "flex", flexDirection: "column", gap: "4px", backgroundColor: "var(--bg-tertiary)", padding: "8px 10px", borderRadius: "var(--radius-sm)", border: "1px solid var(--border-color)", fontSize: "0.75rem" }}>
              <span style={{ fontSize: "0.73rem", fontWeight: "700", color: "var(--text-secondary)" }}>Opsi Penyesuaian:</span>
              <label style={{ display: "flex", alignItems: "center", gap: "6px", cursor: "pointer", color: "var(--text-primary)" }}>
                <input 
                  type="checkbox" 
                  checked={duplicateSyncBobot} 
                  onChange={(e) => setDuplicateSyncBobot(e.target.checked)}
                  style={{ accentColor: "var(--primary)", cursor: "pointer" }}
                />
                <span>Sesuaikan bobot komponen yang sudah ada</span>
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: "6px", cursor: "pointer", color: "var(--text-primary)" }}>
                <input 
                  type="checkbox" 
                  checked={duplicateSyncSkema} 
                  onChange={(e) => setDuplicateSyncSkema(e.target.checked)}
                  style={{ accentColor: "var(--primary)", cursor: "pointer" }}
                />
                <span>Salin juga KKM, predikat (A–D), MaxCap, &amp; aturan remedial/bonus</span>
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: "6px", cursor: "pointer", color: duplicateRemoveMissing ? "var(--danger)" : "var(--text-secondary)" }}>
                <input 
                  type="checkbox" 
                  checked={duplicateRemoveMissing} 
                  onChange={(e) => setDuplicateRemoveMissing(e.target.checked)}
                  style={{ accentColor: "var(--danger)", cursor: "pointer" }}
                />
                <span>Hapus komponen di kelas ini jika tidak ada lagi di kelas sumber</span>
              </label>
            </div>

            <div style={{ overflowY: "auto", display: "flex", flexDirection: "column", gap: "8px", paddingRight: "4px" }}>
              {fetchingClasses ? (
                <div style={{ display: "flex", justifyContent: "center", padding: "20px" }}>
                  <span className="spinner" style={{ width: "24px", height: "24px", border: "3px solid var(--primary)", borderTopColor: "transparent", borderRadius: "50%", display: "inline-block", animation: "spin 0.8s linear infinite" }}></span>
                </div>
              ) : availableClasses.length === 0 ? (
                <p style={{ textAlign: "center", color: "var(--text-muted)", fontSize: "0.85rem", padding: "20px" }}>Belum ada kelas lain yang tersedia.</p>
              ) : (
                availableClasses.map(c => (
                  <div key={c.id} style={{ padding: "12px", border: "1px solid var(--border-color)", borderRadius: "var(--radius-sm)", display: "flex", justifyContent: "space-between", alignItems: "center", backgroundColor: "var(--bg-tertiary)" }}>
                    <div>
                      <h4 style={{ fontSize: "0.95rem", fontWeight: "700" }}>{c.nama}</h4>
                      <p style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: "4px" }}>{c.mataPelajaran} &bull; <span style={{color: "var(--primary)", fontWeight: "700"}}>{c.kolomNilai.length} Aspek</span></p>
                    </div>
                    <button 
                      onClick={() => handleDuplicateFromClass(c)}
                      className="btn btn-secondary" 
                      style={{ padding: "6px 12px", fontSize: "0.8rem", borderColor: c.kolomNilai.length === 0 ? "var(--border-color)" : "var(--primary)", color: c.kolomNilai.length === 0 ? "var(--text-muted)" : "var(--primary)" }}
                      disabled={c.kolomNilai.length === 0}
                    >
                      {c.kolomNilai.length === 0 ? "Kosong" : "Pilih"}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Apply to Other Classes Modal */}
      {applyToOtherModalOpen && (
        <div className="modal-overlay animate-fade-in" style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.5)", backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1050, padding: "16px" }}>
          <div className="glass-card" style={{ width: "100%", maxWidth: "540px", padding: "18px 20px", display: "flex", flexDirection: "column", gap: "10px", maxHeight: "92vh", overflow: "hidden", position: "relative" }}>
            {/* Header */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid var(--border-color)", paddingBottom: "10px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <h3 style={{ fontSize: "1.1rem", fontWeight: "800", margin: 0, display: "flex", alignItems: "center", gap: "6px" }}>
                  📤 Terapkan ke Kelas Lain
                </h3>
              </div>
              <button 
                onClick={() => setApplyToOtherModalOpen(false)} 
                style={{ background: "none", border: "none", fontSize: "1.1rem", cursor: "pointer", color: "var(--text-muted)", padding: "2px 6px" }}
                disabled={isApplyingToOther}
              >
                ✕
              </button>
            </div>

            {/* Info Sumber Ringkas */}
            <div style={{ backgroundColor: "var(--bg-tertiary)", padding: "6px 12px", borderRadius: "var(--radius-sm)", border: "1px solid var(--border-color)", display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "0.8rem" }}>
              <div>
                <span style={{ color: "var(--text-muted)" }}>Asal: </span>
                <strong style={{ color: "var(--primary)" }}>{kelas?.nama}</strong>
              </div>
              <div style={{ color: "var(--text-secondary)", fontSize: "0.75rem" }}>
                <strong>{kelas?.kolomNilai?.length || 0}</strong> Komponen &bull; Bobot: <strong>{totalBobot}%</strong>
              </div>
            </div>

            {/* Search & Toggle All */}
            <div style={{ display: "flex", flexDirection: "column", gap: "6px", flex: 1, minHeight: 0 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                <input 
                  type="text" 
                  className="form-input" 
                  placeholder="🔍 Cari nama kelas..." 
                  value={applySearchQuery} 
                  onChange={(e) => setApplySearchQuery(e.target.value)}
                  style={{ flex: 1, padding: "5px 10px", fontSize: "0.8rem" }}
                />
                {!fetchingClasses && availableClasses.length > 0 && (
                  <button
                    onClick={() => {
                      const filtered = availableClasses.filter(c => c.nama.toLowerCase().includes(applySearchQuery.toLowerCase()) || (c.mataPelajaran || "").toLowerCase().includes(applySearchQuery.toLowerCase()));
                      const filteredIds = filtered.map(c => c.id);
                      const allSelected = filteredIds.every(id => applySelectedClassIds.includes(id));
                      if (allSelected) {
                        setApplySelectedClassIds(applySelectedClassIds.filter(id => !filteredIds.includes(id)));
                      } else {
                        setApplySelectedClassIds(Array.from(new Set([...applySelectedClassIds, ...filteredIds])));
                      }
                    }}
                    style={{ background: "none", border: "none", color: "var(--primary)", fontSize: "0.78rem", fontWeight: "700", cursor: "pointer", padding: "4px 8px", whiteSpace: "nowrap" }}
                  >
                    {availableClasses
                      .filter(c => c.nama.toLowerCase().includes(applySearchQuery.toLowerCase()) || (c.mataPelajaran || "").toLowerCase().includes(applySearchQuery.toLowerCase()))
                      .every(c => applySelectedClassIds.includes(c.id)) ? "Batal Semua" : "Pilih Semua"}
                  </button>
                )}
              </div>

              {/* Class List Multi-select (Expanded Space) */}
              <div style={{ flex: 1, minHeight: "180px", maxHeight: "380px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "4px", border: "1px solid var(--border-color)", borderRadius: "var(--radius-sm)", padding: "6px" }}>
                {fetchingClasses ? (
                  <div style={{ display: "flex", justifyContent: "center", padding: "20px" }}>
                    <span className="spinner" style={{ width: "24px", height: "24px", border: "3px solid var(--primary)", borderTopColor: "transparent", borderRadius: "50%", display: "inline-block", animation: "spin 0.8s linear infinite" }}></span>
                  </div>
                ) : availableClasses.length === 0 ? (
                  <p style={{ textAlign: "center", color: "var(--text-muted)", fontSize: "0.85rem", padding: "20px", margin: 0 }}>Belum ada kelas lain yang tersedia.</p>
                ) : (
                  availableClasses
                    .filter(c => c.nama.toLowerCase().includes(applySearchQuery.toLowerCase()) || (c.mataPelajaran || "").toLowerCase().includes(applySearchQuery.toLowerCase()))
                    .map(c => {
                      const isChecked = applySelectedClassIds.includes(c.id);
                      return (
                        <label
                          key={c.id}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "8px",
                            padding: "6px 10px",
                            borderRadius: "var(--radius-sm)",
                            cursor: "pointer",
                            border: `1px solid ${isChecked ? "var(--primary)" : "var(--border-color)"}`,
                            backgroundColor: isChecked ? "rgba(59,130,246,0.08)" : "var(--bg-secondary)",
                            transition: "all 0.15s ease"
                          }}
                        >
                          <input 
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {
                              if (isChecked) {
                                setApplySelectedClassIds(applySelectedClassIds.filter(id => id !== c.id));
                              } else {
                                setApplySelectedClassIds([...applySelectedClassIds, c.id]);
                              }
                            }}
                            style={{ width: "15px", height: "15px", cursor: "pointer", accentColor: "var(--primary)" }}
                          />
                          <div style={{ flex: 1 }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                              <h4 style={{ fontSize: "0.85rem", fontWeight: "700", margin: 0 }}>{c.nama}</h4>
                              <span className="badge" style={{ fontSize: "0.65rem", backgroundColor: "var(--bg-tertiary)", color: "var(--text-secondary)", padding: "1px 6px" }}>
                                {c.siswa?.length || 0} Siswa
                              </span>
                            </div>
                            <p style={{ fontSize: "0.7rem", color: "var(--text-muted)", margin: "1px 0 0 0" }}>
                              {c.mataPelajaran || "Umum"} &bull; {c.kolomNilai?.length || 0} Komponen Saat Ini
                            </p>
                          </div>
                        </label>
                      );
                    })
                )}
              </div>
            </div>

            {/* Pilihan Mode Penerapan (Ringkas & Efisien Ruang) */}
            <div style={{ display: "flex", flexDirection: "column", gap: "6px", backgroundColor: "var(--bg-tertiary)", padding: "8px 10px", borderRadius: "var(--radius-sm)", border: "1px solid var(--border-color)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "6px" }}>
                <span style={{ fontSize: "0.75rem", fontWeight: "700", color: "var(--text-secondary)" }}>Metode Penerapan:</span>
                <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                  <label style={{ display: "flex", alignItems: "center", gap: "5px", fontSize: "0.78rem", cursor: "pointer", fontWeight: applyMode === "add" ? "700" : "500", color: applyMode === "add" ? "var(--primary)" : "var(--text-secondary)" }}>
                    <input 
                      type="radio" 
                      name="applyMode" 
                      value="add" 
                      checked={applyMode === "add"} 
                      onChange={() => setApplyMode("add")}
                      style={{ accentColor: "var(--primary)", cursor: "pointer" }}
                    />
                    ➕ Gabung (Tambah)
                  </label>
                  <label style={{ display: "flex", alignItems: "center", gap: "5px", fontSize: "0.78rem", cursor: "pointer", fontWeight: applyMode === "replace" ? "700" : "500", color: applyMode === "replace" ? "var(--warning)" : "var(--text-secondary)" }}>
                    <input 
                      type="radio" 
                      name="applyMode" 
                      value="replace" 
                      checked={applyMode === "replace"} 
                      onChange={() => setApplyMode("replace")}
                      style={{ accentColor: "var(--primary)", cursor: "pointer" }}
                    />
                    🔄 Ganti Total
                  </label>
                </div>
              </div>

              {applyMode === "add" ? (
                <div style={{ display: "flex", flexDirection: "column", gap: "4px", paddingTop: "5px", borderTop: "1px dashed var(--border-color)", fontSize: "0.75rem" }}>
                  <label style={{ display: "flex", alignItems: "center", gap: "6px", cursor: "pointer", color: "var(--text-primary)" }}>
                    <input 
                      type="checkbox" 
                      checked={applySyncBobot} 
                      onChange={(e) => setApplySyncBobot(e.target.checked)}
                      style={{ accentColor: "var(--primary)", cursor: "pointer" }}
                    />
                    <span>Sesuaikan bobot komponen yang sudah ada</span>
                  </label>
                  <label style={{ display: "flex", alignItems: "center", gap: "6px", cursor: "pointer", color: applyRemoveMissing ? "var(--danger)" : "var(--text-secondary)" }}>
                    <input 
                      type="checkbox" 
                      checked={applyRemoveMissing} 
                      onChange={(e) => setApplyRemoveMissing(e.target.checked)}
                      style={{ accentColor: "var(--danger)", cursor: "pointer" }}
                    />
                    <span>Hapus komponen tujuan jika tidak ada di kelas asal</span>
                  </label>
                </div>
              ) : (
                <div style={{ fontSize: "0.7rem", color: "var(--warning)", fontStyle: "italic", paddingTop: "2px" }}>
                  ⚠️ Seluruh komponen lama di kelas tujuan akan dihapus dan diganti.
                </div>
              )}
            </div>

            {/* Footer Buttons */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid var(--border-color)", paddingTop: "10px", marginTop: "2px" }}>
              <span style={{ fontSize: "0.8rem", fontWeight: "700", color: applySelectedClassIds.length > 0 ? "var(--primary)" : "var(--text-muted)" }}>
                {applySelectedClassIds.length > 0 ? `+${applySelectedClassIds.length} Kelas Dipilih` : "Belum ada kelas dipilih"}
              </span>
              <div style={{ display: "flex", gap: "8px" }}>
                <button 
                  onClick={() => setApplyToOtherModalOpen(false)} 
                  className="btn btn-secondary" 
                  style={{ padding: "6px 12px", fontSize: "0.8rem" }}
                  disabled={isApplyingToOther}
                >
                  Batal
                </button>
                <button
                  onClick={handleApplyToOtherClasses}
                  className="btn btn-primary"
                  style={{ padding: "6px 14px", fontSize: "0.8rem", display: "flex", alignItems: "center", gap: "6px" }}
                  disabled={applySelectedClassIds.length === 0 || isApplyingToOther}
                >
                  {isApplyingToOther ? (
                    <>
                      <span className="btn-spinner" />
                      Menerapkan...
                    </>
                  ) : (
                    <>🚀 Terapkan ke {applySelectedClassIds.length} Kelas</>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Onboarding Modal */}
      {onboardingModalOpen && (
        <div className="modal-overlay animate-fade-in" style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: "20px", backdropFilter: "blur(4px)" }}>
          <div className="glass-card" style={{ width: "100%", maxWidth: "600px", padding: "32px", display: "flex", flexDirection: "column", gap: "24px", maxHeight: "90vh", overflowY: "auto", position: "relative" }}>
            
            {/* Header */}
            <div style={{ textAlign: "center" }}>
              <div style={{ fontSize: "3rem", marginBottom: "16px" }}>🎉</div>
              <h2 style={{ fontSize: "1.8rem", fontWeight: "800", background: "linear-gradient(135deg, var(--primary), var(--success))", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>
                Kelas Berhasil Dibuat!
              </h2>
              <p style={{ color: "var(--text-secondary)", fontSize: "0.95rem", marginTop: "8px" }}>
                Ikuti 3 langkah mudah ini untuk mulai memberikan penilaian di kelas {kelas?.nama}.
              </p>
            </div>

            {/* Steps */}
            <div style={{ display: "flex", flexDirection: "column", gap: "16px", marginTop: "8px" }}>
              
              {/* Step 1 */}
              <div style={{ display: "flex", gap: "16px", alignItems: "flex-start", padding: "16px", backgroundColor: "var(--bg-tertiary)", borderRadius: "var(--radius-md)", border: "1px solid var(--border-color)", boxShadow: "0 2px 10px rgba(0,0,0,0.02)" }}>
                <div style={{ width: "32px", height: "32px", borderRadius: "50%", backgroundColor: "var(--primary)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: "800", flexShrink: 0, boxShadow: "0 2px 8px var(--primary-glow)" }}>1</div>
                <div>
                  <h4 style={{ fontSize: "1.05rem", fontWeight: "700", marginBottom: "4px", color: "var(--text-primary)" }}>Atur Komponen Nilai</h4>
                  <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", lineHeight: "1.5" }}>
                    Scroll ke bagian bawah dan klik <strong>"⚙️ Atur Komponen & Bobot Nilai"</strong>. Tentukan kolom penilaian (misal: UTS, UAS, Tugas) beserta persentase bobotnya hingga total 100%.
                  </p>
                </div>
              </div>

              {/* Step 2 */}
              <div style={{ display: "flex", gap: "16px", alignItems: "flex-start", padding: "16px", backgroundColor: "var(--bg-tertiary)", borderRadius: "var(--radius-md)", border: "1px solid var(--border-color)", boxShadow: "0 2px 10px rgba(0,0,0,0.02)" }}>
                <div style={{ width: "32px", height: "32px", borderRadius: "50%", backgroundColor: "var(--success)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: "800", flexShrink: 0, boxShadow: "0 2px 8px var(--success-glow)" }}>2</div>
                <div>
                  <h4 style={{ fontSize: "1.05rem", fontWeight: "700", marginBottom: "4px", color: "var(--text-primary)" }}>Tambahkan Siswa (Bisa Nama Saja Dulu!)</h4>
                  <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", lineHeight: "1.5" }}>
                    Belum ada NISN/Tgl Lahir dari operator? Cukup pakai fitur <strong>Tempel Daftar Nama</strong> (otomatis dibuat ID Sementara), impor Excel, atau bagikan <strong>Kode Kelas ({kelas?.id})</strong>.
                  </p>
                </div>
              </div>

              {/* Step 3 */}
              <div style={{ display: "flex", gap: "16px", alignItems: "flex-start", padding: "16px", backgroundColor: "var(--bg-tertiary)", borderRadius: "var(--radius-md)", border: "1px solid var(--border-color)", boxShadow: "0 2px 10px rgba(0,0,0,0.02)" }}>
                <div style={{ width: "32px", height: "32px", borderRadius: "50%", backgroundColor: "var(--warning)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: "800", flexShrink: 0, boxShadow: "0 2px 8px var(--warning-glow)" }}>3</div>
                <div>
                  <h4 style={{ fontSize: "1.05rem", fontWeight: "700", marginBottom: "4px", color: "var(--text-primary)" }}>Mulai Mengisi Nilai</h4>
                  <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", lineHeight: "1.5" }}>
                    Setelah komponen dan siswa siap, Anda bisa langsung mengetikkan nilai di tabel buku nilai. Nanti saat file Excel operator turun, impor ulang otomatis memasangkan ID sementara ke NISN asli tanpa menghapus nilai.
                  </p>
                </div>
              </div>

            </div>

            {/* Action */}
            <div style={{ marginTop: "16px", display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <button 
                onClick={() => setOnboardingModalOpen(false)}
                className="btn btn-secondary" 
                style={{ flex: "0 0 auto", padding: "12px 16px", fontSize: "0.85rem", borderRadius: "var(--radius-md)", justifyContent: "center" }}
              >
                Nanti Saja
              </button>
              <button
                onClick={() => {
                  setOnboardingModalOpen(false);
                  setKelolaSiswaTab("tempel");
                  setKelolaSiswaModalOpen(true);
                }}
                className="btn btn-secondary"
                style={{ flex: 1, padding: "12px 14px", fontSize: "0.85rem", borderRadius: "var(--radius-md)", justifyContent: "center", borderColor: "rgba(59, 130, 246, 0.45)", color: "var(--primary)", fontWeight: "700" }}
              >
                📋 Tempel Daftar Nama
              </button>
              <button 
                onClick={() => {
                  setOnboardingModalOpen(false);
                  handleOpenKolomModal();
                  const configCard = document.getElementById("konfigurasi-kelas");
                  if (configCard) {
                    configCard.scrollIntoView({ behavior: 'smooth' });
                  }
                }}
                className="btn btn-primary" 
                style={{ flex: 1, padding: "12px 16px", fontSize: "0.9rem", borderRadius: "var(--radius-md)", justifyContent: "center", boxShadow: "0 4px 15px var(--primary-glow)" }}
              >
                Atur Komponen 🚀
              </button>
            </div>
            
          </div>
        </div>
      )}


      {/* Tambah/Edit Pertemuan Modal */}
      {pertemuanModalOpen && (
        <div className="modal-overlay animate-fade-in" style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(15, 23, 42, 0.75)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: "20px", backdropFilter: "blur(6px)" }}>
          <div className="glass-card" style={{ width: "100%", maxWidth: "500px", padding: "28px", display: "flex", flexDirection: "column", gap: "20px", border: "1px solid rgba(255, 255, 255, 0.08)", boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.5)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid var(--border-color)", paddingBottom: "14px" }}>
              <h3 style={{ fontSize: "1.25rem", fontWeight: "800", color: "var(--text-primary)", display: "flex", alignItems: "center", gap: "10px", margin: 0 }}>
                {isEditingPertemuan ? "✏️ Edit Pertemuan" : "📅 Tambah Pertemuan Baru"}
              </h3>
              <button onClick={() => setPertemuanModalOpen(false)} style={{ background: "none", border: "none", fontSize: "1.4rem", cursor: "pointer", color: "var(--text-muted)", transition: "color 0.2s" }} onMouseEnter={(e) => e.target.style.color = "var(--text-primary)"} onMouseLeave={(e) => e.target.style.color = "var(--text-muted)"}>✕</button>
            </div>
            
            <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <label style={{ fontSize: "0.85rem", fontWeight: "700", color: "var(--text-secondary)" }}>Nama Pertemuan</label>
                  <input
                    type="text"
                    value={pertemuanNama}
                    onChange={(e) => setPertemuanNama(e.target.value)}
                    className="input-field"
                    placeholder="Contoh: Pertemuan 1"
                    style={{
                      width: "100%",
                      padding: "10px 12px",
                      borderRadius: "var(--radius-md)",
                      border: "1px solid var(--border-color)",
                      backgroundColor: "var(--bg-secondary)",
                      color: "var(--text-primary)",
                      fontSize: "0.9rem",
                      outline: "none"
                    }}
                  />
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <label style={{ fontSize: "0.85rem", fontWeight: "700", color: "var(--text-secondary)" }}>Tanggal Pertemuan</label>
                  <input
                    type="date"
                    value={pertemuanTanggal}
                    onChange={(e) => setPertemuanTanggal(e.target.value)}
                    className="input-field"
                    style={{
                      width: "100%",
                      padding: "10px 12px",
                      borderRadius: "var(--radius-md)",
                      border: "1px solid var(--border-color)",
                      backgroundColor: "var(--bg-secondary)",
                      color: "var(--text-primary)",
                      fontSize: "0.9rem",
                      outline: "none"
                    }}
                  />
                </div>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <label style={{ fontSize: "0.85rem", fontWeight: "700", color: "var(--text-secondary)" }}>Materi Pembelajaran <span style={{ fontWeight: "500", color: "var(--text-muted)" }}>(Opsional)</span></label>
                <input
                  type="text"
                  value={pertemuanMateri}
                  onChange={(e) => setPertemuanMateri(e.target.value)}
                  className="input-field"
                  placeholder="Contoh: Pendahuluan Algoritma"
                  style={{
                    width: "100%",
                    padding: "10px 12px",
                    borderRadius: "var(--radius-md)",
                    border: "1px solid var(--border-color)",
                    backgroundColor: "var(--bg-secondary)",
                    color: "var(--text-primary)",
                    fontSize: "0.9rem",
                    outline: "none"
                  }}
                />
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <label style={{ fontSize: "0.85rem", fontWeight: "700", color: "var(--text-secondary)" }}>Kegiatan Pembelajaran <span style={{ fontWeight: "500", color: "var(--text-muted)" }}>(Opsional)</span></label>
                <textarea
                  value={pertemuanKegiatan}
                  onChange={(e) => setPertemuanKegiatan(e.target.value)}
                  className="input-field"
                  placeholder="Contoh: Diskusi kelompok dan latihan coding dasar..."
                  rows={2}
                  style={{
                    width: "100%",
                    padding: "10px 12px",
                    borderRadius: "var(--radius-md)",
                    border: "1px solid var(--border-color)",
                    backgroundColor: "var(--bg-secondary)",
                    color: "var(--text-primary)",
                    fontSize: "0.9rem",
                    outline: "none",
                    resize: "vertical"
                  }}
                />
              </div>

              {isEditingPertemuan ? (
                <div style={{ borderTop: "1px solid var(--border-color)", paddingTop: "14px", marginTop: "4px", display: "flex", flexDirection: "column", gap: "6px" }}>
                  <label style={{ fontSize: "0.85rem", fontWeight: "700", color: "var(--text-secondary)" }}>⚡ Presensi Massal Cepat (Bulk)</label>
                  <p style={{ fontSize: "0.75rem", color: "var(--text-muted)", margin: 0 }}>Ubah status kehadiran seluruh siswa di pertemuan ini secara serentak.</p>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: "6px", marginTop: "4px" }}>
                    {[
                      { val: 'H', label: 'Hadir', bg: 'var(--success)', color: '#ffffff', border: 'var(--success)' },
                      { val: 'I', label: 'Izin', bg: 'var(--warning)', color: '#ffffff', border: 'var(--warning)' },
                      { val: 'S', label: 'Sakit', bg: 'var(--primary)', color: '#ffffff', border: 'var(--primary)' },
                      { val: 'D', label: 'Dispensasi', bg: '#8b5cf6', color: '#ffffff', border: '#8b5cf6' },
                      { val: 'A', label: 'Alpha', bg: 'var(--danger)', color: '#ffffff', border: 'var(--danger)' },
                      { val: '', label: 'Kosong', bg: 'var(--bg-secondary)', color: 'var(--text-secondary)', border: 'var(--border-color)' }
                    ].map(item => (
                      <button
                        key={item.val}
                        type="button"
                        onClick={() => {
                          triggerConfirm(
                            `Apakah Anda yakin ingin mengubah status kehadiran SEMUA siswa di "${pertemuanNama}" menjadi "${item.label}"?`,
                            () => {
                              handleBulkPresensi(selectedPertemuanId, item.val);
                            },
                            {
                              title: "Presensi Massal",
                              confirmText: "Ya, Ubah",
                              isDanger: false
                            }
                          );
                        }}
                        className="btn"
                        style={{
                          padding: "8px 4px",
                          fontSize: "0.75rem",
                          fontWeight: "800",
                          backgroundColor: item.bg,
                          border: `1px solid ${item.border}`,
                          color: item.color,
                          cursor: "pointer",
                          borderRadius: "var(--radius-sm)",
                          textAlign: "center",
                          transition: "filter 0.2s"
                        }}
                        onMouseEnter={(e) => e.target.style.filter = "brightness(1.15)"}
                        onMouseLeave={(e) => e.target.style.filter = "none"}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div style={{ borderTop: "1px solid var(--border-color)", paddingTop: "14px", marginTop: "4px", display: "flex", flexDirection: "column", gap: "6px" }}>
                  <label style={{ fontSize: "0.85rem", fontWeight: "700", color: "var(--text-secondary)" }}>⚡ Set Kehadiran Awal Siswa (Bulk)</label>
                  <p style={{ fontSize: "0.75rem", color: "var(--text-muted)", margin: 0 }}>Pilih status kehadiran default untuk seluruh siswa saat pertemuan ini pertama kali dibuat.</p>
                  <select
                    value={defaultBulkStatus}
                    onChange={(e) => setDefaultBulkStatus(e.target.value)}
                    className="input-field"
                    style={{
                      width: "100%",
                      padding: "10px 12px",
                      borderRadius: "var(--radius-md)",
                      border: "1px solid var(--border-color)",
                      backgroundColor: "var(--bg-secondary)",
                      color: "var(--text-primary)",
                      fontSize: "0.9rem",
                      appearance: "auto",
                      outline: "none",
                      cursor: "pointer"
                    }}
                  >
                    <option value="">∅ Kosongkan (Default / Isi Manual)</option>
                    <option value="H">🟢 Hadir (Semua)</option>
                    <option value="I">🟡 Izin (Semua)</option>
                    <option value="S">🔵 Sakit (Semua)</option>
                    <option value="D">🟣 Dispensasi (Semua)</option>
                    <option value="A">🔴 Alpha (Semua)</option>
                  </select>
                </div>
              )}
            </div>
            
            <div style={{ display: "flex", gap: "12px", justifyContent: "flex-end", borderTop: "1px solid var(--border-color)", paddingTop: "14px", marginTop: "4px" }}>
              <button type="button" onClick={() => setPertemuanModalOpen(false)} className="btn btn-secondary" style={{ padding: "8px 16px", fontSize: "0.85rem" }}>Batal</button>
              <button 
                type="button"
                onClick={handleSavePertemuan} 
                className="btn btn-primary"
                disabled={isSavingPertemuan || !pertemuanNama.trim() || !pertemuanTanggal}
                style={{ padding: "8px 20px", fontSize: "0.85rem" }}
              >
                {isSavingPertemuan ? (
                  <>
                    <span className="btn-spinner" />
                    Menyimpan...
                  </>
                ) : (
                  "Simpan"
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <RaporIntegrationModal
        isOpen={raporModalOpen}
        onClose={() => setRaporModalOpen(false)}
        kelas={kelas}
        students={sortedStudents}
      />

      <QrScannerModal
        isOpen={qrModalOpen}
        onClose={() => {
          setQrModalOpen(false);
          fetchClassDetail();
        }}
        kelas={kelas}
        onMarkPresence={handleQrMarkPresence}
      />

      <QrCardGeneratorModal
        isOpen={qrCardModalOpen}
        onClose={() => setQrCardModalOpen(false)}
        kelas={kelas}
      />

      {/* ============= MODAL HUB: KELOLA DATA SISWA ============= */}
      {kelolaSiswaModalOpen && (
        <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.5)", backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1100, padding: "16px" }}>
          <div className="glass-card animate-fade-in" style={{ width: "100%", maxWidth: "520px", display: "flex", flexDirection: "column", padding: 0 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid var(--border-color)", padding: "20px 24px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span style={{ fontSize: "1.3rem" }}>📊</span>
                <h3 style={{ fontSize: "1.15rem", fontWeight: "800", color: "var(--primary)", margin: 0 }}>Kelola Data Siswa</h3>
              </div>
              <button onClick={() => setKelolaSiswaModalOpen(false)} style={{ background: "none", border: "none", fontSize: "1.2rem", cursor: "pointer", color: "var(--text-muted)" }}>✕</button>
            </div>

            {/* Tab Navigation */}
            <div style={{ display: "flex", gap: "4px", backgroundColor: "var(--bg-secondary)", padding: "4px", margin: "16px 24px 0 24px", borderRadius: "8px", border: "1px solid var(--border-color)", flexWrap: "wrap" }}>
              <button
                onClick={() => setKelolaSiswaTab('tempel')}
                style={{
                  flex: 1, padding: "8px 6px", fontSize: "0.78rem", fontWeight: "700", borderRadius: "6px", border: "none", cursor: "pointer", transition: "all 0.15s", whiteSpace: "nowrap",
                  backgroundColor: kelolaSiswaTab === 'tempel' ? "var(--primary)" : "transparent",
                  color: kelolaSiswaTab === 'tempel' ? "#fff" : "var(--text-secondary)"
                }}
              >
                📋 Tempel Nama
              </button>
              <button
                onClick={() => setKelolaSiswaTab('tambah')}
                style={{
                  flex: 1, padding: "8px 6px", fontSize: "0.78rem", fontWeight: "700", borderRadius: "6px", border: "none", cursor: "pointer", transition: "all 0.15s", whiteSpace: "nowrap",
                  backgroundColor: kelolaSiswaTab === 'tambah' ? "var(--primary)" : "transparent",
                  color: kelolaSiswaTab === 'tambah' ? "#fff" : "var(--text-secondary)"
                }}
              >
                👤 Tambah
              </button>
              <button
                onClick={() => setKelolaSiswaTab('impor')}
                style={{
                  flex: 1, padding: "8px 6px", fontSize: "0.78rem", fontWeight: "700", borderRadius: "6px", border: "none", cursor: "pointer", transition: "all 0.15s", whiteSpace: "nowrap",
                  backgroundColor: kelolaSiswaTab === 'impor' ? "var(--primary)" : "transparent",
                  color: kelolaSiswaTab === 'impor' ? "#fff" : "var(--text-secondary)"
                }}
              >
                📤 Impor
              </button>
              <button
                onClick={() => setKelolaSiswaTab('sync')}
                style={{
                  flex: 1, padding: "8px 6px", fontSize: "0.78rem", fontWeight: "700", borderRadius: "6px", border: "none", cursor: "pointer", transition: "all 0.15s", whiteSpace: "nowrap",
                  backgroundColor: kelolaSiswaTab === 'sync' ? "var(--primary)" : "transparent",
                  color: kelolaSiswaTab === 'sync' ? "#fff" : "var(--text-secondary)"
                }}
              >
                🔄 Sinkronisasi
              </button>
              <button
                onClick={() => {
                  setKelolaSiswaTab('terhapus');
                  fetchDeletedSiswa();
                }}
                style={{
                  flex: 1, padding: "8px 6px", fontSize: "0.78rem", fontWeight: "700", borderRadius: "6px", border: "none", cursor: "pointer", transition: "all 0.15s", whiteSpace: "nowrap",
                  backgroundColor: kelolaSiswaTab === 'terhapus' ? "var(--primary)" : "transparent",
                  color: kelolaSiswaTab === 'terhapus' ? "#fff" : "var(--text-secondary)"
                }}
              >
                🗑️ Terhapus
              </button>
            </div>

            {tempIdentityCount > 0 && (
              <div style={{ margin: "12px 24px 0 24px", padding: "8px 12px", borderRadius: "8px", backgroundColor: "rgba(245, 158, 11, 0.1)", border: "1px solid rgba(245, 158, 11, 0.25)", fontSize: "0.76rem", color: "var(--text-primary)", lineHeight: 1.4 }}>
                ⏳ Saat ini ada <strong>{tempIdentityCount} siswa</strong> dengan ID Sementara (TMP). Saat file Excel resmi dari operator sudah tersedia, cukup unggah via tab <strong>Impor</strong> untuk memasangkan ke NISN asli tanpa menghapus nilai.
              </div>
            )}

            {/* Tab Content */}
            <div style={{ padding: "24px", display: "flex", flexDirection: "column", gap: "16px", minHeight: "180px", justifyContent: "space-between" }}>
              {kelolaSiswaTab === 'tempel' && (
                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--text-secondary)", lineHeight: 1.5 }}>
                    Belum punya NISN &amp; tanggal lahir? Cukup tempel daftar nama siswa (<strong>1 nama per baris</strong>, boleh disertai nomor urut dari WhatsApp/absen). Sistem otomatis membuatkan ID Sementara.
                  </p>
                  <textarea
                    rows={6}
                    value={bulkPasteNamesText}
                    onChange={(e) => setBulkPasteNamesText(e.target.value)}
                    placeholder={"Contoh:\n1. Aditya Pratama\n2. Budi Santoso\n3. Citra Dewi"}
                    className="form-input"
                    style={{ width: "100%", fontSize: "0.85rem", lineHeight: 1.5, resize: "vertical", fontFamily: "inherit" }}
                  />
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", fontSize: "0.78rem" }}>
                    <span style={{ color: bulkPastePreview.validNewNames.length > 0 ? "var(--primary)" : "var(--text-muted)", fontWeight: "700" }}>
                      {bulkPastePreview.totalParsed === 0
                        ? "Belum ada nama ditempel"
                        : `${bulkPastePreview.validNewNames.length} nama siap ditambahkan`}
                    </span>
                    {(bulkPastePreview.alreadyInClassNames.length > 0 || bulkPastePreview.skippedDuplicates > 0) && (
                      <span style={{ color: "#d97706", fontWeight: "600" }}>
                        {bulkPastePreview.alreadyInClassNames.length > 0 ? `${bulkPastePreview.alreadyInClassNames.length} sudah ada di kelas` : ""}
                        {bulkPastePreview.alreadyInClassNames.length > 0 && bulkPastePreview.skippedDuplicates > 0 ? " • " : ""}
                        {bulkPastePreview.skippedDuplicates > 0 ? `${bulkPastePreview.skippedDuplicates} duplikat dilewati` : ""}
                      </span>
                    )}
                  </div>
                  <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "6px" }}>
                    <button
                      type="button"
                      disabled={isSubmittingBulkNames || bulkPastePreview.validNewNames.length === 0 || !!kelas?.archived || isLocked}
                      onClick={handleBulkPasteNamesSubmit}
                      className="btn btn-primary"
                      style={{ padding: "10px 20px", fontSize: "0.85rem", fontWeight: "700" }}
                    >
                      {isSubmittingBulkNames ? "Menyimpan..." : `💾 Tambahkan ${bulkPastePreview.validNewNames.length} Siswa`}
                    </button>
                  </div>
                </div>
              )}

              {kelolaSiswaTab === 'tambah' && (
                <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                  <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--text-primary)", fontWeight: "600", lineHeight: "1.5" }}>
                    Input Manual (Satu per Satu)
                  </p>
                  <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--text-secondary)", lineHeight: "1.5" }}>
                    Cocok jika Anda hanya ingin menambahkan 1 atau 2 siswa susulan. Jika Anda ingin memasukkan 1 kelas penuh (misal 30+ siswa), sangat disarankan beralih ke tab <strong>Impor</strong>.
                  </p>
                  <div style={{ display: "flex", justifyContent: "center", marginTop: "12px" }}>
                    <button
                      onClick={() => {
                        setKelolaSiswaModalOpen(false);
                        handleOpenAddSiswa();
                      }}
                      className="btn btn-primary"
                      style={{ padding: "10px 24px", fontSize: "0.85rem", fontWeight: "700", display: "flex", alignItems: "center", gap: "8px" }}
                    >
                      👤 Tambah Siswa Baru
                    </button>
                  </div>
                </div>
              )}


              {kelolaSiswaTab === 'impor' && (
                <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                  <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--text-secondary)", lineHeight: "1.5" }}>
                    Unggah daftar nama siswa secara massal. Anda bisa langsung mengunggah file <strong>Dapodik</strong> yang Anda miliki, atau format <strong>Excel / CSV</strong> buatan sendiri dengan minimal kolom berikut:
                  </p>
                  <div style={{ backgroundColor: "var(--bg-tertiary)", padding: "12px", borderRadius: "8px", border: "1px solid var(--border-color)", fontSize: "0.8rem", color: "var(--text-primary)" }}>
                    <ul style={{ margin: 0, paddingLeft: "20px", display: "flex", flexDirection: "column", gap: "4px" }}>
                      <li><strong>Nama</strong> (Nama Lengkap Siswa) - <em>Wajib</em></li>
                      <li><strong>NISN</strong> (Nomor Induk Siswa Nasional) - <em style={{color: "var(--primary)"}}>Opsional (Jika kosong, dibuat otomatis)</em></li>
                      <li><strong>Tanggal Lahir</strong> (Format Bebas) - <em>Opsional</em></li>
                    </ul>
                    <div style={{ marginTop: "12px", display: "flex", alignItems: "center", gap: "8px" }}>
                      <span style={{ fontSize: "1.2rem" }}>💡</span>
                      <span style={{ color: "var(--text-secondary)" }}>Bingung dengan formatnya? <button onClick={downloadExcelTemplate} style={{ background: "none", border: "none", color: "var(--primary)", fontWeight: "700", cursor: "pointer", padding: 0, textDecoration: "underline" }}>Unduh Template Kosong</button></span>
                    </div>
                  </div>
                  <div style={{ display: "flex", justifyContent: "center", marginTop: "12px" }}>
                    <label
                      className="btn btn-primary"
                      style={{
                        display: "inline-flex", alignItems: "center", gap: "8px",
                        fontSize: "0.85rem", padding: "10px 24px", borderRadius: "8px",
                        cursor: "pointer",
                        margin: 0, fontWeight: "700"
                      }}
                    >
                      <span>📤</span> Unggah Berkas Dapodik / Excel
                      <input
                        type="file"
                        accept=".xlsx, .xls, .csv"
                        style={{ display: "none" }}
                        onChange={(e) => {
                          setKelolaSiswaModalOpen(false);
                          handleExcelUpload(e);
                        }}
                      />
                    </label>
                  </div>
                </div>
              )}

              {kelolaSiswaTab === 'sync' && (
                <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                  <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--text-primary)", fontWeight: "600", lineHeight: "1.5" }}>
                    Tarik Data Otomatis
                  </p>
                  <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--text-secondary)", lineHeight: "1.5" }}>
                    Ambil daftar siswa terbaru dari Bank Data Siswa yang dikelola oleh sekolah. Siswa baru yang belum ada di kelas Anda (berdasarkan {kelas?.tingkatan} {kelas?.rombel_nama}) akan langsung dimasukkan tanpa menghapus nilai siswa yang sudah ada.
                  </p>
                  <div style={{ display: "flex", justifyContent: "center", marginTop: "12px" }}>
                    <button
                      onClick={handleSyncBankDataInit}
                      className={`btn btn-primary ${isSyncingBankData ? "disabled" : ""}`}
                      style={{ padding: "10px 24px", fontSize: "0.85rem", fontWeight: "700", display: "flex", alignItems: "center", gap: "8px", cursor: isSyncingBankData ? "not-allowed" : "pointer", opacity: isSyncingBankData ? 0.5 : 1 }}
                      disabled={isSyncingBankData}
                    >
                      {isSyncingBankData ? "⏳ Mensinkronkan..." : "🔄 Tarik dari Bank Data"}
                    </button>
                  </div>
                </div>
              )}

              {kelolaSiswaTab === 'terhapus' && (
                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--text-secondary)", lineHeight: 1.45 }}>
                      Siswa yang pernah dihapus dari kelas ini masih tersimpan beserta nilainya hingga Anda menghapus permanen.
                    </p>
                    {deletedSiswaList.length > 1 && (
                      <button
                        type="button"
                        disabled={Boolean(kelas?.archived) || isLocked || Boolean(restoringNisn)}
                        onClick={() => handleRestoreSiswaList(deletedSiswaList.map((d) => d.nisn))}
                        className="btn btn-primary"
                        style={{ padding: "6px 11px", fontSize: "0.75rem", fontWeight: "700", whiteSpace: "nowrap" }}
                      >
                        {restoringNisn === "__all__" ? "Memulihkan..." : `♻️ Pulihkan Semua (${deletedSiswaList.length})`}
                      </button>
                    )}
                  </div>

                  {loadingDeletedSiswa ? (
                    <div style={{ padding: "28px 12px", textAlign: "center", color: "var(--text-secondary)", fontSize: "0.84rem" }}>
                      ⏳ Memuat daftar siswa terhapus...
                    </div>
                  ) : deletedSiswaList.length === 0 ? (
                    <div style={{ padding: "28px 12px", textAlign: "center", color: "var(--text-muted)", fontSize: "0.84rem", borderRadius: "10px", backgroundColor: "var(--bg-secondary)", border: "1px dashed var(--border-color)" }}>
                      Tidak ada siswa terhapus di kelas ini.
                    </div>
                  ) : (
                    <div style={{ maxHeight: "270px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "8px", paddingRight: "2px" }}>
                      {deletedSiswaList.map((s) => {
                        const isBusyRow = Boolean(restoringNisn);
                        const deletedDateLabel = s.deletedAt
                          ? new Date(s.deletedAt).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })
                          : "-";
                        return (
                          <div
                            key={s.nisn}
                            style={{
                              padding: "10px 12px",
                              borderRadius: "9px",
                              border: "1px solid var(--border-color)",
                              backgroundColor: "var(--bg-secondary)",
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              gap: "10px",
                              flexWrap: "wrap",
                            }}
                          >
                            <div style={{ minWidth: 0, flex: "1 1 180px" }}>
                              <div style={{ fontWeight: "800", fontSize: "0.86rem", color: "var(--text-primary)" }}>
                                {maskName(s.nama)}
                              </div>
                              <div style={{ fontSize: "0.72rem", color: "var(--text-muted)", marginTop: "2px", display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                                <span style={{ fontFamily: "monospace" }}>{maskNisn(s.nisn)}</span>
                                <span>• Dihapus {deletedDateLabel}</span>
                                <span style={{ padding: "1px 6px", borderRadius: "999px", backgroundColor: "rgba(59, 130, 246, 0.12)", color: "var(--primary)", fontWeight: "700" }}>
                                  {s.filledGradeCount} nilai tersimpan
                                </span>
                              </div>
                            </div>

                            <div style={{ display: "flex", gap: "6px" }}>
                              <button
                                type="button"
                                disabled={Boolean(kelas?.archived) || isLocked || isBusyRow}
                                onClick={() => handleRestoreSiswaList([s.nisn])}
                                className="btn btn-primary"
                                style={{ padding: "5px 10px", fontSize: "0.73rem", fontWeight: "700" }}
                              >
                                {restoringNisn === s.nisn ? "..." : "♻️ Pulihkan"}
                              </button>
                              <button
                                type="button"
                                disabled={Boolean(kelas?.archived) || isLocked || isBusyRow}
                                onClick={() => handleHardDeleteSiswaList([s.nisn], maskName(s.nama))}
                                className="btn btn-secondary"
                                style={{ padding: "5px 9px", fontSize: "0.73rem", fontWeight: "700", color: "#dc2626", borderColor: "rgba(239,68,68,0.3)" }}
                              >
                                🗑️ Hapus
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}


              <div style={{ display: "flex", justifyContent: "flex-end", borderTop: "1px solid var(--border-color)", paddingTop: "14px", marginTop: "12px" }}>
                <button onClick={() => setKelolaSiswaModalOpen(false)} className="btn btn-secondary" style={{ padding: "6px 16px", fontSize: "0.82rem" }}>Tutup</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============= MODAL HUB: CETAK & EKSPOR ============= */}
      <CetakEksporModal
        isOpen={cetakEksporModalOpen}
        onClose={() => setCetakEksporModalOpen(false)}
        activeTab={cetakEksporTab}
        onChangeTab={setCetakEksporTab}
        onOpenPreview={() => setIsPreviewOpen(true)}
        onOpenQrCard={() => setQrCardModalOpen(true)}
        onOpenRapor={() => setRaporModalOpen(true)}
        onExportExcel={downloadExcelTemplate}
        disableRapor={kelas.kolomNilai.length === 0 || kelas.siswa.length === 0}
      />

      {/* ============= MODAL CATATAN GURU ============= */}
      {catatanSiswaTerpilih && (
        <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.6)", backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1200, padding: "16px" }}>
          <div className="glass-card animate-fade-in" style={{ width: "100%", maxWidth: "550px", display: "flex", flexDirection: "column", gap: "16px", padding: "24px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid var(--border-color)", paddingBottom: "12px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span style={{ fontSize: "1.3rem" }}>📝</span>
                <h3 style={{ fontSize: "1.15rem", fontWeight: "800", color: "var(--primary)", margin: 0 }}>Catatan Perkembangan Siswa</h3>
              </div>
              <button onClick={() => setCatatanSiswaTerpilih(null)} style={{ background: "none", border: "none", fontSize: "1.2rem", cursor: "pointer", color: "var(--text-muted)" }}>✕</button>
            </div>

            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: "10px", flexWrap: "wrap", marginBottom: "10px" }}>
                <p style={{ fontSize: "0.84rem", color: "var(--text-secondary)", margin: 0, lineHeight: "1.4", flex: "1 1 260px" }}>
                  Tulis bimbingan akademik atau catatan perkembangan untuk <strong>{maskName(catatanSiswaTerpilih.nama)}</strong> (NISN: {maskNisn(catatanSiswaTerpilih.nisn)}).
                </p>
                <button
                  type="button"
                  disabled={kelas.archived}
                  onClick={() => {
                    let totalNilai = 0;
                    (kelas.kolomNilai || []).forEach((col) => {
                      const res = getColScore(catatanSiswaTerpilih, col, null);
                      if (res.isFilled) totalNilai += res.score * ((Number(col.bobot) || 0) / 100);
                    });
                    const bonusPts = getStudentBonusFinalPoints(catatanSiswaTerpilih.nilai, kelas.skemaPenilaian);
                    const maxCap = Number(kelas.skemaPenilaian?.maxCap) || 100;
                    const finalScore = Math.min(
                      maxCap,
                      Math.max(
                        0,
                        totalNilai +
                          (Number(catatanSiswaTerpilih.nilai?._katrol) || 0) +
                          (Number(catatanSiswaTerpilih.nilai?._norm) || 0) +
                          bonusPts
                      )
                    );
                    const attRaw = getStudentAttendancePercentage(catatanSiswaTerpilih);
                    const attPct = attRaw !== null ? Math.round(attRaw) : null;
                    const starCount = getStudentTotalStars(catatanSiswaTerpilih);
                    const draft = generateClassStudentNarrative({
                      student: catatanSiswaTerpilih,
                      kelas,
                      finalScore,
                      attendancePct: attPct,
                      starCount,
                      getColScore,
                    });
                    setCatatanDraft((prev) => ({ ...prev, [catatanSiswaTerpilih.nisn]: draft }));
                  }}
                  className="btn btn-secondary"
                  style={{ padding: "5px 11px", fontSize: "0.75rem", fontWeight: "700", color: "var(--primary)", borderColor: "rgba(59,130,246,0.35)" }}
                >
                  ✨ Buat Draf Otomatis
                </button>
              </div>

              <textarea
                className="form-input"
                placeholder={kelas.archived ? "Kelas diarsipkan, catatan tidak dapat diubah" : "Tulis catatan perkembangan siswa di sini..."}
                value={catatanDraft[catatanSiswaTerpilih.nisn] !== undefined ? catatanDraft[catatanSiswaTerpilih.nisn] : (catatanSiswaTerpilih.catatan || "")}
                onChange={(e) => setCatatanDraft({ ...catatanDraft, [catatanSiswaTerpilih.nisn]: e.target.value })}
                rows={4}
                disabled={kelas.archived}
                style={{ 
                  padding: "12px", 
                  fontSize: "0.9rem", 
                  width: "100%", 
                  borderRadius: "var(--radius-sm)",
                  borderColor: "var(--border-color)",
                  outline: "none",
                  resize: "vertical", 
                  minHeight: "100px", 
                  cursor: kelas.archived ? "not-allowed" : "text" 
                }}
              />
            </div>

            <div style={{ display: "flex", gap: "12px", justifyContent: "flex-end", borderTop: "1px solid var(--border-color)", paddingTop: "14px" }}>
              <button 
                type="button" 
                onClick={() => setCatatanSiswaTerpilih(null)} 
                className="btn btn-secondary" 
                style={{ padding: "8px 16px", fontSize: "0.85rem" }}
              >
                Batal
              </button>
              <button 
                type="button"
                onClick={() => saveCatatan(catatanSiswaTerpilih.nisn)} 
                className="btn btn-primary"
                disabled={savingCatatan[catatanSiswaTerpilih.nisn] || kelas.archived}
                style={{ padding: "8px 20px", fontSize: "0.85rem" }}
              >
                {savingCatatan[catatanSiswaTerpilih.nisn] ? (
                  <>
                    <span className="btn-spinner" />
                    Menyimpan...
                  </>
                ) : (
                  "💾 Simpan Catatan"
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============= MODAL PANDUAN PENGGUNAAN FITUR ============= */}
      <PanduanModal isOpen={panduanModalOpen} onClose={() => setPanduanModalOpen(false)} />

      {/* Modal Gabung Komponen ke Kelompok */}
      {mergeModalOpen && (() => {
        const selectedCols = kelas.kolomNilai.filter(c => selectedForGroup.has(c.id));
        const totalBobot = selectedCols.reduce((sum, c) => sum + (Number(c.bobot) || 0), 0);
        return (
          <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: "16px" }}>
            <div className="glass-card animate-fade-in" style={{ width: "100%", maxWidth: "500px", display: "flex", flexDirection: "column", gap: "16px", maxHeight: "90vh", overflowY: "auto" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <h3 style={{ fontSize: "1.1rem", fontWeight: "800", margin: 0 }}>🔗 Gabung Komponen ke Kelompok</h3>
                <button onClick={() => setMergeModalOpen(false)} style={{ background: "none", border: "none", fontSize: "1.4rem", cursor: "pointer", color: "var(--text-muted)", lineHeight: 1 }}>×</button>
              </div>

              <div style={{ fontSize: "0.82rem", color: "var(--text-secondary)", backgroundColor: "rgba(59,130,246,0.06)", padding: "10px 12px", borderRadius: "var(--radius-sm)", border: "1px solid rgba(59,130,246,0.15)" }}>
                <strong>💡 Cara Kerja:</strong> Aspek-aspek yang dipilih akan menjadi sub-komponen dalam kelompok baru. Semua data nilai siswa yang sudah ada <strong>tetap terjaga</strong> — tidak ada data yang hilang.
              </div>

              {/* Daftar komponen yang akan digabung */}
              <div>
                <p style={{ fontSize: "0.8rem", fontWeight: "700", color: "var(--text-muted)", textTransform: "uppercase", marginBottom: "8px" }}>Komponen yang akan digabung:</p>
                <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                  {selectedCols.map(c => {
                    const bobotNorm = totalBobot > 0 ? Math.round((c.bobot / totalBobot) * 10000) / 100 : 0;
                    return (
                      <div key={c.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "6px 10px", backgroundColor: "var(--bg-secondary)", borderRadius: "var(--radius-sm)", border: "1px solid var(--border-color)", fontSize: "0.83rem" }}>
                        <span style={{ fontWeight: "600" }}>{c.nama}</span>
                        <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                          <span style={{ color: "var(--text-muted)", fontSize: "0.75rem" }}>bobot asli: {c.bobot}%</span>
                          <span style={{ color: "var(--primary)", fontWeight: "700", fontSize: "0.75rem" }}>→ {bobotNorm}% dalam grup</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div style={{ marginTop: "8px", padding: "6px 10px", backgroundColor: "var(--bg-tertiary)", borderRadius: "var(--radius-sm)", fontSize: "0.8rem", display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "var(--text-secondary)" }}>Bobot kelompok di nilai akhir:</span>
                  <strong style={{ color: totalBobot === 100 ? "var(--success)" : "var(--text-primary)" }}>{totalBobot}%</strong>
                </div>
              </div>

              {/* Input nama kelompok */}
              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <label style={{ fontSize: "0.85rem", fontWeight: "700" }}>Nama Kelompok Baru</label>
                <input
                  id="merge-group-name-input"
                  type="text"
                  className="form-input"
                  placeholder="Contoh: Pengetahuan, Keterampilan, ..."
                  value={mergeGroupName}
                  onChange={(e) => setMergeGroupName(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && mergeGroupName.trim()) handleMergeToGroup(); }}
                  style={{ padding: "8px 12px", fontSize: "0.9rem" }}
                  autoFocus
                />
              </div>

              <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end", borderTop: "1px solid var(--border-color)", paddingTop: "12px" }}>
                <button onClick={() => setMergeModalOpen(false)} className="btn btn-secondary" disabled={isMerging}>Batal</button>
                <button
                  onClick={handleMergeToGroup}
                  className="btn btn-primary"
                  disabled={isMerging || !mergeGroupName.trim()}
                  style={{ display: "flex", alignItems: "center", gap: "6px", minWidth: "120px", justifyContent: "center" }}
                >
                  {isMerging ? (
                    <>
                      <span style={{ display: "inline-block", width: "12px", height: "12px", border: "2px solid rgba(255,255,255,0.4)", borderTopColor: "#fff", borderRadius: "50%", animation: "spin 0.7s linear infinite" }} />
                      Menggabung...
                    </>
                  ) : (
                    <>🔗 Konfirmasi & Gabung</>
                  )}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ===== MODAL: Pemilihan Preset ===== */}
      {presetSelectionModalOpen && (
        <div style={{ position: "fixed", top: 0, left: 0, width: "100%", height: "100%", backgroundColor: "rgba(0,0,0,0.6)", backdropFilter: "blur(4px)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}>
          <div className="glass-card animate-fade-in" style={{ width: "100%", maxWidth: "800px", padding: "32px", maxHeight: "90vh", overflowY: "auto", position: "relative" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "24px" }}>
              <div>
                <h3 style={{ fontSize: "1.4rem", fontWeight: "800" }}>Pilih Struktur Komponen Nilai</h3>
                <p style={{ color: "var(--text-secondary)", fontSize: "0.9rem", marginTop: "4px" }}>Pilih preset yang sesuai dengan kurikulum Anda, atau mulai dari nol secara manual.</p>
              </div>
              <button onClick={() => setPresetSelectionModalOpen(false)} style={{ background: "none", border: "none", color: "var(--text-muted)", fontSize: "1.4rem", cursor: "pointer", lineHeight: 1 }}>✕</button>
            </div>
            
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "16px" }}>
              {/* Option Kustom */}
              <div 
                onClick={() => {
                  setPresetSelectionModalOpen(false);
                  setKolomModalOpen(true);
                }}
                style={{ border: "2px dashed var(--border-color)", padding: "20px", borderRadius: "var(--radius-md)", cursor: "pointer", display: "flex", flexDirection: "column", gap: "8px", transition: "all 0.2s" }}
                onMouseEnter={e => e.currentTarget.style.borderColor = "var(--primary)"}
                onMouseLeave={e => e.currentTarget.style.borderColor = "var(--border-color)"}
              >
                <div style={{ fontSize: "2rem" }}>📝</div>
                <h4 style={{ fontSize: "1.1rem", fontWeight: "700" }}>Mulai Kosong (Kustom)</h4>
                <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>Buat komponen, kategori, dan bobot nilai secara manual dari awal tanpa template.</p>
              </div>

              {/* Options Presets */}
              {ASPEK_PRESETS.map(preset => (
                <div 
                  key={preset.id}
                  onClick={() => {
                    setKelas(prev => ({
                      ...prev,
                      kolomNilai: JSON.parse(JSON.stringify(preset.kolomNilai))
                    }));
                    setNewAspects([]);
                    if (preset.kolomNilai.length > 0) {
                      setActiveAspectId(preset.kolomNilai[0].id);
                    }
                    setPresetSelectionModalOpen(false);
                    setKolomModalOpen(true);
                  }}
                  style={{ border: "1px solid var(--border-color)", backgroundColor: "var(--bg-tertiary)", padding: "20px", borderRadius: "var(--radius-md)", cursor: "pointer", display: "flex", flexDirection: "column", gap: "8px", transition: "all 0.2s" }}
                  onMouseEnter={e => { e.currentTarget.style.borderColor = "var(--primary)"; e.currentTarget.style.boxShadow = "0 4px 12px var(--primary-glow)"; }}
                  onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border-color)"; e.currentTarget.style.boxShadow = "none"; }}
                >
                  <h4 style={{ fontSize: "1.05rem", fontWeight: "700", color: "var(--text-primary)" }}>{preset.nama}</h4>
                  <p style={{ fontSize: "0.8rem", color: "var(--text-secondary)", minHeight: "36px" }}>{preset.deskripsi}</p>
                  
                  <div style={{ marginTop: "12px", borderTop: "1px solid var(--border-color)", paddingTop: "12px" }}>
                    <span style={{ fontSize: "0.75rem", fontWeight: "700", color: "var(--text-muted)", textTransform: "uppercase" }}>Preview Kolom:</span>
                    <ul style={{ margin: "8px 0 0 0", paddingLeft: "20px", fontSize: "0.8rem", color: "var(--text-secondary)" }}>
                      {preset.kolomNilai.slice(0, 3).map((col, idx) => (
                        <li key={idx}><strong>{col.nama}</strong> ({col.bobot}%) {col.isGroup && col.subKolom?.length > 0 && <span style={{opacity:0.7}}>• {col.subKolom.length} sub-kolom</span>}</li>
                      ))}
                      {preset.kolomNilai.length > 3 && <li><em>+ {preset.kolomNilai.length - 3} lainnya</em></li>}
                    </ul>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ===== MODAL: Atur Komponen, Bobot & KKM ===== */}
      {kolomModalOpen && (
        <div
          onClick={handleCloseKolomModal}
          style={{ position: "fixed", top: 0, left: 0, width: "100%", height: "100%", backgroundColor: "rgba(0,0,0,0.5)", backdropFilter: "blur(4px)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: "12px" }}
        >
          <div onClick={(e) => e.stopPropagation()} className="glass-card aspect-modal-card animate-fade-in">
            <div className="aspect-modal-header">
              <div style={{ flex: 1, minWidth: 0 }}>
                <h3>⚙️ Pengaturan Komponen & KKM</h3>
              </div>
              <button
                type="button"
                onClick={handleCloseKolomModal}
                className="aspect-close-btn"
                aria-label="Tutup pengaturan komponen dan KKM"
              >
                ✕
              </button>
            </div>

            {kelas?.skemaPenilaian?.presensi?.digunakan && (
              <div style={{ padding: "10px 14px", backgroundColor: "rgba(239, 68, 68, 0.1)", borderBottom: "1px solid #ef4444", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", flexShrink: 0 }}>
                <div>
                  <strong style={{ color: "#ef4444", fontSize: "0.86rem", display: "block" }}>⚠️ Komponen Presensi Versi Lama Terdeteksi ({kelas.skemaPenilaian.presensi.bobot}%)</strong>
                  <span style={{ fontSize: "0.76rem", color: "var(--text-secondary)" }}>Sistem presensi lama ini membuat total bobot berlebih dan fiturnya telah diganti. Hapus untuk mereset bobot.</span>
                </div>
                <button 
                  onClick={async () => {
                    triggerConfirm("Hapus komponen presensi lama? (Sangat disarankan)", async () => {
                      const updatedSkema = { ...kelas.skemaPenilaian, presensi: { digunakan: false, bobot: 0 } };
                      setKelas({ ...kelas, skemaPenilaian: updatedSkema });
                      try {
                        await fetch(`/api/kelas/${classId}`, {
                          method: "PUT",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ skemaPenilaian: updatedSkema })
                        });
                      } catch(e) {
                        triggerAlert("Gagal menghapus komponen presensi lama", null, { title: "Gagal", isDanger: true });
                      }
                    }, { confirmText: "Ya, Hapus", isDanger: true });
                  }}
                  className="btn" style={{ padding: "6px 12px", fontSize: "0.75rem", backgroundColor: "#ef4444", color: "white", border: "none" }}
                >
                  Hapus Komponen Lama
                </button>
              </div>
            )}

            <div className="aspect-modal-container">
              {/* --- PANEL KIRI: DAFTAR ASPEK --- */}
              <div className={`aspect-sidebar-panel ${mobileActiveView === "list" ? "show-mobile" : "hide-mobile"}`}>
                <div className="aspect-sidebar-header">
                  <span style={{ fontSize: "0.75rem", fontWeight: "700", color: "var(--text-secondary)", textTransform: "uppercase" }}>
                    Komponen ({kelas.kolomNilai.length + newAspects.filter(a => a.nama.trim() !== "").length})
                  </span>
                  <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    {kelas.kolomNilai.filter(c => !c.isGroup).length >= 2 && (
                      <button
                        type="button"
                        onClick={() => {
                          setGroupSelectMode((prev) => {
                            const next = !prev;
                            if (!next) setSelectedForGroup(new Set());
                            return next;
                          });
                        }}
                        className={`aspect-header-chip-btn ${groupSelectMode ? "is-active" : ""}`}
                        title="Pilih beberapa komponen mandiri untuk digabung menjadi 1 kelompok"
                      >
                        🔗 {groupSelectMode ? "Selesai" : "Gabung"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setMobileKomponenTab("komponen");
                        handleAddBlankAspect();
                        setMobileActiveView("detail");
                      }}
                      className="btn btn-primary mobile-quick-add-btn"
                      style={{ padding: "5px 10px", fontSize: "0.74rem", fontWeight: "700", minHeight: "34px", display: "none" }}
                    >
                      ➕ Baru
                    </button>
                  </div>
                </div>

                {/* Mobile Sub-Tabs: Pisahkan Daftar Komponen vs Aturan & Template Kelas */}
                <div className="mobile-komponen-tabs" role="tablist" aria-label="Kategori pengaturan komponen">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mobileKomponenTab === "komponen"}
                    onClick={() => setMobileKomponenTab("komponen")}
                    className={`mobile-komponen-tab-btn ${mobileKomponenTab === "komponen" ? "is-active" : ""}`}
                  >
                    📊 Komponen ({kelas.kolomNilai.length + newAspects.filter(a => a.nama.trim() !== "").length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mobileKomponenTab === "aturan"}
                    onClick={() => setMobileKomponenTab("aturan")}
                    className={`mobile-komponen-tab-btn ${mobileKomponenTab === "aturan" ? "is-active" : ""}`}
                  >
                    🎯 KKM &amp; Template
                  </button>
                </div>

                {/* Group Select Action Strip (muncul saat mode Gabung aktif) */}
                {groupSelectMode && (
                  <div style={{ padding: "8px 12px", backgroundColor: "rgba(59, 130, 246, 0.08)", borderBottom: "1px solid rgba(59, 130, 246, 0.2)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexShrink: 0 }}>
                    <span style={{ fontSize: "0.74rem", fontWeight: "700", color: "var(--primary)" }}>
                      Pilih min. 2 komponen tunggal
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const eligibleIds = kelas.kolomNilai.filter(c => !c.isGroup).map(c => c.id);
                        const allSelected = eligibleIds.length > 0 && eligibleIds.every(id => selectedForGroup.has(id));
                        setSelectedForGroup(allSelected ? new Set() : new Set(eligibleIds));
                      }}
                      style={{ background: "none", border: "none", fontSize: "0.74rem", fontWeight: "700", color: "var(--primary)", cursor: "pointer", padding: "4px 6px" }}
                    >
                      {kelas.kolomNilai.filter(c => !c.isGroup).every(c => selectedForGroup.has(c.id)) ? "Batal Semua" : "Pilih Semua"}
                    </button>
                  </div>
                )}
                
                <div className="aspect-sidebar-list">
                  <div className={`aspect-list-section ${mobileKomponenTab === "komponen" ? "is-mobile-visible" : "is-mobile-hidden"}`}>
                    {/* Existing Aspects */}
                    {kelas.kolomNilai.map((col, idx) => {
                      const isActive = col.id === activeAspectId;
                      return (
                        <div
                          key={col.id}
                          className={`aspect-item-card ${isActive ? "active" : ""}`}
                          onClick={() => {
                            if (groupSelectMode && !col.isGroup) {
                              const next = new Set(selectedForGroup);
                              if (next.has(col.id)) next.delete(col.id);
                              else next.add(col.id);
                              setSelectedForGroup(next);
                              return;
                            }
                            setActiveAspectId(col.id);
                            setMobileActiveView("detail");
                          }}
                        >
                          <div className="aspect-item-card-header">
                            <div style={{ display: "flex", alignItems: "center", gap: "8px", overflow: "hidden", minWidth: 0 }}>
                              {groupSelectMode && !col.isGroup && (
                                <input
                                  type="checkbox"
                                  checked={selectedForGroup.has(col.id)}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={(e) => {
                                    const next = new Set(selectedForGroup);
                                    if (e.target.checked) next.add(col.id);
                                    else next.delete(col.id);
                                    setSelectedForGroup(next);
                                  }}
                                  style={{ accentColor: "var(--primary)", width: "18px", height: "18px", cursor: "pointer", flexShrink: 0 }}
                                  aria-label={`Pilih ${col.nama} untuk digabung ke kelompok`}
                                />
                              )}
                              <span className="aspect-item-card-title">{col.nama || <span style={{ fontStyle: "italic", color: "var(--text-muted)" }}>(Tanpa Nama)</span>}</span>
                            </div>
                            
                            {!groupSelectMode && (
                              <div style={{ display: "flex", alignItems: "center", gap: "4px", marginLeft: "auto", flexShrink: 0 }}>
                                {idx > 0 && (
                                  <button
                                    type="button"
                                    className="aspect-card-action-btn"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleMoveKolom(idx, 'up');
                                    }}
                                    title="Pindahkan Ke Atas"
                                    aria-label={`Naikkan urutan ${col.nama}`}
                                  >
                                    ▲
                                  </button>
                                )}
                                {idx < kelas.kolomNilai.length - 1 && (
                                  <button
                                    type="button"
                                    className="aspect-card-action-btn"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleMoveKolom(idx, 'down');
                                    }}
                                    title="Pindahkan Ke Bawah"
                                    aria-label={`Turunkan urutan ${col.nama}`}
                                  >
                                    ▼
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="aspect-card-action-btn is-danger"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDeleteKolom(col.id, col.nama);
                                  }}
                                  title="Hapus aspek"
                                  aria-label={`Hapus komponen ${col.nama}`}
                                >
                                  🗑️
                                </button>
                              </div>
                            )}
                          </div>
                          
                          <div className="aspect-item-card-meta">
                            <span className="badge badge-primary" style={{ fontSize: "0.65rem", padding: "2px 7px" }}>
                              {col.bobot || 0}%
                            </span>
                            {col.isGroup ? (
                              <span className="badge badge-warning" style={{ fontSize: "0.65rem", padding: "2px 7px" }}>
                                Kelompok ({col.subKomom?.length || col.subKolom?.length || 0})
                              </span>
                            ) : (
                              <span className="badge badge-success" style={{ fontSize: "0.65rem", padding: "2px 7px", backgroundColor: "rgba(16,185,129,0.04)" }}>
                                Tunggal
                              </span>
                            )}
                            <span style={{ fontSize: "0.78rem", color: "var(--text-secondary)", marginLeft: "auto" }}>
                              {kelas.skemaPenilaian?.hiddenAspek?.includes(col.id) ? "🔒" : "👁️"}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                    
                    {/* New Aspects */}
                    {newAspects.map((aspect, idx) => {
                      const isActive = aspect.id === activeAspectId;
                      return (
                        <div
                          key={aspect.id}
                          className={`aspect-item-card ${isActive ? "active" : ""}`}
                          style={{ borderStyle: "dashed", borderColor: isActive ? "var(--primary)" : "var(--success)" }}
                          onClick={() => {
                            setActiveAspectId(aspect.id);
                            setMobileActiveView("detail");
                          }}
                        >
                          <div className="aspect-item-card-header">
                            <div style={{ display: "flex", alignItems: "center", gap: "8px", overflow: "hidden", minWidth: 0 }}>
                              <span className="badge badge-success" style={{ fontSize: "0.6rem", padding: "1px 5px", flexShrink: 0 }}>BARU</span>
                              <span className="aspect-item-card-title">{aspect.nama || <span style={{ fontStyle: "italic", color: "var(--text-muted)" }}>+ Komponen Baru</span>}</span>
                            </div>
                            
                            <div style={{ display: "flex", alignItems: "center", gap: "4px", marginLeft: "auto", flexShrink: 0 }}>
                              {(idx > 0 || (kelas?.kolomNilai?.length > 0)) && (
                                <button
                                  type="button"
                                  className="aspect-card-action-btn"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleMoveNewAspect(idx, 'up');
                                  }}
                                  title="Pindahkan Ke Atas"
                                  aria-label="Naikkan urutan komponen baru"
                                >
                                  ▲
                                </button>
                              )}
                              {idx < newAspects.length - 1 && (
                                <button
                                  type="button"
                                  className="aspect-card-action-btn"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleMoveNewAspect(idx, 'down');
                                  }}
                                  title="Pindahkan Ke Bawah"
                                  aria-label="Turunkan urutan komponen baru"
                                >
                                  ▼
                                </button>
                              )}
                              <button
                                type="button"
                                className="aspect-card-action-btn is-danger"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleRemoveNewAspect(aspect.id);
                                }}
                                title="Hapus komponen baru"
                                aria-label="Hapus komponen baru"
                              >
                                ✖
                              </button>
                            </div>
                          </div>
                          
                          <div className="aspect-item-card-meta">
                            <span className="badge badge-primary" style={{ fontSize: "0.65rem", padding: "2px 7px" }}>
                              {aspect.bobot || 0}%
                            </span>
                            {aspect.isGroup ? (
                              <span className="badge badge-warning" style={{ fontSize: "0.65rem", padding: "2px 7px" }}>
                                Kelompok ({aspect.subKolom?.length || 0})
                              </span>
                            ) : (
                              <span className="badge badge-success" style={{ fontSize: "0.65rem", padding: "2px 7px", backgroundColor: "rgba(16,185,129,0.04)" }}>
                                Tunggal
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {/* Button Add New Aspect */}
                    <button
                      type="button"
                      onClick={() => {
                        handleAddBlankAspect();
                        setMobileActiveView("detail");
                      }}
                      className="btn btn-secondary"
                      style={{ borderStyle: "dashed", borderColor: "var(--primary)", color: "var(--primary)", padding: "10px", fontSize: "0.84rem", fontWeight: "700", width: "100%", marginTop: "4px", minHeight: "42px" }}
                    >
                      ➕ Tambah Komponen Baru
                    </button>
                  </div>

                  {/* Aturan & Template Kelas Section (terpisah di tab mobile, tetap tampil di sidebar desktop) */}
                  <div className={`aspect-aturan-section ${mobileKomponenTab === "aturan" ? "is-mobile-visible" : "is-mobile-hidden"}`}>
                    {/* --- KKM Menu Item (Inline Form) --- */}
                    <div
                      className="aspect-item-card"
                      style={{ border: "1px dashed var(--primary)", backgroundColor: "rgba(59,130,246,0.05)", cursor: "default" }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", width: "100%", padding: "4px" }}>
                        <span className="aspect-item-card-title" style={{ fontWeight: "700" }}>🎯 KKM (Lulus ≥)</span>
                        <input 
                          type="number" 
                          className="form-input" 
                          value={kkm} 
                          min={0} 
                          max={100} 
                          onChange={e => {
                            const kkmValue = e.target.value === "" ? "" : Number(e.target.value);
                            setKkm(kkmValue);
                            if (typeof kkmValue === "number" && kkmValue > 0) {
                              const interval = Math.round((100 - kkmValue) / 3);
                              setGradeC(kkmValue);
                              setGradeB(kkmValue + interval);
                              setGradeA(kkmValue + (interval * 2));
                              setGradeD(0);
                            }
                          }} 
                          style={{ padding: "6px 8px", fontSize: "0.88rem", maxWidth: "78px", textAlign: "center" }} 
                        />
                      </div>
                    </div>

                    {/* --- Batas Nilai Akhir (MaxCap) Inline Form --- */}
                    <div
                      className="aspect-item-card"
                      style={{ border: "1px dashed #3b82f6", backgroundColor: "rgba(59,130,246,0.04)", cursor: "default", display: "flex", flexDirection: "column", gap: "8px" }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", width: "100%", padding: "4px 4px 0 4px" }}>
                        <span className="aspect-item-card-title" style={{ fontWeight: "700" }}>🔒 Batas Nilai Akhir</span>
                        <input
                          type="number"
                          className="form-input"
                          value={maxCap}
                          min={50}
                          max={100}
                          onChange={e => setMaxCap(e.target.value === "" ? "" : Number(e.target.value))}
                          style={{ padding: "6px 8px", fontSize: "0.88rem", maxWidth: "78px", textAlign: "center" }}
                        />
                      </div>
                      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", padding: "0 4px" }}>
                        {[100, 95, 90, 85].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setMaxCap(preset)}
                            style={{
                              padding: "4px 10px",
                              minHeight: "32px",
                              fontSize: "0.75rem",
                              borderRadius: "6px",
                              fontWeight: "700",
                              border: Number(maxCap) === preset ? "1px solid var(--primary)" : "1px solid var(--border-color)",
                              backgroundColor: Number(maxCap) === preset ? "var(--primary)" : "var(--bg-secondary)",
                              color: Number(maxCap) === preset ? "#fff" : "var(--text-secondary)",
                              cursor: "pointer"
                            }}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                      <span style={{ fontSize: "0.74rem", color: "var(--text-muted)", padding: "0 4px 2px 4px", lineHeight: 1.4 }}>
                        Maksimal N. AKHIR kelas (50–100). Input nilai tiap kolom tetap 0–100.
                      </span>
                    </div>

                    {/* Template Class Actions (ditampilkan khusus di Tab Aturan mobile agar footer mobile ramping) */}
                    <div className="mobile-template-actions" style={{ display: "none", flexDirection: "column", gap: "8px", marginTop: "4px" }}>
                      <div style={{ fontSize: "0.74rem", fontWeight: "800", textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--text-muted)", padding: "4px 2px 0" }}>
                        Salin / Terapkan Template Kelas
                      </div>
                      <button
                        type="button"
                        onClick={handleOpenDuplicate}
                        className="btn btn-secondary"
                        style={{ width: "100%", padding: "11px 14px", fontSize: "0.84rem", fontWeight: "700", justifyContent: "flex-start" }}
                        disabled={isSavingBobot || isApplyingToOther}
                      >
                        📋 Salin Komponen dari Kelas Lain
                      </button>
                      <button
                        type="button"
                        onClick={handleOpenApplyToOther}
                        className="btn btn-secondary"
                        style={{ width: "100%", padding: "11px 14px", fontSize: "0.84rem", fontWeight: "700", justifyContent: "flex-start" }}
                        disabled={isSavingBobot || isApplyingToOther}
                      >
                        📤 Terapkan Struktur ke Kelas Lain
                      </button>
                    </div>
                  </div>
                </div>

                {/* Merge Toolbar — muncul jika 2+ komponen mandiri dipilih */}
                {selectedForGroup.size >= 2 && (
                  <div className="animate-fade-in" style={{ padding: "12px", backgroundColor: "rgba(59,130,246,0.08)", borderTop: "1px solid rgba(59,130,246,0.2)", display: "flex", flexDirection: "column", gap: "8px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ fontSize: "0.78rem", fontWeight: "700", color: "var(--primary)" }}>🔲 {selectedForGroup.size} Terpilih</span>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedForGroup(new Set());
                          setGroupSelectMode(false);
                        }}
                        style={{ background: "none", border: "none", color: "var(--text-muted)", fontSize: "0.78rem", cursor: "pointer", textDecoration: "underline", padding: "4px" }}
                      >
                        Batal
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => { setMergeGroupName(""); setMergeModalOpen(true); }}
                      className="btn btn-primary"
                      style={{ padding: "8px 12px", minHeight: "38px", fontSize: "0.8rem", fontWeight: "700", width: "100%" }}
                    >
                      🔗 Gabung ke Kelompok
                    </button>
                  </div>
                )}
              </div>

              {/* --- PANEL KANAN: CONFIG DETAIL --- */}
              <div className={`aspect-content-panel ${mobileActiveView === "detail" ? "show-mobile" : "hide-mobile"}`}>
                {(() => {
                  const allAspectsList = [...(kelas.kolomNilai || []), ...newAspects];
                  const activeAspect = allAspectsList.find(c => c.id === activeAspectId);
                  const currentActiveIndex = activeAspect ? allAspectsList.findIndex(c => c.id === activeAspect.id) : -1;
                  const hasPrevAspect = currentActiveIndex > 0;
                  const hasNextAspect = currentActiveIndex >= 0 && currentActiveIndex < allAspectsList.length - 1;
                  
                  if (!activeAspect) {
                    return (
                      <>
                        <div className="mobile-detail-topbar" style={{ display: "none" }}>
                          <button
                            type="button"
                            onClick={() => setMobileActiveView("list")}
                            className="mobile-back-chip"
                          >
                            ← Daftar
                          </button>
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyItems: "center", justifyContent: "center", flex: 1, color: "var(--text-muted)", padding: "40px", textAlign: "center" }}>
                          <span style={{ fontSize: "3rem", marginBottom: "16px" }}>⚖️</span>
                          <h4 style={{ fontWeight: "700", color: "var(--text-primary)", marginBottom: "8px" }}>Belum Ada Komponen Terpilih</h4>
                          <p style={{ fontSize: "0.82rem", maxWidth: "300px" }}>Pilih salah satu komponen nilai di sebelah kiri untuk dikonfigurasi, atau buat komponen baru.</p>
                        </div>
                      </>
                    );
                  }

                  const isNew = newAspects.some(a => a.id === activeAspectId);
                  const presensiLegacyBobot = kelas?.skemaPenilaian?.presensi?.digunakan
                    ? (Number(kelas.skemaPenilaian.presensi.bobot) || 0)
                    : 0;
                  const otherAspectsBobot =
                    (kelas.kolomNilai || [])
                      .filter(c => c.id !== activeAspect.id)
                      .reduce((sum, c) => sum + (Number(c.bobot) || 0), 0) +
                    newAspects
                      .filter(a => a.id !== activeAspect.id && a.nama.trim() !== "")
                      .reduce((sum, a) => sum + (Number(a.bobot) || 0), 0) +
                    presensiLegacyBobot;
                  const remainingBobot = Math.max(0, 100 - otherAspectsBobot);

                  return (
                    <>
                      {/* Mobile Top Navigation Bar in Detail View */}
                      <div className="mobile-detail-topbar" style={{ display: "none" }}>
                        <button
                          type="button"
                          onClick={() => setMobileActiveView("list")}
                          className="mobile-back-chip"
                        >
                          ← Daftar
                        </button>
                        <span
                          className={`badge ${totalBobot === 100 ? "badge-success" : "badge-warning"}`}
                          style={{ fontSize: "0.72rem", fontWeight: "800", padding: "4px 9px" }}
                        >
                          Total: {totalBobot}%
                        </span>
                        <div style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                          <button
                            type="button"
                            disabled={!hasPrevAspect}
                            onClick={() => hasPrevAspect && setActiveAspectId(allAspectsList[currentActiveIndex - 1].id)}
                            className="mobile-step-btn"
                            title="Komponen sebelumnya"
                            aria-label="Komponen sebelumnya"
                          >
                            ‹
                          </button>
                          <button
                            type="button"
                            disabled={!hasNextAspect}
                            onClick={() => hasNextAspect && setActiveAspectId(allAspectsList[currentActiveIndex + 1].id)}
                            className="mobile-step-btn"
                            title="Komponen berikutnya"
                            aria-label="Komponen berikutnya"
                          >
                            ›
                          </button>
                        </div>
                      </div>

                      <div className="animate-fade-in aspect-content-detail">
                      {/* Name & Weight Row */}
                      <div className="aspect-form-row" style={{ display: "grid", gridTemplateColumns: "3fr 1fr", gap: "12px" }}>
                        <div className="form-group" style={{ margin: 0 }}>
                          <label className="form-label">Nama Komponen Nilai</label>
                          <input
                            type="text"
                            className="form-input"
                            placeholder="Contoh: UTS, UAS, Tugas, Praktikum..."
                            value={activeAspect.nama}
                            onChange={(e) => {
                              if (isNew) handleNewAspectChange(activeAspect.id, 'nama', e.target.value);
                              else handleColumnNameChange(activeAspect.id, e.target.value);
                            }}
                            style={{ padding: "10px 14px", width: "100%" }}
                          />
                        </div>
                        <div className="form-group" style={{ margin: 0 }}>
                          <label className="form-label">Bobot Nilai (%)</label>
                          <input
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            className="form-input"
                            placeholder="%"
                            value={activeAspect.bobot}
                            onChange={(e) => {
                              if (e.target.value === "" || /^\d*$/.test(e.target.value)) {
                                if (isNew) handleNewAspectChange(activeAspect.id, 'bobot', e.target.value);
                                else handleBobotChange(activeAspect.id, e.target.value);
                              }
                            }}
                            style={{ padding: "10px 14px", textAlign: "center", width: "100%" }}
                          />
                          {remainingBobot > 0 && Number(activeAspect.bobot || 0) !== remainingBobot && (
                            <button
                              type="button"
                              onClick={() => {
                                if (isNew) handleNewAspectChange(activeAspect.id, 'bobot', String(remainingBobot));
                                else handleBobotChange(activeAspect.id, String(remainingBobot));
                              }}
                              style={{
                                marginTop: "6px",
                                padding: "3px 8px",
                                borderRadius: "999px",
                                border: "1px solid rgba(59, 130, 246, 0.35)",
                                backgroundColor: "rgba(59, 130, 246, 0.08)",
                                color: "var(--primary)",
                                fontSize: "0.72rem",
                                fontWeight: "700",
                                cursor: "pointer",
                                width: "fit-content",
                              }}
                            >
                              ⚡ Isi sisa: {remainingBobot}%
                            </button>
                          )}
                        </div>
                      </div>

                      {/* TP/KD Description Field */}
                      <div className="form-group" style={{ display: "flex", flexDirection: "column", gap: "6px", marginTop: "12px" }}>
                        <label className="form-label" style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                          📖 Deskripsi TP / KD / Indikator Penilaian <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", fontWeight: "normal" }}>(Opsional)</span>
                        </label>
                        <textarea
                          className="form-input"
                          placeholder="Contoh: TP 1: Memahami konsep algoritma pemrograman dasar, tipe data, dan instruksi kondisional..."
                          value={isNew ? (activeAspect.tp || "") : (kelas.skemaPenilaian?.tpConfig?.[activeAspect.id] || "")}
                          onChange={(e) => {
                            if (isNew) {
                              handleNewAspectChange(activeAspect.id, 'tp', e.target.value);
                            } else {
                              const currentTp = kelas.skemaPenilaian?.tpConfig || {};
                              setKelas({
                                ...kelas,
                                skemaPenilaian: {
                                  ...(kelas.skemaPenilaian || {}),
                                  tpConfig: {
                                    ...currentTp,
                                    [activeAspect.id]: e.target.value
                                  }
                                }
                              });
                            }
                          }}
                          rows={2}
                          style={{ padding: "10px 14px", fontSize: "0.85rem", resize: "vertical" }}
                        />
                      </div>

                      {/* Tipe Komponen Selector (Single vs Group) */}
                      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                        <label className="form-label">Tipe Struktur Aspek</label>
                        <div className="selection-card-grid">
                          {/* Option 1: Single */}
                          <div
                            className={`selection-card ${!activeAspect.isGroup ? "active" : ""}`}
                            onClick={() => {
                              if (activeAspect.isGroup) {
                                if (isNew) {
                                  handleNewAspectChange(activeAspect.id, 'isGroup', false);
                                } else {
                                  handleToggleGroupType(activeAspect, false);
                                }
                              }
                            }}
                          >
                            <span className="selection-card-icon">🎯</span>
                            <div className="selection-card-content">
                              <span className="selection-card-title">Komponen Tunggal</span>
                              <span className="selection-card-desc">Satu nilai tunggal di spreadsheet. Bagus untuk: UTS, UAS, Keaktifan.</span>
                            </div>
                          </div>

                          {/* Option 2: Group */}
                          <div
                            className={`selection-card ${activeAspect.isGroup ? "active" : ""}`}
                            onClick={() => {
                              if (!activeAspect.isGroup) {
                                if (isNew) {
                                  handleNewAspectChange(activeAspect.id, 'isGroup', true);
                                } else {
                                  handleToggleGroupType(activeAspect, true);
                                }
                              }
                            }}
                          >
                            <span className="selection-card-icon">📂</span>
                            <div className="selection-card-content">
                              <span className="selection-card-title">Kelompok Nilai (Grup)</span>
                              <span className="selection-card-desc">Wadah untuk beberapa sub-komponen. Bagus untuk: Kumpulan Tugas Harian, KD 1 - KD 4.</span>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Integrasi Presensi (Hanya jika bukan grup) */}
                      {!activeAspect.isGroup && (
                        <div className="form-group" style={{ marginTop: "12px", display: "flex", alignItems: "flex-start", gap: "10px", backgroundColor: "var(--bg-tertiary)", padding: "12px", borderRadius: "8px", border: "1px solid var(--border-color)" }}>
                          <input 
                            type="checkbox"
                            checked={activeAspect.isPresensi || false}
                            onChange={(e) => {
                              if (isNew) {
                                handleNewAspectChange(activeAspect.id, 'isPresensi', e.target.checked);
                              } else {
                                handleIsPresensiChange(activeAspect.id, e.target.checked);
                              }
                            }}
                            disabled={!activeAspect.isPresensi && [...(kelas.kolomNilai || []), ...newAspects].some(c => c.isPresensi && c.id !== activeAspect.id)}
                            style={{ marginTop: "4px", accentColor: "var(--primary)", width: "18px", height: "18px", cursor: "pointer", flexShrink: 0 }}
                          />
                          <div>
                            <label style={{ fontSize: "0.9rem", fontWeight: "700", cursor: "pointer", color: "var(--text-primary)" }}>
                              Integrasi Otomatis dengan Presensi
                            </label>
                            <p style={{ fontSize: "0.75rem", margin: "2px 0 0 0", color: "var(--text-muted)", lineHeight: 1.4 }}>
                              Jika diaktifkan, kolom ini akan otomatis terisi dengan persentase kehadiran. Hanya 1 komponen yang bisa diaktifkan.
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Visibility & DB Info Row */}
                      <div className="aspect-visibility-row" style={{ marginTop: "12px" }}>
                        <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                          <span style={{ fontSize: "0.85rem", fontWeight: "700" }}>Visibilitas Nilai</span>
                          <span style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>
                            {isNew ? "Komponen baru akan otomatis ditampilkan setelah disimpan." : "Tentukan apakah siswa dapat melihat nilai komponen ini di portal mereka."}
                          </span>
                        </div>
                        {isNew ? (
                          <span className="badge badge-success" style={{ fontSize: "0.7rem", backgroundColor: "rgba(16,185,129,0.08)" }}>Otomatis Tampil</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => toggleAspectVisibility(activeAspect.id)}
                            className="btn btn-secondary"
                            style={{
                              padding: "8px 12px",
                              minHeight: "38px",
                              fontSize: "0.78rem",
                              fontWeight: "700",
                              borderColor: kelas.skemaPenilaian?.hiddenAspek?.includes(activeAspect.id) ? "var(--danger)" : "var(--success)",
                              color: kelas.skemaPenilaian?.hiddenAspek?.includes(activeAspect.id) ? "var(--danger)" : "var(--success)",
                              backgroundColor: kelas.skemaPenilaian?.hiddenAspek?.includes(activeAspect.id) ? "rgba(239, 68, 68, 0.05)" : "rgba(16, 185, 129, 0.05)"
                            }}
                          >
                            {kelas.skemaPenilaian?.hiddenAspek?.includes(activeAspect.id) ? "🔒 Tersembunyi (Siswa)" : "👁️ Tampil (Siswa)"}
                          </button>
                        )}
                      </div>

                      {/* Group Calculation & Sub-Aspects (Only if Group) */}
                      {activeAspect.isGroup && (
                        <div style={{ borderTop: "1px solid var(--border-color)", paddingTop: "20px", display: "flex", flexDirection: "column", gap: "16px" }}>
                          {/* Calculation Method Selection */}
                          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                            <label className="form-label">Metode Perhitungan sub-komponen</label>
                            <div className="selection-card-grid sub-method-grid">
                              <div
                                className={`selection-card sub-method-card ${activeAspect.hitungMetode !== "persentase" ? "active" : ""}`}
                                onClick={() => {
                                  if (isNew) {
                                    handleNewAspectChange(activeAspect.id, 'hitungMetode', 'rata-rata');
                                  } else {
                                    const newCols = kelas.kolomNilai.map(c => c.id === activeAspect.id ? { ...c, hitungMetode: 'rata-rata' } : c);
                                    setKelas({ ...kelas, kolomNilai: newCols });
                                  }
                                }}
                              >
                                <span className="selection-card-icon">🧮</span>
                                <div className="selection-card-content">
                                  <span className="selection-card-title">Rata-rata Otomatis</span>
                                  <span className="selection-card-desc">Nilai grup = rata-rata dari sub-komponen yang terisi.</span>
                                </div>
                              </div>

                              <div
                                className={`selection-card sub-method-card ${activeAspect.hitungMetode === "persentase" ? "active" : ""}`}
                                onClick={() => {
                                  if (isNew) {
                                    handleNewAspectChange(activeAspect.id, 'hitungMetode', 'persentase');
                                  } else {
                                    const newCols = kelas.kolomNilai.map(c => c.id === activeAspect.id ? { ...c, hitungMetode: 'persentase' } : c);
                                    setKelas({ ...kelas, kolomNilai: newCols });
                                  }
                                }}
                              >
                                <span className="selection-card-icon">⚖️</span>
                                <div className="selection-card-content">
                                  <span className="selection-card-title">Bobot Kustom (%)</span>
                                  <span className="selection-card-desc">Setiap sub-komponen memiliki porsi bobot berbeda (harus 100%).</span>
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Sub-Aspects List Manager */}
                          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                              <label className="form-label" style={{ margin: 0 }}>Daftar Sub-Komponen Nilai</label>
                              {activeAspect.hitungMetode === "persentase" && (
                                <span
                                  className="badge"
                                  style={{
                                    fontSize: "0.7rem",
                                    fontWeight: "700",
                                    backgroundColor: (activeAspect.subKolom || []).reduce((sum, s) => sum + (Number(s.bobot) || 0), 0) === 100 ? "var(--success-glow)" : "var(--warning-glow)",
                                    color: (activeAspect.subKolom || []).reduce((sum, s) => sum + (Number(s.bobot) || 0), 0) === 100 ? "var(--success)" : "var(--warning)",
                                    border: (activeAspect.subKolom || []).reduce((sum, s) => sum + (Number(s.bobot) || 0), 0) === 100 ? "1px solid rgba(16,185,129,0.2)" : "1px solid rgba(245,158,11,0.2)"
                                  }}
                                >
                                  Total Bobot: {(activeAspect.subKolom || []).reduce((sum, s) => sum + (Number(s.bobot) || 0), 0)}% {(activeAspect.subKolom || []).reduce((sum, s) => sum + (Number(s.bobot) || 0), 0) === 100 ? "✓ Pas" : "⚠️ Harus 100%"}
                                </span>
                              )}
                            </div>

                            <div className="sub-aspect-list">
                              {(activeAspect.subKolom || []).map((sub, sIdx) => (
                                <div key={sub.id} className="sub-aspect-row">
                                  <div className="sub-aspect-top-row">
                                    <input
                                      type="text"
                                      className="form-input sub-aspect-name-input"
                                      placeholder="Contoh: Tugas 1, Kuis 1, KD 3.1..."
                                      value={sub.nama}
                                      onChange={(e) => {
                                        if (isNew) {
                                          const newSub = activeAspect.subKolom.map(s => s.id === sub.id ? { ...s, nama: e.target.value } : s);
                                          handleNewAspectChange(activeAspect.id, 'subKolom', newSub);
                                        } else {
                                          const newCols = kelas.kolomNilai.map(c => c.id === activeAspect.id ? { ...c, subKolom: c.subKolom.map(s => s.id === sub.id ? { ...s, nama: e.target.value } : s) } : c);
                                          setKelas({ ...kelas, kolomNilai: newCols });
                                        }
                                      }}
                                      style={{ padding: "8px 12px", fontSize: "0.85rem" }}
                                    />

                                    {activeAspect.hitungMetode === "persentase" && (
                                      <input
                                        type="text"
                                        inputMode="numeric"
                                        pattern="[0-9]*"
                                        className="form-input sub-aspect-weight-input"
                                        placeholder="%"
                                        value={sub.bobot !== null && sub.bobot !== undefined ? sub.bobot : ""}
                                        onChange={(e) => {
                                          if (e.target.value === "" || /^\d*$/.test(e.target.value)) {
                                            const val = e.target.value === "" ? null : Number(e.target.value);
                                            if (isNew) {
                                              const newSub = activeAspect.subKolom.map(s => s.id === sub.id ? { ...s, bobot: val } : s);
                                              handleNewAspectChange(activeAspect.id, 'subKolom', newSub);
                                            } else {
                                              const newCols = kelas.kolomNilai.map(c => c.id === activeAspect.id ? { ...c, subKolom: c.subKolom.map(s => s.id === sub.id ? { ...s, bobot: val } : s) } : c);
                                              setKelas({ ...kelas, kolomNilai: newCols });
                                            }
                                          }
                                        }}
                                        style={{ padding: "8px 8px", fontSize: "0.85rem", textAlign: "center" }}
                                      />
                                    )}

                                    <div className="sub-aspect-actions">
                                      <button
                                        type="button"
                                        className="sub-aspect-action-btn"
                                        disabled={sIdx === 0}
                                        onClick={() => handleMoveSubAspect(sub.id, 'up')}
                                        title="Pindahkan Ke Atas"
                                        aria-label="Naikkan sub-komponen"
                                      >
                                        ▲
                                      </button>
                                      <button
                                        type="button"
                                        className="sub-aspect-action-btn"
                                        disabled={sIdx === (activeAspect.subKolom || []).length - 1}
                                        onClick={() => handleMoveSubAspect(sub.id, 'down')}
                                        title="Pindahkan Ke Bawah"
                                        aria-label="Turunkan sub-komponen"
                                      >
                                        ▼
                                      </button>
                                      <button
                                        type="button"
                                        className="sub-aspect-action-btn is-danger"
                                        onClick={() => {
                                          if (isNew) {
                                            const newSub = activeAspect.subKolom.filter(s => s.id !== sub.id);
                                            handleNewAspectChange(activeAspect.id, 'subKolom', newSub);
                                          } else {
                                            const hasData = kelas.siswa.some(s => s.nilai && s.nilai[sub.id] !== undefined && s.nilai[sub.id] !== null && s.nilai[sub.id] !== "");
                                            const deleteAction = () => {
                                              const newCols = kelas.kolomNilai.map(c => c.id === activeAspect.id ? { ...c, subKolom: c.subKolom.filter(s => s.id !== sub.id) } : c);
                                              setKelas({ ...kelas, kolomNilai: newCols });
                                            };
                                            if (hasData) {
                                              triggerConfirm(`⚠️ PERINGATAN!\nsub-komponen "${sub.nama}" sudah memiliki data nilai siswa yang terisi!\n\nJika dihapus, nilai siswa di sub-komponen ini akan terhapus secara permanen saat Anda menekan Simpan.\n\nApakah Anda benar-benar yakin ingin menghapusnya?`, deleteAction, { confirmText: "Ya, Hapus Permanen", isDanger: true });
                                            } else {
                                              triggerConfirm(`Hapus sub-komponen ${sub.nama}?`, deleteAction, { confirmText: "Ya, Hapus", isDanger: true });
                                            }
                                          }
                                        }}
                                        title="Hapus sub-komponen"
                                        aria-label="Hapus sub-komponen"
                                      >
                                        ✖
                                      </button>
                                    </div>
                                  </div>

                                  {/* TP Input Row */}
                                  <div style={{ display: "flex", alignItems: "center", gap: "6px", width: "100%", paddingLeft: "2px" }}>
                                    <span style={{ fontSize: "0.72rem", color: "var(--text-secondary)", whiteSpace: "nowrap" }}>📖 TP:</span>
                                    <input
                                      type="text"
                                      className="form-input"
                                      placeholder="Deskripsi TP untuk sub-komponen ini (Opsional)"
                                      value={isNew ? (sub.tp || "") : (kelas.skemaPenilaian?.tpConfig?.[sub.id] || "")}
                                      onChange={(e) => {
                                        if (isNew) {
                                          const newSub = activeAspect.subKolom.map(s => s.id === sub.id ? { ...s, tp: e.target.value } : s);
                                          handleNewAspectChange(activeAspect.id, 'subKolom', newSub);
                                        } else {
                                          const currentTp = kelas.skemaPenilaian?.tpConfig || {};
                                          setKelas({
                                            ...kelas,
                                            skemaPenilaian: {
                                              ...(kelas.skemaPenilaian || {}),
                                              tpConfig: {
                                                ...currentTp,
                                                [sub.id]: e.target.value
                                              }
                                            }
                                          });
                                        }
                                      }}
                                      style={{ padding: "6px 10px", fontSize: "0.78rem", flex: 1 }}
                                    />
                                  </div>
                                </div>
                              ))}
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                const newSubObj = { id: `${activeAspect.id}-sub-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`, nama: "", bobot: "", tp: "" };
                                if (isNew) {
                                  const newSub = [...(activeAspect.subKolom || []), newSubObj];
                                  handleNewAspectChange(activeAspect.id, 'subKolom', newSub);
                                } else {
                                  const newCols = kelas.kolomNilai.map(c => c.id === activeAspect.id ? { ...c, subKolom: [...(c.subKolom || []), newSubObj] } : c);
                                  setKelas({ ...kelas, kolomNilai: newCols });
                                }
                              }}
                              className="btn btn-secondary"
                              style={{ fontSize: "0.8rem", padding: "8px 14px", minHeight: "38px", color: "var(--primary)", width: "max-content", marginTop: "8px" }}
                            >
                              ➕ Tambah sub-komponen
                            </button>
                          </div>
                        </div>
                      )}
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>

            {/* Footer Modal Actions */}
            <div className="aspect-modal-footer">
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span style={{ fontSize: "0.88rem", fontWeight: "700", color: totalBobot === 100 ? "var(--success)" : "var(--warning)" }}>
                  Total Bobot: {totalBobot}%
                </span>
                <span className={`badge ${totalBobot === 100 ? "badge-success" : "badge-warning"}`} style={{ fontSize: "0.62rem" }}>
                  {totalBobot === 100 ? "✓ Lengkap" : "Harus 100%"}
                </span>
              </div>
              <div className="aspect-modal-footer-buttons">
                <button onClick={handleCloseKolomModal} className="btn btn-secondary" style={{ padding: "8px 16px", fontSize: "0.82rem" }} disabled={isSavingBobot}>
                  Batal &amp; Tutup
                </button>
                <button onClick={handleOpenDuplicate} className="btn btn-secondary btn-salin-kelas" style={{ padding: "8px 16px", fontSize: "0.82rem" }} title="Salin Komponen & Bobot dari Kelas Lain" disabled={isSavingBobot || isApplyingToOther}>
                  📋 Salin dari Kelas Lain
                </button>
                <button onClick={handleOpenApplyToOther} className="btn btn-secondary btn-terapkan-kelas" style={{ padding: "8px 16px", fontSize: "0.82rem" }} title="Terapkan Komponen & Bobot ke Kelas Lain" disabled={isSavingBobot || isApplyingToOther}>
                  📤 Terapkan ke Kelas Lain
                </button>
                <button
                  onClick={saveAllBobot}
                  className="btn btn-primary btn-simpan-aspek"
                  style={{ padding: "8px 20px", fontSize: "0.82rem", display: "flex", alignItems: "center", gap: "7px", minWidth: "110px", justifyContent: "center" }}
                  disabled={isSavingBobot}
                >
                  {isSavingBobot ? (
                    <>
                      <span className="btn-spinner" />
                      Menyimpan...
                    </>
                  ) : (
                    <>💾 Simpan Semua Pengaturan</>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===== MODAL KONFIRMASI PERUBAHAN BELUM DISIMPAN ===== */}
      {showUnsavedConfirm && (
        <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.6)", backdropFilter: "blur(4px)", zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center", padding: "16px" }}>
          <div className="glass-card animate-fade-in" style={{ width: "100%", maxWidth: "420px", padding: "24px", display: "flex", flexDirection: "column", gap: "16px", boxShadow: "var(--shadow-lg), 0 0 30px rgba(0,0,0,0.2)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <span style={{ fontSize: "2rem" }}>⚠️</span>
              <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                <h4 style={{ margin: 0, fontSize: "1.1rem", fontWeight: "800", color: "var(--text-primary)" }}>Perubahan Belum Disimpan</h4>
                <span style={{ fontSize: "0.82rem", color: "var(--text-secondary)" }}>Anda telah membuat perubahan pada konfigurasi komponen nilai.</span>
              </div>
            </div>
            
            <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--text-secondary)", lineHeight: "1.5" }}>
              Apakah Anda ingin menyimpan perubahan tersebut sebelum menutup pengaturan komponen?
            </p>
            
            <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "8px" }}>
              <button
                onClick={() => {
                  setShowUnsavedConfirm(false);
                  saveAllBobot();
                }}
                className="btn btn-primary"
                style={{ width: "100%", padding: "10px", fontSize: "0.85rem", fontWeight: "700" }}
              >
                💾 Ya, Simpan Perubahan
              </button>
              <button
                onClick={forceCloseKolomModal}
                className="btn btn-danger"
                style={{ width: "100%", padding: "10px", fontSize: "0.85rem", fontWeight: "700", backgroundColor: "rgba(239, 68, 68, 0.1)", color: "var(--danger)", border: "1px solid rgba(239, 68, 68, 0.2)" }}
                onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = "var(--danger)"; e.currentTarget.style.color = "#fff"; }}
                onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = "rgba(239, 68, 68, 0.1)"; e.currentTarget.style.color = "var(--danger)"; }}
              >
                🗑️ Buang Perubahan
              </button>
              <button
                onClick={() => setShowUnsavedConfirm(false)}
                className="btn btn-secondary"
                style={{ width: "100%", padding: "10px", fontSize: "0.85rem" }}
              >
                Batal
              </button>
            </div>
          </div>
        </div>
      )}




      {/* ===== MODAL: Atur Nilai Katrol (Rahasia) ===== */}
      {katrolModalOpen && katrolSiswa && (
        <KatrolModal
          key={katrolSiswa.nisn}
          classId={classId}
          kelas={kelas}
          katrolSiswa={katrolSiswa}
          handleLockedAction={handleLockedAction}
          triggerConfirm={triggerConfirm}
          alertAsync={alertAsync}
          fetchClassDetail={fetchClassDetail}
          onClose={() => { setKatrolModalOpen(false); setKatrolSiswa(null); }}
        />
      )}

      {/* ===== MODAL: Normalisasi Nilai ===== */}
      {normModalOpen && (
        <NormalisasiModal
          classId={classId}
          kelas={kelas}
          getColScore={getColScore}
          handleLockedAction={handleLockedAction}
          triggerConfirm={triggerConfirm}
          triggerAlert={triggerAlert}
          alertAsync={alertAsync}
          fetchClassDetail={fetchClassDetail}
          onUpdateSkema={handleUpdateAdvancedSkema}
          onClose={() => setNormModalOpen(false)}
        />
      )}

      {/* ===== MODAL: Kotak Klarifikasi & Susulan Siswa ===== */}
      {clarificationModalOpen && (
        <ClassClarificationModal
          isOpen={clarificationModalOpen}
          onClose={() => setClarificationModalOpen(false)}
          classId={classId}
          kelas={kelas}
          isLocked={isLocked}
          fetchClassDetail={fetchClassDetail}
          onApplyStudentUpdates={(studentUpdates) => {
            if (!Array.isArray(studentUpdates) || studentUpdates.length === 0) return;
            const byNisn = new Map(studentUpdates.map((u) => [String(u.nisn), u.nilai]));
            setKelas((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                siswa: (prev.siswa || []).map((s) =>
                  byNisn.has(String(s.nisn)) ? { ...s, nilai: byNisn.get(String(s.nisn)) } : s
                ),
              };
            });
            setTemporaryScores((prev) => {
              const next = { ...prev };
              Object.keys(next).forEach((k) => {
                const dashIdx = k.indexOf("-");
                if (dashIdx > 0 && byNisn.has(k.slice(0, dashIdx))) {
                  delete next[k];
                }
              });
              return next;
            });
          }}
        />
      )}

      {/* ===== MODAL: Studio Olah Nilai Akhir & Alur Semester ===== */}
      {closingWizardOpen && (
        <ClassClosingWizardModal
          isOpen={closingWizardOpen}
          onClose={() => setClosingWizardOpen(false)}
          kelas={kelas}
          totalBobot={totalBobot}
          getColScore={getColScore}
          isLocked={isLocked}
          onOpenKolom={handleOpenKolomModal}
          onOpenClarifications={() => setClarificationModalOpen(true)}
          onOpenNorm={() => setNormModalOpen(true)}
          onTogglePublish={(e) => {
            if (!handleLockedAction()) handleTogglePublish(e);
          }}
          onOpenCetakEkspor={() => {
            setCetakEksporTab("laporan");
            setCetakEksporModalOpen(true);
          }}
          onRefreshClass={fetchClassDetail}
        />
      )}

      {/* ===== MODAL: Papan Pengumuman Kelas Singkat ===== */}
      {announcementModalOpen && (
        <div
          onClick={() => !savingAnnouncement && setAnnouncementModalOpen(false)}
          style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.6)", backdropFilter: "blur(4px)", zIndex: 1300, display: "flex", alignItems: "center", justifyContent: "center", padding: "14px" }}
          className="animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-card"
            style={{ width: "100%", maxWidth: "520px", padding: "20px", display: "flex", flexDirection: "column", gap: "12px", backgroundColor: "var(--bg-primary)" }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "10px" }}>
              <div>
                <h3 style={{ margin: 0, fontSize: "1.1rem", fontWeight: "800", color: "var(--primary)" }}>
                  📢 Papan Pengumuman Kelas
                </h3>
                <p style={{ margin: "3px 0 0 0", fontSize: "0.76rem", color: "var(--text-secondary)", lineHeight: 1.4 }}>
                  Pesan singkat ini otomatis tampil di Portal Siswa &amp; Kartu Pantau Orang Tua untuk kelas <strong>{kelas?.nama}</strong>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !savingAnnouncement && setAnnouncementModalOpen(false)}
                aria-label="Tutup modal pengumuman"
                style={{ background: "none", border: "none", fontSize: "1.2rem", cursor: "pointer", color: "var(--text-muted)" }}
              >
                ✕
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <label htmlFor="class-announcement-text" style={{ fontSize: "0.76rem", fontWeight: "700", color: "var(--text-secondary)" }}>
                  Isi Pengumuman:
                </label>
                <span style={{ fontSize: "0.7rem", color: "var(--text-muted)", fontFamily: "monospace" }}>
                  {announcementDraft.length}/400
                </span>
              </div>
              <textarea
                id="class-announcement-text"
                rows={4}
                maxLength={400}
                value={announcementDraft}
                onChange={(e) => setAnnouncementDraft(e.target.value)}
                disabled={savingAnnouncement || Boolean(kelas?.archived) || isLocked}
                placeholder="Contoh: Batas pengumpulan tugas susulan sampai hari Jumat pukul 14.00 di ruang guru."
                className="form-input"
                style={{ width: "100%", fontSize: "0.85rem", resize: "vertical", lineHeight: 1.5 }}
              />
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <span style={{ fontSize: "0.72rem", fontWeight: "700", color: "var(--text-muted)" }}>
                Template Cepat:
              </span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                {[
                  "Batas pengumpulan tugas susulan sampai hari Jumat pukul 14.00.",
                  "Remedial akan dilaksanakan pada pertemuan jam pelajaran berikutnya.",
                  "Nilai akhir telah ditampilkan. Silakan cek rincian dan ajukan klarifikasi bila ada kendala.",
                ].map((tpl) => (
                  <button
                    key={tpl}
                    type="button"
                    disabled={savingAnnouncement}
                    onClick={() => setAnnouncementDraft(tpl)}
                    style={{
                      textAlign: "left",
                      fontSize: "0.7rem",
                      padding: "4px 9px",
                      borderRadius: "8px",
                      border: "1px solid var(--border-color)",
                      backgroundColor: "var(--bg-secondary)",
                      color: "var(--text-secondary)",
                      cursor: "pointer",
                    }}
                  >
                    + {tpl}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap", borderTop: "1px solid var(--border-color)", paddingTop: "12px", marginTop: "4px" }}>
              <div>
                {kelas?.skemaPenilaian?.pengumumanKelas?.teks && (
                  <button
                    type="button"
                    disabled={savingAnnouncement || Boolean(kelas?.archived) || isLocked}
                    onClick={() => handleSaveAnnouncement("")}
                    className="btn btn-secondary"
                    style={{ padding: "7px 12px", fontSize: "0.78rem", color: "#dc2626", borderColor: "rgba(239,68,68,0.3)" }}
                  >
                    🗑️ Hapus Pengumuman
                  </button>
                )}
              </div>
              <div style={{ display: "flex", gap: "8px" }}>
                <button
                  type="button"
                  disabled={savingAnnouncement}
                  onClick={() => setAnnouncementModalOpen(false)}
                  className="btn btn-secondary"
                  style={{ padding: "7px 14px", fontSize: "0.82rem" }}
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={savingAnnouncement || Boolean(kelas?.archived) || isLocked}
                  onClick={() => handleSaveAnnouncement(announcementDraft)}
                  className="btn btn-primary"
                  style={{ padding: "7px 16px", fontSize: "0.82rem", fontWeight: "700" }}
                >
                  {savingAnnouncement ? "Menyimpan..." : "💾 Simpan Pengumuman"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {photoManagerOpen && (
        <StudentPhotoManagerModal
          isOpen={photoManagerOpen}
          onClose={() => setPhotoManagerOpen(false)}
          kelas={kelas}
          isLocked={isLocked}
          onStudentsUpdated={(nextStudents) =>
            setKelas((prev) => (prev ? { ...prev, siswa: nextStudents } : prev))
          }
          onSkemaUpdated={(nextSkema) =>
            setKelas((prev) => (prev ? { ...prev, skemaPenilaian: nextSkema } : prev))
          }
        />
      )}

      {/* PORTRAIT KHS / RAPOR BAYANGAN PRINT-ONLY VIEW */}
      <StudentKhsPrintView
        student={selectedPrintStudent}
        kelas={kelas}
        guruProfile={guruProfile}
        getStudentAttendancePercentage={getStudentAttendancePercentage}
      />

      {/* ============= MODAL PRATINJAU CETAK LAPORAN ============= */}
      {isPreviewOpen && (
        <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.6)", backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1300, padding: "16px" }} className="animate-fade-in">
          <div className="glass-card" style={{ width: "95%", maxWidth: "1050px", height: "90vh", display: "flex", flexDirection: "column", gap: "16px", padding: "24px", backgroundColor: "var(--bg-primary)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid var(--border-color)", paddingBottom: "12px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span style={{ fontSize: "1.4rem" }}>🖨️</span>
                <h3 style={{ fontSize: "1.15rem", fontWeight: "800", color: "var(--primary)", margin: 0 }}>Pratinjau Cetak Laporan - {kelas.nama}</h3>
              </div>
              <div style={{ display: "flex", gap: "8px" }}>
                <button 
                  onClick={() => {
                    if (iframeRef.current) {
                      iframeRef.current.contentWindow.print();
                    }
                  }} 
                  className="btn btn-primary"
                  style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.85rem", padding: "6px 16px" }}
                >
                  🖨️ Cetak PDF
                </button>
                <button 
                  onClick={() => setIsPreviewOpen(false)} 
                  className="btn btn-secondary"
                  style={{ fontSize: "0.85rem", padding: "6px 16px" }}
                >
                  Tutup
                </button>
              </div>
            </div>
            
            <div style={{ flex: 1, position: "relative", width: "100%", borderRadius: "var(--radius-sm)", overflow: "hidden", border: "1px solid var(--border-color)", backgroundColor: "#ffffff" }}>
              <iframe
                ref={iframeRef}
                src={`/guru/laporan?kelasId=${kelas.id}&popup=true`}
                style={{ width: "100%", height: "100%", border: "none" }}
                title="Pratinjau Cetak"
              />
            </div>
          </div>
        </div>
      )}

      {/* ============= MODAL REMEDIAL, PENGAYAAN & BONUS ============= */}
      {remedialRulesModalOpen && (
        <RemedialRulesModal
          isOpen={remedialRulesModalOpen}
          onClose={() => setRemedialRulesModalOpen(false)}
          skemaPenilaian={kelas?.skemaPenilaian || {}}
          isDisabled={!!kelas?.archived || isLocked}
          existingRemedialCount={existingRemedialCount}
          onResetAll={handleResetAllRemedial}
          onSave={handleUpdateRemedialSchema}
        />
      )}

      <RemedialModal
        isOpen={remedialModalOpen}
        onClose={() => setRemedialModalOpen(false)}
        kolom={selectedRemedialKolom}
        siswaList={kelas?.siswa || []}
        skemaPenilaian={kelas?.skemaPenilaian || {}}
        onSave={handleSaveRemedial}
      />

      {/* ============= MODAL CATATAN NILAI SISWA ============= */}
      <GradeNoteModal
        key={gradeNoteModal ? `${gradeNoteModal.student.nisn}-${gradeNoteModal.col.id}` : "none"}
        isOpen={!!gradeNoteModal}
        onClose={() => setGradeNoteModal(null)}
        student={gradeNoteModal?.student}
        col={gradeNoteModal?.col}
        initialNote={gradeNoteModal?.note || ""}
        onSave={handleSaveGradeNote}
      />

      {/* Floating 1-Click Star Notification Toast */}
      {starToast && (
        <div style={{
          position: "fixed",
          bottom: "28px",
          right: "28px",
          backgroundColor: "#0f172a",
          color: "#f59e0b",
          padding: "12px 20px",
          borderRadius: "12px",
          boxShadow: "0 20px 25px -5px rgba(0,0,0,0.3)",
          border: "1px solid #f59e0b",
          fontWeight: "700",
          fontSize: "0.9rem",
          zIndex: 99999,
          display: "flex",
          alignItems: "center",
          gap: "8px"
        }}>
          ✨ {starToast}
        </div>
      )}

      {bankRombelModalOpen && (
        <div className="modal-overlay animate-fade-in" style={{
          position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: "rgba(0,0,0,0.5)", zIndex: 99999,
          display: "flex", justifyContent: "center", alignItems: "center"
        }}>
          <div style={{
            background: "var(--bg-primary)", padding: "24px",
            borderRadius: "16px", maxWidth: "450px", width: "95%"
          }}>
            <h3 style={{ marginTop: 0, color: "var(--primary)" }}>Pilih Rombel Tujuan</h3>
            <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", marginBottom: "16px" }}>
              Silakan pilih Rombel dari Bank Data yang ingin Anda gunakan sebagai referensi sinkronisasi kelas ini.
            </p>
            <div style={{ marginBottom: "20px" }}>
              <label style={{ display: "block", marginBottom: "8px", fontSize: "0.85rem", fontWeight: "600" }}>Pilih Rombel:</label>
              <select 
                value={selectedBankRombel} 
                onChange={e => setSelectedBankRombel(e.target.value)}
                style={{
                  width: "100%", padding: "10px", borderRadius: "8px",
                  border: "1px solid var(--border-color)", backgroundColor: "var(--bg-secondary)",
                  color: "var(--text-primary)"
                }}
              >
                {bankAvailableRombels.length === 0 && <option value="">Tidak ada rombel tersedia</option>}
                {bankAvailableRombels.map(r => (
                  <option key={`${r.tahun}|${r.tingkatan}|${r.rombel}`} value={`${r.tahun}|${r.tingkatan}|${r.rombel}`}>
                    {r.rombel}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "12px" }}>
              <button 
                className="btn btn-secondary" 
                onClick={() => setBankRombelModalOpen(false)}
              >
                Batal
              </button>
              <button 
                className="btn btn-primary" 
                onClick={handleSyncBankData}
                disabled={isSyncingBankData || !selectedBankRombel}
              >
                {isSyncingBankData ? "Memuat..." : "Tampilkan Pratinjau"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showSyncModal && syncPreviewData && (
        <SyncBankDataModal
          syncPreviewData={syncPreviewData}
          syncSelectedAdded={syncSelectedAdded}
          setSyncSelectedAdded={setSyncSelectedAdded}
          syncSelectedUpdated={syncSelectedUpdated}
          setSyncSelectedUpdated={setSyncSelectedUpdated}
          syncSelectedRemoved={syncSelectedRemoved}
          setSyncSelectedRemoved={setSyncSelectedRemoved}
          handleSeparateStudent={handleSeparateStudent}
          handleManualMerge={handleManualMerge}
          triggerConfirm={triggerConfirm}
          handleCommitSyncBankData={handleCommitSyncBankData}
          isSyncingBankData={isSyncingBankData}
          onClose={() => { setShowSyncModal(false); setSyncPreviewData(null); }}
        />
      )}

      {/* Dropdown Aksi Siswa (Fixed Overlay) */}
      {studentActionModal && studentActionModal.student && (
        <>
          <div onClick={() => setStudentActionModal(null)} style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, zIndex: 1040 }}></div>
          <div 
            className="animate-fade-in glass-card"
            style={{ 
              position: "fixed", 
              top: Math.max(12, Math.min(studentActionModal.y + 8, typeof window !== 'undefined' ? window.innerHeight - 320 : studentActionModal.y + 8)), 
              left: typeof window !== 'undefined' ? Math.max(12, Math.min(studentActionModal.x - 220, window.innerWidth - 236)) : Math.max(12, studentActionModal.x - 220), 
              zIndex: 1050, 
              backgroundColor: "var(--bg-primary)", 
              borderRadius: "var(--radius-md)", 
              boxShadow: "var(--shadow-xl)", 
              border: "1px solid var(--border-color)",
              minWidth: "220px",
              display: "flex", 
              flexDirection: "column",
              overflow: "hidden",
              padding: 0
            }}
          >
            <div className="modal-header" style={{ padding: "12px 16px", borderBottom: "1px solid var(--border-color)", display: "flex", justifyContent: "space-between", alignItems: "center", backgroundColor: "var(--bg-tertiary)" }}>
              <h3 style={{ margin: 0, fontSize: "0.95rem" }}>Aksi: {maskName(studentActionModal.student.nama)}</h3>
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div 
                onClick={() => { 
                  const s = studentActionModal.student;
                  setStudentActionModal(null); 
                  handleOpenFocusStudent(s); 
                }}
                style={{ padding: "10px 16px", cursor: "pointer", fontSize: "0.85rem", fontWeight: "600", display: "flex", alignItems: "center", gap: "10px", borderBottom: "1px solid var(--border-color)", color: "var(--primary)" }}
                onMouseOver={e => e.currentTarget.style.backgroundColor = "var(--bg-secondary)"}
                onMouseOut={e => e.currentTarget.style.backgroundColor = "transparent"}
              >
                <span style={{ display: "flex", alignItems: "center" }}>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>
                </span>
                Mode Fokus Siswa
                <span style={{ marginLeft: "auto", fontSize: "0.68rem", backgroundColor: "rgba(59, 130, 246, 0.15)", color: "var(--primary)", padding: "2px 6px", borderRadius: "10px", fontWeight: "700" }}>FOKUS</span>
              </div>
              <div 
                onClick={() => { setStudentActionModal(null); handleOpenHistory(studentActionModal.student); }}
                style={{ padding: "10px 16px", cursor: "pointer", fontSize: "0.85rem", fontWeight: "600", display: "flex", alignItems: "center", gap: "10px", borderBottom: "1px solid var(--border-color)", opacity: (studentActionModal.student.nilai && studentActionModal.student.nilai._login_history && studentActionModal.student.nilai._login_history.length > 0) ? 1 : 0.6 }}
                onMouseOver={e => e.currentTarget.style.backgroundColor = "var(--bg-secondary)"}
                onMouseOut={e => e.currentTarget.style.backgroundColor = "transparent"}
              >
                <span>👁️</span> Riwayat Akses
                {studentActionModal.student.nilai && studentActionModal.student.nilai._login_history && studentActionModal.student.nilai._login_history.length > 0 && (
                  <span style={{ width: "8px", height: "8px", backgroundColor: "var(--success)", borderRadius: "50%", marginLeft: "auto" }} title="Sudah pernah melihat nilai"></span>
                )}
              </div>
              <div 
                onClick={() => { setStudentActionModal(null); handlePrintStudentKHS(studentActionModal.student); }}
                style={{ padding: "10px 16px", cursor: "pointer", fontSize: "0.85rem", fontWeight: "600", display: "flex", alignItems: "center", gap: "10px", borderBottom: "1px solid var(--border-color)" }}
                onMouseOver={e => e.currentTarget.style.backgroundColor = "var(--bg-secondary)"}
                onMouseOut={e => e.currentTarget.style.backgroundColor = "transparent"}
              >
                <span>🖨️</span> Cetak KHS PDF
              </div>
              <div 
                onClick={() => { 
                  if(!kelas.archived && !isLocked) {
                    setStudentActionModal(null); handleOpenEditSiswa(studentActionModal.student);
                  }
                }}
                style={{ padding: "10px 16px", cursor: (kelas.archived || isLocked) ? "not-allowed" : "pointer", fontSize: "0.85rem", fontWeight: "600", display: "flex", alignItems: "center", gap: "10px", borderBottom: "1px solid var(--border-color)", opacity: (kelas.archived || isLocked) ? 0.5 : 1 }}
                onMouseOver={e => { if(!kelas.archived && !isLocked) e.currentTarget.style.backgroundColor = "var(--bg-secondary)"; }}
                onMouseOut={e => e.currentTarget.style.backgroundColor = "transparent"}
              >
                <span>✏️</span> Edit Profil Siswa
              </div>
              {studentActionModal.student.nilai?._katrol !== undefined && studentActionModal.student.nilai?._katrol !== null && studentActionModal.student.nilai?._katrol !== "" && Number(studentActionModal.student.nilai?._katrol) !== 0 && (
                <div 
                  onClick={() => {
                    const st = studentActionModal.student;
                    setStudentActionModal(null);
                    if (handleLockedAction()) return;
                    triggerConfirm(`Kembalikan nilai ${maskName(st.nama)} ke nilai asli/murni (hapus nilai katrol ${Number(st.nilai._katrol) > 0 ? `+${st.nilai._katrol}` : st.nilai._katrol})?`, async () => {
                      try {
                        const res = await fetch(`/api/kelas/${classId}/siswa/${st.nisn}`, {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ nilai: { _katrol: null } }),
                        });
                        if (!res.ok) throw new Error("Gagal mengembalikan nilai.");
                        await fetchClassDetail();
                      } catch (err) {
                        await alertAsync(err.message || "Gagal mengembalikan nilai.");
                        return false;
                      }
                    }, { confirmText: "Ya, Kembalikan ke Asli", loadingText: "Mengembalikan nilai...", successText: "Nilai siswa berhasil dikembalikan ke nilai asli.", isDanger: true });
                  }}
                  style={{ padding: "10px 16px", cursor: (kelas.archived || isLocked) ? "not-allowed" : "pointer", fontSize: "0.85rem", fontWeight: "600", display: "flex", alignItems: "center", gap: "10px", borderBottom: "1px solid var(--border-color)", color: "var(--danger)", opacity: (kelas.archived || isLocked) ? 0.5 : 1 }}
                  onMouseOver={e => { if(!kelas.archived && !isLocked) e.currentTarget.style.backgroundColor = "rgba(239, 68, 68, 0.08)"; }}
                  onMouseOut={e => e.currentTarget.style.backgroundColor = "transparent"}
                >
                  <span>↩️</span> Reset Katrol ke Nilai Asli
                </div>
              )}
              {studentActionModal.student.nilai?._pin_config?.pinHash && (
                <div
                  onClick={() => {
                    const st = studentActionModal.student;
                    setStudentActionModal(null);
                    if (handleLockedAction()) return;
                    triggerConfirm(`Reset PIN pengaman portal untuk ${maskName(st.nama)} (NISN: ${maskNisn(st.nisn)})? Siswa dapat masuk kembali dengan NISN + Tanggal Lahir dan membuat PIN baru.`, async () => {
                      try {
                        const res = await fetch(`/api/kelas/${classId}/siswa/${st.nisn}`, {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ resetPin: true }),
                        });
                        if (!res.ok) throw new Error("Gagal mereset PIN siswa.");
                        await fetchClassDetail();
                      } catch (err) {
                        await alertAsync(err.message || "Gagal mereset PIN siswa.");
                        return false;
                      }
                    }, { confirmText: "Ya, Reset PIN", loadingText: "Mereset PIN...", successText: "PIN pengaman portal siswa berhasil direset!", isDanger: true });
                  }}
                  style={{ padding: "10px 16px", cursor: (kelas.archived || isLocked) ? "not-allowed" : "pointer", fontSize: "0.85rem", fontWeight: "600", display: "flex", alignItems: "center", gap: "10px", borderBottom: "1px solid var(--border-color)", color: "#d97706", opacity: (kelas.archived || isLocked) ? 0.5 : 1 }}
                  onMouseOver={e => { if(!kelas.archived && !isLocked) e.currentTarget.style.backgroundColor = "rgba(245, 158, 11, 0.08)"; }}
                  onMouseOut={e => e.currentTarget.style.backgroundColor = "transparent"}
                >
                  <span>🔓</span> Reset PIN Portal Siswa
                </div>
              )}
              <div 
                onClick={() => { 
                  setStudentActionModal(null);
                  setCatatanSiswaTerpilih(studentActionModal.student);
                  setCatatanDraft(prev => ({
                    ...prev,
                    [studentActionModal.student.nisn]: studentActionModal.student.catatan || ""
                  }));
                }}
                style={{ padding: "10px 16px", cursor: "pointer", fontSize: "0.85rem", fontWeight: "600", display: "flex", alignItems: "center", gap: "10px", borderBottom: "1px solid var(--border-color)", background: studentActionModal.student.catatan ? "rgba(245, 158, 11, 0.05)" : "transparent" }}
                onMouseOver={e => e.currentTarget.style.backgroundColor = "var(--bg-secondary)"}
                onMouseOut={e => e.currentTarget.style.backgroundColor = studentActionModal.student.catatan ? "rgba(245, 158, 11, 0.05)" : "transparent"}
              >
                <span>📝</span> Catatan Guru
                {studentActionModal.student.catatan && (
                  <span style={{ width: "8px", height: "8px", backgroundColor: "#f59e0b", borderRadius: "50%", marginLeft: "auto" }} title="Ada Catatan"></span>
                )}
              </div>
              <div 
                onClick={() => { 
                  if(!kelas.archived && !isLocked) {
                    setStudentActionModal(null); handleDeleteSiswa(studentActionModal.student.nisn, studentActionModal.student.nama);
                  }
                }}
                style={{ padding: "10px 16px", cursor: (kelas.archived || isLocked) ? "not-allowed" : "pointer", fontSize: "0.85rem", fontWeight: "600", color: "var(--danger)", display: "flex", alignItems: "center", gap: "10px", opacity: (kelas.archived || isLocked) ? 0.5 : 1 }}
                onMouseOver={e => { if(!kelas.archived && !isLocked) e.currentTarget.style.backgroundColor = "rgba(239, 68, 68, 0.05)"; }}
                onMouseOut={e => e.currentTarget.style.backgroundColor = "transparent"}
              >
                <span>🗑️</span> Hapus Siswa
              </div>
            </div>
          </div>
        </>
      )}

      {/* Modal Quick Add Column (Shortcut) */}
      {quickAddModalOpen && (
        <Modal
          isOpen={true}
          onClose={() => setQuickAddModalOpen(false)}
          title="Tambah Komponen Penilaian"
        >
          <div style={{ display: "flex", flexDirection: "column", gap: "16px", paddingTop: "8px", paddingBottom: "16px", paddingRight: "8px", maxHeight: "70vh", overflowY: "auto" }}>
            <div className="form-group">
              <label>Nama Komponen <span style={{ color: "var(--danger)" }}>*</span></label>
              <input
                type="text"
                className="form-input"
                placeholder="Misal: Tugas, Ulangan Harian, UTS..."
                value={quickAddData.nama}
                onChange={(e) => setQuickAddData({ ...quickAddData, nama: e.target.value })}
                autoFocus
              />
            </div>
            
            <div className="form-group">
              <label>Bobot Komponen (%) <span style={{ color: "var(--danger)" }}>*</span></label>
              <input
                type="number"
                className="form-input"
                placeholder="Misal: 20"
                min="0"
                max="100"
                value={quickAddData.bobot || ""}
                onChange={(e) => setQuickAddData({ ...quickAddData, bobot: parseInt(e.target.value) || 0 })}
              />
              <p style={{ fontSize: "0.75rem", color: "var(--text-muted)", margin: "4px 0 0 0" }}>
                Total bobot saat ini: <strong>{kelas.kolomNilai.reduce((acc, col) => acc + (Number(col.bobot) || 0), 0)}%</strong>
              </p>
            </div>

            <div className="form-group" style={{ marginTop: "8px" }}>
              <label style={{ marginBottom: "6px", display: "block", fontWeight: "600" }}>Tipe Komponen <span style={{ color: "var(--danger)" }}>*</span></label>
              <select
                className="form-input"
                value={quickAddData.isGroup ? "kelompok" : quickAddData.isPresensi ? "presensi" : "tunggal"}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === "tunggal") setQuickAddData({...quickAddData, isGroup: false, isPresensi: false});
                  else if (val === "kelompok") setQuickAddData({...quickAddData, isGroup: true, isPresensi: false});
                  else if (val === "presensi") setQuickAddData({...quickAddData, isGroup: false, isPresensi: true});
                }}
              >
                <option value="tunggal">Nilai Tunggal (Satu tugas atau ujian)</option>
                <option value="kelompok">Kelompok (Wadah untuk beberapa anak kolom)</option>
                <option value="presensi" disabled={!quickAddData.isPresensi && kelas.kolomNilai.some(c => c.isPresensi)}>
                  Integrasi Presensi {(!quickAddData.isPresensi && kelas.kolomNilai.some(c => c.isPresensi)) ? "(Sudah Digunakan)" : "(Otomatis dari kehadiran)"}
                </option>
              </select>
            </div>

            {quickAddData.isGroup && (
              <div className="animate-fade-in" style={{ padding: "16px", backgroundColor: "var(--bg-tertiary)", borderRadius: "8px", border: "1px dashed var(--border-color)", display: "flex", flexDirection: "column", gap: "12px", marginTop: "4px" }}>
                <div className="form-group">
                  <label style={{ fontSize: "0.85rem" }}>Jumlah Anak Kolom (Awal)</label>
                  <input
                    type="number"
                    className="form-input"
                    min="1"
                    max="10"
                    value={quickAddData.subCount}
                    onChange={(e) => {
                      const newCount = parseInt(e.target.value) || 1;
                      let newSub = [...(quickAddData.subKolom || [])];
                      if (newCount > newSub.length) {
                        for(let i = newSub.length; i < newCount; i++) {
                          newSub.push({ id: `temp_${Date.now()}_${i}`, nama: `${quickAddData.nama || 'Komponen'} ${i+1}`, bobot: 0 });
                        }
                      } else if (newCount < newSub.length) {
                        newSub = newSub.slice(0, newCount);
                      }
                      
                      if (quickAddData.hitungMetode === 'persentase' && newCount > 0) {
                        const base = Math.floor(100 / newCount);
                        let sisa = 100;
                        newSub = newSub.map((sub, i) => {
                          let b = base;
                          if (i === newCount - 1) b = sisa;
                          else sisa -= base;
                          return { ...sub, bobot: b };
                        });
                      }

                      setQuickAddData({ ...quickAddData, subCount: newCount, subKolom: newSub });
                    }}
                  />
                </div>
                <div className="form-group">
                  <label style={{ fontSize: "0.85rem" }}>Metode Hitung Sub-kolom</label>
                  <select
                    className="form-input"
                    value={quickAddData.hitungMetode}
                    onChange={(e) => {
                      const mode = e.target.value;
                      let newSub = [...(quickAddData.subKolom || [])];
                      if (mode === 'persentase' && newSub.length > 0) {
                        const base = Math.floor(100 / newSub.length);
                        let sisa = 100;
                        newSub = newSub.map((sub, i) => {
                          let b = base;
                          if (i === newSub.length - 1) b = sisa;
                          else sisa -= base;
                          return { ...sub, bobot: b };
                        });
                      }
                      setQuickAddData({ ...quickAddData, hitungMetode: mode, subKolom: newSub });
                    }}
                  >
                    <option value="rata-rata">Rata-rata Otomatis (Bagi rata otomatis)</option>
                    <option value="persentase">Persentase (Setiap sub-kolom punya bobot spesifik)</option>
                  </select>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "4px" }}>
                  <label style={{ fontSize: "0.85rem", fontWeight: "600" }}>Daftar Anak Kolom</label>
                  {quickAddData.subKolom.map((sub, idx) => (
                    <div key={sub.id} style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <input
                        type="text"
                        className="form-input"
                        style={{ flex: 1, padding: "6px 8px", fontSize: "0.85rem" }}
                        value={sub.nama}
                        placeholder={`Nama anak kolom ${idx + 1}`}
                        onChange={(e) => {
                          const newSubCols = [...quickAddData.subKolom];
                          newSubCols[idx].nama = e.target.value;
                          setQuickAddData({ ...quickAddData, subKolom: newSubCols });
                        }}
                      />
                      {quickAddData.hitungMetode === 'persentase' && (
                        <>
                          <input
                            type="number"
                            className="form-input"
                            style={{ width: "70px", padding: "6px 8px", fontSize: "0.85rem" }}
                            value={sub.bobot !== undefined ? sub.bobot : ""}
                            onChange={(e) => {
                              const newSubCols = [...quickAddData.subKolom];
                              newSubCols[idx].bobot = parseInt(e.target.value) || 0;
                              setQuickAddData({ ...quickAddData, subKolom: newSubCols });
                            }}
                          />
                          <span style={{ fontSize: "0.85rem" }}>%</span>
                        </>
                      )}
                    </div>
                  ))}
                  {quickAddData.hitungMetode === 'persentase' && (
                    <p style={{ fontSize: "0.75rem", color: "var(--text-muted)", margin: 0 }}>
                      {(() => {
                        const sum = quickAddData.subKolom.reduce((acc, sub) => acc + (Number(sub.bobot) || 0), 0);
                        return <span style={{ color: sum !== 100 ? "var(--danger)" : "var(--success)" }}>Total bobot anak: {sum}% {sum !== 100 ? "(Harus 100!)" : "✅"}</span>;
                      })()}
                    </p>
                  )}
                </div>
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "12px", marginTop: "10px" }}>
              <button 
                className="btn btn-secondary" 
                onClick={() => setQuickAddModalOpen(false)}
              >
                Batal
              </button>
              <button 
                className="btn btn-primary"
                onClick={async () => {
                  if (!quickAddData.nama.trim()) return await alertAsync("Nama komponen wajib diisi!");
                  if (quickAddData.bobot < 0 || quickAddData.bobot > 100) return await alertAsync("Bobot harus antara 0-100!");
                  
                  const currentTotal = kelas.kolomNilai.reduce((acc, col) => acc + (Number(col.bobot) || 0), 0);
                  if (currentTotal + quickAddData.bobot > 100) {
                    return await alertAsync(`Total bobot akan melebihi 100% (sekarang ${currentTotal}%, tambah ${quickAddData.bobot}% = ${currentTotal + quickAddData.bobot}%). Silakan sesuaikan.`);
                  }

                  const newId = Date.now().toString();
                  const newKolom = {
                    id: newId,
                    nama: quickAddData.nama.trim(),
                    bobot: quickAddData.bobot,
                    isGroup: quickAddData.isGroup,
                    isPresensi: !quickAddData.isGroup ? quickAddData.isPresensi : false,
                    hitungMetode: quickAddData.isGroup ? quickAddData.hitungMetode : 'rata-rata',
                    subKolom: []
                  };

                  if (quickAddData.isGroup) {
                    if (quickAddData.hitungMetode === 'persentase') {
                      const subSum = quickAddData.subKolom.reduce((acc, sub) => acc + (Number(sub.bobot) || 0), 0);
                      if (subSum !== 100) {
                        return await alertAsync(`Total bobot anak kolom harus tepat 100%. Saat ini ${subSum}%.`);
                      }
                    }
                    newKolom.subKolom = quickAddData.subKolom.map((sub, i) => ({
                      id: `${newId}_sub_${i+1}`,
                      nama: sub.nama || `${newKolom.nama} ${i+1}`,
                      ...(quickAddData.hitungMetode === 'persentase' ? { bobot: Number(sub.bobot) || 0 } : {})
                    }));
                  }

                  const updatedKolomNilai = [...kelas.kolomNilai, newKolom];
                  
                  // Update UI first
                  setKelas({ ...kelas, kolomNilai: updatedKolomNilai });
                  setQuickAddModalOpen(false);
                  
                  try {
                    await fetch(`/api/kelas/${kelas.id}/kolom`, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ 
                        kolomNilai: updatedKolomNilai, 
                        skemaPenilaian: kelas.skemaPenilaian 
                      })
                    });
                  } catch {
                    await alertAsync("Terjadi kesalahan saat menyimpan data ke server.");
                  }
                }}
              >
                Simpan Komponen
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal Quick Edit Column (Shortcut) */}
      {quickEditModalOpen && quickEditData && (
        <Modal
          isOpen={true}
          onClose={() => { setQuickEditModalOpen(false); setQuickEditData(null); }}
          title={`Edit Komponen: ${quickEditData.nama}`}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: "16px", paddingTop: "8px", paddingBottom: "16px", paddingRight: "8px", maxHeight: "70vh", overflowY: "auto" }}>
            <div className="form-group">
              <label>Nama Komponen <span style={{ color: "var(--danger)" }}>*</span></label>
              <input
                type="text"
                className="form-input"
                value={quickEditData.nama}
                onChange={(e) => setQuickEditData({ ...quickEditData, nama: e.target.value })}
              />
            </div>
            
            <div className="form-group">
              <label>Bobot Komponen (%) <span style={{ color: "var(--danger)" }}>*</span></label>
              <input
                type="number"
                className="form-input"
                min="0"
                max="100"
                value={quickEditData.bobot !== undefined ? quickEditData.bobot : ""}
                onChange={(e) => setQuickEditData({ ...quickEditData, bobot: parseInt(e.target.value) || 0 })}
              />
              <p style={{ fontSize: "0.75rem", color: "var(--text-muted)", margin: "4px 0 0 0" }}>
                {(() => {
                  const currentOtherTotal = kelas.kolomNilai.filter(c => c.id !== quickEditData.id).reduce((acc, col) => acc + (Number(col.bobot) || 0), 0);
                  const newTotal = currentOtherTotal + (Number(quickEditData.bobot) || 0);
                  return <>Total bobot jika disimpan: <strong style={{ color: newTotal > 100 ? "var(--danger)" : "inherit" }}>{newTotal}%</strong> (Komponen lain: {currentOtherTotal}%)</>;
                })()}
              </p>
            </div>

            {quickEditData.isGroup ? (
              <div className="form-group animate-fade-in" style={{ paddingLeft: "24px", borderLeft: "2px solid var(--border-color)", marginTop: "12px", display: "flex", flexDirection: "column", gap: "12px" }}>
                <label>Metode Hitung Sub-kolom</label>
                <select
                  className="form-input"
                  value={quickEditData.hitungMetode || 'rata-rata'}
                  onChange={(e) => {
                    const mode = e.target.value;
                    const newData = { ...quickEditData, hitungMetode: mode };
                    if (mode === 'persentase') {
                      const count = newData.subKolom.length;
                      if (count > 0) {
                        const base = Math.floor(100 / count);
                        let sisa = 100;
                        newData.subKolom = newData.subKolom.map((sub, i) => {
                          let b = base;
                          if (i === count - 1) b = sisa;
                          else sisa -= base;
                          return { ...sub, bobot: b };
                        });
                      }
                    }
                    setQuickEditData(newData);
                  }}
                >
                  <option value="rata-rata">Rata-rata Otomatis (Bagi rata otomatis)</option>
                  <option value="persentase">Persentase (Setiap sub-kolom punya bobot spesifik)</option>
                </select>

                {quickEditData.hitungMetode === 'persentase' && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "8px" }}>
                    <label style={{ fontSize: "0.85rem", fontWeight: "600" }}>Distribusi Bobot Anak Kolom (Total = 100%)</label>
                    {quickEditData.subKolom.map((sub, idx) => (
                      <div key={sub.id} style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <span style={{ fontSize: "0.85rem", flex: 1 }}>{sub.nama}</span>
                        <input
                          type="number"
                          className="form-input"
                          style={{ width: "80px", padding: "4px 8px" }}
                          value={sub.bobot !== undefined ? sub.bobot : ""}
                          onChange={(e) => {
                            const newSubCols = [...quickEditData.subKolom];
                            newSubCols[idx].bobot = parseInt(e.target.value) || 0;
                            setQuickEditData({ ...quickEditData, subKolom: newSubCols });
                          }}
                        />
                        <span style={{ fontSize: "0.85rem" }}>%</span>
                      </div>
                    ))}
                    <p style={{ fontSize: "0.75rem", color: "var(--text-muted)", margin: 0 }}>
                      {(() => {
                        const sum = quickEditData.subKolom.reduce((acc, sub) => acc + (Number(sub.bobot) || 0), 0);
                        return <span style={{ color: sum !== 100 ? "var(--danger)" : "var(--success)" }}>Total saat ini: {sum}% {sum !== 100 ? "(Belum pas 100!)" : "✅"}</span>;
                      })()}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="animate-fade-in" style={{ paddingLeft: "24px", borderLeft: "2px solid var(--border-color)", marginTop: "12px" }}>
                <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer", fontSize: "0.9rem", fontWeight: "600", color: "var(--text-primary)" }}>
                  <input
                    type="checkbox"
                    checked={quickEditData.isPresensi || false}
                    onChange={(e) => setQuickEditData({ ...quickEditData, isPresensi: e.target.checked })}
                    style={{ width: "16px", height: "16px", accentColor: "var(--primary)" }}
                    disabled={!quickEditData.isPresensi && kelas.kolomNilai.some(c => c.isPresensi && c.id !== quickEditData.id)}
                  />
                  Gunakan untuk Nilai Presensi
                </label>
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "12px", marginTop: "10px" }}>
              <button 
                className="btn btn-secondary" 
                onClick={() => { setQuickEditModalOpen(false); setQuickEditData(null); }}
              >
                Batal
              </button>
              <button 
                className="btn btn-primary"
                onClick={async () => {
                  if (!quickEditData.nama.trim()) return await alertAsync("Nama komponen wajib diisi!");
                  if (quickEditData.bobot < 0 || quickEditData.bobot > 100) return await alertAsync("Bobot harus antara 0-100!");
                  
                  const currentOtherTotal = kelas.kolomNilai.filter(c => c.id !== quickEditData.id).reduce((acc, col) => acc + (Number(col.bobot) || 0), 0);
                  if (currentOtherTotal + quickEditData.bobot > 100) {
                    return await alertAsync(`Total bobot akan melebihi 100% (sekarang ${currentOtherTotal}%, tambah ${quickEditData.bobot}% = ${currentOtherTotal + quickEditData.bobot}%). Silakan sesuaikan.`);
                  }

                  if (quickEditData.isGroup && quickEditData.hitungMetode === 'persentase') {
                    const subSum = quickEditData.subKolom.reduce((acc, sub) => acc + (Number(sub.bobot) || 0), 0);
                    if (subSum !== 100) {
                      return await alertAsync(`Total bobot anak kolom harus tepat 100%. Saat ini ${subSum}%.`);
                    }
                  }

                  const updatedKolomNilai = kelas.kolomNilai.map(c => c.id === quickEditData.id ? quickEditData : c);
                  
                  setKelas({ ...kelas, kolomNilai: updatedKolomNilai });
                  setQuickEditModalOpen(false);
                  setQuickEditData(null);
                  
                  try {
                    await fetch(`/api/kelas/${kelas.id}/kolom`, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ 
                        kolomNilai: updatedKolomNilai, 
                        skemaPenilaian: kelas.skemaPenilaian 
                      })
                    });
                  } catch {
                    await alertAsync("Terjadi kesalahan saat menyimpan data ke server.");
                  }
                }}
              >
                Simpan Perubahan
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal Mode Fokus */}
      {focusColumn && (
        <Modal 
          isOpen={true} 
          onClose={() => { setFocusColumn(null); setFocusColumnSettingsOpen(false); }} 
          title={`Mode Fokus: ${focusColumn.nama}`}
        >
          <div style={{ padding: 0 }}>
            {focusColumn.type === 'nilai' && !kelas.archived && !isLocked && (() => {
              const parentCol = kelas.kolomNilai.find(c => c.id === focusColumn.id || (c.isGroup && c.subKolom?.some(s => s.id === focusColumn.id)));
              const handleOpenRemedialFromFocus = () => {
                if (!parentCol) return;
                let colToRemedial = null;
                if (parentCol.isGroup && parentCol.subKolom) {
                  const foundSub = parentCol.subKolom.find(s => s.id === focusColumn.id);
                  if (foundSub) {
                    colToRemedial = {
                      ...foundSub,
                      id: foundSub.id,
                      nama: `${parentCol.nama} › ${foundSub.nama}`,
                      subNama: foundSub.nama,
                      parentNama: parentCol.nama,
                      parentId: parentCol.id,
                      parentBobot: parentCol.bobot,
                      isSub: true
                    };
                  }
                } else {
                  colToRemedial = parentCol;
                }
                if (colToRemedial) {
                  setFocusColumn(null);
                  setFocusColumnSettingsOpen(false);
                  setSelectedRemedialKolom(colToRemedial);
                  setRemedialModalOpen(true);
                }
              };

              const allStudentCount = sortedStudents.length;
              const emptyStudentCount = sortedStudents.reduce((count, s) => {
                const cellKey = `${s.nisn}-${focusColumn.id}`;
                const cur = temporaryScores[cellKey] !== undefined
                  ? temporaryScores[cellKey]
                  : (s.nilai[focusColumn.id] !== null && s.nilai[focusColumn.id] !== undefined ? s.nilai[focusColumn.id] : "");
                return cur === "" ? count + 1 : count;
              }, 0);
              const bulkTargetCount = focusBulkTarget === "empty" ? emptyStudentCount : allStudentCount;

              const handleApplyFocusBulk = () => {
                if (focusBulkValue === "" || bulkTargetCount === 0) return;
                const targetDesc = focusBulkTarget === "all"
                  ? `seluruh siswa (${bulkTargetCount} siswa)`
                  : `siswa yang nilainya masih kosong (${bulkTargetCount} siswa)`;
                triggerConfirm(`Terapkan nilai ${focusBulkValue} ke ${targetDesc}?`, () => {
                  const newScores = { ...temporaryScores };
                  sortedStudents.forEach(s => {
                    const cellKey = `${s.nisn}-${focusColumn.id}`;
                    const currentVal = temporaryScores[cellKey] !== undefined
                      ? temporaryScores[cellKey]
                      : (s.nilai[focusColumn.id] !== null && s.nilai[focusColumn.id] !== undefined ? s.nilai[focusColumn.id] : "");
                    if (focusBulkTarget === "all" || currentVal === "") {
                      newScores[cellKey] = focusBulkValue;
                      handleGradeBlur(s.nisn, focusColumn.id, focusBulkValue);
                    }
                  });
                  setTemporaryScores(newScores);
                  setFocusBulkValue("");
                }, { confirmText: `Ya, Terapkan (${bulkTargetCount})`, title: "Isi Nilai Sekaligus" });
              };

              const kkmVal = Number(kelas?.skemaPenilaian?.kkm ?? 75);

              return (
                <>
                  <div style={{ marginBottom: focusColumnSettingsOpen ? "12px" : "8px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", backgroundColor: "var(--bg-secondary)", borderRadius: "10px", border: "1px solid var(--border-color)", padding: "6px 10px", gap: "8px" }}>
                    <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                      {parentCol && (
                        <div style={{ display: "inline-flex", alignItems: "center", gap: "3px", backgroundColor: "var(--bg-primary)", padding: "3px", borderRadius: "8px", border: "1px solid var(--border-color)" }}>
                          <button
                            type="button"
                            onClick={() => setFocusColumnSettingsOpen(false)}
                            aria-label="Input Nilai"
                            title="Input Nilai Siswa"
                            style={{
                              padding: "6px 11px",
                              borderRadius: "6px",
                              border: "none",
                              fontSize: "1rem",
                              lineHeight: 1,
                              cursor: "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              backgroundColor: !focusColumnSettingsOpen ? "var(--primary)" : "transparent",
                              color: !focusColumnSettingsOpen ? "#ffffff" : "var(--text-secondary)",
                            }}
                          >
                            📊
                          </button>
                          <button
                            type="button"
                            onClick={() => setFocusColumnSettingsOpen(true)}
                            aria-label="Pengaturan Komponen"
                            title="Pengaturan Komponen & Penilaian"
                            style={{
                              padding: "6px 11px",
                              borderRadius: "6px",
                              border: "none",
                              fontSize: "1rem",
                              lineHeight: 1,
                              cursor: "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              backgroundColor: focusColumnSettingsOpen ? "var(--primary)" : "transparent",
                              color: focusColumnSettingsOpen ? "#ffffff" : "var(--text-secondary)",
                            }}
                          >
                            ⚙️
                          </button>
                        </div>
                      )}
                      {parentCol && !focusColumnSettingsOpen && kelas.skemaPenilaian?.enableRemedial !== false && (
                        <button
                          type="button"
                          onClick={handleOpenRemedialFromFocus}
                          className="btn btn-secondary"
                          style={{ padding: "5px 10px", fontSize: "0.78rem", display: "inline-flex", alignItems: "center", gap: "5px", color: "var(--danger, #ef4444)", borderColor: "rgba(239, 68, 68, 0.25)", cursor: "pointer", fontWeight: "700" }}
                          title="Program Remedial & Pengayaan untuk Asesmen ini"
                        >
                          <span>✨</span> <span className="hide-on-mobile">Remedial</span>
                        </button>
                      )}
                    </div>

                    {parentCol && (
                      <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.74rem", fontWeight: "700", color: "var(--text-secondary)" }}>
                        <span style={{ padding: "3px 8px", borderRadius: "999px", backgroundColor: "var(--bg-primary)", border: "1px solid var(--border-color)" }}>
                          Bobot {parentCol.bobot}%
                        </span>
                        <span style={{ padding: "3px 8px", borderRadius: "999px", backgroundColor: "var(--bg-primary)", border: "1px solid var(--border-color)" }}>
                          KKM {kkmVal}
                        </span>
                      </div>
                    )}
                  </div>

                  {!focusColumnSettingsOpen && (
                    <div
                      style={{
                        marginBottom: "12px",
                        padding: "9px 12px",
                        borderRadius: "10px",
                        backgroundColor: "rgba(59, 130, 246, 0.05)",
                        border: "1px solid rgba(59, 130, 246, 0.2)",
                        display: "flex",
                        flexDirection: "column",
                        gap: "7px",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap", flex: "1 1 230px" }}>
                          <span style={{ fontSize: "0.78rem", fontWeight: "800", color: "var(--primary)", whiteSpace: "nowrap" }}>
                            ⚡ Isi Sekaligus:
                          </span>
                          <input
                            type="text"
                            inputMode="numeric"
                            placeholder="0–100"
                            aria-label="Nilai yang akan diterapkan ke banyak siswa"
                            value={focusBulkValue}
                            onChange={(e) => {
                              let val = e.target.value.replace(/[^0-9]/g, '');
                              if (val !== "") {
                                const num = parseInt(val, 10);
                                if (num > 100) val = val.slice(0, 2);
                                else val = num.toString();
                              }
                              setFocusBulkValue(val);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && focusBulkValue !== "" && bulkTargetCount > 0) {
                                e.preventDefault();
                                handleApplyFocusBulk();
                              }
                            }}
                            style={{
                              width: "66px",
                              textAlign: "center",
                              padding: "5px 8px",
                              minHeight: "32px",
                              fontSize: "0.84rem",
                              fontWeight: "700",
                              borderRadius: "7px",
                              border: "1.5px solid var(--border-color)",
                              backgroundColor: "var(--bg-primary)",
                              color: "var(--text-primary)",
                            }}
                          />
                          <span style={{ fontSize: "0.78rem", fontWeight: "600", color: "var(--text-secondary)" }}>ke</span>
                          <select
                            aria-label="Target siswa untuk pengisian nilai sekaligus"
                            value={focusBulkTarget}
                            onChange={(e) => setFocusBulkTarget(e.target.value)}
                            style={{
                              padding: "5px 8px",
                              minHeight: "32px",
                              fontSize: "0.8rem",
                              fontWeight: "600",
                              borderRadius: "7px",
                              border: "1px solid var(--border-color)",
                              backgroundColor: "var(--bg-primary)",
                              color: "var(--text-primary)",
                              outline: "none",
                              flex: "1 1 135px",
                              maxWidth: "200px",
                            }}
                          >
                            <option value="empty">Yang Kosong ({emptyStudentCount})</option>
                            <option value="all">Semua Siswa ({allStudentCount})</option>
                          </select>
                        </div>

                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={handleApplyFocusBulk}
                          disabled={!focusBulkValue || bulkTargetCount === 0}
                          style={{
                            padding: "6px 12px",
                            minHeight: "32px",
                            fontSize: "0.8rem",
                            fontWeight: "700",
                            borderRadius: "7px",
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: "5px",
                            whiteSpace: "nowrap",
                            flex: "0 1 auto",
                          }}
                        >
                          <span>✓</span>
                          <span>
                            {focusBulkValue
                              ? `Terapkan ${focusBulkValue} (${bulkTargetCount} siswa)`
                              : `Terapkan (${bulkTargetCount} siswa)`}
                          </span>
                        </button>
                      </div>
                      <div style={{ fontSize: "0.71rem", color: "var(--text-muted)", lineHeight: 1.35 }}>
                        {bulkTargetCount === 0 && focusBulkTarget === "empty"
                          ? "Semua siswa sudah memiliki nilai. Pilih “Semua Siswa” jika ingin menimpa nilai yang ada."
                          : "Ketik nilai 0–100 lalu tekan Terapkan untuk mengisi banyak siswa sekaligus tanpa mengetik satu per satu."}
                      </div>
                    </div>
                  )}

                  {focusColumnSettingsOpen && (
                    <FocusColumnSettingsPanel
                      key={focusColumn.id}
                      kelas={kelas}
                      focusColumn={focusColumn}
                      onCancel={() => setFocusColumnSettingsOpen(false)}
                      onOpenRemedial={handleOpenRemedialFromFocus}
                      onSaveSuccess={({ kolomNilai, skemaPenilaian, nextFocusNama }) => {
                        setKelas(prev => (prev ? { ...prev, kolomNilai, skemaPenilaian } : prev));
                        setFocusColumn(prev => (prev ? { ...prev, nama: nextFocusNama } : prev));
                        setFocusColumnSettingsOpen(false);
                      }}
                    />
                  )}
                </>
              );
            })()}
            
            {!(focusColumnSettingsOpen && focusColumn.type === 'nilai' && !kelas.archived && !isLocked) && (
            <div style={{ maxHeight: "58dvh", overflowY: "auto" }}>
              <table className="premium-table" style={{ width: "100%", margin: 0 }}>
                <thead>
                  <tr>
                    <th style={{ position: "sticky", top: 0, zIndex: 10, width: "40px", textAlign: "center", backgroundColor: "var(--bg-tertiary)" }}>No</th>
                    <th style={{ position: "sticky", top: 0, zIndex: 10, backgroundColor: "var(--bg-tertiary)" }}>Nama Siswa</th>
                    <th style={{ position: "sticky", top: 0, zIndex: 10, textAlign: "center", width: "120px", backgroundColor: "var(--bg-tertiary)" }}>
                      {focusColumn.nama}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sortedStudents.map((student, idx) => {
                  if (focusColumn.type === 'nilai') {
                    const cellKey = `${student.nisn}-${focusColumn.id}`;
                    return (
                      <tr key={student.nisn} style={{ backgroundColor: idx % 2 === 0 ? "transparent" : "var(--bg-secondary)" }}>
                        <td style={{ textAlign: "center", color: "var(--text-secondary)", fontWeight: "600" }}>{idx + 1}</td>
                        <td style={{ fontWeight: "600" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                            <span 
                              style={{ 
                                cursor: "pointer",
                                transition: "color 0.15s ease"
                              }}
                              onMouseEnter={(e) => { e.currentTarget.style.color = "var(--primary)"; }}
                              onMouseLeave={(e) => { e.currentTarget.style.color = "inherit"; }}
                              onClick={() => {
                                handleOpenFocusStudentFromColumn(student, focusColumn);
                              }}
                              title={`Buka Mode Fokus Siswa: ${maskName(student.nama)}`}
                            >
                              {maskName(student.nama)}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenFocusStudentFromColumn(student, focusColumn);
                              }}
                              style={{
                                background: "transparent",
                                border: "none",
                                padding: "4px 6px",
                                color: "var(--text-muted)",
                                cursor: "pointer",
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                                opacity: 0.5,
                                borderRadius: "4px",
                                transition: "all 0.15s ease",
                                flexShrink: 0
                              }}
                              onMouseEnter={(e) => {
                                e.currentTarget.style.opacity = "1";
                                e.currentTarget.style.color = "var(--primary)";
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.opacity = "0.5";
                                e.currentTarget.style.color = "var(--text-muted)";
                              }}
                              title={`Mode Fokus Siswa: ${maskName(student.nama)}`}
                            >
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>
                            </button>
                          </div>
                        </td>
                        <td style={{ textAlign: "center" }}>
                          <div style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "6px" }}>
                            <div style={{ position: "relative", width: "80px" }}>
                              <input
                                type="text"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                value={temporaryScores[cellKey] !== undefined ? temporaryScores[cellKey] : (student.nilai[focusColumn.id] !== null && student.nilai[focusColumn.id] !== undefined ? student.nilai[focusColumn.id] : "")}
                                onChange={(e) => handleGradeChange(student.nisn, focusColumn.id, e.target.value)}
                                onBlur={(e) => handleGradeBlur(student.nisn, focusColumn.id, e.target.value)}
                                onWheel={(e) => e.target.blur()}
                                onPaste={(e) => handleGradePaste(e, student.nisn, focusColumn.id)}
                                onContextMenu={(e) => {
                                  if (e.nativeEvent && (e.nativeEvent.pointerType === 'touch' || e.nativeEvent.sourceCapabilities?.firesTouchEvents)) {
                                    e.preventDefault();
                                    return;
                                  }
                                  e.preventDefault();
                                  openGradeNoteModal(student, focusColumn);
                                }}
                                onDoubleClick={() => openGradeNoteModal(student, focusColumn)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    handleGradeBlur(student.nisn, focusColumn.id, e.target.value);
                                    const nextInput = document.getElementById(`focus-grade-${idx + 1}`);
                                    if (nextInput) {
                                      nextInput.focus();
                                      nextInput.select();
                                    }
                                  }
                                }}
                                id={`focus-grade-${idx}`}
                                readOnly={kelas.archived || isLocked}
                                className="form-input grade-cell-input"
                                title={student.nilai[`${focusColumn.id}_catatan`] ? `Catatan: ${student.nilai[`${focusColumn.id}_catatan`]}` : "Klik ikon 💬 untuk tambah catatan"}
                                style={{
                                  padding: "6px 8px",
                                  fontSize: "0.95rem",
                                  fontWeight: "bold",
                                  textAlign: "center",
                                  width: "100%",
                                  borderRadius: "6px",
                                  border: "1.5px solid var(--border-color)",
                                  display: "block",
                                  boxSizing: "border-box"
                                }}
                              />
                              {student.nilai[`${focusColumn.id}_catatan`] && (
                                <span
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openGradeNoteModal(student, focusColumn);
                                  }}
                                  title={`Catatan: ${student.nilai[`${focusColumn.id}_catatan`]}`}
                                  style={{
                                    position: "absolute",
                                    top: "1px",
                                    right: "1px",
                                    width: 0,
                                    height: 0,
                                    borderTop: "8px solid #f59e0b",
                                    borderLeft: "8px solid transparent",
                                    cursor: "pointer",
                                    zIndex: 3
                                  }}
                                />
                              )}
                            </div>
                            <button
                              type="button"
                              className="grade-note-inline-btn"
                              onClick={() => openGradeNoteModal(student, focusColumn)}
                              title={student.nilai[`${focusColumn.id}_catatan`] ? `Catatan: ${student.nilai[`${focusColumn.id}_catatan`]}` : "Beri Catatan Nilai"}
                              style={{
                                background: student.nilai[`${focusColumn.id}_catatan`] ? "rgba(245, 158, 11, 0.15)" : "var(--bg-secondary)",
                                border: student.nilai[`${focusColumn.id}_catatan`] ? "1.5px solid #f59e0b" : "1px solid var(--border-color)",
                                borderRadius: "6px",
                                padding: "5px 7px",
                                cursor: "pointer",
                                fontSize: "0.82rem",
                                lineHeight: 1,
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center"
                              }}
                            >
                              💬
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  } else {
                    // Presensi
                    const p = kelas.skemaPenilaian.pertemuan.find(pt => pt.id === focusColumn.id);
                    if (!p) return null;
                    const val = student.nilai[`_presensi_${p.id}`] || "";
                    const isUnlocked = !kelas.archived && !isLocked;
                    
                    return (
                      <tr key={student.nisn} style={{ backgroundColor: idx % 2 === 0 ? "transparent" : "var(--bg-secondary)" }}>
                        <td style={{ textAlign: "center", color: "var(--text-secondary)", fontWeight: "600" }}>{idx + 1}</td>
                        <td style={{ fontWeight: "600" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                            <span 
                              style={{ 
                                cursor: "pointer",
                                transition: "color 0.15s ease"
                              }}
                              onMouseEnter={(e) => { e.currentTarget.style.color = "var(--primary)"; }}
                              onMouseLeave={(e) => { e.currentTarget.style.color = "inherit"; }}
                              onClick={() => {
                                handleOpenFocusStudentFromColumn(student, focusColumn);
                              }}
                              title={`Buka Mode Fokus Siswa: ${maskName(student.nama)}`}
                            >
                              {maskName(student.nama)}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenFocusStudentFromColumn(student, focusColumn);
                              }}
                              style={{
                                background: "transparent",
                                border: "none",
                                padding: "4px 6px",
                                color: "var(--text-muted)",
                                cursor: "pointer",
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                                opacity: 0.5,
                                borderRadius: "4px",
                                transition: "all 0.15s ease",
                                flexShrink: 0
                              }}
                              onMouseEnter={(e) => {
                                e.currentTarget.style.opacity = "1";
                                e.currentTarget.style.color = "var(--primary)";
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.opacity = "0.5";
                                e.currentTarget.style.color = "var(--text-muted)";
                              }}
                              title={`Mode Fokus Siswa: ${maskName(student.nama)}`}
                            >
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>
                            </button>
                          </div>
                        </td>
                        <td style={{ textAlign: "center" }}>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handlePresensiCellClick(e, student.nisn, student.nama, p.id, val, isUnlocked);
                            }}
                            onContextMenu={(e) => {
                              e.stopPropagation();
                              handlePresensiContextMenu(e, student.nisn, student.nama, p.id, val, isUnlocked);
                            }}
                            onTouchStart={(e) => {
                              if (!isUnlocked) return;
                              const targetEl = e.currentTarget;
                              touchTimerRef.current = setTimeout(() => {
                                openRadialMenu(targetEl, student.nisn, student.nama, p.id, val);
                              }, 450);
                            }}
                            onTouchEnd={() => {
                              if (touchTimerRef.current) {
                                clearTimeout(touchTimerRef.current);
                                touchTimerRef.current = null;
                              }
                            }}
                            onTouchMove={() => {
                              if (touchTimerRef.current) {
                                clearTimeout(touchTimerRef.current);
                                touchTimerRef.current = null;
                              }
                            }}
                            title={!isUnlocked ? "Kolom terkunci." : "Klik 1x untuk Hadir (H). Klik lagi / klik kanan / tahan untuk buka pilihan status lengkap."}
                            style={{
                              width: "42px", height: "42px", borderRadius: "8px", fontWeight: "800",
                              cursor: !isUnlocked ? "not-allowed" : "pointer",
                              fontSize: val === "" ? "1.1rem" : "1rem",
                              backgroundColor: val === 'H' ? "#10b981" : val === 'I' ? "#f59e0b" : val === 'S' ? "#3b82f6" : val === 'A' ? "#ef4444" : val === 'D' ? "#8b5cf6" : (isUnlocked ? "rgba(59, 130, 246, 0.08)" : "var(--bg-tertiary)"),
                              color: val !== "" ? "#ffffff" : (isUnlocked ? "var(--primary)" : "var(--text-muted)"),
                              border: val !== "" ? "none" : (isUnlocked ? "1.5px dashed var(--primary)" : "1px dashed var(--border-color)"),
                              margin: "0 auto",
                              display: "block",
                              position: "relative"
                            }}
                          >
                            {val || (isUnlocked ? "+" : "-")}
                            {isUnlocked && val !== "" && (
                              <span style={{ 
                                position: "absolute", 
                                top: "4px", 
                                right: "5px", 
                                width: "6px", 
                                height: "6px", 
                                borderRadius: "50%", 
                                backgroundColor: "rgba(255, 255, 255, 0.75)" 
                              }} />
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  }
                })}
              </tbody>
            </table>
          </div>
            )}
        </div>
      </Modal>
      )}

      {/* Modal Mode Fokus Siswa */}
      {focusStudent && currentFocusStudent && (
        <FocusStudentModal
          focusStudent={focusStudent}
          currentFocusStudent={currentFocusStudent}
          currentFocusStudentIndex={currentFocusStudentIndex}
          sortedStudents={sortedStudents}
          returnToColumn={returnToColumn}
          setReturnToColumn={setReturnToColumn}
          setFocusStudent={setFocusStudent}
          setFocusColumn={setFocusColumn}
          handlePrevFocusStudent={handlePrevFocusStudent}
          handleNextFocusStudent={handleNextFocusStudent}
          kelas={kelas}
          analyticsData={analyticsData}
          focusPresensiStats={focusPresensiStats}
          getStudentTotalStars={getStudentTotalStars}
          getColScore={getColScore}
          focusStudentTab={focusStudentTab}
          setFocusStudentTab={setFocusStudentTab}
          flatGradeComponents={flatGradeComponents}
          temporaryScores={temporaryScores}
          temporaryRemedialScores={temporaryRemedialScores}
          saveStatus={saveStatus}
          isLocked={isLocked}
          handleGradeChange={handleGradeChange}
          handleGradeBlur={handleGradeBlur}
          handleRemedialGradeChange={handleRemedialGradeChange}
          handleRemedialGradeBlur={handleRemedialGradeBlur}
          handleGradePaste={handleGradePaste}
          openGradeNoteModal={openGradeNoteModal}
          handleQuickRemoveStar={handleQuickRemoveStar}
          handleQuickAddStar={handleQuickAddStar}
          triggerConfirm={triggerConfirm}
          triggerAlert={triggerAlert}
          handleApplyPresensi={handleApplyPresensi}
          handleApplyBulkPresensi={handleApplyBulkPresensi}
        />
      )}

      {/* Reactive Live Toast (Just-in-Time Feedback) */}
      {liveToast && (
        <div
          role="status"
          aria-live="polite"
          className="animate-fade-in no-print"
          style={{
            position: "fixed",
            left: "50%",
            transform: "translateX(-50%)",
            bottom: "78px",
            zIndex: 1150,
            maxWidth: "calc(100vw - 24px)",
            width: "max-content",
            display: "flex",
            alignItems: "center",
            gap: "10px",
            flexWrap: "wrap",
            padding: "9px 14px",
            borderRadius: "999px",
            backgroundColor: "var(--bg-secondary)",
            border:
              liveToast.tone === "success"
                ? "1px solid rgba(5, 150, 105, 0.45)"
                : "1px solid rgba(217, 119, 6, 0.45)",
            boxShadow: "var(--shadow-lg)",
            fontSize: "0.8rem",
            fontWeight: "700",
            color: "var(--text-primary)",
          }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
            <span aria-hidden="true">{liveToast.icon}</span>
            <span>{liveToast.message}</span>
          </span>
          {liveToast.actionLabel && typeof liveToast.onAction === "function" && (
            <button
              type="button"
              onClick={liveToast.onAction}
              style={{
                padding: "4px 10px",
                borderRadius: "999px",
                border: "none",
                cursor: "pointer",
                fontFamily: "inherit",
                fontSize: "0.75rem",
                fontWeight: "800",
                whiteSpace: "nowrap",
                backgroundColor:
                  liveToast.tone === "success" ? "#059669" : "#d97706",
                color: "#ffffff",
              }}
            >
              {liveToast.actionLabel}
            </button>
          )}
          <button
            type="button"
            onClick={() => setLiveToast(null)}
            aria-label="Tutup notifikasi"
            style={{
              background: "none",
              border: "none",
              color: "var(--text-muted)",
              cursor: "pointer",
              fontSize: "0.82rem",
              fontWeight: "800",
              padding: "0 2px",
            }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Modal Jurnal Mengajar 1-Klik Terhubung Presensi */}
      <AgendaModal
        isOpen={agendaModalOpen}
        kelas={kelas}
        guruProfile={guruProfile}
        isLocked={isLocked}
        handleLockedAction={handleLockedAction}
        onPatchPertemuan={handlePatchPertemuan}
        onQuickAddToday={handleQuickAddPertemuanToday}
        onOpenEditPertemuan={(p) => { setAgendaModalOpen(false); handleOpenEditPertemuan(p); }}
        onGoToAttendance={handleGoToAttendanceFromJurnal}
        onClose={() => setAgendaModalOpen(false)}
      />

      {/* RADIAL SPEED-DIAL PRESENSI OVERLAY (Portaled to document.body so it floats above all modals including Mode Fokus) */}
      {presensiRadial && typeof document !== "undefined" && createPortal((() => {
        const padding = 104;
        const clampedX = Math.max(padding, Math.min(typeof window !== "undefined" ? window.innerWidth - padding : 400, presensiRadial.x));
        const clampedY = Math.max(padding, Math.min(typeof window !== "undefined" ? window.innerHeight - padding : 400, presensiRadial.y));
        const R = 76;

        const RADIAL_OPTIONS = [
          { val: "H", label: "Hadir", shortLabel: "Hadir", keyHint: "H", bg: "#10b981", angle: -90 },
          { val: "I", label: "Izin", shortLabel: "Izin", keyHint: "I", bg: "#f59e0b", angle: -30 },
          { val: "S", label: "Sakit", shortLabel: "Sakit", keyHint: "S", bg: "#3b82f6", angle: 30 },
          { val: "", label: "Kosongkan", shortLabel: "Hapus", keyHint: "Del/X", bg: "#64748b", angle: 90, icon: "✕" },
          { val: "A", label: "Alpha", shortLabel: "Alpha", keyHint: "A", bg: "#ef4444", angle: 150 },
          { val: "D", label: "Dispensasi", shortLabel: "Disp", keyHint: "D", bg: "#8b5cf6", angle: 210 },
        ];

        return (
          <div 
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 200000,
              backgroundColor: "rgba(15, 23, 42, 0.4)",
              backdropFilter: "blur(3px)",
              WebkitBackdropFilter: "blur(3px)",
              animation: "fadeIn 0.15s ease-out"
            }}
            onClick={() => {
              setPresensiRadial(null);
              setRadialHoverStatus(null);
            }}
          >
            {/* Container Radial Center */}
            <div 
              style={{
                position: "fixed",
                left: clampedX,
                top: clampedY,
                width: 0,
                height: 0,
                zIndex: 200001
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Lingkaran / Badge Pusat */}
              <div
                title="Klik untuk menutup"
                onClick={() => {
                  setPresensiRadial(null);
                  setRadialHoverStatus(null);
                }}
                style={{
                  position: "absolute",
                  left: -23,
                  top: -23,
                  width: 46,
                  height: 46,
                  borderRadius: "50%",
                  backgroundColor: "var(--bg-primary)",
                  border: "2px solid rgba(255, 255, 255, 0.2)",
                  boxShadow: "0 10px 25px rgba(0,0,0,0.45)",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                  fontWeight: "800",
                  fontSize: "1.1rem",
                  color: presensiRadial.currentVal === 'H' ? "#10b981" :
                         presensiRadial.currentVal === 'I' ? "#f59e0b" :
                         presensiRadial.currentVal === 'S' ? "#3b82f6" :
                         presensiRadial.currentVal === 'A' ? "#ef4444" :
                         presensiRadial.currentVal === 'D' ? "#8b5cf6" : "var(--text-muted)",
                  animation: "radialPop 0.18s cubic-bezier(0.34, 1.56, 0.64, 1)"
                }}
              >
                {presensiRadial.currentVal || "-"}
              </div>

              {/* Tombol-tombol Opsi Memancar (Radial) */}
              {RADIAL_OPTIONS.map((opt) => {
                const rad = (opt.angle * Math.PI) / 180;
                const x = R * Math.cos(rad);
                const y = R * Math.sin(rad);
                const isSelected = presensiRadial.currentVal === opt.val;

                return (
                  <button
                    key={opt.label}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleApplyPresensi(presensiRadial.nisn, presensiRadial.pertemuanId, opt.val);
                    }}
                    onMouseEnter={() => setRadialHoverStatus(opt)}
                    onMouseLeave={() => setRadialHoverStatus(null)}
                    title={`${opt.label} (Tekan ${opt.keyHint})`}
                    style={{
                      position: "absolute",
                      left: x - 24,
                      top: y - 24,
                      width: 48,
                      height: 48,
                      borderRadius: "50%",
                      backgroundColor: opt.bg,
                      color: "#ffffff",
                      border: isSelected ? "3px solid #ffffff" : "2px solid rgba(255, 255, 255, 0.25)",
                      boxShadow: isSelected 
                        ? "0 0 0 2px " + opt.bg + ", 0 8px 16px rgba(0,0,0,0.35)" 
                        : "0 4px 12px rgba(0,0,0,0.25)",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "1px",
                      fontWeight: "800",
                      lineHeight: 1,
                      cursor: "pointer",
                      transform: isSelected ? "scale(1.12)" : "scale(1)",
                      transition: "all 0.18s cubic-bezier(0.34, 1.56, 0.64, 1)",
                      animation: "radialPop 0.22s cubic-bezier(0.34, 1.56, 0.64, 1)"
                    }}
                  >
                    <span style={{ fontSize: opt.icon ? "0.88rem" : "0.95rem", lineHeight: 1 }}>{opt.icon || opt.val}</span>
                    <span style={{ fontSize: "0.48rem", fontWeight: "700", opacity: 0.92, lineHeight: 1, letterSpacing: "0.01em" }}>{opt.shortLabel}</span>
                  </button>
                );
              })}

              {/* Info Pill di bawah / atas radial cluster */}
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  top: clampedY + 125 > (typeof window !== "undefined" ? window.innerHeight : 600) ? -130 : 112,
                  transform: "translateX(-50%)",
                  backgroundColor: "rgba(15, 23, 42, 0.95)",
                  border: "1px solid rgba(255, 255, 255, 0.15)",
                  borderRadius: "20px",
                  padding: "6px 14px",
                  boxShadow: "0 8px 20px rgba(0,0,0,0.35)",
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  whiteSpace: "nowrap",
                  pointerEvents: "none",
                  animation: "fadeIn 0.15s ease-out"
                }}
              >
                {radialHoverStatus ? (
                  <>
                    <span style={{ 
                      width: 8, 
                      height: 8, 
                      borderRadius: "50%", 
                      backgroundColor: radialHoverStatus.bg 
                    }} />
                    <span style={{ color: "#ffffff", fontWeight: "700", fontSize: "0.82rem" }}>
                      {radialHoverStatus.label}
                    </span>
                    <span style={{ color: "rgba(255,255,255,0.6)", fontSize: "0.72rem", background: "rgba(255,255,255,0.12)", padding: "1px 6px", borderRadius: "4px" }}>
                      {radialHoverStatus.keyHint}
                    </span>
                  </>
                ) : (
                  <>
                    <span style={{ color: "#ffffff", fontWeight: "600", fontSize: "0.8rem" }}>
                      {presensiRadial.nama ? (isPrivacyMasked ? maskName(presensiRadial.nama) : presensiRadial.nama.split(" ")[0]) : "Siswa"}
                    </span>
                    <span style={{ color: "rgba(255,255,255,0.55)", fontSize: "0.72rem" }}>
                      • Ketuk status / H-I-S-A-D-X
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })(), document.body)}
    </>
  );
}

export default function DetailKelas(props) {
  return (
    <Suspense fallback={<div className="flex h-screen items-center justify-center p-8"><div className="text-xl">Memuat...</div></div>}>
      <DetailKelasContent {...props} />
    </Suspense>
  );
}
