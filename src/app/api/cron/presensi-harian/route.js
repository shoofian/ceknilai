import { NextResponse } from 'next/server';
import { runDailyAutoCreateSessions } from '@/lib/presensiHarian';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request) {
  try {
    const authHeader = request.headers.get('authorization');
    const cronSecret = process.env.CRON_SECRET;

    const url = new URL(request.url);
    const force = url.searchParams.get('force') === 'true';

    if (!cronSecret) {
      if (process.env.NODE_ENV === 'production') {
        return NextResponse.json({ error: 'CRON_SECRET belum dikonfigurasi' }, { status: 500 });
      }
    } else if (authHeader !== `Bearer ${cronSecret}`) {
      const queryKey = url.searchParams.get('key');
      if (queryKey !== cronSecret) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
    }

    const result = await runDailyAutoCreateSessions({ force });
    return NextResponse.json({
      success: true,
      scheduleWita: '06:00 WITA (22:00 UTC)',
      ...result,
    });
  } catch (error) {
    console.error('Error in /api/cron/presensi-harian:', error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || 'Gagal membentuk kolom presensi harian.',
      },
      { status: 500 }
    );
  }
}

export const POST = GET;
