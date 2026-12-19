import { NextResponse } from 'next/server';
import { checkAuth } from '@/lib/auth';
import { getGuruRecentActivityLogs } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const username = await checkAuth();
    if (!username) {
      return NextResponse.json({ error: 'Tidak diizinkan' }, { status: 401 });
    }

    const logs = await getGuruRecentActivityLogs(username, 56);
    return NextResponse.json({ logs });
  } catch (error) {
    console.error('Error in GET /api/guru/activity-patterns:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan pada server' }, { status: 500 });
  }
}
