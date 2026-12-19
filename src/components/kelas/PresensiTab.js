"use client";

import { useEffect, useState } from "react";
import UserAvatar from "@/components/UserAvatar";
import SaveStatusBadge, { deriveSaveBadgeState } from "@/components/SaveStatusBadge";
import TableDensityControl, { useTableDensity, getTableDensityClass } from "@/components/TableDensityControl";
import { usePrivacyMask } from "@/components/PrivacyMaskContext";

const BULAN_PENDEK = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

function formatMeetingDateByDensity(isoDate, density) {
  const raw = String(isoDate || "").trim();
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return raw;
  const [, , mm, dd] = match;
  if (density === "small") return `${dd}/${mm}`;
  if (density === "normal") {
    const mIdx = Number(mm) - 1;
    return `${dd} ${BULAN_PENDEK[mIdx] || mm}`;
  }
  return raw;
}

/**
 * Tab Presensi (Kehadiran) terisolasi dengan sticky columns yang konsisten,
 * kontrol sentuh ramah Fitts's Law, rollback error otomatis, dan ringkasan mobile.
 */
export default function PresensiTab({
  kelas,
  setKelas,
  sortedStudents,
  sortedPertemuan,
  presensiStats,
  saveStatus = {},
  selectedNisns,
  handleSelectAllStudents,
  handleSelectStudent,
  isNamaColumnExpanded,
  toggleNamaExpand,
  formatNameForMobile,
  unlockedPertemuanIds,
  togglePertemuanLock,
  onMarkAllPresent,
  isMarkingAllPresent = false,
  onLockAllPertemuan,
  handleLockedAction,
  handleOpenAddPertemuan,
  handleOpenEditPertemuan,
  handlePresensiCellClick,
  handlePresensiContextMenu,
  openRadialMenu,
  touchTimerRef,
  setQrModalOpen,
  setAgendaModalOpen,
  setFocusColumn,
  alertAsync,
  triggerConfirm,
  triggerAlert,
  renderQuickStartWizard,
}) {
  const { isPrivacyMasked, maskName } = usePrivacyMask();
  const [tableDensity, setTableDensity] = useTableDensity();
  const [settingsExpanded, setSettingsExpanded] = useState(false);
  const [showLegend, setShowLegend] = useState(false);
  const [dailyClassInfo, setDailyClassInfo] = useState(null);
  const [dailyInfoExpanded, setDailyInfoExpanded] = useState(false);
  const [dailyDate, setDailyDate] = useState("");

  useEffect(() => {
    if (!kelas?.id || !kelas?.tingkatan || !kelas?.rombelNama) return;
    let active = true;
    const qs = dailyDate ? `?tanggal=${encodeURIComponent(dailyDate)}` : "";
    fetch(`/api/kelas/${kelas.id}/presensi-harian${qs}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) {
          setDailyClassInfo(data);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [kelas?.id, kelas?.tingkatan, kelas?.rombelNama, dailyDate]);

  const statusHitung = kelas.skemaPenilaian?.presensi?.statusHitung || ["H"];
  const allStatus = [
    { id: "H", label: "Hadir", color: "var(--success)" },
    { id: "I", label: "Izin", color: "#3b82f6" },
    { id: "S", label: "Sakit", color: "var(--warning)" },
    { id: "D", label: "Dispensasi", color: "#8b5cf6" },
  ];

  const activeStatusLabels = allStatus
    .filter((s) => statusHitung.includes(s.id))
    .map((s) => s.id)
    .join("+");

  const toggleStatus = async (statusId) => {
    if (handleLockedAction()) return;
    const prevSkema = kelas.skemaPenilaian;
    const current = prevSkema?.presensi?.statusHitung || ["H"];
    let next;
    if (current.includes(statusId)) {
      if (current.length === 1) return;
      next = current.filter((s) => s !== statusId);
    } else {
      next = [...current, statusId];
    }
    const updatedSkema = {
      ...prevSkema,
      presensi: { ...(prevSkema?.presensi || {}), statusHitung: next },
    };
    setKelas((prev) => ({ ...prev, skemaPenilaian: updatedSkema }));
    try {
      const res = await fetch(`/api/kelas/${kelas.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skemaPenilaian: updatedSkema }),
      });
      if (!res.ok) throw new Error("Gagal menyimpan pengaturan persentase kehadiran.");
    } catch (err) {
      console.error("Gagal menyimpan pengaturan presensi", err);
      setKelas((prev) => ({ ...prev, skemaPenilaian: prevSkema }));
      triggerAlert?.(
        "Pengaturan persentase kehadiran gagal disimpan ke server dan dikembalikan ke semula.",
        null,
        { title: "Gagal Menyimpan", isDanger: true }
      );
    }
  };

  const handleOpenLastPertemuan = () => {
    if (sortedPertemuan.length === 0) return;
    const latest = sortedPertemuan[sortedPertemuan.length - 1];
    if (!unlockedPertemuanIds.includes(latest.id)) {
      togglePertemuanLock(latest.id);
    }
  };

  const studentsToRender = sortedStudents && sortedStudents.length > 0 ? sortedStudents : (kelas.siswa || []);
  const latestPertemuan = sortedPertemuan.length > 0 ? sortedPertemuan[sortedPertemuan.length - 1] : null;
  const unmarkedJurnalCount = sortedPertemuan.filter((p) => !p?.statusJurnal).length;
  const saveBadgeState = deriveSaveBadgeState(saveStatus);
  const activeUnlockedPertemuan = [...sortedPertemuan]
    .reverse()
    .find((p) => unlockedPertemuanIds.includes(p.id)) || null;
  const blankCountForActive = activeUnlockedPertemuan
    ? studentsToRender.filter((s) => {
        const v = s?.nilai?.[`_presensi_${activeUnlockedPertemuan.id}`];
        return v === undefined || v === null || v === "";
      }).length
    : 0;

  return (
    <div className="animate-fade-in" style={{ padding: "14px 0", display: "flex", flexDirection: "column", gap: "12px" }}>
      <style jsx>{`
        .presensi-mobile-strip {
          display: none;
        }
        .presensi-table .col-select {
          position: sticky;
          left: 0;
          z-index: 35;
        }
        .presensi-table .col-no {
          position: sticky;
          left: 44px;
          z-index: 35;
        }
        .presensi-table .sticky-nama {
          left: 84px !important;
          z-index: 25 !important;
        }
        .presensi-table tbody .col-select,
        .presensi-table tbody .col-no {
          z-index: 6;
        }
        @media (min-width: 641px) and (max-width: 1024px) {
          .presensi-table .col-select,
          .presensi-table .col-no {
            position: static !important;
            left: auto !important;
          }
          .presensi-table .sticky-nama {
            left: 0 !important;
            width: 175px !important;
            min-width: 175px !important;
            max-width: 175px !important;
          }
        }
        @media (max-width: 640px) {
          .presensi-header-wrap {
            padding: 0 14px !important;
          }
          .presensi-mobile-strip {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            margin: 0 14px;
            padding: 10px 12px;
            border-radius: 10px;
            background-color: var(--bg-secondary);
            border: 1px solid var(--border-color);
            font-size: 0.76rem;
          }
          .presensi-table .col-select,
          .presensi-table .col-no {
            position: static !important;
            left: auto !important;
          }
          .presensi-table .sticky-nama {
            left: 0 !important;
          }
        }
      `}</style>

      {/* Header & Main Actions */}
      <div className="presensi-header-wrap" style={{ padding: "0 24px", display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "10px" }}>
        <div style={{ flex: "1 1 240px", minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: "7px", flexWrap: "wrap" }}>
            <h4 style={{ fontSize: "clamp(1.02rem, 4vw, 1.22rem)", fontWeight: "800", margin: 0 }}>📅 Tabel Presensi</h4>
            <SaveStatusBadge
              status={saveBadgeState.status}
              savingCount={saveBadgeState.savingCount}
              failedCount={saveBadgeState.failedCount}
              idleLabel="Tersimpan otomatis"
              savedLabel="Tersimpan otomatis"
              compact
            />
            <button
              type="button"
              onClick={() => setShowLegend((v) => !v)}
              aria-expanded={showLegend}
              title="Tampilkan keterangan kode kehadiran H/I/S/D/A"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                padding: "3px 8px",
                borderRadius: "999px",
                fontSize: "0.7rem",
                fontWeight: "700",
                fontFamily: "inherit",
                cursor: "pointer",
                border: showLegend ? "1px solid var(--primary)" : "1px solid var(--border-color)",
                backgroundColor: showLegend ? "var(--primary-glow)" : "var(--bg-secondary)",
                color: showLegend ? "var(--primary)" : "var(--text-secondary)",
                whiteSpace: "nowrap",
              }}
            >
              ⓘ H/I/S/D/A
            </button>
          </div>
          {showLegend && (
            <div
              className="animate-fade-in"
              style={{
                marginTop: "6px",
                padding: "6px 10px",
                borderRadius: "8px",
                backgroundColor: "var(--bg-secondary)",
                border: "1px solid var(--border-color)",
                fontSize: "0.73rem",
                color: "var(--text-secondary)",
                lineHeight: 1.45,
              }}
            >
              <strong style={{ color: "var(--success)" }}>H</strong> Hadir ·{" "}
              <strong style={{ color: "#3b82f6" }}>I</strong> Izin ·{" "}
              <strong style={{ color: "var(--warning)" }}>S</strong> Sakit ·{" "}
              <strong style={{ color: "#8b5cf6" }}>D</strong> Dispen ·{" "}
              <strong style={{ color: "var(--danger)" }}>A</strong> Alpha — ketuk sel kosong = Hadir; ketuk ulang / tahan untuk ubah.
            </div>
          )}
        </div>

        <div className="presensi-actions-grid" style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
          <button
            type="button"
            onClick={async () => {
              if (!sortedPertemuan.length) {
                await alertAsync("Belum ada pertemuan. Silakan buat pertemuan terlebih dahulu dengan tombol 'Tambah' sebelum menggunakan pemindai QR.");
                return;
              }
              setQrModalOpen(true);
            }}
            className="btn"
            style={{
              fontSize: "0.76rem",
              padding: "7px 8px",
              minWidth: 0,
              overflow: "hidden",
              backgroundColor: "rgba(59, 130, 246, 0.08)",
              color: "#3b82f6",
              border: "1px solid rgba(59, 130, 246, 0.25)",
              borderRadius: "8px",
              cursor: "pointer",
              fontWeight: "700",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "4px",
              whiteSpace: "nowrap",
              minHeight: "36px",
            }}
          >
            📷 Scan QR
          </button>
          <button
            type="button"
            onClick={() => setAgendaModalOpen(true)}
            className="btn"
            style={{
              fontSize: "0.76rem",
              padding: "7px 8px",
              minWidth: 0,
              overflow: "hidden",
              backgroundColor: "var(--bg-secondary)",
              color: "var(--text-primary)",
              border: "1px solid var(--border-color)",
              borderRadius: "8px",
              cursor: "pointer",
              fontWeight: "700",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "4px",
              whiteSpace: "nowrap",
              minHeight: "36px",
            }}
          >
            📖 Jurnal
            {sortedPertemuan.length > 0 && unmarkedJurnalCount > 0 && (
              <span
                style={{
                  fontSize: "0.65rem",
                  fontWeight: "800",
                  padding: "1px 5px",
                  borderRadius: "999px",
                  backgroundColor: "rgba(245, 158, 11, 0.16)",
                  color: "#d97706",
                  border: "1px solid rgba(245, 158, 11, 0.35)",
                  lineHeight: 1.1,
                }}
              >
                {unmarkedJurnalCount}
                <span className="hide-on-mobile"> belum</span>
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={handleOpenAddPertemuan}
            className="btn btn-primary"
            style={{
              fontSize: "0.76rem",
              padding: "7px 8px",
              minWidth: 0,
              overflow: "hidden",
              fontWeight: "700",
              borderRadius: "8px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "4px",
              whiteSpace: "nowrap",
              minHeight: "36px",
            }}
          >
            ➕ Tambah<span className="hide-on-mobile"> Pertemuan</span>
          </button>
        </div>
      </div>

      {/* Info Absen Harian Kelas dari Wali Kelas / Perwakilan */}
      {dailyClassInfo?.available && (
        <div className="presensi-header-wrap" style={{ padding: "0 24px" }}>
          <div
            style={{
              background: "rgba(59, 130, 246, 0.05)",
              border: "1px solid rgba(59, 130, 246, 0.28)",
              borderRadius: "10px",
              padding: "10px 14px",
              display: "flex",
              flexDirection: "column",
              gap: "8px",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => setDailyInfoExpanded((prev) => !prev)}
                style={{
                  background: "none",
                  border: "none",
                  padding: 0,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  flexWrap: "wrap",
                  textAlign: "left",
                  flex: "1 1 240px",
                }}
              >
                <span style={{ fontSize: "0.8rem", fontWeight: "800", color: "var(--primary)" }}>
                  📋 Absen Harian Kelas ({dailyClassInfo.tanggal}):
                </span>
                {dailyClassInfo.isSubmitted ? (
                  <span style={{ fontSize: "0.76rem", fontWeight: "700", color: "var(--text-primary)" }}>
                    {(dailyClassInfo.counts?.S || 0) === 0 &&
                    (dailyClassInfo.counts?.I || 0) === 0 &&
                    (dailyClassInfo.counts?.D || 0) === 0 &&
                    (dailyClassInfo.counts?.A || 0) === 0
                      ? "✅ Semua Hadir"
                      : `S: ${dailyClassInfo.counts?.S || 0} • I: ${dailyClassInfo.counts?.I || 0} • D: ${dailyClassInfo.counts?.D || 0} • A: ${dailyClassInfo.counts?.A || 0}`}
                    {dailyClassInfo.submittedBy ? ` (${dailyClassInfo.submittedBy})` : ""}
                  </span>
                ) : (
                  <span style={{ fontSize: "0.75rem", color: "#b45309", fontWeight: "700" }}>
                    ⏳ Belum diisi perwakilan kelas
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setDailyInfoExpanded((prev) => !prev)}
                style={{
                  background: "none",
                  border: "none",
                  padding: "4px 6px",
                  fontSize: "0.74rem",
                  fontWeight: "700",
                  color: "var(--primary)",
                  cursor: "pointer",
                }}
              >
                {dailyInfoExpanded ? "Tutup ▴" : "Detail ▾"}
              </button>
            </div>

            {dailyInfoExpanded && (
              <div style={{ paddingTop: "8px", borderTop: "1px dashed rgba(59, 130, 246, 0.25)", display: "flex", flexDirection: "column", gap: "8px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <span style={{ fontSize: "0.74rem", fontWeight: "700", color: "var(--text-secondary)" }}>Cek tanggal lain:</span>
                  <input
                    type="date"
                    value={dailyDate || dailyClassInfo.tanggal || ""}
                    onChange={(e) => setDailyDate(e.target.value)}
                    className="form-input"
                    style={{ padding: "4px 8px", fontSize: "0.78rem", width: "auto" }}
                  />
                </div>
                {dailyClassInfo.details?.length > 0 ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                    {dailyClassInfo.details.map((d) => (
                      <div key={d.nisn} style={{ fontSize: "0.76rem", color: "var(--text-primary)", display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                        <span
                          style={{
                            fontSize: "0.68rem",
                            fontWeight: "800",
                            padding: "1px 6px",
                            borderRadius: "6px",
                            backgroundColor:
                              d.status === "S"
                                ? "rgba(245, 158, 11, 0.16)"
                                : d.status === "I"
                                  ? "rgba(59, 130, 246, 0.16)"
                                  : d.status === "D"
                                    ? "rgba(139, 92, 246, 0.16)"
                                    : "rgba(239, 68, 68, 0.16)",
                            color:
                              d.status === "S"
                                ? "#b45309"
                                : d.status === "I"
                                  ? "#1d4ed8"
                                  : d.status === "D"
                                    ? "#6d28d9"
                                    : "#b91c1c",
                          }}
                        >
                          {d.status}
                        </span>
                        <strong>{maskName(d.nama)}</strong>
                        {d.catatan && <span style={{ color: "var(--text-secondary)" }}>— {d.catatan}</span>}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                    {dailyClassInfo.isSubmitted ? "Tidak ada siswa yang Sakit / Izin / Dispen / Alpha pada tanggal ini." : "Belum ada catatan ketidakhadiran."}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Merged Compact Utility Bar (Density + % Hadir) */}
      <div className="presensi-header-wrap" style={{ padding: "0 24px" }}>
        <div
          style={{
            background: "var(--bg-secondary)",
            border: "1px solid var(--border-color)",
            borderRadius: "10px",
            padding: "8px 10px",
            display: "flex",
            flexDirection: "column",
            gap: "8px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
            <TableDensityControl density={tableDensity} onChange={setTableDensity} compact />
            <button
              type="button"
              onClick={() => setSettingsExpanded((prev) => !prev)}
              aria-expanded={settingsExpanded}
              style={{
                background: "none",
                border: "none",
                padding: "4px 2px",
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                color: "var(--text-primary)",
                fontFamily: "inherit",
              }}
            >
              <span style={{ fontSize: "0.74rem", fontWeight: "700", color: "var(--text-secondary)", whiteSpace: "nowrap" }}>
                ⚙️ % Hadir:
              </span>
              <span
                style={{
                  fontSize: "0.71rem",
                  fontWeight: "800",
                  padding: "2px 7px",
                  borderRadius: "999px",
                  backgroundColor: "var(--primary-glow)",
                  color: "var(--primary)",
                  whiteSpace: "nowrap",
                }}
              >
                {activeStatusLabels}
              </span>
              <span style={{ fontSize: "0.72rem", color: "var(--text-muted)", fontWeight: "700" }}>
                {settingsExpanded ? "▲" : "▾"}
              </span>
            </button>
          </div>

          {settingsExpanded && (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "10px", paddingTop: "8px", borderTop: "1px dashed var(--border-color)" }}>
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                {allStatus.map((s) => {
                  const active = statusHitung.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => toggleStatus(s.id)}
                      title={active ? `Klik untuk tidak menghitung ${s.label} sebagai hadir` : `Klik untuk menghitung ${s.label} sebagai hadir`}
                      style={{
                        padding: "5px 12px",
                        borderRadius: "20px",
                        border: `2px solid ${active ? s.color : "var(--border-color)"}`,
                        background: active ? `${s.color}22` : "transparent",
                        color: active ? s.color : "var(--text-muted)",
                        fontWeight: "700",
                        fontSize: "0.78rem",
                        cursor: "pointer",
                        transition: "all 0.18s",
                        userSelect: "none",
                      }}
                    >
                      {active ? "✓ " : ""}
                      {s.id} – {s.label}
                    </button>
                  );
                })}
              </div>
              <div style={{ fontSize: "0.72rem", color: "var(--text-muted)", fontStyle: "italic" }}>
                Alpha tidak bisa dianggap hadir
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Ringkasan Statistik Presensi (Desktop) */}
      {sortedPertemuan.length > 0 && (
        <>
          <div className="presensi-stats-grid hide-on-mobile">
            <div className="glass-card presensi-stats-card">
              <div style={{ fontSize: "1.8rem" }}>📅</div>
              <div>
                <div style={{ fontSize: "1.3rem", fontWeight: "800", color: "var(--primary)", lineHeight: 1.2 }}>{presensiStats.totalPertemuan}</div>
                <div style={{ fontSize: "0.7rem", fontWeight: "700", color: "var(--text-muted)", textTransform: "uppercase", marginTop: "2px" }}>Total Pertemuan</div>
              </div>
            </div>

            <div className="glass-card presensi-stats-card">
              <div style={{ fontSize: "1.8rem" }}>📈</div>
              <div>
                <div style={{ fontSize: "1.3rem", fontWeight: "800", color: presensiStats.avgAttendance >= 85 ? "var(--success)" : "var(--warning)", lineHeight: 1.2 }}>{presensiStats.avgAttendance}%</div>
                <div style={{ fontSize: "0.7rem", fontWeight: "700", color: "var(--text-muted)", textTransform: "uppercase", marginTop: "2px" }}>Rata-Rata Kehadiran ({activeStatusLabels})</div>
              </div>
            </div>

            <div className="glass-card presensi-stats-card presensi-accum-card">
              <div style={{ fontSize: "1.8rem" }}>📊</div>
              <div style={{ flex: 1 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: "10px", flexWrap: "wrap" }}>
                  <div>
                    <span style={{ fontSize: "1.05rem", fontWeight: "800", color: "var(--success)" }}>{presensiStats.totalH}</span>
                    <span style={{ fontSize: "0.68rem", color: "var(--text-secondary)", marginLeft: "4px", fontWeight: "600" }}>Hadir</span>
                  </div>
                  <div>
                    <span style={{ fontSize: "1.05rem", fontWeight: "800", color: "#3b82f6" }}>{presensiStats.totalI}</span>
                    <span style={{ fontSize: "0.68rem", color: "var(--text-secondary)", marginLeft: "4px", fontWeight: "600" }}>Izin</span>
                  </div>
                  <div>
                    <span style={{ fontSize: "1.05rem", fontWeight: "800", color: "var(--warning)" }}>{presensiStats.totalS}</span>
                    <span style={{ fontSize: "0.68rem", color: "var(--text-secondary)", marginLeft: "4px", fontWeight: "600" }}>Sakit</span>
                  </div>
                  <div>
                    <span style={{ fontSize: "1.05rem", fontWeight: "800", color: "var(--danger)" }}>{presensiStats.totalA}</span>
                    <span style={{ fontSize: "0.68rem", color: "var(--text-secondary)", marginLeft: "4px", fontWeight: "600" }}>Alpha</span>
                  </div>
                  <div>
                    <span style={{ fontSize: "1.05rem", fontWeight: "800", color: "#8b5cf6" }}>{presensiStats.totalD}</span>
                    <span style={{ fontSize: "0.68rem", color: "var(--text-secondary)", marginLeft: "4px", fontWeight: "600" }}>Dispensasi</span>
                  </div>
                </div>
                <div style={{ fontSize: "0.7rem", fontWeight: "700", color: "var(--text-muted)", textTransform: "uppercase", marginTop: "4px" }}>Akumulasi Kehadiran Kelas</div>
              </div>
            </div>
          </div>

          {/* Ringkasan Strip Kompak Mobile */}
          <div className="presensi-mobile-strip">
            <div style={{ display: "flex", gap: "10px", alignItems: "center", fontWeight: "700" }}>
              <span>📅 {presensiStats.totalPertemuan} Pert.</span>
              <span style={{ color: presensiStats.avgAttendance >= 85 ? "var(--success)" : "var(--warning)" }}>
                📈 {presensiStats.avgAttendance}% Hadir
              </span>
            </div>
            <div style={{ display: "flex", gap: "8px", fontWeight: "700", fontSize: "0.72rem" }}>
              <span style={{ color: "var(--success)" }}>H:{presensiStats.totalH}</span>
              <span style={{ color: "#3b82f6" }}>I:{presensiStats.totalI}</span>
              <span style={{ color: "var(--warning)" }}>S:{presensiStats.totalS}</span>
              <span style={{ color: "var(--danger)" }}>A:{presensiStats.totalA}</span>
            </div>
          </div>
        </>
      )}

      {/* Active-Only Quick Bar (muncul hanya saat ada pertemuan yang dibuka kuncinya) */}
      {activeUnlockedPertemuan && (
        <div className="presensi-header-wrap" style={{ padding: "0 24px" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "8px",
              padding: "6px 10px",
              borderRadius: "9px",
              backgroundColor: "rgba(5, 150, 105, 0.08)",
              border: "1px solid rgba(5, 150, 105, 0.28)",
            }}
          >
            <button
              type="button"
              disabled={isMarkingAllPresent || blankCountForActive === 0 || !onMarkAllPresent}
              onClick={() => onMarkAllPresent?.(activeUnlockedPertemuan.id)}
              style={{
                padding: "5px 11px",
                borderRadius: "7px",
                border: "none",
                backgroundColor:
                  blankCountForActive === 0 ? "rgba(5, 150, 105, 0.16)" : "#059669",
                color: blankCountForActive === 0 ? "#059669" : "#ffffff",
                fontSize: "0.75rem",
                fontWeight: "800",
                fontFamily: "inherit",
                cursor:
                  isMarkingAllPresent || blankCountForActive === 0
                    ? "default"
                    : "pointer",
                opacity: isMarkingAllPresent ? 0.7 : 1,
                whiteSpace: "nowrap",
              }}
            >
              {isMarkingAllPresent
                ? "⏳ Menyimpan..."
                : blankCountForActive > 0
                  ? `✓ Semua Hadir (${blankCountForActive} kosong)`
                  : "✓ Semua Terisi"}
            </button>
            <div style={{ display: "inline-flex", alignItems: "center", gap: "8px", fontSize: "0.74rem", fontWeight: "700", color: "var(--text-secondary)" }}>
              <span style={{ whiteSpace: "nowrap" }}>
                🔓 {activeUnlockedPertemuan.nama.replace(/Pertemuan/i, "Pert.")} terbuka
              </span>
              {typeof onLockAllPertemuan === "function" && (
                <button
                  type="button"
                  onClick={onLockAllPertemuan}
                  className="btn btn-secondary"
                  style={{ padding: "3px 9px", fontSize: "0.71rem", fontWeight: "700", whiteSpace: "nowrap" }}
                >
                  🔒 Kunci
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tabel Presensi */}
      <div className="table-container" style={{ margin: 0, borderRadius: 0, borderRight: "none", borderLeft: "none", overflowX: "auto", overflowY: "auto", maxHeight: "76dvh" }}>
        <table className={`premium-table crosshair-highlight presensi-table ${getTableDensityClass(tableDensity)}`} style={{ width: "100%", minWidth: tableDensity === "small" ? "340px" : "520px" }}>
          <thead style={{ position: "sticky", top: 0, zIndex: 20 }}>
            <tr>
              <th className="col-select" style={{ width: "44px", minWidth: "44px", textAlign: "center", backgroundColor: "var(--bg-tertiary)" }}>
                <input
                  type="checkbox"
                  checked={studentsToRender.length > 0 && selectedNisns.length === studentsToRender.length}
                  onChange={handleSelectAllStudents}
                  style={{ cursor: "pointer", width: "16px", height: "16px" }}
                  aria-label="Pilih semua siswa"
                />
              </th>
              <th className="col-no" style={{ width: "40px", minWidth: "40px", textAlign: "center", backgroundColor: "var(--bg-tertiary)" }}>
                No
              </th>
              <th className="sticky-nama" style={{ position: "sticky", top: 0, zIndex: 30, backgroundColor: "var(--bg-tertiary)", boxShadow: "4px 0 8px rgba(0,0,0,0.05)" }}>
                Nama Siswa
              </th>

              {sortedPertemuan.map((p) => {
                const isUnlocked = unlockedPertemuanIds.includes(p.id);
                const isDimmed = unlockedPertemuanIds.length > 0 && !isUnlocked;
                return (
                  <th
                    key={p.id}
                    className="presensi-pertemuan-th"
                    style={{
                      textAlign: "center",
                      backgroundColor: "var(--bg-tertiary)",
                      position: "relative",
                      opacity: isDimmed ? 0.35 : 1,
                      transition: "opacity 0.2s ease",
                    }}
                  >
                    <div
                      style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "2px", cursor: "pointer" }}
                      onClick={() => setFocusColumn({ type: "presensi", id: p.id, nama: p.nama, kegiatan: p.kegiatan })}
                      title="Klik untuk masuk ke Mode Fokus Pertemuan"
                    >
                      <span className="presensi-pertemuan-title" style={{ fontSize: "0.82rem", fontWeight: "800", color: "var(--text-primary)", paddingRight: "14px", whiteSpace: "nowrap" }} title={p.nama}>
                        {p.nama.replace(/Pertemuan/i, "Pert.")}
                      </span>
                      <div className="presensi-pertemuan-date" style={{ fontSize: "0.7rem", color: "var(--text-muted)", fontWeight: "600", whiteSpace: "nowrap" }} title={p.tanggal}>
                        {formatMeetingDateByDensity(p.tanggal, tableDensity)}
                      </div>
                      <span className="presensi-pertemuan-focus-icon" style={{ position: "absolute", top: "4px", right: "6px", color: "var(--primary)", opacity: 0.8, display: "flex", alignItems: "center", justifyContent: "center" }} title="Mode Fokus">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>
                      </span>
                      {p.materi && (
                        <div className="presensi-pertemuan-meta" style={{ fontSize: "0.65rem", color: "var(--text-secondary)", fontWeight: "500", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", marginTop: "2px", fontStyle: "italic" }} title={`Materi: ${p.materi}`}>
                          {p.materi}
                        </div>
                      )}
                      {p.kegiatan && (
                        <div className="presensi-pertemuan-meta" style={{ fontSize: "0.65rem", color: "var(--text-secondary)", fontWeight: "500", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", marginTop: "1px", fontStyle: "italic" }} title={`Kegiatan: ${p.kegiatan}`}>
                          {p.kegiatan}
                        </div>
                      )}
                    </div>

                    {/* Aksi Header Pertemuan — Progressive disclosure: Edit & Hapus hanya tampil saat kolom dibuka */}
                    <div className="presensi-header-actions" style={{ display: "flex", justifyContent: "center", alignItems: "center" }}>
                      {isUnlocked && (
                        <button
                          type="button"
                          className="presensi-header-btn presensi-header-secondary-btn"
                          onClick={(e) => { e.currentTarget.blur(); handleOpenEditPertemuan(p); }}
                          title="Ubah Pertemuan"
                          aria-label={`Ubah ${p.nama}`}
                          style={{ background: "rgba(59, 130, 246, 0.1)", borderRadius: "6px", border: "none", color: "var(--primary)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
                        >
                          ✏️
                        </button>
                      )}
                      <button
                        type="button"
                        className="presensi-header-btn"
                        onClick={(e) => { e.currentTarget.blur(); togglePertemuanLock(p.id); }}
                        aria-label={isUnlocked ? `Kunci ${p.nama}` : `Buka kunci ${p.nama}`}
                        style={{
                          background: isUnlocked ? "rgba(239, 68, 68, 0.18)" : "var(--bg-secondary)",
                          border: isUnlocked ? "1px solid #ef4444" : "1px solid var(--border-color)",
                          borderRadius: "6px",
                          color: isUnlocked ? "#ef4444" : "var(--text-muted)",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          transition: "all 0.2s",
                        }}
                        title={isUnlocked ? "Klik untuk mengunci kolom ini" : "Klik untuk membuka kunci kolom ini"}
                      >
                        {isUnlocked ? "🔓" : "🔒"}
                      </button>
                      {isUnlocked && (
                        <button
                          type="button"
                          className="presensi-header-btn presensi-header-secondary-btn"
                          onClick={(e) => {
                            e.currentTarget.blur();
                            triggerConfirm(
                              `Apakah Anda yakin ingin menghapus "${p.nama}"? Seluruh data kehadiran untuk pertemuan ini akan ikut terhapus secara permanen.`,
                              async () => {
                                const prevSkema = kelas.skemaPenilaian;
                                const updatedSkema = {
                                  ...prevSkema,
                                  pertemuan: (prevSkema?.pertemuan || []).filter((pt) => pt.id !== p.id),
                                };
                                setKelas((prev) => ({ ...prev, skemaPenilaian: updatedSkema }));
                                try {
                                  const res = await fetch(`/api/kelas/${kelas.id}`, {
                                    method: "PATCH",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({ skemaPenilaian: updatedSkema }),
                                  });
                                  if (!res.ok) throw new Error("Gagal menghapus pertemuan");
                                } catch (err) {
                                  console.error(err);
                                  setKelas((prev) => ({ ...prev, skemaPenilaian: prevSkema }));
                                  triggerAlert?.("Gagal menghapus pertemuan di server. Data dikembalikan ke semula.", null, { title: "Gagal Menghapus", isDanger: true });
                                }
                              },
                              { title: "Hapus Pertemuan", confirmText: "Ya, Hapus", isDanger: true }
                            );
                          }}
                          title="Hapus Pertemuan"
                          aria-label={`Hapus ${p.nama}`}
                          style={{ marginLeft: "2px", background: "rgba(239, 68, 68, 0.1)", borderRadius: "6px", border: "none", color: "var(--danger)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
                        >
                          🗑️
                        </button>
                      )}
                    </div>
                  </th>
                );
              })}

              {sortedPertemuan.length === 0 && (
                <th style={{ color: "var(--text-muted)", fontWeight: "500", fontStyle: "italic", textAlign: "center" }}>
                  Belum ada pertemuan. Klik &ldquo;Tambah Pertemuan&rdquo;.
                </th>
              )}

              {sortedPertemuan.length > 0 && (
                <>
                  <th className="presensi-stat-col" style={{ textAlign: "center", backgroundColor: "var(--bg-tertiary)", color: "var(--success)", opacity: unlockedPertemuanIds.length > 0 ? 0.35 : 1, transition: "opacity 0.2s ease" }}>H</th>
                  <th className="presensi-stat-col" style={{ textAlign: "center", backgroundColor: "var(--bg-tertiary)", color: "var(--warning)", opacity: unlockedPertemuanIds.length > 0 ? 0.35 : 1, transition: "opacity 0.2s ease" }}>I</th>
                  <th className="presensi-stat-col" style={{ textAlign: "center", backgroundColor: "var(--bg-tertiary)", color: "#3b82f6", opacity: unlockedPertemuanIds.length > 0 ? 0.35 : 1, transition: "opacity 0.2s ease" }}>S</th>
                  <th className="presensi-stat-col" style={{ textAlign: "center", backgroundColor: "var(--bg-tertiary)", color: "var(--danger)", opacity: unlockedPertemuanIds.length > 0 ? 0.35 : 1, transition: "opacity 0.2s ease" }}>A</th>
                  <th className="presensi-stat-col" style={{ textAlign: "center", backgroundColor: "var(--bg-tertiary)", color: "#8b5cf6", opacity: unlockedPertemuanIds.length > 0 ? 0.35 : 1, transition: "opacity 0.2s ease" }}>D</th>
                  <th className="presensi-pct-col" style={{ textAlign: "center", backgroundColor: "var(--bg-secondary)", color: "var(--primary)", fontWeight: "800", opacity: unlockedPertemuanIds.length > 0 ? 0.35 : 1, transition: "opacity 0.2s ease" }}>% Hadir</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {studentsToRender.length === 0 ? (
              <tr>
                <td colSpan={sortedPertemuan.length > 0 ? sortedPertemuan.length + 9 : 4} style={{ padding: "20px" }}>
                  {renderQuickStartWizard()}
                </td>
              </tr>
            ) : (
              studentsToRender.map((siswa, sIdx) => (
                <tr key={siswa.nisn} style={{ backgroundColor: sIdx % 2 === 0 ? "var(--bg-secondary)" : "var(--bg-primary)" }}>
                  <td className="col-select" style={{ width: "44px", minWidth: "44px", textAlign: "center", backgroundColor: sIdx % 2 === 0 ? "var(--bg-secondary)" : "var(--bg-primary)" }}>
                    <input
                      type="checkbox"
                      checked={selectedNisns.includes(siswa.nisn)}
                      onChange={() => handleSelectStudent(siswa.nisn)}
                      style={{ cursor: "pointer", width: "16px", height: "16px" }}
                      aria-label={`Pilih ${siswa.nama}`}
                    />
                  </td>
                  <td className="col-no" style={{ width: "40px", minWidth: "40px", textAlign: "center", color: "var(--text-secondary)", fontWeight: "bold", backgroundColor: sIdx % 2 === 0 ? "var(--bg-secondary)" : "var(--bg-primary)" }}>
                    {siswa.absenNo || sIdx + 1}
                  </td>
                  <td
                    className={`sticky-nama ${isNamaColumnExpanded ? "expanded-active" : ""}`}
                    onClick={toggleNamaExpand}
                    title="Klik untuk melihat nama lengkap"
                    style={{ position: "sticky", zIndex: 12, fontWeight: "600", backgroundColor: sIdx % 2 === 0 ? "var(--bg-secondary)" : "var(--bg-primary)", cursor: "pointer", boxShadow: "4px 0 8px rgba(0,0,0,0.05)" }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", width: "100%", overflow: "hidden" }}>
                      <span className="presensi-avatar-wrap" style={{ display: "inline-flex", flexShrink: 0 }}>
                        <UserAvatar
                          src={siswa.fotoUrl}
                          name={siswa.nama}
                          size={24}
                          masked={isPrivacyMasked}
                        />
                      </span>
                      <span style={{ textOverflow: "ellipsis", overflow: "hidden", whiteSpace: "nowrap", flex: 1, minWidth: 0, display: "block" }}>
                        {formatNameForMobile(siswa.nama, isNamaColumnExpanded)}
                      </span>
                    </div>
                  </td>

                  {sortedPertemuan.map((p) => {
                    const val = siswa.nilai?.[`_presensi_${p.id}`] || "";
                    const isUnlocked = unlockedPertemuanIds.includes(p.id);
                    const isDimmed = unlockedPertemuanIds.length > 0 && !isUnlocked;
                    const cellSaveStatus = saveStatus[`${siswa.nisn}-_presensi_${p.id}`];

                    return (
                      <td
                        key={p.id}
                        className="presensi-cell-td"
                        style={{
                          textAlign: "center",
                          opacity: isDimmed ? 0.35 : 1,
                          transition: "opacity 0.2s ease",
                        }}
                      >
                        <button
                          type="button"
                          className="presensi-cell-btn"
                          onClick={(e) => handlePresensiCellClick(e, siswa.nisn, siswa.nama, p.id, val, isUnlocked)}
                          onContextMenu={(e) => handlePresensiContextMenu(e, siswa.nisn, siswa.nama, p.id, val, isUnlocked)}
                          onTouchStart={(e) => {
                            if (!isUnlocked) return;
                            const targetEl = e.currentTarget;
                            touchTimerRef.current = setTimeout(() => {
                              openRadialMenu(targetEl, siswa.nisn, siswa.nama, p.id, val);
                            }, 450);
                          }}
                          onTouchEnd={() => {
                            if (touchTimerRef.current) {
                              clearTimeout(touchTimerRef.current);
                              touchTimerRef.current = null;
                            }
                          }}
                          onTouchMove={() => {
                            if (touchTimerRef.current) {
                              clearTimeout(touchTimerRef.current);
                              touchTimerRef.current = null;
                            }
                          }}
                          title={!isUnlocked ? "Kolom terkunci. Klik ikon gembok di atas/bawah kolom untuk mengedit." : "Klik 1x untuk Hadir (H). Klik lagi / klik kanan / tahan untuk membuka pilihan kehadiran (H/I/S/A/D/Reset)"}
                          style={{
                            fontWeight: "800",
                            cursor: !isUnlocked ? "not-allowed" : "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            lineHeight: 1,
                            backgroundColor:
                              val === "H"
                                ? "#10b981"
                                : val === "I"
                                ? "#f59e0b"
                                : val === "S"
                                ? "#3b82f6"
                                : val === "A"
                                ? "#ef4444"
                                : val === "D"
                                ? "#8b5cf6"
                                : isUnlocked
                                ? "rgba(59, 130, 246, 0.08)"
                                : "var(--bg-tertiary)",
                            color: val !== "" ? "#ffffff" : isUnlocked ? "var(--primary)" : "var(--text-muted)",
                            border:
                              cellSaveStatus === "failed"
                                ? "2px solid #dc2626"
                                : cellSaveStatus === "saving"
                                ? "2px solid var(--primary)"
                                : val !== ""
                                ? "none"
                                : isUnlocked
                                ? "1.5px dashed var(--primary)"
                                : "1px dashed var(--border-color)",
                            boxShadow: val !== "" ? "0 2px 6px rgba(0,0,0,0.18)" : "none",
                            transition: "all 0.2s ease",
                            opacity: !isUnlocked && val === "" ? 0.4 : cellSaveStatus === "saving" ? 0.75 : 1,
                            position: "relative",
                          }}
                        >
                          {val || (isUnlocked ? "+" : "-")}
                          {isUnlocked && val !== "" && (
                            <span
                              style={{
                                position: "absolute",
                                top: "3px",
                                right: "4px",
                                width: "5px",
                                height: "5px",
                                borderRadius: "50%",
                                backgroundColor: cellSaveStatus === "saved" ? "#ffffff" : "rgba(255, 255, 255, 0.75)",
                              }}
                            />
                          )}
                        </button>
                      </td>
                    );
                  })}

                  {sortedPertemuan.length === 0 && <td></td>}

                  {sortedPertemuan.length > 0 &&
                    (() => {
                      let countH = 0,
                        countI = 0,
                        countS = 0,
                        countA = 0,
                        countD = 0;
                      sortedPertemuan.forEach((p) => {
                        const status = siswa.nilai?.[`_presensi_${p.id}`];
                        if (status === "H") countH++;
                        else if (status === "I") countI++;
                        else if (status === "S") countS++;
                        else if (status === "A") countA++;
                        else if (status === "D") countD++;
                      });
                      const totalP = sortedPertemuan.length;
                      const countDianggapHadir = sortedPertemuan.filter((p) => {
                        const st = siswa.nilai?.[`_presensi_${p.id}`];
                        return st && statusHitung.includes(st);
                      }).length;
                      const persentase = totalP > 0 ? Math.round((countDianggapHadir / totalP) * 100) : 0;
                      const summaryOpacity = unlockedPertemuanIds.length > 0 ? 0.35 : 1;
                      return (
                        <>
                          <td className="presensi-stat-col" style={{ textAlign: "center", fontWeight: "700", color: "var(--success)", backgroundColor: "rgba(16, 185, 129, 0.02)", opacity: summaryOpacity, transition: "opacity 0.2s ease" }}>{countH}</td>
                          <td className="presensi-stat-col" style={{ textAlign: "center", fontWeight: "700", color: "var(--warning)", backgroundColor: "rgba(245, 158, 11, 0.02)", opacity: summaryOpacity, transition: "opacity 0.2s ease" }}>{countI}</td>
                          <td className="presensi-stat-col" style={{ textAlign: "center", fontWeight: "700", color: "#3b82f6", backgroundColor: "rgba(59, 130, 246, 0.02)", opacity: summaryOpacity, transition: "opacity 0.2s ease" }}>{countS}</td>
                          <td className="presensi-stat-col" style={{ textAlign: "center", fontWeight: "700", color: "var(--danger)", backgroundColor: "rgba(239, 68, 68, 0.02)", opacity: summaryOpacity, transition: "opacity 0.2s ease" }}>{countA}</td>
                          <td className="presensi-stat-col" style={{ textAlign: "center", fontWeight: "700", color: "#8b5cf6", backgroundColor: "rgba(139, 92, 246, 0.02)", opacity: summaryOpacity, transition: "opacity 0.2s ease" }}>{countD}</td>
                          <td className="presensi-pct-col" style={{ textAlign: "center", fontWeight: "800", color: "var(--primary)", backgroundColor: "rgba(59, 130, 246, 0.05)", fontSize: "0.92rem", opacity: summaryOpacity, transition: "opacity 0.2s ease" }}>{persentase}%</td>
                        </>
                      );
                    })()}
                </tr>
              ))
            )}
          </tbody>
          <tfoot>
            <tr style={{ backgroundColor: "var(--bg-tertiary)", borderTop: "2px solid var(--border-color)" }}>
              <td colSpan={3} style={{ textAlign: "right", fontWeight: "700", padding: "10px 16px", color: "var(--text-secondary)", fontSize: "0.8rem" }}>
                Status Kunci:
              </td>
              {sortedPertemuan.map((p) => {
                const isUnlocked = unlockedPertemuanIds.includes(p.id);
                const isDimmed = unlockedPertemuanIds.length > 0 && !isUnlocked;
                return (
                  <td
                    key={p.id}
                    style={{
                      textAlign: "center",
                      padding: "8px",
                      opacity: isDimmed ? 0.35 : 1,
                      transition: "opacity 0.2s ease",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => togglePertemuanLock(p.id)}
                      aria-label={isUnlocked ? `Kunci ${p.nama}` : `Buka kunci ${p.nama}`}
                      style={{
                        background: isUnlocked ? "rgba(239, 68, 68, 0.2)" : "var(--bg-secondary)",
                        border: isUnlocked ? "1px solid #ef4444" : "1px solid var(--border-color)",
                        borderRadius: "6px",
                        minWidth: "32px",
                        minHeight: "32px",
                        padding: "4px 8px",
                        color: isUnlocked ? "#ef4444" : "var(--text-muted)",
                        cursor: "pointer",
                        fontSize: "0.78rem",
                        fontWeight: "bold",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "4px",
                        transition: "all 0.2s",
                      }}
                      title={isUnlocked ? "Klik untuk mengunci kolom ini" : "Klik untuk membuka kunci kolom ini"}
                    >
                      {isUnlocked ? "🔓" : "🔒"}
                    </button>
                  </td>
                );
              })}
              {sortedPertemuan.length > 0 && (
                <td colSpan={6} style={{ opacity: unlockedPertemuanIds.length > 0 ? 0.35 : 1, transition: "opacity 0.2s ease" }}></td>
              )}
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Dynamic Legend Reflecting Active % Attendance Settings */}
      <div className="presensi-header-wrap" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", padding: "0 24px", marginTop: "4px" }}>
        <div style={{ display: "flex", gap: "16px", fontSize: "0.82rem", color: "var(--text-secondary)", flexWrap: "wrap" }}>
          <span style={{ display: "flex", alignItems: "center", gap: "6px", fontWeight: "600" }}>
            <span style={{ width: "14px", height: "14px", borderRadius: "4px", backgroundColor: "var(--success)", display: "inline-block" }}></span>
            Hadir ({statusHitung.includes("H") ? "100" : "0"})
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: "6px", fontWeight: "600" }}>
            <span style={{ width: "14px", height: "14px", borderRadius: "4px", backgroundColor: "#3b82f6", display: "inline-block" }}></span>
            Sakit ({statusHitung.includes("S") ? "100" : "0"})
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: "6px", fontWeight: "600" }}>
            <span style={{ width: "14px", height: "14px", borderRadius: "4px", backgroundColor: "var(--warning)", display: "inline-block" }}></span>
            Izin ({statusHitung.includes("I") ? "100" : "0"})
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: "6px", fontWeight: "600" }}>
            <span style={{ width: "14px", height: "14px", borderRadius: "4px", backgroundColor: "var(--danger)", display: "inline-block" }}></span>
            Alpha (0)
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: "6px", fontWeight: "600" }}>
            <span style={{ width: "14px", height: "14px", borderRadius: "4px", backgroundColor: "#8b5cf6", display: "inline-block" }}></span>
            Dispensasi ({statusHitung.includes("D") ? "100" : "0"})
          </span>
        </div>
      </div>
    </div>
  );
}
