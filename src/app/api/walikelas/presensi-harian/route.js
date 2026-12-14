import { NextResponse } from 'next/server';
import { supabase, getGuru, isGuruLocked } from '@/lib/db';
import { checkAuth, checkSuperadminAuth } from '@/lib/auth';
import { getExpectedAcademicTerm } from '@/lib/semesterPhase';
import {
  DEFAULT_ACTIVE_DAYS,
  ensureTodayDailySessionIfDue,
  generateAccessCode,
  getRombelStudentsForDaily,
  getWitaDateParts,
  hashDailyPin,
  mergeDailySessionEntries,
  normalizeActiveDays,
} from '@/lib/presensiHarian';

export const dynamic = 'force-dynamic';

async function resolveWaliTarget(request, bodyParams = null) {
  const username = await checkAuth();
  if (!username) {
    return { error: NextResponse.json({ error: 'Belum login' }, { status: 401 }) };
  }
  const guru = await getGuru(username);
  if (!guru || !guru.username) {
    return { error: NextResponse.json({ error: 'Sesi tidak valid' }, { status: 401 }) };
  }
  if (!guru.sekolah_id) {
    return {
      error: NextResponse.json({ error: 'Sekolah Anda belum diatur di Profil.' }, { status: 400 }),
    };
  }

  const url = new URL(request.url);
  const tingkatan = Number(
    bodyParams?.tingkatan ?? url.searchParams.get('tingkatan') ?? guru.walikelas_tingkatan
  );
  const rombelNama = String(
    bodyParams?.rombel_nama ?? url.searchParams.get('rombel_nama') ?? guru.walikelas_rombel_nama ?? ''
  ).trim();

  if (!tingkatan || !rombelNama) {
    return {
      error: NextResponse.json(
        { error: 'Kelas perwalian belum diatur di halaman Profil.' },
        { status: 400 }
      ),
    };
  }

  const isSuperadmin = await checkSuperadminAuth();
  const isAdminSekolah = Boolean(guru.is_admin_sekolah);
  const isMatchingWali =
    Number(guru.walikelas_tingkatan) === tingkatan &&
    String(guru.walikelas_rombel_nama || '').trim().toLowerCase() === rombelNama.toLowerCase();

  if (!isSuperadmin && !isAdminSekolah && !isMatchingWali) {
    return {
      error: NextResponse.json(
        { error: 'Akses ditolak. Anda bukan wali kelas untuk rombel ini.' },
        { status: 403 }
      ),
    };
  }

  return { username, guru, tingkatan, rombelNama };
}

function sanitizeConfigForClient(cfg) {
  if (!cfg) return null;
  return {
    id: cfg.id,
    sekolah_id: cfg.sekolah_id,
    tingkatan: cfg.tingkatan,
    rombel_nama: cfg.rombel_nama,
    access_code: cfg.access_code,
    has_pin: Boolean(cfg.pin_hash),
    pin_version: cfg.pin_version || 1,
    is_enabled: Boolean(cfg.is_enabled),
    active_days: normalizeActiveDays(cfg.active_days),
    auto_create_hour: cfg.auto_create_hour ?? 6,
    reminder_hour: cfg.reminder_hour ?? 8,
    reminder_minute: cfg.reminder_minute ?? 30,
  };
}

export async function GET(request) {
  try {
    const resolved = await resolveWaliTarget(request);
    if (resolved.error) return resolved.error;
    const { guru, tingkatan, rombelNama } = resolved;

    const { data: config } = await supabase
      .from('walikelas_presensi_config')
      .select('*')
      .eq('sekolah_id', guru.sekolah_id)
      .eq('tingkatan', tingkatan)
      .ilike('rombel_nama', rombelNama)
      .maybeSingle();

    const wita = getWitaDateParts();
    if (config) {
      await ensureTodayDailySessionIfDue(config);
    }

    const { data: sessions } = await supabase
      .from('presensi_harian_kelas')
      .select('*')
      .eq('sekolah_id', guru.sekolah_id)
      .eq('tingkatan', tingkatan)
      .ilike('rombel_nama', rombelNama)
      .order('tanggal', { ascending: false })
      .limit(90);

    const students = await getRombelStudentsForDaily(guru.sekolah_id, tingkatan, rombelNama);

    const todaySession = (sessions || []).find((s) => String(s.tanggal) === wita.dateStr) || null;
    const activeDays = config ? normalizeActiveDays(config.active_days) : DEFAULT_ACTIVE_DAYS;
    const isSchoolDay = activeDays.includes(wita.weekday);
    const remHour = config?.reminder_hour ?? 8;
    const remMinute = config?.reminder_minute ?? 30;
    const passedReminderTime =
      wita.hour > remHour || (wita.hour === remHour && wita.minute >= remMinute);
    const isSubmittedToday = Boolean(todaySession?.is_submitted);
    const shouldRemindNow =
      Boolean(config?.is_enabled) && isSchoolDay && !isSubmittedToday && passedReminderTime;

    return NextResponse.json({
      config: sanitizeConfigForClient(config),
      todayStatus: {
        dateStr: wita.dateStr,
        weekday: wita.weekday,
        hourWita: wita.hour,
        minuteWita: wita.minute,
        isSchoolDay,
        hasSessionToday: Boolean(todaySession),
        isSubmittedToday,
        shouldRemindNow,
        todaySession,
      },
      sessions: sessions || [],
      students,
    });
  } catch (error) {
    console.error('Error in GET /api/walikelas/presensi-harian:', error);
    return NextResponse.json(
      { error: 'Gagal memuat data presensi harian kelas.' },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const resolved = await resolveWaliTarget(request, body);
    if (resolved.error) return resolved.error;
    const { username, guru, tingkatan, rombelNama } = resolved;

    if (await isGuruLocked(username)) {
      return NextResponse.json({ error: 'Akun Anda sedang dikunci (Read-Only).' }, { status: 403 });
    }

    const { data: existing } = await supabase
      .from('walikelas_presensi_config')
      .select('*')
      .eq('sekolah_id', guru.sekolah_id)
      .eq('tingkatan', tingkatan)
      .ilike('rombel_nama', rombelNama)
      .maybeSingle();

    const newPinRaw = body.pin !== undefined ? String(body.pin).trim() : null;
    if (newPinRaw !== null && newPinRaw !== '' && !/^\d{4,6}$/.test(newPinRaw)) {
      return NextResponse.json(
        { error: 'PIN akses perwakilan kelas harus berupa 4 hingga 6 digit angka.' },
        { status: 400 }
      );
    }

    if (!existing && (!newPinRaw || !/^\d{4,6}$/.test(newPinRaw))) {
      return NextResponse.json(
        { error: 'Buat PIN 4–6 digit terlebih dahulu untuk mengaktifkan link perwakilan.' },
        { status: 400 }
      );
    }

    const activeDays =
      body.active_days !== undefined
        ? normalizeActiveDays(body.active_days)
        : existing
          ? normalizeActiveDays(existing.active_days)
          : DEFAULT_ACTIVE_DAYS;

    const shouldRotateVersion = Boolean(body.regenerate_code) || Boolean(newPinRaw);
    const accessCode =
      !existing || body.regenerate_code
        ? generateAccessCode(tingkatan, rombelNama)
        : existing.access_code;

    const payload = {
      sekolah_id: guru.sekolah_id,
      tingkatan,
      rombel_nama: existing?.rombel_nama || rombelNama,
      wali_username: username,
      access_code: accessCode,
      pin_hash: newPinRaw ? hashDailyPin(newPinRaw) : existing.pin_hash,
      pin_version: existing ? (shouldRotateVersion ? (existing.pin_version || 1) + 1 : existing.pin_version) : 1,
      is_enabled: body.is_enabled !== undefined ? Boolean(body.is_enabled) : existing ? existing.is_enabled : true,
      active_days: activeDays,
      auto_create_hour: body.auto_create_hour !== undefined ? Number(body.auto_create_hour) : existing?.auto_create_hour ?? 6,
      reminder_hour: body.reminder_hour !== undefined ? Number(body.reminder_hour) : existing?.reminder_hour ?? 8,
      reminder_minute: body.reminder_minute !== undefined ? Number(body.reminder_minute) : existing?.reminder_minute ?? 30,
      updated_at: new Date().toISOString(),
    };

    const { data: saved, error } = await supabase
      .from('walikelas_presensi_config')
      .upsert(payload, { onConflict: 'sekolah_id,tingkatan,rombel_nama' })
      .select('*')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message || 'Gagal menyimpan pengaturan.' }, { status: 500 });
    }

    if (saved.is_enabled) {
      await ensureTodayDailySessionIfDue(saved);
    }

    return NextResponse.json({
      success: true,
      config: sanitizeConfigForClient(saved),
    });
  } catch (error) {
    console.error('Error in POST /api/walikelas/presensi-harian:', error);
    return NextResponse.json({ error: 'Gagal menyimpan pengaturan.' }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const body = await request.json();
    const resolved = await resolveWaliTarget(request, body);
    if (resolved.error) return resolved.error;
    const { username, guru, tingkatan, rombelNama } = resolved;

    if (await isGuruLocked(username)) {
      return NextResponse.json({ error: 'Akun Anda sedang dikunci (Read-Only).' }, { status: 403 });
    }

    const tanggal = String(body.tanggal || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) {
      return NextResponse.json({ error: 'Format tanggal tidak valid (YYYY-MM-DD).' }, { status: 400 });
    }

    const actorName = `Wali Kelas (${guru.nama || username})`;
    const { data: existingSession } = await supabase
      .from('presensi_harian_kelas')
      .select('*')
      .eq('sekolah_id', guru.sekolah_id)
      .eq('tingkatan', tingkatan)
      .ilike('rombel_nama', rombelNama.trim())
      .eq('tanggal', tanggal)
      .maybeSingle();

    const nowIso = new Date().toISOString();
    const { entries: mergedEntries, conflicts } = mergeDailySessionEntries({
      existingEntries: existingSession?.entries || {},
      incomingEntries: body.entries,
      changedNisns: body.changedNisns,
      actorName,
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
          sekolah_id: guru.sekolah_id,
          tingkatan,
          rombel_nama: rombelNama,
          tanggal,
          tahun_ajaran: body.tahun_ajaran || term.tahunAjaran,
          semester: body.semester || term.semester,
          entries: mergedEntries,
          is_submitted: true,
          submitted_by: actorName,
          submitted_at: nowIso,
          updated_at: nowIso,
        },
        { onConflict: 'sekolah_id,tingkatan,rombel_nama,tanggal' }
      )
      .select('*')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message || 'Gagal menyimpan presensi harian.' }, { status: 500 });
    }

    return NextResponse.json({ success: true, session: saved });
  } catch (error) {
    console.error('Error in PUT /api/walikelas/presensi-harian:', error);
    return NextResponse.json({ error: 'Gagal menyimpan presensi harian.' }, { status: 500 });
  }
}
