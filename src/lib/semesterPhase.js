import { isTemporaryNisn } from "./studentIdentity.js";

export const SEMESTER_PHASE_STORAGE_KEY = "ceknilai_semester_phase_override";
export const SEMESTER_PHASE_EVENT = "ceknilai:semester-phase-changed";

export const SEMESTER_PHASE_META = {
  awal: {
    id: "awal",
    label: "Awal Semester",
    shortLabel: "Awal",
    badge: "🌱 Awal Semester",
    color: "#10b981",
    bg: "rgba(16, 185, 129, 0.12)",
    border: "rgba(16, 185, 129, 0.35)",
    description: "Fokus persiapan kelas, tambah siswa, sinkron Bank Data & atur komponen.",
  },
  tengah: {
    id: "tengah",
    label: "Pembelajaran Berjalan",
    shortLabel: "Berjalan",
    badge: "📘 Berjalan",
    color: "#3b82f6",
    bg: "rgba(59, 130, 246, 0.12)",
    border: "rgba(59, 130, 246, 0.35)",
    description: "Fokus input nilai harian, presensi, & pemantauan ketuntasan siswa.",
  },
  akhir: {
    id: "akhir",
    label: "Akhir Semester",
    shortLabel: "Akhir",
    badge: "🎓 Akhir Semester",
    color: "#8b5cf6",
    bg: "rgba(139, 92, 246, 0.12)",
    border: "rgba(139, 92, 246, 0.35)",
    description: "Fokus remedial, normalisasi nilai, pemetaan e-Rapor, cetak & ekspor.",
  },
};

export const PHASE_MODE_OPTIONS = [
  { id: "auto", label: "Otomatis" },
  { id: "awal", label: "🌱 Awal" },
  { id: "tengah", label: "📘 Berjalan" },
  { id: "akhir", label: "🎓 Akhir" },
];

/**
 * Determine academic semester phase from calendar month (1-12):
 * - Jan–Feb & Jul–Sep -> "awal"
 * - May–Jun & Nov–Dec -> "akhir"
 * - Mar–Apr & Oct     -> "tengah"
 */
export function getCalendarSemesterPhase(date = new Date()) {
  const month = date.getMonth() + 1;
  if ([1, 2, 7, 8, 9].includes(month)) return "awal";
  if ([5, 6, 11, 12].includes(month)) return "akhir";
  return "tengah";
}

export function normalizePhaseOverride(raw) {
  const clean = String(raw || "").trim().toLowerCase();
  if (clean === "awal" || clean === "tengah" || clean === "akhir") return clean;
  return "auto";
}

export function resolveBaseSemesterPhase(overrideMode, date = new Date()) {
  const normalized = normalizePhaseOverride(overrideMode);
  if (normalized === "auto") return getCalendarSemesterPhase(date);
  return normalized;
}

/**
 * Resolve effective class phase with empty-class safety fallback:
 * if a class still lacks students or grading components, prioritize setup ("awal")
 * even during end-of-semester months.
 */
export function resolveEffectiveClassPhase(overrideMode, kelas, date = new Date()) {
  const basePhase = resolveBaseSemesterPhase(overrideMode, date);
  const hasStudents = Array.isArray(kelas?.siswa) && kelas.siswa.length > 0;
  const hasComponents = Array.isArray(kelas?.kolomNilai) && kelas.kolomNilai.length > 0;

  if (kelas && (!hasStudents || !hasComponents)) {
    return {
      phase: "awal",
      basePhase,
      forcedByEmptyClass: basePhase !== "awal",
      meta: SEMESTER_PHASE_META.awal,
    };
  }

  return {
    phase: basePhase,
    basePhase,
    forcedByEmptyClass: false,
    meta: SEMESTER_PHASE_META[basePhase] || SEMESTER_PHASE_META.tengah,
  };
}

export function getExpectedAcademicTerm(date = new Date()) {
  const month = date.getMonth() + 1;
  const year = date.getFullYear();
  if (month >= 7) {
    return {
      startYear: year,
      tahunAjaran: `${year}/${year + 1}`,
      semester: "Ganjil",
    };
  }
  return {
    startYear: year - 1,
    tahunAjaran: `${year - 1}/${year}`,
    semester: "Genap",
  };
}

export function isOlderAcademicTerm(kelas, date = new Date()) {
  if (!kelas) return false;
  const expected = getExpectedAcademicTerm(date);
  const rawYear = String(kelas.tahunAjaran || "").trim();
  const parsedStartYear = parseInt(rawYear.split("/")[0], 10);
  if (!Number.isFinite(parsedStartYear)) return false;

  if (parsedStartYear < expected.startYear) return true;
  if (parsedStartYear > expected.startYear) return false;

  const classSemester = String(kelas.semester || "").trim().toLowerCase();
  if (expected.semester === "Genap" && classSemester === "ganjil") {
    return true;
  }
  return false;
}

function computeSimpleProportionalFinal(siswa, kolomNilai = []) {
  let totalBobotTerisi = 0;
  let totalNilaiTerisi = 0;

  (kolomNilai || []).forEach((col) => {
    if (!col || col.isPresensi) return;
    let colScore = null;
    if (col.isGroup && Array.isArray(col.subKolom) && col.subKolom.length > 0) {
      let subTotal = 0;
      let subWeight = 0;
      let subCount = 0;
      col.subKolom.forEach((sub) => {
        const sc = siswa?.nilai?.[sub.id];
        if (sc !== undefined && sc !== null && sc !== "") {
          const num = Number(sc);
          if (!Number.isNaN(num)) {
            if (col.hitungMetode === "persentase") {
              subTotal += num * (Number(sub.bobot) || 0);
              subWeight += Number(sub.bobot) || 0;
            } else {
              subTotal += num;
            }
            subCount += 1;
          }
        }
      });
      if (subCount > 0) {
        colScore =
          col.hitungMetode === "persentase"
            ? subWeight > 0
              ? subTotal / subWeight
              : 0
            : subTotal / subCount;
      }
    } else {
      const score = siswa?.nilai?.[col.id];
      if (score !== undefined && score !== null && score !== "") {
        const num = Number(score);
        if (!Number.isNaN(num)) colScore = num;
      }
    }

    if (colScore !== null) {
      const weight = Number(col.bobot) || 0;
      totalNilaiTerisi += colScore * (weight / 100);
      totalBobotTerisi += weight;
    }
  });

  if (totalBobotTerisi <= 0) return null;
  return totalNilaiTerisi / (totalBobotTerisi / 100);
}

export function summarizeDashboardSemesterReadiness(activeClasses = [], date = new Date()) {
  let classesNeedingStudents = 0;
  let classesNeedingComponents = 0;
  let classesNeedingSetup = 0;
  let tempNisnCount = 0;
  let missingDobCount = 0;
  let belowKkmCount = 0;
  let classesWithBelowKkmCount = 0;
  let olderSemesterClassCount = 0;

  (activeClasses || []).forEach((kelas) => {
    if (!kelas || kelas.archived) return;
    const siswaList = Array.isArray(kelas.siswa) ? kelas.siswa : [];
    const kolomList = Array.isArray(kelas.kolomNilai) ? kelas.kolomNilai : [];
    const kkm = Number(kelas.skemaPenilaian?.kkm ?? 75);

    if (siswaList.length === 0) classesNeedingStudents += 1;
    if (kolomList.length === 0) classesNeedingComponents += 1;
    if (siswaList.length === 0 || kolomList.length === 0) classesNeedingSetup += 1;
    if (isOlderAcademicTerm(kelas, date)) olderSemesterClassCount += 1;

    let classHasBelowKkm = false;
    siswaList.forEach((siswa) => {
      if (isTemporaryNisn(siswa?.nisn)) tempNisnCount += 1;
      const dob = String(siswa?.tanggalLahir || "").trim();
      if (!dob || dob === "-" || dob === "1900-01-01") missingDobCount += 1;

      if (kolomList.length > 0) {
        const finalScore = computeSimpleProportionalFinal(siswa, kolomList);
        if (finalScore !== null && finalScore < kkm) {
          belowKkmCount += 1;
          classHasBelowKkm = true;
        }
      }
    });

    if (classHasBelowKkm) classesWithBelowKkmCount += 1;
  });

  return {
    classesNeedingStudents,
    classesNeedingComponents,
    classesNeedingSetup,
    tempNisnCount,
    missingDobCount,
    belowKkmCount,
    classesWithBelowKkmCount,
    olderSemesterClassCount,
  };
}
