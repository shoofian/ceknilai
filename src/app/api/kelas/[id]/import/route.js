import { NextResponse, after } from 'next/server';
import { checkAuth } from '@/lib/auth';
import { getKelasById, updateKelas, deleteSiswaBulkFromKelas } from '@/lib/db';
import { generateTempNisn, planExcelStudentReconciliation } from '@/lib/studentIdentity';
import { extractNotifiableGradeChanges, enqueueGradeNotificationsBulk } from '@/lib/webPush';

// Helper to check auth


// Helper to parse dates of various formats to YYYY-MM-DD
function parseDateToYmd(dateStr) {
  if (!dateStr) return null;
  const clean = dateStr.toString().trim();

  // 1. Matches YYYY-MM-DD (e.g. 2010-01-15)
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    return clean;
  }

  // 2. Matches DD/MM/YYYY or DD-MM-YYYY (e.g. 15/01/2010 or 15-01-2010)
  const dmyMatch = clean.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, '0');
    const month = dmyMatch[2].padStart(2, '0');
    const year = dmyMatch[3];
    return `${year}-${month}-${day}`;
  }

  // 3. Matches YYYY/MM/DD (e.g. 2010/01/15)
  const ymdSlashMatch = clean.match(/^(\d{4})[\/](\d{1,2})[\/](\d{1,2})$/);
  if (ymdSlashMatch) {
    const year = ymdSlashMatch[1];
    const month = ymdSlashMatch[2].padStart(2, '0');
    const day = ymdSlashMatch[3].padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  // 4. Excel serial date number (e.g. 40200 = 2010-01-15)
  // Excel counts days from 1899-12-30 (with the intentional 1900 leap-year bug)
  if (/^\d+$/.test(clean)) {
    const serial = parseInt(clean, 10);
    if (serial > 1 && serial < 80000) { // sanity check: plausible school-age student birth years
      const excelEpoch = new Date(Date.UTC(1899, 11, 30));
      const msPerDay = 86400000;
      const date = new Date(excelEpoch.getTime() + serial * msPerDay);
      if (!isNaN(date.getTime())) {
        const year = date.getUTCFullYear();
        const month = String(date.getUTCMonth() + 1).padStart(2, '0');
        const day = String(date.getUTCDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
      }
    }
  }

  // 5. Indonesian long format: "15 Januari 2009" or "15 januari 2009"
  const BULAN_ID = {
    januari: '01', februari: '02', maret: '03', april: '04',
    mei: '05', juni: '06', juli: '07', agustus: '08',
    september: '09', oktober: '10', november: '11', desember: '12',
  };
  const idLongMatch = clean.match(/^(\d{1,2})\s+([a-zA-Z]+)\s+(\d{4})$/);
  if (idLongMatch) {
    const day = idLongMatch[1].padStart(2, '0');
    const monthName = idLongMatch[2].toLowerCase();
    const year = idLongMatch[3];
    const month = BULAN_ID[monthName];
    if (month) return `${year}-${month}-${day}`;
  }

  // 6. Fallback: let JavaScript Date try to parse it
  const parsed = new Date(clean);
  if (!isNaN(parsed.getTime())) {
    const year = parsed.getFullYear();
    const month = String(parsed.getMonth() + 1).padStart(2, '0');
    const day = String(parsed.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  return null;
}

export async function POST(request, { params }) {
  try {
    const username = await checkAuth();
    if (!username) {
      return NextResponse.json({ error: 'Tidak diizinkan' }, { status: 401 });
    }

    const { isGuruLocked } = await import('@/lib/db');
    if (await isGuruLocked(username)) {
      return NextResponse.json({ error: 'Akun Anda sedang dikunci (Read-Only)' }, { status: 403 });
    }

    const { id } = await params;
    const { siswaList } = await request.json();

    console.log(`[Import API] Received siswaList with ${siswaList?.length} items.`);
    if (siswaList && siswaList.length > 0) {
      console.log(`[Import API] First student sample keys:`, Object.keys(siswaList[0]));
      console.log(`[Import API] First student sample data:`, JSON.stringify(siswaList[0]));
    }

    if (!Array.isArray(siswaList)) {
      return NextResponse.json({ error: 'Data impor tidak valid' }, { status: 400 });
    }

    const kelas = await getKelasById(id, username);
    if (!kelas) {
      return NextResponse.json({ error: 'Kelas tidak ditemukan' }, { status: 404 });
    }

    let addedCount = 0;
    let updatedCount = 0;
    let reconciledCount = 0;
    const skipped = [];

    // Clone daftar siswa kelas saat ini
    const currentStudents = [...kelas.siswa];
    const validIncoming = [];

    for (let idx = 0; idx < siswaList.length; idx++) {
      const item = siswaList[idx];
      const { nisn, nama, tanggalLahir, nilai } = item;

      if (!nama || !String(nama).trim()) {
        console.warn(`[Import API] Skipped student due to missing name: nisn=${!!nisn}`);
        skipped.push({ name: 'Tanpa Nama', reason: 'Data tidak lengkap: Nama kosong' });
        continue;
      }

      const cleanNisn = nisn && String(nisn).trim() !== ''
        ? String(nisn).trim()
        : generateTempNisn(idx);
      const cleanNama = String(nama).trim();

      // Parse tanggal lahir dengan fungsi robust helper jika ada
      let cleanTanggal = null;
      if (tanggalLahir && tanggalLahir.toString().trim() !== '') {
        cleanTanggal = parseDateToYmd(tanggalLahir);
        if (!cleanTanggal) {
          console.warn(`[Import API] Skipped student "${cleanNama}" (${cleanNisn}) due to invalid date format: "${tanggalLahir}"`);
          skipped.push({ name: cleanNama, reason: `Format tanggal lahir tidak valid ("${tanggalLahir}")` });
          continue;
        }
      }

      // Kumpulkan hanya nilai valid yang benar-benar ada di file impor agar tidak menimpa nilai lama dengan null
      const importedNilaiOnly = {};
      kelas.kolomNilai.forEach(col => {
        if (col.isGroup && col.subKolom && col.subKolom.length > 0) {
          col.subKolom.forEach(sub => {
            const keyName = `${col.nama} - ${sub.nama}`;
            const rawVal = (nilai && nilai[sub.id] !== undefined && nilai[sub.id] !== null && nilai[sub.id] !== '')
              ? nilai[sub.id]
              : (nilai && nilai[keyName] !== undefined && nilai[keyName] !== null && nilai[keyName] !== '')
                ? nilai[keyName]
                : null;
            if (rawVal !== null && !isNaN(Number(rawVal))) {
              importedNilaiOnly[sub.id] = Number(rawVal);
            }
          });
        } else {
          const rawVal = (nilai && nilai[col.id] !== undefined && nilai[col.id] !== null && nilai[col.id] !== '')
            ? nilai[col.id]
            : (nilai && nilai[col.nama] !== undefined && nilai[col.nama] !== null && nilai[col.nama] !== '')
              ? nilai[col.nama]
              : null;
          if (rawVal !== null && !isNaN(Number(rawVal))) {
            importedNilaiOnly[col.id] = Number(rawVal);
          }
        }
      });

      validIncoming.push({
        nisn: cleanNisn,
        nama: cleanNama,
        tanggalLahir: cleanTanggal,
        importedNilaiOnly,
      });
    }

    const { plan } = planExcelStudentReconciliation({
      existingStudents: currentStudents,
      incomingStudents: validIncoming,
    });

    const migratedOldTmpNisns = [];
    const notifPayloads = [];

    for (const step of plan) {
      const { incoming, action, targetNisn, newNisn } = step;
      const { nama: cleanNama, tanggalLahir: cleanTanggal, importedNilaiOnly } = incoming;

      if (action === 'skip_duplicate_nisn') {
        skipped.push({ name: cleanNama, reason: `Duplikat NISN (${newNisn}) di dalam file impor` });
        continue;
      }

      if (action === 'update' || action === 'reconcile_tmp') {
        const existingIndex = currentStudents.findIndex(s => s.nisn === targetNisn);
        if (existingIndex === -1) continue;

        const existingOldNilai = currentStudents[existingIndex].nilai || {};
        const changedColNames = extractNotifiableGradeChanges({
          kelas,
          oldNilai: existingOldNilai,
          patchNilai: importedNilaiOnly,
        });
        if (changedColNames.length > 0) {
          notifPayloads.push({
            nisn: newNisn,
            kelasId: id,
            namaKelas: kelas.nama,
            mataPelajaran: kelas.mataPelajaran || '',
            namaSiswa: cleanNama,
            kolomDiubah: changedColNames,
          });
        }

        const mergedNilai = {
          ...existingOldNilai,
          ...importedNilaiOnly
        };
        // Jika kolom yang diimpor memiliki riwayat remedial dan nilainya berubah, bersihkan riwayat remedial lama
        Object.keys(importedNilaiOnly).forEach(colKey => {
          const remKey = `${colKey}_remedial`;
          if (mergedNilai[remKey] && Number(mergedNilai[remKey].nilaiAkhir) !== Number(importedNilaiOnly[colKey])) {
            delete mergedNilai[remKey];
          }
        });

        if (action === 'reconcile_tmp') {
          migratedOldTmpNisns.push(targetNisn);
          reconciledCount++;
        } else {
          updatedCount++;
        }

        currentStudents[existingIndex] = {
          ...currentStudents[existingIndex],
          nisn: newNisn,
          nama: cleanNama,
          tanggalLahir: cleanTanggal || currentStudents[existingIndex].tanggalLahir,
          nilai: mergedNilai
        };
      } else {
        // Siswa baru: inisialisasi seluruh kolom dengan defaultNilai atau null, lalu isi nilai hasil impor
        const initialNilai = {};
        kelas.kolomNilai.forEach(col => {
          if (col.isGroup && col.subKolom && col.subKolom.length > 0) {
            col.subKolom.forEach(sub => {
              initialNilai[sub.id] = importedNilaiOnly[sub.id] !== undefined
                ? importedNilaiOnly[sub.id]
                : (sub.defaultNilai !== undefined && sub.defaultNilai !== null ? sub.defaultNilai : null);
            });
          } else {
            initialNilai[col.id] = importedNilaiOnly[col.id] !== undefined
              ? importedNilaiOnly[col.id]
              : (col.defaultNilai !== undefined && col.defaultNilai !== null ? col.defaultNilai : null);
          }
        });
        currentStudents.push({
          nisn: newNisn,
          nama: cleanNama,
          tanggalLahir: cleanTanggal,
          nilai: initialNilai
        });
        const changedColNames = extractNotifiableGradeChanges({
          kelas,
          oldNilai: {},
          patchNilai: importedNilaiOnly,
        });
        if (changedColNames.length > 0) {
          notifPayloads.push({
            nisn: newNisn,
            kelasId: id,
            namaKelas: kelas.nama,
            mataPelajaran: kelas.mataPelajaran || '',
            namaSiswa: cleanNama,
            kolomDiubah: changedColNames,
          });
        }
        addedCount++;
      }
    }

    if (migratedOldTmpNisns.length > 0) {
      await deleteSiswaBulkFromKelas(id, migratedOldTmpNisns, username);
    }

    await updateKelas(id, { siswa: currentStudents }, username);

    if (notifPayloads.length > 0) {
      after(async () => {
        await enqueueGradeNotificationsBulk(notifPayloads);
      });
    }

    return NextResponse.json({
      success: true,
      message: `Impor berhasil: ${addedCount} siswa baru ditambahkan, ${updatedCount} siswa diperbarui${reconciledCount > 0 ? `, dan ${reconciledCount} siswa ID sementara (TMP) dipasangkan ke NISN resmi` : ''}.`,
      addedCount,
      updatedCount,
      reconciledCount,
      skipped: skipped.length > 0 ? skipped : null
    });
  } catch (error) {
    console.error('Error in POST import API:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan pada server' }, { status: 500 });
  }
}
