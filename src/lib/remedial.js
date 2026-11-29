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
  const rawRemCap = skemaPenilaian?.remedialMaxCap ?? classMaxCap;
  const effectiveMaxCap =
    rawRemCap === "" || isNaN(Number(rawRemCap))
      ? classMaxCap
      : Math.min(100, Math.max(kkm, Number(rawRemCap)));

  return {
    kkm,
    remedialPolicy,
    classMaxCap,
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
