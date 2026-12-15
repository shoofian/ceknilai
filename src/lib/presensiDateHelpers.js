const SHORT_DAYS_ID = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const SHORT_MONTHS_ID = [
  "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
  "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
];

/**
 * Formats YYYY-MM-DD into a readable Indonesian date with weekday, e.g. "Selasa, 15 Des 2026".
 */
export function formatReadableDateId(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || "";
  const dt = new Date(`${isoDate}T08:00:00+08:00`);
  return dt.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/**
 * Checks whether a YYYY-MM-DD date falls on one of the configured active school weekdays.
 */
export function isSchoolDayDate(isoDate, activeDays = [1, 2, 3, 4, 5]) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return true;
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const weekday = dt.getUTCDay();
  const activeSet = new Set(Array.isArray(activeDays) ? activeDays : [1, 2, 3, 4, 5]);
  return activeSet.has(weekday);
}

/**
 * Builds a chronological strip of recent school days (today backwards) with weekday labels and submission status.
 * Non-school days (holidays/weekends) are omitted unless a session was explicitly submitted on that date.
 */
export function buildPresensiDayStrip(
  todayStr,
  sessions = [],
  activeDays = [1, 2, 3, 4, 5],
  count = 14
) {
  if (!todayStr || !/^\d{4}-\d{2}-\d{2}$/.test(todayStr)) return [];
  const sessionMap = new Map(sessions.map((s) => [String(s.tanggal), s]));
  const activeSet = new Set(Array.isArray(activeDays) ? activeDays : [1, 2, 3, 4, 5]);
  const [y, m, d] = todayStr.split("-").map(Number);
  const baseUtc = Date.UTC(y, m - 1, d);

  const items = [];
  const maxScanDays = Math.max(count * 3, 45);
  for (let offset = 0; offset < maxScanDays && items.length < count; offset++) {
    const dt = new Date(baseUtc - offset * 86400000);
    const iso = dt.toISOString().slice(0, 10);
    const weekday = dt.getUTCDay();
    const sess = sessionMap.get(iso) || null;
    const isSchoolDay = activeSet.has(weekday);
    const isSubmitted = Boolean(sess?.is_submitted);

    // Skip non-school days unless already submitted
    if (!isSchoolDay && !isSubmitted) continue;

    const dayNum = dt.getUTCDate();
    const monthShort = SHORT_MONTHS_ID[dt.getUTCMonth()] || "";
    const shortDay = SHORT_DAYS_ID[weekday] || "";

    let label = `${shortDay} ${dayNum}`;
    if (offset === 0) label = "Hari Ini";
    else if (offset === 1) label = "Kemarin";

    items.push({
      dateStr: iso,
      offset,
      shortDay,
      label,
      subLabel: `${shortDay}, ${dayNum} ${monthShort}`,
      fullDateLabel: formatReadableDateId(iso),
      isToday: offset === 0,
      isSchoolDay,
      isSubmitted,
      isMissing: isSchoolDay && !isSubmitted,
      submittedBy: sess?.submitted_by || null,
      submittedAt: sess?.submitted_at || null,
      session: sess,
    });
  }
  return items;
}

/**
 * Counts H/S/I/D/A statuses for a given session against the total student count.
 */
export function summarizeSessionEntries(session, totalStudents = 0) {
  const counts = { H: 0, S: 0, I: 0, D: 0, A: 0 };
  const entries = session?.entries || {};
  Object.values(entries).forEach((info) => {
    const st = String(info?.status || "H").toUpperCase();
    if (st === "S" || st === "I" || st === "D" || st === "A") {
      counts[st] += 1;
    }
  });
  const nonHadir = counts.S + counts.I + counts.D + counts.A;
  counts.H = Math.max(0, totalStudents - nonHadir);
  return counts;
}
