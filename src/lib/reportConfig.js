export const REPORT_CONFIG_KEYS = [
  'namaSekolah',
  'alamatSekolah',
  'telpSekolah',
  'kotaCetak',
  'namaKepsek',
  'nipKepsek',
  'nipGuru',
  'tanggalCetak',
];

const KEY_TO_STORAGE = {
  namaSekolah: 'rep_namaSekolah',
  alamatSekolah: 'rep_alamatSekolah',
  telpSekolah: 'rep_telpSekolah',
  kotaCetak: 'rep_kotaCetak',
  namaKepsek: 'rep_namaKepsek',
  nipKepsek: 'rep_nipKepsek',
  nipGuru: 'rep_nipGuru',
  tanggalCetak: 'rep_tanggalCetak',
};

export function sanitizeReportConfig(raw = {}) {
  if (!raw || typeof raw !== 'object') return {};
  const result = {};
  REPORT_CONFIG_KEYS.forEach((key) => {
    if (raw[key] !== undefined && raw[key] !== null) {
      result[key] = String(raw[key]).trim().slice(0, 200);
    }
  });
  return result;
}

export function hasAnyReportConfigValue(cfg) {
  if (!cfg || typeof cfg !== 'object') return false;
  return REPORT_CONFIG_KEYS.some((key) => {
    const val = cfg[key];
    return typeof val === 'string' ? val.trim().length > 0 : Boolean(val);
  });
}

export function readReportConfigFromLocalStorage() {
  if (typeof window === 'undefined') return {};
  const result = {};
  try {
    REPORT_CONFIG_KEYS.forEach((key) => {
      const val = window.localStorage.getItem(KEY_TO_STORAGE[key]);
      if (val !== null) {
        result[key] = val;
      }
    });
  } catch (e) {
    // Abaikan error akses localStorage pada mode private
  }
  return result;
}

export function writeReportConfigToLocalStorage(cfg) {
  if (typeof window === 'undefined' || !cfg || typeof cfg !== 'object') return;
  try {
    REPORT_CONFIG_KEYS.forEach((key) => {
      if (cfg[key] !== undefined && cfg[key] !== null) {
        window.localStorage.setItem(KEY_TO_STORAGE[key], String(cfg[key]));
      }
    });
  } catch (e) {
    // Abaikan error akses localStorage
  }
}
