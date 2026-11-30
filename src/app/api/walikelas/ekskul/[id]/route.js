import { NextResponse } from 'next/server';
import { checkAuth, checkSuperadminAuth } from '@/lib/auth';
import { getGuru, isGuruLocked } from '@/lib/db';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: { persistSession: false }
});

export async function DELETE(request, { params }) {
  try {
    const username = await checkAuth();
    if (!username) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    if (await isGuruLocked(username)) {
      return NextResponse.json({ error: 'Akun Anda sedang dikunci (Read-Only)' }, { status: 403 });
    }
    
    const [guru, isSuperadmin] = await Promise.all([
      getGuru(username),
      checkSuperadminAuth()
    ]);
    if (!guru || (!isSuperadmin && !guru.is_admin_sekolah && (!guru.walikelas_tingkatan || !guru.walikelas_rombel_nama))) {
      return NextResponse.json({ error: 'Bukan wali kelas' }, { status: 403 });
    }

    const { id } = await params;

    const { data: existing, error: findErr } = await supabase
      .from('nilai_ekskul')
      .select('id, nisn, sekolah_id')
      .eq('id', id)
      .eq('sekolah_id', guru.sekolah_id)
      .maybeSingle();

    if (findErr) throw findErr;
    if (!existing) {
      return NextResponse.json({ error: 'Data ekskul tidak ditemukan' }, { status: 404 });
    }

    if (!isSuperadmin && !guru.is_admin_sekolah) {
      const cleanNisn = String(existing.nisn || '').trim();
      const { data: bankMatch } = await supabase
        .from('bank_siswa')
        .select('nisn')
        .eq('sekolah_id', guru.sekolah_id)
        .eq('tingkatan', Number(guru.walikelas_tingkatan))
        .ilike('rombel', guru.walikelas_rombel_nama.trim())
        .eq('nisn', cleanNisn)
        .limit(1)
        .maybeSingle();

      if (!bankMatch) {
        const { data: kelasSiswaMatch } = await supabase
          .from('siswa')
          .select('nisn, kelas!inner(tingkatan, rombel_nama, guru!inner(sekolah_id))')
          .eq('nisn', cleanNisn)
          .eq('kelas.tingkatan', Number(guru.walikelas_tingkatan))
          .ilike('kelas.rombel_nama', guru.walikelas_rombel_nama.trim())
          .eq('kelas.guru.sekolah_id', guru.sekolah_id)
          .is('deleted_at', null)
          .limit(1)
          .maybeSingle();

        if (!kelasSiswaMatch) {
          return NextResponse.json({ error: 'Akses ditolak. Siswa bukan bagian dari rombel wali kelas Anda.' }, { status: 403 });
        }
      }
    }

    const { error } = await supabase
      .from('nilai_ekskul')
      .delete()
      .eq('id', id)
      .eq('sekolah_id', guru.sekolah_id);

    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error in DELETE /api/walikelas/ekskul/[id]:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
