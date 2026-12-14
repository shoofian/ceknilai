import { NextResponse } from 'next/server';
import { supabase } from '@/lib/db';
import { getExpectedAcademicTerm } from '@/lib/semesterPhase';
import {
  ensureTodayDailySessionIfDue,
  getRombelStudentsForDaily,
  getWitaDateParts,
  mergeDailySessionEntries,
  normalizeActiveDays,
  signRepresentativeToken,
  verifyDailyPin,
  verifyRepresentativeToken,
} from '@/lib/presensiHarian';

export const dynamic = 'force-dynamic';

async function loadConfigByCode(kode) {
  const clean = String(kode || '').trim();
  if (!clean) return null;
  const { data } = await supabase
    .from('walikelas_presensi_config')
    .select('*')
    .eq('access_code', clean)
    .maybeSingle();
  return data || null;
}

async function authorizeRep(request, config) {
  const token = request.headers.get('x-rep-token');
  if (!token) return null;
  const payload = await verifyRepresentativeToken(token);
  if (!payload) return null;
  if (payload.accessCode !== config.access_code) return null;
  if (Number(payload.pinVersion) !== Number(config.pin_version)) return null;
  return payload;
}

export async function GET(request, { params }) {
  try {
    const { kode } = await params;
    const config = await loadConfigByCode(kode);
    if (!config || !config.is_enabled) {
      return NextResponse.json(
        { error: 'Tautan presensi harian kelas tidak ditemukan atau sedang dinonaktifkan oleh Wali Kelas.' },
        { status: 404 }
      );
    }

    const repPayload = await authorizeRep(request, config);
    const wita = getWitaDateParts();

    if (!repPayload) {
      return NextResponse.json({
        authenticated: false,
        rombelInfo: {
          tingkatan: config.tingkatan,
          rombelNama: config.rombel_nama,
          todayWita: wita.dateStr,
        },
      });
    }

    await ensureTodayDailySessionIfDue(config);

    const url = new URL(request.url);
    const targetDate = String(url.searchParams.get('tanggal') || wita.dateStr).trim();
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(targetDate) ? targetDate : wita.dateStr;

    const [{ data: session }, { data: recentSessions }, students] = await Promise.all([
      supabase
        .from('presensi_harian_kelas')
        .select('*')
        .eq('sekolah_id', config.sekolah_id)
        .eq('tingkatan', Number(config.tingkatan))
        .eq('rombel_nama', config.rombel_nama)
        .eq('tanggal', validDate)
        .maybeSingle(),
      supabase
        .from('presensi_harian_kelas')
        .select('tanggal, is_submitted, auto_created, submitted_by, submitted_at')
        .eq('sekolah_id', config.sekolah_id)
        .eq('tingkatan', Number(config.tingkatan))
        .eq('rombel_nama', config.rombel_nama)
        .order('tanggal', { ascending: false })
        .limit(14),
      getRombelStudentsForDaily(config.sekolah_id, config.tingkatan, config.rombel_nama),
    ]);

    return NextResponse.json({
      authenticated: true,
      repName: repPayload.repName || 'Perwakilan Kelas',
      rombelInfo: {
        tingkatan: config.tingkatan,
        rombelNama: config.rombel_nama,
        todayWita: wita.dateStr,
        activeDays: normalizeActiveDays(config.active_days),
      },
      tanggal: validDate,
      session: session || null,
      recentSessions: recentSessions || [],
      students,
    });
  } catch (error) {
    console.error('Error in GET /api/absen-kelas/[kode]:', error);
    return NextResponse.json({ error: 'Gagal memuat halaman presensi kelas.' }, { status: 500 });
  }
}

export async function POST(request, { params }) {
  try {
    const { kode } = await params;
    const config = await loadConfigByCode(kode);
    if (!config || !config.is_enabled) {
      return NextResponse.json(
        { error: 'Tautan presensi harian kelas tidak ditemukan atau sedang dinonaktifkan.' },
        { status: 404 }
      );
    }

    const body = await request.json();
    const pin = String(body.pin || '').trim();
    const repName = String(body.repName || 'Perwakilan Kelas').trim().slice(0, 60) || 'Perwakilan Kelas';

    if (!verifyDailyPin(pin, config.pin_hash)) {
      return NextResponse.json({ error: 'PIN kelas tidak sesuai. Periksa kembali PIN dari Wali Kelas.' }, { status: 401 });
    }

    const token = await signRepresentativeToken({
      scope: 'walikelas_presensi_rep',
      accessCode: config.access_code,
      pinVersion: Number(config.pin_version) || 1,
      sekolahId: config.sekolah_id,
      tingkatan: Number(config.tingkatan),
      rombelNama: config.rombel_nama,
      repName,
    });

    return NextResponse.json({
      success: true,
      token,
      repName,
    });
  } catch (error) {
    console.error('Error in POST /api/absen-kelas/[kode]:', error);
    return NextResponse.json({ error: 'Gagal memverifikasi PIN kelas.' }, { status: 500 });
  }
}

export async function PUT(request, { params }) {
  try {
    const { kode } = await params;
    const config = await loadConfigByCode(kode);
    if (!config || !config.is_enabled) {
      return NextResponse.json(
        { error: 'Tautan presensi harian kelas tidak ditemukan atau sedang dinonaktifkan.' },
        { status: 404 }
      );
    }

    const repPayload = await authorizeRep(request, config);
    if (!repPayload) {
      return NextResponse.json(
        { error: 'Sesi perwakilan kelas tidak valid atau PIN telah diperbarui oleh Wali Kelas.' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const tanggal = String(body.tanggal || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) {
      return NextResponse.json({ error: 'Format tanggal tidak valid (YYYY-MM-DD).' }, { status: 400 });
    }

    const repName =
      String(body.repName || repPayload.repName || 'Perwakilan Kelas').trim().slice(0, 60) ||
      'Perwakilan Kelas';

    const { data: existingSession } = await supabase
      .from('presensi_harian_kelas')
      .select('*')
      .eq('sekolah_id', config.sekolah_id)
      .eq('tingkatan', Number(config.tingkatan))
      .ilike('rombel_nama', config.rombel_nama.trim())
      .eq('tanggal', tanggal)
      .maybeSingle();

    const nowIso = new Date().toISOString();
    const { entries: mergedEntries, conflicts } = mergeDailySessionEntries({
      existingEntries: existingSession?.entries || {},
      incomingEntries: body.entries,
      changedNisns: body.changedNisns,
      actorName: repName,
      expectedUpdatedAt: body.expectedUpdatedAt || null,
      existingUpdatedAt: existingSession?.updated_at || null,
      forceOverwrite: Boolean(body.forceOverwrite),
      nowIso,
    });

    if (conflicts.length > 0) {
      return NextResponse.json(
        {
          error: 'Terjadi perubahan bersamaan oleh pengisi lain pada siswa yang sama.',
          conflict: true,
          conflicts,
          latestSession: existingSession,
        },
        { status: 409 }
      );
    }

    const term = getExpectedAcademicTerm(new Date(`${tanggal}T08:00:00+08:00`));

    const { data: saved, error } = await supabase
      .from('presensi_harian_kelas')
      .upsert(
        {
          sekolah_id: config.sekolah_id,
          tingkatan: Number(config.tingkatan),
          rombel_nama: config.rombel_nama,
          tanggal,
          tahun_ajaran: term.tahunAjaran,
          semester: term.semester,
          entries: mergedEntries,
          is_submitted: true,
          submitted_by: repName,
          submitted_at: nowIso,
          updated_at: nowIso,
        },
        { onConflict: 'sekolah_id,tingkatan,rombel_nama,tanggal' }
      )
      .select('*')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message || 'Gagal menyimpan presensi kelas.' }, { status: 500 });
    }

    return NextResponse.json({ success: true, session: saved });
  } catch (error) {
    console.error('Error in PUT /api/absen-kelas/[kode]:', error);
    return NextResponse.json({ error: 'Gagal menyimpan presensi kelas.' }, { status: 500 });
  }
}
