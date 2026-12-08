import { getColPureScore } from "@/lib/normalisasi";
import { getStudentBonusFinalPoints } from "@/lib/bonusStars";
import { isTemporaryNisn, normalizeStudentName } from "@/lib/studentIdentity";
import { isOlderAcademicTerm } from "@/lib/semesterPhase";

/**
 * Compute comprehensive per-class and aggregate statistics + actionable insights
 * across all provided classes (active and optionally archived).
 */
export function computeAllClassesOverview(allClasses = [], filters = {}) {
  const { tahunAjaran = "Semua", semester = "Semua", mataPelajaran = "Semua" } = filters;

  const archivedCountAll = (allClasses || []).filter((k) => k?.archived).length;
  const activeAll = (allClasses || []).filter((k) => k && !k.archived);

  const filterOptions = {
    tahunAjaran: [
      "Semua",
      ...Array.from(new Set(activeAll.map((k) => k.tahunAjaran).filter(Boolean))).sort(),
    ],
    semester: [
      "Semua",
      ...Array.from(new Set(activeAll.map((k) => k.semester || "Ganjil").filter(Boolean))).sort(),
    ],
    mataPelajaran: [
      "Semua",
      ...Array.from(new Set(activeAll.map((k) => k.mataPelajaran).filter(Boolean))).sort(),
    ],
  };

  const filteredClasses = activeAll.filter((k) => {
    const matchTa = tahunAjaran === "Semua" || k.tahunAjaran === tahunAjaran;
    const matchSem = semester === "Semua" || (k.semester || "Ganjil") === semester;
    const matchMapel = mataPelajaran === "Semua" || k.mataPelajaran === mataPelajaran;
    return matchTa && matchSem && matchMapel;
  });

  const uniqueNisns = new Set();
  const uniqueMapel = new Set();
  const gradeDist = { A: 0, B: 0, C: 0, D: 0 };

  let totalStudentEntries = 0;
  let totalComponentsCount = 0;
  let totalMeetingsCount = 0;
  let publishedClassesCount = 0;
  let tempNisnCount = 0;
  let missingDobCount = 0;

  let globalGradedStudents = 0;
  let globalCompleteStudents = 0;
  let globalScoreSum = 0;
  let globalKkmEvaluatedCount = 0;
  let globalPassCount = 0;
  let globalBelowKkmCount = 0;

  let globalAttSlots = 0;
  let globalAttFilled = 0;
  let globalAttPresent = 0;

  let globalGradeCellsTotal = 0;
  let globalGradeCellsFilled = 0;

  const classSummaries = filteredClasses.map((kelas) => {
    const siswaList = Array.isArray(kelas.siswa) ? kelas.siswa : [];
    const kolomList = Array.isArray(kelas.kolomNilai) ? kelas.kolomNilai : [];
    const skema = kelas.skemaPenilaian || {};
    const pertemuanList = Array.isArray(skema.pertemuan) ? skema.pertemuan : [];
    const statusDianggapHadir = skema?.presensi?.statusHitung || ["H"];

    const kkmVal =
      skema.kkm !== undefined && skema.kkm !== null && skema.kkm !== "" && !isNaN(Number(skema.kkm))
        ? Number(skema.kkm)
        : 75;
    const hasExplicitKkm =
      skema.kkm !== undefined && skema.kkm !== null && skema.kkm !== "" && !isNaN(Number(skema.kkm));
    const maxCap = Number(skema.maxCap) || 100;
    const thresholdA = skema.A !== undefined && skema.A !== "" ? Number(skema.A) : 85;
    const thresholdB = skema.B !== undefined && skema.B !== "" ? Number(skema.B) : 75;
    const thresholdC = skema.C !== undefined && skema.C !== "" ? Number(skema.C) : 65;

    if (kelas.mataPelajaran) uniqueMapel.add(kelas.mataPelajaran);
    if (kelas.isNilaiAkhirGenerated) publishedClassesCount++;
    totalStudentEntries += siswaList.length;
    totalComponentsCount += kolomList.length;
    totalMeetingsCount += pertemuanList.length;

    let classTempNisn = 0;
    let classMissingDob = 0;
    let classScoreSum = 0;
    let classGradedCount = 0;
    let classCompleteCount = 0;
    let classPassCount = 0;
    let classBelowKkmCount = 0;
    let classCellsFilled = 0;
    let classCellsTotal = siswaList.length * kolomList.length;
    let classAttPresent = 0;
    let classAttFilled = 0;
    let classAttSlots = siswaList.length * pertemuanList.length;

    siswaList.forEach((student) => {
      const nisnStr = String(student?.nisn || "").trim();
      if (isTemporaryNisn(nisnStr)) {
        tempNisnCount++;
        classTempNisn++;
        const nameKey = normalizeStudentName(student?.nama);
        if (nameKey) uniqueNisns.add(`tmp:${nameKey}`);
      } else {
        uniqueNisns.add(nisnStr);
      }

      const dob = String(student?.tanggalLahir || "").trim();
      if (!dob || dob === "-" || dob === "1900-01-01") {
        missingDobCount++;
        classMissingDob++;
      }

      if (pertemuanList.length > 0) {
        pertemuanList.forEach((p) => {
          const val = student?.nilai?.[`_presensi_${p.id}`];
          if (val) {
            classAttFilled++;
            if (statusDianggapHadir.includes(val)) {
              classAttPresent++;
            }
          }
        });
      }

      if (kolomList.length > 0) {
        let weightedScoreSum = 0;
        let filledWeightSum = 0;
        let allFilledCount = 0;
        let anyFilledCount = 0;

        kolomList.forEach((col) => {
          const { score, isFilled, isAllFilled } = getColPureScore(student, col, skema);
          if (isFilled && score !== null && !isNaN(score)) {
            const weight = Number(col.bobot) || 0;
            weightedScoreSum += score * (weight / 100);
            filledWeightSum += weight;
            anyFilledCount++;
            classCellsFilled++;
            if (isAllFilled) allFilledCount++;
          }
        });

        const isComplete = allFilledCount === kolomList.length;
        if (isComplete) {
          classCompleteCount++;
          globalCompleteStudents++;
        }

        if (anyFilledCount > 0) {
          let baseScore =
            filledWeightSum > 0
              ? weightedScoreSum / (filledWeightSum / 100)
              : weightedScoreSum;

          const totalBonus = getStudentBonusFinalPoints(student.nilai, skema);
          const katrol = Number(student.nilai?._katrol) || 0;
          const norm = Number(student.nilai?._norm) || 0;
          const finalScore = parseFloat(
            Math.min(maxCap, Math.max(0, baseScore + katrol + norm + totalBonus)).toFixed(2)
          );

          classScoreSum += finalScore;
          classGradedCount++;
          globalScoreSum += finalScore;
          globalGradedStudents++;

          globalKkmEvaluatedCount++;
          if (finalScore >= kkmVal) {
            classPassCount++;
            globalPassCount++;
          } else {
            classBelowKkmCount++;
            globalBelowKkmCount++;
          }

          if (finalScore >= thresholdA) gradeDist.A++;
          else if (finalScore >= thresholdB) gradeDist.B++;
          else if (finalScore >= thresholdC) gradeDist.C++;
          else gradeDist.D++;
        }
      }
    });

    globalGradeCellsTotal += classCellsTotal;
    globalGradeCellsFilled += classCellsFilled;
    globalAttSlots += classAttSlots;
    globalAttFilled += classAttFilled;
    globalAttPresent += classAttPresent;

    const avgScore =
      classGradedCount > 0 ? parseFloat((classScoreSum / classGradedCount).toFixed(2)) : null;
    const passRate =
      classGradedCount > 0 ? Math.round((classPassCount / classGradedCount) * 100) : null;
    const fillRate =
      classCellsTotal > 0 ? Math.round((classCellsFilled / classCellsTotal) * 100) : 0;
    const attendanceRate =
      classAttFilled > 0 ? Math.round((classAttPresent / classAttFilled) * 100) : null;

    return {
      id: kelas.id,
      nama: kelas.nama,
      mataPelajaran: kelas.mataPelajaran || "-",
      tingkatan: kelas.tingkatan,
      tahunAjaran: kelas.tahunAjaran || "-",
      semester: kelas.semester || "Ganjil",
      studentCount: siswaList.length,
      componentCount: kolomList.length,
      meetingCount: pertemuanList.length,
      kkm: kkmVal,
      hasExplicitKkm,
      avgScore,
      gradedCount: classGradedCount,
      completeCount: classCompleteCount,
      passCount: classPassCount,
      belowKkmCount: classBelowKkmCount,
      passRate,
      fillRate,
      attendanceRate,
      tempNisnCount: classTempNisn,
      missingDobCount: classMissingDob,
      isPublished: Boolean(kelas.isNilaiAkhirGenerated),
      isOlderTerm: isOlderAcademicTerm(kelas),
      needsSetup: siswaList.length === 0 || kolomList.length === 0,
    };
  });

  const overallAverage =
    globalGradedStudents > 0
      ? parseFloat((globalScoreSum / globalGradedStudents).toFixed(2))
      : null;
  const overallPassRate =
    globalKkmEvaluatedCount > 0
      ? Math.round((globalPassCount / globalKkmEvaluatedCount) * 100)
      : null;
  const overallFillRate =
    globalGradeCellsTotal > 0
      ? Math.round((globalGradeCellsFilled / globalGradeCellsTotal) * 100)
      : 0;
  const overallAttendanceRate =
    globalAttFilled > 0 ? Math.round((globalAttPresent / globalAttFilled) * 100) : null;

  // Build prioritized actionable insights
  const insights = [];

  const setupClasses = classSummaries.filter((c) => c.needsSetup);
  if (setupClasses.length > 0) {
    const sampleNames = setupClasses
      .slice(0, 3)
      .map((c) => c.nama)
      .join(", ");
    insights.push({
      id: "setup",
      severity: "warning",
      icon: "🛠️",
      title: `${setupClasses.length} Kelas Belum Siap Penuh`,
      description: `${sampleNames}${setupClasses.length > 3 ? ` (+${setupClasses.length - 3} lainnya)` : ""} masih belum memiliki daftar siswa atau komponen nilai.`,
      actionLabel: `Buka ${setupClasses[0].nama}`,
      href: `/guru/kelas/${setupClasses[0].id}`,
    });
  }

  if (globalBelowKkmCount > 0) {
    const classesWithRemedial = classSummaries
      .filter((c) => c.belowKkmCount > 0)
      .sort((a, b) => b.belowKkmCount - a.belowKkmCount);
    const topTarget = classesWithRemedial[0];
    insights.push({
      id: "below-kkm",
      severity: "danger",
      icon: "🎯",
      title: `${globalBelowKkmCount} Siswa Masih di Bawah KKM`,
      description: `Tersebar di ${classesWithRemedial.length} kelas. Terbanyak di ${topTarget.nama} (${topTarget.belowKkmCount} siswa, rata-rata ${topTarget.avgScore ?? "-"}).`,
      actionLabel: "Buka Posko Remedial",
      href: "/guru/remedial",
    });
  } else if (globalGradedStudents > 0) {
    insights.push({
      id: "all-pass",
      severity: "success",
      icon: "🏆",
      title: "Seluruh Siswa yang Dinilai Mencapai KKM",
      description: `Dari ${globalGradedStudents} siswa yang sudah memiliki nilai, 100% memenuhi ambang ketuntasan kelas masing-masing.`,
    });
  }

  const incompleteClasses = classSummaries.filter(
    (c) => !c.needsSetup && c.fillRate < 100
  );
  if (incompleteClasses.length > 0) {
    const lowestFill = [...incompleteClasses].sort((a, b) => a.fillRate - b.fillRate)[0];
    insights.push({
      id: "fill-rate",
      severity: "info",
      icon: "📝",
      title: `Kelengkapan Input Nilai Global ${overallFillRate}%`,
      description: `${incompleteClasses.length} kelas masih memiliki kolom nilai kosong. Kelengkapan terendah di ${lowestFill.nama} (${lowestFill.fillRate}%).`,
      actionLabel: `Isi Nilai ${lowestFill.nama}`,
      href: `/guru/kelas/${lowestFill.id}`,
    });
  }

  if (tempNisnCount > 0 || missingDobCount > 0) {
    const parts = [];
    if (tempNisnCount > 0) parts.push(`${tempNisnCount} NISN sementara (TMP)`);
    if (missingDobCount > 0) parts.push(`${missingDobCount} tanggal lahir kosong`);
    insights.push({
      id: "identity",
      severity: "warning",
      icon: "🆔",
      title: "Identitas Siswa Perlu Dilengkapi",
      description: `Terdapat ${parts.join(" dan ")}. Melengkapi identitas mempermudah siswa login ke portal cek nilai & sinkronisasi e-Rapor.`,
    });
  }

  const gradedClasses = classSummaries.filter((c) => c.avgScore !== null);
  if (gradedClasses.length >= 2) {
    const bestClass = [...gradedClasses].sort((a, b) => b.avgScore - a.avgScore)[0];
    insights.push({
      id: "top-class",
      severity: "success",
      icon: "🌟",
      title: `Performa Tertinggi: ${bestClass.nama}`,
      description: `Rata-rata nilai ${bestClass.avgScore} (${bestClass.mataPelajaran}) dengan tingkat ketuntasan ${bestClass.passRate ?? 0}%.`,
      actionLabel: "Lihat Kelas",
      href: `/guru/kelas/${bestClass.id}`,
    });
  }

  const olderClasses = classSummaries.filter((c) => c.isOlderTerm);
  if (olderClasses.length > 0) {
    insights.push({
      id: "older-term",
      severity: "info",
      icon: "📦",
      title: `${olderClasses.length} Kelas Berasal dari Periode Lampau`,
      description: `Kelas seperti ${olderClasses[0].nama} (${olderClasses[0].tahunAjaran} ${olderClasses[0].semester}) dapat diarsipkan jika semester sudah selesai agar daftar kelas tetap rapi.`,
    });
  }

  if (classSummaries.length > 0 && publishedClassesCount === 0 && globalGradedStudents > 0) {
    insights.push({
      id: "publish",
      severity: "info",
      icon: "🔒",
      title: "Semua Nilai Akhir Masih Mode Privat",
      description: "Belum ada kelas yang mempublikasikan Nilai Akhir ke portal siswa. Publikasikan dari halaman detail kelas bila penilaian sudah final.",
    });
  }

  return {
    filterOptions,
    summary: {
      totalClasses: classSummaries.length,
      totalActiveAll: activeAll.length,
      archivedCount: archivedCountAll,
      uniqueSubjectsCount: uniqueMapel.size,
      totalStudentEntries,
      uniqueStudentsCount: uniqueNisns.size,
      totalComponentsCount,
      totalMeetingsCount,
      publishedClassesCount,
      overallAverage,
      globalGradedStudents,
      globalCompleteStudents,
      overallPassRate,
      globalPassCount,
      globalBelowKkmCount,
      overallFillRate,
      overallAttendanceRate,
      tempNisnCount,
      missingDobCount,
      gradeDist,
    },
    insights,
    classSummaries,
  };
}
