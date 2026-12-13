import { NextResponse } from 'next/server';
import { supabase } from '@/lib/db';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { verifyStudentPortalCredentials } from '@/lib/studentAuth';
import { canStudentUpdatePhoto, validateAvatarBuffer } from '@/lib/avatarHelpers';
import { verifyFormalPortraitWithAI } from '@/lib/formalPhotoCheck';
import {
  uploadAvatarToStorage,
  deleteAvatarFromStorage,
  getSiswaProfilesByNisns,
  upsertSiswaProfile,
} from '@/lib/avatarStorage';

async function getStudentClassPhotoPolicy(rows = []) {
  const kelasIds = Array.from(new Set(rows.map((r) => r?.kelas_id).filter(Boolean)));
  if (kelasIds.length === 0 || !supabase) {
    return { allowStudentUpload: false, requireFormalPhoto: true };
  }

  const { data, error } = await supabase
    .from('kelas')
    .select('id, archived, skema_penilaian')
    .in('id', kelasIds);

  if (error || !Array.isArray(data)) {
    return { allowStudentUpload: false, requireFormalPhoto: true };
  }

  const allowingClasses = data.filter(
    (k) => !k.archived && k.skema_penilaian?.allowStudentPhotoUpload === true
  );

  return {
    allowStudentUpload: allowingClasses.length > 0,
    requireFormalPhoto: allowingClasses.some(
      (k) => k.skema_penilaian?.requireFormalPhoto !== false
    ),
  };
}

export async function POST(request) {
  try {
    const ip = getClientIp(request);
    const rl = checkRateLimit(`student-photo:${ip}`, { limit: 10, windowMs: 600_000 });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Terlalu banyak percobaan unggah foto. Mohon tunggu sebentar.' },
        { status: 429 }
      );
    }

    const formData = await request.formData();
    const nisn = formData.get('nisn');
    const tanggalLahir = formData.get('tanggalLahir');
    const pin = formData.get('pin');
    const loginMode = formData.get('loginMode') || 'dob';
    const file = formData.get('file');

    if (!file || typeof file.arrayBuffer !== 'function') {
      return NextResponse.json({ error: 'File foto wajib dipilih.' }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const bufCheck = validateAvatarBuffer(new Uint8Array(buffer));
    if (!bufCheck.valid) {
      return NextResponse.json({ error: bufCheck.error }, { status: 400 });
    }

    const authRes = await verifyStudentPortalCredentials({
      nisn,
      tanggalLahir: tanggalLahir || null,
      pin: pin || null,
      loginMode: String(loginMode),
    });

    if (!authRes.ok) {
      return NextResponse.json({ error: authRes.error }, { status: authRes.status });
    }

    const policy = await getStudentClassPhotoPolicy(authRes.rows);
    const profileMap = await getSiswaProfilesByNisns([authRes.cleanNisn]);
    const currentProfile = profileMap.get(authRes.cleanNisn) || null;

    const permCheck = canStudentUpdatePhoto({
      profile: currentProfile,
      allowStudentUpload: policy.allowStudentUpload,
    });

    if (!permCheck.allowed) {
      return NextResponse.json(
        { error: permCheck.message, reason: permCheck.reason },
        { status: 403 }
      );
    }

    if (policy.requireFormalPhoto) {
      const aiRes = await verifyFormalPortraitWithAI({
        buffer,
        mimeType: bufCheck.mimeType,
      });

      if (!aiRes.ok) {
        return NextResponse.json({ error: aiRes.error }, { status: 503 });
      }

      if (!aiRes.approved) {
        return NextResponse.json(
          { error: aiRes.reason, formalRejected: true },
          { status: 422 }
        );
      }
    }

    const uploadRes = await uploadAvatarToStorage({
      folder: 'siswa',
      buffer,
      oldPath: currentProfile?.fotoPath || null,
    });

    if (!uploadRes.ok) {
      return NextResponse.json({ error: uploadRes.error }, { status: 400 });
    }

    const nowIso = new Date().toISOString();
    const upsertRes = await upsertSiswaProfile({
      nisn: authRes.cleanNisn,
      fotoUrl: uploadRes.url,
      fotoPath: uploadRes.path,
      fotoSource: 'siswa',
      fotoLocked: false,
      studentUpdatedAt: nowIso,
      updatedBy: `siswa:${authRes.cleanNisn}`,
    });

    if (!upsertRes.ok) {
      await deleteAvatarFromStorage(uploadRes.path);
      return NextResponse.json({ error: upsertRes.error }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      studentProfile: {
        fotoUrl: upsertRes.profile.fotoUrl,
        fotoSource: upsertRes.profile.fotoSource,
        fotoLocked: upsertRes.profile.fotoLocked,
        studentUpdatedAt: upsertRes.profile.studentUpdatedAt,
      },
    });
  } catch (error) {
    console.error('Error in POST /api/pencarian/foto:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan saat mengunggah foto.' }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const ip = getClientIp(request);
    const rl = checkRateLimit(`student-photo-del:${ip}`, { limit: 10, windowMs: 600_000 });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Terlalu banyak permintaan. Mohon tunggu sebentar.' },
        { status: 429 }
      );
    }

    const body = await request.json();
    const {
      nisn,
      tanggalLahir = null,
      pin = null,
      loginMode = 'dob',
    } = body || {};

    const authRes = await verifyStudentPortalCredentials({
      nisn,
      tanggalLahir,
      pin,
      loginMode,
    });

    if (!authRes.ok) {
      return NextResponse.json({ error: authRes.error }, { status: authRes.status });
    }

    const profileMap = await getSiswaProfilesByNisns([authRes.cleanNisn]);
    const currentProfile = profileMap.get(authRes.cleanNisn) || null;

    if (currentProfile?.fotoLocked) {
      return NextResponse.json(
        { error: 'Foto profil resmi Anda dikunci oleh guru dan tidak dapat dihapus.' },
        { status: 403 }
      );
    }

    const oldPath = currentProfile?.fotoPath || null;

    const upsertRes = await upsertSiswaProfile({
      nisn: authRes.cleanNisn,
      fotoUrl: null,
      fotoPath: null,
      fotoSource: 'siswa',
      fotoLocked: false,
      studentUpdatedAt: currentProfile?.studentUpdatedAt || null,
      updatedBy: `siswa:${authRes.cleanNisn}`,
    });

    if (!upsertRes.ok) {
      return NextResponse.json({ error: upsertRes.error }, { status: 500 });
    }

    if (oldPath) {
      await deleteAvatarFromStorage(oldPath);
    }

    return NextResponse.json({
      success: true,
      studentProfile: {
        fotoUrl: null,
        fotoSource: 'siswa',
        fotoLocked: false,
        studentUpdatedAt: upsertRes.profile.studentUpdatedAt,
      },
    });
  } catch (error) {
    console.error('Error in DELETE /api/pencarian/foto:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan saat menghapus foto.' }, { status: 500 });
  }
}
