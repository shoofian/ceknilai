export const REMEDIAL_POLICY_LABELS = {
  max_kkm: "Maksimal Nilai KKM",
  average: "Rata-rata (Murni + Perbaikan) / 2",
  max_value: "Nilai Tertinggi (Max Value)",
  actual: "Nilai Hasil Perbaikan",
};

export function getRemedialConfig(skemaPenilaian = {}) {
  const kkm = Number(skemaPenilaian?.kkm) || 75;
  const remedialPolicy = skemaPenilaian?.remedialPolicy || "max_kkm";
  const classMaxCap =
    skemaPenilaian?.maxCap !== undefined && skemaPenilaian?.maxCap !== ""
      ? Number(skemaPenilaian.maxCap)
      : 100;
  const effectiveMaxCap = Math.min(100, Math.max(kkm, isNaN(classMaxCap) ? 100 : classMaxCap));

  return {
    kkm,
    remedialPolicy,
    classMaxCap: isNaN(classMaxCap) ? 100 : classMaxCap,
    effectiveMaxCap,
  };
}

export function getCellOriginalGrade(student, colId) {
  const rawCurrent = student?.nilai?.[colId];
  const currentGrade =
    rawCurrent !== undefined && rawCurrent !== null && rawCurrent !== ""
      ? Number(rawCurrent)
      : null;

  const keyRemedial = `${colId}_remedial`;
  const remObj = student?.nilai?.[keyRemedial] || null;
  const isRemedialValid = Boolean(
    remObj &&
      remObj.nilaiAkhir !== undefined &&
      remObj.nilaiAkhir !== null &&
      currentGrade !== null &&
      Number(remObj.nilaiAkhir) === currentGrade
  );

  const originalGrade = isRemedialValid
    ? Number(remObj.nilaiAwal) || 0
    : currentGrade !== null
      ? currentGrade
      : 0;

  return {
    originalGrade,
    currentGrade,
    isBlank: !isRemedialValid && currentGrade === null,
    activeRemedial: isRemedialValid ? remObj : null,
  };
}

export function computeRemedialOrPengayaanFinal({
  nilaiAwal,
  tesInput,
  kkm,
  remedialPolicy = "max_kkm",
  effectiveMaxCap = 100,
}) {
  const awal = Number(nilaiAwal) || 0;
  const isPengayaan = awal >= kkm;

  if (
    tesInput === "" ||
    tesInput === null ||
    tesInput === undefined ||
    isNaN(Number(tesInput))
  ) {
    return {
      finalVal: awal,
      isPengayaan,
      status: null,
    };
  }

  const tes = Number(tesInput);
  let finalVal = awal;

  if (!isPengayaan) {
    if (remedialPolicy === "max_kkm") {
      finalVal = tes >= kkm ? Math.min(tes, kkm) : tes;
    } else if (remedialPolicy === "average") {
      finalVal = Math.round((awal + tes) / 2);
    } else if (remedialPolicy === "max_value") {
      finalVal = Math.max(awal, tes);
    } else if (remedialPolicy === "actual") {
      finalVal = tes;
    }
    finalVal = Math.min(finalVal, effectiveMaxCap);
    return {
      finalVal,
      isPengayaan: false,
      status: finalVal >= kkm ? "LULUS" : "BELUM LULUS",
    };
  }

  if (remedialPolicy === "average") {
    finalVal = Math.round((awal + tes) / 2);
  } else if (remedialPolicy === "actual") {
    finalVal = tes;
  } else {
    finalVal = Math.max(awal, tes);
  }
  finalVal = Math.min(finalVal, effectiveMaxCap);
  return {
    finalVal,
    isPengayaan: true,
    status: "PENGAYAAN",
  };
}

export function buildRemedialCellPayload({
  student,
  colId,
  tesInput,
  skemaPenilaian = {},
}) {
  const { kkm, remedialPolicy, effectiveMaxCap } = getRemedialConfig(skemaPenilaian);
  const { originalGrade, isBlank, activeRemedial } = getCellOriginalGrade(student, colId);
  const keyRemedial = `${colId}_remedial`;

  if (tesInput === "" || tesInput === null || tesInput === undefined) {
    if (!activeRemedial) {
      return null;
    }
    return {
      [colId]: isBlank ? null : originalGrade,
      [keyRemedial]: null,
    };
  }

  if (isBlank) {
    return null;
  }

  const numTes = Number(tesInput);
  if (isNaN(numTes) || numTes < 0 || numTes > 100) {
    return null;
  }

  const { finalVal, isPengayaan, status } = computeRemedialOrPengayaanFinal({
    nilaiAwal: originalGrade,
    tesInput: numTes,
    kkm,
    remedialPolicy,
    effectiveMaxCap,
  });

  return {
    [colId]: finalVal,
    [keyRemedial]: {
      nilaiAwal: originalGrade,
      nilaiTes: numTes,
      nilaiAkhir: finalVal,
      status,
      catatan: isPengayaan
        ? "Telah mengikuti program pengayaan"
        : "Telah mengikuti tes remedial",
      tanggal: activeRemedial?.tanggal || new Date().toISOString().split("T")[0],
    },
  };
}

export function recalculateAllRemedialUpdates({
  siswaList = [],
  assessmentColIds = [],
  skemaPenilaian = {},
}) {
  const { kkm, remedialPolicy, effectiveMaxCap } = getRemedialConfig(skemaPenilaian);
  const updates = [];
  let changedCount = 0;

  const updatedSiswaList = siswaList.map((student) => {
    const nilaiPatch = {};
    const nextNilai = { ...(student.nilai || {}) };
    let studentChanged = false;

    assessmentColIds.forEach((colId) => {
      const { originalGrade, activeRemedial } = getCellOriginalGrade(student, colId);
      if (!activeRemedial || activeRemedial.nilaiTes === undefined || activeRemedial.nilaiTes === null) {
        return;
      }

      const { finalVal, status } = computeRemedialOrPengayaanFinal({
        nilaiAwal: originalGrade,
        tesInput: activeRemedial.nilaiTes,
        kkm,
        remedialPolicy,
        effectiveMaxCap,
      });

      const keyRemedial = `${colId}_remedial`;
      const updatedRec = {
        ...activeRemedial,
        nilaiAwal: originalGrade,
        nilaiAkhir: finalVal,
        status: status || activeRemedial.status,
      };

      if (
        Number(activeRemedial.nilaiAkhir) !== finalVal ||
        activeRemedial.status !== updatedRec.status
      ) {
        nilaiPatch[colId] = finalVal;
        nilaiPatch[keyRemedial] = updatedRec;
        nextNilai[colId] = finalVal;
        nextNilai[keyRemedial] = updatedRec;
        studentChanged = true;
        changedCount++;
      }
    });

    if (studentChanged) {
      updates.push({ nisn: student.nisn, nilai: nilaiPatch });
      return { ...student, nilai: nextNilai };
    }
    return student;
  });

  return { updates, updatedSiswaList, changedCount };
}

export function buildResetAllRemedialUpdates({
  siswaList = [],
  assessmentColIds = [],
}) {
  const updates = [];
  let resetCount = 0;

  const updatedSiswaList = siswaList.map((student) => {
    const nilaiPatch = {};
    const nextNilai = { ...(student.nilai || {}) };
    let studentChanged = false;

    assessmentColIds.forEach((colId) => {
      const { originalGrade, activeRemedial } = getCellOriginalGrade(student, colId);
      if (!activeRemedial) return;

      const keyRemedial = `${colId}_remedial`;
      nilaiPatch[colId] = originalGrade;
      nilaiPatch[keyRemedial] = null;
      nextNilai[colId] = originalGrade;
      delete nextNilai[keyRemedial];
      studentChanged = true;
      resetCount++;
    });

    if (studentChanged) {
      updates.push({ nisn: student.nisn, nilai: nilaiPatch });
      return { ...student, nilai: nextNilai };
    }
    return student;
  });

  return { updates, updatedSiswaList, resetCount };
}
