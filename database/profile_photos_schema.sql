-- ========================================================
-- SKEMA FOTO PROFIL GURU & SISWA (HYBRID TERKENDALI)
-- ========================================================

-- 1. Tambah kolom foto profil opsional pada tabel guru
ALTER TABLE guru ADD COLUMN IF NOT EXISTS foto_url TEXT;
ALTER TABLE guru ADD COLUMN IF NOT EXISTS foto_path TEXT;

-- 2. Tabel terpusat profil siswa berbasis NISN (1 foto berlaku untuk seluruh kelas/mapel)
CREATE TABLE IF NOT EXISTS siswa_profil (
  nisn VARCHAR(50) PRIMARY KEY,
  foto_url TEXT,
  foto_path TEXT,
  foto_source VARCHAR(20) DEFAULT 'guru' NOT NULL, -- 'guru' | 'siswa'
  foto_locked BOOLEAN DEFAULT FALSE NOT NULL,
  student_updated_at TIMESTAMP WITH TIME ZONE,
  updated_by VARCHAR(100),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_siswa_profil_updated ON siswa_profil(updated_at DESC);

-- 3. Bucket Supabase Storage publik untuk foto profil ringkas (maks 256 KB per file)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'avatars',
  'avatars',
  true,
  262144,
  ARRAY['image/webp', 'image/jpeg', 'image/png']
)
ON CONFLICT (id) DO NOTHING;
