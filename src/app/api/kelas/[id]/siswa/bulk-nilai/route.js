import { NextResponse, after } from 'next/server';
import { checkAuth } from '@/lib/auth';
import { getKelasById, updateSiswaInKelas, isGuruLocked, logAktivitasGuru } from '@/lib/db';
import { autoCloseMatchingTickets } from '@/lib/klarifikasi';
import { extractNotifiableGradeChanges, enqueueGradeNotificationsBulk } from '@/lib/webPush';

export async function PATCH(request, { params }) {
  try {
    const username = await checkAuth();
    if (!username) {
      return NextResponse.json({ error: 'Tidak diizinkan' }, { status: 401 });
    }

    if (await isGuruLocked(username)) {
      return NextResponse.json({ error: 'Akun Anda sedang dikunci (Read-Only)' }, { status: 403 });
    }

    const { id } = await params;
    const body = await request.json();
    const updates = Array.isArray(body?.updates) ? body.updates : [];

    if (updates.length === 0) {
      return NextResponse.json({ error: 'Daftar pembaruan nilai kosong' }, { status: 400 });
    }

    const kelas = await getKelasById(id, username);
    if (!kelas) {
      return NextResponse.json({ error: 'Kelas tidak ditemukan' }, { status: 404 });
    }

    const siswaMap = new Map((kelas.siswa || []).map(s => [String(s.nisn), s]));
    const tasks = [];
    const notifPayloads = [];
    let autoClosedTicketsCount = 0;

    for (const item of updates) {
      const nisn = item?.nisn ? String(item.nisn) : null;
      const nilaiPatch = item?.nilai;
      if (!nisn || !nilaiPatch || typeof nilaiPatch !== 'object') continue;

      const siswaLama = siswaMap.get(nisn);
      if (!siswaLama) continue;

      const changedColNames = extractNotifiableGradeChanges({
        kelas,
        oldNilai: siswaLama.nilai || {},
        patchNilai: nilaiPatch,
      });

      const mergedNilai = { ...(siswaLama.nilai || {}) };

      Object.keys(nilaiPatch).forEach((k) => {
        if ((nilaiPatch[k] === null || nilaiPatch[k] === "") && (k.endsWith('_remedial') || k.endsWith('_catatan') || k.endsWith('_bonus') || k === '_katrol' || k === '_norm')) {
          delete mergedNilai[k];
        } else {
          mergedNilai[k] = nilaiPatch[k];
        }
      });

      Object.keys(nilaiPatch).forEach((k) => {
        if (!k.startsWith('_') && !k.endsWith('_catatan') && !k.endsWith('_remedial') && !k.endsWith('_bonus')) {
          const remKey = `${k}_remedial`;
          if (nilaiPatch[remKey] === undefined && mergedNilai[remKey]) {
            const newVal = nilaiPatch[k];
            if (newVal === null || newVal === "" || Number(mergedNilai[remKey].nilaiAkhir) !== Number(newVal)) {
              delete mergedNilai[remKey];
            }
          }
        }
      });

      const updatedNumericKeys = [];
      let hasRemedialPatch = false;
      Object.keys(nilaiPatch).forEach((k) => {
        if (k.endsWith('_remedial') && nilaiPatch[k] && typeof nilaiPatch[k] === 'object') {
          hasRemedialPatch = true;
        }
        if (!k.startsWith('_') && !k.endsWith('_catatan') && !k.endsWith('_remedial') && !k.endsWith('_bonus')) {
          const val = nilaiPatch[k];
          if (val !== null && val !== undefined && val !== "" && !isNaN(Number(val))) {
            updatedNumericKeys.push(k);
          }
        }
      });
      if (updatedNumericKeys.length > 0) {
        const { closedCount } = autoCloseMatchingTickets(
          mergedNilai,
          updatedNumericKeys,
          hasRemedialPatch
            ? 'Nilai perbaikan/remedial telah disimpan'
            : 'Nilai telah diperbarui oleh guru'
        );
        autoClosedTicketsCount += closedCount;
      }

      if (changedColNames.length > 0) {
        notifPayloads.push({
          nisn: siswaLama.nisn,
          kelasId: id,
          namaKelas: kelas.nama,
          mataPelajaran: kelas.mataPelajaran || '',
          namaSiswa: siswaLama.nama,
          kolomDiubah: changedColNames
        });
      }

      tasks.push(
        updateSiswaInKelas(
          id,
          nisn,
          {
            nisn: siswaLama.nisn,
            nama: siswaLama.nama,
            tanggalLahir: siswaLama.tanggalLahir,
            nilai: mergedNilai,
            catatan: siswaLama.catatan || ""
          },
          username
        )
      );
    }

    // Execute in chunks of 10 to avoid overwhelming DB connections
    let updatedCount = 0;
    for (let i = 0; i < tasks.length; i += 10) {
      const results = await Promise.all(tasks.slice(i, i + 10));
      updatedCount += results.filter(Boolean).length;
    }

    if (updatedCount > 0) {
      await logAktivitasGuru(
        username,
        'EDIT_NILAI_MASSAL',
        `Memperbarui nilai ${updatedCount} siswa sekaligus di kelas "${kelas.nama}"`
      );

      if (notifPayloads.length > 0) {
        after(async () => {
          await enqueueGradeNotificationsBulk(notifPayloads);
        });
      }
    }

    return NextResponse.json({ success: true, updatedCount, autoClosedTicketsCount });
  } catch (error) {
    console.error('Error in PATCH bulk-nilai API:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan pada server' }, { status: 500 });
  }
}
