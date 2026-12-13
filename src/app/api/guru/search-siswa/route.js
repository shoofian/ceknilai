import { NextResponse } from 'next/server';
import { checkAuth } from '@/lib/auth';
import { supabase, getSiswaProfilesByNisns } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    const username = await checkAuth();
    if (!username) {
      return NextResponse.json({ error: 'Tidak diizinkan' }, { status: 401 });
    }

    if (!supabase) {
      return NextResponse.json({ success: true, results: [] });
    }

    const { searchParams } = new URL(request.url);
    const rawQ = (searchParams.get('q') || '').trim();
    const safeQ = rawQ.replace(/[%*,()\\]/g, '').trim().slice(0, 60);

    if (safeQ.length < 2) {
      return NextResponse.json({ success: true, results: [] });
    }

    const { data: kelasRows, error: kelasErr } = await supabase
      .from('kelas')
      .select('id, nama, mata_pelajaran, tahun_ajaran, semester')
      .eq('guru_username', username)
      .eq('archived', false);

    if (kelasErr || !Array.isArray(kelasRows) || kelasRows.length === 0) {
      return NextResponse.json({ success: true, results: [] });
    }

    const kelasMap = new Map(kelasRows.map((k) => [String(k.id), k]));
    const classIds = kelasRows.map((k) => k.id);

    const { data: siswaRows, error: siswaErr } = await supabase
      .from('siswa')
      .select('kelas_id, nisn, nama, catatan, nilai')
      .in('kelas_id', classIds)
      .is('deleted_at', null)
      .or(`nama.ilike.%${safeQ}%,nisn.ilike.%${safeQ}%`)
      .limit(20);

    if (siswaErr || !Array.isArray(siswaRows)) {
      if (siswaErr) console.error('Error searching students globally:', siswaErr);
      return NextResponse.json({ success: true, results: [] });
    }

    const profileMap = await getSiswaProfilesByNisns(siswaRows.map((r) => r.nisn));

    const results = siswaRows.map((row) => {
      const cls = kelasMap.get(String(row.kelas_id));
      const prof = profileMap.get(String(row.nisn || '').trim());
      const tickets = Array.isArray(row.nilai?._klarifikasi) ? row.nilai._klarifikasi : [];
      const openTicketCount = tickets.filter(
        (t) => t.status === 'menunggu' || t.status === 'diproses'
      ).length;

      return {
        kelasId: row.kelas_id,
        namaKelas: cls?.nama || 'Kelas',
        mataPelajaran: cls?.mata_pelajaran || 'Mata Pelajaran',
        tahunAjaran: cls?.tahun_ajaran || '',
        semester: cls?.semester || '',
        nisn: row.nisn,
        nama: row.nama,
        fotoUrl: prof?.fotoUrl || null,
        catatan: row.catatan || '',
        openTicketCount,
      };
    });

    results.sort((a, b) => {
      const cmpName = String(a.nama || '').localeCompare(String(b.nama || ''), 'id');
      if (cmpName !== 0) return cmpName;
      return String(a.namaKelas || '').localeCompare(String(b.namaKelas || ''), 'id');
    });

    return NextResponse.json({ success: true, results });
  } catch (err) {
    console.error('Error in GET /api/guru/search-siswa:', err);
    return NextResponse.json({ error: 'Terjadi kesalahan pada server.' }, { status: 500 });
  }
}
