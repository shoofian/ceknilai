import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { supabase } from '@/lib/db';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { verifyStudentPortalCredentials } from '@/lib/studentAuth';
import {
  VALID_TICKET_TYPES,
  MAX_ACTIVE_TICKETS_PER_STUDENT,
  STUDENT_TICKET_COOLDOWN_MS,
} from '@/lib/klarifikasi';

export async function POST(request) {
  try {
    const ip = getClientIp(request);
    const rl = checkRateLimit(`klarifikasi-create:${ip}`, { limit: 40, windowMs: 60_000 });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Terlalu banyak pengiriman laporan. Mohon tunggu sebentar.' },
        { status: 429 }
      );
    }

    const body = await request.json();
    const {
      kelasId,
      nisn,
      tanggalLahir = null,
      pin = null,
      loginMode = 'dob',
      kolomId,
      subId = null,
      kolomNama = '',
      jenis,
      konteks = '',
      alasan = '',
    } = body || {};

    if (!kelasId || !kolomId || !VALID_TICKET_TYPES.has(jenis)) {
      return NextResponse.json(
        { error: 'Data laporan klarifikasi tidak lengkap atau jenis laporan tidak valid.' },
        { status: 400 }
      );
    }

    const cleanKonteks = String(konteks || '').trim().slice(0, 80);
    const cleanAlasan = String(alasan || '').trim().slice(0, 300);
    if (cleanAlasan.length < 4) {
      return NextResponse.json(
        { error: 'Tuliskan keterangan singkat minimal 4 karakter agar guru mudah menindaklanjuti.' },
        { status: 400 }
      );
    }

    const authRes = await verifyStudentPortalCredentials({ nisn, tanggalLahir, pin, loginMode });
    if (!authRes.ok) {
      return NextResponse.json({ error: authRes.error }, { status: authRes.status });
    }

    const targetRow = authRes.rows.find((r) => String(r.kelas_id) === String(kelasId));
    if (!targetRow) {
      return NextResponse.json({ error: 'Siswa tidak terdaftar di kelas tersebut.' }, { status: 404 });
    }

    const existingNilai = targetRow.nilai || {};
    const existingTickets = Array.isArray(existingNilai._klarifikasi) ? [...existingNilai._klarifikasi] : [];

    const hasPendingSameCell = existingTickets.some(
      (t) =>
        t.status === 'menunggu' &&
        String(t.kolomId) === String(kolomId) &&
        String(t.subId || '') === String(subId || '')
    );
    if (hasPendingSameCell) {
      return NextResponse.json(
        { error: 'Laporan untuk komponen ini sudah terkirim dan masih menunggu tanggapan guru.' },
        { status: 409 }
      );
    }

    const activePendingCount = existingTickets.filter((t) => t.status === 'menunggu').length;
    if (activePendingCount >= MAX_ACTIVE_TICKETS_PER_STUDENT) {
      return NextResponse.json(
        {
          error:
            'Anda sudah memiliki 3 laporan yang masih menunggu tanggapan guru di kelas ini. Mohon tunggu hingga ditanggapi terlebih dahulu.',
        },
        { status: 429 }
      );
    }

    const nowMs = Date.now();
    const latestCreatedMs = existingTickets.reduce((maxTs, t) => {
      const ts = t?.createdAt ? new Date(t.createdAt).getTime() : 0;
      return !isNaN(ts) && ts > maxTs ? ts : maxTs;
    }, 0);
    if (latestCreatedMs > 0 && nowMs - latestCreatedMs < STUDENT_TICKET_COOLDOWN_MS) {
      const remainSec = Math.max(1, Math.ceil((STUDENT_TICKET_COOLDOWN_MS - (nowMs - latestCreatedMs)) / 1000));
      return NextResponse.json(
        {
          error: `Mohon tunggu ${remainSec} detik sebelum mengirim laporan berikutnya agar antrean guru tetap rapi.`,
        },
        { status: 429 }
      );
    }

    const nowIso = new Date(nowMs).toISOString();
    const newTicket = {
      id: `tkt_${crypto.randomBytes(6).toString('hex')}`,
      kolomId: String(kolomId),
      subId: subId ? String(subId) : null,
      kolomNama: String(kolomNama || 'Komponen Nilai').slice(0, 120),
      jenis,
      konteks: cleanKonteks,
      alasan: cleanAlasan,
      status: 'menunggu',
      balasanGuru: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const nextTickets = [newTicket, ...existingTickets].slice(0, 40);
    const updatedNilai = { ...existingNilai, _klarifikasi: nextTickets };

    const { error: updateErr } = await supabase
      .from('siswa')
      .update({ nilai: updatedNilai })
      .eq('kelas_id', String(kelasId))
      .eq('nisn', authRes.cleanNisn);

    if (updateErr) {
      console.error('Error saving klarifikasi ticket:', updateErr);
      return NextResponse.json({ error: 'Gagal menyimpan laporan ke server.' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      ticket: newTicket,
      klarifikasiTiket: nextTickets,
    });
  } catch (err) {
    console.error('Error in POST /api/pencarian/klarifikasi:', err);
    return NextResponse.json({ error: 'Terjadi kesalahan pada server.' }, { status: 500 });
  }
}
