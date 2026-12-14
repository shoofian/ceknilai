-- Migration: Presensi Harian Kelas (Delegasi Perwakilan Kelas + Auto-Create 06:00 WITA)
-- Jalankan SQL ini satu kali di Supabase SQL Editor.

CREATE TABLE IF NOT EXISTS public.walikelas_presensi_config (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sekolah_id text NOT NULL,
  tingkatan integer NOT NULL,
  rombel_nama text NOT NULL,
  wali_username text NOT NULL,
  access_code text UNIQUE NOT NULL,
  pin_hash text,
  pin_version integer NOT NULL DEFAULT 1,
  is_enabled boolean NOT NULL DEFAULT true,
  active_days jsonb NOT NULL DEFAULT '[1,2,3,4,5]'::jsonb,
  auto_create_hour integer NOT NULL DEFAULT 6,
  reminder_hour integer NOT NULL DEFAULT 8,
  reminder_minute integer NOT NULL DEFAULT 30,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sekolah_id, tingkatan, rombel_nama)
);

CREATE INDEX IF NOT EXISTS idx_walikelas_presensi_config_code
  ON public.walikelas_presensi_config (access_code);

CREATE TABLE IF NOT EXISTS public.presensi_harian_kelas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sekolah_id text NOT NULL,
  tingkatan integer NOT NULL,
  rombel_nama text NOT NULL,
  tanggal date NOT NULL,
  tahun_ajaran text,
  semester text,
  entries jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_submitted boolean NOT NULL DEFAULT false,
  auto_created boolean NOT NULL DEFAULT false,
  submitted_by text,
  submitted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sekolah_id, tingkatan, rombel_nama, tanggal)
);

CREATE INDEX IF NOT EXISTS idx_presensi_harian_kelas_lookup
  ON public.presensi_harian_kelas (sekolah_id, tingkatan, rombel_nama, tanggal DESC);

-- Refresh PostgREST schema cache immediately
NOTIFY pgrst, 'reload schema';
