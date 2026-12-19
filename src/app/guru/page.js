"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import SemesterPhaseSelector, { useSemesterPhase } from "@/components/SemesterPhaseSelector";
import UserAvatar from "@/components/UserAvatar";
import TodayTeachingPanel from "@/components/TodayTeachingPanel";
import { summarizeDashboardSemesterReadiness } from "@/lib/semesterPhase";
import { formatScore } from "@/lib/gradeFormat";

const GUIDE_STEPS_BY_PHASE = {
  awal: {
    heading: "🌱 Panduan Awal Semester",
    steps: [
      { title: "Buat / Salin Kelas Baru", desc: "Buka Daftar Kelas untuk membuat kelas massal atau tarik rombel langsung dari Bank Data." },
      { title: "Salin & Atur Komponen Nilai", desc: "Siapkan komponen (Tugas, UH, UTS, UAS) atau duplikat struktur komponen dari kelas semester lalu." },
      { title: "Lengkapi Identitas Siswa", desc: "Pastikan NISN dan tanggal lahir siswa terisi valid agar siswa bisa masuk ke portal cek nilai." },
      { title: "Bagikan Kode, Link & Kartu QR", desc: "Bagikan tautan kelas atau Kartu QR ke siswa agar mereka langsung terhubung sejak awal semester." },
    ],
  },
  tengah: {
    heading: "💡 Panduan Alur Kerja Penilaian",
    steps: [
      { title: "Buat Kelas Baru", desc: "Buka menu Daftar Kelas, lalu buat kelas sesuai semester/tahun ajaran aktif." },
      { title: "Atur Kolom Nilai & Bobot Persentase", desc: "Masukkan komponen penilaian (UTS, UAS, Tugas) beserta bobot masing-masing. Total bobot otomatis dihitung menuju 100%." },
      { title: "Input Siswa / Impor CSV", desc: "Tambahkan siswa secara manual, atau unduh format template nilai dan impor file CSV untuk memasukkan nilai secara massal." },
      { title: "Cetak & Cari Nilai", desc: "Cetak laporan nilai per kelas yang rapi, dan biarkan siswa mengakses nilainya di portal pencarian siswa mandiri." },
    ],
  },
  akhir: {
    heading: "🎓 Panduan Akhir Semester",
    steps: [
      { title: "Tuntaskan Remedial & Nilai Kosong", desc: "Periksa Posko Remedial atau tab Lanjutan untuk menyelesaikan nilai siswa yang masih di bawah KKM." },
      { title: "Normalisasi / Katrol Nilai Akhir", desc: "Gunakan menu Normalisasi Nilai di Buku Nilai kelas bila diperlukan penyesuaian kurva atau nilai akhir." },
      { title: "Petakan Indikator TP ke e-Rapor", desc: "Buka integrasi e-Rapor untuk memetakan komponen/sub-komponen nilai ke TP dan kirim nilai ke e-Rapor." },
      { title: "Ekspor Excel/PDF & Arsipkan Kelas", desc: "Unduh rekap Excel/PDF via Cetak & Ekspor, buat backup kelas, lalu arsipkan kelas setelah semester usai." },
    ],
  },
};

export default function GuruDashboard() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState("");
  const [guruProfile, setGuruProfile] = useState(null);
  const [stats, setStats] = useState({
    activeClassesCount: 0,
    archivedClassesCount: 0,
    totalStudentsCount: 0,
    gradedStudentsCount: 0,
    overallAverage: null,
  });
  const [recentClasses, setRecentClasses] = useState([]);
  const [activeClassesList, setActiveClassesList] = useState([]);
  const [activityLogs, setActivityLogs] = useState([]);
  const [selectedHeroClassId, setSelectedHeroClassId] = useState("");
  const [showManualGuide, setShowManualGuide] = useState(false);
  const { basePhase, meta: phaseMeta } = useSemesterPhase();

  const fetchDashboardData = useCallback(async () => {
    setLoading(true);
    setFetchError("");
    try {
      const [kelasRes, profilRes, activityRes] = await Promise.all([
        fetch("/api/kelas?archived=all"),
        fetch("/api/profil").catch(() => null),
        fetch("/api/guru/activity-patterns").catch(() => null),
      ]);

      if (profilRes && profilRes.ok) {
        try {
          const profilData = await profilRes.json();
          setGuruProfile(profilData);
        } catch (_) {}
      }

      if (activityRes && activityRes.ok) {
        try {
          const activityData = await activityRes.json();
          setActivityLogs(Array.isArray(activityData?.logs) ? activityData.logs : []);
        } catch (_) {
          setActivityLogs([]);
        }
      }

      if (!kelasRes.ok) {
        const errPayload = await kelasRes.json().catch(() => ({}));
        throw new Error(errPayload.error || "Gagal memuat data dasbor kelas.");
      }

      const classes = await kelasRes.json();
      
      const activeClasses = classes.filter(k => !k.archived);
      const archivedClasses = classes.filter(k => k.archived);
      
      let totalStudents = 0;
      let totalScoreSum = 0;
      let totalGradedStudents = 0;

      activeClasses.forEach(kelas => {
        const siswaList = kelas.siswa || [];
        const kolomList = kelas.kolomNilai || [];
        totalStudents += siswaList.length;

        siswaList.forEach(siswa => {
          // Hitung nilai akhir siswa secara proporsional (termasuk kolom grup)
          let totalBobotTerisi = 0;
          let totalNilaiTerisi = 0;

          kolomList.forEach(col => {
            let colScore = null;
            if (col.isGroup && col.subKolom && col.subKolom.length > 0) {
              let subTotal = 0;
              let subWeight = 0;
              let subCount = 0;
              col.subKolom.forEach(sub => {
                const sc = siswa.nilai?.[sub.id];
                if (sc !== undefined && sc !== null && sc !== "") {
                  const num = Number(sc);
                  if (!isNaN(num)) {
                    if (col.hitungMetode === "persentase") {
                      subTotal += num * (sub.bobot || 0);
                      subWeight += (sub.bobot || 0);
                    } else {
                      subTotal += num;
                    }
                    subCount++;
                  }
                }
              });
              if (subCount > 0) {
                colScore = col.hitungMetode === "persentase"
                  ? (subWeight > 0 ? subTotal / subWeight : 0)
                  : (subTotal / subCount);
              }
            } else {
              const score = siswa.nilai?.[col.id];
              if (score !== undefined && score !== null && score !== "") {
                const num = Number(score);
                if (!isNaN(num)) colScore = num;
              }
            }

            if (colScore !== null) {
              totalNilaiTerisi += colScore * (col.bobot / 100);
              totalBobotTerisi += col.bobot;
            }
          });

          if (totalBobotTerisi > 0) {
            const finalScore = totalNilaiTerisi / (totalBobotTerisi / 100);
            totalScoreSum += finalScore;
            totalGradedStudents++;
          }
        });
      });

      const average = totalGradedStudents > 0 
        ? formatScore(totalScoreSum / totalGradedStudents) 
        : null;

      setStats({
        activeClassesCount: activeClasses.length,
        archivedClassesCount: archivedClasses.length,
        totalStudentsCount: totalStudents,
        gradedStudentsCount: totalGradedStudents,
        overallAverage: average,
      });

      // Ambil maksimal 3 kelas aktif terakhir untuk ditampilkan di ringkasan
      setActiveClassesList(activeClasses);
      setRecentClasses(activeClasses.slice(0, 3));

      let preferredId = "";
      try {
        const savedHeroId = localStorage.getItem("ceknilai_hero_kelas_id");
        if (
          savedHeroId &&
          activeClasses.some((c) => String(c.id) === String(savedHeroId))
        ) {
          preferredId = savedHeroId;
        }
      } catch (_) {}
      setSelectedHeroClassId(preferredId || String(activeClasses[0]?.id || ""));
    } catch (err) {
      console.error("Failed to load dashboard statistics", err);
      setFetchError(err.message || "Terjadi kesalahan koneksi saat memuat data dasbor.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  const readiness = useMemo(
    () => summarizeDashboardSemesterReadiness(activeClassesList),
    [activeClassesList]
  );

  const heroClass = useMemo(() => {
    if (activeClassesList.length === 0) return null;
    return (
      activeClassesList.find(
        (c) => String(c.id) === String(selectedHeroClassId)
      ) || activeClassesList[0]
    );
  }, [activeClassesList, selectedHeroClassId]);

  const handleSelectHeroClass = (nextId) => {
    setSelectedHeroClassId(nextId);
    try {
      localStorage.setItem("ceknilai_hero_kelas_id", String(nextId));
    } catch (_) {}
  };

  const handleClassUpdated = useCallback((updatedClass) => {
    if (!updatedClass?.id) return;
    setActiveClassesList((prev) =>
      prev.map((c) => (String(c.id) === String(updatedClass.id) ? updatedClass : c))
    );
    setRecentClasses((prev) =>
      prev.map((c) => (String(c.id) === String(updatedClass.id) ? updatedClass : c))
    );
  }, []);

  const progressMetrics = useMemo(() => {
    const totalClasses = activeClassesList.length;
    const readyClassesCount = Math.max(
      0,
      totalClasses - readiness.classesNeedingSetup
    );
    const classReadyPct =
      totalClasses > 0 ? Math.round((readyClassesCount / totalClasses) * 100) : 0;

    const gradedTotal = stats.gradedStudentsCount || 0;
    const tuntasCount = Math.max(0, gradedTotal - readiness.belowKkmCount);
    const tuntasPct =
      gradedTotal > 0 ? Math.round((tuntasCount / gradedTotal) * 100) : 0;

    const heroPertemuan = Array.isArray(heroClass?.skemaPenilaian?.pertemuan)
      ? heroClass.skemaPenilaian.pertemuan
      : [];
    const heroJurnalMarked = heroPertemuan.filter((p) =>
      Boolean(p?.statusJurnal)
    ).length;
    const heroJurnalUnmarked = Math.max(
      0,
      heroPertemuan.length - heroJurnalMarked
    );
    const heroJurnalPct =
      heroPertemuan.length > 0
        ? Math.round((heroJurnalMarked / heroPertemuan.length) * 100)
        : 0;

    let heroBelowKkm = 0;
    if (heroClass) {
      const kkm = Number(heroClass.skemaPenilaian?.kkm ?? 75);
      const kolomList = Array.isArray(heroClass.kolomNilai)
        ? heroClass.kolomNilai
        : [];
      const siswaList = Array.isArray(heroClass.siswa) ? heroClass.siswa : [];
      siswaList.forEach((siswa) => {
        let totalBobotTerisi = 0;
        let totalNilaiTerisi = 0;
        kolomList.forEach((col) => {
          if (!col || col.isPresensi) return;
          let colScore = null;
          if (col.isGroup && Array.isArray(col.subKolom) && col.subKolom.length > 0) {
            let subTotal = 0;
            let subWeight = 0;
            let subCount = 0;
            col.subKolom.forEach((sub) => {
              const sc = siswa?.nilai?.[sub.id];
              if (sc !== undefined && sc !== null && sc !== "") {
                const num = Number(sc);
                if (!Number.isNaN(num)) {
                  if (col.hitungMetode === "persentase") {
                    subTotal += num * (Number(sub.bobot) || 0);
                    subWeight += Number(sub.bobot) || 0;
                  } else {
                    subTotal += num;
                  }
                  subCount += 1;
                }
              }
            });
            if (subCount > 0) {
              colScore =
                col.hitungMetode === "persentase"
                  ? subWeight > 0
                    ? subTotal / subWeight
                    : 0
                  : subTotal / subCount;
            }
          } else {
            const sc = siswa?.nilai?.[col.id];
            if (sc !== undefined && sc !== null && sc !== "") {
              const num = Number(sc);
              if (!Number.isNaN(num)) colScore = num;
            }
          }
          if (colScore !== null) {
            const w = Number(col.bobot) || 0;
            totalNilaiTerisi += colScore * (w / 100);
            totalBobotTerisi += w;
          }
        });
        if (totalBobotTerisi > 0) {
          const finalScore = totalNilaiTerisi / (totalBobotTerisi / 100);
          if (finalScore < kkm) heroBelowKkm += 1;
        }
      });
    }

    const heroNeedsSetup =
      Boolean(heroClass) &&
      ((heroClass.siswa?.length || 0) === 0 ||
        (heroClass.kolomNilai?.length || 0) === 0);

    return {
      totalClasses,
      readyClassesCount,
      classReadyPct,
      gradedTotal,
      tuntasCount,
      tuntasPct,
      heroPertemuanTotal: heroPertemuan.length,
      heroJurnalMarked,
      heroJurnalUnmarked,
      heroJurnalPct,
      heroBelowKkm,
      heroNeedsSetup,
    };
  }, [activeClassesList, readiness, stats.gradedStudentsCount, heroClass]);

  const isWalikelas = Boolean(
    guruProfile?.walikelas_tingkatan && guruProfile?.walikelas_rombel_nama
  );
  const hasGraduatedGuide =
    activeClassesList.length > 0 &&
    readiness.classesNeedingSetup < activeClassesList.length &&
    (stats.gradedStudentsCount || 0) > 0;
  const showGuideCard = !hasGraduatedGuide || showManualGuide;
  const currentGuide = GUIDE_STEPS_BY_PHASE[basePhase] || GUIDE_STEPS_BY_PHASE.tengah;

  if (loading) {
    return (
      <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <span className="spinner" style={{ width: "30px", height: "30px", border: "3px solid var(--primary)", borderTopColor: "transparent", borderRadius: "50%", display: "inline-block", animation: "spin 0.8s linear infinite" }}></span>
      </div>
    );
  }

  return (
    <>
      <style dangerouslySetInnerHTML={{__html: `
        .clickable-recent-card {
          transition: transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease;
          cursor: pointer;
        }
        .clickable-recent-card:hover {
          transform: translateY(-2px);
          border-color: var(--primary) !important;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
        }
        .clickable-recent-card:hover .recent-card-btn {
          background-color: var(--primary) !important;
          color: white !important;
        }
        .dash-stat-link {
          text-decoration: none;
          color: inherit;
          transition: transform 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
        }
        .dash-stat-link:hover {
          transform: translateY(-2px);
          border-color: var(--primary);
        }
        .dash-hero-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 7px;
          padding: 11px 18px;
          border-radius: 11px;
          font-size: 0.88rem;
          font-weight: 800;
          text-decoration: none;
          min-height: 44px;
          transition: transform 0.15s ease, box-shadow 0.15s ease, background-color 0.15s ease;
          white-space: nowrap;
        }
        .dash-hero-btn:hover {
          transform: translateY(-1px);
        }
        .dash-doc-card {
          display: flex;
          flex-direction: column;
          gap: 6px;
          padding: 16px;
          border-radius: var(--radius-sm);
          background-color: var(--bg-tertiary);
          border: 1px solid var(--border-color);
          text-decoration: none;
          color: inherit;
          transition: transform 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
        }
        .dash-doc-card:hover {
          transform: translateY(-2px);
          border-color: var(--primary);
          box-shadow: var(--shadow-sm);
        }
        .dash-progress-card {
          display: flex;
          flex-direction: column;
          gap: 8px;
          padding: 14px 16px;
          border-radius: var(--radius-md);
          background-color: var(--bg-secondary);
          border: 1px solid var(--border-color);
          text-decoration: none;
          color: inherit;
          transition: transform 0.18s ease, border-color 0.18s ease;
        }
        .dash-progress-card:hover {
          transform: translateY(-2px);
          border-color: var(--primary);
        }
      `}} />
      <div className="animate-fade-in" style={{ display: "flex", flexDirection: "column", gap: "28px" }}>
      
      {/* Welcome banner */}
      <div className="page-title-section" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "16px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "14px", minWidth: 0 }}>
          <UserAvatar
            src={guruProfile?.foto_url}
            name={guruProfile?.nama || "Guru"}
            size={50}
            border="2px solid rgba(59, 130, 246, 0.35)"
          />
          <div style={{ minWidth: 0 }}>
            <h1 className="page-title">Selamat Datang, {guruProfile?.nama ? guruProfile.nama : "Guru"}!</h1>
            <p className="page-subtitle">Ringkasan statistik pengajaran dan akses cepat manajemen kelas Anda hari ini.</p>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <SemesterPhaseSelector compact />
          <Link 
            href="/guru/masa-aktif"
            className="btn"
            style={{
              background: "linear-gradient(135deg, #eab308 0%, #ca8a04 100%)",
              color: "#000000",
              fontWeight: "800",
              fontSize: "0.82rem",
              padding: "9px 16px",
              borderRadius: "999px",
              boxShadow: "0 4px 12px rgba(234, 179, 8, 0.22)",
              border: "none",
              display: "flex",
              alignItems: "center",
              gap: "8px",
              textDecoration: "none"
            }}
          >
            👑 Masa Aktif &rarr;
          </Link>
        </div>
      </div>

      {fetchError && (
        <div role="alert" className="glass-card" style={{ padding: "16px 20px", border: "1px solid rgba(239, 68, 68, 0.35)", backgroundColor: "rgba(239, 68, 68, 0.08)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
          <span style={{ color: "var(--danger)", fontWeight: "700", fontSize: "0.9rem" }}>
            ⚠️ {fetchError}
          </span>
          <button type="button" onClick={fetchDashboardData} className="btn btn-secondary" style={{ fontSize: "0.82rem", padding: "6px 14px" }}>
            🔄 Coba Lagi
          </button>
        </div>
      )}

      {/* Priority 2: Hero Card "Yang Perlu Dikerjakan Hari Ini" */}
      {heroClass ? (
        <section
          aria-label="Yang perlu dikerjakan hari ini"
          style={{
            background: "var(--theme-gradient, linear-gradient(135deg, #1d4ed8 0%, #0f172a 100%))",
            borderRadius: "var(--radius-lg)",
            padding: "clamp(18px, 3.2vw, 26px)",
            color: "#ffffff",
            boxShadow: "var(--shadow-lg)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "18px",
            position: "relative",
            overflow: "hidden",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: "8px", minWidth: 0, flex: "1 1 280px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <span
                style={{
                  fontSize: "0.72rem",
                  fontWeight: "800",
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                  color: "rgba(255,255,255,0.85)",
                }}
              >
                🎯 Yang Perlu Dikerjakan Hari Ini
              </span>
              <span
                style={{
                  fontSize: "0.68rem",
                  fontWeight: "700",
                  padding: "2px 9px",
                  borderRadius: "999px",
                  backgroundColor: "rgba(255,255,255,0.18)",
                  color: "#ffffff",
                  border: "1px solid rgba(255,255,255,0.28)",
                }}
              >
                {phaseMeta.badge}
              </span>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
              <h2
                style={{
                  margin: 0,
                  fontSize: "clamp(1.5rem, 3.6vw, 2.05rem)",
                  fontWeight: "900",
                  color: "#ffffff",
                  letterSpacing: "-0.02em",
                  lineHeight: 1.15,
                }}
              >
                {heroClass.nama}
              </h2>
              <span
                style={{
                  fontSize: "0.85rem",
                  fontWeight: "600",
                  color: "rgba(255,255,255,0.9)",
                }}
              >
                · {heroClass.mataPelajaran || "Mata Pelajaran"}
              </span>
              {activeClassesList.length > 1 && (
                <select
                  aria-label="Pilih kelas aktif hari ini"
                  value={String(heroClass.id)}
                  onChange={(e) => handleSelectHeroClass(e.target.value)}
                  style={{
                    padding: "5px 10px",
                    borderRadius: "999px",
                    border: "1px solid rgba(255,255,255,0.38)",
                    backgroundColor: "rgba(15,23,42,0.32)",
                    color: "#ffffff",
                    fontSize: "0.76rem",
                    fontWeight: "700",
                    cursor: "pointer",
                    fontFamily: "inherit",
                    outline: "none",
                  }}
                >
                  {activeClassesList.map((c) => (
                    <option key={c.id} value={String(c.id)} style={{ color: "#0f172a" }}>
                      Ganti: {c.nama} ({c.mataPelajaran || "Mapel"})
                    </option>
                  ))}
                </select>
              )}
            </div>

            <p
              style={{
                margin: 0,
                fontSize: "0.86rem",
                color: "rgba(255,255,255,0.9)",
                lineHeight: 1.5,
              }}
            >
              {heroClass.siswa?.length || 0} siswa · {progressMetrics.heroPertemuanTotal} pertemuan
              {progressMetrics.heroNeedsSetup
                ? " · perlu lengkapi siswa atau komponen nilai"
                : progressMetrics.heroJurnalUnmarked > 0
                  ? ` · kurang ${progressMetrics.heroJurnalUnmarked} jurnal belum dicatat`
                  : progressMetrics.heroBelowKkm > 0
                    ? ` · kurang ${progressMetrics.heroBelowKkm} siswa di bawah KKM`
                    : " · semua siap dan terpantau rapi"}
            </p>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            {basePhase === "awal" ? (
              <>
                <Link
                  href={`/guru/kelas/${heroClass.id}`}
                  className="dash-hero-btn"
                  style={{
                    backgroundColor: "#f59e0b",
                    color: "#0f172a",
                    boxShadow: "0 4px 14px rgba(0,0,0,0.2)",
                  }}
                >
                  ⚙️ Lengkapi Kelas
                </Link>
                <Link
                  href={`/guru/kelas/${heroClass.id}?action=quick-attendance`}
                  className="dash-hero-btn"
                  style={{
                    backgroundColor: "rgba(255,255,255,0.16)",
                    color: "#ffffff",
                    border: "1px solid rgba(255,255,255,0.38)",
                  }}
                >
                  ✅ Mulai Absen
                </Link>
              </>
            ) : basePhase === "akhir" ? (
              <>
                <Link
                  href="/guru/remedial"
                  className="dash-hero-btn"
                  style={{
                    backgroundColor: "#f59e0b",
                    color: "#0f172a",
                    boxShadow: "0 4px 14px rgba(0,0,0,0.2)",
                  }}
                >
                  ✨ Posko Remedial
                </Link>
                <Link
                  href={`/guru/kelas/${heroClass.id}?action=export`}
                  className="dash-hero-btn"
                  style={{
                    backgroundColor: "rgba(255,255,255,0.95)",
                    color: "#0f172a",
                  }}
                >
                  🖨️ Cetak &amp; Ekspor
                </Link>
                <Link
                  href={`/guru/kelas/${heroClass.id}?action=jurnal`}
                  className="dash-hero-btn"
                  style={{
                    backgroundColor: "rgba(255,255,255,0.16)",
                    color: "#ffffff",
                    border: "1px solid rgba(255,255,255,0.38)",
                  }}
                >
                  📖 Jurnal
                </Link>
              </>
            ) : (
              <>
                <Link
                  href={`/guru/kelas/${heroClass.id}?action=quick-attendance`}
                  className="dash-hero-btn"
                  style={{
                    backgroundColor: "#10b981",
                    color: "#ffffff",
                    boxShadow: "0 4px 14px rgba(0,0,0,0.2)",
                  }}
                >
                  ✅ Buka Absensi
                </Link>
                <Link
                  href={`/guru/kelas/${heroClass.id}?action=jurnal`}
                  className="dash-hero-btn"
                  style={{
                    backgroundColor: "rgba(255,255,255,0.95)",
                    color: "#0f172a",
                  }}
                >
                  📖 Catat Jurnal
                </Link>
                <Link
                  href={`/guru/kelas/${heroClass.id}`}
                  className="dash-hero-btn"
                  style={{
                    backgroundColor: "rgba(255,255,255,0.16)",
                    color: "#ffffff",
                    border: "1px solid rgba(255,255,255,0.38)",
                  }}
                >
                  📝 Isi Nilai
                </Link>
              </>
            )}
          </div>
        </section>
      ) : (
        <section
          aria-label="Mulai cepat"
          style={{
            background: "var(--theme-gradient, linear-gradient(135deg, #1d4ed8 0%, #0f172a 100%))",
            borderRadius: "var(--radius-lg)",
            padding: "clamp(18px, 3.2vw, 26px)",
            color: "#ffffff",
            boxShadow: "var(--shadow-lg)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "16px",
          }}
        >
          <div>
            <span style={{ fontSize: "0.72rem", fontWeight: "800", letterSpacing: "0.06em", textTransform: "uppercase", color: "rgba(255,255,255,0.85)" }}>
              🎯 Langkah Pertama Anda
            </span>
            <h2 style={{ margin: "6px 0 4px", fontSize: "clamp(1.3rem, 3vw, 1.7rem)", fontWeight: "900", color: "#ffffff" }}>
              Siapkan Kelas Pertama dalam 1 Menit
            </h2>
            <p style={{ margin: 0, fontSize: "0.86rem", color: "rgba(255,255,255,0.9)" }}>
              Tidak perlu mengisi kalender pendidikan atau jadwal rumit — langsung buat kelas dan mulai absen atau menilai.
            </p>
          </div>
          <Link
            href="/guru/kelas"
            className="dash-hero-btn"
            style={{
              backgroundColor: "#f59e0b",
              color: "#0f172a",
              boxShadow: "0 4px 14px rgba(0,0,0,0.2)",
            }}
          >
            ➕ Buat Kelas Pertama
          </Link>
        </section>
      )}

      {/* Cross-Class "Mengajar & Rutinitas Hari Ini" Panel */}
      {activeClassesList.length > 0 && (
        <TodayTeachingPanel
          activeClasses={activeClassesList}
          activityLogs={activityLogs}
          isLocked={Boolean(guruProfile?.is_locked)}
          onClassUpdated={handleClassUpdated}
        />
      )}

      {/* Stats Cards Grid */}
      <div className="grid-cols-4">
        
        <Link href="/guru/kelas" className="stat-card dash-stat-link">
          <div>
            <span style={{ fontSize: "0.8rem", color: "var(--text-secondary)", fontWeight: "600" }}>KELAS AKTIF</span>
            <h2 style={{ fontSize: "2rem", marginTop: "4px" }}>{stats.activeClassesCount}</h2>
          </div>
          <div className="stat-icon" style={{ backgroundColor: "var(--primary-glow)", color: "var(--primary)" }}>📘</div>
        </Link>

        <Link href="/guru/kelas" className="stat-card dash-stat-link">
          <div>
            <span style={{ fontSize: "0.8rem", color: "var(--text-secondary)", fontWeight: "600" }}>SISWA AKTIF</span>
            <h2 style={{ fontSize: "2rem", marginTop: "4px" }}>{stats.totalStudentsCount}</h2>
          </div>
          <div className="stat-icon" style={{ backgroundColor: "var(--success-glow)", color: "var(--success)" }}>👥</div>
        </Link>

        <Link href="/guru/remedial" className="stat-card dash-stat-link">
          <div>
            <span style={{ fontSize: "0.8rem", color: "var(--text-secondary)", fontWeight: "600" }}>NILAI RATA-RATA</span>
            <h2 style={{ fontSize: "2rem", marginTop: "4px" }}>{stats.overallAverage === null ? "—" : stats.overallAverage}</h2>
          </div>
          <div className="stat-icon" style={{ backgroundColor: "var(--warning-glow)", color: "var(--warning)" }}>⭐</div>
        </Link>

        <Link href="/guru/arsip" className="stat-card dash-stat-link">
          <div>
            <span style={{ fontSize: "0.8rem", color: "var(--text-secondary)", fontWeight: "600" }}>ARSIP KELAS</span>
            <h2 style={{ fontSize: "2rem", marginTop: "4px" }}>{stats.archivedClassesCount}</h2>
          </div>
          <div className="stat-icon" style={{ backgroundColor: "var(--danger-glow)", color: "var(--danger)" }}>📁</div>
        </Link>

      </div>

      {/* Priority 4: Concrete "Kurang Berapa" Progress Strip */}
      {activeClassesList.length > 0 && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
            gap: "14px",
          }}
        >
          <Link href="/guru/kelas" className="dash-progress-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
              <span style={{ fontSize: "0.75rem", fontWeight: "800", color: "var(--text-secondary)", textTransform: "uppercase" }}>
                Kesiapan Kelas
              </span>
              <span style={{ fontSize: "0.75rem", fontWeight: "800", color: readiness.classesNeedingSetup === 0 ? "var(--success)" : "var(--primary)" }}>
                {progressMetrics.classReadyPct}%
              </span>
            </div>
            <div style={{ fontSize: "1.05rem", fontWeight: "800", color: "var(--text-primary)" }}>
              {progressMetrics.readyClassesCount} / {progressMetrics.totalClasses} kelas siap
            </div>
            <div style={{ width: "100%", height: "6px", borderRadius: "999px", backgroundColor: "var(--bg-tertiary)", overflow: "hidden" }}>
              <div style={{ width: `${progressMetrics.classReadyPct}%`, height: "100%", borderRadius: "999px", backgroundColor: readiness.classesNeedingSetup === 0 ? "var(--success)" : "var(--primary)" }} />
            </div>
            <span style={{ fontSize: "0.76rem", fontWeight: "700", color: readiness.classesNeedingSetup === 0 ? "var(--success)" : "#d97706" }}>
              {readiness.classesNeedingSetup === 0
                ? "✓ Semua kelas sudah siap dipakai"
                : `kurang ${readiness.classesNeedingSetup} kelas perlu setup`}
            </span>
          </Link>

          <Link href="/guru/remedial" className="dash-progress-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
              <span style={{ fontSize: "0.75rem", fontWeight: "800", color: "var(--text-secondary)", textTransform: "uppercase" }}>
                Ketuntasan Nilai
              </span>
              <span style={{ fontSize: "0.75rem", fontWeight: "800", color: progressMetrics.gradedTotal > 0 && readiness.belowKkmCount === 0 ? "var(--success)" : "var(--primary)" }}>
                {progressMetrics.gradedTotal > 0 ? `${progressMetrics.tuntasPct}%` : "—"}
              </span>
            </div>
            <div style={{ fontSize: "1.05rem", fontWeight: "800", color: "var(--text-primary)" }}>
              {progressMetrics.gradedTotal > 0
                ? `${progressMetrics.tuntasCount} / ${progressMetrics.gradedTotal} siswa tuntas`
                : "Belum ada nilai masuk"}
            </div>
            <div style={{ width: "100%", height: "6px", borderRadius: "999px", backgroundColor: "var(--bg-tertiary)", overflow: "hidden" }}>
              <div style={{ width: `${progressMetrics.gradedTotal > 0 ? progressMetrics.tuntasPct : 0}%`, height: "100%", borderRadius: "999px", backgroundColor: readiness.belowKkmCount === 0 && progressMetrics.gradedTotal > 0 ? "var(--success)" : "var(--primary)" }} />
            </div>
            <span style={{ fontSize: "0.76rem", fontWeight: "700", color: progressMetrics.gradedTotal === 0 ? "var(--text-muted)" : readiness.belowKkmCount === 0 ? "var(--success)" : "var(--danger)" }}>
              {progressMetrics.gradedTotal === 0
                ? "Mulai isi nilai agar ketuntasan terhitung otomatis"
                : readiness.belowKkmCount === 0
                  ? "✓ Semua siswa ternilai memenuhi KKM"
                  : `kurang ${readiness.belowKkmCount} siswa di bawah KKM`}
            </span>
          </Link>

          {heroClass && (
            <Link href={`/guru/kelas/${heroClass.id}?action=jurnal`} className="dash-progress-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                <span style={{ fontSize: "0.75rem", fontWeight: "800", color: "var(--text-secondary)", textTransform: "uppercase" }}>
                  Jurnal {heroClass.nama}
                </span>
                <span style={{ fontSize: "0.75rem", fontWeight: "800", color: progressMetrics.heroPertemuanTotal > 0 && progressMetrics.heroJurnalUnmarked === 0 ? "var(--success)" : "var(--primary)" }}>
                  {progressMetrics.heroPertemuanTotal > 0 ? `${progressMetrics.heroJurnalPct}%` : "—"}
                </span>
              </div>
              <div style={{ fontSize: "1.05rem", fontWeight: "800", color: "var(--text-primary)" }}>
                {progressMetrics.heroPertemuanTotal > 0
                  ? `${progressMetrics.heroJurnalMarked} / ${progressMetrics.heroPertemuanTotal} tercatat`
                  : "Belum ada pertemuan"}
              </div>
              <div style={{ width: "100%", height: "6px", borderRadius: "999px", backgroundColor: "var(--bg-tertiary)", overflow: "hidden" }}>
                <div style={{ width: `${progressMetrics.heroPertemuanTotal > 0 ? progressMetrics.heroJurnalPct : 0}%`, height: "100%", borderRadius: "999px", backgroundColor: progressMetrics.heroJurnalUnmarked === 0 && progressMetrics.heroPertemuanTotal > 0 ? "var(--success)" : "var(--primary)" }} />
              </div>
              <span style={{ fontSize: "0.76rem", fontWeight: "700", color: progressMetrics.heroPertemuanTotal === 0 ? "var(--text-muted)" : progressMetrics.heroJurnalUnmarked === 0 ? "var(--success)" : "#d97706" }}>
                {progressMetrics.heroPertemuanTotal === 0
                  ? "Klik untuk buat pertemuan & catat jurnal"
                  : progressMetrics.heroJurnalUnmarked === 0
                    ? "✓ Semua jurnal pertemuan tercatat"
                    : `kurang ${progressMetrics.heroJurnalUnmarked} belum dicatat`}
              </span>
            </Link>
          )}
        </div>
      )}

      {/* Main Grid Dashboard */}
      <div className={showGuideCard ? "grid-cols-2" : "grid-cols-1"} style={{ alignItems: "start" }}>
        
        {/* Left Side: Recent Classes */}
        <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            <h4 style={{ fontSize: "1.2rem", fontWeight: "700", margin: 0 }}>📚 Kelas Aktif Terbaru</h4>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              {hasGraduatedGuide && (
                <button
                  type="button"
                  onClick={() => setShowManualGuide((v) => !v)}
                  style={{
                    padding: "4px 10px",
                    borderRadius: "999px",
                    fontSize: "0.74rem",
                    fontWeight: "700",
                    fontFamily: "inherit",
                    cursor: "pointer",
                    border: showManualGuide ? "1px solid var(--primary)" : "1px solid var(--border-color)",
                    backgroundColor: showManualGuide ? "var(--primary-glow)" : "var(--bg-tertiary)",
                    color: showManualGuide ? "var(--primary)" : "var(--text-secondary)",
                    whiteSpace: "nowrap",
                  }}
                >
                  {showManualGuide ? "✕ Tutup Panduan" : "❓ Panduan"}
                </button>
              )}
              <Link href="/guru/kelas" style={{ fontSize: "0.85rem", fontWeight: "600" }}>Lihat Semua →</Link>
            </div>
          </div>

          {recentClasses.length > 0 ? (
            <div
              style={
                showGuideCard
                  ? { display: "flex", flexDirection: "column", gap: "12px" }
                  : { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "12px" }
              }
            >
              {recentClasses.map((kelas) => (
                <div
                  key={kelas.id}
                  className="clickable-recent-card"
                  role="button"
                  tabIndex={0}
                  onClick={() => router.push(`/guru/kelas/${kelas.id}`)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      router.push(`/guru/kelas/${kelas.id}`);
                    }
                  }}
                  style={{
                    padding: "16px",
                    borderRadius: "var(--radius-sm)",
                    backgroundColor: "var(--bg-tertiary)",
                    border: "1px solid var(--border-color)",
                    display: "flex",
                    flexDirection: "column"
                  }}
                >
                  <div style={{ display: "flex", flexDirection: "column", width: "100%" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px" }}>
                      <h5 style={{ 
                        fontSize: "clamp(1.2rem, 4vw, 1.35rem)", 
                        fontWeight: "900", 
                        margin: 0, 
                        lineHeight: 1.2,
                        letterSpacing: "-0.02em",
                        background: "linear-gradient(90deg, var(--primary), #8b5cf6)",
                        WebkitBackgroundClip: "text",
                        WebkitTextFillColor: "transparent",
                        display: "inline-block"
                      }}>
                        {kelas.nama}
                      </h5>
                      <span style={{ fontSize: "0.7rem", fontWeight: "700", backgroundColor: "var(--primary-glow)", color: "var(--primary)", padding: "2px 8px", borderRadius: "10px", flexShrink: 0 }}>
                        {kelas.siswa.length} Siswa
                      </span>
                    </div>
                    <p style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: "6px", margin: "6px 0 0 0", lineHeight: 1.4 }}>
                      <strong style={{ color: "var(--text-secondary)" }}>{kelas.mataPelajaran || 'Informatika'}</strong> &bull; TA: {kelas.tahunAjaran} ({kelas.semester || "Ganjil"})
                      {basePhase === "awal" && ((kelas.siswa?.length || 0) === 0 || (kelas.kolomNilai?.length || 0) === 0) && (
                        <span style={{ marginLeft: "6px", fontSize: "0.68rem", fontWeight: "700", color: "#d97706" }}>• Perlu Setup</span>
                      )}
                    </p>
                  </div>
                  
                  <div style={{ display: "flex", gap: "8px", marginTop: "12px", width: "100%", flexWrap: "wrap" }} onClick={(e) => e.stopPropagation()}>
                    <Link href={`/guru/kelas/${kelas.id}`} className="btn btn-primary recent-card-btn" style={{ flex: 1, justifyContent: "center", padding: "8px 12px", fontSize: "0.8rem", fontWeight: "700", textDecoration: "none" }}>
                      📝 Isi Nilai
                    </Link>
                    <Link href={`/guru/kelas/${kelas.id}?action=quick-attendance`} className="btn" style={{ flex: 1, justifyContent: "center", padding: "8px 12px", fontSize: "0.8rem", backgroundColor: "var(--success)", color: "white", border: "none", fontWeight: "700", display: "flex", alignItems: "center", gap: "6px", textDecoration: "none" }}>
                      ✅ Absen
                    </Link>
                    {basePhase === "akhir" && (
                      <Link href={`/guru/kelas/${kelas.id}?action=export`} className="btn btn-secondary" style={{ flex: 1, justifyContent: "center", padding: "8px 12px", fontSize: "0.8rem", fontWeight: "700", textDecoration: "none", borderColor: "rgba(139, 92, 246, 0.45)", color: "#8b5cf6" }}>
                        🖨️ Ekspor
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ padding: "40px 20px", textAlign: "center", backgroundColor: "var(--bg-tertiary)", borderRadius: "var(--radius-md)", border: "2px dashed var(--primary-glow)", display: "flex", flexDirection: "column", alignItems: "center", gap: "16px" }}>
              <div style={{ fontSize: "3.5rem", marginBottom: "8px", filter: "drop-shadow(0 4px 10px rgba(0,0,0,0.1))" }}>🏫</div>
              <h5 style={{ fontSize: "1.25rem", fontWeight: "800", color: "var(--text-primary)" }}>Belum Ada Kelas</h5>
              <p style={{ color: "var(--text-secondary)", maxWidth: "350px", fontSize: "0.9rem", lineHeight: "1.5" }}>
                Mari mulai langkah pertama Anda dengan mendaftarkan kelas baru untuk tahun ajaran ini.
              </p>
              <Link href="/guru/kelas" className="btn btn-primary" style={{ marginTop: "8px", padding: "12px 28px", fontSize: "1rem", fontWeight: "700", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: "8px", borderRadius: "99px", boxShadow: "0 8px 20px var(--primary-glow)", transition: "transform 0.2s" }} onMouseOver={(e) => e.currentTarget.style.transform = "scale(1.05)"} onMouseOut={(e) => e.currentTarget.style.transform = "scale(1)"}>
                ➕ Buat Kelas Pertamamu
              </Link>
            </div>
          )}
        </div>

        {/* Right Side: Quick Guides & Steps (Graduation Pattern: collapses once teacher has active graded classes) */}
        {showGuideCard && (
          <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
              <h4 style={{ fontSize: "1.2rem", fontWeight: "700", margin: 0 }}>{currentGuide.heading}</h4>
              {hasGraduatedGuide && (
                <button
                  type="button"
                  onClick={() => setShowManualGuide(false)}
                  aria-label="Tutup panduan"
                  style={{
                    background: "var(--bg-tertiary)",
                    border: "1px solid var(--border-color)",
                    borderRadius: "8px",
                    width: "28px",
                    height: "28px",
                    cursor: "pointer",
                    color: "var(--text-secondary)",
                    fontSize: "0.82rem",
                    fontWeight: "700",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  ✕
                </button>
              )}
            </div>
          
          <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
            {currentGuide.steps.map((step, idx) => (
              <div key={step.title} style={{ display: "flex", gap: "16px" }}>
                <div style={{ width: "28px", height: "28px", borderRadius: "50%", backgroundColor: phaseMeta.bg, color: phaseMeta.color, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: "800", fontSize: "0.85rem", flexShrink: 0 }}>
                  {idx + 1}
                </div>
                <div>
                  <h5 style={{ fontSize: "0.9rem", fontWeight: "700" }}>{step.title}</h5>
                  <p style={{ fontSize: "0.8rem", color: "var(--text-secondary)", marginTop: "2px" }}>
                    {step.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {((basePhase === "awal" && (readiness.olderSemesterClassCount > 0 || readiness.classesNeedingSetup > 0)) || basePhase === "akhir") && (
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", paddingTop: "12px", borderTop: "1px solid var(--border-color)" }}>
              {basePhase === "awal" && readiness.olderSemesterClassCount > 0 && (
                <Link href="/guru/arsip" className="btn btn-secondary" style={{ padding: "5px 10px", fontSize: "0.76rem", fontWeight: "700", textDecoration: "none" }}>
                  📁 Arsipkan {readiness.olderSemesterClassCount} Kelas Lama
                </Link>
              )}
              {basePhase === "awal" && readiness.classesNeedingSetup > 0 && (
                <Link href="/guru/kelas" className="btn btn-secondary" style={{ padding: "5px 10px", fontSize: "0.76rem", fontWeight: "700", textDecoration: "none" }}>
                  ⚙️ Lengkapi {readiness.classesNeedingSetup} Kelas
                </Link>
              )}
              {basePhase === "akhir" && (
                <>
                  <Link href="/guru/remedial" className="btn btn-secondary" style={{ padding: "5px 10px", fontSize: "0.76rem", fontWeight: "700", textDecoration: "none" }}>
                    ✨ Posko Remedial{readiness.belowKkmCount > 0 ? ` (${readiness.belowKkmCount})` : ""}
                  </Link>
                  {guruProfile?.username?.toLowerCase() === "shoofian" ? (
                    <Link href="/guru/laporan" className="btn btn-secondary" style={{ padding: "5px 10px", fontSize: "0.76rem", fontWeight: "700", textDecoration: "none" }}>
                      🖨️ Cetak Laporan
                    </Link>
                  ) : (
                    <Link href="/guru/kelas" className="btn btn-secondary" style={{ padding: "5px 10px", fontSize: "0.76rem", fontWeight: "700", textDecoration: "none" }}>
                      📊 Buka Daftar Kelas
                    </Link>
                  )}
                  <Link href="/guru/erapor" className="btn btn-secondary" style={{ padding: "5px 10px", fontSize: "0.76rem", fontWeight: "700", textDecoration: "none" }}>
                    📄 e-Rapor
                  </Link>
                </>
              )}
            </div>
          )}
          </div>
        )}

      </div>

      {/* Priority 6: Seksi Dokumen Siap Cetak */}
      <section className="glass-card" style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "8px" }}>
          <div>
            <h4 style={{ fontSize: "1.2rem", fontWeight: "700", margin: 0 }}>🖨️ Dokumen Siap Cetak</h4>
            <p style={{ margin: "4px 0 0", fontSize: "0.82rem", color: "var(--text-secondary)", lineHeight: 1.45 }}>
              Format resmi dengan kop surat sekolah, siap tanda tangan kepala sekolah &amp; guru
              {heroClass ? ` — pintasan aktif untuk kelas ${heroClass.nama}.` : "."}
            </p>
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: "12px",
          }}
        >
          <Link
            href={heroClass ? `/guru/kelas/${heroClass.id}?action=export` : "/guru/kelas"}
            className="dash-doc-card"
          >
            <span style={{ fontSize: "1.5rem" }}>📊</span>
            <strong style={{ fontSize: "0.94rem", color: "var(--text-primary)" }}>Rekap Nilai &amp; Absensi</strong>
            <span style={{ fontSize: "0.78rem", color: "var(--text-secondary)", lineHeight: 1.45 }}>
              Lembar nilai &amp; kehadiran kelas, siap cetak PDF atau unduh Excel.
            </span>
            <span style={{ fontSize: "0.76rem", fontWeight: "700", color: "var(--primary)", marginTop: "auto", paddingTop: "4px" }}>
              Buka Cetak &amp; Ekspor →
            </span>
          </Link>

          <Link
            href={heroClass ? `/guru/kelas/${heroClass.id}?action=jurnal` : "/guru/kelas"}
            className="dash-doc-card"
          >
            <span style={{ fontSize: "1.5rem" }}>📖</span>
            <strong style={{ fontSize: "0.94rem", color: "var(--text-primary)" }}>Jurnal Mengajar (PDF)</strong>
            <span style={{ fontSize: "0.78rem", color: "var(--text-secondary)", lineHeight: 1.45 }}>
              Otomatis memuat materi, status pertemuan &amp; daftar siswa tidak hadir.
            </span>
            <span style={{ fontSize: "0.76rem", fontWeight: "700", color: "var(--primary)", marginTop: "auto", paddingTop: "4px" }}>
              Buka Jurnal Mengajar →
            </span>
          </Link>

          <Link
            href={heroClass ? `/guru/kelas/${heroClass.id}?action=qr-card` : "/guru/kelas"}
            className="dash-doc-card"
          >
            <span style={{ fontSize: "1.5rem" }}>📇</span>
            <strong style={{ fontSize: "0.94rem", color: "var(--text-primary)" }}>Kartu QR Presensi</strong>
            <span style={{ fontSize: "0.78rem", color: "var(--text-secondary)", lineHeight: 1.45 }}>
              Kartu identitas &amp; QR Code siswa untuk pemindaian cepat di kelas.
            </span>
            <span style={{ fontSize: "0.76rem", fontWeight: "700", color: "var(--primary)", marginTop: "auto", paddingTop: "4px" }}>
              Cetak Kartu QR →
            </span>
          </Link>

          {isWalikelas && (
            <Link href="/guru/erapor" className="dash-doc-card">
              <span style={{ fontSize: "1.5rem" }}>📄</span>
              <strong style={{ fontSize: "0.94rem", color: "var(--text-primary)" }}>e-Rapor &amp; Biodata Siswa</strong>
              <span style={{ fontSize: "0.78rem", color: "var(--text-secondary)", lineHeight: 1.45 }}>
                Rapor Kurikulum Merdeka kelas {guruProfile.walikelas_tingkatan} {guruProfile.walikelas_rombel_nama}, cetak satuan atau massal.
              </span>
              <span style={{ fontSize: "0.76rem", fontWeight: "700", color: "var(--primary)", marginTop: "auto", paddingTop: "4px" }}>
                Buka e-Rapor →
              </span>
            </Link>
          )}
        </div>
      </section>
    </div>
    </>
  );
}
