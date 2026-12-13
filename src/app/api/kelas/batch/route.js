import { NextResponse, after } from 'next/server';
import { checkAuth } from '@/lib/auth';
import { enqueueGradeNotificationsBulk } from '@/lib/webPush';
import {
  getKelasById,
  updateKelas,
  createKelas,
  createKelasBackup,
  getGuru,
  getBankSiswa,
  isGuruLocked,
  logAktivitasGuru,
  normalizeRombelNama,
} from '@/lib/db';

export const dynamic = 'force-dynamic';

const ROMAN_LEVELS = {
  7: 'VII', 8: 'VIII', 9: 'IX', 10: 'X', 11: 'XI', 12: 'XII',
};

function computeNextClassMeta(sourceKelas, incrementTingkatan) {
  const oldTingkatan = Number(sourceKelas.tingkatan);
  if (!incrementTingkatan || !Number.isFinite(oldTingkatan) || oldTingkatan >= 12) {
    return {
      nama: sourceKelas.nama,
      tingkatan: sourceKelas.tingkatan,
      rombelNama: sourceKelas.rombelNama || null,
    };
  }

  const nextTingkatan = oldTingkatan + 1;
  let nextNama = sourceKelas.nama;

  // Update leading numeric or roman level in class name if present
  const oldRoman = ROMAN_LEVELS[oldTingkatan];
  const nextRoman = ROMAN_LEVELS[nextTingkatan];
  if (oldRoman && nextRoman) {
    const romanRegex = new RegExp(`^${oldRoman}\\b`, 'i');
    if (romanRegex.test(nextNama.trim())) {
      nextNama = nextNama.trim().replace(romanRegex, nextRoman);
    }
  }
  const numRegex = new RegExp(`^${oldTingkatan}\\b`);
  if (numRegex.test(nextNama.trim())) {
    nextNama = nextNama.trim().replace(numRegex, String(nextTingkatan));
  }

  // Fallback if class name didn't start with level
  if (nextNama === sourceKelas.nama && sourceKelas.rombelNama) {
    const prefix = nextRoman || String(nextTingkatan);
    nextNama = sourceKelas.namaKustom
      ? `${prefix} ${sourceKelas.rombelNama} - ${sourceKelas.namaKustom}`
      : `${prefix} ${sourceKelas.rombelNama}`;
  }

  return {
    nama: nextNama,
    tingkatan: nextTingkatan,
    rombelNama: sourceKelas.rombelNama || null,
  };
}

function cloneKolomAndSkema(sourceKelas) {
  const sourceCols = Array.isArray(sourceKelas.kolomNilai) ? sourceKelas.kolomNilai : [];
  const sourceSkema = sourceKelas.skemaPenilaian || {};

  const clonedCols = [];
  const newGroupMap = {};
  const newOrder = [];
  const stamp = Date.now();

  sourceCols.forEach((col, idx) => {
    const newColId = `col-${stamp}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
    newOrder.push(newColId);

    const clonedCol = {
      id: newColId,
      nama: col.nama,
      bobot: Number(col.bobot) || 0,
      isGroup: !!col.isGroup,
      isPresensi: !!col.isPresensi,
    };

    if (col.isGroup) {
      const clonedSubs = (col.subKolom || []).map((sub, sIdx) => ({
        id: `${newColId}-sub-${sIdx}`,
        nama: sub.nama,
        bobot: sub.bobot !== undefined && sub.bobot !== null ? Number(sub.bobot) : null,
      }));
      clonedCol.hitungMetode = col.hitungMetode || 'rata-rata';
      clonedCol.subKolom = clonedSubs;
      newGroupMap[newColId] = {
        isGroup: true,
        hitungMetode: clonedCol.hitungMetode,
        subKolom: clonedSubs,
      };
    } else if (col.isPresensi) {
      newGroupMap[newColId] = {
        isGroup: false,
        isPresensi: true,
      };
    }

    clonedCols.push(clonedCol);
  });

  // Preserve grading thresholds & policies, reset semester-specific meetings & norm snapshots
  const cleanedSkema = {
    ...sourceSkema,
    kolomAspekGroup: newGroupMap,
    kolomOrder: newOrder,
    pertemuan: [],
  };
  delete cleanedSkema.normSnapshot;
  delete cleanedSkema.pendingAdvancedRecalc;

  return { clonedCols, cleanedSkema };
}

export async function POST(request) {
  try {
    const username = await checkAuth();
    if (!username) {
      return NextResponse.json({ error: 'Tidak diizinkan' }, { status: 401 });
    }

    if (await isGuruLocked(username)) {
      return NextResponse.json({ error: 'Akun Anda sedang dikunci (Read-Only)' }, { status: 403 });
    }

    const body = await request.json();
    const { action, kelasIds } = body || {};

    if (!action || !Array.isArray(kelasIds) || kelasIds.length === 0) {
      return NextResponse.json({ error: 'Aksi dan daftar kelas wajib diisi' }, { status: 400 });
    }

    const uniqueIds = Array.from(new Set(kelasIds.map((id) => String(id).trim()).filter(Boolean)));
    if (uniqueIds.length === 0) {
      return NextResponse.json({ error: 'Daftar kelas tidak valid' }, { status: 400 });
    }

    if (['publish', 'unpublish', 'archive', 'restore'].includes(action)) {
      const updates =
        action === 'publish'
          ? { isNilaiAkhirGenerated: true }
          : action === 'unpublish'
            ? { isNilaiAkhirGenerated: false }
            : action === 'archive'
              ? { archived: true }
              : { archived: false };

      const results = [];
      const errors = [];
      const publishPayloads = [];

      await Promise.all(
        uniqueIds.map(async (id) => {
          try {
            const prevKelas = action === 'publish' ? await getKelasById(id, username) : null;
            if (action === 'publish' && !prevKelas) {
              errors.push(`Kelas ${id} tidak ditemukan.`);
              return;
            }
            const updated = await updateKelas(id, updates, username);
            if (updated) {
              results.push({ id, nama: updated.nama });
              if (
                action === 'publish' &&
                prevKelas &&
                !prevKelas.isNilaiAkhirGenerated &&
                !updated.archived &&
                Array.isArray(updated.siswa)
              ) {
                updated.siswa.forEach((s) => {
                  publishPayloads.push({
                    nisn: s.nisn,
                    kelasId: id,
                    namaKelas: updated.nama,
                    mataPelajaran: updated.mataPelajaran || '',
                    namaSiswa: s.nama,
                    kolomDiubah: ['Nilai Akhir Resmi'],
                  });
                });
              }
            } else {
              errors.push(`Kelas ${id} tidak ditemukan.`);
            }
          } catch (err) {
            errors.push(`Kelas ${id}: ${err.message}`);
          }
        })
      );

      if (publishPayloads.length > 0) {
        after(async () => {
          await enqueueGradeNotificationsBulk(publishPayloads);
        });
      }

      if (results.length > 0) {
        const actionLabel =
          action === 'publish'
            ? 'BATCH_PUBLIKASI'
            : action === 'unpublish'
              ? 'BATCH_TARIK_PUBLIKASI'
              : action === 'archive'
                ? 'BATCH_ARSIP_KELAS'
                : 'BATCH_PULIHKAN_KELAS';
        await logAktivitasGuru(
          username,
          actionLabel,
          `Memproses ${results.length} kelas: ${results.map((r) => r.nama).join(', ')}`
        );
      }

      return NextResponse.json({
        success: results.length > 0,
        successCount: results.length,
        failCount: errors.length,
        results,
        errors,
      });
    }

    if (action === 'backup') {
      const results = [];
      const errors = [];

      await Promise.all(
        uniqueIds.map(async (id) => {
          try {
            const backup = await createKelasBackup(id, username, 'Backup Batch Akhir Semester');
            if (backup) {
              results.push({ id });
            } else {
              errors.push(`Gagal mem-backup kelas ${id}.`);
            }
          } catch (err) {
            errors.push(`Kelas ${id}: ${err.message}`);
          }
        })
      );

      return NextResponse.json({
        success: results.length > 0,
        successCount: results.length,
        failCount: errors.length,
        results,
        errors,
      });
    }

    if (action === 'clone') {
      const {
        targetTahunAjaran,
        targetSemester,
        incrementTingkatan = false,
        copyComponents = true,
        studentMode = 'copy', // 'copy' | 'bank' | 'empty'
      } = body;

      if (!targetTahunAjaran || !targetSemester) {
        return NextResponse.json(
          { error: 'Tahun Ajaran dan Semester tujuan wajib diisi.' },
          { status: 400 }
        );
      }

      let bankSiswaCache = null;
      if (studentMode === 'bank') {
        const guruData = await getGuru(username);
        if (guruData?.sekolah_id) {
          bankSiswaCache = await getBankSiswa(guruData.sekolah_id, String(targetTahunAjaran).trim());
        }
      }

      const results = [];
      const errors = [];

      for (const sourceId of uniqueIds) {
        try {
          const sourceKelas = await getKelasById(sourceId, username);
          if (!sourceKelas) {
            errors.push(`Kelas asal ${sourceId} tidak ditemukan.`);
            continue;
          }

          const nextMeta = computeNextClassMeta(sourceKelas, Boolean(incrementTingkatan));
          const { clonedCols, cleanedSkema } = copyComponents
            ? cloneKolomAndSkema(sourceKelas)
            : { clonedCols: [], cleanedSkema: { ...(sourceKelas.skemaPenilaian || {}), kolomAspekGroup: {}, kolomOrder: [], pertemuan: [] } };

          let finalStudents = [];
          if (studentMode === 'copy') {
            finalStudents = (sourceKelas.siswa || []).map((s) => ({
              nisn: s.nisn,
              nama: s.nama,
              tanggalLahir: s.tanggalLahir || '',
              nilai: {},
              catatan: '',
            }));
          } else if (studentMode === 'bank' && Array.isArray(bankSiswaCache) && nextMeta.tingkatan && nextMeta.rombelNama) {
            const targetRombelNorm = normalizeRombelNama(nextMeta.rombelNama);
            finalStudents = bankSiswaCache
              .filter(
                (s) =>
                  String(s.tingkatan) === String(nextMeta.tingkatan) &&
                  normalizeRombelNama(s.rombel) === targetRombelNorm
              )
              .map((s) => ({
                nisn: String(s.nisn),
                nama: s.nama,
                tanggalLahir: s.tanggal_lahir || '',
                nilai: {},
                catatan: '',
              }));
          }

          const created = await createKelas(
            {
              nama: nextMeta.nama,
              tingkatan: nextMeta.tingkatan,
              rombelNama: nextMeta.rombelNama,
              namaKustom: sourceKelas.namaKustom || null,
              mataPelajaran: sourceKelas.mataPelajaran,
              tahunAjaran: String(targetTahunAjaran).trim(),
              semester: String(targetSemester).trim(),
              kolomNilai: clonedCols,
              siswa: finalStudents,
              skemaPenilaian: cleanedSkema,
            },
            username
          );

          results.push({
            sourceId,
            id: created?.id,
            nama: created?.nama || nextMeta.nama,
            studentCount: finalStudents.length,
            componentCount: clonedCols.length,
          });
        } catch (err) {
          errors.push(err.message || `Gagal menyalin kelas ${sourceId}.`);
        }
      }

      if (results.length > 0) {
        await logAktivitasGuru(
          username,
          'BATCH_SIAPKAN_SEMESTER',
          `Membuat ${results.length} kelas baru untuk TA ${targetTahunAjaran} (${targetSemester}): ${results.map((r) => r.nama).join(', ')}`
        );
      }

      return NextResponse.json({
        success: results.length > 0,
        successCount: results.length,
        failCount: errors.length,
        results,
        errors,
      });
    }

    return NextResponse.json({ error: 'Aksi batch tidak dikenali.' }, { status: 400 });
  } catch (error) {
    console.error('Error in POST /api/kelas/batch:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan pada server' }, { status: 500 });
  }
}
