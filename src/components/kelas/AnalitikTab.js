"use client";

import { useState } from "react";
import { formatScore, formatSignedScore } from "@/lib/gradeFormat";

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function printHtmlDocument(htmlDoc, onDone) {
  if (typeof document === "undefined") {
    onDone?.();
    return;
  }
  try {
    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc) {
      document.body.removeChild(iframe);
      onDone?.();
      return;
    }

    doc.open();
    doc.write(htmlDoc);
    doc.close();

    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
          onDone?.();
        }, 1000);
      }
    }, 250);
  } catch {
    onDone?.();
  }
}

const BASE_PRINT_CSS = `
  @page { size: A4 portrait; margin: 14mm; }
  * { box-sizing: border-box; }
  body {
    font-family: "Segoe UI", Arial, sans-serif;
    color: #0f172a;
    margin: 0;
    padding: 0;
    font-size: 11px;
    line-height: 1.4;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .header {
    border-bottom: 2px solid #1e293b;
    padding-bottom: 10px;
    margin-bottom: 12px;
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 12px;
  }
  .header h1 { margin: 0 0 3px; font-size: 16px; font-weight: 800; }
  .header p { margin: 0; font-size: 11px; color: #475569; }
  .stats { display: grid; gap: 8px; margin-bottom: 14px; }
  .stats-4 { grid-template-columns: repeat(4, 1fr); }
  .stats-5 { grid-template-columns: repeat(5, 1fr); }
  .stat-box {
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    padding: 6px 8px;
    background: #f8fafc;
  }
  .stat-label { font-size: 8.5px; text-transform: uppercase; color: #64748b; font-weight: 700; }
  .stat-val { font-size: 13px; font-weight: 800; margin-top: 2px; }
  .stat-sub { font-size: 9px; color: #64748b; margin-top: 1px; }
  .two-col {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    margin-bottom: 14px;
    page-break-inside: avoid;
  }
  .panel {
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    padding: 10px 12px;
    background: #ffffff;
  }
  .panel h2 {
    margin: 0 0 8px;
    font-size: 12px;
    font-weight: 800;
    color: #0f172a;
  }
  .bar-item { margin-bottom: 7px; }
  .bar-item:last-child { margin-bottom: 0; }
  .bar-top { display: flex; justify-content: space-between; font-size: 10px; font-weight: 700; margin-bottom: 3px; gap: 6px; }
  .bar-track { height: 7px; background: #e2e8f0; border-radius: 99px; overflow: hidden; }
  .bar-fill { height: 100%; border-radius: 99px; }
  .section-title { margin: 0 0 6px; font-size: 12.5px; font-weight: 800; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
  th { background: #f1f5f9; font-size: 10px; text-transform: uppercase; font-weight: 800; color: #334155; }
  tr:nth-child(even) td { background: #fafafa; }
  .c { text-align: center; }
  .bold { font-weight: 700; }
  .mono { font-family: monospace; font-size: 10.5px; }
  .pill { display: inline-block; padding: 1px 7px; border-radius: 999px; font-size: 9.5px; font-weight: 700; }
  .status-pass { background: #dcfce7; color: #166534; }
  .status-fail { background: #fee2e2; color: #991b1b; }
  .status-neutral { background: #e2e8f0; color: #334155; }
  .footer { margin-top: 14px; display: flex; justify-content: space-between; font-size: 10px; color: #64748b; }
`;

/**
 * Tab Analitik & Peringkat Siswa dengan Privacy Mask penuh,
 * pemisahan peringkat siswa tuntas/lengkap, serta drill-down interaktif ke komponen & fokus siswa.
 */
export default function AnalitikTab({
  kelas,
  analyticsData,
  maskName,
  maskNisn,
  isGeneratingOverview,
  handleDownloadOverview,
  onOpenFocusStudent,
  onOpenFocusColumn,
}) {
  const [printingRanking, setPrintingRanking] = useState(false);
  const [printingAll, setPrintingAll] = useState(false);

  const buildRankingRowsHtml = () =>
    (analyticsData?.ranked || [])
      .map((s) => {
        const rankLabel = s.rank
          ? s.rank === 1
            ? "🥇 1"
            : s.rank === 2
            ? "🥈 2"
            : s.rank === 3
            ? "🥉 3"
            : `#${s.rank}`
          : "–";
        const scoreLabel = s.complete ? formatScore(s.finalScore) : "Belum Lengkap";
        const statusLabel = s.complete
          ? analyticsData.kkmVal === null
            ? "Lengkap"
            : s.lulus
            ? "LULUS"
            : "TIDAK LULUS"
          : "–";
        const statusClass = s.complete
          ? analyticsData.kkmVal === null
            ? "status-neutral"
            : s.lulus
            ? "status-pass"
            : "status-fail"
          : "status-neutral";

        return `
          <tr>
            <td class="c bold">${escapeHtml(rankLabel)}</td>
            <td class="bold">${escapeHtml(maskName(s.nama))}</td>
            <td class="c mono">${escapeHtml(maskNisn(s.nisn))}</td>
            <td class="c bold">${escapeHtml(scoreLabel)}</td>
            <td class="c">${escapeHtml(s.predikat || "–")}</td>
            <td class="c"><span class="pill ${statusClass}">${escapeHtml(statusLabel)}</span></td>
          </tr>
        `;
      })
      .join("");

  const buildHeaderMeta = () => {
    const printedDate = new Date().toLocaleDateString("id-ID", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
    const subtitle = `${escapeHtml(kelas?.mataPelajaran || "")}${kelas?.tahunAjaran ? ` • ${escapeHtml(kelas.tahunAjaran)}` : ""}${kelas?.semester ? ` (${escapeHtml(kelas.semester)})` : ""}`;
    const kkmText = analyticsData.kkmVal === null ? "–" : String(analyticsData.kkmVal);
    const passText =
      analyticsData.kkmVal === null
        ? "–"
        : `${analyticsData.passRate}% (${analyticsData.passCount}/${analyticsData.completeCount})`;
    return { printedDate, subtitle, kkmText, passText };
  };

  const handlePrintRankingPdf = () => {
    if (!analyticsData || printingRanking || printingAll) return;
    setPrintingRanking(true);
    const { printedDate, subtitle, kkmText, passText } = buildHeaderMeta();

    const htmlDoc = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Peringkat Siswa - ${escapeHtml(kelas?.nama || "Kelas")}</title>
  <style>${BASE_PRINT_CSS}</style>
</head>
<body>
  <div class="header">
    <div>
      <h1>🏆 Daftar Peringkat Siswa — ${escapeHtml(kelas?.nama || "")}</h1>
      <p>${subtitle}</p>
    </div>
    <p>Dicetak: ${escapeHtml(printedDate)}</p>
  </div>
  <div class="stats stats-4">
    <div class="stat-box"><div class="stat-label">Rata-rata Kelas</div><div class="stat-val">${escapeHtml(formatScore(analyticsData.classAvg, "–"))}</div></div>
    <div class="stat-box"><div class="stat-label">Ketuntasan (KKM ${escapeHtml(kkmText)})</div><div class="stat-val">${escapeHtml(passText)}</div></div>
    <div class="stat-box"><div class="stat-label">Nilai Tertinggi</div><div class="stat-val">${escapeHtml(formatScore(analyticsData.highest?.finalScore, "–"))}</div></div>
    <div class="stat-box"><div class="stat-label">Total Siswa</div><div class="stat-val">${escapeHtml(String(analyticsData.totalCount))} (${escapeHtml(String(analyticsData.completeCount))} lengkap)</div></div>
  </div>
  <table>
    <thead>
      <tr>
        <th class="c" style="width: 58px;">Rank</th>
        <th>Nama Siswa</th>
        <th class="c" style="width: 105px;">NISN</th>
        <th class="c" style="width: 82px;">Nilai Akhir</th>
        <th class="c" style="width: 68px;">Predikat</th>
        <th class="c" style="width: 96px;">Status</th>
      </tr>
    </thead>
    <tbody>
      ${buildRankingRowsHtml()}
    </tbody>
  </table>
  <div class="footer">
    <span>CekNilai • Rekap Peringkat Nilai Akhir</span>
    <span>Hanya siswa dengan seluruh komponen terisi yang diberi peringkat.</span>
  </div>
</body>
</html>`;

    printHtmlDocument(htmlDoc, () => setPrintingRanking(false));
  };

  const handlePrintFullAnalyticsPdf = () => {
    if (!analyticsData || printingAll || printingRanking) return;
    setPrintingAll(true);
    const { printedDate, subtitle, kkmText, passText } = buildHeaderMeta();

    const predikatBarsHtml = [
      { label: "Predikat A", key: "A", color: "#3b82f6" },
      { label: "Predikat B", key: "B", color: "#10b981" },
      { label: "Predikat C", key: "C", color: "#f59e0b" },
      { label: "Predikat D", key: "D", color: "#ef4444" },
    ]
      .map((g) => {
        const count = analyticsData.gradeDist?.[g.key] || 0;
        const pct = analyticsData.completeCount > 0 ? Math.round((count / analyticsData.completeCount) * 100) : 0;
        const statusLabel = kelas.skemaPenilaian?.[`status${g.key}`] || g.key;
        return `
          <div class="bar-item">
            <div class="bar-top">
              <span>${escapeHtml(g.label)} (${escapeHtml(statusLabel)})</span>
              <span>${count} siswa (${pct}%)</span>
            </div>
            <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:${g.color};"></div></div>
          </div>
        `;
      })
      .join("");

    const aspectBarsHtml = (analyticsData.aspectAvg || [])
      .map((col) => {
        const pct = col.avg !== null ? Math.min(col.avg, 100) : 0;
        const threshold = analyticsData.kkmVal ?? 75;
        const isGood = col.avg !== null && col.avg >= threshold;
        const barColor = isGood ? "#10b981" : col.avg !== null ? "#ef4444" : "transparent";
        return `
          <div class="bar-item">
            <div class="bar-top">
              <span>${escapeHtml(col.nama)} (${escapeHtml(String(col.bobot))}%)</span>
              <span>${col.avg !== null ? escapeHtml(String(col.avg)) : "–"} (${col.filled}/${analyticsData.totalCount})</span>
            </div>
            <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:${barColor};"></div></div>
          </div>
        `;
      })
      .join("");

    const htmlDoc = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Laporan Analitik Kelas - ${escapeHtml(kelas?.nama || "Kelas")}</title>
  <style>${BASE_PRINT_CSS}</style>
</head>
<body>
  <div class="header">
    <div>
      <h1>📊 Laporan Analitik Lengkap — ${escapeHtml(kelas?.nama || "")}</h1>
      <p>${subtitle}</p>
    </div>
    <p>Dicetak: ${escapeHtml(printedDate)}</p>
  </div>

  <div class="stats stats-5">
    <div class="stat-box">
      <div class="stat-label">Rata-rata</div>
      <div class="stat-val">${escapeHtml(formatScore(analyticsData.classAvg, "–"))}</div>
      <div class="stat-sub">${analyticsData.completeCount} lengkap</div>
    </div>
    <div class="stat-box">
      <div class="stat-label">Lulus (KKM ${escapeHtml(kkmText)})</div>
      <div class="stat-val">${escapeHtml(passText)}</div>
      <div class="stat-sub">ketuntasan kelas</div>
    </div>
    <div class="stat-box">
      <div class="stat-label">Tertinggi</div>
      <div class="stat-val">${escapeHtml(formatScore(analyticsData.highest?.finalScore, "–"))}</div>
      <div class="stat-sub">${escapeHtml(analyticsData.highest?.nama ? maskName(analyticsData.highest.nama) : "–")}</div>
    </div>
    <div class="stat-box">
      <div class="stat-label">Terendah</div>
      <div class="stat-val">${escapeHtml(formatScore(analyticsData.lowest?.finalScore, "–"))}</div>
      <div class="stat-sub">${escapeHtml(analyticsData.lowest?.nama ? maskName(analyticsData.lowest.nama) : "–")}</div>
    </div>
    <div class="stat-box">
      <div class="stat-label">Total Siswa</div>
      <div class="stat-val">${escapeHtml(String(analyticsData.totalCount))}</div>
      <div class="stat-sub">${analyticsData.completeCount} nilai lengkap</div>
    </div>
  </div>

  <div class="two-col">
    <div class="panel">
      <h2>📊 Distribusi Predikat</h2>
      ${analyticsData.completeCount > 0 ? predikatBarsHtml : `<p style="color:#64748b;">Belum ada nilai lengkap.</p>`}
    </div>
    <div class="panel">
      <h2>🎯 Rata-rata per Aspek</h2>
      ${(analyticsData.aspectAvg || []).length > 0 ? aspectBarsHtml : `<p style="color:#64748b;">Belum ada komponen nilai.</p>`}
    </div>
  </div>

  <h2 class="section-title">🏆 Peringkat Siswa</h2>
  <table>
    <thead>
      <tr>
        <th class="c" style="width: 58px;">Rank</th>
        <th>Nama Siswa</th>
        <th class="c" style="width: 105px;">NISN</th>
        <th class="c" style="width: 82px;">Nilai Akhir</th>
        <th class="c" style="width: 68px;">Predikat</th>
        <th class="c" style="width: 96px;">Status</th>
      </tr>
    </thead>
    <tbody>
      ${buildRankingRowsHtml()}
    </tbody>
  </table>

  <div class="footer">
    <span>CekNilai • Laporan Analitik &amp; Peringkat Kelas</span>
    <span>Hanya siswa dengan seluruh komponen terisi yang diberi peringkat.</span>
  </div>
</body>
</html>`;

    printHtmlDocument(htmlDoc, () => setPrintingAll(false));
  };
  return (
    <div className="animate-fade-in" style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
      <style jsx>{`
        .analitik-drill-item {
          padding: 8px 10px;
          margin: -4px -10px;
          border-radius: 8px;
          cursor: pointer;
          transition: background-color 0.15s ease;
        }
        .analitik-drill-item:hover {
          background-color: var(--bg-tertiary);
        }
        .analitik-rank-row {
          cursor: pointer;
        }
        .analitik-rank-row:hover td {
          background-color: var(--bg-tertiary) !important;
        }
      `}</style>

      {!analyticsData ? (
        <div className="glass-card" style={{ padding: "40px", textAlign: "center", color: "var(--text-muted)" }}>
          Tambah siswa dan komponen nilai terlebih dahulu untuk melihat analitik dan peringkat.
        </div>
      ) : (
        <>
          {/* Header Tab Analitik */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "4px" }}>
            <h3 style={{ fontSize: "1.2rem", fontWeight: "700", margin: 0 }}>Ringkasan Analitik</h3>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={handlePrintFullAnalyticsPdf}
                disabled={printingAll || printingRanking}
                className="btn btn-secondary"
                style={{
                  padding: "8px 14px",
                  fontSize: "0.84rem",
                  fontWeight: "700",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                }}
              >
                {printingAll ? "⏳ Menyiapkan..." : "🖨️ Cetak PDF"}
              </button>
              <button
                type="button"
                onClick={handleDownloadOverview}
                disabled={isGeneratingOverview}
                className="btn btn-primary"
                style={{
                  padding: "8px 16px",
                  fontSize: "0.85rem",
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  opacity: isGeneratingOverview ? 0.7 : 1,
                  cursor: isGeneratingOverview ? "wait" : "pointer",
                }}
              >
                {isGeneratingOverview ? "📸 Memproses..." : "📸 Bagikan Overview"}
              </button>
            </div>
          </div>

          {/* Stat Cards Row */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: "16px" }}>
            {[
              {
                label: "Rata-rata Kelas",
                value: formatScore(analyticsData.classAvg, "–"),
                icon: "📊",
                color: "var(--primary)",
                sub: `dari ${analyticsData.completeCount} siswa lengkap`,
              },
              {
                label: "Persentase Lulus",
                value: analyticsData.kkmVal === null ? "–" : `${analyticsData.passRate}%`,
                icon: "✅",
                color: analyticsData.passRate >= 75 ? "var(--success)" : "var(--warning)",
                sub: analyticsData.kkmVal === null
                  ? "KKM belum diatur"
                  : `${analyticsData.passCount} dari ${analyticsData.completeCount} siswa`,
              },
              {
                label: "Nilai Tertinggi",
                value: formatScore(analyticsData.highest?.finalScore, "–"),
                icon: "🏆",
                color: "#eab308",
                sub: analyticsData.highest?.nama ? maskName(analyticsData.highest.nama) : "",
                clickableStudent: analyticsData.highest,
              },
              {
                label: "Nilai Terendah",
                value: formatScore(analyticsData.lowest?.finalScore, "–"),
                icon: "📉",
                color: "var(--danger)",
                sub: analyticsData.lowest?.nama ? maskName(analyticsData.lowest.nama) : "",
                clickableStudent: analyticsData.lowest,
              },
              {
                label: "Total Siswa",
                value: analyticsData.totalCount,
                icon: "👥",
                color: "var(--text-secondary)",
                sub: `${analyticsData.completeCount} nilai lengkap`,
              },
            ].map((card, i) => (
              <div
                key={i}
                className="glass-card"
                onClick={card.clickableStudent && onOpenFocusStudent ? () => onOpenFocusStudent(card.clickableStudent) : undefined}
                role={card.clickableStudent ? "button" : undefined}
                tabIndex={card.clickableStudent ? 0 : undefined}
                onKeyDown={
                  card.clickableStudent && onOpenFocusStudent
                    ? (e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onOpenFocusStudent(card.clickableStudent);
                        }
                      }
                    : undefined
                }
                style={{
                  textAlign: "center",
                  padding: "20px 16px",
                  cursor: card.clickableStudent ? "pointer" : "default",
                }}
                title={card.clickableStudent ? "Klik untuk membuka kartu fokus siswa ini" : undefined}
              >
                <div style={{ fontSize: "1.8rem", marginBottom: "6px" }}>{card.icon}</div>
                <div style={{ fontSize: "1.7rem", fontWeight: "900", color: card.color, lineHeight: 1 }}>{card.value}</div>
                <div style={{ fontSize: "0.72rem", fontWeight: "700", color: "var(--text-muted)", marginTop: "6px", textTransform: "uppercase" }}>{card.label}</div>
                <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", marginTop: "2px", wordBreak: "break-word" }}>{card.sub}</div>
              </div>
            ))}
          </div>

          {/* Grade Distribution + Aspect Averages */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: "20px" }}>
            {/* Grade Distribution */}
            <div className="glass-card">
              <h5 style={{ fontSize: "1rem", fontWeight: "800", marginBottom: "16px" }}>📊 Distribusi Predikat</h5>
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                {[
                  { label: "Predikat A", key: "A", color: "#3b82f6" },
                  { label: "Predikat B", key: "B", color: "#10b981" },
                  { label: "Predikat C", key: "C", color: "#f59e0b" },
                  { label: "Predikat D", key: "D", color: "#ef4444" },
                ].map((g) => {
                  const count = analyticsData.gradeDist[g.key];
                  const pct = analyticsData.completeCount > 0 ? Math.round((count / analyticsData.completeCount) * 100) : 0;
                  return (
                    <div key={g.key}>
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px" }}>
                        <span style={{ fontSize: "0.82rem", fontWeight: "700", color: "var(--text-secondary)" }}>
                          {g.label} <span style={{ color: g.color }}>({kelas.skemaPenilaian?.[`status${g.key}`] || g.key})</span>
                        </span>
                        <span style={{ fontSize: "0.82rem", fontWeight: "800" }}>
                          {count} siswa <span style={{ color: "var(--text-muted)" }}>({pct}%)</span>
                        </span>
                      </div>
                      <div style={{ height: "8px", backgroundColor: "var(--bg-tertiary)", borderRadius: "99px", overflow: "hidden" }}>
                        <div style={{ width: `${pct}%`, height: "100%", backgroundColor: g.color, borderRadius: "99px", transition: "width 0.6s ease" }} />
                      </div>
                    </div>
                  );
                })}
                {analyticsData.completeCount === 0 && <p style={{ color: "var(--text-muted)", fontSize: "0.85rem" }}>Belum ada nilai lengkap.</p>}
              </div>
            </div>

            {/* Per-Aspect Averages (Interactive Drill-down) */}
            <div className="glass-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", marginBottom: "14px" }}>
                <h5 style={{ fontSize: "1rem", fontWeight: "800", margin: 0 }}>🎯 Rata-rata per Aspek</h5>
                <span style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>Ketuk bar untuk isi / fokus nilai ↗</span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                {analyticsData.aspectAvg.map((col) => {
                  const pct = col.avg !== null ? Math.min(col.avg, 100) : 0;
                  const threshold = analyticsData.kkmVal ?? 75;
                  const isGood = col.avg !== null && col.avg >= threshold;
                  const drillTarget = col.isGroup && col.subKolom?.length > 0 ? col.subKolom[0] : col;
                  const canDrill = !col.isPresensi && drillTarget && onOpenFocusColumn;

                  return (
                    <div
                      key={col.id}
                      className={canDrill ? "analitik-drill-item" : ""}
                      onClick={canDrill ? () => onOpenFocusColumn(col, drillTarget) : undefined}
                      role={canDrill ? "button" : undefined}
                      tabIndex={canDrill ? 0 : undefined}
                      onKeyDown={
                        canDrill
                          ? (e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                onOpenFocusColumn(col, drillTarget);
                              }
                            }
                          : undefined
                      }
                      title={canDrill ? `Klik untuk masuk ke Mode Fokus kolom ${col.nama}` : undefined}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px", gap: "8px" }}>
                        <span style={{ fontSize: "0.82rem", fontWeight: "700", color: "var(--text-secondary)" }}>
                          {col.nama} <span style={{ color: "var(--text-muted)", fontWeight: "500" }}>({col.bobot}%)</span>
                          {canDrill && <span style={{ color: "var(--primary)", marginLeft: "4px", fontSize: "0.72rem" }}>↗</span>}
                        </span>
                        <span style={{ fontSize: "0.82rem", fontWeight: "800", color: col.avg !== null ? (isGood ? "var(--success)" : "var(--danger)") : "var(--text-muted)", whiteSpace: "nowrap" }}>
                          {col.avg !== null ? col.avg : "–"}{" "}
                          <span style={{ fontWeight: "500", color: "var(--text-muted)" }}>
                            ({col.filled}/{analyticsData.totalCount})
                          </span>
                        </span>
                      </div>
                      <div style={{ height: "8px", backgroundColor: "var(--bg-tertiary)", borderRadius: "99px", overflow: "hidden" }}>
                        <div style={{ width: `${pct}%`, height: "100%", backgroundColor: isGood ? "var(--success)" : col.avg !== null ? "var(--danger)" : "transparent", borderRadius: "99px", transition: "width 0.6s ease" }} />
                      </div>
                    </div>
                  );
                })}
                {analyticsData.aspectAvg.length === 0 && <p style={{ color: "var(--text-muted)", fontSize: "0.85rem" }}>Belum ada komponen nilai.</p>}
              </div>
            </div>
          </div>

          {/* ============= PERINGKAT SISWA TABLE ============= */}
          <div className="glass-card" style={{ padding: 0, overflow: "hidden" }}>
            <div style={{ padding: "20px 24px 16px 24px", display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px", flexWrap: "wrap" }}>
              <div style={{ flex: "1 1 240px", minWidth: 0 }}>
                <h4 style={{ fontSize: "1.25rem", fontWeight: "800", margin: 0 }}>🏆 Peringkat Siswa</h4>
                <p style={{ fontSize: "0.8rem", color: "var(--text-secondary)", marginTop: "4px", marginBottom: 0 }}>
                  Urutan berdasarkan nilai akhir tertinggi. Hanya siswa dengan semua komponen terisi yang diberi nomor peringkat; ketuk baris untuk membuka detail siswa.
                </p>
              </div>
              <button
                type="button"
                disabled={printingRanking || !analyticsData.ranked?.length}
                onClick={handlePrintRankingPdf}
                className="btn btn-secondary"
                style={{
                  padding: "8px 14px",
                  minHeight: "38px",
                  fontSize: "0.8rem",
                  fontWeight: "700",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  flexShrink: 0,
                }}
              >
                {printingRanking ? "⏳ Menyiapkan..." : "🖨️ Cetak PDF"}
              </button>
            </div>
            <div className="table-container" style={{ margin: 0, borderRadius: 0, borderLeft: "none", borderRight: "none" }}>
              <table className="premium-table" style={{ width: "100%" }}>
                <thead>
                  <tr>
                    <th style={{ width: "60px", textAlign: "center" }}>Rank</th>
                    <th>Nama Siswa</th>
                    <th className="hide-on-mobile" style={{ textAlign: "center" }}>NISN</th>
                    <th style={{ textAlign: "center" }}>Nilai Akhir</th>
                    <th style={{ textAlign: "center" }}>Predikat</th>
                    <th style={{ textAlign: "center" }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {analyticsData.ranked.map((s) => (
                    <tr
                      key={s.nisn}
                      className="analitik-rank-row"
                      onClick={() => onOpenFocusStudent && onOpenFocusStudent(s)}
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if ((e.key === "Enter" || e.key === " ") && onOpenFocusStudent) {
                          e.preventDefault();
                          onOpenFocusStudent(s);
                        }
                      }}
                      style={{
                        backgroundColor:
                          s.rank === 1
                            ? "rgba(234,179,8,0.06)"
                            : s.rank === 2
                            ? "rgba(148,163,184,0.05)"
                            : s.rank === 3
                            ? "rgba(180,83,9,0.05)"
                            : "",
                      }}
                      title={`Ketuk untuk membuka kartu fokus ${maskName(s.nama)}`}
                    >
                      <td data-label="Rank" style={{ textAlign: "center" }}>
                        {s.rank ? (
                          <span style={{ fontWeight: "900", fontSize: "1.1rem", color: s.rank === 1 ? "#eab308" : s.rank === 2 ? "#94a3b8" : s.rank === 3 ? "#b45309" : "var(--text-muted)" }}>
                            {s.rank === 1 ? "🥇" : s.rank === 2 ? "🥈" : s.rank === 3 ? "🥉" : `#${s.rank}`}
                          </span>
                        ) : (
                          <span style={{ color: "var(--text-muted)", fontWeight: "700" }} title="Nilai belum lengkap">
                            –
                          </span>
                        )}
                      </td>
                      <td data-label="Nama Siswa" style={{ fontWeight: "700" }}>
                        {maskName(s.nama)}
                      </td>
                      <td className="hide-on-mobile" data-label="NISN" style={{ textAlign: "center", fontFamily: "monospace", fontSize: "0.85rem" }}>
                        {maskNisn(s.nisn)}
                      </td>
                      <td data-label="Nilai Akhir" style={{ textAlign: "center" }}>
                        {s.complete ? (
                          <div style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", gap: "2px" }}>
                            <span style={{ fontWeight: "800", fontSize: "1.1rem", color: analyticsData.kkmVal === null || s.finalScore >= analyticsData.kkmVal ? "var(--success)" : "var(--danger)" }}>
                              {formatScore(s.finalScore)}
                            </span>
                            {s.nilai?._norm ? (
                              <span
                                style={{
                                  fontSize: "0.62rem",
                                  backgroundColor: "rgba(139, 92, 246, 0.15)",
                                  color: "#a78bfa",
                                  border: "1px solid rgba(139, 92, 246, 0.3)",
                                  padding: "0 4px",
                                  borderRadius: "3px",
                                  fontWeight: "700",
                                }}
                                title="Penyesuaian Normalisasi Kelas"
                              >
                                📐 {formatSignedScore(s.nilai._norm)}
                              </span>
                            ) : null}
                            {s.nilai?._katrol ? (
                              <span
                                style={{
                                  fontSize: "0.62rem",
                                  backgroundColor: "rgba(16, 185, 129, 0.15)",
                                  color: "#34d399",
                                  border: "1px solid rgba(16, 185, 129, 0.25)",
                                  padding: "0 4px",
                                  borderRadius: "3px",
                                  fontWeight: "700",
                                }}
                                title="Nilai Katrol (Rahasia)"
                              >
                                🔒 {formatSignedScore(s.nilai._katrol)}
                              </span>
                            ) : null}
                          </div>
                        ) : (
                          <span style={{ color: "var(--text-muted)", fontSize: "0.8rem", fontStyle: "italic" }}>Belum Lengkap</span>
                        )}
                      </td>
                      <td data-label="Predikat" style={{ textAlign: "center" }}>
                        <span
                          className={`badge ${
                            s.predikat === (kelas.skemaPenilaian?.statusA || "A") || s.predikat === (kelas.skemaPenilaian?.statusB || "B")
                              ? "badge-success"
                              : s.predikat === (kelas.skemaPenilaian?.statusC || "C")
                              ? "badge-warning"
                              : "badge-danger"
                          }`}
                          style={{ fontSize: "0.7rem" }}
                        >
                          {s.predikat}
                        </span>
                      </td>
                      <td data-label="Status" style={{ textAlign: "center" }}>
                        {s.complete ? (
                          analyticsData.kkmVal === null ? (
                            <span className="badge badge-primary" style={{ fontSize: "0.7rem" }}>Lengkap</span>
                          ) : (
                            <span className={`badge ${s.lulus ? "badge-success" : "badge-danger"}`} style={{ fontSize: "0.7rem" }}>
                              {s.lulus ? "LULUS" : "TIDAK LULUS"}
                            </span>
                          )
                        ) : (
                          <span className="badge badge-warning" style={{ fontSize: "0.7rem" }}>–</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
