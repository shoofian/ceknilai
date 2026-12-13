"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { formatNormConfigSummary, isValidNormConfig } from "@/lib/normalisasi";
import { getStudentBonusFinalPoints } from "@/lib/bonusStars";
import { scanClassPreFlightAnomalies } from "@/lib/klarifikasi";
import { usePrivacyMask } from "@/components/PrivacyMaskContext";

export default function ClassClosingWizardModal({
  isOpen,
  onClose,
  kelas,
  totalBobot,
  getColScore,
  onOpenKolom,
  onOpenClarifications,
  onOpenNorm,
  onTogglePublish,
  onOpenCetakEkspor,
}) {
  const { maskName } = usePrivacyMask();
  const [showAnomalies, setShowAnomalies] = useState(false);

  const status = useMemo(() => {
    if (!kelas) return null;
    const siswaList = kelas.siswa || [];
    const kolomList = kelas.kolomNilai || [];
    const skema = kelas.skemaPenilaian || {};
    const kkm = Number(skema.kkm ?? 75);
    const maxCap = Number(skema.maxCap) || 100;

    let missingStudents = 0;
    let openTickets = 0;
    let katrolCount = 0;
    let normCount = 0;
    let belowKkmCount = 0;

    siswaList.forEach((s) => {
      let filled = 0;
      let totalNilaiTerisi = 0;
      kolomList.forEach((col) => {
        const res = getColScore(s, col, null);
        if (res.isAllFilled) filled++;
        if (res.isFilled) {
          totalNilaiTerisi += res.score * ((Number(col.bobot) || 0) / 100);
        }
      });
      if (filled < kolomList.length) missingStudents++;

      const bonusPts = getStudentBonusFinalPoints(s.nilai, skema);
      const katrol = Number(s.nilai?._katrol) || 0;
      const norm = Number(s.nilai?._norm) || 0;
      const finalScore = Math.min(maxCap, Math.max(0, totalNilaiTerisi + katrol + norm + bonusPts));
      if (kolomList.length > 0 && finalScore < kkm) belowKkmCount++;

      const tickets = Array.isArray(s.nilai?._klarifikasi) ? s.nilai._klarifikasi : [];
      openTickets += tickets.filter((t) => t.status === "menunggu" || t.status === "diproses").length;

      if (katrol !== 0) katrolCount++;
      if (norm !== 0) normCount++;
    });

    const savedNorm = isValidNormConfig(skema.normConfig) ? formatNormConfigSummary(skema.normConfig) : null;
    const anomalies = scanClassPreFlightAnomalies(kelas);

    return {
      studentCount: siswaList.length,
      bobotReady: totalBobot === 100,
      missingStudents,
      openTickets,
      belowKkmCount,
      kkm,
      savedNorm,
      normCount,
      katrolCount,
      anomalies,
      isPublished: Boolean(kelas.isNilaiAkhirGenerated),
    };
  }, [kelas, totalBobot, getColScore]);

  if (!isOpen || !status) return null;

  const step1Done = status.bobotReady && status.missingStudents === 0 && status.openTickets === 0;
  const step2Done = status.belowKkmCount === 0;
  const step3Done = Boolean(status.savedNorm || status.normCount > 0 || status.katrolCount > 0);
  const step4Done = status.isPublished;

  return (
    <div
      onClick={onClose}
      style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.6)", backdropFilter: "blur(4px)", zIndex: 1300, display: "flex", alignItems: "center", justifyContent: "center", padding: "14px" }}
      className="animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-card"
        style={{ width: "100%", maxWidth: "660px", maxHeight: "90dvh", padding: 0, display: "flex", flexDirection: "column", overflow: "hidden", backgroundColor: "var(--bg-primary)" }}
      >
        <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--border-color)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", backgroundColor: "var(--bg-tertiary)" }}>
          <div>
            <h3 style={{ margin: 0, fontSize: "1.15rem", fontWeight: "800" }}>
              🧭 Alur Akhir Semester — {kelas.nama}
            </h3>
            <p style={{ margin: "2px 0 0 0", fontSize: "0.76rem", color: "var(--text-secondary)" }}>
              Panduan berurutan agar nilai lengkap, adil, dan siap dipublikasikan tanpa salah langkah.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Tutup wizard" style={{ background: "none", border: "none", fontSize: "1.2rem", cursor: "pointer", color: "var(--text-muted)" }}>
            ✕
          </button>
        </div>

        <div style={{ padding: "16px 20px", overflowY: "auto", flex: 1, display: "flex", flexDirection: "column", gap: "12px" }}>
          {/* STEP 1 */}
          <div style={{ padding: "12px 14px", borderRadius: "10px", border: `1px solid ${step1Done ? "rgba(16,185,129,0.35)" : "rgba(245,158,11,0.35)"}`, backgroundColor: step1Done ? "rgba(16,185,129,0.06)" : "var(--bg-secondary)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 260px" }}>
              <div style={{ fontSize: "0.84rem", fontWeight: "800", color: step1Done ? "#059669" : "var(--text-primary)" }}>
                {step1Done ? "✅" : "1️⃣"} Langkah 1: Kelengkapan Bobot, Nilai &amp; Tiket Klarifikasi
              </div>
              <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", marginTop: "3px", lineHeight: 1.45 }}>
                • Total bobot: <strong>{totalBobot}%</strong> {status.bobotReady ? "(Pas 100%)" : "(Harus 100%)"}<br />
                • Siswa nilai belum lengkap: <strong>{status.missingStudents}</strong> dari {status.studentCount} siswa<br />
                • Tiket klarifikasi menunggu: <strong>{status.openTickets}</strong>
              </div>
            </div>
            <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
              {!status.bobotReady && (
                <button type="button" onClick={() => { onClose(); onOpenKolom(); }} className="btn btn-secondary" style={{ padding: "6px 10px", fontSize: "0.74rem", fontWeight: "700" }}>
                  Atur Bobot →
                </button>
              )}
              {status.openTickets > 0 && (
                <button type="button" onClick={() => { onClose(); onOpenClarifications(); }} className="btn btn-primary" style={{ padding: "6px 10px", fontSize: "0.74rem", fontWeight: "700" }}>
                  📩 Tanggapi Tiket ({status.openTickets})
                </button>
              )}
            </div>

            {status.anomalies?.totalWarnings > 0 && (
              <div style={{ flexBasis: "100%", marginTop: "4px" }}>
                <button
                  type="button"
                  onClick={() => setShowAnomalies((v) => !v)}
                  style={{
                    width: "100%",
                    textAlign: "left",
                    padding: "8px 10px",
                    borderRadius: "8px",
                    border: "1px solid rgba(245, 158, 11, 0.38)",
                    backgroundColor: "rgba(245, 158, 11, 0.1)",
                    color: "#b45309",
                    fontSize: "0.74rem",
                    fontWeight: "700",
                    cursor: "pointer",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "8px",
                  }}
                >
                  <span>
                    🔎 Deteksi Pra-Publikasi: {status.anomalies.totalWarnings} kejanggalan berpotensi salah input
                  </span>
                  <span style={{ whiteSpace: "nowrap", textDecoration: "underline" }}>
                    {showAnomalies ? "Sembunyikan ▲" : "Lihat Rincian ▼"}
                  </span>
                </button>

                {showAnomalies && (
                  <div
                    style={{
                      marginTop: "6px",
                      padding: "10px 12px",
                      borderRadius: "8px",
                      backgroundColor: "var(--bg-primary)",
                      border: "1px solid rgba(245, 158, 11, 0.3)",
                      display: "flex",
                      flexDirection: "column",
                      gap: "8px",
                      fontSize: "0.73rem",
                      color: "var(--text-secondary)",
                    }}
                  >
                    <div style={{ fontSize: "0.71rem", color: "var(--text-muted)" }}>
                      Pemeriksaan otomatis ini bersifat saran untuk mencegah tiket salah input setelah nilai dipublikasikan.
                    </div>
                    {(() => {
                      const items = [];
                      status.anomalies.typoSuspects.forEach((it) =>
                        items.push({
                          key: `typo-${it.nisn}-${it.colName}`,
                          tag: "Indikasi Typo Satuan",
                          color: "#d97706",
                          text: `${maskName(it.studentName)} — ${it.colName}: nilai ${it.score} (rata-rata kelas ${it.classAvg})`,
                        })
                      );
                      status.anomalies.zeroSuspects.forEach((it) =>
                        items.push({
                          key: `zero-${it.nisn}-${it.colName}`,
                          tag: "Nilai 0 Mencurigakan",
                          color: "#dc2626",
                          text: `${maskName(it.studentName)} — ${it.colName}: bernilai 0 (rata-rata kelas ${it.classAvg})`,
                        })
                      );
                      status.anomalies.attendanceContradictions.forEach((it) =>
                        items.push({
                          key: `att-${it.nisn}`,
                          tag: "Hadir Rajin Tapi Nilai Kosong",
                          color: "#2563eb",
                          text: `${maskName(it.studentName)} — kehadiran ${it.attendancePct}%, namun ${it.blankMajorCount} kolom utama masih kosong`,
                        })
                      );
                      const visibleItems = items.slice(0, 8);
                      return (
                        <>
                          <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                            {visibleItems.map((row) => (
                              <div
                                key={row.key}
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: "6px",
                                  flexWrap: "wrap",
                                  lineHeight: 1.4,
                                }}
                              >
                                <span
                                  style={{
                                    fontSize: "0.65rem",
                                    fontWeight: "800",
                                    padding: "1px 6px",
                                    borderRadius: "999px",
                                    backgroundColor: "var(--bg-secondary)",
                                    border: "1px solid var(--border-color)",
                                    color: row.color,
                                  }}
                                >
                                  {row.tag}
                                </span>
                                <span style={{ color: "var(--text-primary)" }}>{row.text}</span>
                              </div>
                            ))}
                          </div>
                          {items.length > 8 && (
                            <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", fontStyle: "italic" }}>
                              +{items.length - 8} temuan lainnya... Periksa di tabel nilai kelas.
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* STEP 2 */}
          <div style={{ padding: "12px 14px", borderRadius: "10px", border: `1px solid ${step2Done ? "rgba(16,185,129,0.35)" : "var(--border-color)"}`, backgroundColor: step2Done ? "rgba(16,185,129,0.06)" : "var(--bg-secondary)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 260px" }}>
              <div style={{ fontSize: "0.84rem", fontWeight: "800", color: step2Done ? "#059669" : "var(--text-primary)" }}>
                {step2Done ? "✅" : "2️⃣"} Langkah 2: Hak Remedial Siswa (&lt; KKM {status.kkm})
              </div>
              <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", marginTop: "3px", lineHeight: 1.45 }}>
                {status.belowKkmCount === 0
                  ? "Seluruh siswa di kelas ini sudah tuntas di atas KKM."
                  : `Saat ini ada ${status.belowKkmCount} siswa dengan nilai akhir di bawah KKM (${status.kkm}). Disarankan selesaikan remedial sebelum normalisasi.`}
              </div>
            </div>
            <Link href="/guru/remedial" className="btn btn-secondary" style={{ padding: "6px 12px", fontSize: "0.74rem", fontWeight: "700", textDecoration: "none" }}>
              ✨ Pusat Remedial →
            </Link>
          </div>

          {/* STEP 3 */}
          <div style={{ padding: "12px 14px", borderRadius: "10px", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-secondary)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 260px" }}>
              <div style={{ fontSize: "0.84rem", fontWeight: "800", color: "var(--text-primary)" }}>
                {step3Done ? "✅" : "3️⃣"} Langkah 3: Penyesuaian Kelas (Opsional)
              </div>
              <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", marginTop: "3px", lineHeight: 1.45 }}>
                {status.savedNorm
                  ? `Normalisasi aktif: ${status.savedNorm} (${status.normCount} siswa).`
                  : "Belum ada normalisasi sekelas. Gunakan bila soal terlalu sulit atau nilai rata-rata kelas terlalu rendah."}
                {status.katrolCount > 0 ? ` • Katrol individu aktif pada ${status.katrolCount} siswa.` : ""}
              </div>
            </div>
            <button
              type="button"
              disabled={kelas.archived}
              onClick={() => { onClose(); onOpenNorm(); }}
              className="btn btn-secondary"
              style={{ padding: "6px 12px", fontSize: "0.74rem", fontWeight: "700", opacity: kelas.archived ? 0.5 : 1 }}
            >
              ⚖️ Buka Normalisasi
            </button>
          </div>

          {/* STEP 4 */}
          <div style={{ padding: "12px 14px", borderRadius: "10px", border: `1px solid ${step4Done ? "rgba(16,185,129,0.35)" : "rgba(59,130,246,0.35)"}`, backgroundColor: step4Done ? "rgba(16,185,129,0.06)" : "rgba(59,130,246,0.05)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 260px" }}>
              <div style={{ fontSize: "0.84rem", fontWeight: "800", color: step4Done ? "#059669" : "var(--primary)" }}>
                {step4Done ? "✅" : "4️⃣"} Langkah 4: Publikasi Rapor &amp; Sinkron E-Rapor
              </div>
              <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", marginTop: "3px", lineHeight: 1.45 }}>
                Status portal siswa: <strong>{status.isPublished ? "🌐 Nilai Akhir Sudah Ditampilkan" : "🔒 Masih Disembunyikan (Privat)"}</strong>.
              </div>
            </div>
            <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={(e) => { onTogglePublish(e); }}
                className={status.isPublished ? "btn btn-secondary" : "btn btn-primary"}
                style={{ padding: "6px 12px", fontSize: "0.74rem", fontWeight: "700" }}
              >
                {status.isPublished ? "🔒 Sembunyikan" : "🚀 Tampilkan Nilai"}
              </button>
              <button
                type="button"
                onClick={() => { onClose(); onOpenCetakEkspor(); }}
                className="btn btn-secondary"
                style={{ padding: "6px 12px", fontSize: "0.74rem", fontWeight: "700" }}
              >
                🖨️ Ekspor &amp; E-Rapor
              </button>
            </div>
          </div>
        </div>

        <div style={{ padding: "12px 20px", borderTop: "1px solid var(--border-color)", display: "flex", justifyContent: "space-between", alignItems: "center", backgroundColor: "var(--bg-secondary)" }}>
          <span style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>
            Kelas: {kelas.nama} • {status.studentCount} siswa
          </span>
          <button type="button" onClick={onClose} className="btn btn-primary" style={{ padding: "7px 16px", fontSize: "0.82rem" }}>
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
}
