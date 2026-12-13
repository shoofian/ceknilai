import { NextResponse } from 'next/server';
import { checkAuth } from '@/lib/auth';
import { supabase, getGuru, isGuruLocked, logAktivitasGuru } from '@/lib/db';
import { uploadAvatarToStorage, deleteAvatarFromStorage } from '@/lib/avatarStorage';

export async function POST(request) {
  try {
    const username = await checkAuth();
    if (!username) {
      return NextResponse.json({ error: 'Tidak diizinkan' }, { status: 401 });
    }

    if (await isGuruLocked(username)) {
      return NextResponse.json({ error: 'Akun Anda sedang dikunci (Read-Only)' }, { status: 403 });
    }

    if (!supabase) {
      return NextResponse.json({ error: 'Database tidak tersedia.' }, { status: 500 });
    }

    const formData = await request.formData();
    const file = formData.get('file');
    if (!file || typeof file.arrayBuffer !== 'function') {
      return NextResponse.json({ error: 'File foto wajib disertakan.' }, { status: 400 });
    }

    const guru = await getGuru(username);
    if (!guru) {
      return NextResponse.json({ error: 'Akun guru tidak ditemukan.' }, { status: 404 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const uploadRes = await uploadAvatarToStorage({
      folder: 'guru',
      buffer,
      oldPath: guru.foto_path || null,
    });

    if (!uploadRes.ok) {
      return NextResponse.json({ error: uploadRes.error }, { status: 400 });
    }

    const { error: upErr } = await supabase
      .from('guru')
      .update({
        foto_url: uploadRes.url,
        foto_path: uploadRes.path,
      })
      .eq('username', guru.username);

    if (upErr) {
      await deleteAvatarFromStorage(uploadRes.path);
      if (upErr.code === '42703') {
        return NextResponse.json(
          {
            error:
              'Kolom foto profil guru belum dibuat di database. Jalankan SQL database/profile_photos_schema.sql di Supabase terlebih dahulu.',
          },
          { status: 500 }
        );
      }
      console.error('Error saving guru photo URL:', upErr);
      return NextResponse.json({ error: 'Gagal menyimpan foto profil ke database.' }, { status: 500 });
    }

    await logAktivitasGuru(guru.username, 'EDIT_PROFIL', 'Memperbarui foto profil guru');

    return NextResponse.json({
      success: true,
      foto_url: uploadRes.url,
    });
  } catch (error) {
    console.error('Error in POST /api/profil/foto:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan saat mengunggah foto.' }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    const username = await checkAuth();
    if (!username) {
      return NextResponse.json({ error: 'Tidak diizinkan' }, { status: 401 });
    }

    if (await isGuruLocked(username)) {
      return NextResponse.json({ error: 'Akun Anda sedang dikunci (Read-Only)' }, { status: 403 });
    }

    if (!supabase) {
      return NextResponse.json({ error: 'Database tidak tersedia.' }, { status: 500 });
    }

    const guru = await getGuru(username);
    if (!guru) {
      return NextResponse.json({ error: 'Akun guru tidak ditemukan.' }, { status: 404 });
    }

    const oldPath = guru.foto_path || null;

    const { error: upErr } = await supabase
      .from('guru')
      .update({ foto_url: null, foto_path: null })
      .eq('username', guru.username);

    if (upErr) {
      if (upErr.code === '42703') {
        return NextResponse.json(
          {
            error:
              'Kolom foto profil guru belum dibuat di database. Jalankan SQL database/profile_photos_schema.sql.',
          },
          { status: 500 }
        );
      }
      return NextResponse.json({ error: 'Gagal menghapus foto profil.' }, { status: 500 });
    }

    if (oldPath) {
      await deleteAvatarFromStorage(oldPath);
    }

    await logAktivitasGuru(guru.username, 'EDIT_PROFIL', 'Menghapus foto profil guru');

    return NextResponse.json({ success: true, foto_url: null });
  } catch (error) {
    console.error('Error in DELETE /api/profil/foto:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan server.' }, { status: 500 });
  }
}
