import { NextResponse } from 'next/server';
import { getKelasById, findExistingSiswaProfileByNisn } from '@/lib/db';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { isTemporaryNisn } from '@/lib/studentIdentity';

export async function POST(request) {
  try {
    const ip = getClientIp(request);
    const rl = checkRateLimit(`join-check:${ip}`, { limit: 20, windowMs: 60_000 });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Terlalu banyak permintaan. Silakan coba lagi sebentar.' },
        { status: 429 }
      );
    }

    const body = await request.json();
    const cleanKode = String(body?.kodeKelas || '').trim();
    const cleanNisn = String(body?.nisn || '').trim();

    if (!cleanKode || !cleanNisn) {
      return NextResponse.json(
        { error: 'Mohon masukkan Kode Kelas dan NISN terlebih dahulu.' },
        { status: 400 }
      );
    }

    if (isTemporaryNisn(cleanNisn)) {
      return NextResponse.json(
        { error: 'Harap gunakan NISN asli Anda (bukan ID Sementara TMP).' },
        { status: 400 }
      );
    }

    const kelas = await getKelasById(cleanKode, null);
    if (!kelas) {
      return NextResponse.json(
        { error: 'Kode Kelas tidak valid atau kelas tidak ditemukan.' },
        { status: 404 }
      );
    }
    if (kelas.archived) {
      return NextResponse.json(
        { error: 'Kelas ini sudah diarsipkan dan tidak menerima pendaftaran baru.' },
        { status: 403 }
      );
    }

    const existing = await findExistingSiswaProfileByNisn(cleanNisn);
    if (existing?.kelasIds?.includes(cleanKode)) {
      return NextResponse.json(
        { error: 'NISN ini sudah terdaftar di kelas tersebut.' },
        { status: 409 }
      );
    }

    const kelasSummary = {
      nama: kelas.nama,
      mataPelajaran: kelas.mataPelajaran,
    };

    if (existing) {
      return NextResponse.json({
        found: true,
        profile: {
          nisn: existing.nisn,
          nama: existing.nama,
          hasTanggalLahir: Boolean(existing.tanggalLahir),
        },
        kelas: kelasSummary,
      });
    }

    return NextResponse.json({
      found: false,
      kelas: kelasSummary,
    });
  } catch (error) {
    console.error('Error in /api/kelas/join/check:', error);
    return NextResponse.json(
      { error: 'Terjadi kesalahan server internal.' },
      { status: 500 }
    );
  }
}
