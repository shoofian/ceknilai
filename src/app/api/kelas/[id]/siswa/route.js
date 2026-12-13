import { NextResponse } from 'next/server';
import { checkAuth } from '@/lib/auth';
import {
  getKelasById,
  addSiswaToKelas,
  getDeletedSiswaInKelas,
  restoreSiswaInKelas,
  hardDeleteSiswaInKelas,
} from '@/lib/db';
import { generateTempNisn } from '@/lib/studentIdentity';

export async function GET(request, { params }) {
  try {
    const username = await checkAuth();
    if (!username) {
      return NextResponse.json({ error: 'Tidak diizinkan' }, { status: 401 });
    }

    const { id } = await params;
    const { searchParams } = new URL(request.url);
    if (searchParams.get('deleted') === 'true') {
      const deletedSiswa = await getDeletedSiswaInKelas(id, username);
      if (deletedSiswa === null) {
        return NextResponse.json({ error: 'Kelas tidak ditemukan' }, { status: 404 });
      }
      return NextResponse.json({ success: true, deletedSiswa });
    }

    const kelas = await getKelasById(id, username);
    if (!kelas) {
      return NextResponse.json({ error: 'Kelas tidak ditemukan' }, { status: 404 });
    }
    return NextResponse.json({ success: true, siswa: kelas.siswa || [] });
  } catch (error) {
    console.error('Error in GET siswa API:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan pada server' }, { status: 500 });
  }
}

export async function PATCH(request, { params }) {
  try {
    const username = await checkAuth();
    if (!username) {
      return NextResponse.json({ error: 'Tidak diizinkan' }, { status: 401 });
    }

    const { isGuruLocked, logAktivitasGuru } = await import('@/lib/db');
    if (await isGuruLocked(username)) {
      return NextResponse.json({ error: 'Akun Anda sedang dikunci (Read-Only)' }, { status: 403 });
    }

    const { id } = await params;
    const body = await request.json();
    const { action, nisns } = body || {};

    if (!['restore', 'permanent_delete'].includes(action)) {
      return NextResponse.json({ error: 'Aksi tidak valid.' }, { status: 400 });
    }
    if (!Array.isArray(nisns) || nisns.length === 0 || nisns.length > 100) {
      return NextResponse.json(
        { error: 'Daftar NISN harus berupa array berisi 1–100 siswa.' },
        { status: 400 }
      );
    }

    if (action === 'restore') {
      const restored = await restoreSiswaInKelas(id, nisns, username);
      if (restored === null) {
        return NextResponse.json({ error: 'Kelas tidak ditemukan' }, { status: 404 });
      }
      if (restored.length > 0) {
        await logAktivitasGuru(
          username,
          'PULIHKAN_SISWA',
          `Memulihkan ${restored.length} siswa dari tempat sampah di kelas ID ${id}`
        );
      }
      return NextResponse.json({ success: true, count: restored.length, restored });
    }

    const deletedCount = await hardDeleteSiswaInKelas(id, nisns, username);
    if (deletedCount === null) {
      return NextResponse.json({ error: 'Kelas tidak ditemukan' }, { status: 404 });
    }
    if (deletedCount > 0) {
      await logAktivitasGuru(
        username,
        'HAPUS_PERMANEN_SISWA',
        `Menghapus permanen ${deletedCount} siswa dari tempat sampah di kelas ID ${id}`
      );
    }
    return NextResponse.json({ success: true, count: deletedCount });
  } catch (error) {
    console.error('Error in PATCH siswa API:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan pada server' }, { status: 500 });
  }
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
    const { nisn, nama, tanggalLahir, nilai } = await request.json();

    if (!nama || !String(nama).trim()) {
      return NextResponse.json(
        { error: 'Nama siswa harus diisi' },
        { status: 400 }
      );
    }

    const finalNisn = nisn && String(nisn).trim() !== ''
      ? String(nisn).trim()
      : generateTempNisn();

    // Validasi format tanggal YYYY-MM-DD jika diisi
    if (tanggalLahir && tanggalLahir.trim() !== '') {
      const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
      if (!dateRegex.test(tanggalLahir)) {
        return NextResponse.json(
          { error: 'Format tanggal lahir harus YYYY-MM-DD (contoh: 2010-05-20)' },
          { status: 400 }
        );
      }
    }

    try {
      const kelas = await getKelasById(id, username);
      if (!kelas) {
        return NextResponse.json({ error: 'Kelas tidak ditemukan' }, { status: 404 });
      }

      const initialNilai = nilai || {};
      if (kelas.kolomNilai && kelas.kolomNilai.length > 0) {
        kelas.kolomNilai.forEach(col => {
          if (col.isGroup && col.subKolom) {
            col.subKolom.forEach(sub => {
              if (initialNilai[sub.id] === undefined || initialNilai[sub.id] === null || initialNilai[sub.id] === "") {
                initialNilai[sub.id] = sub.defaultNilai !== undefined && sub.defaultNilai !== null ? sub.defaultNilai : null;
              }
            });
          } else {
            if (initialNilai[col.id] === undefined || initialNilai[col.id] === null || initialNilai[col.id] === "") {
              initialNilai[col.id] = col.defaultNilai !== undefined && col.defaultNilai !== null ? col.defaultNilai : null;
            }
          }
        });
      }

      const addedSiswa = await addSiswaToKelas(id, {
        nisn: finalNisn,
        nama: String(nama).trim(),
        tanggalLahir,
        nilai: initialNilai
      }, username);
      
      if (!addedSiswa) {
        return NextResponse.json({ error: 'Gagal menambahkan siswa' }, { status: 400 });
      }

      // Log teacher activity
      const { logAktivitasGuru } = await import('@/lib/db');
      await logAktivitasGuru(
        username,
        'TAMBAH_SISWA',
        `Menambahkan siswa "${String(nama).trim()}" (NISN: ${finalNisn}) ke kelas "${kelas.nama}"`
      );

      return NextResponse.json({ success: true, siswa: addedSiswa });
    } catch (dbError) {
      return NextResponse.json({ error: dbError.message }, { status: 400 });
    }
  } catch (error) {
    console.error('Error in POST siswa API:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan pada server' }, { status: 500 });
  }
}
