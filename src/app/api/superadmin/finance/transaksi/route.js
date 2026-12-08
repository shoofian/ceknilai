import { NextResponse } from 'next/server';
import { checkSuperadminAuth } from '@/lib/auth';
import { logAktivitasGuru } from '@/lib/db';
import { buildCashflowDetailString, MANUAL_CASHFLOW_ACTIONS } from '@/lib/superadminFinance';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: { persistSession: false },
});

function validateCashflowPayload(body) {
  const type = body?.type === 'income' ? 'income' : body?.type === 'expense' ? 'expense' : null;
  const category = String(body?.category || '').trim();
  const date = String(body?.date || '').trim();
  const description = String(body?.description || '').trim();
  const method = String(body?.method || 'Transfer Bank').trim() || 'Transfer Bank';
  const party = String(body?.party || '').trim();
  const amount = Number(body?.amount);

  if (!type) {
    return { error: 'Tipe transaksi tidak valid (harus income atau expense).' };
  }
  if (!category) {
    return { error: 'Kategori wajib diisi.' };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { error: 'Format tanggal wajib YYYY-MM-DD.' };
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return { error: 'Nominal harus berupa angka lebih dari 0.' };
  }
  if (!description) {
    return { error: 'Keterangan wajib diisi.' };
  }

  return {
    type,
    aksi: type === 'income' ? 'PEMASUKAN_MANUAL' : 'PENGELUARAN_MANUAL',
    detail: buildCashflowDetailString({
      category,
      date,
      amount,
      method,
      party,
      description,
    }),
  };
}

export async function POST(request) {
  try {
    const superadmin = await checkSuperadminAuth();
    if (!superadmin) {
      return NextResponse.json({ error: 'Akses ditolak. Khusus Superadmin.' }, { status: 403 });
    }

    const body = await request.json();
    const parsed = validateCashflowPayload(body);
    if (parsed.error) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    const created = await logAktivitasGuru(superadmin, parsed.aksi, parsed.detail);
    if (!created) {
      return NextResponse.json({ error: 'Gagal menyimpan catatan transaksi.' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      message: parsed.type === 'income' ? 'Catatan pemasukan berhasil disimpan.' : 'Catatan pengeluaran berhasil disimpan.',
      data: created,
    });
  } catch (error) {
    console.error('Error in POST /api/superadmin/finance/transaksi:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan pada server' }, { status: 500 });
  }
}

export async function PATCH(request) {
  try {
    const superadmin = await checkSuperadminAuth();
    if (!superadmin) {
      return NextResponse.json({ error: 'Akses ditolak. Khusus Superadmin.' }, { status: 403 });
    }

    const body = await request.json();
    const id = body?.id;
    if (!id) {
      return NextResponse.json({ error: 'ID transaksi wajib diisi.' }, { status: 400 });
    }

    const parsed = validateCashflowPayload(body);
    if (parsed.error) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    const { data: existing, error: fetchErr } = await supabase
      .from('log_aktivitas_guru')
      .select('id, aksi')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: 'Catatan transaksi tidak ditemukan.' }, { status: 404 });
    }

    if (!MANUAL_CASHFLOW_ACTIONS.includes(existing.aksi)) {
      return NextResponse.json(
        { error: 'Transaksi sistem otomatis tidak dapat diubah dari menu ini.' },
        { status: 403 }
      );
    }

    const { data: updated, error: updateErr } = await supabase
      .from('log_aktivitas_guru')
      .update({
        aksi: parsed.aksi,
        detail: parsed.detail,
      })
      .eq('id', id)
      .select()
      .maybeSingle();

    if (updateErr || !updated) {
      console.error('Error updating cashflow entry:', updateErr);
      return NextResponse.json({ error: 'Gagal memperbarui catatan transaksi.' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      message: 'Catatan transaksi berhasil diperbarui.',
      data: updated,
    });
  } catch (error) {
    console.error('Error in PATCH /api/superadmin/finance/transaksi:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan pada server' }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const superadmin = await checkSuperadminAuth();
    if (!superadmin) {
      return NextResponse.json({ error: 'Akses ditolak. Khusus Superadmin.' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    let id = searchParams.get('id');
    if (!id) {
      try {
        const body = await request.json();
        id = body?.id;
      } catch {}
    }

    if (!id) {
      return NextResponse.json({ error: 'ID transaksi wajib diisi.' }, { status: 400 });
    }

    const { data: existing, error: fetchErr } = await supabase
      .from('log_aktivitas_guru')
      .select('id, aksi')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: 'Catatan transaksi tidak ditemukan.' }, { status: 404 });
    }

    if (!MANUAL_CASHFLOW_ACTIONS.includes(existing.aksi)) {
      return NextResponse.json(
        { error: 'Transaksi sistem otomatis tidak dapat dihapus.' },
        { status: 403 }
      );
    }

    const { error: deleteErr } = await supabase
      .from('log_aktivitas_guru')
      .delete()
      .eq('id', id);

    if (deleteErr) {
      console.error('Error deleting cashflow entry:', deleteErr);
      return NextResponse.json({ error: 'Gagal menghapus catatan transaksi.' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      message: 'Catatan transaksi berhasil dihapus.',
    });
  } catch (error) {
    console.error('Error in DELETE /api/superadmin/finance/transaksi:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan pada server' }, { status: 500 });
  }
}
