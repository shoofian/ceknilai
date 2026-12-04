export function isShoofianAccount(userOrUsername) {
  const raw =
    typeof userOrUsername === "string"
      ? userOrUsername
      : userOrUsername?.username;
  return String(raw || "").trim().toLowerCase() === "shoofian";
}

export function maskStudentName(name, enabled = true) {
  if (!enabled) return name ?? "";
  const raw = String(name ?? "").trim();
  if (!raw) return name ?? "";

  return raw
    .split(/\s+/)
    .map((word) => {
      if (!word) return "";
      if (word.length <= 1) return `${word}*`;
      return `${word[0]}***`;
    })
    .join(" ");
}

export function maskStudentInitials(name, enabled = true) {
  const raw = String(name ?? "").trim();
  if (!raw) return "?";
  if (enabled) {
    return `${raw[0].toUpperCase()}*`;
  }
  const parts = raw.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function maskStudentNisn(nisn, enabled = true) {
  if (!enabled) return nisn ?? "";
  const raw = String(nisn ?? "").trim();
  if (!raw || raw === "-") return nisn ?? "";
  if (raw.length <= 3) return "•".repeat(raw.length);
  const bulletCount = Math.min(7, Math.max(4, raw.length - 3));
  return `${"•".repeat(bulletCount)}${raw.slice(-3)}`;
}

export function maskStudentDob(dob, enabled = true) {
  if (!enabled) return dob ?? "";
  const raw = String(dob ?? "").trim();
  if (!raw || raw === "-" || raw === "1900-01-01") return dob ?? "";
  return "••/••/••••";
}
