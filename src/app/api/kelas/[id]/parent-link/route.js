import { NextResponse } from 'next/server';
import { checkAuth } from '@/lib/auth';
import { getKelasMetaAndSiswa, updateSiswaInKelas, isGuruLocked } from '@/lib/db';
import {
  generateParentPasscode4,
  generateParentShareId,
  signParentShareToken,
} from '@/lib/parentShareToken';

export async function POST(request, { params }) {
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
    const { action = 'create', nisn } = body || {};

    if (!nisn) {
      return NextResponse.json({ error: 'NISN siswa wajib disertakan.' }, { status: 400 });
    }

    const { kelas, siswa } = await getKelasMetaAndSiswa(id, String(nisn).trim(), username);
    if (!kelas || !siswa) {
      return NextResponse.json({ error: 'Data kelas atau siswa tidak ditemukan.' }, { status: 404 });
    }

    const nextNilai = { ...(siswa.nilai || {}) };

    if (action === 'revoke') {
      delete nextNilai._parent_share;
      await updateSiswaInKelas(
        id,
        siswa.nisn,
        {
          nisn: siswa.nisn,
          nama: siswa.nama,
          tanggalLahir: siswa.tanggalLahir,
          nilai: nextNilai,
          catatan: siswa.catatan || '',
        },
        username
      );
      return NextResponse.json({ success: true, parentShareActive: false });
    }

    const shareId = generateParentShareId();
    const passcode = generateParentPasscode4();
    const bcrypt = await import('bcryptjs');
    const pinHash = bcrypt.hashSync(passcode, 8);

    nextNilai._parent_share = {
      shareId,
      pinHash,
      createdAt: new Date().toISOString(),
      createdBy: 'guru',
    };

    const updated = await updateSiswaInKelas(
      id,
      siswa.nisn,
      {
        nisn: siswa.nisn,
        nama: siswa.nama,
        tanggalLahir: siswa.tanggalLahir,
        nilai: nextNilai,
        catatan: siswa.catatan || '',
      },
      username
    );

    if (!updated) {
      return NextResponse.json({ error: 'Gagal membuat tautan pantau orang tua.' }, { status: 500 });
    }

    const token = await signParentShareToken({
      nisn: siswa.nisn,
      kelasId: id,
      shareId,
    });

    return NextResponse.json({
      success: true,
      token,
      passcode,
      parentShareActive: true,
    });
  } catch (err) {
    console.error('Error in POST /api/kelas/[id]/parent-link:', err);
    return NextResponse.json({ error: 'Terjadi kesalahan pada server.' }, { status: 500 });
  }
}
