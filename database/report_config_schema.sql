-- Sinkronisasi pengaturan cetak & kop surat guru lintas perangkat
ALTER TABLE guru ADD COLUMN IF NOT EXISTS report_config jsonb DEFAULT '{}'::jsonb;
