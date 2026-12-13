/**
 * Pure, dependency-free helper functions for filtering grade updates,
 * formatting daily morning push digests (07:00 WITA), and classifying retries.
 */

function isBlankValue(val) {
  return val === null || val === undefined || String(val).trim() === '';
}

function areSameCellValues(oldVal, newVal) {
  if (isBlankValue(oldVal) && isBlankValue(newVal)) return true;
  if (isBlankValue(oldVal) || isBlankValue(newVal)) return false;

  const numOld = Number(oldVal);
  const numNew = Number(newVal);
  if (!Number.isNaN(numOld) && !Number.isNaN(numNew)) {
    return numOld === numNew;
  }

  return String(oldVal).trim() === String(newVal).trim();
}

/**
 * Extract human-readable changed grade column names, ignoring internal keys,
 * archived classes, hidden aspects, attendance clicks (unless enabled), and no-op edits.
 */
export function extractNotifiableGradeChanges({
  kelas,
  oldNilai = {},
  patchNilai = {},
  includePresensi = false,
}) {
  if (!kelas || kelas.archived === true || !patchNilai || typeof patchNilai !== 'object') {
    return [];
  }

  const hiddenAspekSet = new Set(
    Array.isArray(kelas.skemaPenilaian?.hiddenAspek)
      ? kelas.skemaPenilaian.hiddenAspek.map(String)
      : []
  );

  const colLookup = new Map();
  let hasHiddenPresensi = false;

  (kelas.kolomNilai || []).forEach((col) => {
    const colIdStr = String(col.id);
    if (col.isPresensi && hiddenAspekSet.has(colIdStr)) {
      hasHiddenPresensi = true;
    }

    colLookup.set(colIdStr, {
      label: String(col.nama || col.id),
      parentId: colIdStr,
      isPresensi: Boolean(col.isPresensi),
    });

    if (Array.isArray(col.subKolom)) {
      col.subKolom.forEach((sub) => {
        colLookup.set(String(sub.id), {
          label: `${col.nama} - ${sub.nama}`,
          parentId: colIdStr,
          isPresensi: Boolean(col.isPresensi),
        });
      });
    }
  });

  const pertemuanList = Array.isArray(kelas.skemaPenilaian?.pertemuan)
    ? kelas.skemaPenilaian.pertemuan
    : [];

  const changedLabels = [];

  Object.keys(patchNilai).forEach((key) => {
    if (
      key.endsWith('_catatan') ||
      key.endsWith('_remedial') ||
      key.endsWith('_bonus')
    ) {
      return;
    }

    const isPresensiKey = key.startsWith('_presensi_');
    if (key.startsWith('_') && !(includePresensi && isPresensiKey)) {
      return;
    }

    const newVal = patchNilai[key];
    if (isBlankValue(newVal)) return;

    const oldVal = oldNilai ? oldNilai[key] : null;
    if (areSameCellValues(oldVal, newVal)) return;

    if (isPresensiKey) {
      if (hasHiddenPresensi) return;
      const pId = key.slice('_presensi_'.length);
      const pertemuan = pertemuanList.find((x) => String(x.id) === String(pId));
      changedLabels.push(
        pertemuan ? `Presensi ${pertemuan.nama || pertemuan.tanggal}` : 'Presensi'
      );
      return;
    }

    const meta = colLookup.get(String(key));
    if (!meta) return;
    if (hiddenAspekSet.has(meta.parentId) || hiddenAspekSet.has(String(key))) {
      return;
    }

    changedLabels.push(meta.label);
  });

  return Array.from(new Set(changedLabels));
}

function normalizeColList(arr) {
  if (!Array.isArray(arr)) return [];
  return Array.from(
    new Set(arr.map((col) => String(col || '').trim()).filter(Boolean))
  );
}

/**
 * Group a student's pending queue rows across classes into one crisp 07:00 AM digest payload.
 */
export function buildDailyPushPayload({ nisn, items = [] }) {
  const nisnStr = String(nisn || '').trim();

  // Deduplicate rows belonging to the same kelas_id defensively
  const mergedByKelas = new Map();
  let firstFullName = '';

  (Array.isArray(items) ? items : []).forEach((item) => {
    if (!item) return;
    if (!firstFullName && item.nama_siswa && String(item.nama_siswa).trim()) {
      firstFullName = String(item.nama_siswa).trim();
    }
    const kelasKey = String(item.kelas_id || item.nama_kelas || 'kelas');
    const cols = normalizeColList(item.kolom_diubah);
    if (!mergedByKelas.has(kelasKey)) {
      mergedByKelas.set(kelasKey, {
        kelas_id: item.kelas_id || '',
        nama_kelas: item.nama_kelas || '',
        mata_pelajaran: item.mata_pelajaran || '',
        kolom_diubah: cols,
      });
    } else {
      const existing = mergedByKelas.get(kelasKey);
      if (!existing.nama_kelas && item.nama_kelas) existing.nama_kelas = item.nama_kelas;
      if (!existing.mata_pelajaran && item.mata_pelajaran) existing.mata_pelajaran = item.mata_pelajaran;
      existing.kolom_diubah = Array.from(new Set([...existing.kolom_diubah, ...cols]));
    }
  });

  const effectiveItems = Array.from(mergedByKelas.values());
  const firstName = firstFullName ? firstFullName.split(/\s+/)[0] : '';

  if (effectiveItems.length <= 1) {
    const item = effectiveItems[0] || {};
    const mapelOrKelas = item.mata_pelajaran
      ? `${item.mata_pelajaran}${item.nama_kelas ? ` (${item.nama_kelas})` : ''}`
      : item.nama_kelas || 'Kelas';

    const cols = item.kolom_diubah || [];
    let kolomSummary = 'terbaru';
    if (cols.length > 0 && cols.length <= 4) {
      kolomSummary = cols.join(', ');
    } else if (cols.length > 4) {
      kolomSummary = `${cols.slice(0, 4).join(', ')}, +${cols.length - 4} lainnya`;
    }

    return {
      title: `📊 Nilai Baru: ${mapelOrKelas}`,
      body: `Selamat pagi${firstName ? ` ${firstName}` : ''}! Nilai ${kolomSummary} telah diperbarui guru. Ketuk untuk melihat rapor.`,
      url: `/?nisn=${encodeURIComponent(nisnStr)}&kelasId=${encodeURIComponent(String(item.kelas_id || ''))}&from=notif`,
      tag: `ceknilai-daily-${nisnStr}`,
    };
  }

  const previews = effectiveItems.slice(0, 3).map((item) => {
    const label = item.mata_pelajaran || item.nama_kelas || 'Kelas';
    const cols = item.kolom_diubah || [];
    const colsPreview =
      cols.length === 0
        ? 'Nilai baru'
        : cols.length <= 2
          ? cols.join(', ')
          : `${cols.slice(0, 2).join(', ')} +${cols.length - 2}`;
    return `${label} (${colsPreview})`;
  });

  const classSummary =
    effectiveItems.length <= 3
      ? previews.join(', ')
      : `${previews.join(', ')}, dan ${effectiveItems.length - 3} mapel lainnya`;

  return {
    title: `📊 ${effectiveItems.length} Pembaruan Nilai Baru`,
    body: `Selamat pagi${firstName ? ` ${firstName}` : ''}! Ada nilai baru di ${classSummary}. Ketuk untuk melihat rapor.`,
    url: `/?nisn=${encodeURIComponent(nisnStr)}&from=notif`,
    tag: `ceknilai-daily-${nisnStr}`,
  };
}

export function parseRetryCount(errorMessage) {
  if (!errorMessage) return 0;
  const match = String(errorMessage).match(/^\[retry:(\d+)\]/);
  return match ? parseInt(match[1], 10) || 0 : 0;
}

export function formatRetryError(retryCount, rawError) {
  return `[retry:${retryCount}] ${String(rawError || '').slice(0, 400)}`;
}

export function isTransientPushError(pushErr) {
  const status = Number(pushErr?.statusCode || 0);
  if ([400, 401, 403, 404, 410, 413].includes(status)) {
    return false;
  }
  return status === 0 || status === 408 || status === 429 || status >= 500;
}
