import { NextResponse, after } from 'next/server';
import { checkAuth, checkSuperadminAuth } from '@/lib/auth';
import { getKelasById, updateKelas, deleteKelas } from '@/lib/db';
import { enqueueGradeNotificationsBulk } from '@/lib/webPush';

export const dynamic = 'force-dynamic';



export async function GET(request, { params }) {
  try {
    const username = await checkAuth();
    if (!username) {
      return NextResponse.json({ error: 'Tidak diizinkan' }, { status: 401 });
    }

    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const isWalikelas = searchParams.get('walikelas') === 'true';

    if (isWalikelas) {
      // Wali kelas mode: validate same school AND role/rombel match (unless owner/admin/superadmin)
      const { getGuru } = await import('@/lib/db');
      const [guru, isSuperadmin] = await Promise.all([
        getGuru(username),
        checkSuperadminAuth()
      ]);
      if (!guru || (!isSuperadmin && !guru.sekolah_id)) {
        return NextResponse.json({ error: 'Sekolah belum diatur' }, { status: 400 });
      }

      const kelas = await getKelasById(id); // no username filter
      if (!kelas) {
        return NextResponse.json({ error: 'Kelas tidak ditemukan' }, { status: 404 });
      }

      if (isSuperadmin || kelas.guru_username?.toLowerCase() === username.toLowerCase()) {
        return NextResponse.json(kelas);
      }

      const kelasOwner = await getGuru(kelas.guru_username);
      if (!kelasOwner || kelasOwner.sekolah_id !== guru.sekolah_id) {
        return NextResponse.json({ error: 'Akses ditolak. Kelas ini bukan dari sekolah Anda.' }, { status: 403 });
      }

      const isAdminSekolah = !!guru.is_admin_sekolah;
      const isMatchingWaliKelas =
        guru.walikelas_tingkatan &&
        guru.walikelas_rombel_nama &&
        Number(kelas.tingkatan) === Number(guru.walikelas_tingkatan) &&
        String(kelas.rombelNama || '').trim().toLowerCase() === String(guru.walikelas_rombel_nama).trim().toLowerCase();

      if (!isAdminSekolah && !isMatchingWaliKelas) {
        return NextResponse.json(
          { error: 'Akses ditolak. Hanya wali kelas rombel terkait atau admin sekolah yang dapat melihat detail kelas ini.' },
          { status: 403 }
        );
      }

      return NextResponse.json(kelas);
    }

    const kelas = await getKelasById(id, username);
    
    if (!kelas) {
      return NextResponse.json({ error: 'Kelas tidak ditemukan' }, { status: 404 });
    }
    
    return NextResponse.json(kelas);
  } catch (error) {
    console.error('Error in GET kelas by id API:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan pada server' }, { status: 500 });
  }
}

export async function PATCH(request, { params }) {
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
    const fieldsToUpdate = await request.json();

    try {
      const prevKelas = fieldsToUpdate?.isNilaiAkhirGenerated === true
        ? await getKelasById(id, username)
        : null;

      const updated = await updateKelas(id, fieldsToUpdate, username);
      if (!updated) {
        return NextResponse.json({ error: 'Kelas tidak ditemukan' }, { status: 404 });
      }

      // Log teacher activity
      const { logAktivitasGuru } = await import('@/lib/db');
      if (fieldsToUpdate.archived === true) {
        await logAktivitasGuru(username, 'ARSIP_KELAS', `Mengarsipkan kelas "${updated.nama}"`);
      } else if (fieldsToUpdate.archived === false) {
        await logAktivitasGuru(username, 'AKTIFKAN_KELAS', `Mengaktifkan kelas "${updated.nama}"`);
      } else {
        await logAktivitasGuru(username, 'EDIT_KELAS', `Memperbarui kelas "${updated.nama}"`);
      }

      if (
        fieldsToUpdate?.isNilaiAkhirGenerated === true &&
        prevKelas &&
        !prevKelas.isNilaiAkhirGenerated &&
        !updated.archived &&
        Array.isArray(updated.siswa) &&
        updated.siswa.length > 0
      ) {
        const publishPayloads = updated.siswa.map((s) => ({
          nisn: s.nisn,
          kelasId: id,
          namaKelas: updated.nama,
          mataPelajaran: updated.mataPelajaran || '',
          namaSiswa: s.nama,
          kolomDiubah: ['Nilai Akhir Resmi'],
        }));
        after(async () => {
          await enqueueGradeNotificationsBulk(publishPayloads);
        });
      }

      return NextResponse.json({ success: true, kelas: updated });
    } catch (dbError) {
      return NextResponse.json({ error: dbError.message || 'Gagal memperbarui kelas' }, { status: 400 });
    }
  } catch (error) {
    console.error('Error in PATCH kelas by id API:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan pada server' }, { status: 500 });
  }
}

export async function DELETE(request, { params }) {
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
    const kelas = await getKelasById(id, username);
    if (!kelas) {
      return NextResponse.json({ error: 'Kelas tidak ditemukan' }, { status: 404 });
    }

    const success = await deleteKelas(id, username);
    
    if (!success) {
      return NextResponse.json({ error: 'Gagal menghapus kelas' }, { status: 400 });
    }

    // Log teacher activity
    const { logAktivitasGuru } = await import('@/lib/db');
    await logAktivitasGuru(username, 'HAPUS_KELAS', `Menghapus kelas "${kelas.nama}"`);
    
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error in DELETE kelas by id API:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan pada server' }, { status: 500 });
  }
}
