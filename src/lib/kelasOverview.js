import { getColPureScore } from "@/lib/normalisasi";
import { getStudentBonusFinalPoints, getStudentTotalStarsCount } from "@/lib/bonusStars";
import { isTemporaryNisn, normalizeStudentName } from "@/lib/studentIdentity";
import { isOlderAcademicTerm } from "@/lib/semesterPhase";
import { roundScore } from "@/lib/gradeFormat";

/**
 * Compute comprehensive per-class and aggregate statistics, top/bottom students,
 * attendance breakdown, subject breakdown, and actionable insights across classes.
 */
export function computeAllClassesOverview(allClasses = [], filters = {}) {
  const {
    tahunAjaran = "Semua",
    semester = "Semua",
    mataPelajaran = "Semua",
    includeArchived = false,
  } = filters;

  const archivedCountAll = (allClasses || []).filter((k) => k?.archived).length;
  const activeAll = includeArchived
    ? (allClasses || []).filter(Boolean)
    : (allClasses || []).filter((k) => k && !k.archived);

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
  const attCounts = { H: 0, I: 0, S: 0, A: 0, D: 0 };
  const subjectMap = new Map();
  const gradedEntries = [];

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

  let totalBonusStars = 0;
  let adjustedStudentsCount = 0;
  let remedialEntriesCount = 0;
  let notesCount = 0;

  const classSummaries = filteredClasses.map((kelas) => {
    const siswaList = Array.isArray(kelas.siswa) ? kelas.siswa : [];
    const kolomList = Array.isArray(kelas.kolomNilai) ? kelas.kolomNilai : [];
    const skema = kelas.skemaPenilaian || {};
    const pertemuanList = Array.isArray(skema.pertemuan) ? skema.pertemuan : [];
    const statusDianggapHadir = skema?.presensi?.statusHitung || ["H"];

    const hasExplicitKkm =
      skema.kkm !== undefined && skema.kkm !== null && skema.kkm !== "" && !isNaN(Number(skema.kkm));
    const kkmVal = hasExplicitKkm ? Number(skema.kkm) : 75;
    const maxCap = Number(skema.maxCap) || 100;
    const thresholdA = skema.A !== undefined && skema.A !== "" ? Number(skema.A) : 85;
    const thresholdB = skema.B !== undefined && skema.B !== "" ? Number(skema.B) : 75;
    const thresholdC = skema.C !== undefined && skema.C !== "" ? Number(skema.C) : 65;

    const mapelLabel = kelas.mataPelajaran || "-";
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
    const classCellsTotal = siswaList.length * kolomList.length;
    let classAttPresent = 0;
    let classAttFilled = 0;
    let classAttAlpha = 0;
    const classAttSlots = siswaList.length * pertemuanList.length;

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

      if (student?.catatan && String(student.catatan).trim() !== "") {
        notesCount++;
      }

      const starsCount = getStudentTotalStarsCount(student?.nilai);
      totalBonusStars += starsCount;

      const katrolVal = Number(student?.nilai?._katrol) || 0;
      const normVal = Number(student?.nilai?._norm) || 0;
      if (katrolVal !== 0 || normVal !== 0) {
        adjustedStudentsCount++;
      }

      if (student?.nilai) {
        Object.keys(student.nilai).forEach((k) => {
          if (k.endsWith("_remedial") && student.nilai[k]) {
            remedialEntriesCount++;
          }
        });
      }

      let studentAttPct = null;
      if (pertemuanList.length > 0) {
        let sAttFilled = 0;
        let sAttPresent = 0;
        pertemuanList.forEach((p) => {
          const val = student?.nilai?.[`_presensi_${p.id}`];
          if (val) {
            classAttFilled++;
            sAttFilled++;
            if (attCounts[val] !== undefined) {
              attCounts[val]++;
            }
            if (val === "A") {
              classAttAlpha++;
            }
            if (statusDianggapHadir.includes(val)) {
              classAttPresent++;
              sAttPresent++;
            }
          }
        });
        if (sAttFilled > 0) {
          studentAttPct = Math.round((sAttPresent / sAttFilled) * 100);
        }
      }

      if (kolomList.length > 0) {
        let weightedScoreSum = 0;
        let allFilledCount = 0;
        let anyFilledCount = 0;

        kolomList.forEach((col) => {
          const { score, isFilled, isAllFilled } = getColPureScore(student, col, skema);
          if (isFilled && score !== null && !isNaN(score)) {
            const weight = Number(col.bobot) || 0;
            weightedScoreSum += score * (weight / 100);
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

        const totalBonus = getStudentBonusFinalPoints(student.nilai, skema);
        if (anyFilledCount > 0 || katrolVal !== 0 || normVal !== 0 || totalBonus !== 0) {
          // Gunakan akumulasi terbobot langsung sesuai perhitungan Nilai Akhir di Buku Nilai
          const finalScore = roundScore(
            Math.min(maxCap, Math.max(0, weightedScoreSum + katrolVal + normVal + totalBonus))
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

          let predikat = "D";
          if (finalScore >= thresholdA) {
            gradeDist.A++;
            predikat = skema.statusA || "A";
          } else if (finalScore >= thresholdB) {
            gradeDist.B++;
            predikat = skema.statusB || "B";
          } else if (finalScore >= thresholdC) {
            gradeDist.C++;
            predikat = skema.statusC || "C";
          } else {
            gradeDist.D++;
            predikat = skema.statusD || "D";
          }

          gradedEntries.push({
            nisn: nisnStr,
            nama: student?.nama || "Tanpa Nama",
            kelasId: kelas.id,
            kelasNama: kelas.nama,
            mataPelajaran: mapelLabel,
            finalScore,
            kkm: kkmVal,
            belowKkm: finalScore < kkmVal,
            isComplete,
            filledComponents: allFilledCount,
            totalComponents: kolomList.length,
            predikat,
            starsCount,
            attendancePct: studentAttPct,
          });
        }
      }
    });

    globalGradeCellsTotal += classCellsTotal;
    globalGradeCellsFilled += classCellsFilled;
    globalAttSlots += classAttSlots;
    globalAttFilled += classAttFilled;
    globalAttPresent += classAttPresent;

    const avgScore =
      classGradedCount > 0 ? roundScore(classScoreSum / classGradedCount) : null;
    const passRate =
      classGradedCount > 0 ? Math.round((classPassCount / classGradedCount) * 100) : null;
    const fillRate =
      classCellsTotal > 0 ? Math.round((classCellsFilled / classCellsTotal) * 100) : 0;
    const attendanceRate =
      classAttFilled > 0 ? Math.round((classAttPresent / classAttFilled) * 100) : null;

    // Aggregate per-subject stats
    if (!subjectMap.has(mapelLabel)) {
      subjectMap.set(mapelLabel, {
        mataPelajaran: mapelLabel,
        classCount: 0,
        studentCount: 0,
        gradedCount: 0,
        scoreSum: 0,
        passCount: 0,
      });
    }
    const subj = subjectMap.get(mapelLabel);
    subj.classCount += 1;
    subj.studentCount += siswaList.length;
    subj.gradedCount += classGradedCount;
    subj.scoreSum += classScoreSum;
    subj.passCount += classPassCount;

    return {
      id: kelas.id,
      nama: kelas.nama,
      mataPelajaran: mapelLabel,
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
      attAlphaCount: classAttAlpha,
      tempNisnCount: classTempNisn,
      missingDobCount: classMissingDob,
      isPublished: Boolean(kelas.isNilaiAkhirGenerated),
      isOlderTerm: isOlderAcademicTerm(kelas),
      needsSetup: siswaList.length === 0 || kolomList.length === 0,
    };
  });

  // Top 5 Highest and Bottom 5 Lowest students
  const sortedHighest = [...gradedEntries].sort((a, b) => {
    if (b.finalScore !== a.finalScore) return b.finalScore - a.finalScore;
    if (a.isComplete !== b.isComplete) return a.isComplete ? -1 : 1;
    return (a.nama || "").localeCompare(b.nama || "");
  });
  const top5Students = sortedHighest.slice(0, 5);

  const sortedLowest = [...gradedEntries].sort((a, b) => {
    if (a.finalScore !== b.finalScore) return a.finalScore - b.finalScore;
    if (a.isComplete !== b.isComplete) return a.isComplete ? -1 : 1;
    return (a.nama || "").localeCompare(b.nama || "");
  });
  const bottom5Students = sortedLowest.slice(0, 5);

  const highestScore = sortedHighest.length > 0 ? sortedHighest[0].finalScore : null;
  const lowestScore = sortedLowest.length > 0 ? sortedLowest[0].finalScore : null;

  let medianScore = null;
  if (sortedLowest.length > 0) {
    const mid = Math.floor(sortedLowest.length / 2);
    medianScore =
      sortedLowest.length % 2 === 1
        ? sortedLowest[mid].finalScore
        : roundScore((sortedLowest[mid - 1].finalScore + sortedLowest[mid].finalScore) / 2);
  }

  const subjectBreakdown = Array.from(subjectMap.values())
    .map((s) => ({
      mataPelajaran: s.mataPelajaran,
      classCount: s.classCount,
      studentCount: s.studentCount,
      gradedCount: s.gradedCount,
      avgScore: s.gradedCount > 0 ? roundScore(s.scoreSum / s.gradedCount) : null,
      passRate: s.gradedCount > 0 ? Math.round((s.passCount / s.gradedCount) * 100) : null,
    }))
    .sort((a, b) => (b.avgScore ?? -1) - (a.avgScore ?? -1));

  const overallAverage =
    globalGradedStudents > 0
      ? roundScore(globalScoreSum / globalGradedStudents)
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
  const avgStudentsPerClass =
    classSummaries.length > 0
      ? parseFloat((totalStudentEntries / classSummaries.length).toFixed(1))
      : 0;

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
      title: `${globalBelowKkmCount} Entri Nilai Masih di Bawah KKM`,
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
      description: `Dari ${globalGradedStudents} entri nilai siswa yang terisi, 100% memenuhi KKM kelas masing-masing.`,
    });
  }

  const classesLowAtt = classSummaries
    .filter((c) => c.attendanceRate !== null && c.attendanceRate < 85)
    .sort((a, b) => a.attendanceRate - b.attendanceRate);
  if (classesLowAtt.length > 0) {
    const worstAtt = classesLowAtt[0];
    insights.push({
      id: "low-attendance",
      severity: "warning",
      icon: "📅",
      title: `Kehadiran Perlu Perhatian di ${classesLowAtt.length} Kelas`,
      description: `Kehadiran terendah di ${worstAtt.nama} (${worstAtt.attendanceRate}% hadir${worstAtt.attAlphaCount > 0 ? `, ${worstAtt.attAlphaCount} kali Alpha` : ""}).`,
      actionLabel: `Cek Presensi ${worstAtt.nama}`,
      href: `/guru/kelas/${worstAtt.id}`,
    });
  } else if (attCounts.A > 0) {
    insights.push({
      id: "alpha-count",
      severity: "info",
      icon: "📋",
      title: `Tercatat ${attCounts.A} Kejadian Alpha (Tanpa Keterangan)`,
      description: `Dari total ${globalAttFilled} catatan presensi di ${totalMeetingsCount} pertemuan (${attCounts.S} Sakit, ${attCounts.I} Izin).`,
    });
  }

  const classesNoAttendance = classSummaries.filter(
    (c) => !c.needsSetup && c.meetingCount === 0
  );
  if (classesNoAttendance.length > 0) {
    insights.push({
      id: "no-attendance",
      severity: "info",
      icon: "⚡",
      title: `${classesNoAttendance.length} Kelas Belum Memiliki Pertemuan Presensi`,
      description: `Kelas seperti ${classesNoAttendance[0].nama} belum mencatat daftar hadir pertemuan apa pun.`,
      actionLabel: `Buka ${classesNoAttendance[0].nama}`,
      href: `/guru/kelas/${classesNoAttendance[0].id}`,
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
      description: `${incompleteClasses.length} kelas masih memiliki kolom nilai kosong. Terendah di ${lowestFill.nama} (${lowestFill.fillRate}%).`,
      actionLabel: `Isi Nilai ${lowestFill.nama}`,
      href: `/guru/kelas/${lowestFill.id}`,
    });
  }

  const gradedClasses = classSummaries.filter((c) => c.avgScore !== null);
  if (gradedClasses.length >= 2) {
    const sortedByAvg = [...gradedClasses].sort((a, b) => b.avgScore - a.avgScore);
    const bestClass = sortedByAvg[0];
    const lowestClass = sortedByAvg[sortedByAvg.length - 1];
    insights.push({
      id: "top-class",
      severity: "success",
      icon: "🌟",
      title: `Performa Tertinggi: ${bestClass.nama}`,
      description: `Rata-rata ${bestClass.avgScore} (${bestClass.mataPelajaran}) dengan ketuntasan ${bestClass.passRate ?? 0}%.`,
      actionLabel: "Lihat Kelas",
      href: `/guru/kelas/${bestClass.id}`,
    });
    if (lowestClass.id !== bestClass.id && bestClass.avgScore - lowestClass.avgScore >= 5) {
      insights.push({
        id: "lowest-class",
        severity: "warning",
        icon: "📉",
        title: `Rata-rata Terendah: ${lowestClass.nama}`,
        description: `Rata-rata ${lowestClass.avgScore} (selisih ${roundScore(bestClass.avgScore - lowestClass.avgScore)} poin dari ${bestClass.nama}), ketuntasan ${lowestClass.passRate ?? 0}%.`,
        actionLabel: "Tinjau Kelas",
        href: `/guru/kelas/${lowestClass.id}`,
      });
    }
  }

  if (highestScore !== null && lowestScore !== null && highestScore - lowestScore >= 35) {
    insights.push({
      id: "score-spread",
      severity: "info",
      icon: "📊",
      title: `Rentang Nilai Cukup Lebar (${lowestScore} – ${highestScore})`,
      description: `Selisih ${roundScore(highestScore - lowestScore)} poin antara nilai tertinggi dan terendah (median ${medianScore}). Pertimbangkan pengayaan & pendampingan terfokus.`,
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
      description: `Terdapat ${parts.join(" dan ")}. Melengkapi identitas mempermudah login portal cek nilai & sinkronisasi e-Rapor.`,
      actionLabel: "Lengkapi di e-Rapor",
      href: "/guru/erapor",
    });
  }

  if (totalBonusStars > 0 || adjustedStudentsCount > 0) {
    const details = [];
    if (totalBonusStars > 0) details.push(`${totalBonusStars} bintang bonus keaktifan`);
    if (adjustedStudentsCount > 0) details.push(`${adjustedStudentsCount} siswa memiliki penyesuaian katrol/normalisasi`);
    if (remedialEntriesCount > 0) details.push(`${remedialEntriesCount} riwayat remedial`);
    insights.push({
      id: "adjustments",
      severity: "success",
      icon: "✨",
      title: "Aktivitas Apresiasi & Penyesuaian Nilai",
      description: `Tercatat ${details.join(", ")} di seluruh kelas aktif.`,
    });
  }

  const olderClasses = classSummaries.filter((c) => c.isOlderTerm);
  if (olderClasses.length > 0) {
    insights.push({
      id: "older-term",
      severity: "warning",
      icon: "📦",
      title: `${olderClasses.length} Kelas dari Periode Lampau`,
      description: `Kelas seperti ${olderClasses[0].nama} (${olderClasses[0].tahunAjaran} ${olderClasses[0].semester}) dapat diarsipkan jika semester sudah selesai.`,
      actionLabel: "Tutup / Arsipkan",
      href: "/guru/arsip",
      actionType: "open-wizard-finalize",
    });
  }

  if (classSummaries.length > 0 && publishedClassesCount === 0 && globalGradedStudents > 0) {
    insights.push({
      id: "publish",
      severity: "info",
      icon: "🔒",
      title: "Semua Nilai Akhir Masih Mode Privat",
      description: "Belum ada kelas yang mempublikasikan Nilai Akhir ke portal siswa. Publikasikan bila nilai akhir sudah siap.",
      actionLabel: "Rilis Nilai Akhir",
      actionType: "open-wizard-finalize",
    });
  }

  const severityOrder = { danger: 0, warning: 1, info: 2, success: 3 };
  insights.sort(
    (a, b) => (severityOrder[a.severity] ?? 9) - (severityOrder[b.severity] ?? 9)
  );

  return {
    filterOptions,
    summary: {
      totalClasses: classSummaries.length,
      totalActiveAll: activeAll.length,
      archivedCount: archivedCountAll,
      uniqueSubjectsCount: uniqueMapel.size,
      totalStudentEntries,
      uniqueStudentsCount: uniqueNisns.size,
      avgStudentsPerClass,
      totalComponentsCount,
      totalMeetingsCount,
      publishedClassesCount,
      overallAverage,
      medianScore,
      highestScore,
      lowestScore,
      globalGradedStudents,
      globalCompleteStudents,
      overallPassRate,
      globalPassCount,
      globalBelowKkmCount,
      overallFillRate,
      overallAttendanceRate,
      globalAttFilled,
      globalAttSlots,
      attCounts,
      tempNisnCount,
      missingDobCount,
      totalBonusStars,
      adjustedStudentsCount,
      remedialEntriesCount,
      notesCount,
      gradeDist,
    },
    top5Students,
    bottom5Students,
    subjectBreakdown,
    insights,
    classSummaries,
  };
}
