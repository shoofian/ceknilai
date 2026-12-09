import crypto from 'crypto';
import { SignJWT, jwtVerify } from 'jose';

const FALLBACK_SECRET = 'ceknilai-super-secret-jwt-key-2026';

function getParentJwtKey() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    return new TextEncoder().encode(FALLBACK_SECRET);
  }
  return new TextEncoder().encode(secret);
}

export function generateParentPasscode4() {
  return String(crypto.randomInt(1000, 10000));
}

export function generateParentShareId() {
  return crypto.randomBytes(8).toString('hex');
}

export async function signParentShareToken({ nisn, kelasId = null, shareId }) {
  return new SignJWT({
    type: 'parent_watch',
    nisn: String(nisn).trim(),
    kelasId: kelasId ? String(kelasId).trim() : null,
    shareId: String(shareId).trim(),
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('30d')
    .sign(getParentJwtKey());
}

export async function verifyParentShareToken(token) {
  try {
    const { payload } = await jwtVerify(token, getParentJwtKey());
    if (!payload || payload.type !== 'parent_watch' || !payload.nisn || !payload.shareId) {
      return null;
    }
    return {
      nisn: String(payload.nisn),
      kelasId: payload.kelasId ? String(payload.kelasId) : null,
      shareId: String(payload.shareId),
    };
  } catch {
    return null;
  }
}
