import { NextResponse } from 'next/server';
import { supabase, getGuru, getKelasById } from '@/lib/db';
import { checkAuth } from '@/lib/auth';
import { ensureTodayDailySessionIfDue, getWitaDateParts } from '@/lib/presensiHarian';

export const dynamic = 'force-dynamic';

export async function GET(request, { params }) {
  try {
    const username = await checkAuth();
    if (!username) {
      return NextResponse.json({ error: 'Tidak diizinkan' }, { status: 401 });
    }

    const { id } = await params;
    const [guru, kelas] = await Promise.all([
      getGuru(username),
      getKelasById(id, username),
    ]);

    if (!kelas) {
      return NextResponse.json({ error: 'Kelas tidak ditemukan' }, { status: 404 });
    }

    if (!guru?.sekolah_id || !kelas.tingkatan || !kelas.rombelNama) {
      return NextResponse.json({ available: false, reason: 'rombel_not_linked' });
    }

    const { data: config } = await supabase
      .from('walikelas_presensi_config')
      .select('*')
      .eq('sekolah_id', guru.sekolah_id)
      .eq('tingkatan', Number(kelas.tingkatan))
      .ilike('rombel_nama', kelas.rombelNama.trim())
      .maybeSingle();

    if (config) {
      await ensureTodayDailySessionIfDue(config);
    }

    const wita = getWitaDateParts();
    const url = new URL(request.url);
    const reqDate = String(url.searchParams.get('tanggal') || wita.dateStr).trim();
    const tanggal = /^\d{4}-\d{2}-\d{2}$/.test(reqDate) ? reqDate : wita.dateStr;

    const { data: session } = await supabase
      .from('presensi_harian_kelas')
      .select('*')
      .eq('sekolah_id', guru.sekolah_id)
      .eq('tingkatan', Number(kelas.tingkatan))
      .ilike('rombel_nama', kelas.rombelNama.trim())
      .eq('tanggal', tanggal)
      .maybeSingle();

    if (!session) {
      return NextResponse.json({
        available: false,
        tanggal,
        reason: 'no_session',
      });
    }

    const entries = session.entries || {};
    const nameByNisn = new Map((kelas.siswa || []).map((s) => [String(s.nisn), s.nama]));
    const counts = { S: 0, I: 0, D: 0, A: 0 };
    const details = [];

    Object.entries(entries).forEach(([nisn, info]) => {
      const st = String(info?.status || 'H').toUpperCase();
      if (st === 'S' || st === 'I' || st === 'D' || st === 'A') {
        counts[st] += 1;
        details.push({
          nisn,
          nama: nameByNisn.get(nisn) || nisn,
          status: st,
          catatan: info?.catatan || '',
        });
      }
    });

    details.sort((a, b) => String(a.nama).localeCompare(String(b.nama), 'id'));

    return NextResponse.json({
      available: true,
      tanggal,
      isSubmitted: Boolean(session.is_submitted),
      submittedBy: session.submitted_by || null,
      submittedAt: session.submitted_at || null,
      counts,
      details,
      entries,
    });
  } catch (error) {
    console.error('Error in GET /api/kelas/[id]/presensi-harian:', error);
    return NextResponse.json({ error: 'Gagal memuat info presensi harian kelas.' }, { status: 500 });
  }
}
