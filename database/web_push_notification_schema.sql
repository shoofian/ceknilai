-- ========================================================
-- SKEMA TABEL WEB PUSH NOTIFICATION & ANTREAN NOTIFIKASI
-- ========================================================

-- 1. Tabel Penyimpanan Langganan Push Siswa (Push Subscriptions)
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  nisn VARCHAR(50) NOT NULL,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_push_sub_nisn ON push_subscriptions(nisn);

-- 2. Tabel Antrean Notifikasi Nilai (Ringkasan Harian Pukul 07.00 WITA / 23.00 UTC)
CREATE TABLE IF NOT EXISTS antrean_notifikasi_nilai (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  nisn VARCHAR(50) NOT NULL,
  kelas_id VARCHAR(50) NOT NULL,
  nama_kelas TEXT,
  mata_pelajaran TEXT,
  nama_siswa TEXT,
  kolom_diubah JSONB DEFAULT '[]'::jsonb NOT NULL,
  kirim_pada TIMESTAMP WITH TIME ZONE NOT NULL,
  status VARCHAR(20) DEFAULT 'pending' NOT NULL, -- 'pending', 'processing', 'sent', 'failed', 'no_subscription'
  error_message TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_antrean_pending ON antrean_notifikasi_nilai(status, kirim_pada);
CREATE INDEX IF NOT EXISTS idx_antrean_nisn_kelas ON antrean_notifikasi_nilai(nisn, kelas_id, status);

-- Bersihkan potensi baris pending duplikat sebelum membuat unique index
DELETE FROM antrean_notifikasi_nilai a
USING antrean_notifikasi_nilai b
WHERE a.id > b.id
  AND a.nisn = b.nisn
  AND a.kelas_id = b.kelas_id
  AND a.status = 'pending'
  AND b.status = 'pending';

-- Pastikan maksimal 1 antrean pending per (nisn, kelas_id)
CREATE UNIQUE INDEX IF NOT EXISTS idx_antrean_unique_pending
  ON antrean_notifikasi_nilai(nisn, kelas_id)
  WHERE status = 'pending';
