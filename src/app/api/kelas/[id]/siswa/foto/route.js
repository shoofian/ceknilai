import { NextResponse } from 'next/server';
import { checkAuth } from '@/lib/auth';
import { getKelasMetaAndSiswa, isGuruLocked, logAktivitasGuru } from '@/lib/db';
import { isTemporaryNisn } from '@/lib/studentIdentity';
import {
  uploadAvatarToStorage,
  deleteAvatarFromStorage,
  getSiswaProfilesByNisns,
  upsertSiswaProfile,
  setSiswaPhotoLock,
} from '@/lib/avatarStorage';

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
    const formData = await request.formData();
    const rawNisn = formData.get('nisn');
    const file = formData.get('file');
    const lockRaw = formData.get('lock');

    const cleanNisn = String(rawNisn || '').trim();
    if (!cleanNisn || isTemporaryNisn(cleanNisn)) {
      return NextResponse.json(
        {
          error:
            'Siswa ini masih memakai ID Sementara (TMP). Lengkapi NISN asli terlebih dahulu sebelum mengunggah foto profil.',
        },
        { status: 400 }
      );
    }

    if (!file || typeof file.arrayBuffer !== 'function') {
      return NextResponse.json({ error: 'File foto wajib disertakan.' }, { status: 400 });
    }

    const { kelas, siswa } = await getKelasMetaAndSiswa(id, cleanNisn, username);
    if (!kelas) {
      return NextResponse.json({ error: 'Kelas tidak ditemukan' }, { status: 404 });
    }
    if (!siswa) {
      return NextResponse.json({ error: 'Siswa tidak ditemukan di kelas ini' }, { status: 404 });
    }

    const existingMap = await getSiswaProfilesByNisns([cleanNisn]);
    const oldPath = existingMap.get(cleanNisn)?.fotoPath || null;

    const buffer = Buffer.from(await file.arrayBuffer());
    const uploadRes = await uploadAvatarToStorage({
      folder: 'siswa',
      buffer,
      oldPath,
    });

    if (!uploadRes.ok) {
      return NextResponse.json({ error: uploadRes.error }, { status: 400 });
    }

    const shouldLock = lockRaw === null ? true : String(lockRaw) !== 'false';
    const upsertRes = await upsertSiswaProfile({
      nisn: cleanNisn,
      fotoUrl: uploadRes.url,
      fotoPath: uploadRes.path,
      fotoSource: 'guru',
      fotoLocked: shouldLock,
      updatedBy: username,
    });

    if (!upsertRes.ok) {
      await deleteAvatarFromStorage(uploadRes.path);
      return NextResponse.json({ error: upsertRes.error }, { status: 500 });
    }

    await logAktivitasGuru(
      username,
      'EDIT_SISWA',
      `Mengunggah foto profil siswa "${siswa.nama}" (NISN: ${cleanNisn})`
    );

    return NextResponse.json({
      success: true,
      nisn: cleanNisn,
      fotoUrl: upsertRes.profile.fotoUrl,
      fotoSource: upsertRes.profile.fotoSource,
      fotoLocked: upsertRes.profile.fotoLocked,
    });
  } catch (error) {
    console.error('Error in POST /api/kelas/[id]/siswa/foto:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan saat mengunggah foto siswa.' }, { status: 500 });
  }
}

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
    const cleanNisn = String(body?.nisn || '').trim();
    const locked = body?.locked;

    if (!cleanNisn || isTemporaryNisn(cleanNisn) || typeof locked !== 'boolean') {
      return NextResponse.json({ error: 'Parameter NISN atau status kunci tidak valid.' }, { status: 400 });
    }

    const { kelas, siswa } = await getKelasMetaAndSiswa(id, cleanNisn, username);
    if (!kelas) {
      return NextResponse.json({ error: 'Kelas tidak ditemukan' }, { status: 404 });
    }
    if (!siswa) {
      return NextResponse.json({ error: 'Siswa tidak ditemukan di kelas ini' }, { status: 404 });
    }

    const res = await setSiswaPhotoLock({
      nisn: cleanNisn,
      locked,
      updatedBy: username,
    });

    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      nisn: cleanNisn,
      fotoLocked: res.profile.fotoLocked,
      fotoUrl: res.profile.fotoUrl,
      fotoSource: res.profile.fotoSource,
    });
  } catch (error) {
    console.error('Error in PATCH /api/kelas/[id]/siswa/foto:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan pada server.' }, { status: 500 });
  }
}

export async function DELETE(request, { params }) {
  try {
    const username = await checkAuth();
    if (!username) {
      return NextResponse.json({ error: 'Tidak diizinkan' }, { status: 401 });
    }

    if (await isGuruLocked(username)) {
      return NextResponse.json({ error: 'Akun Anda sedang dikunci (Read-Only)' }, { status: 403 });
    }

    const { id } = await params;
    let body = {};
    try {
      body = await request.json();
    } catch (_) {}

    const { searchParams } = new URL(request.url);
    const cleanNisn = String(body?.nisn || searchParams.get('nisn') || '').trim();
    const lockAfterDelete = Boolean(body?.lockAfterDelete);

    if (!cleanNisn || isTemporaryNisn(cleanNisn)) {
      return NextResponse.json({ error: 'NISN siswa tidak valid.' }, { status: 400 });
    }

    const { kelas, siswa } = await getKelasMetaAndSiswa(id, cleanNisn, username);
    if (!kelas) {
      return NextResponse.json({ error: 'Kelas tidak ditemukan' }, { status: 404 });
    }
    if (!siswa) {
      return NextResponse.json({ error: 'Siswa tidak ditemukan di kelas ini' }, { status: 404 });
    }

    const existingMap = await getSiswaProfilesByNisns([cleanNisn]);
    const oldPath = existingMap.get(cleanNisn)?.fotoPath || null;

    const upsertRes = await upsertSiswaProfile({
      nisn: cleanNisn,
      fotoUrl: null,
      fotoPath: null,
      fotoSource: 'guru',
      fotoLocked: lockAfterDelete,
      updatedBy: username,
    });

    if (!upsertRes.ok) {
      return NextResponse.json({ error: upsertRes.error }, { status: 500 });
    }

    if (oldPath) {
      await deleteAvatarFromStorage(oldPath);
    }

    await logAktivitasGuru(
      username,
      'EDIT_SISWA',
      `Menghapus foto profil siswa "${siswa.nama}" (NISN: ${cleanNisn})${lockAfterDelete ? ' dan mengunci unggahan' : ''}`
    );

    return NextResponse.json({
      success: true,
      nisn: cleanNisn,
      fotoUrl: null,
      fotoSource: 'guru',
      fotoLocked: upsertRes.profile.fotoLocked,
    });
  } catch (error) {
    console.error('Error in DELETE /api/kelas/[id]/siswa/foto:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan pada server.' }, { status: 500 });
  }
}
