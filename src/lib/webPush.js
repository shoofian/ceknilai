import * as webpush from 'web-push';
import { supabase } from './db';
import { isTemporaryNisn } from './studentIdentity';
import {
  extractNotifiableGradeChanges,
  buildDailyPushPayload,
  parseRetryCount,
  formatRetryError,
  isTransientPushError,
} from './webPushHelpers';

export { extractNotifiableGradeChanges, buildDailyPushPayload };

const MAX_IN_CLAUSE = 200;
const STUCK_PROCESSING_MS = 15 * 60 * 1000;
const RETRY_DELAY_MS = 10 * 60 * 1000;
const MAX_RETRY_ATTEMPTS = 2;
const RETENTION_DAYS = 30;
const DISPATCH_BATCH_SIZE = 500;
const DISPATCH_MAX_ITEMS = 2000;
const DISPATCH_TIME_BUDGET_MS = 45_000;
const SEND_CONCURRENCY = 20;

function chunkArray(arr, size) {
  const chunks = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

function dedupeCols(cols) {
  if (!Array.isArray(cols)) return [];
  return Array.from(new Set(cols.map((c) => String(c || '').trim()).filter(Boolean)));
}

export function ensureVapidConfig() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || 'mailto:admin@ceknilai.id';

  if (!publicKey || !privateKey) {
    const errorMsg = `VAPID keys belum lengkap di server Vercel! PublicKey: ${publicKey ? 'Ada' : 'TIDAK ADA'}, PrivateKey: ${privateKey ? 'Ada' : 'TIDAK ADA'}. Silakan periksa Settings -> Environment Variables di Vercel.`;
    console.error(errorMsg);
    throw new Error(errorMsg);
  }

  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    return true;
  } catch (err) {
    console.error('Failed to configure web-push VAPID details:', err);
    throw err;
  }
}

// Inisialisasi awal jika variabel tersedia
try {
  ensureVapidConfig();
} catch (_) {}

/**
 * Menyimpan / memperbarui langganan Push Subscription siswa
 */
export async function savePushSubscription({ nisn, subscription, userAgent = '' }) {
  const cleanNisn = String(nisn || '').trim();
  if (!supabase || !cleanNisn || !subscription?.endpoint) {
    return { success: false, error: 'Invalid subscription' };
  }

  try {
    const { endpoint, keys } = subscription;
    const p256dh = String(keys?.p256dh || '').trim();
    const auth = String(keys?.auth || '').trim();
    if (!p256dh || !auth) {
      return { success: false, error: 'Kunci enkripsi push subscription tidak lengkap.' };
    }

    const { data: existing, error: findErr } = await supabase
      .from('push_subscriptions')
      .select('id')
      .eq('endpoint', endpoint)
      .maybeSingle();

    if (findErr) throw findErr;

    const nowIso = new Date().toISOString();
    if (existing) {
      const { error: updateErr } = await supabase
        .from('push_subscriptions')
        .update({
          nisn: cleanNisn,
          p256dh,
          auth,
          user_agent: userAgent,
          updated_at: nowIso,
        })
        .eq('id', existing.id);

      if (updateErr) throw updateErr;
      return { success: true, updated: true };
    }

    const { error: insertErr } = await supabase
      .from('push_subscriptions')
      .insert({
        nisn: cleanNisn,
        endpoint,
        p256dh,
        auth,
        user_agent: userAgent,
      });

    if (insertErr) throw insertErr;
    return { success: true, created: true };
  } catch (err) {
    console.error('Error saving push subscription:', err);
    return { success: false, error: err.message };
  }
}

/**
 * Mengecek status langganan perangkat di server untuk NISN tertentu tanpa membocorkan pemilik lain
 */
export async function getPushSubscriptionStatus({ nisn, endpoint }) {
  if (!supabase || !endpoint) {
    return { subscribed: false, ownedByOtherStudent: false };
  }

  try {
    const cleanNisn = String(nisn || '').trim();
    const { data, error } = await supabase
      .from('push_subscriptions')
      .select('nisn')
      .eq('endpoint', endpoint)
      .maybeSingle();

    if (error || !data) {
      return { subscribed: false, ownedByOtherStudent: false };
    }

    if (cleanNisn && String(data.nisn) === cleanNisn) {
      return { subscribed: true, ownedByOtherStudent: false };
    }

    return { subscribed: false, ownedByOtherStudent: true };
  } catch (err) {
    console.error('Error checking push subscription status:', err);
    return { subscribed: false, ownedByOtherStudent: false };
  }
}

/**
 * Menghapus langganan perangkat di server (berdasarkan endpoint dan opsional NISN)
 */
export async function deletePushSubscription({ nisn = null, endpoint }) {
  if (!supabase || !endpoint) {
    return { success: false, error: 'Endpoint tidak valid.' };
  }

  try {
    let query = supabase
      .from('push_subscriptions')
      .delete()
      .eq('endpoint', endpoint);

    const cleanNisn = String(nisn || '').trim();
    if (cleanNisn) {
      query = query.eq('nisn', cleanNisn);
    }

    const { error } = await query;
    if (error) throw error;
    return { success: true };
  } catch (err) {
    console.error('Error deleting push subscription:', err);
    return { success: false, error: err.message };
  }
}

async function mergeAndSaveQueueEntry(entry, existingRows, nowIso) {
  const rows = Array.isArray(existingRows) ? existingRows : [];

  const mergedColsFromRows = rows.flatMap((r) => (Array.isArray(r.kolom_diubah) ? r.kolom_diubah : []));
  const mergedKolom = dedupeCols([...mergedColsFromRows, ...entry.kolomDiubah]);

  if (rows.length > 0) {
    const primaryRow = rows[0];
    const extraIds = rows.slice(1).map((r) => r.id).filter(Boolean);

    const { error: updateErr } = await supabase
      .from('antrean_notifikasi_nilai')
      .update({
        nama_kelas: entry.namaKelas,
        mata_pelajaran: entry.mataPelajaran,
        nama_siswa: entry.namaSiswa,
        kolom_diubah: mergedKolom,
        kirim_pada: nowIso,
        updated_at: nowIso,
      })
      .eq('id', primaryRow.id);

    if (updateErr) {
      console.error('Error updating notification queue:', updateErr);
      return false;
    }

    if (extraIds.length > 0) {
      await supabase.from('antrean_notifikasi_nilai').delete().in('id', extraIds);
    }
    return true;
  }

  const { error: insertErr } = await supabase
    .from('antrean_notifikasi_nilai')
    .insert({
      nisn: entry.nisn,
      kelas_id: entry.kelasId,
      nama_kelas: entry.namaKelas,
      mata_pelajaran: entry.mataPelajaran,
      nama_siswa: entry.namaSiswa,
      kolom_diubah: entry.kolomDiubah,
      kirim_pada: nowIso,
      status: 'pending',
    });

  if (!insertErr) return true;

  // Handle race condition jika index unik partial idx_antrean_unique_pending memicu 23505
  if (insertErr.code === '23505') {
    const { data: concurrentRows, error: refetchErr } = await supabase
      .from('antrean_notifikasi_nilai')
      .select('id, kolom_diubah')
      .eq('nisn', entry.nisn)
      .eq('kelas_id', entry.kelasId)
      .eq('status', 'pending')
      .order('created_at', { ascending: true });

    if (!refetchErr && concurrentRows && concurrentRows.length > 0) {
      const retryMerged = dedupeCols([
        ...concurrentRows.flatMap((r) => (Array.isArray(r.kolom_diubah) ? r.kolom_diubah : [])),
        ...entry.kolomDiubah,
      ]);
      const { error: retryUpdateErr } = await supabase
        .from('antrean_notifikasi_nilai')
        .update({
          nama_kelas: entry.namaKelas,
          mata_pelajaran: entry.mataPelajaran,
          nama_siswa: entry.namaSiswa,
          kolom_diubah: retryMerged,
          kirim_pada: nowIso,
          updated_at: nowIso,
        })
        .eq('id', concurrentRows[0].id);

      if (!retryUpdateErr) {
        if (concurrentRows.length > 1) {
          await supabase
            .from('antrean_notifikasi_nilai')
            .delete()
            .in('id', concurrentRows.slice(1).map((r) => r.id));
        }
        return true;
      }
    }
  }

  console.error('Error inserting notification queue:', insertErr);
  return false;
}

/**
 * Mengantrekan notifikasi nilai secara massal (hanya untuk siswa yang berlangganan push,
 * bebas duplikasi per (nisn, kelas_id), siap dikirim pada jadwal ringkasan pagi 07.00 WITA).
 */
export async function enqueueGradeNotificationsBulk(entries = []) {
  if (!supabase || !Array.isArray(entries) || entries.length === 0) {
    return { enqueued: 0, skippedNoSub: 0 };
  }

  try {
    const groupedMap = new Map();

    for (const raw of entries) {
      const cleanNisn = String(raw?.nisn || '').trim();
      const cleanKelasId = String(raw?.kelasId || '').trim();
      const cleanCols = dedupeCols(raw?.kolomDiubah);

      if (!cleanNisn || !cleanKelasId || isTemporaryNisn(cleanNisn) || cleanCols.length === 0) {
        continue;
      }

      const key = `${cleanNisn}::${cleanKelasId}`;
      if (!groupedMap.has(key)) {
        groupedMap.set(key, {
          key,
          nisn: cleanNisn,
          kelasId: cleanKelasId,
          namaKelas: String(raw?.namaKelas || ''),
          mataPelajaran: String(raw?.mataPelajaran || ''),
          namaSiswa: String(raw?.namaSiswa || ''),
          kolomDiubah: cleanCols,
        });
      } else {
        const existing = groupedMap.get(key);
        existing.kolomDiubah = dedupeCols([...existing.kolomDiubah, ...cleanCols]);
        if (raw?.namaKelas) existing.namaKelas = String(raw.namaKelas);
        if (raw?.mataPelajaran) existing.mataPelajaran = String(raw.mataPelajaran);
        if (raw?.namaSiswa) existing.namaSiswa = String(raw.namaSiswa);
      }
    }

    const groupedEntries = Array.from(groupedMap.values());
    if (groupedEntries.length === 0) {
      return { enqueued: 0, skippedNoSub: 0 };
    }

    // Pre-check push_subscriptions dalam batch agar siswa tanpa langganan tidak memenuhi antrean
    const uniqueNisns = Array.from(new Set(groupedEntries.map((e) => e.nisn)));
    const subscribedNisnSet = new Set();

    for (const nisnChunk of chunkArray(uniqueNisns, MAX_IN_CLAUSE)) {
      const { data: subRows, error: subErr } = await supabase
        .from('push_subscriptions')
        .select('nisn')
        .in('nisn', nisnChunk);

      if (subErr) {
        console.error('Error pre-checking push subscriptions:', subErr);
        return { enqueued: 0, skippedNoSub: 0, error: subErr.message };
      }

      (subRows || []).forEach((r) => {
        if (r?.nisn) subscribedNisnSet.add(String(r.nisn).trim());
      });
    }

    const subscribedEntries = groupedEntries.filter((e) => subscribedNisnSet.has(e.nisn));
    const skippedNoSub = groupedEntries.length - subscribedEntries.length;

    if (subscribedEntries.length === 0) {
      return { enqueued: 0, skippedNoSub };
    }

    // Ambil seluruh antrean pending yang sudah ada untuk siswa berlangganan (hindari .maybeSingle)
    const subscribedNisns = Array.from(new Set(subscribedEntries.map((e) => e.nisn)));
    const existingByKey = new Map();

    for (const nisnChunk of chunkArray(subscribedNisns, MAX_IN_CLAUSE)) {
      const { data: pendingRows, error: pendingErr } = await supabase
        .from('antrean_notifikasi_nilai')
        .select('id, nisn, kelas_id, kolom_diubah, created_at')
        .in('nisn', nisnChunk)
        .eq('status', 'pending')
        .order('created_at', { ascending: true });

      if (pendingErr) {
        console.error('Error fetching pending queue rows:', pendingErr);
        return { enqueued: 0, skippedNoSub, error: pendingErr.message };
      }

      (pendingRows || []).forEach((row) => {
        const key = `${String(row.nisn).trim()}::${String(row.kelas_id).trim()}`;
        if (!existingByKey.has(key)) existingByKey.set(key, []);
        existingByKey.get(key).push(row);
      });
    }

    const nowIso = new Date().toISOString();
    let enqueued = 0;

    for (const chunk of chunkArray(subscribedEntries, 10)) {
      const results = await Promise.all(
        chunk.map((entry) => mergeAndSaveQueueEntry(entry, existingByKey.get(entry.key), nowIso))
      );
      enqueued += results.filter(Boolean).length;
    }

    return { enqueued, skippedNoSub };
  } catch (err) {
    console.error('Unexpected error in enqueueGradeNotificationsBulk:', err);
    return { enqueued: 0, skippedNoSub: 0, error: err.message };
  }
}

/**
 * Mengantrekan notifikasi nilai untuk 1 siswa
 */
export async function enqueueGradeNotification({
  nisn,
  kelasId,
  namaKelas = '',
  mataPelajaran = '',
  namaSiswa = '',
  kolomDiubah = [],
}) {
  const res = await enqueueGradeNotificationsBulk([
    { nisn, kelasId, namaKelas, mataPelajaran, namaSiswa, kolomDiubah },
  ]);
  return res.enqueued > 0;
}

/**
 * Mengembalikan baris menjadi pending dengan aman meski index unik idx_antrean_unique_pending aktif
 */
async function requeueRowSafely(row, kirimPadaIso, errorMessage = null) {
  const updatePayload = {
    status: 'pending',
    kirim_pada: kirimPadaIso,
    updated_at: new Date().toISOString(),
  };
  if (errorMessage !== null) {
    updatePayload.error_message = errorMessage;
  }

  const { error } = await supabase
    .from('antrean_notifikasi_nilai')
    .update(updatePayload)
    .eq('id', row.id);

  if (!error) return true;

  if (error.code === '23505') {
    const { data: existingRows } = await supabase
      .from('antrean_notifikasi_nilai')
      .select('id, kolom_diubah')
      .eq('nisn', row.nisn)
      .eq('kelas_id', row.kelas_id)
      .eq('status', 'pending')
      .order('created_at', { ascending: true });

    if (existingRows && existingRows.length > 0) {
      const mergedCols = dedupeCols([
        ...existingRows.flatMap((r) => (Array.isArray(r.kolom_diubah) ? r.kolom_diubah : [])),
        ...(Array.isArray(row.kolom_diubah) ? row.kolom_diubah : []),
      ]);
      await supabase
        .from('antrean_notifikasi_nilai')
        .update({
          kolom_diubah: mergedCols,
          kirim_pada: kirimPadaIso,
          updated_at: new Date().toISOString(),
        })
        .eq('id', existingRows[0].id);
      await supabase.from('antrean_notifikasi_nilai').delete().eq('id', row.id);
      return true;
    }
  }

  console.error('Error requeuing notification row:', error);
  return false;
}

/**
 * Memulihkan baris 'processing' yang menggantung > 15 menit (akibat fungsi timeout/crash)
 */
async function recoverStuckProcessingRows() {
  const cutoffIso = new Date(Date.now() - STUCK_PROCESSING_MS).toISOString();
  const nowIso = new Date().toISOString();

  const { data: stuckRows, error } = await supabase
    .from('antrean_notifikasi_nilai')
    .select('id, nisn, kelas_id, kolom_diubah')
    .eq('status', 'processing')
    .lt('updated_at', cutoffIso)
    .limit(200);

  if (error || !stuckRows || stuckRows.length === 0) return;

  const { error: bulkErr } = await supabase
    .from('antrean_notifikasi_nilai')
    .update({ status: 'pending', kirim_pada: nowIso, updated_at: nowIso })
    .in('id', stuckRows.map((r) => r.id))
    .eq('status', 'processing');

  if (bulkErr && bulkErr.code === '23505') {
    for (const row of stuckRows) {
      await requeueRowSafely(row, nowIso, null);
    }
  }
}

/**
 * Membersihkan riwayat antrean terminal (> 30 hari) agar tabel tetap ringan
 */
async function cleanupOldQueueRows() {
  const cutoffIso = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  await supabase
    .from('antrean_notifikasi_nilai')
    .delete()
    .in('status', ['sent', 'no_subscription', 'failed'])
    .lt('updated_at', cutoffIso);
}

/**
 * Memproses dan mengirim notifikasi nilai harian (dikelompokkan 1 notifikasi per siswa per eksekusi)
 */
export async function processPendingNotifications({ force = false } = {}) {
  if (!supabase) {
    return { processed: 0, sent: 0, error: 'Database not configured' };
  }

  const startedAt = Date.now();
  let totalProcessed = 0;
  let totalGroupedStudents = 0;
  let totalSent = 0;
  let totalRetried = 0;
  let totalFailed = 0;
  let totalNoSubscription = 0;
  let totalExpiredCleaned = 0;

  try {
    await recoverStuckProcessingRows();

    while (
      Date.now() - startedAt < DISPATCH_TIME_BUDGET_MS &&
      totalProcessed < DISPATCH_MAX_ITEMS
    ) {
      const nowIso = new Date().toISOString();
      const batchLimit = Math.min(DISPATCH_BATCH_SIZE, DISPATCH_MAX_ITEMS - totalProcessed);

      let candidateQuery = supabase
        .from('antrean_notifikasi_nilai')
        .select('id')
        .eq('status', 'pending');

      if (!force) {
        candidateQuery = candidateQuery.lte('kirim_pada', nowIso);
      }

      const { data: candidates, error: fetchErr } = await candidateQuery
        .order('kirim_pada', { ascending: true })
        .limit(batchLimit);

      if (fetchErr) {
        console.error('Error fetching ready notification queue:', fetchErr);
        return {
          processed: totalProcessed,
          groupedStudents: totalGroupedStudents,
          sent: totalSent,
          retried: totalRetried,
          failed: totalFailed,
          noSubscription: totalNoSubscription,
          expiredCleaned: totalExpiredCleaned,
          error: fetchErr.message,
        };
      }

      if (!candidates || candidates.length === 0) {
        break;
      }

      // Validasi VAPID sebelum mengklaim baris ke status 'processing'
      ensureVapidConfig();

      const candidateIds = candidates.map((c) => c.id);
      const claimIso = new Date().toISOString();

      // Atomic claim: mencegah eksekusi cron/force ganda mengirim notifikasi 2x
      const claimedItems = [];
      for (const idChunk of chunkArray(candidateIds, MAX_IN_CLAUSE)) {
        const { data: chunkClaimed, error: claimErr } = await supabase
          .from('antrean_notifikasi_nilai')
          .update({ status: 'processing', updated_at: claimIso })
          .in('id', idChunk)
          .eq('status', 'pending')
          .select('*');

        if (claimErr) {
          console.error('Error claiming notification rows:', claimErr);
          throw claimErr;
        }
        if (chunkClaimed) {
          claimedItems.push(...chunkClaimed);
        }
      }

      if (claimedItems.length === 0) {
        break;
      }

      totalProcessed += claimedItems.length;

      // Batch-fetch seluruh push_subscriptions untuk semua NISN dalam batch
      const uniqueNisns = Array.from(
        new Set(claimedItems.map((item) => String(item.nisn || '').trim()).filter(Boolean))
      );
      const subsByNisn = new Map();

      for (const nisnChunk of chunkArray(uniqueNisns, MAX_IN_CLAUSE)) {
        const { data: chunkSubs, error: subErr } = await supabase
          .from('push_subscriptions')
          .select('*')
          .in('nisn', nisnChunk);

        if (subErr) {
          console.error('Error batch-fetching push subscriptions:', subErr);
          const rollbackIso = new Date().toISOString();
          for (const item of claimedItems) {
            await requeueRowSafely(item, rollbackIso, null);
          }
          return {
            processed: totalProcessed,
            groupedStudents: totalGroupedStudents,
            sent: totalSent,
            retried: totalRetried,
            failed: totalFailed,
            noSubscription: totalNoSubscription,
            expiredCleaned: totalExpiredCleaned,
            error: subErr.message,
          };
        }

        (chunkSubs || []).forEach((sub) => {
          const cleanNisn = String(sub.nisn || '').trim();
          if (!subsByNisn.has(cleanNisn)) subsByNisn.set(cleanNisn, []);
          subsByNisn.get(cleanNisn).push(sub);
        });
      }

      // Kelompokkan baris antrean per siswa agar siswa mendapat maksimal 1 digest gabungan
      const itemsByNisn = new Map();
      for (const item of claimedItems) {
        const cleanNisn = String(item.nisn || '').trim();
        if (!itemsByNisn.has(cleanNisn)) itemsByNisn.set(cleanNisn, []);
        itemsByNisn.get(cleanNisn).push(item);
      }

      const noSubIds = [];
      const sentIds = [];
      const retryJobs = [];
      const failedJobs = [];
      const expiredSubIds = [];
      const studentDispatchJobs = [];

      for (const [nisn, studentItems] of itemsByNisn.entries()) {
        const subs = subsByNisn.get(nisn);
        if (!subs || subs.length === 0) {
          studentItems.forEach((it) => noSubIds.push(it.id));
        } else {
          studentDispatchJobs.push({ nisn, items: studentItems, subs });
        }
      }

      totalGroupedStudents += studentDispatchJobs.length;

      for (const dispatchBatch of chunkArray(studentDispatchJobs, SEND_CONCURRENCY)) {
        await Promise.allSettled(
          dispatchBatch.map(async ({ nisn, items, subs }) => {
            const payloadObj = buildDailyPushPayload({ nisn, items });
            const payloadJson = JSON.stringify(payloadObj);

            let sentForStudent = 0;
            let lastPushError = null;
            let hasTransientError = false;
            let hasPermanentOnlyFailure = true;

            await Promise.allSettled(
              subs.map(async (sub) => {
                try {
                  await webpush.sendNotification(
                    {
                      endpoint: sub.endpoint,
                      keys: { p256dh: sub.p256dh, auth: sub.auth },
                    },
                    payloadJson,
                    {
                      TTL: 43200,
                      urgency: 'normal',
                    }
                  );
                  sentForStudent++;
                } catch (pushErr) {
                  lastPushError =
                    pushErr?.body ||
                    pushErr?.message ||
                    (typeof pushErr === 'object' ? JSON.stringify(pushErr) : String(pushErr));
                  console.error(
                    `Gagal kirim Web Push ke endpoint (${String(sub.endpoint || '').slice(0, 30)}...):`,
                    lastPushError
                  );
                  if (pushErr?.statusCode === 410 || pushErr?.statusCode === 404) {
                    expiredSubIds.push(sub.id);
                  }
                  if (isTransientPushError(pushErr)) {
                    hasTransientError = true;
                    hasPermanentOnlyFailure = false;
                  }
                }
              })
            );

            totalSent += sentForStudent;
            if (sentForStudent > 0) {
              items.forEach((it) => sentIds.push(it.id));
              return;
            }

            const maxRetry = items.reduce(
              (max, it) => Math.max(max, parseRetryCount(it.error_message)),
              0
            );

            if (hasTransientError && !hasPermanentOnlyFailure && maxRetry < MAX_RETRY_ATTEMPTS) {
              const retryAtIso = new Date(Date.now() + RETRY_DELAY_MS).toISOString();
              const retryErrorMsg = formatRetryError(
                maxRetry + 1,
                lastPushError || 'Kegagalan jaringan sementara'
              );
              items.forEach((it) => {
                retryJobs.push({ row: it, retryAtIso, errorMessage: retryErrorMsg });
              });
              totalRetried += items.length;
            } else {
              const finalError = lastPushError || 'Semua endpoint push gagal dihubungi';
              items.forEach((it) => {
                failedJobs.push({ id: it.id, error: finalError });
              });
              totalFailed += items.length;
            }
          })
        );
      }

      const doneIso = new Date().toISOString();
      const dbOps = [];

      if (expiredSubIds.length > 0) {
        totalExpiredCleaned += expiredSubIds.length;
        chunkArray(expiredSubIds, MAX_IN_CLAUSE).forEach((chunk) => {
          dbOps.push(supabase.from('push_subscriptions').delete().in('id', chunk));
        });
      }

      if (noSubIds.length > 0) {
        totalNoSubscription += noSubIds.length;
        chunkArray(noSubIds, MAX_IN_CLAUSE).forEach((chunk) => {
          dbOps.push(
            supabase
              .from('antrean_notifikasi_nilai')
              .update({
                status: 'no_subscription',
                error_message: 'Siswa belum mengaktifkan notifikasi di HP',
                updated_at: doneIso,
              })
              .in('id', chunk)
          );
        });
      }

      if (sentIds.length > 0) {
        chunkArray(sentIds, MAX_IN_CLAUSE).forEach((chunk) => {
          dbOps.push(
            supabase
              .from('antrean_notifikasi_nilai')
              .update({
                status: 'sent',
                error_message: null,
                updated_at: doneIso,
              })
              .in('id', chunk)
          );
        });
      }

      if (failedJobs.length > 0) {
        failedJobs.forEach((f) => {
          dbOps.push(
            supabase
              .from('antrean_notifikasi_nilai')
              .update({
                status: 'failed',
                error_message: String(f.error).slice(0, 500),
                updated_at: doneIso,
              })
              .eq('id', f.id)
          );
        });
      }

      if (retryJobs.length > 0) {
        retryJobs.forEach(({ row, retryAtIso, errorMessage }) => {
          dbOps.push(requeueRowSafely(row, retryAtIso, errorMessage));
        });
      }

      if (dbOps.length > 0) {
        await Promise.allSettled(dbOps);
      }

      if (candidates.length < batchLimit) {
        break;
      }
    }

    await cleanupOldQueueRows();

    return {
      processed: totalProcessed,
      groupedStudents: totalGroupedStudents,
      sent: totalSent,
      retried: totalRetried,
      failed: totalFailed,
      noSubscription: totalNoSubscription,
      expiredCleaned: totalExpiredCleaned,
      ...(totalProcessed === 0 ? { message: 'Tidak ada antrean siap kirim' } : {}),
    };
  } catch (err) {
    console.error('Error in processPendingNotifications:', err);
    return {
      processed: totalProcessed,
      groupedStudents: totalGroupedStudents,
      sent: totalSent,
      retried: totalRetried,
      failed: totalFailed,
      noSubscription: totalNoSubscription,
      expiredCleaned: totalExpiredCleaned,
      error: err.message,
    };
  }
}
