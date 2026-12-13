import { NextResponse, after } from 'next/server';
import { checkAuth } from '@/lib/auth';
import {
  supabase,
  getKelasById,
  getKelasMetaAndSiswa,
  isGuruLocked,
  logAktivitasGuru,
} from '@/lib/db';
import { VALID_TICKET_STATUSES } from '@/lib/klarifikasi';
import { buildRemedialCellPayload, getCellOriginalGrade } from '@/lib/remedial';
import { enqueueGradeNotification, enqueueGradeNotificationsBulk } from '@/lib/webPush';

export async function PATCH(request, { params }) {
  try {
    const username = await checkAuth();
    if (!username) {
      return NextResponse.json({ error: 'Tidak diizinkan' }, { status: 401 });
    }

    if (await isGuruLocked(username)) {
      return NextResponse.json({ error: 'Akun Anda sedang dikunci (Read-Only)' }, { status: 403 });
    }

    const { id } = await params;
    const body = await request.json();

    // Branch A: Batch resolve multiple tickets in a single request
    if (Array.isArray(body?.batch) && body.batch.length > 0) {
      const { batch, status, balasanGuru = '' } = body;
      if (!VALID_TICKET_STATUSES.has(status) || batch.length > 50) {
        return NextResponse.json(
          { error: 'Data pembaruan massal tidak valid (maks. 50 tiket per permintaan).' },
          { status: 400 }
        );
      }

      const kelas = await getKelasById(id, username);
      if (!kelas) {
        return NextResponse.json({ error: 'Kelas tidak ditemukan.' }, { status: 404 });
      }

      const groupedByNisn = new Map();
      batch.forEach((item) => {
        const cleanNisn = String(item?.nisn || '').trim();
        const cleanTicketId = String(item?.ticketId || '').trim();
        if (!cleanNisn || !cleanTicketId) return;
        if (!groupedByNisn.has(cleanNisn)) {
          groupedByNisn.set(cleanNisn, new Set());
        }
        groupedByNisn.get(cleanNisn).add(cleanTicketId);
      });

      const siswaMap = new Map((kelas.siswa || []).map((s) => [String(s.nisn), s]));
      const cleanReply = String(balasanGuru || '').trim().slice(0, 300);
      const nowIso = new Date().toISOString();

      const updateJobs = [];
      const ticketCountByNisn = new Map();
      let ticketUpdateCount = 0;

      for (const [targetNisn, ticketIdSet] of groupedByNisn.entries()) {
        const student = siswaMap.get(targetNisn);
        if (!student) continue;

        const mergedNilai = { ...(student.nilai || {}) };
        const tickets = Array.isArray(mergedNilai._klarifikasi) ? [...mergedNilai._klarifikasi] : [];
        let studentTicketChanged = 0;

        const nextTickets = tickets.map((t) => {
          if (!ticketIdSet.has(String(t.id))) return t;
          studentTicketChanged += 1;
          ticketUpdateCount += 1;
          return {
            ...t,
            status,
            balasanGuru: cleanReply || t.balasanGuru || '',
            updatedAt: nowIso,
          };
        });

        if (studentTicketChanged > 0) {
          mergedNilai._klarifikasi = nextTickets;
          updateJobs.push({ nisn: student.nisn, nilai: mergedNilai });
          ticketCountByNisn.set(String(student.nisn), studentTicketChanged);
        }
      }

      if (updateJobs.length === 0) {
        return NextResponse.json({ error: 'Tidak ada tiket valid yang cocok untuk diperbarui.' }, { status: 404 });
      }

      const updatedStudents = [];
      for (let i = 0; i < updateJobs.length; i += 10) {
        const chunk = updateJobs.slice(i, i + 10);
        const results = await Promise.all(
          chunk.map(async (job) => {
            const { error } = await supabase
              .from('siswa')
              .update({ nilai: job.nilai })
              .eq('kelas_id', id)
              .eq('nisn', job.nisn)
              .is('deleted_at', null);
            if (error) {
              console.error('Batch ticket update error:', error);
              return null;
            }
            return job;
          })
        );
        results.filter(Boolean).forEach((item) => updatedStudents.push(item));
      }

      if (updatedStudents.length > 0) {
        await logAktivitasGuru(
          username,
          'KLARIFIKASI_NILAI',
          `Menanggapi ${ticketUpdateCount} tiket klarifikasi sekaligus di kelas "${kelas.nama}" (${status})`
        );

        if (!kelas.archived) {
          const batchNotifs = updatedStudents.map((item) => {
            const student = siswaMap.get(String(item.nisn));
            const count = ticketCountByNisn.get(String(item.nisn)) || 1;
            return {
              nisn: item.nisn,
              kelasId: id,
              namaKelas: kelas.nama,
              mataPelajaran: kelas.mataPelajaran || '',
              namaSiswa: student?.nama || '',
              kolomDiubah: [`Tanggapan Klarifikasi (${count} tiket)`],
            };
          });
          if (batchNotifs.length > 0) {
            after(async () => {
              await enqueueGradeNotificationsBulk(batchNotifs);
            });
          }
        }
      }

      return NextResponse.json({
        success: true,
        updatedCount: ticketUpdateCount,
        updatedStudents,
      });
    }

    // Branch B: Single ticket update (+ optional direct or remedial-policy grade update)
    const {
      nisn,
      ticketId,
      status,
      balasanGuru = '',
      newScore = null,
      applyRemedialPolicy = false,
    } = body || {};

    if (!nisn || !ticketId || !VALID_TICKET_STATUSES.has(status)) {
      return NextResponse.json({ error: 'Data pembaruan tiket tidak valid.' }, { status: 400 });
    }

    const { kelas, siswa } = await getKelasMetaAndSiswa(id, String(nisn).trim(), username);
    if (!kelas) {
      return NextResponse.json({ error: 'Kelas tidak ditemukan.' }, { status: 404 });
    }
    if (!siswa) {
      return NextResponse.json({ error: 'Siswa tidak ditemukan.' }, { status: 404 });
    }

    const mergedNilai = { ...(siswa.nilai || {}) };
    const tickets = Array.isArray(mergedNilai._klarifikasi) ? [...mergedNilai._klarifikasi] : [];
    const targetIdx = tickets.findIndex((t) => String(t.id) === String(ticketId));
    if (targetIdx === -1) {
      return NextResponse.json({ error: 'Tiket klarifikasi tidak ditemukan.' }, { status: 404 });
    }

    const targetTicket = tickets[targetIdx];
    const nowIso = new Date().toISOString();

    let appliedScore = null;
    let appliedRemedial = null;
    if (newScore !== null && newScore !== undefined && String(newScore).trim() !== '') {
      const numScore = Number(newScore);
      if (isNaN(numScore) || numScore < 0 || numScore > 100) {
        return NextResponse.json({ error: 'Nilai baru harus berada di antara 0–100.' }, { status: 400 });
      }
      const cellKey = targetTicket.subId || targetTicket.kolomId;
      const remKey = `${cellKey}_remedial`;

      if (applyRemedialPolicy === true) {
        const cellInfo = getCellOriginalGrade(siswa, cellKey);
        if (!cellInfo.isBlank) {
          const remPayload = buildRemedialCellPayload({
            student: siswa,
            colId: cellKey,
            tesInput: numScore,
            skemaPenilaian: kelas.skemaPenilaian,
          });
          if (remPayload) {
            mergedNilai[cellKey] = remPayload[cellKey];
            mergedNilai[remKey] = remPayload[remKey];
            appliedScore = remPayload[cellKey];
            appliedRemedial = remPayload[remKey];
          } else {
            mergedNilai[cellKey] = numScore;
            appliedScore = numScore;
          }
        } else {
          mergedNilai[cellKey] = numScore;
          appliedScore = numScore;
        }
      } else {
        mergedNilai[cellKey] = numScore;
        appliedScore = numScore;
        if (mergedNilai[remKey] && Number(mergedNilai[remKey].nilaiAkhir) !== numScore) {
          delete mergedNilai[remKey];
        }
      }
    }

    const cleanReply = String(balasanGuru || '').trim().slice(0, 300);
    tickets[targetIdx] = {
      ...targetTicket,
      status,
      balasanGuru: cleanReply,
      updatedAt: nowIso,
    };
    mergedNilai._klarifikasi = tickets;

    const { error: saveErr } = await supabase
      .from('siswa')
      .update({ nilai: mergedNilai })
      .eq('kelas_id', id)
      .eq('nisn', siswa.nisn)
      .is('deleted_at', null);

    if (saveErr) {
      console.error('Error saving klarifikasi update:', saveErr);
      return NextResponse.json({ error: 'Gagal menyimpan pembaruan tiket.' }, { status: 500 });
    }

    await logAktivitasGuru(
      username,
      'KLARIFIKASI_NILAI',
      `Menanggapi tiket klarifikasi "${targetTicket.kolomNama}" untuk ${siswa.nama} (${status}${appliedScore !== null ? `, nilai: ${appliedScore}` : ''})`
    );

    if (!kelas.archived) {
      let notifLabel = null;
      if (appliedScore !== null) {
        notifLabel = `${targetTicket.kolomNama || 'Nilai'} (Hasil Klarifikasi)`;
      } else if (['diterima', 'ditolak', 'selesai'].includes(status)) {
        notifLabel = `Tanggapan Klarifikasi: ${targetTicket.kolomNama || 'Nilai'}`;
      }

      if (notifLabel) {
        after(async () => {
          await enqueueGradeNotification({
            nisn: siswa.nisn,
            kelasId: id,
            namaKelas: kelas.nama,
            mataPelajaran: kelas.mataPelajaran || '',
            namaSiswa: siswa.nama,
            kolomDiubah: [notifLabel],
          });
        });
      }
    }

    return NextResponse.json({
      success: true,
      nisn: siswa.nisn,
      nilai: mergedNilai,
      klarifikasiTiket: tickets,
      appliedScore,
      appliedRemedial,
    });
  } catch (err) {
    console.error('Error in PATCH /api/kelas/[id]/klarifikasi:', err);
    return NextResponse.json({ error: 'Terjadi kesalahan pada server.' }, { status: 500 });
  }
}
