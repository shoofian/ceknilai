import { NextResponse } from 'next/server';
import { getKelasById, addSiswaToKelas, findExistingSiswaProfileByNisn } from '@/lib/db';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { isTemporaryNisn } from '@/lib/studentIdentity';

export async function POST(request) {
  try {
    const ip = getClientIp(request);
    const rl = checkRateLimit(`join:${ip}`, { limit: 15, windowMs: 60_000 });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Terlalu banyak permintaan. Silakan coba lagi sebentar.' },
        { status: 429 }
      );
    }

    const body = await request.json();
    const { kodeKelas, nisn, nama, tanggalLahir } = body;

    const cleanKode = String(kodeKelas || '').trim();
    const cleanNisn = String(nisn || '').trim();
    const cleanNama = String(nama || '').trim();
    const cleanTgl = String(tanggalLahir || '').trim();

    if (!cleanKode || !cleanNisn) {
      return NextResponse.json(
        { error: "Mohon lengkapi Kode Kelas dan NISN." },
        { status: 400 }
      );
    }

    if (isTemporaryNisn(cleanNisn)) {
      return NextResponse.json(
        { error: "Harap gunakan NISN asli Anda (bukan ID Sementara TMP)." },
        { status: 400 }
      );
    }

    // Cek apakah kelas dengan kode tersebut ada
    // getKelasById dengan guruUsername null agar bisa diakses publik
    const kelas = await getKelasById(cleanKode, null);
    if (!kelas) {
      return NextResponse.json(
        { error: "Kode Kelas tidak valid atau kelas tidak ditemukan." },
        { status: 404 }
      );
    }
    if (kelas.archived) {
      return NextResponse.json(
        { error: "Kelas ini sudah diarsipkan dan tidak menerima pendaftaran baru." },
        { status: 403 }
      );
    }

    const existingProfile = await findExistingSiswaProfileByNisn(cleanNisn);
    if (existingProfile?.kelasIds?.includes(cleanKode)) {
      return NextResponse.json(
        { error: "Siswa dengan NISN tersebut sudah ada di kelas ini." },
        { status: 409 }
      );
    }

    // Jika NISN sudah terdaftar di sistem, gunakan nama (dan tanggal lahir jika ada) dari profil lama
    const finalNama = existingProfile ? existingProfile.nama : cleanNama;
    const finalTgl = existingProfile?.tanggalLahir || cleanTgl;

    if (!finalNama) {
      return NextResponse.json(
        { error: "Mohon lengkapi Nama Lengkap." },
        { status: 400 }
      );
    }

    if (!finalTgl || finalTgl === "1900-01-01" || finalTgl === "-") {
      return NextResponse.json(
        { error: "Harap masukkan Tanggal Lahir asli yang valid." },
        { status: 400 }
      );
    }

    const siswaBaru = {
      nisn: cleanNisn,
      nama: finalNama,
      tanggalLahir: finalTgl,
      nilai: {},
      catatan: ""
    };

    const newStudent = await addSiswaToKelas(cleanKode, siswaBaru, null);
    
    if (!newStudent) {
      return NextResponse.json(
        { error: "Gagal mendaftar ke kelas. Mungkin terjadi kesalahan sistem." },
        { status: 500 }
      );
    }

    return NextResponse.json({ 
      success: true, 
      message: `Berhasil bergabung ke kelas ${kelas.nama}!`,
      kelas: {
        nama: kelas.nama,
        mataPelajaran: kelas.mataPelajaran
      }
    });

  } catch (error) {
    console.error("Error in /api/kelas/join:", error);
    return NextResponse.json(
      { error: error.message || "Terjadi kesalahan server internal." },
      { status: 500 }
    );
  }
}
