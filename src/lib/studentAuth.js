import crypto from 'crypto';
import { getSiswaPinConfig, supabase, updateSiswaPinConfig } from '@/lib/db';
import { isTemporaryNisn } from '@/lib/studentIdentity';

function getAnswerEncryptionKey() {
  const secret =
    process.env.JWT_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    'ceknilai-pin-answer-key-2026';
  return crypto.createHash('sha256').update(secret).digest();
}

function encryptAnswer(plainAnswer) {
  const key = getAnswerEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainAnswer, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Sets up a first-time 6-digit student PIN (synchronized with the student grade lookup portal).
 */
export async function setupFirstTimeStudentPin({
  nisn,
  tanggalLahir,
  newPin,
  question,
  answer,
}) {
  const cleanNisn = String(nisn || '').trim();
  const cleanDob = String(tanggalLahir || '').trim();
  const cleanNewPin = String(newPin || '').trim();
  const cleanQuestion = String(question || '').trim();
  const cleanAnswer = String(answer || '').trim().toLowerCase();

  if (!cleanNisn || isTemporaryNisn(cleanNisn)) {
    return { ok: false, status: 400, error: 'NISN tidak valid.' };
  }
  if (!cleanDob || cleanDob === '1900-01-01') {
    return { ok: false, status: 400, error: 'Tanggal lahir wajib diisi untuk verifikasi pembuatan PIN.' };
  }
  if (!/^\d{6}$/.test(cleanNewPin)) {
    return { ok: false, status: 400, error: 'PIN baru harus berupa tepat 6 digit angka.' };
  }
  if (!cleanQuestion || cleanAnswer.length < 2) {
    return { ok: false, status: 400, error: 'Pertanyaan keamanan dan jawaban (minimal 2 huruf) wajib diisi.' };
  }

  const { found, pinConfig } = await getSiswaPinConfig(cleanNisn, cleanDob);
  if (!found) {
    return { ok: false, status: 404, error: 'NISN dan Tanggal Lahir tidak cocok dengan data siswa.' };
  }
  if (pinConfig?.pinHash) {
    return { ok: false, status: 409, error: 'PIN sudah pernah dibuat sebelumnya. Silakan login menggunakan PIN Anda.' };
  }

  const bcrypt = await import('bcryptjs');
  const nextConfig = {
    pinHash: bcrypt.hashSync(cleanNewPin, 10),
    question: cleanQuestion,
    answerHash: bcrypt.hashSync(cleanAnswer, 10),
    answerEnc: encryptAnswer(cleanAnswer),
    updatedAt: new Date().toISOString(),
  };

  const ok = await updateSiswaPinConfig(cleanNisn, cleanDob, nextConfig);
  if (!ok) {
    return { ok: false, status: 500, error: 'Gagal menyimpan PIN pengaman.' };
  }
  return { ok: true, cleanNisn };
}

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
