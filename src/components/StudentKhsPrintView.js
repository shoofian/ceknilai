"use client";

import { Fragment } from "react";
import { getStudentTotalStarsCount, getStudentBonusFinalPoints } from "@/lib/bonusStars";
import { usePrivacyMask } from "@/components/PrivacyMaskContext";
import { roundScore, formatScore } from "@/lib/gradeFormat";

export default function StudentKhsPrintView({
  student,
  kelas,
  guruProfile,
  getStudentAttendancePercentage
}) {
  const { maskName, maskNisn } = usePrivacyMask();
  if (!student || !kelas) return null;

  const finalScore = roundScore(student.finalScore || 0) ?? 0;
  const skema = kelas.skemaPenilaian || { A: 85, B: 75, C: 65, D: 50, kkm: 75 };
  const totalStars = skema.enableBonusStars ? getStudentTotalStarsCount(student.nilai) : 0;
  const bonusPoints = getStudentBonusFinalPoints(student.nilai, skema);
  let predikat = "E";
  if (finalScore >= skema.A) predikat = skema.statusA || "A";
  else if (finalScore >= skema.B) predikat = skema.statusB || "B";
  else if (finalScore >= skema.C) predikat = skema.statusC || "C";
  else if (finalScore >= skema.D) predikat = skema.statusD || "D";

  const statusKelulusan = finalScore >= (skema.kkm || 75) ? "LULUS" : "TIDAK LULUS";

  const config = {
    namaSekolah: skema.laporanConfig?.namaSekolah || (typeof window !== "undefined" ? localStorage.getItem("rep_namaSekolah") : "") || "",
    alamatSekolah: skema.laporanConfig?.alamatSekolah || (typeof window !== "undefined" ? localStorage.getItem("rep_alamatSekolah") : "") || "",
    telpSekolah: skema.laporanConfig?.telpSekolah || (typeof window !== "undefined" ? localStorage.getItem("rep_telpSekolah") : "") || "",
    namaKepsek: skema.laporanConfig?.namaKepsek || (typeof window !== "undefined" ? localStorage.getItem("rep_namaKepsek") : "") || "",
    nipKepsek: skema.laporanConfig?.nipKepsek || (typeof window !== "undefined" ? localStorage.getItem("rep_nipKepsek") : "") || "",
    kotaCetak: skema.laporanConfig?.kotaCetak || (typeof window !== "undefined" ? localStorage.getItem("rep_kotaCetak") : "") || "",
    nipGuru: skema.laporanConfig?.nipGuru || (typeof window !== "undefined" ? localStorage.getItem("rep_nipGuru") : "") || ""
  };

  let totalS = 0, totalI = 0, totalA = 0;
  (skema.pertemuan || []).forEach(p => {
    const val = student.nilai?.[`_presensi_${p.id}`];
    if (val === "S") totalS++;
    else if (val === "I") totalI++;
    else if (val === "A") totalA++;
  });
  const hasPresensi = (skema.pertemuan || []).length > 0;

  const resolveRemedialMeta = (targetId, scoreValNum) => {
    if (scoreValNum === null || scoreValNum === undefined || isNaN(Number(scoreValNum))) return null;
    const rem = student.nilai?.[`${targetId}_remedial`];
    if (!rem || rem.nilaiAkhir === undefined) return null;
    if (Number(rem.nilaiAkhir) !== Number(scoreValNum)) return null;
    return {
      status: rem.status || "REMEDIAL",
      nilaiAwal: rem.nilaiAwal,
      nilaiTes: rem.nilaiTes,
      nilaiAkhir: rem.nilaiAkhir,
    };
  };

  const detailNilai = (kelas.kolomNilai || []).map(col => {
    const legacyGroup = skema.kolomAspekGroup?.[col.id];
    const isGroup = (col.isGroup && Array.isArray(col.subKolom) && col.subKolom.length > 0)
      ? true
      : !!legacyGroup?.isGroup;
    const hitungMetode = col.isGroup ? (col.hitungMetode || "rata-rata") : (legacyGroup?.hitungMetode || "rata-rata");
    const subKolom = (col.isGroup && Array.isArray(col.subKolom) && col.subKolom.length > 0)
      ? col.subKolom
      : (legacyGroup?.subKolom || []);

    let scoreVal = null;
    const subDetail = [];

    if (isGroup && subKolom.length > 0) {
      let subTotal = 0;
      let subFilledWeight = 0;
      let subFilledCount = 0;

      subKolom.forEach(sub => {
        const sc = student.nilai?.[sub.id];
        if (sc !== undefined && sc !== null && sc !== "") {
          const scNum = Number(sc);
          if (hitungMetode === "persentase") {
            const subBobot = sub.bobot !== undefined && sub.bobot !== null ? Number(sub.bobot) : 0;
            subTotal += scNum * subBobot;
            subFilledWeight += subBobot;
          } else {
            subTotal += scNum;
          }
          subFilledCount++;
          subDetail.push({
            subId: sub.id,
            nama: sub.nama,
            bobot: sub.bobot,
            nilaiAsli: roundScore(scNum),
            remedial: resolveRemedialMeta(sub.id, scNum),
          });
        } else {
          subDetail.push({ subId: sub.id, nama: sub.nama, bobot: sub.bobot, nilaiAsli: null, remedial: null });
        }
      });

      if (subFilledCount > 0) {
        scoreVal = hitungMetode === "persentase"
          ? (subFilledWeight > 0 ? roundScore(subTotal / subFilledWeight) : 0)
          : roundScore(subTotal / subFilledCount);
      }
    } else if (col.isPresensi) {
      const attPercent = getStudentAttendancePercentage(student);
      scoreVal = attPercent !== null ? Math.round(attPercent) : null;
    } else {
      const rawVal = student.nilai?.[col.id];
      const isFilled = rawVal !== undefined && rawVal !== null && rawVal !== "";
      scoreVal = isFilled ? roundScore(rawVal) : null;
    }

    return {
      kolomId: col.id,
      namaKolom: col.nama,
      bobot: col.bobot,
      nilaiAsli: scoreVal,
      remedial: !isGroup && !col.isPresensi ? resolveRemedialMeta(col.id, scoreVal) : null,
      isGroup,
      subDetail
    };
  });

  return (
    <div id="printable-khs-area">
      <div className="khs-kop">
        <h2>LAPORAN HASIL BELAJAR SISWA</h2>
        <h3>{config.namaSekolah}</h3>
        <p>Alamat: {config.alamatSekolah} &bull; Telp: {config.telpSekolah}</p>
      </div>

      <div className="khs-title">KARTU HASIL STUDI (RAPOR BAYANGAN)</div>

      <table className="khs-identity-table">
        <tbody>
          <tr>
            <td style={{ width: "15%", fontWeight: "bold" }}>Nama Siswa</td>
            <td style={{ width: "2%" }}>:</td>
            <td style={{ width: "33%" }}><strong>{maskName(student.nama)}</strong></td>
            <td style={{ width: "15%", fontWeight: "bold" }}>Mata Pelajaran</td>
            <td style={{ width: "2%" }}>:</td>
            <td style={{ width: "33%" }}>{kelas.mataPelajaran || "Informatika"}</td>
          </tr>
          <tr>
            <td style={{ fontWeight: "bold" }}>NISN</td>
            <td>:</td>
            <td>{maskNisn(student.nisn)}</td>
            <td style={{ fontWeight: "bold" }}>Kelas</td>
            <td>:</td>
            <td>{kelas.nama}</td>
          </tr>
          <tr>
            <td style={{ fontWeight: "bold" }}>Tahun Ajaran</td>
            <td>:</td>
            <td>{kelas.tahunAjaran}</td>
            <td style={{ fontWeight: "bold" }}>Semester</td>
            <td>:</td>
            <td>{kelas.semester || "Ganjil"}</td>
          </tr>
        </tbody>
      </table>

      <table className="khs-grades-table">
        <thead>
          <tr>
            <th style={{ width: "5%", textAlign: "center" }}>No</th>
            <th style={{ width: "50%", textAlign: "left" }}>Komponen Penilaian</th>
            <th style={{ width: "15%", textAlign: "center" }}>KKM</th>
            <th style={{ width: "15%", textAlign: "center" }}>Nilai Angka</th>
            <th style={{ width: "15%", textAlign: "center" }}>Keterangan</th>
          </tr>
        </thead>
        <tbody>
          {detailNilai.map((col, idx) => {
            const isTuntas = col.nilaiAsli === "Tuntas" || (typeof col.nilaiAsli === "number" && col.nilaiAsli >= skema.kkm);
            const ketText = col.nilaiAsli === null || col.nilaiAsli === "" || col.nilaiAsli === "-"
              ? "Belum Diisi"
              : isTuntas ? "Tuntas" : "Belum Tuntas";

            return (
              <Fragment key={col.kolomId}>
                <tr style={col.isGroup ? { fontWeight: "bold" } : {}}>
                  <td style={{ textAlign: "center" }}>{idx + 1}</td>
                  <td style={{ textAlign: "left" }}>
                    {col.isGroup && <span style={{ fontSize: "0.7rem", border: "1.5px solid #000", padding: "1px 4px", marginRight: "6px", fontWeight: "bold" }}>GRUP</span>}
                    {col.namaKolom}
                    {col.remedial && (
                      <div style={{ fontSize: "0.72rem", fontStyle: "normal", fontWeight: "600", color: "#374151", marginTop: "2px" }}>
                        [{col.remedial.status === "PENGAYAAN" ? "Pengayaan" : "Remedial"}: Murni {formatScore(col.remedial.nilaiAwal)} → {formatScore(col.remedial.nilaiAkhir)}]
                      </div>
                    )}
                    {skema.tpConfig?.[col.kolomId] && (
                      <div style={{ fontSize: "0.75rem", fontStyle: "italic", fontWeight: "normal", color: "#4b5563", marginTop: "2px" }}>
                        {skema.tpConfig[col.kolomId]}
                      </div>
                    )}
                  </td>
                  <td style={{ textAlign: "center" }}>{skema.kkm}</td>
                  <td style={{ textAlign: "center", fontWeight: "bold" }}>
                    {col.nilaiAsli === null || col.nilaiAsli === "" || col.nilaiAsli === "-" ? "—" : col.nilaiAsli}
                  </td>
                  <td style={{ textAlign: "center", fontWeight: "bold", color: isTuntas ? "#15803d" : "#b91c1c" }}>
                    {ketText}
                  </td>
                </tr>

                {col.isGroup && col.subDetail?.map((sub) => {
                  const subTuntas = sub.nilaiAsli !== null && sub.nilaiAsli >= skema.kkm;
                  const subKet = sub.nilaiAsli === null ? "Belum Diisi" : subTuntas ? "Tuntas" : "Belum Tuntas";
                  const subTp = skema.tpConfig?.[sub.subId];
                  return (
                    <tr key={sub.subId} className="khs-sub-row">
                      <td></td>
                      <td style={{ fontStyle: "italic" }}>
                        ↳ {sub.nama}
                        {sub.remedial && (
                          <div style={{ fontSize: "0.7rem", fontStyle: "normal", fontWeight: "600", color: "#374151", marginTop: "1px", paddingLeft: "12px" }}>
                            [{sub.remedial.status === "PENGAYAAN" ? "Pengayaan" : "Remedial"}: Murni {formatScore(sub.remedial.nilaiAwal)} → {formatScore(sub.remedial.nilaiAkhir)}]
                          </div>
                        )}
                        {subTp && (
                          <div style={{ fontSize: "0.72rem", fontStyle: "italic", fontWeight: "normal", color: "#4b5563", marginTop: "1px", paddingLeft: "12px" }}>
                            {subTp}
                          </div>
                        )}
                      </td>
                      <td style={{ textAlign: "center" }}>{skema.kkm}</td>
                      <td style={{ textAlign: "center" }}>{sub.nilaiAsli === null ? "—" : sub.nilaiAsli}</td>
                      <td style={{ textAlign: "center", fontSize: "0.85em", color: subTuntas ? "#15803d" : "#b91c1c" }}>{subKet}</td>
                    </tr>
                  );
                })}
              </Fragment>
            );
          })}
        </tbody>
      </table>

      <div className="khs-summary-box">
        <div className="khs-summary-column">
          <div className="khs-summary-item">
            <span>KKM Kelulusan</span>
            <strong>{skema.kkm}</strong>
          </div>
          <div className="khs-summary-item">
            <span>Nilai Akhir Rapor</span>
            <strong>{kelas.isNilaiAkhirGenerated ? formatScore(finalScore) : "🔒 Sedang Diproses"}</strong>
          </div>
          {skema.enableBonusStars && totalStars > 0 && (
            <div className="khs-summary-item">
              <span>Apresiasi Keaktifan (⭐)</span>
              <strong>
                {skema.bonusStarsAddToFinal !== false
                  ? `+${formatScore(bonusPoints)} Poin (${totalStars} ⭐)`
                  : `${totalStars} Bintang ⭐`}
              </strong>
            </div>
          )}
        </div>
        <div className="khs-summary-column">
          <div className="khs-summary-item">
            <span>Predikat Capaian</span>
            <strong>{kelas.isNilaiAkhirGenerated ? predikat : "🔒"}</strong>
          </div>
          <div className="khs-summary-item">
            <span>Status Kelulusan</span>
            <strong style={{ color: finalScore >= skema.kkm ? "#15803d" : "#b91c1c" }}>
              {kelas.isNilaiAkhirGenerated ? statusKelulusan : "🔒 Menunggu"}
            </strong>
          </div>
        </div>
      </div>

      {hasPresensi && (
        <div style={{ pageBreakInside: "avoid", breakInside: "avoid" }}>
          <h4 style={{ margin: "10pt 0 4pt 0", fontSize: "10pt", fontWeight: "bold" }}>Rekapitulasi Kehadiran</h4>
          <table className="khs-presensi-table">
            <thead>
              <tr>
                <th style={{ width: "70%" }}>Keadaan Kehadiran</th>
                <th style={{ width: "30%", textAlign: "center" }}>Jumlah Hari</th>
              </tr>
            </thead>
            <tbody>
              <tr><td>1. Sakit (S)</td><td>{totalS} hari</td></tr>
              <tr><td>2. Izin (I)</td><td>{totalI} hari</td></tr>
              <tr><td>3. Tanpa Keterangan (A)</td><td>{totalA} hari</td></tr>
            </tbody>
          </table>
        </div>
      )}

      {student.catatan && (
        <div style={{ marginTop: "10pt", pageBreakInside: "avoid", breakInside: "avoid" }}>
          <h4 style={{ margin: "0 0 4pt 0", fontSize: "10pt", fontWeight: "bold" }}>Catatan Perkembangan dari Guru</h4>
          <div className="khs-catatan-box">&ldquo;{student.catatan}&rdquo;</div>
        </div>
      )}

      <div className="khs-signature-section">
        <div className="khs-signature-col" style={{ width: "30%" }}>
          <span>Orang Tua / Wali Siswa,</span>
          <span style={{ borderBottom: "1px solid #000000", width: "120px", margin: "40px auto 0 auto" }}></span>
        </div>

        <div className="khs-signature-col" style={{ width: "40%" }}>
          <span>Mengetahui,</span>
          <span>Kepala Sekolah,</span>
          <span style={{ fontWeight: "bold", borderBottom: "1px solid #000000", width: "160px", margin: "30px auto 0 auto" }}>
            {config.namaKepsek}
          </span>
          <span style={{ fontSize: "0.8em" }}>NIP. {config.nipKepsek}</span>
        </div>

        <div className="khs-signature-col" style={{ width: "30%" }}>
          <span>{config.kotaCetak || "Jakarta"}, {new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}</span>
          <span>Guru Pengampu,</span>
          <span style={{ fontWeight: "bold", borderBottom: "1px solid #000000", width: "120px", margin: "30px auto 0 auto" }}>
            {guruProfile?.nama || "Nama Guru"}
          </span>
          <span style={{ fontSize: "0.8em" }}>{config.nipGuru && config.nipGuru !== "-" ? `NIP. ${config.nipGuru}` : "NIP. —"}</span>
        </div>
      </div>
    </div>
  );
}
