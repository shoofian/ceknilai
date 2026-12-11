"use client";

import { formatScore, formatSignedScore } from "@/lib/gradeFormat";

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
            <div style={{ padding: "20px 24px 16px 24px" }}>
              <h4 style={{ fontSize: "1.25rem", fontWeight: "800", margin: 0 }}>🏆 Peringkat Siswa</h4>
              <p style={{ fontSize: "0.8rem", color: "var(--text-secondary)", marginTop: "4px", marginBottom: 0 }}>
                Urutan berdasarkan nilai akhir tertinggi. Hanya siswa dengan semua komponen terisi yang diberi nomor peringkat; ketuk baris untuk membuka detail siswa.
              </p>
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
