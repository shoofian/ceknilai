import crypto from 'crypto';
import { SignJWT, jwtVerify } from 'jose';
import { supabase } from '@/lib/db';
import { getExpectedAcademicTerm } from '@/lib/semesterPhase';

export const WEEKDAY_OPTIONS = [
  { id: 1, short: 'Sen', label: 'Senin' },
  { id: 2, short: 'Sel', label: 'Selasa' },
  { id: 3, short: 'Rab', label: 'Rabu' },
  { id: 4, short: 'Kam', label: 'Kamis' },
  { id: 5, short: 'Jum', label: 'Jumat' },
  { id: 6, short: 'Sab', label: 'Sabtu' },
  { id: 0, short: 'Min', label: 'Minggu' },
];

export const DEFAULT_ACTIVE_DAYS = [1, 2, 3, 4, 5];

export const REP_COOKIE_NAME = 'ceknilai_rep_session';
const DEV_FALLBACK_SECRET = 'ceknilai-dev-only-jwt-secret-2026';

function getRepJwtKey() {
  const directSecret = process.env.JWT_SECRET;
  if (directSecret) {
    return new TextEncoder().encode(directSecret);
  }
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (serviceKey) {
    const derived = crypto
      .createHmac('sha256', serviceKey)
      .update('ceknilai-rep-jwt-v1')
      .digest('hex');
    return new TextEncoder().encode(derived);
  }
  if (process.env.NODE_ENV === 'production') {
    console.error('[SECURITY WARNING] JWT_SECRET and SUPABASE_SERVICE_ROLE_KEY are not set. Using fallback secret.');
  }
  return new TextEncoder().encode(DEV_FALLBACK_SECRET);
}

/**
 * Returns current date/time parts in WITA (Asia/Makassar, UTC+8).
 */
export function getWitaDateParts(now = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Makassar',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hour12: false,
  });

  const parts = formatter.formatToParts(now);
  const get = (type) => parts.find((p) => p.type === type)?.value || '';
  const year = get('year');
  const month = get('month');
  const day = get('day');
  const hour = Number(get('hour')) % 24;
  const minute = Number(get('minute'));
  const weekdayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const weekday = weekdayMap[get('weekday')] ?? now.getDay();

  return {
    dateStr: `${year}-${month}-${day}`,
    hour,
    minute,
    weekday,
  };
}

export function normalizeActiveDays(days) {
  if (!Array.isArray(days)) return [...DEFAULT_ACTIVE_DAYS];
  const valid = Array.from(
    new Set(
      days
        .map((d) => Number(d))
        .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
    )
  ).sort((a, b) => a - b);
  return valid.length > 0 ? valid : [...DEFAULT_ACTIVE_DAYS];
}

export function hashDailyPin(pin) {
  const clean = String(pin || '').trim();
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(clean, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyDailyPin(pin, storedHash) {
  const clean = String(pin || '').trim();
  if (!clean || !storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derived = crypto.scryptSync(clean, salt, 64);
    if (keyBuf.length !== derived.length) return false;
    return crypto.timingSafeEqual(keyBuf, derived);
  } catch {
    return false;
  }
}

export function generateAccessCode(tingkatan, rombelNama) {
  const cleanRombel = String(rombelNama || 'kelas')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 8) || 'kelas';
  const rand = crypto.randomBytes(4).toString('hex');
  return `${tingkatan || 'x'}-${cleanRombel}-${rand}`;
}

export async function signRepresentativeToken(payload) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('30d')
    .sign(getRepJwtKey());
}

/**
 * Validates that a YYYY-MM-DD date is not in the future and not older than maxPastDays from todayStr.
 */
export function isDateWithinRepWindow(tanggal, todayStr, maxPastDays = 7) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal) || !/^\d{4}-\d{2}-\d{2}$/.test(todayStr)) {
    return false;
  }
  if (tanggal > todayStr) return false;
  const [ty, tm, td] = todayStr.split('-').map(Number);
  const [y, m, d] = tanggal.split('-').map(Number);
  const diffDays = Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(y, m - 1, d)) / 86400000);
  return diffDays >= 0 && diffDays <= maxPastDays;
}

export async function verifyRepresentativeToken(token) {
  try {
    const { payload } = await jwtVerify(token, getRepJwtKey());
    if (payload?.scope !== 'walikelas_presensi_rep') return null;
    return payload;
  } catch {
    return null;
  }
}

export function sanitizeDailyEntries(rawEntries = {}) {
  const result = {};
  if (!rawEntries || typeof rawEntries !== 'object') return result;
  const validStatuses = new Set(['H', 'S', 'I', 'D', 'A']);

  Object.entries(rawEntries).forEach(([nisn, val]) => {
    const cleanNisn = String(nisn || '').trim();
    if (!cleanNisn || !val || typeof val !== 'object') return;
    const status = String(val.status || 'H').toUpperCase();
    if (!validStatuses.has(status)) return;
    const catatan = String(val.catatan || '').trim().slice(0, 160);
    // Only persist non-H or entries with a note so payload stays minimal
    if (status !== 'H' || catatan) {
      const entry = { status, catatan };
      if (val.updatedBy) entry.updatedBy = String(val.updatedBy).trim().slice(0, 60);
      if (val.updatedAt) entry.updatedAt = String(val.updatedAt).trim().slice(0, 40);
      result[cleanNisn] = entry;
    }
  });
  return result;
}

/**
 * Merges incoming daily attendance changes safely when multiple roles edit concurrently.
 * - If changedNisns is provided, only those NISNs are updated/removed against existingEntries.
 * - If expectedUpdatedAt is older than existingUpdatedAt and the same NISN was modified by
 *   another actor, returns conflicts unless forceOverwrite is true.
 */
export function mergeDailySessionEntries({
  existingEntries = {},
  incomingEntries = {},
  changedNisns = null,
  actorName = 'Perwakilan Kelas',
  expectedUpdatedAt = null,
  existingUpdatedAt = null,
  forceOverwrite = false,
  nowIso = new Date().toISOString(),
}) {
  const base = sanitizeDailyEntries(existingEntries);
  const incoming = sanitizeDailyEntries(incomingEntries);
  const hasScopedChanges = Array.isArray(changedNisns);

  if (!hasScopedChanges) {
    const stamped = {};
    Object.entries(incoming).forEach(([nisn, val]) => {
      const prev = base[nisn];
      const changed = !prev || prev.status !== val.status || prev.catatan !== val.catatan;
      stamped[nisn] = changed
        ? { ...val, updatedBy: actorName, updatedAt: nowIso }
        : prev;
    });
    return { entries: stamped, conflicts: [] };
  }

  const targetNisns = Array.from(
    new Set(changedNisns.map((n) => String(n || '').trim()).filter(Boolean))
  );

  const isStale =
    Boolean(expectedUpdatedAt) &&
    Boolean(existingUpdatedAt) &&
    String(expectedUpdatedAt) !== String(existingUpdatedAt);

  const conflicts = [];
  if (isStale && !forceOverwrite) {
    const expectedMs = Date.parse(expectedUpdatedAt);
    targetNisns.forEach((nisn) => {
      const existing = base[nisn];
      const next = incoming[nisn] || { status: 'H', catatan: '' };
      const existingAtMs = existing?.updatedAt ? Date.parse(existing.updatedAt) : NaN;
      const modifiedAfterLoad =
        existing &&
        (Number.isNaN(expectedMs) || Number.isNaN(existingAtMs) || existingAtMs > expectedMs);

      if (
        modifiedAfterLoad &&
        (existing.status !== next.status || (existing.catatan || '') !== (next.catatan || ''))
      ) {
        conflicts.push({
          nisn,
          existingStatus: existing.status,
          existingCatatan: existing.catatan || '',
          existingBy: existing.updatedBy || null,
          existingAt: existing.updatedAt || existingUpdatedAt,
          incomingStatus: next.status,
          incomingCatatan: next.catatan || '',
        });
      }
    });

    if (conflicts.length > 0) {
      return { entries: base, conflicts };
    }
  }

  const merged = { ...base };
  targetNisns.forEach((nisn) => {
    if (incoming[nisn]) {
      merged[nisn] = {
        ...incoming[nisn],
        updatedBy: actorName,
        updatedAt: nowIso,
      };
    } else {
      delete merged[nisn];
    }
  });

  return { entries: merged, conflicts: [] };
}

/**
 * Loads unique student list for a rombel from active classes & bank_siswa.
 */
export async function getRombelStudentsForDaily(sekolahId, tingkatan, rombelNama) {
  if (!supabase || !sekolahId || !tingkatan || !rombelNama) return [];
  const cleanRombel = String(rombelNama).trim();
  const byNisn = new Map();

  // 1. Active classes in this school & rombel
  const { data: kelasRows } = await supabase
    .from('kelas')
    .select('id, guru:guru_username!inner(sekolah_id)')
    .eq('guru.sekolah_id', sekolahId)
    .eq('tingkatan', Number(tingkatan))
    .ilike('rombel_nama', cleanRombel)
    .eq('archived', false);

  const kelasIds = (kelasRows || []).map((k) => k.id);
  if (kelasIds.length > 0) {
    const { data: siswaRows } = await supabase
      .from('siswa')
      .select('nisn, nama')
      .in('kelas_id', kelasIds)
      .is('deleted_at', null);

    (siswaRows || []).forEach((s) => {
      const nisn = String(s.nisn || '').trim();
      if (!nisn || nisn.startsWith('TMP')) return;
      if (!byNisn.has(nisn)) {
        byNisn.set(nisn, { nisn, nama: s.nama || nisn });
      }
    });
  }

  // 2. Supplement from bank_siswa (e.g. start of term before all classes populated)
  const { data: bankRows } = await supabase
    .from('bank_siswa')
    .select('nisn, nama')
    .eq('sekolah_id', sekolahId)
    .eq('tingkatan', Number(tingkatan))
    .ilike('rombel', cleanRombel);

  (bankRows || []).forEach((s) => {
    const nisn = String(s.nisn || '').trim();
    if (!nisn || nisn.startsWith('TMP')) return;
    if (!byNisn.has(nisn)) {
      byNisn.set(nisn, { nisn, nama: s.nama || nisn });
    }
  });

  return Array.from(byNisn.values()).sort((a, b) =>
    String(a.nama || '').localeCompare(String(b.nama || ''), 'id')
  );
}

/**
 * Ensures today's daily attendance session row exists if it is a school day
 * and current WITA time >= config.auto_create_hour (default 06:00 WITA).
 */
export async function ensureTodayDailySessionIfDue(config, now = new Date(), options = { force: false }) {
  if (!supabase || !config || !config.is_enabled) return { created: false, reason: 'disabled' };

  const wita = getWitaDateParts(now);
  const activeDays = normalizeActiveDays(config.active_days);
  const autoHour = Number.isFinite(Number(config.auto_create_hour))
    ? Number(config.auto_create_hour)
    : 6;

  if (!options.force) {
    if (!activeDays.includes(wita.weekday)) {
      return { created: false, reason: 'non_school_day', dateStr: wita.dateStr };
    }
    if (wita.hour < autoHour) {
      return { created: false, reason: 'before_auto_hour', dateStr: wita.dateStr };
    }
  }

  const { data: existing } = await supabase
    .from('presensi_harian_kelas')
    .select('id')
    .eq('sekolah_id', config.sekolah_id)
    .eq('tingkatan', Number(config.tingkatan))
    .eq('rombel_nama', config.rombel_nama)
    .eq('tanggal', wita.dateStr)
    .maybeSingle();

  if (existing) {
    return { created: false, reason: 'already_exists', dateStr: wita.dateStr };
  }

  const term = getExpectedAcademicTerm(now);
  const { error } = await supabase
    .from('presensi_harian_kelas')
    .upsert(
      {
        sekolah_id: config.sekolah_id,
        tingkatan: Number(config.tingkatan),
        rombel_nama: config.rombel_nama,
        tanggal: wita.dateStr,
        tahun_ajaran: term.tahunAjaran,
        semester: term.semester,
        entries: {},
        is_submitted: false,
        auto_created: true,
        updated_at: new Date().toISOString(),
      },
      {
        onConflict: 'sekolah_id,tingkatan,rombel_nama,tanggal',
        ignoreDuplicates: true,
      }
    );

  if (error) {
    console.error('Error auto-creating daily presensi session:', error);
    return { created: false, reason: 'db_error', error: error.message };
  }

  return { created: true, dateStr: wita.dateStr };
}

export async function runDailyAutoCreateSessions(options = { force: false }) {
  if (!supabase) return { processed: 0, created: 0, skipped: 0 };
  const now = new Date();
  const wita = getWitaDateParts(now);

  const { data: configs, error } = await supabase
    .from('walikelas_presensi_config')
    .select('*')
    .eq('is_enabled', true);

  if (error) {
    throw new Error(error.message || 'Gagal membaca konfigurasi presensi harian');
  }

  let created = 0;
  let skipped = 0;
  for (const cfg of configs || []) {
    const res = await ensureTodayDailySessionIfDue(cfg, now, options);
    if (res.created) created += 1;
    else skipped += 1;
  }

  return {
    dateWita: wita.dateStr,
    timeWita: `${String(wita.hour).padStart(2, '0')}:${String(wita.minute).padStart(2, '0')}`,
    processed: (configs || []).length,
    created,
    skipped,
  };
}
