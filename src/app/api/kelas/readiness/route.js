import { NextResponse } from 'next/server';
import { checkAuth } from '@/lib/auth';
import { getKelas, supabase } from '@/lib/db';
import { computeAllClassesOverview } from '@/lib/kelasOverview';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const username = await checkAuth();
    if (!username) {
      return NextResponse.json({ error: 'Tidak diizinkan' }, { status: 401 });
    }

    const [activeClasses, backupResult] = await Promise.all([
      getKelas(false, username),
      supabase
        ? supabase
            .from('kelas_backups')
            .select('kelas_id, created_at')
            .eq('guru_username', username)
            .order('created_at', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
    ]);

    const latestBackupByClass = {};
    if (backupResult && !backupResult.error && Array.isArray(backupResult.data)) {
      backupResult.data.forEach((row) => {
        if (row?.kelas_id && !latestBackupByClass[row.kelas_id]) {
          latestBackupByClass[row.kelas_id] = row.created_at;
        }
      });
    }

    const overview = computeAllClassesOverview(activeClasses);
    const byClassId = {};
    (overview.classSummaries || []).forEach((cls) => {
      byClassId[cls.id] = {
        ...cls,
        lastBackupAt: latestBackupByClass[cls.id] || null,
      };
    });

    return NextResponse.json({
      byClassId,
      overall: overview.summary,
      insights: overview.insights,
    });
  } catch (error) {
    console.error('Error in GET /api/kelas/readiness:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan pada server' }, { status: 500 });
  }
}
