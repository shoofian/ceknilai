import { NextResponse } from 'next/server';
import { getGuru } from '@/lib/db';
import { cookies } from 'next/headers';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';

export async function POST(request) {
  try {
    const ip = getClientIp(request);
    const { username, password } = await request.json();
    if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
      return NextResponse.json({ error: 'Username dan password harus diisi' }, { status: 400 });
    }
    const rateKey = `login:${ip}:${username.trim().toLowerCase()}`;
    const rl = checkRateLimit(rateKey, { limit: 10, windowMs: 15 * 60_000 });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Terlalu banyak percobaan login. Silakan coba lagi dalam beberapa menit.' },
        { status: 429 }
      );
    }

    const guru = await getGuru(username);
    
    if (!guru) {
      return NextResponse.json({ error: 'Username atau password salah' }, { status: 401 });
    }

    let isPasswordValid = false;
    const bcrypt = await import('bcryptjs');
    const storedPassword = typeof guru.password === 'string' ? guru.password : '';

    // 1. Coba verifikasi dengan bcrypt (jika sudah dihash)
    if (storedPassword.startsWith('$2a$') || storedPassword.startsWith('$2b$')) {
      isPasswordValid = bcrypt.compareSync(password, storedPassword);
    } 
    // 2. Fallback: Cek plain-text (untuk akun lama) dan lakukan Transparent Migration
    else if (storedPassword && password === storedPassword) {
      isPasswordValid = true;
      const { migrateGuruPassword } = await import('@/lib/db');
      await migrateGuruPassword(guru.username, password); // Enkripsi dan simpan otomatis
    }

    if (username.trim().toLowerCase() === guru.username.toLowerCase() && isPasswordValid) {
      const cookieStore = await cookies();
      const { signToken } = await import('@/lib/auth');
      const token = await signToken({ username: guru.username });

      cookieStore.set('guru_session', token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        maxAge: 60 * 60 * 24, // 1 hari
        path: '/',
      });
      
      // Log teacher activity
      const { logAktivitasGuru } = await import('@/lib/db');
      await logAktivitasGuru(guru.username, 'LOGIN', 'Melakukan login ke sistem');

      const { password: _, ...guruData } = guru;
      const isExpired = guruData.premium_until ? new Date() > new Date(guruData.premium_until) : false;
      if (isExpired && !guruData.is_locked) {
        guruData.is_locked = true;
        guruData.lock_message = "Masa aktif premium Anda telah berakhir. Silakan lakukan aktivasi/perpanjangan paket di menu Masa Aktif.";
      }
      return NextResponse.json({ success: true, user: guruData });
    }
    
    return NextResponse.json(
      { error: 'Username atau password salah' },
      { status: 401 }
    );
  } catch (error) {
    console.error('Error in login API:', error);
    return NextResponse.json(
      { error: 'Terjadi kesalahan pada server' },
      { status: 500 }
    );
  }
}
