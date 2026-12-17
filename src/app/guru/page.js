"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import SemesterPhaseSelector, { useSemesterPhase } from "@/components/SemesterPhaseSelector";
import UserAvatar from "@/components/UserAvatar";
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
    overallAverage: null,
  });
  const [recentClasses, setRecentClasses] = useState([]);
  const [activeClassesList, setActiveClassesList] = useState([]);
  const { basePhase, meta: phaseMeta } = useSemesterPhase();

  const fetchDashboardData = useCallback(async () => {
    setLoading(true);
    setFetchError("");
    try {
      const [kelasRes, profilRes] = await Promise.all([
        fetch("/api/kelas?archived=all"),
        fetch("/api/profil").catch(() => null),
      ]);

      if (profilRes && profilRes.ok) {
        try {
          const profilData = await profilRes.json();
          setGuruProfile(profilData);
        } catch (_) {}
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
        overallAverage: average,
      });

      // Ambil maksimal 3 kelas aktif terakhir untuk ditampilkan di ringkasan
      setActiveClassesList(activeClasses);
      setRecentClasses(activeClasses.slice(0, 3));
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

      {/* Main Grid Dashboard */}
      <div className="grid-cols-2" style={{ alignItems: "start" }}>
        
        {/* Left Side: Recent Classes */}
        <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h4 style={{ fontSize: "1.2rem", fontWeight: "700" }}>📚 Kelas Aktif Terbaru</h4>
            <Link href="/guru/kelas" style={{ fontSize: "0.85rem", fontWeight: "600" }}>Lihat Semua →</Link>
          </div>

          {recentClasses.length > 0 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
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

        {/* Right Side: Quick Guides & Steps */}
        <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
          <h4 style={{ fontSize: "1.2rem", fontWeight: "700" }}>{currentGuide.heading}</h4>
          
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

      </div>
    </div>
    </>
  );
}
