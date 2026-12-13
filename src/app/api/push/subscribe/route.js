import { NextResponse } from 'next/server';
import {
  savePushSubscription,
  getPushSubscriptionStatus,
  deletePushSubscription,
} from '@/lib/webPush';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { verifyStudentPortalCredentials } from '@/lib/studentAuth';

function validateHttpsEndpoint(rawEndpoint) {
  if (!rawEndpoint || typeof rawEndpoint !== 'string') {
    return { valid: false, error: 'Endpoint push tidak valid.' };
  }
  try {
    const parsed = new URL(rawEndpoint);
    if (parsed.protocol !== 'https:') {
      return { valid: false, error: 'Endpoint push harus menggunakan HTTPS.' };
    }
    return { valid: true, endpoint: rawEndpoint };
  } catch {
    return { valid: false, error: 'Endpoint push tidak valid.' };
  }
}

export async function POST(request) {
  try {
    const ip = getClientIp(request);
    const body = await request.json();
    const action = body?.action || 'subscribe';

    if (action === 'status') {
      const rl = checkRateLimit(`push-status:${ip}`, { limit: 60, windowMs: 60_000 });
      if (!rl.allowed) {
        return NextResponse.json(
          { error: 'Terlalu banyak permintaan pengecekan notifikasi.' },
          { status: 429 }
        );
      }

      const cleanNisn = String(body?.nisn || '').trim();
      const rawEndpoint = body?.endpoint || body?.subscription?.endpoint;
      const endpointCheck = validateHttpsEndpoint(rawEndpoint);
      if (!cleanNisn || !endpointCheck.valid) {
        return NextResponse.json(
          { error: 'NISN dan endpoint HTTPS wajib disertakan.' },
          { status: 400 }
        );
      }

      const status = await getPushSubscriptionStatus({
        nisn: cleanNisn,
        endpoint: endpointCheck.endpoint,
      });

      return NextResponse.json({
        success: true,
        subscribed: status.subscribed,
        ownedByOtherStudent: status.ownedByOtherStudent,
      });
    }

    if (action === 'unsubscribe') {
      const rl = checkRateLimit(`push-unsub:${ip}`, { limit: 30, windowMs: 60_000 });
      if (!rl.allowed) {
        return NextResponse.json(
          { error: 'Terlalu banyak permintaan penonaktifan notifikasi.' },
          { status: 429 }
        );
      }

      const rawEndpoint = body?.endpoint || body?.subscription?.endpoint;
      const endpointCheck = validateHttpsEndpoint(rawEndpoint);
      if (!endpointCheck.valid) {
        return NextResponse.json({ error: endpointCheck.error }, { status: 400 });
      }

      const cleanNisn = body?.nisn ? String(body.nisn).trim() : null;
      const result = await deletePushSubscription({
        nisn: cleanNisn,
        endpoint: endpointCheck.endpoint,
      });

      if (!result.success) {
        return NextResponse.json(
          { error: result.error || 'Gagal menonaktifkan langganan notifikasi.' },
          { status: 500 }
        );
      }

      return NextResponse.json({
        success: true,
        subscribed: false,
        message: 'Notifikasi di perangkat ini telah dinonaktifkan.',
      });
    }

    if (action !== 'subscribe') {
      return NextResponse.json({ error: 'Aksi langganan notifikasi tidak dikenali.' }, { status: 400 });
    }

    const rl = checkRateLimit(`push:${ip}`, { limit: 20, windowMs: 60_000 });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Terlalu banyak permintaan pendaftaran notifikasi.' },
        { status: 429 }
      );
    }

    const {
      nisn,
      subscription,
      tanggalLahir = null,
      pin = null,
      loginMode = 'dob',
    } = body || {};

    if (!nisn || !subscription || !subscription.endpoint) {
      return NextResponse.json(
        { error: 'NISN dan data push subscription wajib disertakan.' },
        { status: 400 }
      );
    }

    const endpointCheck = validateHttpsEndpoint(subscription.endpoint);
    if (!endpointCheck.valid) {
      return NextResponse.json({ error: endpointCheck.error }, { status: 400 });
    }

    if (!subscription.keys?.p256dh || !subscription.keys?.auth) {
      return NextResponse.json(
        { error: 'Kunci enkripsi push subscription tidak lengkap.' },
        { status: 400 }
      );
    }

    const authRes = await verifyStudentPortalCredentials({
      nisn,
      tanggalLahir,
      pin,
      loginMode,
    });
    if (!authRes.ok) {
      return NextResponse.json({ error: authRes.error }, { status: authRes.status });
    }

    const userAgent = request.headers.get('user-agent') || '';
    const result = await savePushSubscription({
      nisn: authRes.cleanNisn,
      subscription,
      userAgent,
    });

    if (!result.success) {
      return NextResponse.json(
        { error: result.error || 'Gagal menyimpan langganan notifikasi.' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      subscribed: true,
      message: 'Notifikasi harian pukul 07.00 WITA berhasil diaktifkan di perangkat ini.',
    });
  } catch (error) {
    console.error('Error in /api/push/subscribe:', error);
    return NextResponse.json(
      { error: 'Terjadi kesalahan server saat memproses notifikasi.' },
      { status: 500 }
    );
  }
}
