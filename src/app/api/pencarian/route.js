import { NextResponse } from 'next/server';
import { pencarianSiswa } from '@/lib/db';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';

async function processSearch({ ip, nisn, tanggalLahir, pin, loginMode }) {
  const rl = checkRateLimit(`pencarian:${ip}`, { limit: 30, windowMs: 60_000 });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Terlalu banyak permintaan pencarian. Mohon tunggu sebentar.' },
      { status: 429 }
    );
  }

  const cleanNisn = nisn ? String(nisn).trim() : '';
  const mode = loginMode === 'pin' ? 'pin' : 'dob';

  if (mode === 'pin') {
    if (!cleanNisn || !pin || String(pin).trim() === '') {
      return NextResponse.json(
        { error: 'NISN dan PIN 6 digit harus diisi.' },
        { status: 400 }
      );
    }
  } else if (!cleanNisn || !tanggalLahir) {
    return NextResponse.json(
      { error: 'NISN dan Tanggal Lahir harus diisi' },
      { status: 400 }
    );
  }

  if (pin) {
    const pinRl = checkRateLimit(`pin-verify:${ip}:${cleanNisn}`, { limit: 8, windowMs: 300_000 });
    if (!pinRl.allowed) {
      return NextResponse.json(
        { error: 'Terlalu banyak percobaan PIN salah. Mohon tunggu 5 menit.' },
        { status: 429 }
      );
    }
  }

  const result = await pencarianSiswa(cleanNisn, tanggalLahir || null, pin || null, { loginMode: mode });

  if (result.requiresBirthDate) {
    return NextResponse.json(
      {
        error: 'Siswa ini belum mengaktifkan PIN. Silakan masuk terlebih dahulu menggunakan NISN + Tanggal Lahir.',
        requiresBirthDate: true,
      },
      { status: 400 }
    );
  }

  if (result.pinInvalid) {
    return NextResponse.json(
      {
        error: 'PIN pengaman salah. Silakan periksa kembali PIN Anda.',
        requiresPin: mode === 'dob',
        pinInvalid: true,
        hasPin: result.hasPin,
        securityQuestion: result.securityQuestion,
      },
      { status: 401 }
    );
  }

  return NextResponse.json({
    success: true,
    requiresPin: result.requiresPin,
    hasPin: result.hasPin,
    resolvedNisn: result.resolvedNisn || cleanNisn,
    securityQuestion: result.securityQuestion,
    studentProfile: result.studentProfile || null,
    hasil: result.hasil,
  });
}

export async function GET(request) {
  try {
    const ip = getClientIp(request);
    const { searchParams } = new URL(request.url);
    return await processSearch({
      ip,
      nisn: searchParams.get('nisn'),
      tanggalLahir: searchParams.get('tanggalLahir'),
      pin: searchParams.get('pin') || null,
      loginMode: searchParams.get('loginMode') || 'dob',
    });
  } catch (error) {
    console.error('Error in GET pencarian API:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan pada server' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const ip = getClientIp(request);
    const {
      nisn,
      tanggalLahir = null,
      pin = null,
      loginMode = 'dob',
    } = await request.json();
    return await processSearch({ ip, nisn, tanggalLahir, pin, loginMode });
  } catch (error) {
    console.error('Error in POST pencarian API:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan pada server' }, { status: 500 });
  }
}
