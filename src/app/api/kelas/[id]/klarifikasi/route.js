import { NextResponse } from 'next/server';
import { checkAuth } from '@/lib/auth';
import { getKelasMetaAndSiswa, updateSiswaInKelas, isGuruLocked, logAktivitasGuru } from '@/lib/db';

const VALID_STATUSES = new Set(['menunggu', 'diproses', 'disetujui', 'ditolak']);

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
    const { nisn, ticketId, status, balasanGuru = '', newScore = null } = body || {};

    if (!nisn || !ticketId || !VALID_STATUSES.has(status)) {
      return NextResponse.json({ error: 'Data pembaruan tiket tidak valid.' }, { status: 400 });
    }

    const { kelas, siswa } = await getKelasMetaAndSiswa(id, String(nisn).trim(), username);
    if (!kelas) {
      return NextResponse.json({ error: 'Kelas tidak ditemukan.' }, { status: 404 });
    }
    if (!siswa) {
      return NextResponse.json({ error: 'Siswa tidak ditemukan.' }, { status: 404 });
    }

    const mergedNilai = { ...(siswa.nilai || {}) };
    const tickets = Array.isArray(mergedNilai._klarifikasi) ? [...mergedNilai._klarifikasi] : [];
    const targetIdx = tickets.findIndex((t) => String(t.id) === String(ticketId));
    if (targetIdx === -1) {
      return NextResponse.json({ error: 'Tiket klarifikasi tidak ditemukan.' }, { status: 404 });
    }

    const targetTicket = tickets[targetIdx];
    const nowIso = new Date().toISOString();

    let appliedScore = null;
    if (newScore !== null && newScore !== undefined && String(newScore).trim() !== '') {
      const numScore = Number(newScore);
      if (isNaN(numScore) || numScore < 0 || numScore > 100) {
        return NextResponse.json({ error: 'Nilai baru harus berada di antara 0–100.' }, { status: 400 });
      }
      const cellKey = targetTicket.subId || targetTicket.kolomId;
      mergedNilai[cellKey] = numScore;
      appliedScore = numScore;

      const remKey = `${cellKey}_remedial`;
      if (mergedNilai[remKey] && Number(mergedNilai[remKey].nilaiAkhir) !== numScore) {
        delete mergedNilai[remKey];
      }
    }

    tickets[targetIdx] = {
      ...targetTicket,
      status,
      balasanGuru: String(balasanGuru || '').trim().slice(0, 300),
      updatedAt: nowIso,
    };
    mergedNilai._klarifikasi = tickets;

    const updated = await updateSiswaInKelas(
      id,
      siswa.nisn,
      {
        nisn: siswa.nisn,
        nama: siswa.nama,
        tanggalLahir: siswa.tanggalLahir,
        nilai: mergedNilai,
        catatan: siswa.catatan || '',
      },
      username
    );

    if (!updated) {
      return NextResponse.json({ error: 'Gagal menyimpan pembaruan tiket.' }, { status: 500 });
    }

    await logAktivitasGuru(
      username,
      'KLARIFIKASI_NILAI',
      `Menanggapi tiket klarifikasi "${targetTicket.kolomNama}" untuk ${siswa.nama} (${status}${appliedScore !== null ? `, nilai: ${appliedScore}` : ''})`
    );

    return NextResponse.json({
      success: true,
      klarifikasiTiket: tickets,
      appliedScore,
    });
  } catch (err) {
    console.error('Error in PATCH /api/kelas/[id]/klarifikasi:', err);
    return NextResponse.json({ error: 'Terjadi kesalahan pada server.' }, { status: 500 });
  }
}
