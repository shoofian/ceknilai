import { NextResponse } from 'next/server';
import { supabase } from '@/lib/db';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { verifyStudentPortalCredentials } from '@/lib/studentAuth';
import {
  generateParentPasscode4,
  generateParentShareId,
  signParentShareToken,
} from '@/lib/parentShareToken';

export async function POST(request) {
  try {
    const ip = getClientIp(request);
    const rl = checkRateLimit(`parent-link:${ip}`, { limit: 15, windowMs: 60_000 });
    if (!rl.allowed) {
      return NextResponse.json({ error: 'Terlalu banyak permintaan. Tunggu sebentar.' }, { status: 429 });
    }

    const body = await request.json();
    const { action = 'create', nisn, tanggalLahir = null, pin = null, loginMode = 'dob', kelasId = null } = body || {};

    const authRes = await verifyStudentPortalCredentials({ nisn, tanggalLahir, pin, loginMode });
    if (!authRes.ok) {
      return NextResponse.json({ error: authRes.error }, { status: authRes.status });
    }

    const targetRows = kelasId
      ? authRes.rows.filter((r) => String(r.kelas_id) === String(kelasId))
      : authRes.rows;

    if (targetRows.length === 0) {
      return NextResponse.json({ error: 'Kelas siswa tidak ditemukan.' }, { status: 404 });
    }

    if (action === 'revoke') {
      for (const row of targetRows) {
        const nextNilai = { ...(row.nilai || {}) };
        delete nextNilai._parent_share;
        await supabase
          .from('siswa')
          .update({ nilai: nextNilai })
          .eq('kelas_id', row.kelas_id)
          .eq('nisn', authRes.cleanNisn);
      }
      return NextResponse.json({ success: true, parentShareActive: false });
    }

    const shareId = generateParentShareId();
    const passcode = generateParentPasscode4();
    const bcrypt = await import('bcryptjs');
    const pinHash = bcrypt.hashSync(passcode, 8);
    const createdAt = new Date().toISOString();

    for (const row of targetRows) {
      const nextNilai = {
        ...(row.nilai || {}),
        _parent_share: {
          shareId,
          pinHash,
          createdAt,
          createdBy: 'siswa',
        },
      };
      const { error: updErr } = await supabase
        .from('siswa')
        .update({ nilai: nextNilai })
        .eq('kelas_id', row.kelas_id)
        .eq('nisn', authRes.cleanNisn);

      if (updErr) {
        return NextResponse.json({ error: 'Gagal mengaktifkan tautan pantau.' }, { status: 500 });
      }
    }

    const token = await signParentShareToken({
      nisn: authRes.cleanNisn,
      kelasId: kelasId || null,
      shareId,
    });

    return NextResponse.json({
      success: true,
      token,
      passcode,
      parentShareActive: true,
    });
  } catch (err) {
    console.error('Error in POST /api/pencarian/parent-link:', err);
    return NextResponse.json({ error: 'Terjadi kesalahan pada server.' }, { status: 500 });
  }
}
