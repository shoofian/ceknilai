/**
 * Pembulatan nilai khusus untuk tampilan UI dan ekspor (angka bulat tanpa desimal),
 * sementara perhitungan & penyimpanan internal tetap dapat memakai angka desimal.
 */
export function roundScore(value) {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  const rounded = Math.round(num);
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function formatScore(value, fallback = "-") {
  const rounded = roundScore(value);
  return rounded === null ? fallback : String(rounded);
}

export function formatSignedScore(value, fallback = "-") {
  const rounded = roundScore(value);
  if (rounded === null) return fallback;
  return rounded > 0 ? `+${rounded}` : String(rounded);
}
