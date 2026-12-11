import { getBonusStarWeight, getStudentBonusFinalPoints } from "@/lib/bonusStars";
import { recalculateAllRemedialUpdates } from "@/lib/remedial";

export const NORM_METHOD_LABELS = {
  linear: "Tambah Poin Rata",
  minmax: "Tarik Rentang (Min-Max)",
  scalemax: "Patok Nilai Puncak",
  rescale: "Konversi Skala 0–100",
};

const VALID_NORM_METHODS = new Set(["linear", "minmax", "scalemax", "rescale"]);

export function normalizeExcludedNisns(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const result = [];
  list.forEach((item) => {
    const val = item === null || item === undefined ? "" : String(item).trim();
    if (val && !seen.has(val)) {
      seen.add(val);
      result.push(val);
    }
  });
  return result;
}

export function isValidNormConfig(config) {
  if (!config || !VALID_NORM_METHODS.has(config.method)) return false;

  if (config.method === "linear") {
    return (
      config.linearPoin !== "" &&
      config.linearPoin !== undefined &&
      config.linearPoin !== null &&
      !isNaN(Number(config.linearPoin))
    );
  }
  if (config.method === "minmax") {
    return (
      config.minTarget !== "" &&
      config.minTarget !== undefined &&
      config.minTarget !== null &&
      config.maxTarget !== "" &&
      config.maxTarget !== undefined &&
      config.maxTarget !== null &&
      !isNaN(Number(config.minTarget)) &&
      !isNaN(Number(config.maxTarget))
    );
  }
  if (config.method === "scalemax") {
    return (
      config.maxOnlyTarget !== "" &&
      config.maxOnlyTarget !== undefined &&
      config.maxOnlyTarget !== null &&
      !isNaN(Number(config.maxOnlyTarget)) &&
      Number(config.maxOnlyTarget) > 0
    );
  }
  if (config.method === "rescale") {
    return (
      config.rescaleMin !== "" &&
      config.rescaleMin !== undefined &&
      config.rescaleMin !== null &&
      config.rescaleMax !== "" &&
      config.rescaleMax !== undefined &&
      config.rescaleMax !== null &&
      !isNaN(Number(config.rescaleMin)) &&
      !isNaN(Number(config.rescaleMax)) &&
      Number(config.rescaleMin) >= 0 &&
      Number(config.rescaleMax) <= 100 &&
      Number(config.rescaleMax) > Number(config.rescaleMin)
    );
  }
  return false;
}

export function buildNormConfigPayload(config) {
  if (!isValidNormConfig(config)) return null;

  const payload = {
    method: config.method,
    bonusMode: config.bonusMode === "after" ? "after" : "include",
    updatedAt: config.updatedAt || new Date().toISOString(),
  };

  if (config.method === "linear") {
    payload.linearPoin = Number(config.linearPoin);
  } else if (config.method === "minmax") {
    payload.minTarget = Number(config.minTarget);
    payload.maxTarget = Number(config.maxTarget);
  } else if (config.method === "scalemax") {
    payload.maxOnlyTarget = Number(config.maxOnlyTarget);
  } else if (config.method === "rescale") {
    payload.rescaleMin = Number(config.rescaleMin);
    payload.rescaleMax = Number(config.rescaleMax);
  }

  if (Number.isFinite(Number(config.appliedMinBase))) {
    payload.appliedMinBase = Number(config.appliedMinBase);
  }
  if (Number.isFinite(Number(config.appliedMaxBase))) {
    payload.appliedMaxBase = Number(config.appliedMaxBase);
  }
  if (config.appliedBaseByNisn && typeof config.appliedBaseByNisn === "object") {
    const cleanMap = {};
    Object.entries(config.appliedBaseByNisn).forEach(([k, v]) => {
      const num = Number(v);
      if (Number.isFinite(num)) cleanMap[String(k)] = num;
    });
    if (Object.keys(cleanMap).length > 0) {
      payload.appliedBaseByNisn = cleanMap;
    }
  }

  const cleanExcluded = normalizeExcludedNisns(config.excludedNisns);
  if (cleanExcluded.length > 0) {
    payload.excludedNisns = cleanExcluded;
  }

  return payload;
}

export function buildNormSnapshotFromPreview(previewData) {
  if (!previewData || !Array.isArray(previewData.computedPreview) || previewData.computedPreview.length === 0) {
    return null;
  }
  const appliedBaseByNisn = {};
  previewData.computedPreview.forEach((s) => {
    if (s.isExcluded) return;
    const baseNum = Number(s.normBase);
    if (Number.isFinite(baseNum)) {
      appliedBaseByNisn[String(s.nisn)] = baseNum;
    }
  });
  return {
    appliedMinBase: Number.isFinite(Number(previewData.minBase)) ? Number(previewData.minBase) : 0,
    appliedMaxBase: Number.isFinite(Number(previewData.maxBase)) ? Number(previewData.maxBase) : 0,
    appliedBaseByNisn,
  };
}

export function formatNormConfigSummary(config) {
  if (!isValidNormConfig(config)) return null;

  if (config.method === "linear") {
    const val = Number(config.linearPoin);
    return `Tambah Poin Rata (${val >= 0 ? `+${val}` : val} poin)`;
  }
  if (config.method === "minmax") {
    return `Tarik Rentang ${config.minTarget}–${config.maxTarget}`;
  }
  if (config.method === "scalemax") {
    return `Patok Nilai Puncak (${config.maxOnlyTarget})`;
  }
  if (config.method === "rescale") {
    return `Konversi Skala 0–100 → ${config.rescaleMin}–${config.rescaleMax}`;
  }
  return null;
}

export function getColPureScore(student, col, skemaPenilaian = {}) {
  if (col.isPresensi) {
    const pertemuanList = skemaPenilaian?.pertemuan || [];
    const totalP = pertemuanList.length;
    if (totalP === 0) return { score: null, isFilled: false, isAllFilled: false };

    const statusDianggapHadir = skemaPenilaian?.presensi?.statusHitung || ["H"];
    let countHadir = 0;
    let totalDiisi = 0;
    pertemuanList.forEach((p) => {
      const val = student.nilai?.[`_presensi_${p.id}`];
      if (val) {
        totalDiisi++;
        if (statusDianggapHadir.includes(val)) countHadir++;
      }
    });
    if (totalDiisi === 0) return { score: null, isFilled: false, isAllFilled: false };
    return {
      score: (countHadir / totalP) * 100,
      isFilled: true,
      isAllFilled: true,
    };
  }

  if (col.isGroup && col.subKolom) {
    let subTotal = 0;
    let subFilledCount = 0;
    let subFilledWeight = 0;

    col.subKolom.forEach((sub) => {
      const sc = student.nilai?.[sub.id];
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

    const score =
      col.hitungMetode === "persentase"
        ? subFilledWeight > 0
          ? subTotal / subFilledWeight
          : 0
        : subTotal / subFilledCount;

    return {
      score,
      isFilled: true,
      isAllFilled: subFilledCount === col.subKolom.length,
    };
  }

  const sc = student.nilai?.[col.id];
  const isFilled = sc !== undefined && sc !== null && sc !== "";
  return {
    score: isFilled ? Number(sc) : null,
    isFilled,
    isAllFilled: isFilled,
  };
}

export function computeNormalizationPreview(kelas, config, getColScoreFn = null) {
  const siswaList = kelas?.siswa || [];
  const kolomNilai = kelas?.kolomNilai || [];
  const skema = kelas?.skemaPenilaian || {};
  const excludedNisns = normalizeExcludedNisns(config?.excludedNisns);
  const excludedSet = new Set(excludedNisns);

  if (siswaList.length === 0) {
    return {
      previewList: [],
      computedPreview: [],
      minBase: 0,
      maxBase: 0,
      hasAnyBonusStars: false,
      katrolStudentsCount: 0,
      includedCount: 0,
      excludedCount: 0,
      excludedNisns,
      isParamReady: isValidNormConfig(config),
      avgCurrent: "0.00",
      avgPredictedFinal: "-",
      clippedCount: 0,
    };
  }

  const hasBonusPointsFeature = Boolean(skema.enableBonusStars && skema.bonusStarsAddToFinal !== false);
  const effectiveBonusMode = hasBonusPointsFeature ? (config?.bonusMode === "after" ? "after" : "include") : "after";
  const maxCap = Number(skema.maxCap) || 100;
  const resetExistingKatrol = Boolean(config?.resetExistingKatrol);

  const previewList = siswaList.map((student) => {
    let totalMurni = 0;
    let filledColCount = 0;
    kolomNilai.forEach((col) => {
      const { score, isFilled, isAllFilled } = getColScoreFn
        ? getColScoreFn(student, col, null)
        : getColPureScore(student, col, skema);
      if (isFilled) {
        totalMurni += score * (col.bobot / 100);
      }
      if (isAllFilled) {
        filledColCount++;
      }
    });

    const totalPoinBonus = hasBonusPointsFeature ? getStudentBonusFinalPoints(student.nilai, skema) : 0;

    totalMurni = parseFloat(totalMurni.toFixed(2));
    const normBase =
      effectiveBonusMode === "include"
        ? parseFloat((totalMurni + totalPoinBonus).toFixed(2))
        : totalMurni;
    const katrolLama = Number(student.nilai?._katrol) || 0;
    const effectiveKatrolAfter = resetExistingKatrol ? 0 : katrolLama;
    const normLama = Number(student.nilai?._norm) || 0;
    const finalCurrent = parseFloat(
      Math.min(maxCap, Math.max(0, totalMurni + katrolLama + normLama + totalPoinBonus)).toFixed(2)
    );
    const isExcluded = excludedSet.has(String(student.nisn));
    const isComplete = kolomNilai.length === 0 || filledColCount >= kolomNilai.length;

    return {
      nisn: student.nisn,
      nama: student.nama,
      totalMurni,
      totalPoinBonus,
      normBase,
      katrolLama,
      effectiveKatrolAfter,
      normLama,
      finalCurrent,
      isExcluded,
      isComplete,
    };
  });

  const includedList = previewList.filter((s) => !s.isExcluded);
  const allBase = includedList.map((s) => s.normBase);
  const minBase = allBase.length > 0 ? Math.min(...allBase) : 0;
  const maxBase = allBase.length > 0 ? Math.max(...allBase) : 0;
  const hasAnyBonusStars = previewList.some((s) => s.totalPoinBonus > 0);
  const katrolStudentsCount = previewList.filter((s) => s.katrolLama !== 0).length;
  const includedCount = includedList.length;
  const excludedCount = previewList.length - includedCount;
  const isParamReady = isValidNormConfig(config);

  const computedPreview = previewList.map((s) => {
    if (!isParamReady) {
      return {
        ...s,
        normalizedScore: null,
        predictedFinal: null,
        newDelta: null,
        isClippedByCap: false,
      };
    }

    if (s.isExcluded) {
      const rawUnnormalizedFinal = s.totalMurni + s.totalPoinBonus + s.effectiveKatrolAfter;
      const predictedFinal = parseFloat(Math.min(maxCap, Math.max(0, rawUnnormalizedFinal)).toFixed(2));
      return {
        ...s,
        normalizedScore: s.normBase,
        predictedFinal,
        newDelta: 0,
        isClippedByCap: rawUnnormalizedFinal > maxCap,
      };
    }

    let rawNormalized = s.normBase;
    if (config.method === "linear") {
      rawNormalized = s.normBase + (Number(config.linearPoin) || 0);
    } else if (config.method === "minmax") {
      const minT = Number(config.minTarget);
      const maxT = Number(config.maxTarget);
      if (maxBase === minBase) {
        rawNormalized = minT;
      } else {
        rawNormalized = minT + ((s.normBase - minBase) / (maxBase - minBase)) * (maxT - minT);
      }
    } else if (config.method === "scalemax") {
      const maxT = Number(config.maxOnlyTarget);
      if (maxBase === 0) {
        rawNormalized = 0;
      } else {
        rawNormalized = (s.normBase / maxBase) * maxT;
      }
    } else if (config.method === "rescale") {
      const minB = Number(config.rescaleMin);
      const maxB = Number(config.rescaleMax);
      const cappedRatio = Math.min(100, Math.max(0, s.normBase)) / 100;
      rawNormalized = Math.min(maxB, Math.round(minB + cappedRatio * (maxB - minB)));
    }

    const clampedNormalized = parseFloat(Math.min(maxCap, Math.max(0, rawNormalized)).toFixed(2));
    const newDelta = parseFloat((clampedNormalized - s.normBase).toFixed(2));
    const extraBonusAfter = effectiveBonusMode === "after" ? s.totalPoinBonus : 0;
    const rawPredictedFinal = clampedNormalized + extraBonusAfter + s.effectiveKatrolAfter;
    const isClippedByCap = rawPredictedFinal > maxCap || rawNormalized > maxCap;
    const predictedFinal = parseFloat(Math.min(maxCap, Math.max(0, rawPredictedFinal)).toFixed(2));

    return {
      ...s,
      normalizedScore: clampedNormalized,
      predictedFinal,
      newDelta,
      isClippedByCap,
    };
  });

  const avgCurrent = (
    computedPreview.reduce((sum, s) => sum + s.finalCurrent, 0) / computedPreview.length
  ).toFixed(2);
  const avgPredictedFinal = isParamReady
    ? (computedPreview.reduce((sum, s) => sum + (s.predictedFinal || 0), 0) / computedPreview.length).toFixed(2)
    : "-";
  const clippedCount = isParamReady ? computedPreview.filter((s) => s.isClippedByCap && !s.isExcluded).length : 0;

  return {
    previewList,
    computedPreview,
    minBase,
    maxBase,
    hasAnyBonusStars,
    katrolStudentsCount,
    includedCount,
    excludedCount,
    excludedNisns,
    isParamReady,
    avgCurrent,
    avgPredictedFinal,
    clippedCount,
  };
}

export function extractAssessmentColIds(kolomNilai = []) {
  const ids = [];
  (kolomNilai || []).forEach((col) => {
    if (col.isPresensi) return;
    if (col.isGroup && Array.isArray(col.subKolom)) {
      col.subKolom.forEach((sub) => {
        if (!sub.isPresensi && sub.id) ids.push(sub.id);
      });
    } else if (col.id) {
      ids.push(col.id);
    }
  });
  return ids;
}

/**
 * Applies selected advanced rules from sourceSkema onto a full target class object
 * and persists skemaPenilaian + student _norm/remedial updates via API.
 */
export async function applyAdvancedRulesToTargetClass({
  targetKelas,
  sourceSkema = {},
  rules = { remedial: true, bonus: true, normalisasi: true, maxCap: true },
}) {
  const targetSkema = targetKelas?.skemaPenilaian || {};
  const nextSkema = { ...targetSkema };
  const prevMaxCap = Number(targetSkema.maxCap ?? 100);
  const prevPolicy = targetSkema.remedialPolicy || "max_kkm";

  if (rules.remedial) {
    nextSkema.enableRemedial = sourceSkema.enableRemedial !== false;
    nextSkema.remedialPolicy = sourceSkema.remedialPolicy || "max_kkm";
  }

  if (rules.bonus) {
    nextSkema.enableBonusStars = Boolean(sourceSkema.enableBonusStars);
    nextSkema.bonusStarsAddToFinal = sourceSkema.bonusStarsAddToFinal !== false;
    nextSkema.bonusStarWeight = getBonusStarWeight(sourceSkema);
  }

  if (rules.maxCap) {
    const rawCap = sourceSkema.maxCap !== undefined && sourceSkema.maxCap !== "" ? Number(sourceSkema.maxCap) : 100;
    nextSkema.maxCap = !isNaN(rawCap) && rawCap >= 50 && rawCap <= 100 ? rawCap : 100;
  }

  const rawSrcNormConfig = isValidNormConfig(sourceSkema.normConfig) ? sourceSkema.normConfig : null;
  const srcNormConfig = rawSrcNormConfig
    ? buildNormConfigPayload({
        ...rawSrcNormConfig,
        excludedNisns: [],
        appliedMinBase: undefined,
        appliedMaxBase: undefined,
        appliedBaseByNisn: undefined,
        updatedAt: new Date().toISOString(),
      })
    : null;
  if (rules.normalisasi) {
    if (srcNormConfig) {
      nextSkema.normConfig = srcNormConfig;
    } else {
      delete nextSkema.normConfig;
    }
  }

  // 1. Update target class skemaPenilaian
  const resSkema = await fetch(`/api/kelas/${targetKelas.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ skemaPenilaian: nextSkema }),
  });
  if (!resSkema.ok) {
    throw new Error(`Gagal menyimpan aturan ke kelas ${targetKelas.nama}`);
  }

  // 2. Collect per-student bulk-nilai updates (remedial recalculation & normalization)
  const mergedUpdatesMap = new Map();
  const addPatch = (nisn, patch) => {
    const prev = mergedUpdatesMap.get(nisn) || {};
    mergedUpdatesMap.set(nisn, { ...prev, ...patch });
  };

  let remedialRecalculated = 0;
  const nextMaxCap = Number(nextSkema.maxCap ?? 100);
  const nextPolicy = nextSkema.remedialPolicy || "max_kkm";
  let workingSiswaList = targetKelas?.siswa || [];

  if ((rules.remedial || rules.maxCap) && (nextPolicy !== prevPolicy || nextMaxCap !== prevMaxCap)) {
    const assessmentColIds = extractAssessmentColIds(targetKelas?.kolomNilai);
    const { updates: remUpdates, updatedSiswaList, changedCount } = recalculateAllRemedialUpdates({
      siswaList: workingSiswaList,
      assessmentColIds,
      skemaPenilaian: nextSkema,
    });
    remedialRecalculated = changedCount;
    workingSiswaList = updatedSiswaList;
    remUpdates.forEach((u) => addPatch(u.nisn, u.nilai));
  }

  let normAppliedCount = 0;
  if (rules.normalisasi) {
    if (srcNormConfig && workingSiswaList.length > 0 && (targetKelas?.kolomNilai || []).length > 0) {
      const previewData = computeNormalizationPreview(
        {
          ...targetKelas,
          siswa: workingSiswaList,
          skemaPenilaian: nextSkema,
        },
        srcNormConfig
      );
      const snapshot = buildNormSnapshotFromPreview(previewData);
      if (snapshot) {
        nextSkema.normConfig = buildNormConfigPayload({
          ...nextSkema.normConfig,
          ...snapshot,
          updatedAt: new Date().toISOString(),
        });
        await fetch(`/api/kelas/${targetKelas.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ skemaPenilaian: nextSkema }),
        });
      }
      previewData.computedPreview.forEach((s) => {
        const nextNorm = s.newDelta === 0 ? null : s.newDelta;
        const prevNorm = s.normLama === 0 ? null : s.normLama;
        if (nextNorm !== prevNorm) {
          addPatch(s.nisn, { _norm: nextNorm });
        }
        if (nextNorm !== null) normAppliedCount++;
      });
    } else if (!srcNormConfig && workingSiswaList.length > 0) {
      workingSiswaList.forEach((s) => {
        if (s.nilai?._norm !== undefined && s.nilai?._norm !== null && Number(s.nilai._norm) !== 0) {
          addPatch(s.nisn, { _norm: null });
        }
      });
    }
  }

  const bulkUpdates = Array.from(mergedUpdatesMap.entries()).map(([nisn, nilai]) => ({ nisn, nilai }));
  if (bulkUpdates.length > 0) {
    const resBulk = await fetch(`/api/kelas/${targetKelas.id}/siswa/bulk-nilai`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ updates: bulkUpdates }),
    });
    if (!resBulk.ok) {
      throw new Error(`Aturan tersimpan, tetapi gagal memperbarui nilai siswa pada kelas ${targetKelas.nama}`);
    }
  }

  return {
    remedialRecalculated,
    normAppliedCount,
    nextSkema,
  };
}

export function shouldRecalcNormFromNilaiPatch(nilaiPatch) {
  if (!nilaiPatch || typeof nilaiPatch !== "object") return false;
  return Object.keys(nilaiPatch).some(
    (k) => k !== "_norm" && k !== "_katrol" && !k.endsWith("_catatan")
  );
}

function computeStudentNormalizedDelta(normBase, config, minBase, maxBase, maxCap) {
  let rawNormalized = normBase;
  if (config.method === "linear") {
    rawNormalized = normBase + (Number(config.linearPoin) || 0);
  } else if (config.method === "minmax") {
    const minT = Number(config.minTarget);
    const maxT = Number(config.maxTarget);
    if (maxBase === minBase) {
      rawNormalized = minT;
    } else {
      rawNormalized = minT + ((normBase - minBase) / (maxBase - minBase)) * (maxT - minT);
    }
    const lowBound = Math.min(minT, maxT);
    const highBound = Math.max(minT, maxT);
    rawNormalized = Math.min(highBound, Math.max(lowBound, rawNormalized));
  } else if (config.method === "scalemax") {
    const maxT = Number(config.maxOnlyTarget);
    if (maxBase === 0) {
      rawNormalized = 0;
    } else {
      rawNormalized = (normBase / maxBase) * maxT;
    }
    rawNormalized = Math.min(maxT, Math.max(0, rawNormalized));
  } else if (config.method === "rescale") {
    const minB = Number(config.rescaleMin);
    const maxB = Number(config.rescaleMax);
    const cappedRatio = Math.min(100, Math.max(0, normBase)) / 100;
    rawNormalized = Math.min(maxB, Math.round(minB + cappedRatio * (maxB - minB)));
  }

  const clampedNormalized = parseFloat(Math.min(maxCap, Math.max(0, rawNormalized)).toFixed(2));
  const delta = parseFloat((clampedNormalized - normBase).toFixed(2));
  return delta === 0 ? null : delta;
}

export function computeNormRecalcForKelas(kelas, options = {}) {
  const siswaList = kelas?.siswa || [];
  const normConfig = kelas?.skemaPenilaian?.normConfig;
  const scope = options?.scope === "changed_only" ? "changed_only" : "full";
  const explicitChangedNisns = new Set(
    Array.from(options?.changedNisns || []).map((n) => String(n))
  );

  if (!isValidNormConfig(normConfig) || siswaList.length === 0) {
    return {
      active: false,
      changedCount: 0,
      normUpdates: {},
      changedStudents: [],
      updatedSiswaList: siswaList,
      changedBaseNisns: [],
      hasBaselineSnapshot: false,
      nextNormConfig: normConfig || null,
    };
  }

  const previewData = computeNormalizationPreview(kelas, normConfig);
  const { computedPreview, minBase, maxBase } = previewData;
  const maxCap = Number(kelas?.skemaPenilaian?.maxCap) || 100;
  const baselineMap =
    normConfig.appliedBaseByNisn && typeof normConfig.appliedBaseByNisn === "object"
      ? normConfig.appliedBaseByNisn
      : null;
  const hasBaselineSnapshot = Boolean(baselineMap && Object.keys(baselineMap).length > 0);

  // Identify students whose own base score changed (or who were added/edited)
  // Excluded students do not participate in normalization and do not trigger norm recalc when their scores change.
  const changedBaseSet = new Set(explicitChangedNisns);
  computedPreview.forEach((s) => {
    if (s.isExcluded) {
      changedBaseSet.delete(String(s.nisn));
    }
  });
  if (hasBaselineSnapshot) {
    computedPreview.forEach((s) => {
      if (s.isExcluded) return;
      const key = String(s.nisn);
      if (!Object.prototype.hasOwnProperty.call(baselineMap, key)) {
        changedBaseSet.add(key);
      } else if (Number(baselineMap[key]) !== Number(s.normBase)) {
        changedBaseSet.add(key);
      }
    });
  }

  const lockedMinBase = Number.isFinite(Number(normConfig.appliedMinBase))
    ? Number(normConfig.appliedMinBase)
    : minBase;
  const lockedMaxBase = Number.isFinite(Number(normConfig.appliedMaxBase))
    ? Number(normConfig.appliedMaxBase)
    : maxBase;

  const nextNormByNisn = new Map();
  const normUpdates = {};

  computedPreview.forEach((s) => {
    const key = String(s.nisn);
    const prevNorm = s.normLama === 0 ? null : s.normLama;
    let nextNorm = prevNorm;

    if (s.isExcluded) {
      nextNorm = null;
    } else if (scope === "changed_only") {
      if (changedBaseSet.has(key)) {
        nextNorm = computeStudentNormalizedDelta(
          s.normBase,
          normConfig,
          lockedMinBase,
          lockedMaxBase,
          maxCap
        );
      }
    } else {
      nextNorm = s.newDelta === 0 ? null : s.newDelta;
    }

    nextNormByNisn.set(key, nextNorm);
    if (nextNorm !== prevNorm) {
      normUpdates[key] = nextNorm;
    }
  });

  const changedStudents = [];
  const updatedSiswaList = siswaList.map((student) => {
    const key = String(student.nisn);
    if (!nextNormByNisn.has(key)) return student;
    const nextNorm = nextNormByNisn.get(key);
    const prevRaw = student.nilai?._norm;
    const prevNorm =
      prevRaw !== undefined && prevRaw !== null && Number(prevRaw) !== 0
        ? Number(prevRaw)
        : null;

    if (nextNorm === prevNorm) return student;

    const nextNilai = { ...(student.nilai || {}) };
    if (nextNorm === null) {
      delete nextNilai._norm;
    } else {
      nextNilai._norm = nextNorm;
    }
    const updatedStudent = { ...student, nilai: nextNilai };
    changedStudents.push(updatedStudent);
    return updatedStudent;
  });

  let nextNormConfig = buildNormConfigPayload({
    ...normConfig,
    updatedAt: new Date().toISOString(),
  });
  if (nextNormConfig) {
    if (scope === "changed_only") {
      const mergedBaseMap = { ...(baselineMap || {}) };
      if (!hasBaselineSnapshot) {
        computedPreview.forEach((s) => {
          if (!s.isExcluded) {
            mergedBaseMap[String(s.nisn)] = s.normBase;
          }
        });
      } else {
        computedPreview.forEach((s) => {
          const key = String(s.nisn);
          if (s.isExcluded) {
            delete mergedBaseMap[key];
          } else if (changedBaseSet.has(key)) {
            mergedBaseMap[key] = s.normBase;
          }
        });
      }
      nextNormConfig = {
        ...nextNormConfig,
        appliedMinBase: lockedMinBase,
        appliedMaxBase: lockedMaxBase,
        appliedBaseByNisn: mergedBaseMap,
      };
    } else {
      const fullSnap = buildNormSnapshotFromPreview(previewData);
      if (fullSnap) {
        nextNormConfig = {
          ...nextNormConfig,
          ...fullSnap,
        };
      }
    }
  }

  return {
    active: true,
    changedCount: changedStudents.length,
    normUpdates,
    changedStudents,
    updatedSiswaList,
    changedBaseNisns: Array.from(changedBaseSet),
    hasBaselineSnapshot,
    nextNormConfig,
  };
}

export function applyNormUpdatesMapToSiswaList(siswaList = [], normUpdates = null) {
  if (!normUpdates || typeof normUpdates !== "object") return siswaList;
  const keys = Object.keys(normUpdates);
  if (keys.length === 0) return siswaList;

  return (siswaList || []).map((student) => {
    const key = String(student.nisn);
    if (!Object.prototype.hasOwnProperty.call(normUpdates, key)) return student;
    const nextNorm = normUpdates[key];
    const nextNilai = { ...(student.nilai || {}) };
    if (nextNorm === null || nextNorm === undefined || Number(nextNorm) === 0) {
      delete nextNilai._norm;
    } else {
      nextNilai._norm = Number(nextNorm);
    }
    return { ...student, nilai: nextNilai };
  });
}

function mergeAdvancedRecalcPlans(remedialRecalc, normRecalc) {
  const finalSiswaList = normRecalc.active
    ? normRecalc.updatedSiswaList
    : remedialRecalc.updatedSiswaList;

  const updatesByNisn = new Map();
  (remedialRecalc.updates || []).forEach((item) => {
    const key = String(item.nisn);
    const existing = updatesByNisn.get(key) || { nisn: item.nisn, nilai: {} };
    existing.nilai = { ...existing.nilai, ...(item.nilai || {}) };
    updatesByNisn.set(key, existing);
  });

  if (normRecalc.active && normRecalc.normUpdates) {
    Object.keys(normRecalc.normUpdates).forEach((nisnKey) => {
      const existing = updatesByNisn.get(nisnKey) || { nisn: nisnKey, nilai: {} };
      existing.nilai = { ...existing.nilai, _norm: normRecalc.normUpdates[nisnKey] };
      updatesByNisn.set(nisnKey, existing);
    });
  }

  const updates = Array.from(updatesByNisn.values());
  const affectedNisns = updates.map((u) => String(u.nisn));
  const reasons = [];
  if (remedialRecalc.changedCount > 0) reasons.push("Remedial");
  if (normRecalc.changedCount > 0) reasons.push("Normalisasi");

  return {
    updates,
    affectedNisns,
    affectedNisnCount: updates.length,
    normChangedCount: normRecalc.changedCount,
    remedialChangedCount: remedialRecalc.changedCount,
    updatedSiswaList: finalSiswaList,
    reasons,
    nextNormConfig: normRecalc.nextNormConfig || null,
  };
}

export function computePendingAdvancedRecalc(kelas, options = {}) {
  const siswaList = kelas?.siswa || [];
  const kolomNilai = kelas?.kolomNilai || [];
  const skemaPenilaian = kelas?.skemaPenilaian || {};

  if (!kelas || siswaList.length === 0) {
    return {
      hasPending: false,
      normChangedCount: 0,
      remedialChangedCount: 0,
      affectedNisnCount: 0,
      affectedNisns: [],
      updates: [],
      updatedSiswaList: siswaList,
      reasons: [],
      full: null,
      selective: { available: false },
    };
  }

  const assessmentColIds = extractAssessmentColIds(kolomNilai);
  const remedialRecalc = recalculateAllRemedialUpdates({
    siswaList,
    assessmentColIds,
    skemaPenilaian,
  });

  const editedHintNisns = new Set(
    [
      ...(Array.from(options?.editedNisns || [])),
      ...(remedialRecalc.updates || []).map((u) => u.nisn),
    ].map((n) => String(n))
  );

  const kelasAfterRemedial = {
    ...kelas,
    siswa: remedialRecalc.updatedSiswaList,
  };

  const fullNormRecalc = computeNormRecalcForKelas(kelasAfterRemedial, {
    scope: "full",
    changedNisns: editedHintNisns,
  });

  // If normConfig has a saved baseline snapshot and NO student's base score or remedial rule changed,
  // respect any prior selective lock (no pending recalculation needed).
  if (
    fullNormRecalc.active &&
    fullNormRecalc.hasBaselineSnapshot &&
    fullNormRecalc.changedBaseNisns.length === 0 &&
    remedialRecalc.changedCount === 0 &&
    editedHintNisns.size === 0
  ) {
    return {
      hasPending: false,
      normChangedCount: 0,
      remedialChangedCount: 0,
      affectedNisnCount: 0,
      affectedNisns: [],
      updates: [],
      updatedSiswaList: siswaList,
      reasons: [],
      full: null,
      selective: { available: false },
    };
  }

  const fullPlan = mergeAdvancedRecalcPlans(remedialRecalc, fullNormRecalc);
  const selectiveNormRecalc = computeNormRecalcForKelas(kelasAfterRemedial, {
    scope: "changed_only",
    changedNisns: editedHintNisns,
  });
  const selectivePlan = mergeAdvancedRecalcPlans(remedialRecalc, selectiveNormRecalc);

  const canUseSelective =
    fullNormRecalc.active &&
    (fullNormRecalc.hasBaselineSnapshot || editedHintNisns.size > 0) &&
    fullPlan.affectedNisnCount > selectivePlan.affectedNisnCount &&
    (selectivePlan.affectedNisnCount > 0 || fullNormRecalc.changedBaseNisns.length > 0);

  const otherAffectedCount = canUseSelective
    ? Math.max(0, fullPlan.affectedNisnCount - selectivePlan.affectedNisnCount)
    : 0;

  return {
    hasPending: fullPlan.updates.length > 0,
    normChangedCount: fullPlan.normChangedCount,
    remedialChangedCount: fullPlan.remedialChangedCount,
    affectedNisnCount: fullPlan.affectedNisnCount,
    affectedNisns: fullPlan.affectedNisns,
    updates: fullPlan.updates,
    updatedSiswaList: fullPlan.updatedSiswaList,
    reasons: fullPlan.reasons,
    full: fullPlan,
    selective: canUseSelective
      ? {
          available: true,
          affectedNisnCount: selectivePlan.affectedNisnCount,
          otherAffectedCount,
          changedBaseCount: fullNormRecalc.changedBaseNisns.length,
          updates: selectivePlan.updates,
          updatedSiswaList: selectivePlan.updatedSiswaList,
          nextNormConfig: selectivePlan.nextNormConfig,
          reasons: selectivePlan.reasons,
        }
      : { available: false },
  };
}
