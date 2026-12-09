import { supabase } from '@/lib/db';
import { isTemporaryNisn } from '@/lib/studentIdentity';

/**
 * Verifies student portal identity using (nisn + tanggalLahir) or (nisn + 6-digit PIN).
 * Respects existing student PIN protection: if student has set a PIN, either a valid PIN
 * or valid DOB + PIN is required so unauthenticated parties cannot hijack student actions.
 */
export async function verifyStudentPortalCredentials({
  nisn,
  tanggalLahir = null,
  pin = null,
  loginMode = 'dob',
}) {
  if (!supabase) return { ok: false, status: 500, error: 'Database tidak tersedia.' };

  const cleanNisn = nisn ? String(nisn).trim() : '';
  if (!cleanNisn || isTemporaryNisn(cleanNisn)) {
    return { ok: false, status: 400, error: 'NISN tidak valid atau masih berupa ID sementara.' };
  }

  let query = supabase
    .from('siswa')
    .select('*')
    .eq('nisn', cleanNisn)
    .is('deleted_at', null);

  if (loginMode !== 'pin') {
    const cleanDob = tanggalLahir ? String(tanggalLahir).trim() : '';
    if (!cleanDob || cleanDob === '1900-01-01') {
      return { ok: false, status: 400, error: 'Tanggal lahir wajib diisi untuk verifikasi.' };
    }
    query = query.eq('tanggal_lahir', cleanDob);
  }

  const { data: rows, error } = await query;
  if (error || !rows || rows.length === 0) {
    return { ok: false, status: 404, error: 'Data siswa tidak ditemukan atau verifikasi tidak cocok.' };
  }

  const rowWithPin = rows.find((r) => r.nilai && r.nilai._pin_config && r.nilai._pin_config.pinHash);
  const pinConfig = rowWithPin ? rowWithPin.nilai._pin_config : null;

  if (pinConfig?.pinHash) {
    const cleanPin = pin ? String(pin).trim() : '';
    if (!cleanPin) {
      return { ok: false, status: 401, error: 'PIN pengaman diperlukan untuk tindakan ini.' };
    }
    const bcrypt = await import('bcryptjs');
    if (!bcrypt.compareSync(cleanPin, pinConfig.pinHash)) {
      return { ok: false, status: 401, error: 'PIN pengaman salah.' };
    }
  } else if (loginMode === 'pin') {
    return { ok: false, status: 400, error: 'Siswa ini belum mengaktifkan PIN. Masuk lewat Tanggal Lahir terlebih dahulu.' };
  }

  return { ok: true, cleanNisn, rows };
}
