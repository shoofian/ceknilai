"use client";

import { useState } from "react";
import Link from "next/link";
import html2canvas from "html2canvas";
import { downloadCanvasAsPdf } from "@/lib/canvasToPdf";

/**
 * Tab Laporan Kendala & Tindak Lanjut Wali Kelas:
 * Dilengkapi actionable quick-jump ke Fokus Siswa / Posko Remedial,
 * himbauan privasi siswa, serta ekspor PNG dan PDF dengan feedback loading aman.
 */
export default function KendalaTab({
  kelas,
  analyticsData,
  guruProfile,
  totalBobot,
  maskName,
  laporanKendalaMode,
  setLaporanKendalaMode,
  allKendalaKomponen,
  activeKendalaKomponenIds,
  isFilterKendalaActive,
  isFilterKendalaOpen,
  setIsFilterKendalaOpen,
  filterKendalaRef,
  toggleKendalaKomponen,
  selectAllKendalaKomponen,
  deselectAllKendalaKomponen,
  showStatusNilaiAkhir,
  setShowStatusNilaiAkhir,
  showKehadiran,
  setShowKehadiran,
  laporanTheme,
  setLaporanTheme,
  getVisibleProblematicStudents,
  onOpenFocusStudent,
  onOpenSkemaSettings,
  alertAsync,
}) {
  const [exportingFormat, setExportingFormat] = useState(null);
  const isExporting = exportingFormat !== null;

  const portalHost = "ceknilaimu.vercel.app";
  const kkmDisplay = analyticsData?.kkmVal !== null && analyticsData?.kkmVal !== undefined ? analyticsData.kkmVal : "Belum diatur";
  const isKkmConfigured = analyticsData?.kkmVal !== null && analyticsData?.kkmVal !== undefined;

  const isDark = laporanTheme === "dark";
  const visibleProblematicStudents = getVisibleProblematicStudents();

  const colors = {
    bg: isDark ? "#0f172a" : "#ffffff",
    textPrimary: isDark ? "#f8fafc" : "#0f172a",
    textSecondary: isDark ? "#94a3b8" : "#475569",
    textMuted: isDark ? "#64748b" : "#64748b",
    headerTitle: isDark ? "#38bdf8" : "#0284c7",
    subTitleGuru: isDark ? "#cbd5e1" : "#1e293b",
    borderDash: isDark ? "rgba(255,255,255,0.2)" : "rgba(15,23,42,0.15)",
    cardBg: isDark ? "rgba(255,255,255,0.02)" : "#f8fafc",
    cardBorder: isDark ? "rgba(255,255,255,0.05)" : "rgba(15,23,42,0.06)",
    tuntasBg: isDark ? "rgba(16, 185, 129, 0.03)" : "rgba(16, 185, 129, 0.04)",
    tuntasBorder: isDark ? "rgba(52, 211, 153, 0.15)" : "rgba(16, 185, 129, 0.2)",
    tuntasHeaderBg: isDark ? "rgba(16, 185, 129, 0.08)" : "rgba(16, 185, 129, 0.1)",
    tuntasText: isDark ? "#34d399" : "#059669",
    belumTuntasBg: isDark ? "rgba(239, 68, 68, 0.03)" : "rgba(239, 68, 68, 0.04)",
    belumTuntasBorder: isDark ? "rgba(248, 113, 113, 0.15)" : "rgba(239, 68, 68, 0.2)",
    belumTuntasHeaderBg: isDark ? "rgba(239, 68, 68, 0.08)" : "rgba(239, 68, 68, 0.1)",
    belumTuntasText: isDark ? "#fca5a5" : "#dc2626",
    listBorder: isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(15, 23, 42, 0.08)",
    attBg: isDark ? "rgba(0,0,0,0.25)" : "rgba(15,23,42,0.04)",
    attText: isDark ? "#94a3b8" : "#475569",
    kosongBg: isDark ? "rgba(251,191,36,0.08)" : "rgba(245,158,11,0.08)",
    kosongBorder: isDark ? "#fbbf24" : "#d97706",
    kosongText: isDark ? "#fcd34d" : "#b45309",
    kurangBg: isDark ? "rgba(239,68,68,0.12)" : "rgba(239,68,68,0.08)",
    kurangBorder: isDark ? "#ef4444" : "#dc2626",
    kurangText: isDark ? "#fca5a5" : "#b91c1c",
  };

  const handleCopyWhatsApp = async () => {
    const bodyText =
      visibleProblematicStudents.length === 0
        ? "Semua siswa telah tuntas dan melampaui KKM untuk komponen yang dipilih. 🎉"
        : laporanKendalaMode === "ringkas"
        ? visibleProblematicStudents
            .map((s, idx) => {
              const finalStatusText =
                showStatusNilaiAkhir && isKkmConfigured
                  ? ` • _${
                      totalBobot !== 100
                        ? "Nilai Akhir: Belum Lengkap (Bobot < 100%) ⚠️"
                        : s.finalScore >= analyticsData.kkmVal
                        ? "Nilai Akhir: Tuntas KKM ✅"
                        : "Nilai Akhir: Belum Tuntas ❌"
                    }_`
                  : "";
              return `${idx + 1}. *${maskName(s.nama)}* — ${s.filteredIssues.length} nilai belum tuntas${finalStatusText}`;
            })
            .join("\n")
        : visibleProblematicStudents
            .map((s, idx) => {
              let str = `*${idx + 1}. ${maskName(s.nama)}*`;
              if (showStatusNilaiAkhir && isKkmConfigured) {
                str += `\n_Status Nilai Akhir: ${
                  totalBobot !== 100
                    ? "Belum Lengkap (Bobot < 100%) ⚠️"
                    : s.finalScore >= analyticsData.kkmVal
                    ? "Sudah Tuntas KKM ✅"
                    : "Belum Tuntas ❌"
                }_`;
              }
              if (showKehadiran) {
                str += `\n_Kehadiran: H:${s.attSummary.H} I:${s.attSummary.I} S:${s.attSummary.S} A:${s.attSummary.A}_`;
              }
              if (s.filteredIssues.length > 0) {
                str += `\n${s.filteredIssues.map((i) => `- ${i.komponen || i.aspek}: ${i.status}`).join("\n")}`;
              }
              return str;
            })
            .join("\n\n");

    const privacyNotice = `🔒 *Catatan Privasi:* _Demi menjaga privasi siswa, laporan ini disarankan untuk tidak disebarkan di grup karena siswa sebenarnya dapat mengecek rincian nilainya secara privat di ${portalHost}._`;
    const introPortalNotice =
      visibleProblematicStudents.length > 0
        ? `${privacyNotice}\n💡 _Mohon bantuan Bapak/Ibu Wali Kelas untuk mendorong siswa berikut mengecek nilainya secara mandiri melalui portal tersebut._\n✅ _Siswa yang namanya tidak tercantum di daftar ini berarti nilai komponen/tugas dan nilai akhirnya sudah memenuhi KKM._\n\n`
        : `${privacyNotice}\n\n`;

    const headerText =
      laporanKendalaMode === "ringkas"
        ? `*Laporan Ringkas Kendala Akademik*\nMata Pelajaran: ${kelas.mataPelajaran}\nKelas: ${kelas.nama}\nGuru Pengampu: ${guruProfile?.nama || "-"}\nKKM: ${kkmDisplay}\n_(Hitungan mencakup nilai kosong, 0, atau di bawah KKM)_\n\n${introPortalNotice}`
        : `*Laporan Kendala Akademik (Otomatis)*\nMata Pelajaran: ${kelas.mataPelajaran}\nKelas: ${kelas.nama}\nGuru Pengampu: ${guruProfile?.nama || "-"}\nKKM: ${kkmDisplay}\n\n${introPortalNotice}`;

    const text = headerText + bodyText + `\n\n_Terima kasih atas perhatian dan kerja sama Bapak/Ibu Wali Kelas._`;
    await navigator.clipboard.writeText(text);
    await alertAsync("Teks laporan berhasil disalin! Silakan kirim secara pribadi ke WhatsApp Wali Kelas (disarankan tidak dibagikan di grup).");
  };

  const getSafeFileSlug = () =>
    (kelas?.nama || "Kelas")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/\s+/g, "_") || "Kelas";

  const renderReportCanvas = async ({ borderless = false } = {}) => {
    const element = document.getElementById("laporan-wali-kelas-export");
    if (!element) return null;

    const originalStyle = element.getAttribute("style");
    try {
      element.style.padding = "40px";
      element.style.width = "800px";
      element.style.maxWidth = "800px";
      if (borderless) {
        element.style.border = "none";
        element.style.boxShadow = "none";
        element.style.borderRadius = "0px";
      }

      const rootRect = element.getBoundingClientRect();
      const domBlocks = Array.from(
        element.querySelectorAll('[data-pdf-block="true"]')
      ).map((node) => {
        const r = node.getBoundingClientRect();
        return { top: r.top - rootRect.top, bottom: r.bottom - rootRect.top };
      });

      const canvas = await html2canvas(element, {
        scale: 2,
        backgroundColor: isDark ? "#0f172a" : "#ffffff",
      });

      const scaleY = rootRect.height > 0 ? canvas.height / rootRect.height : 2;
      const blocks = domBlocks.map((b) => ({
        top: b.top * scaleY,
        bottom: b.bottom * scaleY,
      }));

      return { canvas, blocks };
    } finally {
      if (originalStyle === null) {
        element.removeAttribute("style");
      } else {
        element.setAttribute("style", originalStyle);
      }
    }
  };

  const handleExportImage = async () => {
    if (isExporting) return;

    setExportingFormat("image");
    try {
      const result = await renderReportCanvas({ borderless: false });
      if (!result) return;

      const link = document.createElement("a");
      link.download = `Laporan_Wali_Kelas_${getSafeFileSlug()}.png`;
      link.href = result.canvas.toDataURL("image/png");
      link.click();
    } catch (err) {
      console.error("Failed to export kendala image:", err);
      await alertAsync("Gagal memproses gambar laporan. Silakan coba lagi.");
    } finally {
      setExportingFormat(null);
    }
  };

  const handleExportPdf = async () => {
    if (isExporting) return;

    setExportingFormat("pdf");
    try {
      const result = await renderReportCanvas({ borderless: true });
      if (!result) return;

      downloadCanvasAsPdf(result.canvas, `Laporan_Kendala_${getSafeFileSlug()}.pdf`, {
        backgroundColor: isDark ? "#0f172a" : "#ffffff",
        marginPt: 24,
        blocks: result.blocks,
      });
    } catch (err) {
      console.error("Failed to export kendala PDF:", err);
      await alertAsync("Gagal memproses PDF laporan. Silakan coba lagi.");
    } finally {
      setExportingFormat(null);
    }
  };

  return (
    <div className="glass-card animate-fade-in" style={{ padding: "24px", display: "flex", flexDirection: "column", gap: "20px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", borderBottom: "1px solid var(--border-color)", paddingBottom: "16px" }}>
        <div>
          <h4 style={{ fontSize: "1.25rem", fontWeight: "800", color: "var(--text-primary)", margin: 0 }}>
            📢 Laporan Tindak Lanjut &amp; Kendala
          </h4>
          <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", marginTop: "4px", marginBottom: 0, maxWidth: "600px" }}>
            Daftar siswa dengan nilai kosong atau di bawah KKM ({kkmDisplay}). Khusus koordinasi pribadi dengan Wali Kelas — disarankan tidak disebarkan di grup karena siswa dapat cek nilai secara privat di{" "}
            <strong style={{ color: "var(--text-primary)" }}>{portalHost}</strong>.
          </p>
        </div>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
          <Link href="/guru/remedial" className="btn btn-secondary" style={{ fontSize: "0.8rem", padding: "7px 12px", textDecoration: "none", fontWeight: "700" }}>
            ✨ Posko Remedial →
          </Link>

          {/* Filter Checkbox Dropdown Komponen & Status */}
          <div style={{ position: "relative" }} ref={filterKendalaRef}>
            <button
              type="button"
              onClick={() => setIsFilterKendalaOpen(!isFilterKendalaOpen)}
              className="btn"
              style={{
                padding: "7px 12px",
                fontSize: "0.8rem",
                fontWeight: "700",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                borderRadius: "var(--radius-sm)",
                border: isFilterKendalaActive ? "1.5px solid var(--primary)" : "1px solid var(--border-color)",
                backgroundColor: isFilterKendalaActive ? "rgba(59, 130, 246, 0.08)" : "var(--bg-secondary)",
                color: isFilterKendalaActive ? "var(--primary)" : "var(--text-primary)",
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
              title="Pilih komponen nilai & status yang ingin ditampilkan di laporan"
            >
              <span>⚙️ Filter</span>
              <span
                style={{
                  fontSize: "0.72rem",
                  backgroundColor: isFilterKendalaActive ? "var(--primary)" : "var(--bg-tertiary)",
                  color: isFilterKendalaActive ? "#ffffff" : "var(--text-secondary)",
                  padding: "1px 6px",
                  borderRadius: "10px",
                  fontWeight: "800",
                }}
              >
                {activeKendalaKomponenIds.length}/{allKendalaKomponen.length}
              </span>
              <span style={{ fontSize: "0.65rem", opacity: 0.7 }}>{isFilterKendalaOpen ? "▲" : "▼"}</span>
            </button>

            {isFilterKendalaOpen && (
              <div
                style={{
                  position: "absolute",
                  top: "calc(100% + 6px)",
                  left: 0,
                  width: "min(320px, calc(100vw - 32px))",
                  maxWidth: "calc(100vw - 32px)",
                  maxHeight: "min(460px, 75vh)",
                  overflowY: "auto",
                  backgroundColor: "var(--bg-primary)",
                  border: "1px solid var(--border-color)",
                  borderRadius: "12px",
                  boxShadow: "0 14px 35px -5px rgba(0,0,0,0.25), 0 0 1px 1px rgba(0,0,0,0.05)",
                  zIndex: 100,
                  padding: "14px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "10px",
                  boxSizing: "border-box",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid var(--border-color)", paddingBottom: "8px" }}>
                  <span style={{ fontWeight: "800", fontSize: "0.82rem", color: "var(--text-primary)" }}>
                    🎯 Filter Komponen &amp; Status
                  </span>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <button type="button" onClick={selectAllKendalaKomponen} style={{ background: "none", border: "none", color: "var(--primary)", fontSize: "0.72rem", fontWeight: "700", cursor: "pointer", padding: 0 }}>
                      Pilih Semua
                    </button>
                    <span style={{ color: "var(--text-muted)", fontSize: "0.72rem" }}>•</span>
                    <button type="button" onClick={deselectAllKendalaKomponen} style={{ background: "none", border: "none", color: "var(--text-muted)", fontSize: "0.72rem", fontWeight: "600", cursor: "pointer", padding: 0 }}>
                      Hapus
                    </button>
                  </div>
                </div>

                <div
                  style={{
                    backgroundColor: showStatusNilaiAkhir ? "rgba(59, 130, 246, 0.05)" : "var(--bg-secondary)",
                    border: showStatusNilaiAkhir ? "1px solid rgba(59, 130, 246, 0.25)" : "1px solid var(--border-color)",
                    borderRadius: "6px",
                    padding: "8px",
                  }}
                >
                  <label style={{ display: "flex", alignItems: "flex-start", gap: "8px", cursor: "pointer", fontSize: "0.8rem", fontWeight: "700", color: "var(--text-primary)" }}>
                    <input
                      type="checkbox"
                      checked={showStatusNilaiAkhir}
                      onChange={(e) => setShowStatusNilaiAkhir(e.target.checked)}
                      style={{ cursor: "pointer", width: "15px", height: "15px", accentColor: "var(--primary)", marginTop: "2px" }}
                    />
                    <div>
                      <div>Tampilkan Status Nilai Akhir</div>
                      <div style={{ fontSize: "0.7rem", color: "var(--text-secondary)", fontWeight: "normal", marginTop: "1px" }}>
                        Header status (Aman Tuntas KKM / Kurang Belum Tuntas)
                      </div>
                    </div>
                  </label>
                </div>

                <div>
                  <div style={{ fontSize: "0.72rem", fontWeight: "800", textTransform: "uppercase", color: "var(--text-muted)", letterSpacing: "0.05em", marginBottom: "6px" }}>
                    Pilih Komponen Nilai:
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: "3px", maxHeight: "180px", overflowY: "auto", paddingRight: "4px" }}>
                    {allKendalaKomponen.length === 0 ? (
                      <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", fontStyle: "italic", padding: "6px 0" }}>Belum ada komponen nilai</div>
                    ) : (
                      allKendalaKomponen.map((k) => {
                        const isChecked = activeKendalaKomponenIds.includes(k.id);
                        return (
                          <label
                            key={k.id}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "8px",
                              padding: "5px 6px",
                              borderRadius: "4px",
                              cursor: "pointer",
                              fontSize: "0.8rem",
                              backgroundColor: isChecked ? "rgba(59, 130, 246, 0.04)" : "transparent",
                              color: isChecked ? "var(--text-primary)" : "var(--text-secondary)",
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleKendalaKomponen(k.id)}
                              style={{ cursor: "pointer", width: "14px", height: "14px", accentColor: "var(--primary)" }}
                            />
                            <span style={{ fontWeight: isChecked ? "600" : "400", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={k.label}>
                              {k.label}
                            </span>
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>

                <div style={{ borderTop: "1px solid var(--border-color)", paddingTop: "8px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>
                    {activeKendalaKomponenIds.length} dari {allKendalaKomponen.length} dipilih
                  </span>
                  <button type="button" onClick={() => setIsFilterKendalaOpen(false)} className="btn btn-primary" style={{ padding: "4px 12px", fontSize: "0.74rem", borderRadius: "4px" }}>
                    Selesai
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Mode Format Laporan: Detail vs Ringkas */}
          <div
            role="group"
            aria-label="Format laporan kendala akademik"
            style={{
              display: "inline-flex",
              alignItems: "center",
              padding: "3px",
              borderRadius: "var(--radius-sm)",
              backgroundColor: "var(--bg-tertiary)",
              border: "1px solid var(--border-color)",
              gap: "2px",
            }}
          >
            {[
              { id: "detail", label: "📋 Detail" },
              { id: "ringkas", label: "🔢 Ringkas" },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setLaporanKendalaMode(opt.id)}
                className="btn"
                style={{
                  padding: "5px 10px",
                  fontSize: "0.76rem",
                  fontWeight: "700",
                  borderRadius: "4px",
                  border: "none",
                  cursor: "pointer",
                  backgroundColor: laporanKendalaMode === opt.id ? "var(--primary)" : "transparent",
                  color: laporanKendalaMode === opt.id ? "#ffffff" : "var(--text-secondary)",
                  transition: "all 0.15s ease",
                  whiteSpace: "nowrap",
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {laporanKendalaMode === "detail" ? (
            <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.82rem", color: "var(--text-secondary)", cursor: "pointer", fontWeight: "600" }}>
              <input type="checkbox" checked={showKehadiran} onChange={(e) => setShowKehadiran(e.target.checked)} style={{ cursor: "pointer", width: "16px", height: "16px", accentColor: "var(--primary)" }} />
              <span>Kehadiran</span>
            </label>
          ) : (
            <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.82rem", color: "var(--text-secondary)", cursor: "pointer", fontWeight: "600", whiteSpace: "nowrap" }}>
              <input type="checkbox" checked={showStatusNilaiAkhir} onChange={(e) => setShowStatusNilaiAkhir(e.target.checked)} style={{ cursor: "pointer", width: "16px", height: "16px", accentColor: "var(--primary)" }} />
              <span>Status Nilai Akhir</span>
            </label>
          )}

          {/* Theme Toggle Selector */}
          <div style={{ display: "flex", alignItems: "center", gap: "4px", backgroundColor: "var(--bg-tertiary)", padding: "3px", borderRadius: "var(--radius-sm)", border: "1px solid var(--border-color)" }}>
            {["light", "dark"].map((theme) => (
              <button
                key={theme}
                type="button"
                onClick={() => setLaporanTheme(theme)}
                className="btn"
                style={{
                  padding: "4px 9px",
                  fontSize: "0.74rem",
                  fontWeight: "700",
                  borderRadius: "4px",
                  border: "none",
                  cursor: "pointer",
                  backgroundColor: laporanTheme === theme ? (theme === "dark" ? "var(--bg-primary)" : "#ffffff") : "transparent",
                  color: laporanTheme === theme ? "var(--text-primary)" : "var(--text-secondary)",
                  boxShadow: laporanTheme === theme ? "var(--shadow-sm)" : "none",
                  transition: "all 0.15s ease",
                }}
              >
                {theme === "dark" ? "🌙 Dark" : "☀️ Light"}
              </button>
            ))}
          </div>

          <button type="button" onClick={handleCopyWhatsApp} className="btn btn-secondary" style={{ fontSize: "0.8rem", padding: "7px 14px", fontWeight: "700" }}>
            📋 Salin Teks WA
          </button>
          <button
            type="button"
            onClick={handleExportImage}
            disabled={isExporting}
            className="btn btn-primary"
            style={{ fontSize: "0.8rem", padding: "7px 14px", fontWeight: "700", cursor: isExporting ? "wait" : "pointer", opacity: isExporting ? 0.7 : 1 }}
            title="Unduh gambar laporan kendala akademik sebagai file PNG"
          >
            {exportingFormat === "image" ? "⏳ Memproses PNG..." : "📸 Unduh Gambar"}
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={isExporting}
            className="btn btn-secondary"
            style={{
              fontSize: "0.8rem",
              padding: "7px 14px",
              fontWeight: "700",
              border: "1px solid var(--primary)",
              color: "var(--primary)",
              cursor: isExporting ? "wait" : "pointer",
              opacity: isExporting ? 0.7 : 1,
            }}
            title="Unduh gambar laporan kendala akademik sebagai file PDF (A4)"
          >
            {exportingFormat === "pdf" ? "⏳ Memproses PDF..." : "📄 Unduh PDF"}
          </button>
        </div>
      </div>

      {!isKkmConfigured && (
        <div
          style={{
            padding: "10px 14px",
            borderRadius: "10px",
            backgroundColor: "rgba(245, 158, 11, 0.1)",
            border: "1px solid rgba(245, 158, 11, 0.3)",
            color: "#d97706",
            fontSize: "0.82rem",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "10px",
            fontWeight: "600",
          }}
        >
          <span>⚠️ KKM kelas ini belum diatur. Laporan kendala sementara hanya memeriksa komponen nilai kosong atau bernilai 0.</span>
          {onOpenSkemaSettings && (
            <button type="button" onClick={onOpenSkemaSettings} className="btn btn-secondary" style={{ padding: "4px 10px", fontSize: "0.76rem", fontWeight: "700" }}>
              ⚙️ Atur KKM
            </button>
          )}
        </div>
      )}

      {/* Exportable Report Preview Card */}
      <div
        id="laporan-wali-kelas-export"
        style={{
          backgroundColor: colors.bg,
          padding: "20px",
          borderRadius: "var(--radius-md)",
          color: colors.textPrimary,
          width: "100%",
          maxWidth: "800px",
          margin: "0 auto",
          border: isDark ? "none" : "1px solid var(--border-color)",
          boxShadow: isDark ? "none" : "var(--shadow-md)",
        }}
      >
        <div data-pdf-block="true" style={{ textAlign: "center", marginBottom: "20px", borderBottom: `1px dashed ${colors.borderDash}`, paddingBottom: "14px" }}>
          <h2 style={{ fontSize: "1.45rem", fontWeight: "800", margin: "0 0 6px 0", color: colors.headerTitle }}>Laporan Kendala Akademik</h2>
          <p style={{ margin: 0, fontSize: "0.9rem", color: colors.textSecondary, marginBottom: "4px" }}>
            {kelas.mataPelajaran} • Kelas {kelas.nama}
          </p>
          <p style={{ margin: 0, fontSize: "0.85rem", color: colors.textMuted }}>
            Guru Pengampu: <strong style={{ color: colors.subTitleGuru }}>{guruProfile?.nama || "-"}</strong> • KKM:{" "}
            <strong style={{ color: colors.subTitleGuru }}>{kkmDisplay}</strong>
          </p>
          {laporanKendalaMode === "ringkas" && (
            <p style={{ margin: "6px 0 0 0", fontSize: "0.76rem", color: colors.textMuted, fontStyle: "italic" }}>
              Format Ringkas: Nama &amp; jumlah nilai belum tuntas (kosong, 0, atau di bawah KKM)
            </p>
          )}
        </div>

        <div
          data-pdf-block="true"
          style={{
            marginBottom: "14px",
            padding: "10px 14px",
            borderRadius: "8px",
            backgroundColor: isDark ? "rgba(245, 158, 11, 0.1)" : "rgba(245, 158, 11, 0.08)",
            border: `1px solid ${isDark ? "rgba(251, 191, 36, 0.35)" : "rgba(217, 119, 6, 0.3)"}`,
            fontSize: "0.81rem",
            color: colors.kosongText,
            lineHeight: 1.5,
            textAlign: "center",
          }}
        >
          🔒 <strong>Catatan Privasi Siswa:</strong> Demi menjaga privasi siswa, laporan ini disarankan untuk{" "}
          <strong>tidak disebarkan di grup</strong>. Setiap siswa sebenarnya dapat mengecek rincian nilainya secara mandiri dan privat di{" "}
          <strong style={{ color: colors.headerTitle }}>{portalHost}</strong>.
        </div>

        {visibleProblematicStudents.length > 0 && (
          <div
            data-pdf-block="true"
            style={{
              marginBottom: "16px",
              padding: "10px 14px",
              borderRadius: "8px",
              backgroundColor: isDark ? "rgba(56, 189, 248, 0.08)" : "rgba(2, 132, 199, 0.06)",
              border: `1px solid ${isDark ? "rgba(56, 189, 248, 0.25)" : "rgba(2, 132, 199, 0.2)"}`,
              fontSize: "0.82rem",
              color: colors.textSecondary,
              lineHeight: 1.45,
              textAlign: "center",
            }}
          >
            <div>
              💡 Mohon bantuan Bapak/Ibu Wali Kelas untuk mendorong siswa di bawah ini mengecek rincian nilainya secara mandiri melalui{" "}
              <strong style={{ color: colors.headerTitle }}>{portalHost}</strong>.
            </div>
            <div style={{ marginTop: "6px", fontSize: "0.78rem", color: colors.tuntasText, fontWeight: "700" }}>
              ✅ Siswa yang namanya tidak tercantum di daftar ini berarti nilai komponen/tugas dan nilai akhirnya sudah memenuhi KKM.
            </div>
          </div>
        )}

        {visibleProblematicStudents.length === 0 ? (
          <div data-pdf-block="true" style={{ textAlign: "center", padding: "40px 20px" }}>
            <span style={{ fontSize: "3rem" }}>🎉</span>
            <h3 style={{ fontSize: "1.2rem", fontWeight: "700", marginTop: "16px", color: "#10b981" }}>Luar Biasa! Semua Siswa Tuntas</h3>
            <p style={{ color: colors.textSecondary, fontSize: "0.9rem", marginTop: "8px" }}>Tidak ada siswa dengan kendala pada komponen nilai yang dipilih.</p>
          </div>
        ) : laporanKendalaMode === "ringkas" ? (
          <div style={{ border: `1px solid ${colors.cardBorder}`, borderRadius: "8px", overflow: "hidden", backgroundColor: colors.cardBg }}>
            <div
              data-pdf-block="true"
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "10px 16px",
                borderBottom: `1px solid ${colors.listBorder}`,
                fontSize: "0.74rem",
                fontWeight: "800",
                textTransform: "uppercase",
                letterSpacing: "0.05em",
                color: colors.textSecondary,
              }}
            >
              <span>Nama Siswa ({visibleProblematicStudents.length})</span>
              <span>{showStatusNilaiAkhir && isKkmConfigured ? "Status & Nilai Belum Tuntas" : "Nilai Belum Tuntas"}</span>
            </div>
            {visibleProblematicStudents.map((s, i) => {
              const isIncompleteWeight = totalBobot !== 100;
              const isTuntasFinal = isKkmConfigured && s.finalScore >= analyticsData.kkmVal;
              return (
                <div
                  key={s.nisn}
                  data-pdf-block="true"
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "8px 12px",
                    padding: "11px 16px",
                    borderBottom: i < visibleProblematicStudents.length - 1 ? `1px solid ${colors.listBorder}` : "none",
                  }}
                >
                  <span style={{ fontSize: "0.95rem", fontWeight: "700", color: colors.textPrimary }}>
                    {i + 1}. {maskName(s.nama)}
                  </span>
                  <div style={{ display: "inline-flex", alignItems: "center", flexWrap: "wrap", gap: "6px" }}>
                    {showStatusNilaiAkhir && isKkmConfigured && (
                      <span
                        style={{
                          fontSize: "0.74rem",
                          fontWeight: "800",
                          padding: "3px 9px",
                          borderRadius: "999px",
                          backgroundColor: isIncompleteWeight ? colors.kosongBg : isTuntasFinal ? colors.tuntasBg : colors.belumTuntasBg,
                          border: `1px solid ${isIncompleteWeight ? colors.kosongBorder : isTuntasFinal ? colors.tuntasBorder : colors.belumTuntasBorder}`,
                          color: isIncompleteWeight ? colors.kosongText : isTuntasFinal ? colors.tuntasText : colors.belumTuntasText,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {isIncompleteWeight ? "⚠️ Bobot < 100%" : isTuntasFinal ? "✅ Akhir Tuntas" : "❌ Akhir < KKM"}
                      </span>
                    )}
                    <span
                      style={{
                        fontSize: "0.8rem",
                        fontWeight: "800",
                        padding: "4px 10px",
                        borderRadius: "999px",
                        backgroundColor: s.filteredIssues.length === 0 ? colors.tuntasBg : colors.kurangBg,
                        border: `1px solid ${s.filteredIssues.length === 0 ? colors.tuntasBorder : colors.kurangBorder}`,
                        color: s.filteredIssues.length === 0 ? colors.tuntasText : colors.kurangText,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {s.filteredIssues.length} nilai belum tuntas
                    </span>
                    {onOpenFocusStudent && (
                      <button
                        type="button"
                        data-html2canvas-ignore="true"
                        onClick={() => onOpenFocusStudent(s)}
                        className="btn btn-secondary"
                        style={{ padding: "3px 8px", fontSize: "0.72rem", fontWeight: "700" }}
                        title={`Perbaiki nilai ${maskName(s.nama)} di Mode Fokus Siswa`}
                      >
                        ✏️ Isi
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
            {visibleProblematicStudents.map((s, i) => (
              <div key={s.nisn} data-pdf-block="true" style={{ backgroundColor: colors.cardBg, border: `1px solid ${colors.cardBorder}`, padding: "16px", borderRadius: "8px", borderLeft: "4px solid #ef4444" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap", marginBottom: "12px" }}>
                  <h4 style={{ fontSize: "1.1rem", fontWeight: "800", margin: 0, color: colors.textPrimary }}>
                    {i + 1}. {maskName(s.nama)}
                  </h4>
                  {onOpenFocusStudent && (
                    <button
                      type="button"
                      data-html2canvas-ignore="true"
                      onClick={() => onOpenFocusStudent(s)}
                      className="btn btn-secondary"
                      style={{ padding: "4px 10px", fontSize: "0.74rem", fontWeight: "700" }}
                      title={`Buka Mode Fokus Siswa untuk ${maskName(s.nama)}`}
                    >
                      ✏️ Perbaiki Nilai
                    </button>
                  )}
                </div>

                {/* Status & Detail Kendala Box */}
                <div
                  style={{
                    backgroundColor:
                      totalBobot !== 100
                        ? "rgba(245, 158, 11, 0.03)"
                        : !isKkmConfigured || s.finalScore >= analyticsData.kkmVal
                        ? colors.tuntasBg
                        : colors.belumTuntasBg,
                    border: `1px solid ${
                      totalBobot !== 100
                        ? "rgba(245, 158, 11, 0.15)"
                        : !isKkmConfigured || s.finalScore >= analyticsData.kkmVal
                        ? colors.tuntasBorder
                        : colors.belumTuntasBorder
                    }`,
                    borderRadius: "8px",
                    overflow: "hidden",
                  }}
                >
                  {showStatusNilaiAkhir && isKkmConfigured && (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                        padding: "10px 14px",
                        fontSize: "0.85rem",
                        fontWeight: "600",
                        backgroundColor: totalBobot !== 100 ? "rgba(245, 158, 11, 0.08)" : s.finalScore >= analyticsData.kkmVal ? colors.tuntasHeaderBg : colors.belumTuntasHeaderBg,
                        color: totalBobot !== 100 ? (isDark ? "#fcd34d" : "#b45309") : s.finalScore >= analyticsData.kkmVal ? colors.tuntasText : colors.belumTuntasText,
                        borderBottom: `1px solid ${totalBobot !== 100 ? "rgba(245, 158, 11, 0.15)" : s.finalScore >= analyticsData.kkmVal ? colors.tuntasBorder : colors.belumTuntasBorder}`,
                      }}
                    >
                      <span>{totalBobot !== 100 ? "⚠️" : s.finalScore >= analyticsData.kkmVal ? "✅" : "⚠️"}</span>
                      <span>
                        Status Nilai Akhir:{" "}
                        {totalBobot !== 100
                          ? "Belum Lengkap (Bobot Komponen Belum 100%)"
                          : s.finalScore >= analyticsData.kkmVal
                          ? "Aman (Tuntas KKM)"
                          : "Kurang (Belum Tuntas)"}
                      </span>
                    </div>
                  )}

                  {/* Rincian Kendala Komponen */}
                  <div style={{ padding: "14px", display: "flex", flexDirection: "column", gap: "8px" }}>
                    <div style={{ fontSize: "0.75rem", color: colors.textSecondary, fontWeight: "700", textTransform: "uppercase", letterSpacing: "0.05em", display: "flex", alignItems: "center", gap: "6px" }}>
                      <span>↳</span> Rincian Detail Kendala Komponen:
                    </div>

                    <div style={{ paddingLeft: "12px", borderLeft: `2px solid ${colors.listBorder}`, display: "flex", flexDirection: "column", gap: "6px" }}>
                      {showKehadiran && (
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "0.82rem", backgroundColor: colors.attBg, padding: "7px 12px", borderRadius: "4px", borderLeft: "3px solid #475569" }}>
                          <span style={{ color: colors.attText, fontWeight: "600" }}>📋 Kehadiran</span>
                          <span style={{ fontWeight: "700", fontSize: "0.75rem", color: colors.attText }}>
                            H: {s.attSummary.H} | I: {s.attSummary.I} | S: {s.attSummary.S} |{" "}
                            <span style={{ color: s.attSummary.A > 0 ? (isDark ? "#fca5a5" : "#dc2626") : "inherit" }}>A: {s.attSummary.A}</span>
                          </span>
                        </div>
                      )}
                      {s.filteredIssues.length === 0 ? (
                        <div style={{ fontSize: "0.8rem", color: colors.tuntasText, fontStyle: "italic", padding: "6px 4px" }}>
                          ✓ Semua komponen nilai yang dipilih tuntas.
                        </div>
                      ) : (
                        s.filteredIssues.map((issue, idx) => {
                          const isKosong = issue.status.includes("Kosong");
                          return (
                            <div
                              key={idx}
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                fontSize: "0.82rem",
                                padding: "7px 12px",
                                borderRadius: "4px",
                                backgroundColor: isKosong ? colors.kosongBg : colors.kurangBg,
                                borderLeft: `3px solid ${isKosong ? colors.kosongBorder : colors.kurangBorder}`,
                              }}
                            >
                              <span style={{ color: colors.textPrimary, fontWeight: "600", display: "flex", alignItems: "center", gap: "6px" }}>
                                <span style={{ color: isKosong ? colors.kosongBorder : colors.kurangBorder }}>•</span> {issue.komponen || issue.aspek}
                              </span>
                              <span style={{ fontWeight: "700", fontSize: "0.75rem", color: isKosong ? colors.kosongText : colors.kurangText }}>
                                {issue.status}
                              </span>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <div data-pdf-block="true" style={{ marginTop: "24px", paddingTop: "14px", borderTop: `1px dashed ${colors.borderDash}`, textAlign: "center", fontSize: "0.75rem", color: colors.textMuted }}>
          Dihasilkan otomatis oleh CekNilai App • {new Date().toLocaleDateString("id-ID", { weekday: "long", year: "numeric", month: "long", day: "numeric" })}
        </div>
      </div>
    </div>
  );
}
