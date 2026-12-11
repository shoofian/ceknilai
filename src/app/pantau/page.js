"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { formatScore } from "@/lib/gradeFormat";

function PantauContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("t") || "";

  const [metaLoading, setMetaLoading] = useState(true);
  const [metaError, setMetaError] = useState("");
  const [metaInfo, setMetaInfo] = useState(null);

  const [passcode, setPasscode] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState("");
  const [report, setReport] = useState(null);

  useEffect(() => {
    let active = true;
    if (!token) return;

    fetch("/api/pantau", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "meta", token }),
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Tautan tidak aktif.");
        return data;
      })
      .then((data) => {
        if (!active) return;
        setMetaInfo(data);
        setMetaLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setMetaError(err.message || "Tautan pantau tidak dapat dibuka.");
        setMetaLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  const handleUnlock = async (e) => {
    e.preventDefault();
    const clean = passcode.replace(/\D/g, "").slice(0, 4);
    if (clean.length !== 4) {
      setUnlockError("Masukkan 4 digit kode akses dari siswa/guru.");
      return;
    }
    setUnlocking(true);
    setUnlockError("");
    try {
      const res = await fetch("/api/pantau", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "unlock", token, passcode: clean }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Kode akses salah.");
      setReport(data);
    } catch (err) {
      setUnlockError(err.message || "Gagal membuka laporan.");
    } finally {
      setUnlocking(false);
    }
  };

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg-primary)", padding: "20px 14px 48px" }}>
      <div style={{ maxWidth: "740px", margin: "0 auto", display: "flex", flexDirection: "column", gap: "16px" }}>
        {/* Header Bar */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
          <Link href="/" style={{ display: "inline-flex", alignItems: "center", gap: "8px", textDecoration: "none", color: "var(--text-primary)", fontWeight: "800", fontSize: "1.05rem" }}>
            <span>👨‍👩‍👧</span>
            <span>Kartu Pantau Orang Tua • CekNilai</span>
          </Link>
          <span style={{ fontSize: "0.72rem", fontWeight: "700", padding: "4px 10px", borderRadius: "999px", backgroundColor: "rgba(16, 185, 129, 0.12)", color: "#059669" }}>
            🔒 Mode Baca-Saja
          </span>
        </div>

        {!token ? (
          <div className="glass-card" style={{ padding: "32px 20px", textAlign: "center", border: "1px solid rgba(239, 68, 68, 0.3)" }}>
            <div style={{ fontSize: "2rem", marginBottom: "8px" }}>🔒</div>
            <h2 style={{ fontSize: "1.15rem", fontWeight: "800", margin: "0 0 6px 0" }}>Tautan Tidak Valid</h2>
            <p style={{ margin: "0 0 16px 0", fontSize: "0.86rem", color: "var(--text-secondary)", lineHeight: 1.5 }}>
              Tautan pantau tidak memiliki kode akses. Minta tautan baru dari siswa atau guru kelas.
            </p>
            <Link href="/" className="btn btn-primary" style={{ textDecoration: "none", padding: "8px 18px", fontSize: "0.85rem" }}>
              Buka Portal Siswa
            </Link>
          </div>
        ) : metaLoading ? (
          <div className="glass-card" style={{ padding: "40px 20px", textAlign: "center" }}>
            <div style={{ fontSize: "1.6rem", marginBottom: "8px" }}>⏳</div>
            <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--text-secondary)" }}>Memeriksa tautan pantau siswa...</p>
          </div>
        ) : metaError ? (
          <div className="glass-card" style={{ padding: "32px 20px", textAlign: "center", border: "1px solid rgba(239, 68, 68, 0.3)" }}>
            <div style={{ fontSize: "2rem", marginBottom: "8px" }}>🔒</div>
            <h2 style={{ fontSize: "1.15rem", fontWeight: "800", margin: "0 0 6px 0" }}>Tautan Tidak Aktif</h2>
            <p style={{ margin: "0 0 16px 0", fontSize: "0.86rem", color: "var(--text-secondary)", lineHeight: 1.5 }}>{metaError}</p>
            <Link href="/" className="btn btn-primary" style={{ textDecoration: "none", padding: "8px 18px", fontSize: "0.85rem" }}>
              Buka Portal Siswa
            </Link>
          </div>
        ) : !report ? (
          <div className="glass-card animate-fade-in" style={{ padding: "24px", maxWidth: "440px", margin: "20px auto 0", width: "100%" }}>
            <div style={{ textAlign: "center", marginBottom: "18px" }}>
              <div style={{ fontSize: "2.2rem", marginBottom: "6px" }}>🔑</div>
              <h1 style={{ fontSize: "1.2rem", fontWeight: "800", margin: "0 0 4px 0" }}>Verifikasi Kode Akses Orang Tua</h1>
              <p style={{ fontSize: "0.82rem", color: "var(--text-secondary)", margin: 0, lineHeight: 1.45 }}>
                Laporan perkembangan untuk <strong>{metaInfo?.maskedName}</strong>
                {metaInfo?.classesLabel ? ` (${metaInfo.classesLabel})` : ""}.
              </p>
            </div>

            {unlockError && (
              <div role="alert" style={{ padding: "8px 12px", borderRadius: "8px", backgroundColor: "rgba(239, 68, 68, 0.1)", border: "1px solid rgba(239, 68, 68, 0.3)", color: "#dc2626", fontSize: "0.8rem", fontWeight: "600", marginBottom: "12px" }}>
                {unlockError}
              </div>
            )}

            <form onSubmit={handleUnlock} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <div>
                <label htmlFor="parent-pin" style={{ display: "block", fontSize: "0.78rem", fontWeight: "700", color: "var(--text-secondary)", marginBottom: "6px" }}>
                  Kode Akses (4 Digit)
                </label>
                <input
                  id="parent-pin"
                  type="tel"
                  inputMode="numeric"
                  maxLength={4}
                  autoFocus
                  placeholder="••••"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  className="form-input"
                  style={{ textAlign: "center", fontSize: "1.5rem", fontWeight: "800", letterSpacing: "8px", padding: "10px 14px" }}
                />
              </div>
              <button type="submit" disabled={unlocking} className="btn btn-primary" style={{ padding: "11px", fontWeight: "800", fontSize: "0.9rem" }}>
                {unlocking ? "Membuka Laporan..." : "🔓 Lihat Laporan Perkembangan"}
              </button>
            </form>
          </div>
        ) : (
          <div className="animate-fade-in" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            {/* Student Banner */}
            <div className="glass-card" style={{ padding: "18px 20px", borderLeft: "4px solid var(--primary)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "10px" }}>
                <div>
                  <div style={{ fontSize: "0.72rem", fontWeight: "700", textTransform: "uppercase", color: "var(--primary)" }}>
                    Ringkasan Pendampingan Belajar
                  </div>
                  <h1 style={{ fontSize: "1.35rem", fontWeight: "800", margin: "2px 0 4px 0" }}>{report.studentName}</h1>
                  <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>
                    NISN: <span style={{ fontFamily: "monospace", fontWeight: "700" }}>{report.nisn}</span>
                    {" "}• Diperbarui {new Date(report.generatedAt).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}
                  </div>
                </div>
                <span style={{ fontSize: "0.74rem", fontWeight: "700", padding: "4px 10px", borderRadius: "999px", backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border-color)", color: "var(--text-secondary)" }}>
                  {report.classes?.length || 0} Kelas / Mapel
                </span>
              </div>
            </div>

            {(report.classes || []).map((cls) => {
              const hasAttention = cls.kosongList.length > 0 || cls.belowKkmList.length > 0;
              return (
                <div key={cls.kelasId} className="glass-card" style={{ padding: "18px 20px", display: "flex", flexDirection: "column", gap: "12px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "10px", borderBottom: "1px solid var(--border-color)", paddingBottom: "10px" }}>
                    <div>
                      <div style={{ fontSize: "0.72rem", fontWeight: "700", color: "var(--primary)", textTransform: "uppercase" }}>
                        {cls.mataPelajaran} • Sem. {cls.semester} {cls.tahunAjaran}
                      </div>
                      <h2 style={{ fontSize: "1.12rem", fontWeight: "800", margin: "2px 0" }}>{cls.namaKelas}</h2>
                      <div style={{ fontSize: "0.78rem", color: "var(--text-secondary)" }}>
                        Guru: <strong>{cls.guruNama}</strong> • KKM: <strong>{cls.kkm}</strong>
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                      {cls.rekapPresensi?.totalPertemuan > 0 && (
                        <div style={{ padding: "6px 10px", borderRadius: "8px", backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border-color)", textAlign: "center" }}>
                          <div style={{ fontSize: "0.62rem", fontWeight: "700", color: "var(--text-muted)" }}>KEHADIRAN</div>
                          <div style={{ fontSize: "1rem", fontWeight: "800", color: cls.rekapPresensi.persentase >= 80 ? "#059669" : "#d97706" }}>
                            {cls.rekapPresensi.persentase}%
                          </div>
                        </div>
                      )}
                      {cls.isNilaiAkhirGenerated && (
                        <div style={{ padding: "6px 12px", borderRadius: "8px", backgroundColor: Number(cls.nilaiAkhir) >= Number(cls.kkm) ? "rgba(16,185,129,0.1)" : "rgba(239,68,68,0.1)", border: `1px solid ${Number(cls.nilaiAkhir) >= Number(cls.kkm) ? "rgba(16,185,129,0.3)" : "rgba(239,68,68,0.3)"}`, textAlign: "center" }}>
                          <div style={{ fontSize: "0.62rem", fontWeight: "700", color: "var(--text-muted)" }}>NILAI AKHIR</div>
                          <div style={{ fontSize: "1.05rem", fontWeight: "800", color: Number(cls.nilaiAkhir) >= Number(cls.kkm) ? "#059669" : "#dc2626" }}>
                            {formatScore(cls.nilaiAkhir)} ({cls.predikat})
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Actionable Support Block for Parents */}
                  {hasAttention ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                      {cls.kosongList.length > 0 && (
                        <div style={{ padding: "10px 12px", borderRadius: "8px", backgroundColor: "rgba(245, 158, 11, 0.08)", border: "1px solid rgba(245, 158, 11, 0.3)" }}>
                          <div style={{ fontSize: "0.8rem", fontWeight: "800", color: "#b45309", marginBottom: "4px" }}>
                            ⚠️ Tugas / Nilai yang Perlu Dicek di Rumah ({cls.kosongList.length}):
                          </div>
                          <p style={{ margin: "0 0 6px 0", fontSize: "0.75rem", color: "var(--text-secondary)" }}>
                            Mayoritas teman sekelas sudah memiliki nilai pada bagian ini, mohon bantu ingatkan ananda untuk mengumpulkan/susulan:
                          </p>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                            {cls.kosongList.map((item) => (
                              <span key={item} style={{ fontSize: "0.72rem", fontWeight: "700", padding: "2px 8px", borderRadius: "999px", backgroundColor: "var(--bg-primary)", border: "1px solid rgba(245, 158, 11, 0.35)", color: "#b45309" }}>
                                {item}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {cls.belowKkmList.length > 0 && (
                        <div style={{ padding: "10px 12px", borderRadius: "8px", backgroundColor: "rgba(239, 68, 68, 0.06)", border: "1px solid rgba(239, 68, 68, 0.22)" }}>
                          <div style={{ fontSize: "0.8rem", fontWeight: "800", color: "#dc2626", marginBottom: "4px" }}>
                            📌 Materi yang Perlu Penguatan / Remedial ({cls.belowKkmList.length}):
                          </div>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                            {cls.belowKkmList.map((item) => (
                              <span key={item.nama} style={{ fontSize: "0.72rem", fontWeight: "700", padding: "2px 8px", borderRadius: "999px", backgroundColor: "var(--bg-primary)", border: "1px solid rgba(239, 68, 68, 0.3)", color: "#dc2626" }}>
                                {item.nama}: {typeof item.nilai === "number" ? formatScore(item.nilai) : item.nilai}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div style={{ padding: "10px 12px", borderRadius: "8px", backgroundColor: "rgba(16, 185, 129, 0.08)", border: "1px solid rgba(16, 185, 129, 0.25)", fontSize: "0.8rem", fontWeight: "700", color: "#059669" }}>
                      ✅ Semua komponen yang sudah dinilai dalam kondisi aman &amp; tidak ada tugas bolong.
                    </div>
                  )}

                  {/* Rekap komponen terisi & presensi */}
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 16px", fontSize: "0.76rem", color: "var(--text-secondary)" }}>
                    <span>📝 Progres penilaian: <strong>{cls.jumlahAspekTerisi}/{cls.totalAspekCount}</strong> komponen</span>
                    {cls.rekapPresensi?.totalPertemuan > 0 && (
                      <span>
                        📅 Hadir <strong>{cls.rekapPresensi.summary.H}/{cls.rekapPresensi.totalPertemuan}</strong>
                        {cls.rekapPresensi.summary.A > 0 ? ` (Alpha: ${cls.rekapPresensi.summary.A})` : ""}
                      </span>
                    )}
                    {cls.bonusStars > 0 && <span>⭐ Keaktifan: <strong>{cls.bonusStars} bintang</strong></span>}
                  </div>

                  {cls.catatanGuru && (
                    <div style={{ padding: "8px 12px", borderRadius: "8px", backgroundColor: "var(--bg-secondary)", borderLeft: "3px solid #d97706", fontSize: "0.82rem", lineHeight: 1.45 }}>
                      <strong style={{ color: "#b45309" }}>Catatan Guru:</strong> &ldquo;{cls.catatanGuru}&rdquo;
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default function PantauPage() {
  return (
    <Suspense fallback={<div style={{ padding: "40px", textAlign: "center" }}>Memuat kartu pantau...</div>}>
      <PantauContent />
    </Suspense>
  );
}
