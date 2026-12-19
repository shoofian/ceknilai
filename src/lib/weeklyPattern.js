export const SCHOOL_DAYS = [
  { id: 1, short: "Sen", full: "Senin" },
  { id: 2, short: "Sel", full: "Selasa" },
  { id: 3, short: "Rab", full: "Rabu" },
  { id: 4, short: "Kam", full: "Kamis" },
  { id: 5, short: "Jum", full: "Jumat" },
  { id: 6, short: "Sab", full: "Sabtu" },
];

export const DAY_NAMES_ID = [
  "Minggu",
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
];

const BULAN_PENDEK_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

export function getLocalIsoDate(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseIsoLocalDate(iso) {
  if (!iso || typeof iso !== "string") return null;
  const match = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const dt = new Date(y, m - 1, d);
  if (
    dt.getFullYear() !== y ||
    dt.getMonth() !== m - 1 ||
    dt.getDate() !== d
  ) {
    return null;
  }
  dt.setHours(0, 0, 0, 0);
  return dt;
}

export function formatIndonesianFullDate(date = new Date()) {
  return `${DAY_NAMES_ID[date.getDay()]}, ${date.getDate()} ${BULAN_PENDEK_ID[date.getMonth()]} ${date.getFullYear()}`;
}

export function getTimeBucket(hour) {
  if (hour < 12) return "Pagi";
  if (hour < 16) return "Siang";
  if (hour < 19) return "Sore";
  return "Malam";
}

export function normalizeDayList(raw) {
  if (!Array.isArray(raw)) return [];
  const valid = new Set();
  for (const item of raw) {
    const n = Number(item);
    if (Number.isInteger(n) && n >= 1 && n <= 6) {
      valid.add(n);
    }
  }
  return Array.from(valid).sort((a, b) => a - b);
}

function getDiffDays(earlierDate, laterMidnight) {
  const a = new Date(
    earlierDate.getFullYear(),
    earlierDate.getMonth(),
    earlierDate.getDate()
  );
  return Math.round((laterMidnight.getTime() - a.getTime()) / 86400000);
}

function getMeetingAttendanceBrief(siswaList, pertemuanId) {
  const list = Array.isArray(siswaList) ? siswaList : [];
  const totalSiswa = list.length;
  let filledCount = 0;
  let hadirCount = 0;
  let absentCount = 0;

  for (const s of list) {
    const raw = s?.nilai?.[`_presensi_${pertemuanId}`];
    if (raw === undefined || raw === null || raw === "") continue;
    const status = String(raw).trim().toUpperCase();
    if (!status) continue;
    filledCount += 1;
    if (status === "H") {
      hadirCount += 1;
    } else if (["S", "I", "A", "D"].includes(status)) {
      absentCount += 1;
    }
  }

  return { totalSiswa, filledCount, hadirCount, absentCount };
}

function getLastMateri(pertemuanList) {
  if (!Array.isArray(pertemuanList) || pertemuanList.length === 0) return "";
  const sorted = [...pertemuanList].sort((a, b) => {
    const da = String(a?.tanggal || "");
    const db = String(b?.tanggal || "");
    if (da !== db) return db.localeCompare(da);
    return String(b?.id || "").localeCompare(String(a?.id || ""));
  });
  for (const p of sorted) {
    const m = String(p?.materi || "").trim();
    if (m) return m;
  }
  return "";
}

export function detectClassSchedulePatterns(kelas, now = new Date()) {
  const fixedDays = normalizeDayList(kelas?.skemaPenilaian?.jadwalHari);
  const hiddenDays = normalizeDayList(kelas?.skemaPenilaian?.jadwalHiddenDays);
  const detectedDaysMap = {};

  const todayMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  );

  const pertemuanList = Array.isArray(kelas?.skemaPenilaian?.pertemuan)
    ? kelas.skemaPenilaian.pertemuan
    : [];

  const seenDates = new Set();
  const statsByDay = {};

  for (const p of pertemuanList) {
    const rawDate = String(p?.tanggal || "").trim().slice(0, 10);
    if (!rawDate || seenDates.has(rawDate)) continue;
    const dt = parseIsoLocalDate(rawDate);
    if (!dt) continue;

    const diffDays = getDiffDays(dt, todayMidnight);
    if (diffDays < 0 || diffDays > 56) continue;

    const dow = dt.getDay();
    if (dow < 1 || dow > 6) continue;

    seenDates.add(rawDate);

    const weight = diffDays <= 14 ? 1.6 : diffDays <= 28 ? 1.2 : 0.7;
    if (!statsByDay[dow]) {
      statsByDay[dow] = {
        weightedScore: 0,
        occurrences: 0,
        recentOccurrences: 0,
      };
    }
    statsByDay[dow].weightedScore += weight;
    statsByDay[dow].occurrences += 1;
    if (diffDays <= 28) {
      statsByDay[dow].recentOccurrences += 1;
    }
  }

  for (const [dowStr, st] of Object.entries(statsByDay)) {
    const d = Number(dowStr);
    if (fixedDays.includes(d) || hiddenDays.includes(d)) continue;
    if (st.occurrences >= 2 && (st.weightedScore >= 1.8 || st.recentOccurrences >= 2)) {
      const dayName = DAY_NAMES_ID[d];
      const reason =
        st.recentOccurrences >= 2
          ? `Pola otomatis: rutin diajar tiap ${dayName} (${st.recentOccurrences}× dalam 4 minggu terakhir)`
          : `Pola otomatis: sering diajar tiap ${dayName} (${st.occurrences}× dalam 8 minggu terakhir)`;
      detectedDaysMap[d] = {
        occurrences: st.occurrences,
        recentOccurrences: st.recentOccurrences,
        weightedScore: Math.round(st.weightedScore * 100) / 100,
        reason,
      };
    }
  }

  return { fixedDays, hiddenDays, detectedDaysMap };
}

function categorizeActivityLog(aksi) {
  const clean = String(aksi || "").trim().toUpperCase();
  if (clean === "EDIT_NILAI_PRESENSI") {
    return {
      key: "nilai_presensi",
      label: "memperbarui nilai & presensi",
      actionPath: "/guru/kelas",
      actionLabel: "📚 Buka Daftar Kelas",
      minOccurrences: 2,
    };
  }
  if (clean === "EDIT_KELAS" || clean === "TAMBAH_KOLOM") {
    return {
      key: "kelola_kelas",
      label: "mengatur kelas & komponen",
      actionPath: "/guru/kelas",
      actionLabel: "📚 Kelola Kelas",
      minOccurrences: 3,
    };
  }
  return null;
}

export function detectWeeklyLogHabits(activityLogs = [], now = new Date()) {
  const habitsByDay = {};
  if (!Array.isArray(activityLogs) || activityLogs.length === 0) {
    return habitsByDay;
  }

  const todayMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  );

  const seenSessions = new Set();
  const buckets = new Map();

  for (const log of activityLogs) {
    const category = categorizeActivityLog(log?.aksi);
    if (!category || !log?.timestamp) continue;
    const dt = new Date(log.timestamp);
    if (Number.isNaN(dt.getTime())) continue;

    const diffDays = getDiffDays(dt, todayMidnight);
    if (diffDays < 0 || diffDays > 56) continue;

    const dow = dt.getDay();
    if (dow < 1 || dow > 6) continue;

    const dateKey = getLocalIsoDate(dt);
    const timeBucket = getTimeBucket(dt.getHours());
    const sessionKey = `${dateKey}|${category.key}|${timeBucket}`;
    if (seenSessions.has(sessionKey)) continue;
    seenSessions.add(sessionKey);

    const groupKey = `${dow}|${category.key}|${timeBucket}`;
    const existing = buckets.get(groupKey) || {
      dow,
      category,
      timeBucket,
      occurrences: 0,
      weightedScore: 0,
    };
    const weight = diffDays <= 14 ? 1.5 : diffDays <= 28 ? 1.15 : 0.75;
    existing.occurrences += 1;
    existing.weightedScore += weight;
    buckets.set(groupKey, existing);
  }

  for (const entry of buckets.values()) {
    if (entry.occurrences < entry.category.minOccurrences) continue;
    const dayName = DAY_NAMES_ID[entry.dow];
    const reason = `Biasanya setiap ${dayName} ${entry.timeBucket} Anda rutin ${entry.category.label} (${entry.occurrences}× dalam 8 minggu terakhir).`;
    const candidate = {
      key: entry.category.key,
      label: entry.category.label,
      actionPath: entry.category.actionPath,
      actionLabel: entry.category.actionLabel,
      timeBucket: entry.timeBucket,
      occurrences: entry.occurrences,
      weightedScore: Math.round(entry.weightedScore * 100) / 100,
      reason,
    };
    const prev = habitsByDay[entry.dow];
    if (!prev || candidate.weightedScore > prev.weightedScore) {
      habitsByDay[entry.dow] = candidate;
    }
  }

  return habitsByDay;
}

function collectPartialGradeNudges(activeClasses = []) {
  const candidates = [];
  for (const kelas of activeClasses) {
    if (!kelas || kelas.archived) continue;
    const siswaList = Array.isArray(kelas.siswa) ? kelas.siswa : [];
    const total = siswaList.length;
    if (total < 4) continue;

    const kolomList = Array.isArray(kelas.kolomNilai) ? kelas.kolomNilai : [];
    for (const col of kolomList) {
      if (!col || col.isPresensi) continue;
      if (col.isGroup && Array.isArray(col.subKolom) && col.subKolom.length > 0) {
        for (const sub of col.subKolom) {
          let filledCount = 0;
          for (const s of siswaList) {
            const val = s?.nilai?.[sub.id];
            if (val !== undefined && val !== null && val !== "") {
              filledCount += 1;
            }
          }
          const missingCount = total - filledCount;
          if (filledCount / total >= 0.5 && missingCount >= 1 && missingCount <= 8) {
            const colLabel = `${col.nama} - ${sub.nama}`;
            candidates.push({
              id: `nilai-${kelas.id}-${sub.id}`,
              type: "partial_grade",
              icon: "📝",
              title: `${colLabel} di ${kelas.nama} tinggal ${missingCount} siswa lagi`,
              desc: `${filledCount} dari ${total} siswa sudah terisi nilainya.`,
              reason: "Disarankan karena kolom ini hampir selesai — tinggal sedikit lagi tuntas.",
              kelasId: kelas.id,
              missingCount,
              href: `/guru/kelas/${kelas.id}`,
              actionLabel: "📝 Lengkapi Nilai",
            });
          }
        }
      } else {
        let filledCount = 0;
        for (const s of siswaList) {
          const val = s?.nilai?.[col.id];
          if (val !== undefined && val !== null && val !== "") {
            filledCount += 1;
          }
        }
        const missingCount = total - filledCount;
        if (filledCount / total >= 0.5 && missingCount >= 1 && missingCount <= 8) {
          candidates.push({
            id: `nilai-${kelas.id}-${col.id}`,
            type: "partial_grade",
            icon: "📝",
            title: `${col.nama} di ${kelas.nama} tinggal ${missingCount} siswa lagi`,
            desc: `${filledCount} dari ${total} siswa sudah terisi nilainya.`,
            reason: "Disarankan karena kolom ini hampir selesai — tinggal sedikit lagi tuntas.",
            kelasId: kelas.id,
            missingCount,
            href: `/guru/kelas/${kelas.id}`,
            actionLabel: "📝 Lengkapi Nilai",
          });
        }
      }
    }
  }

  candidates.sort((a, b) => a.missingCount - b.missingCount);
  return candidates;
}

export function buildWeeklyRoutineSummary(
  activeClasses = [],
  activityLogs = [],
  now = new Date(),
  selectedDayOverride = null
) {
  const safeClasses = Array.isArray(activeClasses)
    ? activeClasses.filter((k) => k && !k.archived)
    : [];

  const todayIso = getLocalIsoDate(now);
  const todayDay = now.getDay();
  const isSunday = todayDay === 0;
  const overrideNum = Number(selectedDayOverride);
  const hasValidOverride =
    Number.isInteger(overrideNum) && overrideNum >= 1 && overrideNum <= 6;
  const effectiveDay = hasValidOverride ? overrideNum : isSunday ? 1 : todayDay;
  const isViewingToday = !isSunday && effectiveDay === todayDay;

  const todayMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  );

  const weekCounts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  const dayClasses = [];
  let hasAnyScheduleOrPattern = false;

  const unmarkedJournalNudges = [];

  for (const kelas of safeClasses) {
    const { fixedDays, detectedDaysMap } = detectClassSchedulePatterns(
      kelas,
      now
    );
    const pertemuanList = Array.isArray(kelas?.skemaPenilaian?.pertemuan)
      ? kelas.skemaPenilaian.pertemuan
      : [];

    for (const day of SCHOOL_DAYS) {
      const isF = fixedDays.includes(day.id);
      const isD = Boolean(detectedDaysMap[day.id]);
      if (isF || isD) {
        weekCounts[day.id] += 1;
        hasAnyScheduleOrPattern = true;
      }
    }

    const isFixed = fixedDays.includes(effectiveDay);
    const detectedInfo = detectedDaysMap[effectiveDay] || null;
    const isAutoDetected = !isFixed && Boolean(detectedInfo);

    if (isFixed || isAutoDetected) {
      const todayPertemuan = isViewingToday
        ? pertemuanList.find(
            (p) => String(p?.tanggal || "").trim().slice(0, 10) === todayIso
          ) || null
        : null;

      const attendanceSummary = todayPertemuan
        ? getMeetingAttendanceBrief(kelas.siswa, todayPertemuan.id)
        : null;

      dayClasses.push({
        kelas,
        isFixed,
        isAutoDetected,
        confidenceScore: isFixed ? 100 : detectedInfo?.weightedScore || 0,
        reason: isFixed
          ? `Jadwal tetap hari ${DAY_NAMES_ID[effectiveDay]}`
          : detectedInfo.reason,
        lastMateri: getLastMateri(pertemuanList),
        todayPertemuan,
        attendanceSummary,
        statusJurnal: todayPertemuan?.statusJurnal || "",
      });
    }

    // Collect unmarked recent journal nudges (last 7 days up to today)
    for (const p of pertemuanList) {
      if (p?.statusJurnal) continue;
      const pDateStr = String(p?.tanggal || "").trim().slice(0, 10);
      const dt = parseIsoLocalDate(pDateStr);
      if (!dt) continue;
      const diffDays = getDiffDays(dt, todayMidnight);
      if (diffDays < 0 || diffDays > 7) continue;

      const att = getMeetingAttendanceBrief(kelas.siswa, p.id);
      if (att.filledCount > 0 || diffDays > 0) {
        unmarkedJournalNudges.push({
          id: `jurnal-${kelas.id}-${p.id}`,
          type: "unmarked_jurnal",
          icon: "📖",
          title: `Jurnal ${kelas.nama} belum ditandai`,
          desc: `Pertemuan ${p.nama} (${pDateStr}) belum dicatat status keterlaksanaannya.`,
          reason:
            att.filledCount > 0
              ? `Absensi sudah terisi (${att.hadirCount} hadir), tinggal 1 klik Terlaksana.`
              : "Pertemuan minggu ini masih menunggu catatan jurnal.",
          kelasId: kelas.id,
          pertemuanId: p.id,
          diffDays,
          href: `/guru/kelas/${kelas.id}?action=jurnal`,
          actionLabel: "📖 Buka Jurnal",
        });
      }
    }
  }

  dayClasses.sort((a, b) => {
    if (a.isFixed !== b.isFixed) return a.isFixed ? -1 : 1;
    if (b.confidenceScore !== a.confidenceScore) {
      return b.confidenceScore - a.confidenceScore;
    }
    return String(a.kelas.nama || "").localeCompare(
      String(b.kelas.nama || ""),
      "id"
    );
  });

  unmarkedJournalNudges.sort((a, b) => a.diffDays - b.diffDays);

  const partialGradeNudges = collectPartialGradeNudges(safeClasses);
  const habitsByDay = detectWeeklyLogHabits(activityLogs, now);
  const todayHabit = !isSunday ? habitsByDay[todayDay] || null : null;

  const weeklyNudges = [];
  for (const n of unmarkedJournalNudges) {
    if (weeklyNudges.length >= 2) break;
    weeklyNudges.push(n);
  }
  for (const n of partialGradeNudges) {
    if (weeklyNudges.length >= 3) break;
    weeklyNudges.push(n);
  }
  if (todayHabit && weeklyNudges.length < 3) {
    weeklyNudges.push({
      id: `habit-${todayDay}-${todayHabit.key}`,
      type: "weekly_habit",
      icon: "✨",
      title: `Rutinitas ${DAY_NAMES_ID[todayDay]} ${todayHabit.timeBucket}`,
      desc: todayHabit.reason,
      reason: "Dikenali otomatis dari riwayat aktivitas Anda di CekNilai.",
      href: todayHabit.actionPath,
      actionLabel: todayHabit.actionLabel,
    });
  } else if (weeklyNudges.length < 3) {
    for (const n of unmarkedJournalNudges.slice(2)) {
      if (weeklyNudges.length >= 3) break;
      weeklyNudges.push(n);
    }
  }

  return {
    todayIso,
    todayDay,
    isSunday,
    effectiveDay,
    isViewingToday,
    weekCounts,
    dayClasses,
    weeklyNudges: weeklyNudges.slice(0, 3),
    hasAnyScheduleOrPattern,
  };
}
