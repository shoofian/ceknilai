/**
 * Pure, dependency-free helpers for initials, deterministic palettes,
 * magic-byte image validation, bulk filename matching, and student cooldown rules.
 */

export const STUDENT_PHOTO_COOLDOWN_DAYS = 7;
export const MAX_AVATAR_BYTES = 180 * 1024;

const AVATAR_PALETTES = [
  { bg: 'linear-gradient(135deg, #2563eb, #4f46e5)', text: '#ffffff' },
  { bg: 'linear-gradient(135deg, #059669, #0d9488)', text: '#ffffff' },
  { bg: 'linear-gradient(135deg, #7c3aed, #db2777)', text: '#ffffff' },
  { bg: 'linear-gradient(135deg, #d97706, #ea580c)', text: '#ffffff' },
  { bg: 'linear-gradient(135deg, #0284c7, #06b6d4)', text: '#ffffff' },
  { bg: 'linear-gradient(135deg, #4f46e5, #0ea5e9)', text: '#ffffff' },
  { bg: 'linear-gradient(135deg, #dc2626, #e11d48)', text: '#ffffff' },
  { bg: 'linear-gradient(135deg, #0f766e, #16a34a)', text: '#ffffff' },
];

const LEADING_TITLES_REGEX = /^(?:prof\.?|dr\.?|drs\.?|dra\.?|ir\.?|h\.?|hj\.?)\s+/i;
const TRAILING_TITLE_TOKEN_REGEX =
  /^(?:s\.?\s*pd\.?|m\.?\s*pd\.?|s\.?\s*kom\.?|m\.?\s*kom\.?|s\.?\s*si\.?|m\.?\s*si\.?|s\.?\s*ag\.?|s\.?\s*e\.?|s\.?\s*h\.?|s\.?\s*t\.?|s\.?\s*sos\.?|m\.?\s*m\.?|gr\.?|m\.?\s*sc\.?|ph\.?\s*d\.?)$/i;

export function getAvatarInitials(name = '') {
  let clean = String(name || '').trim();
  if (!clean) return '?';

  // Strip comma-separated trailing academic titles (e.g. "Budi Santoso, S.Pd., M.Pd.")
  const commaParts = clean.split(',').map((p) => p.trim()).filter(Boolean);
  if (commaParts.length > 1) {
    clean = commaParts[0];
  }

  // Strip leading honorifics repeatedly (e.g. "Prof. Dr. H. Ahmad" -> "Ahmad")
  let prev;
  do {
    prev = clean;
    clean = clean.replace(LEADING_TITLES_REGEX, '').trim();
  } while (clean !== prev);

  const tokens = clean
    .split(/\s+/)
    .map((t) => t.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9.]+$/g, ''))
    .filter((t) => t && !TRAILING_TITLE_TOKEN_REGEX.test(t));

  if (tokens.length === 0) {
    const rawTokens = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (rawTokens.length === 0) return '?';
    return rawTokens[0].slice(0, 2).toUpperCase();
  }

  if (tokens.length === 1) {
    return tokens[0].slice(0, 2).toUpperCase();
  }

  return `${tokens[0][0]}${tokens[tokens.length - 1][0]}`.toUpperCase();
}

export function getAvatarPalette(seed = '') {
  const str = String(seed || 'ceknilai').trim().toLowerCase();
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTES[hash % AVATAR_PALETTES.length];
}

export function normalizeMatchName(str = '') {
  return String(str || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function matchPhotoFilenameToStudent(filename = '', students = []) {
  if (!filename || !Array.isArray(students) || students.length === 0) return null;

  const baseWithExt = String(filename).split(/[\\/]/).pop() || '';
  const baseName = baseWithExt.replace(/\.[^.]+$/, '').trim();
  if (!baseName) return null;

  // Priority 1: NISN exact match or leading numeric token match
  const exactNisn = students.find((s) => String(s?.nisn || '').trim() === baseName);
  if (exactNisn) {
    return { student: exactNisn, matchType: 'nisn' };
  }

  const leadingNumMatch = baseName.match(/^(\d{4,})/);
  if (leadingNumMatch) {
    const token = leadingNumMatch[1];
    const tokenMatch = students.find((s) => String(s?.nisn || '').trim() === token);
    if (tokenMatch) {
      return { student: tokenMatch, matchType: 'nisn' };
    }

    // Fallback: compare integer value without leading zeros only when unambiguous
    const strippedToken = token.replace(/^0+/, '');
    if (strippedToken) {
      const zeroInsensitiveMatches = students.filter(
        (s) => String(s?.nisn || '').trim().replace(/^0+/, '') === strippedToken
      );
      if (zeroInsensitiveMatches.length === 1) {
        return { student: zeroInsensitiveMatches[0], matchType: 'nisn' };
      }
    }
  }

  // Priority 2: Normalized full student name match
  const normalizedTarget = normalizeMatchName(baseName);
  if (normalizedTarget) {
    const nameMatches = students.filter(
      (s) => normalizeMatchName(s?.nama || '') === normalizedTarget
    );
    if (nameMatches.length === 1) {
      return { student: nameMatches[0], matchType: 'nama' };
    }
  }

  return null;
}

export function validateAvatarBuffer(uint8Array, maxBytes = MAX_AVATAR_BYTES) {
  if (!uint8Array || typeof uint8Array.byteLength !== 'number') {
    return { valid: false, error: 'File gambar tidak valid.' };
  }

  const bytes =
    uint8Array instanceof Uint8Array ? uint8Array : new Uint8Array(uint8Array);

  if (bytes.byteLength === 0) {
    return { valid: false, error: 'File gambar kosong.' };
  }

  if (bytes.byteLength > maxBytes) {
    const maxKb = Math.round(maxBytes / 1024);
    return {
      valid: false,
      error: `Ukuran file terlalu besar setelah kompresi (maksimal ${maxKb} KB).`,
    };
  }

  // WebP: RIFF....WEBP
  if (
    bytes.byteLength >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { valid: true, mimeType: 'image/webp', ext: 'webp' };
  }

  // JPEG: FF D8 FF
  if (bytes.byteLength >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { valid: true, mimeType: 'image/jpeg', ext: 'jpg' };
  }

  // PNG: 89 50 4E 47
  if (
    bytes.byteLength >= 4 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return { valid: true, mimeType: 'image/png', ext: 'png' };
  }

  return {
    valid: false,
    error: 'Format gambar harus WebP, JPG, atau PNG yang valid.',
  };
}

export function canStudentUpdatePhoto({
  profile,
  allowStudentUpload,
  nowMs = Date.now(),
}) {
  if (!allowStudentUpload) {
    return {
      allowed: false,
      reason: 'disabled',
      message: 'Unggah foto mandiri belum diaktifkan oleh guru kelas.',
    };
  }

  if (profile?.fotoLocked) {
    return {
      allowed: false,
      reason: 'locked',
      message: 'Foto profil resmi Anda dikunci oleh guru.',
    };
  }

  if (profile?.studentUpdatedAt) {
    const updatedMs = new Date(profile.studentUpdatedAt).getTime();
    if (!Number.isNaN(updatedMs)) {
      const cooldownMs = STUDENT_PHOTO_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;
      const elapsedMs = nowMs - updatedMs;
      if (elapsedMs >= 0 && elapsedMs < cooldownMs) {
        const daysRemaining = Math.max(
          1,
          Math.ceil((cooldownMs - elapsedMs) / (24 * 60 * 60 * 1000))
        );
        return {
          allowed: false,
          reason: 'cooldown',
          daysRemaining,
          message: `Anda baru saja mengganti foto. Dapat diubah kembali dalam ${daysRemaining} hari.`,
        };
      }
    }
  }

  return { allowed: true };
}

/**
 * Class photo gate blocks viewing grades only when class is active, self-upload is enabled,
 * requireStudentPhoto is true, student has no photo yet, and photo slot is not locked by teacher.
 */
export function isClassPhotoGateActive({
  kelasArchived = false,
  skema = {},
  studentProfile = null,
}) {
  if (kelasArchived) return false;
  if (skema?.allowStudentPhotoUpload !== true) return false;
  if (skema?.requireStudentPhoto !== true) return false;
  if (studentProfile?.fotoUrl) return false;
  if (studentProfile?.fotoLocked) return false;
  return true;
}

/**
 * Parse and strictly validate Gemini Vision formal-portrait verification output.
 */
export function parseFormalPhotoResult(raw) {
  const fallbackReject = {
    approved: false,
    hasSingleClearFace: false,
    isFormalPose: false,
    isAppropriate: false,
    reason: 'Foto belum memenuhi syarat pas foto formal (1 wajah jelas, menghadap depan, pose tegak & sopan).',
  };

  if (!raw) return fallbackReject;

  let obj = null;
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    obj = raw;
  } else if (typeof raw === 'string') {
    const cleaned = raw
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    try {
      obj = JSON.parse(cleaned);
    } catch {
      return fallbackReject;
    }
  }

  if (!obj || typeof obj !== 'object') return fallbackReject;

  const hasSingleClearFace = Boolean(obj.hasSingleClearFace);
  const isFormalPose = Boolean(obj.isFormalPose);
  const isAppropriate = Boolean(obj.isAppropriate);
  const approved = Boolean(
    obj.approved && hasSingleClearFace && isFormalPose && isAppropriate
  );

  const rawReason = String(obj.reason || '').trim().slice(0, 260);
  const reason =
    rawReason ||
    (approved
      ? 'Foto formal terverifikasi.'
      : fallbackReject.reason);

  return {
    approved,
    hasSingleClearFace,
    isFormalPose,
    isAppropriate,
    reason,
  };
}

