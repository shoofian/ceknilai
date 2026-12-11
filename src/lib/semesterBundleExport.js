import * as XLSX from "xlsx";
import { computeAllClassesOverview } from "@/lib/kelasOverview";
import { getColPureScore } from "@/lib/normalisasi";
import { getStudentBonusFinalPoints, getStudentTotalStarsCount } from "@/lib/bonusStars";
import { roundScore } from "@/lib/gradeFormat";

function compareIdStrings(a, b) {
  return String(a || "").localeCompare(String(b || ""), "id", {
    numeric: true,
    sensitivity: "base",
  });
}

/**
 * Generate and download a multi-sheet Excel workbook bundling class summaries,
 * student final grades, remedial/incomplete watchlists, and attendance recaps.
 */
export function exportSemesterExcelBundle(classesList = [], options = {}) {
  const { fileNamePrefix = "Paket_Akhir_Semester_CekNilai" } = options;
  const activeList = [...(classesList || [])]
    .filter(Boolean)
    .sort((a, b) => {
      const clsCmp = compareIdStrings(a.nama, b.nama);
      if (clsCmp !== 0) return clsCmp;
      return compareIdStrings(a.mataPelajaran, b.mataPelajaran);
    });
  if (activeList.length === 0) return false;

  const overview = computeAllClassesOverview(activeList, { includeArchived: true });

  const summaryRows = (overview.classSummaries || []).map((c, idx) => ({
    No: idx + 1,
    "Nama Kelas": c.nama,
    "Mata Pelajaran": c.mataPelajaran,
    "Tahun Ajaran": c.tahunAjaran,
    Semester: c.semester,
    "Jumlah Siswa": c.studentCount,
    "Jumlah Komponen": c.componentCount,
    "Kelengkapan Nilai (%)": `${c.fillRate}%`,
    KKM: c.kkm,
    "Rata-rata Kelas": c.avgScore ?? "-",
    "Ketuntasan (%)": c.passRate !== null ? `${c.passRate}%` : "-",
    "Siswa < KKM": c.belowKkmCount,
    "Kehadiran (%)": c.attendanceRate !== null ? `${c.attendanceRate}%` : "-",
    "Status Publikasi": c.isPublished ? "Publik" : "Privat",
  }));

  const gradeRows = [];
  const remedialRows = [];
  const attendanceRows = [];

  activeList.forEach((kelas) => {
    const siswaList = [...(Array.isArray(kelas.siswa) ? kelas.siswa : [])].sort((a, b) => {
      const nameCmp = compareIdStrings(a?.nama, b?.nama);
      if (nameCmp !== 0) return nameCmp;
      return compareIdStrings(a?.nisn, b?.nisn);
    });
    const kolomList = Array.isArray(kelas.kolomNilai) ? kelas.kolomNilai : [];
    const skema = kelas.skemaPenilaian || {};
    const pertemuanList = Array.isArray(skema.pertemuan) ? skema.pertemuan : [];
    const statusDianggapHadir = skema?.presensi?.statusHitung || ["H"];
    const hasExplicitKkm =
      skema.kkm !== undefined && skema.kkm !== null && skema.kkm !== "" && !isNaN(Number(skema.kkm));
    const kkmVal = hasExplicitKkm ? Number(skema.kkm) : 75;
    const maxCap = Number(skema.maxCap) || 100;
    const thresholdA = skema.A !== undefined && skema.A !== "" ? Number(skema.A) : 85;
    const thresholdB = skema.B !== undefined && skema.B !== "" ? Number(skema.B) : 75;
    const thresholdC = skema.C !== undefined && skema.C !== "" ? Number(skema.C) : 65;

    siswaList.forEach((student) => {
      let weightedSum = 0;
      let anyFilled = 0;
      let allFilled = 0;
      const missingComponents = [];

      kolomList.forEach((col) => {
        const { score, isFilled, isAllFilled } = getColPureScore(student, col, skema);
        if (isFilled && score !== null && !isNaN(score)) {
          const weight = Number(col.bobot) || 0;
          weightedSum += score * (weight / 100);
          anyFilled++;
          if (isAllFilled) {
            allFilled++;
          } else {
            missingComponents.push(`${col.nama} (sebagian)`);
          }
        } else {
          missingComponents.push(col.nama);
        }
      });

      let finalScore = null;
      let predikat = "-";
      let statusLulus = "Belum Dinilai";
      const starsCount = getStudentTotalStarsCount(student?.nilai);
      const katrolVal = Number(student?.nilai?._katrol) || 0;
      const normVal = Number(student?.nilai?._norm) || 0;
      const totalBonus = getStudentBonusFinalPoints(student?.nilai, skema);

      if (anyFilled > 0 || katrolVal !== 0 || normVal !== 0 || totalBonus !== 0) {
        // Gunakan akumulasi terbobot langsung agar 100% sama dengan Nilai Akhir di Buku Nilai
        finalScore = roundScore(
          Math.min(maxCap, Math.max(0, weightedSum + katrolVal + normVal + totalBonus))
        );
        if (finalScore >= thresholdA) predikat = skema.statusA || "A";
        else if (finalScore >= thresholdB) predikat = skema.statusB || "B";
        else if (finalScore >= thresholdC) predikat = skema.statusC || "C";
        else predikat = skema.statusD || "D";
        statusLulus = finalScore >= kkmVal ? "Tuntas" : "Belum Tuntas";
      }

      const nisnText = String(student?.nisn ?? "");
      const namaText = String(student?.nama ?? "");

      gradeRows.push({
        Kelas: kelas.nama,
        "Mata Pelajaran": kelas.mataPelajaran || "-",
        NISN: nisnText,
        "Nama Siswa": namaText,
        "Nilai Akhir": finalScore !== null ? finalScore : "-",
        Predikat: predikat,
        KKM: kkmVal,
        Status: statusLulus,
        "Kelengkapan Komponen": `${allFilled}/${kolomList.length}`,
        "Bintang Bonus": starsCount,
        "Katrol / Norm": roundScore(katrolVal + normVal) ?? 0,
      });

      if ((finalScore !== null && finalScore < kkmVal) || missingComponents.length > 0) {
        remedialRows.push({
          Kelas: kelas.nama,
          "Mata Pelajaran": kelas.mataPelajaran || "-",
          NISN: nisnText,
          "Nama Siswa": namaText,
          "Nilai Akhir": finalScore !== null ? finalScore : "-",
          KKM: kkmVal,
          Kendala:
            finalScore !== null && finalScore < kkmVal && missingComponents.length > 0
              ? `Di bawah KKM & ${missingComponents.length} komponen kosong`
              : finalScore !== null && finalScore < kkmVal
                ? "Nilai Akhir di bawah KKM"
                : `${missingComponents.length} komponen belum terisi`,
          "Komponen Kosong": missingComponents.join(", ") || "-",
        });
      }

      if (pertemuanList.length > 0) {
        let H = 0;
        let I = 0;
        let S = 0;
        let A = 0;
        let D = 0;
        let filledAtt = 0;
        let presentCount = 0;

        pertemuanList.forEach((p) => {
          const val = student?.nilai?.[`_presensi_${p.id}`];
          if (val) {
            filledAtt++;
            if (val === "H") H++;
            else if (val === "I") I++;
            else if (val === "S") S++;
            else if (val === "A") A++;
            else if (val === "D") D++;
            if (statusDianggapHadir.includes(val)) presentCount++;
          }
        });

        attendanceRows.push({
          Kelas: kelas.nama,
          "Mata Pelajaran": kelas.mataPelajaran || "-",
          NISN: nisnText,
          "Nama Siswa": namaText,
          "Total Pertemuan": pertemuanList.length,
          Hadir: H,
          Izin: I,
          Sakit: S,
          Alpha: A,
          Dispen: D,
          "Kehadiran (%)": filledAtt > 0 ? `${Math.round((presentCount / filledAtt) * 100)}%` : "-",
        });
      }
    });
  });

  const wb = XLSX.utils.book_new();
  const wsSummary = XLSX.utils.json_to_sheet(
    summaryRows.length > 0 ? summaryRows : [{ Info: "Tidak ada data kelas" }]
  );
  wsSummary["!cols"] = [
    { wch: 5 }, { wch: 18 }, { wch: 22 }, { wch: 14 }, { wch: 10 },
    { wch: 13 }, { wch: 16 }, { wch: 20 }, { wch: 8 }, { wch: 15 },
    { wch: 15 }, { wch: 13 }, { wch: 14 }, { wch: 16 },
  ];
  XLSX.utils.book_append_sheet(wb, wsSummary, "Ringkasan Kelas");

  const wsGrades = XLSX.utils.json_to_sheet(
    gradeRows.length > 0 ? gradeRows : [{ Info: "Tidak ada data nilai siswa" }]
  );
  wsGrades["!cols"] = [
    { wch: 16 }, { wch: 22 }, { wch: 16 }, { wch: 30 }, { wch: 12 },
    { wch: 10 }, { wch: 8 }, { wch: 14 }, { wch: 20 }, { wch: 14 }, { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, wsGrades, "Rekap Nilai Siswa");

  const wsRemedial = XLSX.utils.json_to_sheet(
    remedialRows.length > 0 ? remedialRows : [{ Info: "Seluruh siswa tuntas dan komponen lengkap" }]
  );
  wsRemedial["!cols"] = [
    { wch: 16 }, { wch: 22 }, { wch: 16 }, { wch: 30 }, { wch: 12 },
    { wch: 8 }, { wch: 32 }, { wch: 36 },
  ];
  XLSX.utils.book_append_sheet(wb, wsRemedial, "Daftar Remedial");

  const wsAttendance = XLSX.utils.json_to_sheet(
    attendanceRows.length > 0 ? attendanceRows : [{ Info: "Belum ada data pertemuan presensi" }]
  );
  wsAttendance["!cols"] = [
    { wch: 16 }, { wch: 22 }, { wch: 16 }, { wch: 30 }, { wch: 16 },
    { wch: 8 }, { wch: 8 }, { wch: 8 }, { wch: 8 }, { wch: 8 }, { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, wsAttendance, "Rekap Presensi");

  const dateSuffix = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `${fileNamePrefix}_${dateSuffix}.xlsx`);
  return true;
}
