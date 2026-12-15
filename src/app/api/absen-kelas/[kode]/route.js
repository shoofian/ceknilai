import { NextResponse } from 'next/server';
import { getSiswaPinConfig, supabase } from '@/lib/db';
import { getExpectedAcademicTerm } from '@/lib/semesterPhase';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { setupFirstTimeStudentPin, verifyStudentPortalCredentials } from '@/lib/studentAuth';
import {
  REP_COOKIE_NAME,
  ensureTodayDailySessionIfDue,
  getRombelStudentsForDaily,
  getWitaDateParts,
  isDateWithinRepWindow,
  mergeDailySessionEntries,
  normalizeActiveDays,
  signRepresentativeToken,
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
  const cookieToken = request.cookies?.get(REP_COOKIE_NAME)?.value;
  const headerToken = request.headers.get('x-rep-token');
  const token = cookieToken || headerToken;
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
      repNisn: repPayload.nisn || null,
      rombelInfo: {
        tingkatan: config.tingkatan,
        rombelNama: config.rombel_nama,
        todayWita: wita.dateStr,
        activeDays: normalizeActiveDays(config.active_days),
        maxPastDays: 7,
      },
      tanggal: validDate,
      session: session || null,
      isLockedByWali: Boolean(session?.submitted_by?.startsWith('Wali Kelas')),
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
    const ip = getClientIp(request);
    const rl = checkRateLimit(`rep-login:${ip}:${kode}`, { limit: 6, windowMs: 15 * 60 * 1000 });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Terlalu banyak percobaan login. Silakan tunggu 15 menit lagi.' },
        { status: 429 }
      );
    }

    const config = await loadConfigByCode(kode);
    if (!config || !config.is_enabled) {
      return NextResponse.json(
        { error: 'Tautan presensi harian kelas tidak ditemukan atau sedang dinonaktifkan.' },
        { status: 404 }
      );
    }

    const body = await request.json();
    const action = String(body.action || 'login').trim();
    const nisn = String(body.nisn || '').trim();

    if (!nisn) {
      return NextResponse.json({ error: 'NISN siswa wajib diisi.' }, { status: 400 });
    }

    // Verify that the student actually belongs to this class rombel
    const rombelStudents = await getRombelStudentsForDaily(
      config.sekolah_id,
      config.tingkatan,
      config.rombel_nama
    );
    const matchedStudent = rombelStudents.find(
      (s) => String(s.nisn).trim() === nisn
    );
    if (!matchedStudent) {
      return NextResponse.json(
        { error: 'NISN Anda tidak terdaftar pada kelas ini.' },
        { status: 403 }
      );
    }

    // Step 1: Check whether this student already has a synchronized PIN from Cek Nilai
    if (action === 'check_nisn') {
      const { pinConfig } = await getSiswaPinConfig(nisn, null);
      return NextResponse.json({
        existsInClass: true,
        hasPin: Boolean(pinConfig?.pinHash),
        studentName: matchedStudent.nama,
      });
    }

    // Step 2B: First-time PIN creation (synchronized with Cek Nilai) + immediate login
    if (action === 'setup_and_login') {
      const setupResult = await setupFirstTimeStudentPin({
        nisn,
        tanggalLahir: body.tanggalLahir,
        newPin: body.newPin,
        question: body.question,
        answer: body.answer,
      });
      if (!setupResult.ok) {
        return NextResponse.json(
          { error: setupResult.error },
          { status: setupResult.status || 400 }
        );
      }
    } else {
      // Step 2A: Login using NISN + 6-digit PIN
      const studentPin = body.studentPin ? String(body.studentPin).trim() : null;
      const credCheck = await verifyStudentPortalCredentials({
        nisn,
        pin: studentPin,
        loginMode: 'pin',
      });
      if (!credCheck.ok) {
        return NextResponse.json(
          { error: credCheck.error },
          { status: credCheck.status || 401 }
        );
      }
    }

    const officialRepName = String(matchedStudent.nama || 'Perwakilan Kelas').trim().slice(0, 60);

    const token = await signRepresentativeToken({
      scope: 'walikelas_presensi_rep',
      accessCode: config.access_code,
      pinVersion: Number(config.pin_version) || 1,
      sekolahId: config.sekolah_id,
      tingkatan: Number(config.tingkatan),
      rombelNama: config.rombel_nama,
      nisn,
      repName: officialRepName,
    });

    const res = NextResponse.json({
      success: true,
      repName: officialRepName,
      repNisn: nisn,
    });
    res.cookies.set(REP_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 30 * 24 * 60 * 60, // 30 days
    });
    return res;
  } catch (error) {
    console.error('Error in POST /api/absen-kelas/[kode]:', error);
    return NextResponse.json({ error: 'Gagal memverifikasi login perwakilan kelas.' }, { status: 500 });
  }
}

export async function DELETE() {
  const res = NextResponse.json({ success: true });
  res.cookies.set(REP_COOKIE_NAME, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  return res;
}

export async function PUT(request, { params }) {
  try {
    const { kode } = await params;
    const ip = getClientIp(request);
    const rl = checkRateLimit(`rep-save:${ip}:${kode}`, { limit: 30, windowMs: 60 * 1000 });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Terlalu banyak permintaan simpan. Coba lagi sebentar.' },
        { status: 429 }
      );
    }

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

    const wita = getWitaDateParts();
    if (!isDateWithinRepWindow(tanggal, wita.dateStr, 7)) {
      return NextResponse.json(
        {
          error:
            tanggal > wita.dateStr
              ? 'Tidak dapat mengisi presensi untuk tanggal masa depan.'
              : 'Perwakilan hanya dapat mengisi presensi hingga 7 hari ke belakang. Hubungi Wali Kelas untuk tanggal lebih lama.',
        },
        { status: 403 }
      );
    }

    // Lock actor identity to the verified JWT payload (prevent spoofing via body.repName)
    const repName =
      String(repPayload.repName || 'Perwakilan Kelas').trim().slice(0, 60) ||
      'Perwakilan Kelas';

    const { data: existingSession } = await supabase
      .from('presensi_harian_kelas')
      .select('*')
      .eq('sekolah_id', config.sekolah_id)
      .eq('tingkatan', Number(config.tingkatan))
      .ilike('rombel_nama', config.rombel_nama.trim())
      .eq('tanggal', tanggal)
      .maybeSingle();

    if (existingSession?.submitted_by && String(existingSession.submitted_by).startsWith('Wali Kelas')) {
      return NextResponse.json(
        { error: 'Presensi tanggal ini sudah diverifikasi oleh Wali Kelas dan terkunci untuk perwakilan.' },
        { status: 403 }
      );
    }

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
