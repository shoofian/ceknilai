import crypto from 'crypto';
import { supabase, getSiswaProfilesByNisns } from './db';
import { validateAvatarBuffer } from './avatarHelpers';

export { getSiswaProfilesByNisns };

export const AVATAR_BUCKET = 'avatars';

function isMissingColumnOrTableError(err) {
  if (!err) return false;
  return (
    err.code === '42P01' ||
    err.code === '42703' ||
    err.code === 'PGRST205' ||
    err.code === 'PGRST204'
  );
}

/**
 * Mengunggah foto profil ke Supabase Storage bucket 'avatars' dengan nama file acak anti-scraping.
 */
export async function uploadAvatarToStorage({ folder = 'siswa', buffer, oldPath = null }) {
  if (!supabase) {
    return { ok: false, error: 'Database/Storage belum dikonfigurasi.' };
  }

  try {
    const uint8 = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    const check = validateAvatarBuffer(uint8);
    if (!check.valid) {
      return { ok: false, error: check.error };
    }

    const cleanFolder = folder === 'guru' ? 'guru' : 'siswa';
    const filePath = `${cleanFolder}/${crypto.randomUUID()}.${check.ext}`;

    let uploadRes = await supabase.storage
      .from(AVATAR_BUCKET)
      .upload(filePath, uint8, {
        contentType: check.mimeType,
        cacheControl: '86400',
        upsert: false,
      });

    if (uploadRes.error) {
      const msg = String(uploadRes.error.message || '').toLowerCase();
      if (msg.includes('bucket not found') || String(uploadRes.error.statusCode) === '404') {
        await supabase.storage.createBucket(AVATAR_BUCKET, {
          public: true,
          fileSizeLimit: 262144,
          allowedMimeTypes: ['image/webp', 'image/jpeg', 'image/png'],
        });
        uploadRes = await supabase.storage
          .from(AVATAR_BUCKET)
          .upload(filePath, uint8, {
            contentType: check.mimeType,
            cacheControl: '86400',
            upsert: false,
          });
      }
    }

    if (uploadRes.error) {
      console.error('Error uploading avatar to Supabase Storage:', uploadRes.error);
      return { ok: false, error: uploadRes.error.message || 'Gagal mengunggah foto ke Storage.' };
    }

    if (oldPath && oldPath !== filePath) {
      await supabase.storage.from(AVATAR_BUCKET).remove([oldPath]).catch(() => {});
    }

    const { data: publicUrlData } = supabase.storage
      .from(AVATAR_BUCKET)
      .getPublicUrl(filePath);

    return {
      ok: true,
      url: publicUrlData?.publicUrl || '',
      path: filePath,
    };
  } catch (err) {
    console.error('Unexpected error in uploadAvatarToStorage:', err);
    return { ok: false, error: err.message || 'Terjadi kesalahan saat mengunggah foto.' };
  }
}

export async function deleteAvatarFromStorage(filePath) {
  if (!supabase || !filePath) return true;
  try {
    await supabase.storage.from(AVATAR_BUCKET).remove([filePath]);
    return true;
  } catch (err) {
    console.error('Error removing avatar object:', err);
    return false;
  }
}

export async function upsertSiswaProfile({
  nisn,
  fotoUrl = null,
  fotoPath = null,
  fotoSource = 'guru',
  fotoLocked = false,
  studentUpdatedAt,
  updatedBy = '',
}) {
  if (!supabase || !nisn) return { ok: false, error: 'NISN atau DB tidak valid.' };

  const cleanNisn = String(nisn).trim();
  const nowIso = new Date().toISOString();

  const payload = {
    nisn: cleanNisn,
    foto_url: fotoUrl,
    foto_path: fotoPath,
    foto_source: fotoSource,
    foto_locked: Boolean(fotoLocked),
    updated_by: String(updatedBy || '').slice(0, 100),
    updated_at: nowIso,
  };
  if (studentUpdatedAt !== undefined) {
    payload.student_updated_at = studentUpdatedAt;
  }

  const { data, error } = await supabase
    .from('siswa_profil')
    .upsert(payload, { onConflict: 'nisn' })
    .select('nisn, foto_url, foto_path, foto_source, foto_locked, student_updated_at')
    .single();

  if (error) {
    console.error('Error upserting siswa_profil:', error);
    return {
      ok: false,
      error: isMissingColumnOrTableError(error)
        ? 'Tabel siswa_profil belum dibuat di database. Jalankan SQL database/profile_photos_schema.sql.'
        : error.message || 'Gagal menyimpan profil siswa.',
    };
  }

  return {
    ok: true,
    profile: {
      nisn: data.nisn,
      fotoUrl: data.foto_url || null,
      fotoPath: data.foto_path || null,
      fotoSource: data.foto_source || 'guru',
      fotoLocked: Boolean(data.foto_locked),
      studentUpdatedAt: data.student_updated_at || null,
    },
  };
}

export async function setSiswaPhotoLock({ nisn, locked, updatedBy = '' }) {
  if (!supabase || !nisn) return { ok: false, error: 'Data tidak valid.' };

  const cleanNisn = String(nisn).trim();
  const nowIso = new Date().toISOString();

  const { data: existing, error: findErr } = await supabase
    .from('siswa_profil')
    .select('nisn, foto_url, foto_path, foto_source, foto_locked, student_updated_at')
    .eq('nisn', cleanNisn)
    .maybeSingle();

  if (findErr) {
    return {
      ok: false,
      error: isMissingColumnOrTableError(findErr)
        ? 'Tabel siswa_profil belum dibuat di database.'
        : findErr.message,
    };
  }

  if (existing) {
    const { data: updated, error: upErr } = await supabase
      .from('siswa_profil')
      .update({
        foto_locked: Boolean(locked),
        updated_by: String(updatedBy || '').slice(0, 100),
        updated_at: nowIso,
      })
      .eq('nisn', cleanNisn)
      .select('nisn, foto_url, foto_path, foto_source, foto_locked, student_updated_at')
      .single();

    if (upErr) return { ok: false, error: upErr.message };
    return {
      ok: true,
      profile: {
        nisn: updated.nisn,
        fotoUrl: updated.foto_url || null,
        fotoPath: updated.foto_path || null,
        fotoSource: updated.foto_source || 'guru',
        fotoLocked: Boolean(updated.foto_locked),
        studentUpdatedAt: updated.student_updated_at || null,
      },
    };
  }

  return upsertSiswaProfile({
    nisn: cleanNisn,
    fotoUrl: null,
    fotoPath: null,
    fotoSource: 'guru',
    fotoLocked: Boolean(locked),
    updatedBy,
  });
}
