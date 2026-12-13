import { NextResponse } from 'next/server';
import { supabase, pencarianSiswa } from '@/lib/db';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { verifyParentShareToken } from '@/lib/parentShareToken';

function maskInitialsName(fullName = '') {
  return String(fullName || 'Siswa')
    .trim()
    .split(/\s+/)
    .map((p) => (p.length <= 1 ? '•' : `${p[0]}${'•'.repeat(Math.min(5, p.length - 1))}`))
    .join(' ');
}

export async function POST(request) {
  try {
    const ip = getClientIp(request);
    const body = await request.json();
    const { action = 'meta', token, passcode = '' } = body || {};

    const rlKey = action === 'unlock' ? `pantau-unlock:${ip}` : `pantau-meta:${ip}`;
    const rl = checkRateLimit(rlKey, { limit: action === 'unlock' ? 12 : 40, windowMs: 300_000 });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Terlalu banyak percobaan. Silakan tunggu 5 menit.' },
        { status: 429 }
      );
    }

    if (!token) {
      return NextResponse.json({ error: 'Tautan pantau tidak ditemukan.' }, { status: 400 });
    }

    const verified = await verifyParentShareToken(token);
    if (!verified) {
      return NextResponse.json(
        { error: 'Tautan pantau tidak valid atau masa berlakunya sudah habis.' },
        { status: 401 }
      );
    }

    let q = supabase
      .from('siswa')
      .select('kelas_id, nisn, nama, nilai, kelas(nama, mata_pelajaran, tahun_ajaran, semester)')
      .eq('nisn', verified.nisn)
      .is('deleted_at', null);

    if (verified.kelasId) {
      q = q.eq('kelas_id', verified.kelasId);
    }

    const { data: rows, error } = await q;
    if (error || !rows || rows.length === 0) {
      return NextResponse.json({ error: 'Data siswa tidak ditemukan.' }, { status: 404 });
    }

    const activeShareRow = rows.find((r) => r.nilai?._parent_share?.shareId === verified.shareId);
    if (!activeShareRow) {
      return NextResponse.json(
        { error: 'Tautan pantau ini sudah dinonaktifkan oleh siswa atau guru.' },
        { status: 404 }
      );
    }

    if (action === 'meta') {
      const classSummary = rows
        .filter((r) => r.kelas)
        .map((r) => `${r.kelas.mata_pelajaran || 'Mapel'} (${r.kelas.nama})`);
      return NextResponse.json({
        success: true,
        maskedName: maskInitialsName(activeShareRow.nama),
        classesLabel: classSummary.slice(0, 3).join(', '),
      });
    }

    const cleanCode = String(passcode || '').trim();
    if (!/^\d{4}$/.test(cleanCode)) {
      return NextResponse.json({ error: 'Masukkan kode akses 4 digit angka.' }, { status: 400 });
    }

    const bcrypt = await import('bcryptjs');
    const isCodeOk = bcrypt.compareSync(cleanCode, activeShareRow.nilai._parent_share.pinHash);
    if (!isCodeOk) {
      return NextResponse.json({ error: 'Kode akses 4 digit salah.' }, { status: 401 });
    }

    const searchData = await pencarianSiswa(verified.nisn, null, null, {
      skipCredentialCheck: true,
      filterKelasId: verified.kelasId || null,
    });

    const summaries = (searchData.hasil || []).map((cls) => {
      const kosongList = [];
      const belowKkmList = [];
      const remedialList = [];
      const kkm = Number(cls.kkm ?? 75);

      (cls.detailNilai || []).forEach((col) => {
        if (col.isGroup && Array.isArray(col.subDetail) && col.subDetail.length > 0) {
          col.subDetail.forEach((sub) => {
            const label = `${col.namaKolom} › ${sub.nama}`;
            if (sub.isMayoritasSudah) kosongList.push(label);
            if (typeof sub.nilaiAsli === 'number' && sub.nilaiAsli < kkm) {
              belowKkmList.push({ nama: label, nilai: sub.nilaiAsli });
            }
            if (sub.remedial) {
              remedialList.push({
                nama: label,
                status: sub.remedial.status,
                awal: sub.remedial.nilaiAwal,
                akhir: sub.remedial.nilaiAkhir,
              });
            }
          });
        } else {
          if (col.isMayoritasSudah) kosongList.push(col.namaKolom);
          if (typeof col.nilaiAsli === 'number' && col.nilaiAsli < kkm) {
            belowKkmList.push({ nama: col.namaKolom, nilai: col.nilaiAsli });
          }
          if (col.remedial) {
            remedialList.push({
              nama: col.namaKolom,
              status: col.remedial.status,
              awal: col.remedial.nilaiAwal,
              akhir: col.remedial.nilaiAkhir,
            });
          }
        }
      });

      const activeTickets = Array.isArray(cls.klarifikasiTiket) ? cls.klarifikasiTiket : [];

      return {
        kelasId: cls.kelasId,
        namaKelas: cls.namaKelas,
        mataPelajaran: cls.mataPelajaran,
        tahunAjaran: cls.tahunAjaran,
        semester: cls.semester,
        guruNama: cls.guruNama,
        guruFotoUrl: cls.guruFotoUrl || null,
        kkm: cls.kkm,
        isNilaiAkhirGenerated: cls.isNilaiAkhirGenerated,
        nilaiAkhir: cls.nilaiAkhir,
        predikat: cls.predikat,
        statusKelulusan: cls.statusKelulusan,
        jumlahAspekTerisi: cls.jumlahAspekTerisi,
        totalAspekCount: cls.totalAspekCount,
        rekapPresensi: cls.rekapPresensi,
        bonusStars: cls.bonusStars,
        catatanGuru: cls.siswa?.catatan || '',
        pengumumanKelas: cls.pengumumanKelas?.teks
          ? cls.pengumumanKelas
          : (cls.skema?.pengumumanKelas?.teks ? cls.skema.pengumumanKelas : null),
        kosongList,
        belowKkmList,
        remedialList,
        klarifikasiCount: activeTickets.filter((t) => t.status === 'menunggu' || t.status === 'diproses').length,
        klarifikasiList: activeTickets.slice(0, 5).map((t) => ({
          id: t.id,
          kolomNama: t.kolomNama,
          jenis: t.jenis,
          status: t.status,
          balasanGuru: t.balasanGuru || '',
          updatedAt: t.updatedAt || t.createdAt,
        })),
      };
    });

    return NextResponse.json({
      success: true,
      studentName: activeShareRow.nama,
      studentFotoUrl: searchData.studentProfile?.fotoUrl || null,
      nisn: verified.nisn,
      generatedAt: new Date().toISOString(),
      classes: summaries,
    });
  } catch (err) {
    console.error('Error in POST /api/pantau:', err);
    return NextResponse.json({ error: 'Terjadi kesalahan pada server.' }, { status: 500 });
  }
}
