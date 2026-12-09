function pickVariant(variants, seedStr = "") {
  const seed = String(seedStr || "")
    .split("")
    .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return variants[seed % variants.length];
}

function getFirstName(fullName = "") {
  const clean = String(fullName || "").trim();
  if (!clean) return "Ananda";
  return clean.split(/\s+/)[0];
}

/**
 * Menghasilkan draf catatan guru mapel yang hangat, faktual, dan bervariasi
 * berdasarkan nilai akhir, komponen menonjol/kosong, remedial, bintang, dan presensi.
 */
export function generateClassStudentNarrative({
  student,
  kelas,
  finalScore = null,
  attendancePct = null,
  starCount = 0,
  getColScore = null,
}) {
  if (!student || !kelas) return "";

  const name = getFirstName(student.nama);
  const fullName = String(student.nama || "Ananda").trim();
  const mapel = kelas.mataPelajaran || "mata pelajaran ini";
  const skema = kelas.skemaPenilaian || {};
  const kkm = Number(skema.kkm ?? 75);
  const aThreshold = Number(skema.A ?? 85);

  let topCol = null;
  let lowCol = null;
  let missingCount = 0;
  let remedialCount = 0;

  (kelas.kolomNilai || []).forEach((col) => {
    if (col.isPresensi) return;
    let scoreNum = null;
    let isFilled = false;

    if (getColScore) {
      const res = getColScore(student, col, null);
      isFilled = res.isFilled;
      scoreNum = isFilled ? Number(res.score) : null;
    } else {
      const raw = student.nilai?.[col.id];
      isFilled = raw !== undefined && raw !== null && raw !== "";
      scoreNum = isFilled ? Number(raw) : null;
    }

    if (col.isGroup && Array.isArray(col.subKolom)) {
      col.subKolom.forEach((sub) => {
        const subRaw = student.nilai?.[sub.id];
        if (subRaw === undefined || subRaw === null || subRaw === "") missingCount++;
        if (student.nilai?.[`${sub.id}_remedial`]) remedialCount++;
      });
    } else {
      if (!isFilled) missingCount++;
      if (student.nilai?.[`${col.id}_remedial`]) remedialCount++;
    }

    if (isFilled && Number.isFinite(scoreNum)) {
      if (!topCol || scoreNum > topCol.score) topCol = { nama: col.nama, score: scoreNum };
      if (!lowCol || scoreNum < lowCol.score) lowCol = { nama: col.nama, score: scoreNum };
    }
  });

  const parts = [];
  const score = Number(finalScore);
  const hasScore = Number.isFinite(score);

  if (hasScore && score >= aThreshold) {
    parts.push(
      pickVariant(
        [
          `${fullName} menunjukkan capaian yang sangat baik pada ${mapel}${topCol ? `, terutama pada ${topCol.nama}` : ""}.`,
          `Selamat kepada ${name} atas performa belajar yang konsisten dan unggul di ${mapel}${topCol ? ` (menonjol di ${topCol.nama})` : ""}.`,
        ],
        student.nisn
      )
    );
  } else if (hasScore && score >= kkm) {
    parts.push(
      pickVariant(
        [
          `${name} telah mencapai ketuntasan belajar di ${mapel}${topCol ? ` dengan kekuatan yang baik pada ${topCol.nama}` : ""}.`,
          `Perkembangan ${name} pada ${mapel} sudah tuntas sesuai KKM${topCol ? `, khususnya pada aspek ${topCol.nama}` : ""}.`,
        ],
        student.nisn
      )
    );
  } else if (hasScore) {
    parts.push(
      pickVariant(
        [
          `${fullName} perlu pendampingan lebih lanjut pada ${mapel}${lowCol ? `, terutama untuk memperkuat pemahaman di ${lowCol.nama}` : ""}.`,
          `Ananda ${name} masih berproses mencapai ketuntasan ${mapel}${lowCol ? `; disarankan berlatih kembali materi ${lowCol.nama}` : ""}.`,
        ],
        student.nisn
      )
    );
  } else {
    parts.push(`${fullName} terus didorong untuk aktif mengikuti evaluasi pada ${mapel}.`);
  }

  if (missingCount > 0) {
    parts.push(
      `Mohon segera melengkapi ${missingCount} komponen penilaian yang masih kosong agar hasil akhir optimal.`
    );
  } else if (remedialCount > 0) {
    parts.push(
      `Apresiasi atas kesungguhan ${name} dalam mengikuti perbaikan/pengayaan pada ${remedialCount} komponen.`
    );
  }

  if (starCount >= 3) {
    parts.push(`Keaktifan ${name} selama pembelajaran di kelas sangat baik dan patut dipertahankan.`);
  } else if (attendancePct !== null && attendancePct >= 95) {
    parts.push(`Kedisiplinan dan tingkat kehadiran (${attendancePct}%) sangat terjaga sepanjang semester.`);
  } else if (attendancePct !== null && attendancePct < 80) {
    parts.push(`Perlu menjaga konsistensi kehadiran (${attendancePct}%) agar tidak tertinggal materi kelas.`);
  }

  return parts.join(" ").trim();
}

/**
 * Menghasilkan draf catatan Wali Kelas lintas mata pelajaran secara faktual & personal.
 */
export function generateWaliKelasNarrative({
  student,
  mapelList = [],
  nilaiMapel = {},
  kkmByMapel = {},
}) {
  if (!student) return "";
  const fullName = String(student.nama || "Ananda").trim();
  const name = getFirstName(fullName);

  const scoredSubjects = [];
  let belowKkmSubjects = [];

  (mapelList || []).forEach((mp) => {
    const namaMapel = typeof mp === "string" ? mp : mp?.mataPelajaran;
    const kkm = Number((typeof mp === "object" ? mp?.kkm : kkmByMapel[namaMapel]) ?? 75);
    const val = nilaiMapel[namaMapel];
    if (val !== undefined && val !== null && !isNaN(Number(val))) {
      const num = Number(val);
      scoredSubjects.push({ nama: namaMapel, score: num, kkm });
      if (num < kkm) belowKkmSubjects.push({ nama: namaMapel, score: num });
    }
  });

  const sorted = [...scoredSubjects].sort((a, b) => b.score - a.score);
  const topSubject = sorted[0] || null;
  const avg =
    scoredSubjects.length > 0
      ? scoredSubjects.reduce((acc, item) => acc + item.score, 0) / scoredSubjects.length
      : null;

  const parts = [];

  if (avg !== null && belowKkmSubjects.length === 0 && avg >= 85) {
    parts.push(
      pickVariant(
        [
          `${fullName} menunjukkan prestasi akademik yang membanggakan di semester ini${topSubject ? `, terutama pada mata pelajaran ${topSubject.nama}` : ""}.`,
          `Perkembangan belajar ${name} sangat baik dengan ketuntasan menyeluruh di semua mata pelajaran${topSubject ? ` dan capaian unggul di ${topSubject.nama}` : ""}.`,
        ],
        student.nisn
      )
    );
  } else if (belowKkmSubjects.length === 0 && scoredSubjects.length > 0) {
    parts.push(
      pickVariant(
        [
          `${fullName} berhasil menuntaskan seluruh mata pelajaran pada semester ini dengan baik${topSubject ? `, dengan keunggulan pada ${topSubject.nama}` : ""}.`,
          `Secara umum ${name} belajar dengan stabil dan mampu memenuhi target ketuntasan belajar di kelas.`,
        ],
        student.nisn
      )
    );
  } else if (belowKkmSubjects.length > 0) {
    const focusNames = belowKkmSubjects
      .slice(0, 2)
      .map((s) => s.nama)
      .join(" dan ");
    parts.push(
      `${fullName} sudah berusaha mengikuti pembelajaran dengan baik, namun perlu pendampingan lebih intensif serta penguatan belajar pada mata pelajaran ${focusNames}.`
    );
  } else {
    parts.push(`${fullName} terus didampingi untuk menjaga semangat belajar dan kedisiplinan di sekolah.`);
  }

  parts.push(
    pickVariant(
      [
        `Pertahankan semangat belajar, kedisiplinan, dan sikap positif di semester mendatang.`,
        `Terus kembangkan potensi diri dan jangan ragu berdiskusi dengan guru bila mengalami kesulitan belajar.`,
      ],
      `${student.nisn}_closing`
    )
  );

  return parts.join(" ").trim();
}
