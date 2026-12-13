export const VALID_TICKET_TYPES = new Set([
  'sudah_kumpul',
  'minta_susulan',
  'dugaan_salah_input',
]);

export const VALID_TICKET_STATUSES = new Set([
  'menunggu',
  'diproses',
  'disetujui',
  'ditolak',
]);

export const MAX_ACTIVE_TICKETS_PER_STUDENT = 3;
export const STUDENT_TICKET_COOLDOWN_MS = 120_000;

export const TICKET_TYPES = {
  sudah_kumpul: {
    id: 'sudah_kumpul',
    label: 'Sudah Kumpul / Ikut',
    studentLabel: '📤 Sudah Mengumpulkan / Ikut Ujian',
    desc: 'Saya sudah mengerjakan/mengumpulkan, mohon dicek kembali.',
    icon: '📤',
    color: '#2563eb',
    bg: 'rgba(59,130,246,0.12)',
  },
  minta_susulan: {
    id: 'minta_susulan',
    label: 'Ajukan Susulan / Remedial',
    studentLabel: '📝 Ajukan Tugas Susulan / Remedial',
    desc: 'Saya berhalangan sebelumnya atau ingin memperbaiki nilai.',
    icon: '📝',
    color: '#b45309',
    bg: 'rgba(245,158,11,0.12)',
  },
  dugaan_salah_input: {
    id: 'dugaan_salah_input',
    label: 'Mohon Cek Ulang Nilai',
    studentLabel: '🔎 Mohon Cek Ulang Nilai',
    desc: 'Nilai yang tampil berbeda dengan lembar hasil koreksi saya.',
    icon: '🔎',
    color: '#7c3aed',
    bg: 'rgba(139,92,246,0.12)',
  },
};

export const TICKET_STATUS_META = {
  menunggu: {
    label: '📩 Menunggu Guru',
    short: 'Menunggu',
    bg: 'rgba(245,158,11,0.12)',
    color: '#b45309',
    border: 'rgba(245,158,11,0.3)',
  },
  diproses: {
    label: '⏳ Diproses Guru',
    short: 'Diproses',
    bg: 'rgba(59,130,246,0.12)',
    color: '#2563eb',
    border: 'rgba(59,130,246,0.3)',
  },
  disetujui: {
    label: '✅ Selesai & Diperbarui',
    short: 'Selesai',
    bg: 'rgba(16,185,129,0.12)',
    color: '#059669',
    border: 'rgba(16,185,129,0.3)',
  },
  ditolak: {
    label: 'ℹ️ Nilai Sudah Sesuai',
    short: 'Sesuai',
    bg: 'rgba(100,116,139,0.14)',
    color: '#475569',
    border: 'rgba(100,116,139,0.32)',
  },
};

export function getTicketTypeMeta(jenis) {
  return TICKET_TYPES[jenis] || TICKET_TYPES.sudah_kumpul;
}

export function getTicketStatusMeta(status) {
  return TICKET_STATUS_META[status] || TICKET_STATUS_META.menunggu;
}

export const TICKET_CONTEXT_OPTIONS = {
  sudah_kumpul: [
    'Kertas / Buku di kelas',
    'Google Classroom / LMS',
    'WhatsApp / Online',
    'Lainnya',
  ],
  minta_susulan: [
    'Belum paham materi',
    'Izin / Sakit saat jadwal',
    'Tugas terlewat / lupa',
    'Ingin tingkatkan nilai',
  ],
  dugaan_salah_input: [
    'Beda dengan lembar koreksi',
    'Nilai remedial belum masuk',
    'Salah kolom / tertukar',
  ],
};

export const QUICK_REPLIES = [
  'Sudah dicek dan nilai diperbarui',
  'Silakan kerjakan susulan / hubungi saat jam pelajaran',
  'Nilai sudah sesuai dengan lembar hasil koreksi',
  'Nilai remedial telah dihitung sesuai aturan KKM kelas',
];

/**
 * Menutup tiket klarifikasi yang masih menunggu/diproses jika nilai pada sel terkait
 * diperbarui oleh guru (baik lewat buku nilai, modal remedial, maupun Posko Remedial).
 * Mengubah properti `_klarifikasi` pada `mergedNilai` secara langsung jika ada yang ditutup.
 */
export function autoCloseMatchingTickets(
  mergedNilai,
  updatedCellKeys = [],
  defaultReply = 'Nilai perbaikan telah disimpan oleh guru'
) {
  const existing = mergedNilai?._klarifikasi;
  if (!Array.isArray(existing) || existing.length === 0) {
    return { closedCount: 0, nextTickets: existing || [] };
  }

  const keyList = Array.from(updatedCellKeys || []).map((k) => String(k));
  if (keyList.length === 0) {
    return { closedCount: 0, nextTickets: existing };
  }

  const keySet = new Set(keyList);
  const nowIso = new Date().toISOString();
  let closedCount = 0;

  const nextTickets = existing.map((t) => {
    const isActive = t?.status === 'menunggu' || t?.status === 'diproses';
    const targetCell = String(t?.subId || t?.kolomId || '');
    if (isActive && keySet.has(targetCell)) {
      closedCount += 1;
      const existingReply = typeof t.balasanGuru === 'string' ? t.balasanGuru.trim() : '';
      return {
        ...t,
        status: 'disetujui',
        balasanGuru: existingReply ? t.balasanGuru : defaultReply,
        updatedAt: nowIso,
        autoClosedBy: 'grade_update',
      };
    }
    return t;
  });

  if (closedCount > 0 && mergedNilai && typeof mergedNilai === 'object') {
    mergedNilai._klarifikasi = nextTickets;
  }

  return { closedCount, nextTickets };
}

/**
 * Pemindaian pra-publikasi 100% client-side untuk mendeteksi potensi typo atau
 * kontradiksi presensi vs nilai kosong sebelum nilai akhir dipublikasikan.
 */
export function scanClassPreFlightAnomalies(kelas) {
  const emptyResult = {
    typoSuspects: [],
    zeroSuspects: [],
    attendanceContradictions: [],
    totalWarnings: 0,
  };
  if (!kelas) return emptyResult;

  const siswaList = Array.isArray(kelas.siswa) ? kelas.siswa : [];
  const kolomList = Array.isArray(kelas.kolomNilai) ? kelas.kolomNilai : [];
  const skema = kelas.skemaPenilaian || {};
  const hiddenSet = new Set((skema.hiddenAspek || []).map(String));

  if (siswaList.length === 0 || kolomList.length === 0) return emptyResult;

  const leafCols = [];
  kolomList.forEach((col) => {
    const groupCfg = skema.kolomAspekGroup?.[col.id];
    const isPresensi = Boolean(col.isPresensi || groupCfg?.isPresensi);
    if (isPresensi) return;

    const isGroup = Boolean(col.isGroup || groupCfg?.isGroup);
    const subKolom = Array.isArray(col.subKolom) && col.subKolom.length > 0
      ? col.subKolom
      : (Array.isArray(groupCfg?.subKolom) ? groupCfg.subKolom : []);

    if (isGroup && subKolom.length > 0) {
      subKolom.forEach((sub) => {
        if (!hiddenSet.has(String(sub.id))) {
          leafCols.push({ id: sub.id, name: `${col.nama} › ${sub.nama}` });
        }
      });
    } else if (!hiddenSet.has(String(col.id))) {
      leafCols.push({ id: col.id, name: col.nama });
    }
  });

  const typoSuspects = [];
  const zeroSuspects = [];
  const majorLeafIds = new Set();

  leafCols.forEach((col) => {
    const numericEntries = [];
    siswaList.forEach((s) => {
      const raw = s?.nilai?.[col.id];
      if (raw === undefined || raw === null || raw === '') return;
      const num = Number(raw);
      if (!isNaN(num)) {
        numericEntries.push({ student: s, score: num });
      }
    });

    if (numericEntries.length / siswaList.length > 0.5) {
      majorLeafIds.add(String(col.id));
    }

    if (numericEntries.length < 4) return;

    const sum = numericEntries.reduce((acc, item) => acc + item.score, 0);
    const avg = Math.round(sum / numericEntries.length);

    if (avg >= 60) {
      numericEntries.forEach(({ student, score }) => {
        if (score > 0 && score <= 15) {
          typoSuspects.push({
            nisn: student.nisn,
            studentName: student.nama,
            colName: col.name,
            score,
            classAvg: avg,
          });
        }
      });
    }

    const passedHalfCount = numericEntries.filter((e) => e.score >= 50).length;
    if (passedHalfCount / numericEntries.length >= 0.5) {
      numericEntries.forEach(({ student, score }) => {
        if (score === 0) {
          zeroSuspects.push({
            nisn: student.nisn,
            studentName: student.nama,
            colName: col.name,
            score: 0,
            classAvg: avg,
          });
        }
      });
    }
  });

  const attendanceContradictions = [];
  const pertemuanList = Array.isArray(skema.pertemuan) ? skema.pertemuan : [];
  if (pertemuanList.length >= 3 && majorLeafIds.size > 0) {
    const majorLeaves = leafCols.filter((c) => majorLeafIds.has(String(c.id)));
    siswaList.forEach((s) => {
      let marked = 0;
      let hadir = 0;
      pertemuanList.forEach((p) => {
        const st = s?.nilai?.[`_presensi_${p.id}`];
        if (st) {
          marked += 1;
          if (st === 'H') hadir += 1;
        }
      });
      if (marked === 0) return;
      const attendancePct = Math.round((hadir / marked) * 100);
      if (attendancePct >= 80) {
        let blankMajorCount = 0;
        majorLeaves.forEach((col) => {
          const raw = s?.nilai?.[col.id];
          if (raw === undefined || raw === null || raw === '') {
            blankMajorCount += 1;
          }
        });
        if (blankMajorCount >= 2) {
          attendanceContradictions.push({
            nisn: s.nisn,
            studentName: s.nama,
            attendancePct,
            blankMajorCount,
          });
        }
      }
    });
  }

  return {
    typoSuspects,
    zeroSuspects,
    attendanceContradictions,
    totalWarnings:
      typoSuspects.length + zeroSuspects.length + attendanceContradictions.length,
  };
}
