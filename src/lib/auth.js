import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';

const DEV_FALLBACK_SECRET = 'ceknilai-dev-only-jwt-secret-key';

function getJwtKey() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('JWT_SECRET environment variable is required in production');
    }
    return new TextEncoder().encode(DEV_FALLBACK_SECRET);
  }
  return new TextEncoder().encode(secret);
}

const SUPERADMIN_USERNAMES = ['superadmin', 'shoofian'];

export async function signToken(payload) {
  const token = await new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('1d') // Berlaku 1 hari
    .sign(getJwtKey());
  return token;
}

export async function verifyToken(token) {
  try {
    const { payload } = await jwtVerify(token, getJwtKey());
    return payload;
  } catch (error) {
    return null;
  }
}

export async function checkAuth() {
  const cookieStore = await cookies();
  const session = cookieStore.get('guru_session');
  
  if (!session || !session.value) return null;

  // Coba verifikasi sebagai JWT terlebih dahulu
  const payload = await verifyToken(session.value);
  if (payload && payload.username) {
    return payload.username;
  }

  return null;
}

export async function checkSuperadminAuth() {
  const username = await checkAuth();
  if (!username) return null;
  
  return SUPERADMIN_USERNAMES.includes(username.toLowerCase());
}

export async function checkAdminSekolahAuth(targetSekolahId = null) {
  const username = await checkAuth();
  if (!username) return null;
  
  // Superadmin has access to everything
  if (SUPERADMIN_USERNAMES.includes(username.toLowerCase())) {
    return { authorized: true, isSuperadmin: true, username, sekolahId: null };
  }

  // To check is_admin_sekolah, we need to import getGuru dynamically or rely on it
  // But wait, dynamically importing from '@/lib/db' to avoid circular dependency
  const db = await import('@/lib/db');
  const guru = await db.getGuru(username);
  
  if (!guru || !guru.is_admin_sekolah) {
    return null; // Not an admin sekolah
  }

  if (targetSekolahId && String(guru.sekolah_id) !== String(targetSekolahId)) {
    return null; // Not authorized for this specific school
  }

  return { authorized: true, isSuperadmin: false, username, sekolahId: guru.sekolah_id };
}
