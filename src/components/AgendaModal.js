"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import SaveStatusBadge from "@/components/SaveStatusBadge";
import { usePrivacyMask } from "@/components/PrivacyMaskContext";
import { readReportConfigFromLocalStorage } from "@/lib/reportConfig";

const HARI_ID = [
  "Minggu",
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
];

const BULAN_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

const BULAN_PANJANG_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const STATUS_META = {
  terlaksana: {
    label: "Terlaksana",
    icon: "✓",
    badgeBg: "rgba(5, 150, 105, 0.14)",
    badgeBorder: "rgba(5, 150, 105, 0.35)",
    badgeColor: "#059669",
    activeBg: "#059669",
    activeBorder: "#059669",
    activeColor: "#ffffff",
  },
  tugas: {
    label: "Diganti Tugas",
    icon: "📝",
    badgeBg: "rgba(217, 119, 6, 0.14)",
    badgeBorder: "rgba(217, 119, 6, 0.35)",
    badgeColor: "#d97706",
    activeBg: "#d97706",
    activeBorder: "#d97706",
    activeColor: "#ffffff",
  },
  tidak_terlaksana: {
    label: "Tidak Terlaksana",
    icon: "✕",
    badgeBg: "rgba(100, 116, 139, 0.16)",
    badgeBorder: "rgba(100, 116, 139, 0.38)",
    badgeColor: "var(--text-secondary)",
    activeBg: "#64748b",
    activeBorder: "#64748b",
    activeColor: "#ffffff",
  },
};

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function parseIsoLocalDate(isoDate) {
  if (!isoDate || typeof isoDate !== "string") return null;
  const match = isoDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const dt = new Date(y, m - 1, d);
  if (
    dt.getFullYear() !== y ||
    dt.getMonth() !== m - 1 ||
    dt.getDate() !== d
  ) {
    return null;
  }
  return dt;
}

function formatTanggalIndo(isoDate) {
  const dt = parseIsoLocalDate(isoDate);
  if (!dt) return isoDate || "Tanggal belum diatur";
  return `${HARI_ID[dt.getDay()]}, ${dt.getDate()} ${BULAN_ID[dt.getMonth()]} ${dt.getFullYear()}`;
}

function formatTanggalPanjang(date = new Date()) {
  return `${date.getDate()} ${BULAN_PANJANG_ID[date.getMonth()]} ${date.getFullYear()}`;
}

function getMeetingAttendanceSummary(siswaList, pertemuanId, maskNameFn) {
  const list = Array.isArray(siswaList) ? siswaList : [];
  const totalSiswa = list.length;
  let filledCount = 0;
  let hadirCount = 0;
  const absentList = [];

  for (const s of list) {
    const raw = s?.nilai?.[`_presensi_${pertemuanId}`];
    if (raw === undefined || raw === null || raw === "") continue;
    const status = String(raw).trim().toUpperCase();
    if (!status) continue;
    filledCount += 1;
    if (status === "H") {
      hadirCount += 1;
    } else if (["S", "I", "A", "D"].includes(status)) {
      absentList.push({
        nama: typeof maskNameFn === "function" ? maskNameFn(s.nama) : s.nama,
        status,
      });
    }
  }

  return { totalSiswa, filledCount, hadirCount, absentList };
}

function getAbsentBadgeStyle(status) {
  if (status === "S") {
    return {
      backgroundColor: "rgba(245, 158, 11, 0.14)",
      color: "#d97706",
      border: "1px solid rgba(245, 158, 11, 0.3)",
    };
  }
  if (status === "I") {
    return {
      backgroundColor: "rgba(59, 130, 246, 0.14)",
      color: "#2563eb",
      border: "1px solid rgba(59, 130, 246, 0.3)",
    };
  }
  if (status === "D") {
    return {
      backgroundColor: "rgba(139, 92, 246, 0.14)",
      color: "#7c3aed",
      border: "1px solid rgba(139, 92, 246, 0.3)",
    };
  }
  return {
    backgroundColor: "rgba(239, 68, 68, 0.14)",
    color: "#dc2626",
    border: "1px solid rgba(239, 68, 68, 0.3)",
  };
}

export default function AgendaModal({
  isOpen,
  kelas,
  guruProfile,
  isLocked = false,
  handleLockedAction,
  onPatchPertemuan,
  onQuickAddToday,
  onOpenEditPertemuan,
  onGoToAttendance,
  onClose,
}) {
  const { maskName } = usePrivacyMask();
  const [drafts, setDrafts] = useState({});
  const [saveState, setSaveState] = useState("idle");
  const [errorBanner, setErrorBanner] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [isAddingToday, setIsAddingToday] = useState(false);

  const timersRef = useRef({});
  const inFlightCountRef = useRef(0);
  const lastSavedMapRef = useRef({});

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      Object.values(timers).forEach((t) => clearTimeout(t));
    };
  }, []);

  const chronologicalPertemuan = useMemo(() => {
    const raw = Array.isArray(kelas?.skemaPenilaian?.pertemuan)
      ? kelas.skemaPenilaian.pertemuan
      : [];
    return [...raw].sort((a, b) => {
      const da = String(a?.tanggal || "");
      const db = String(b?.tanggal || "");
      if (da !== db) return da.localeCompare(db);
      return String(a?.id || "").localeCompare(String(b?.id || ""));
    });
  }, [kelas]);

  const enrichedNewestFirst = useMemo(() => {
    const withPrev = chronologicalPertemuan.map((p, idx) => {
      let prevMateri = "";
      for (let i = idx - 1; i >= 0; i -= 1) {
        const candidate = String(chronologicalPertemuan[i]?.materi || "").trim();
        if (candidate) {
          prevMateri = candidate;
          break;
        }
      }
      const attendance = getMeetingAttendanceSummary(
        kelas?.siswa,
        p.id,
        maskName
      );
      return { p, prevMateri, attendance };
    });
    return withPrev.reverse();
  }, [chronologicalPertemuan, kelas?.siswa, maskName]);

  const stats = useMemo(() => {
    const total = chronologicalPertemuan.length;
    let terlaksana = 0;
    let tugas = 0;
    let tidakTerlaksana = 0;
    for (const p of chronologicalPertemuan) {
      if (p?.statusJurnal === "terlaksana") terlaksana += 1;
      else if (p?.statusJurnal === "tugas") tugas += 1;
      else if (p?.statusJurnal === "tidak_terlaksana") tidakTerlaksana += 1;
    }
    const marked = terlaksana + tugas + tidakTerlaksana;
    const unmarked = Math.max(0, total - marked);
    const pct = total > 0 ? Math.round((marked / total) * 100) : 0;
    return { total, marked, unmarked, terlaksana, tugas, tidakTerlaksana, pct };
  }, [chronologicalPertemuan]);

  const visibleCards = useMemo(() => {
    if (filterStatus === "all") return enrichedNewestFirst;
    if (filterStatus === "unmarked") {
      return enrichedNewestFirst.filter(({ p }) => !p?.statusJurnal);
    }
    return enrichedNewestFirst.filter(
      ({ p }) => p?.statusJurnal === filterStatus
    );
  }, [enrichedNewestFirst, filterStatus]);

  if (!isOpen || !kelas) return null;

  const isReadOnly = Boolean(isLocked || kelas.archived);

  const getFieldValue = (p, field) => {
    if (drafts[p.id] && drafts[p.id][field] !== undefined) {
      return drafts[p.id][field];
    }
    if (field === "kegiatan") {
      return p.kegiatan || p.keterangan || "";
    }
    return p[field] || "";
  };

  const commitPatch = async (pertemuanId, patch) => {
    if (typeof onPatchPertemuan !== "function") return false;
    inFlightCountRef.current += 1;
    setSaveState("saving");
    setErrorBanner("");

    let ok = false;
    try {
      ok = await onPatchPertemuan(pertemuanId, patch);
    } catch {
      ok = false;
    }

    inFlightCountRef.current = Math.max(0, inFlightCountRef.current - 1);
    if (ok) {
      lastSavedMapRef.current[pertemuanId] = {
        ...(lastSavedMapRef.current[pertemuanId] || {}),
        ...patch,
      };
      setSaveState(inFlightCountRef.current > 0 ? "saving" : "saved");
    } else {
      setSaveState("error");
      setErrorBanner("Gagal menyimpan perubahan jurnal ke server. Silakan coba lagi.");
    }
    return ok;
  };

  const scheduleTextSave = (p, nextMateri, nextKegiatan) => {
    if (timersRef.current[p.id]) {
      clearTimeout(timersRef.current[p.id]);
    }
    timersRef.current[p.id] = setTimeout(() => {
      delete timersRef.current[p.id];
      const serverMateri = String(p.materi || "").trim();
      const serverKegiatan = String(p.kegiatan || p.keterangan || "").trim();
      const cleanMateri = String(nextMateri || "").trim();
      const cleanKegiatan = String(nextKegiatan || "").trim();
      if (cleanMateri === serverMateri && cleanKegiatan === serverKegiatan) {
        return;
      }
      commitPatch(p.id, { materi: cleanMateri, kegiatan: cleanKegiatan });
    }, 700);
  };

  const flushTextSave = (p) => {
    if (timersRef.current[p.id]) {
      clearTimeout(timersRef.current[p.id]);
      delete timersRef.current[p.id];
    }
    const cleanMateri = String(getFieldValue(p, "materi") || "").trim();
    const cleanKegiatan = String(getFieldValue(p, "kegiatan") || "").trim();
    const serverMateri = String(p.materi || "").trim();
    const serverKegiatan = String(p.kegiatan || p.keterangan || "").trim();
    if (cleanMateri === serverMateri && cleanKegiatan === serverKegiatan) {
      return;
    }
    commitPatch(p.id, { materi: cleanMateri, kegiatan: cleanKegiatan });
  };

  const handleFieldChange = (p, field, value) => {
    if (isReadOnly) {
      if (isLocked && typeof handleLockedAction === "function") {
        handleLockedAction();
      }
      return;
    }
    const currentMateri =
      field === "materi" ? value : getFieldValue(p, "materi");
    const currentKegiatan =
      field === "kegiatan" ? value : getFieldValue(p, "kegiatan");
    setDrafts((prev) => ({
      ...prev,
      [p.id]: {
        materi: currentMateri,
        kegiatan: currentKegiatan,
      },
    }));
    scheduleTextSave(p, currentMateri, currentKegiatan);
  };

  const handleStatusClick = async (p, nextStatus) => {
    if (isReadOnly) {
      if (isLocked && typeof handleLockedAction === "function") {
        handleLockedAction();
      }
      return;
    }
    if (timersRef.current[p.id]) {
      clearTimeout(timersRef.current[p.id]);
      delete timersRef.current[p.id];
    }
    const targetStatus = p.statusJurnal === nextStatus ? "" : nextStatus;
    const cleanMateri = String(getFieldValue(p, "materi") || "").trim();
    const cleanKegiatan = String(getFieldValue(p, "kegiatan") || "").trim();
    await commitPatch(p.id, {
      materi: cleanMateri,
      kegiatan: cleanKegiatan,
      statusJurnal: targetStatus,
    });
  };

  const handleCopyPrevMateri = async (p, prevMateri) => {
    if (isReadOnly || !prevMateri) {
      if (isLocked && typeof handleLockedAction === "function") {
        handleLockedAction();
      }
      return;
    }
    if (timersRef.current[p.id]) {
      clearTimeout(timersRef.current[p.id]);
      delete timersRef.current[p.id];
    }
    const currentKegiatan = getFieldValue(p, "kegiatan");
    setDrafts((prev) => ({
      ...prev,
      [p.id]: {
        materi: prevMateri,
        kegiatan: currentKegiatan,
      },
    }));
    await commitPatch(p.id, {
      materi: prevMateri,
      kegiatan: String(currentKegiatan || "").trim(),
    });
  };

  const handleAddTodayClick = async () => {
    if (isReadOnly || typeof onQuickAddToday !== "function") {
      if (isLocked && typeof handleLockedAction === "function") {
        handleLockedAction();
      }
      return;
    }
    setIsAddingToday(true);
    setErrorBanner("");
    try {
      const created = await onQuickAddToday();
      if (created) {
        setFilterStatus("all");
        setSaveState("saved");
      } else {
        setSaveState("error");
        setErrorBanner("Gagal menambahkan pertemuan baru hari ini.");
      }
    } catch {
      setSaveState("error");
      setErrorBanner("Terjadi kesalahan saat menambahkan pertemuan hari ini.");
    } finally {
      setIsAddingToday(false);
    }
  };

  const handlePrintJurnal = () => {
    const printWin = window.open("", "_blank");
    if (!printWin) {
      setErrorBanner(
        "Jendela cetak diblokir oleh browser. Izinkan pop-up untuk situs ini lalu klik Cetak / PDF lagi."
      );
      return;
    }

    const localCfg = readReportConfigFromLocalStorage();
    const serverCfg = guruProfile?.report_config || {};
    const cfg = {
      namaSekolah:
        localCfg.namaSekolah || serverCfg.namaSekolah || "SMP / SMA / SMK",
      alamatSekolah: localCfg.alamatSekolah || serverCfg.alamatSekolah || "",
      telpSekolah: localCfg.telpSekolah || serverCfg.telpSekolah || "",
      kotaCetak: localCfg.kotaCetak || serverCfg.kotaCetak || "Kota",
      namaKepsek:
        localCfg.namaKepsek || serverCfg.namaKepsek || "________________________",
      nipKepsek: localCfg.nipKepsek || serverCfg.nipKepsek || "-",
      nipGuru: localCfg.nipGuru || serverCfg.nipGuru || "-",
      tanggalCetak:
        localCfg.tanggalCetak ||
        serverCfg.tanggalCetak ||
        formatTanggalPanjang(new Date()),
    };

    const namaGuru = guruProfile?.nama || "Guru Mata Pelajaran";
    const rowsHtml =
      chronologicalPertemuan.length > 0
        ? chronologicalPertemuan
            .map((p, idx) => {
              const att = getMeetingAttendanceSummary(
                kelas.siswa,
                p.id,
                maskName
              );
              const statusLabel = p.statusJurnal
                ? STATUS_META[p.statusJurnal]?.label || "-"
                : "Belum dicatat";
              const materiText = getFieldValue(p, "materi") || "-";
              const kegiatanText = getFieldValue(p, "kegiatan") || "";
              const attendanceText =
                att.filledCount === 0
                  ? "Belum diabsen"
                  : att.absentList.length === 0
                    ? `Hadir semua (${att.hadirCount})`
                    : `Hadir ${att.hadirCount} · Tidak hadir: ${att.absentList
                        .map((a) => `${a.nama} (${a.status})`)
                        .join(", ")}`;
              return `
                <tr>
                  <td style="text-align:center;">${idx + 1}</td>
                  <td>${escapeHtml(formatTanggalIndo(p.tanggal))}</td>
                  <td style="font-weight:600;">${escapeHtml(p.nama)}</td>
                  <td>
                    <div style="font-weight:600;">${escapeHtml(materiText)}</div>
                    ${
                      kegiatanText
                        ? `<div style="font-size:10px;color:#475569;margin-top:2px;">${escapeHtml(kegiatanText)}</div>`
                        : ""
                    }
                  </td>
                  <td style="text-align:center;">${escapeHtml(statusLabel)}</td>
                  <td style="font-size:10.5px;">${escapeHtml(attendanceText)}</td>
                </tr>
              `;
            })
            .join("")
        : `<tr><td colspan="6" style="text-align:center;padding:18px;color:#64748b;">Belum ada data pertemuan.</td></tr>`;

    const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Jurnal Mengajar - ${escapeHtml(kelas.nama)}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    * { box-sizing: border-box; }
    body { font-family: "Segoe UI", Arial, sans-serif; color: #0f172a; margin: 0; font-size: 11px; line-height: 1.4; }
    .kop { text-align: center; border-bottom: 3px double #0f172a; padding-bottom: 8px; margin-bottom: 14px; }
    .kop h1 { margin: 0; font-size: 16px; text-transform: uppercase; letter-spacing: 0.5px; }
    .kop p { margin: 2px 0 0; font-size: 10.5px; color: #334155; }
    .judul { text-align: center; margin: 0 0 12px; }
    .judul h2 { margin: 0; font-size: 13.5px; text-transform: uppercase; text-decoration: underline; }
    .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 20px; margin-bottom: 12px; font-size: 11px; }
    .meta div { display: flex; gap: 6px; }
    .meta span.lbl { width: 110px; font-weight: 600; flex-shrink: 0; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 22px; }
    th, td { border: 1px solid #334155; padding: 6px 7px; vertical-align: top; }
    th { background: #f1f5f9; font-weight: 700; font-size: 10.5px; text-transform: uppercase; text-align: center; }
    .ttd { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-top: 26px; page-break-inside: avoid; }
    .ttd-box { text-align: left; padding-left: 16px; }
    .ttd-space { height: 64px; }
    @media print { .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="kop">
    <h1>${escapeHtml(cfg.namaSekolah)}</h1>
    ${cfg.alamatSekolah ? `<p>${escapeHtml(cfg.alamatSekolah)}</p>` : ""}
    ${cfg.telpSekolah ? `<p>Telp: ${escapeHtml(cfg.telpSekolah)}</p>` : ""}
  </div>
  <div class="judul">
    <h2>Jurnal Mengajar Guru</h2>
  </div>
  <div class="meta">
    <div><span class="lbl">Kelas</span><span>: ${escapeHtml(kelas.nama)}</span></div>
    <div><span class="lbl">Tahun Ajaran</span><span>: ${escapeHtml(kelas.tahunAjaran || "-")} (${escapeHtml(kelas.semester || "Ganjil")})</span></div>
    <div><span class="lbl">Mata Pelajaran</span><span>: ${escapeHtml(kelas.mataPelajaran || "-")}</span></div>
    <div><span class="lbl">Guru Pengampu</span><span>: ${escapeHtml(namaGuru)}</span></div>
  </div>
  <table>
    <thead>
      <tr>
        <th style="width:32px;">No</th>
        <th style="width:118px;">Hari / Tanggal</th>
        <th style="width:74px;">Pertemuan</th>
        <th>Materi &amp; Catatan</th>
        <th style="width:94px;">Status</th>
        <th style="width:155px;">Kehadiran &amp; Siswa Tidak Hadir</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>
  <div class="ttd">
    <div class="ttd-box">
      <div>Mengetahui,</div>
      <div>Kepala Sekolah</div>
      <div class="ttd-space"></div>
      <div style="font-weight:700;text-decoration:underline;">${escapeHtml(cfg.namaKepsek)}</div>
      <div>NIP. ${escapeHtml(cfg.nipKepsek)}</div>
    </div>
    <div class="ttd-box">
      <div>${escapeHtml(cfg.kotaCetak)}, ${escapeHtml(cfg.tanggalCetak)}</div>
      <div>Guru Mata Pelajaran</div>
      <div class="ttd-space"></div>
      <div style="font-weight:700;text-decoration:underline;">${escapeHtml(namaGuru)}</div>
      <div>NIP. ${escapeHtml(cfg.nipGuru)}</div>
    </div>
  </div>
</body>
</html>`;

    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();
    printWin.focus();
    setTimeout(() => {
      try {
        printWin.print();
      } catch {
        // Abaikan bila jendela cetak sudah ditutup pengguna
      }
    }, 250);
  };

  return (
    <div
      className="animate-fade-in"
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(0,0,0,0.55)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1050,
        padding: "14px",
      }}
    >
      <div
        className="glass-card animate-fade-in"
        onClick={(e) => e.stopPropagation()}
        style={{
          backgroundColor: "var(--bg-primary)",
          maxWidth: "780px",
          width: "100%",
          padding: 0,
          maxHeight: "90dvh",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          border: "1px solid var(--border-color)",
          boxShadow: "var(--shadow-lg)",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "16px 20px",
            borderBottom: "1px solid var(--border-color)",
            backgroundColor: "var(--bg-secondary)",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
            flexShrink: 0,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: "12px",
              flexWrap: "wrap",
            }}
          >
            <div style={{ minWidth: 0, flex: "1 1 220px" }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  flexWrap: "wrap",
                }}
              >
                <h3
                  style={{
                    margin: 0,
                    fontSize: "1.18rem",
                    fontWeight: "800",
                    color: "var(--text-primary)",
                  }}
                >
                  📖 Jurnal Mengajar
                </h3>
                <span
                  style={{
                    fontSize: "0.72rem",
                    fontWeight: "700",
                    padding: "2px 9px",
                    borderRadius: "999px",
                    backgroundColor: "var(--primary-glow)",
                    color: "var(--primary)",
                  }}
                >
                  {kelas.nama} · {kelas.mataPelajaran || "Mapel"}
                </span>
              </div>
              <p
                style={{
                  margin: "5px 0 0",
                  fontSize: "0.79rem",
                  color: "var(--text-secondary)",
                  lineHeight: 1.45,
                }}
              >
                Kehadiran siswa ditarik otomatis dari tab Presensi. Pilih status
                pertemuan di bawah untuk mencatat jurnal tanpa mengetik ulang.
              </p>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                flexWrap: "wrap",
              }}
            >
              <SaveStatusBadge
                status={saveState}
                idleLabel="Tersimpan otomatis"
                savedLabel="Tersimpan otomatis"
                compact
              />
              {!isReadOnly && typeof onQuickAddToday === "function" && (
                <button
                  type="button"
                  onClick={handleAddTodayClick}
                  disabled={isAddingToday}
                  className="btn btn-primary"
                  style={{
                    padding: "6px 12px",
                    fontSize: "0.77rem",
                    fontWeight: "700",
                    minHeight: "34px",
                  }}
                >
                  {isAddingToday ? "⏳ Menambah..." : "➕ Hari Ini"}
                </button>
              )}
              <button
                type="button"
                onClick={handlePrintJurnal}
                className="btn btn-secondary"
                style={{
                  padding: "6px 12px",
                  fontSize: "0.77rem",
                  fontWeight: "700",
                  minHeight: "34px",
                }}
              >
                🖨️ Cetak / PDF
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup Jurnal Mengajar"
                style={{
                  background: "var(--bg-tertiary)",
                  border: "1px solid var(--border-color)",
                  borderRadius: "8px",
                  width: "34px",
                  height: "34px",
                  fontSize: "1rem",
                  cursor: "pointer",
                  color: "var(--text-secondary)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                ✕
              </button>
            </div>
          </div>

          {/* Progress & Filter Bar */}
          {stats.total > 0 && (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "8px",
                paddingTop: "4px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "10px",
                  flexWrap: "wrap",
                  fontSize: "0.78rem",
                }}
              >
                <span style={{ color: "var(--text-primary)", fontWeight: "700" }}>
                  Tercatat: {stats.marked} / {stats.total} pertemuan
                  {stats.unmarked > 0 ? (
                    <span style={{ color: "#d97706", fontWeight: "700" }}>
                      {" "}
                      · kurang {stats.unmarked} belum dicatat
                    </span>
                  ) : (
                    <span style={{ color: "var(--success)", fontWeight: "700" }}>
                      {" "}
                      · ✓ Semua pertemuan tercatat
                    </span>
                  )}
                </span>
                <span style={{ color: "var(--text-muted)", fontWeight: "700" }}>
                  {stats.pct}%
                </span>
              </div>
              <div
                style={{
                  width: "100%",
                  height: "6px",
                  borderRadius: "999px",
                  backgroundColor: "var(--bg-tertiary)",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    width: `${stats.pct}%`,
                    height: "100%",
                    borderRadius: "999px",
                    backgroundColor:
                      stats.unmarked === 0 ? "var(--success)" : "var(--primary)",
                    transition: "width 0.25s ease",
                  }}
                />
              </div>
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                {[
                  { id: "all", label: `Semua (${stats.total})` },
                  { id: "unmarked", label: `Belum Dicatat (${stats.unmarked})` },
                  { id: "terlaksana", label: `Terlaksana (${stats.terlaksana})` },
                  { id: "tugas", label: `Diganti Tugas (${stats.tugas})` },
                ].map((opt) => {
                  const active = filterStatus === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setFilterStatus(opt.id)}
                      style={{
                        padding: "4px 10px",
                        borderRadius: "999px",
                        fontSize: "0.73rem",
                        fontWeight: "700",
                        cursor: "pointer",
                        fontFamily: "inherit",
                        border: active
                          ? "1px solid var(--primary)"
                          : "1px solid var(--border-color)",
                        backgroundColor: active
                          ? "var(--primary)"
                          : "var(--bg-tertiary)",
                        color: active ? "#ffffff" : "var(--text-secondary)",
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {errorBanner && (
            <div
              role="alert"
              style={{
                padding: "8px 12px",
                borderRadius: "var(--radius-sm)",
                backgroundColor: "var(--danger-glow)",
                border: "1px solid rgba(239, 68, 68, 0.35)",
                color: "var(--danger)",
                fontSize: "0.78rem",
                fontWeight: "700",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "10px",
              }}
            >
              <span>⚠️ {errorBanner}</span>
              <button
                type="button"
                onClick={() => setErrorBanner("")}
                style={{
                  background: "none",
                  border: "none",
                  color: "var(--danger)",
                  cursor: "pointer",
                  fontWeight: "800",
                }}
              >
                ✕
              </button>
            </div>
          )}
        </div>

        {/* Body */}
        <div
          style={{
            padding: "16px 20px",
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
            gap: "14px",
            flex: 1,
          }}
        >
          {chronologicalPertemuan.length === 0 ? (
            <div
              style={{
                textAlign: "center",
                padding: "40px 20px",
                backgroundColor: "var(--bg-secondary)",
                borderRadius: "var(--radius-md)",
                border: "1.5px dashed var(--border-color)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: "12px",
              }}
            >
              <div style={{ fontSize: "2.4rem" }}>📘</div>
              <div
                style={{
                  fontSize: "1rem",
                  fontWeight: "800",
                  color: "var(--text-primary)",
                }}
              >
                Belum Ada Pertemuan
              </div>
              <p
                style={{
                  margin: 0,
                  fontSize: "0.84rem",
                  color: "var(--text-secondary)",
                  maxWidth: "380px",
                  lineHeight: 1.5,
                }}
              >
                Buat pertemuan pertama untuk langsung mencatat kehadiran siswa
                dan jurnal mengajar hari ini dalam satu tempat.
              </p>
              {!isReadOnly && typeof onQuickAddToday === "function" && (
                <button
                  type="button"
                  onClick={handleAddTodayClick}
                  disabled={isAddingToday}
                  className="btn btn-primary"
                  style={{ padding: "10px 18px", fontWeight: "700" }}
                >
                  {isAddingToday
                    ? "⏳ Menambahkan..."
                    : "➕ Buat Pertemuan Hari Ini"}
                </button>
              )}
            </div>
          ) : visibleCards.length === 0 ? (
            <div
              style={{
                textAlign: "center",
                padding: "32px 20px",
                color: "var(--text-secondary)",
                backgroundColor: "var(--bg-secondary)",
                borderRadius: "var(--radius-md)",
                border: "1px solid var(--border-color)",
                fontSize: "0.86rem",
              }}
            >
              Tidak ada pertemuan yang cocok dengan filter ini.{" "}
              <button
                type="button"
                onClick={() => setFilterStatus("all")}
                style={{
                  background: "none",
                  border: "none",
                  color: "var(--primary)",
                  fontWeight: "700",
                  cursor: "pointer",
                  textDecoration: "underline",
                  fontFamily: "inherit",
                }}
              >
                Tampilkan semua
              </button>
            </div>
          ) : (
            visibleCards.map(({ p, prevMateri, attendance }) => {
              const statusKey = p.statusJurnal || "";
              const statusBadge = STATUS_META[statusKey];
              const materiVal = getFieldValue(p, "materi");
              const kegiatanVal = getFieldValue(p, "kegiatan");
              const shownAbsent = attendance.absentList.slice(0, 6);
              const extraAbsentCount = Math.max(
                0,
                attendance.absentList.length - shownAbsent.length
              );

              return (
                <div
                  key={p.id}
                  style={{
                    padding: "14px 16px",
                    backgroundColor: "var(--bg-secondary)",
                    borderRadius: "var(--radius-md)",
                    border: statusBadge
                      ? `1px solid ${statusBadge.badgeBorder}`
                      : "1px solid var(--border-color)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "12px",
                  }}
                >
                  {/* Card Top Row */}
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "10px",
                      flexWrap: "wrap",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                        flexWrap: "wrap",
                      }}
                    >
                      <strong
                        style={{
                          fontSize: "0.96rem",
                          color: "var(--text-primary)",
                        }}
                      >
                        {p.nama}
                      </strong>
                      <span
                        style={{
                          fontSize: "0.78rem",
                          color: "var(--text-secondary)",
                          fontWeight: "600",
                        }}
                      >
                        · {formatTanggalIndo(p.tanggal)}
                      </span>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                      }}
                    >
                      <span
                        style={{
                          padding: "3px 10px",
                          borderRadius: "999px",
                          fontSize: "0.72rem",
                          fontWeight: "700",
                          backgroundColor: statusBadge
                            ? statusBadge.badgeBg
                            : "var(--bg-tertiary)",
                          border: statusBadge
                            ? `1px solid ${statusBadge.badgeBorder}`
                            : "1px solid var(--border-color)",
                          color: statusBadge
                            ? statusBadge.badgeColor
                            : "var(--text-muted)",
                        }}
                      >
                        {statusBadge
                          ? `${statusBadge.icon} ${statusBadge.label}`
                          : "Belum dicatat"}
                      </span>
                      {typeof onOpenEditPertemuan === "function" && (
                        <button
                          type="button"
                          onClick={() => onOpenEditPertemuan(p)}
                          title="Ubah nama atau tanggal pertemuan"
                          aria-label={`Pengaturan ${p.nama}`}
                          style={{
                            background: "var(--bg-tertiary)",
                            border: "1px solid var(--border-color)",
                            borderRadius: "7px",
                            width: "30px",
                            height: "30px",
                            cursor: "pointer",
                            fontSize: "0.82rem",
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          ⚙️
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Auto-pulled Attendance Bar */}
                  {attendance.filledCount === 0 ? (
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "10px",
                        flexWrap: "wrap",
                        padding: "9px 12px",
                        borderRadius: "var(--radius-sm)",
                        backgroundColor: "rgba(245, 158, 11, 0.09)",
                        border: "1px solid rgba(245, 158, 11, 0.28)",
                        fontSize: "0.79rem",
                      }}
                    >
                      <span style={{ color: "#d97706", fontWeight: "700" }}>
                        ⚠️ Absensi pertemuan ini belum diisi
                      </span>
                      {typeof onGoToAttendance === "function" && (
                        <button
                          type="button"
                          onClick={() => onGoToAttendance(p)}
                          style={{
                            padding: "5px 10px",
                            borderRadius: "7px",
                            border: "1px solid rgba(217, 119, 6, 0.4)",
                            backgroundColor: "var(--bg-secondary)",
                            color: "#d97706",
                            fontSize: "0.75rem",
                            fontWeight: "800",
                            cursor: "pointer",
                            fontFamily: "inherit",
                          }}
                        >
                          Isi Absen Sekarang →
                        </button>
                      )}
                    </div>
                  ) : (
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "10px",
                        flexWrap: "wrap",
                        padding: "9px 12px",
                        borderRadius: "var(--radius-sm)",
                        backgroundColor: "var(--bg-tertiary)",
                        border: "1px solid var(--border-color)",
                        fontSize: "0.78rem",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "6px",
                          flexWrap: "wrap",
                          flex: "1 1 220px",
                        }}
                      >
                        <span
                          style={{
                            fontWeight: "800",
                            color: "var(--success)",
                          }}
                        >
                          ✅ {attendance.hadirCount} Hadir
                        </span>
                        {attendance.absentList.length === 0 ? (
                          <span style={{ color: "var(--text-secondary)" }}>
                            · Lengkap hadir semua
                          </span>
                        ) : (
                          <>
                            <span style={{ color: "var(--text-secondary)" }}>
                              · Tidak hadir:
                            </span>
                            {shownAbsent.map((a, i) => (
                              <span
                                key={`${p.id}-abs-${i}`}
                                style={{
                                  padding: "2px 7px",
                                  borderRadius: "999px",
                                  fontSize: "0.71rem",
                                  fontWeight: "700",
                                  ...getAbsentBadgeStyle(a.status),
                                }}
                              >
                                {a.nama} ({a.status})
                              </span>
                            ))}
                            {extraAbsentCount > 0 && (
                              <span
                                style={{
                                  fontSize: "0.72rem",
                                  fontWeight: "700",
                                  color: "var(--text-secondary)",
                                }}
                              >
                                +{extraAbsentCount} lainnya
                              </span>
                            )}
                          </>
                        )}
                      </div>
                      {typeof onGoToAttendance === "function" && (
                        <button
                          type="button"
                          onClick={() => onGoToAttendance(p)}
                          style={{
                            padding: "4px 9px",
                            borderRadius: "7px",
                            border: "1px solid var(--border-color)",
                            backgroundColor: "var(--bg-secondary)",
                            color: "var(--primary)",
                            fontSize: "0.73rem",
                            fontWeight: "700",
                            cursor: "pointer",
                            fontFamily: "inherit",
                            whiteSpace: "nowrap",
                          }}
                        >
                          Ubah Absen
                        </button>
                      )}
                    </div>
                  )}

                  {/* Inline Inputs */}
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(auto-fit, minmax(220px, 1fr))",
                      gap: "10px",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "5px",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: "6px",
                          flexWrap: "wrap",
                        }}
                      >
                        <label
                          htmlFor={`jurnal-materi-${p.id}`}
                          style={{
                            fontSize: "0.74rem",
                            fontWeight: "700",
                            color: "var(--text-secondary)",
                          }}
                        >
                          Materi
                        </label>
                        {!isReadOnly && !String(materiVal).trim() && prevMateri && (
                          <button
                            type="button"
                            onClick={() => handleCopyPrevMateri(p, prevMateri)}
                            title={`Salin materi sebelumnya: ${prevMateri}`}
                            style={{
                              padding: "2px 8px",
                              borderRadius: "999px",
                              border: "1px solid rgba(59, 130, 246, 0.3)",
                              backgroundColor: "var(--primary-glow)",
                              color: "var(--primary)",
                              fontSize: "0.69rem",
                              fontWeight: "700",
                              cursor: "pointer",
                              fontFamily: "inherit",
                              maxWidth: "200px",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            ↺ Lanjut:{" "}
                            {prevMateri.length > 22
                              ? `${prevMateri.slice(0, 22)}…`
                              : prevMateri}
                          </button>
                        )}
                      </div>
                      <input
                        id={`jurnal-materi-${p.id}`}
                        type="text"
                        className="form-input"
                        value={materiVal}
                        readOnly={isReadOnly}
                        onChange={(e) =>
                          handleFieldChange(p, "materi", e.target.value)
                        }
                        onBlur={() => flushTextSave(p)}
                        placeholder="Tulis materi / topik pertemuan..."
                        style={{
                          fontSize: "0.84rem",
                          padding: "8px 11px",
                          minHeight: "38px",
                        }}
                      />
                    </div>

                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "5px",
                      }}
                    >
                      <label
                        htmlFor={`jurnal-catatan-${p.id}`}
                        style={{
                          fontSize: "0.74rem",
                          fontWeight: "700",
                          color: "var(--text-secondary)",
                        }}
                      >
                        Catatan / Kegiatan (opsional)
                      </label>
                      <input
                        id={`jurnal-catatan-${p.id}`}
                        type="text"
                        className="form-input"
                        value={kegiatanVal}
                        readOnly={isReadOnly}
                        onChange={(e) =>
                          handleFieldChange(p, "kegiatan", e.target.value)
                        }
                        onBlur={() => flushTextSave(p)}
                        placeholder="Contoh: Kelas aktif, lanjut latihan soal..."
                        style={{
                          fontSize: "0.84rem",
                          padding: "8px 11px",
                          minHeight: "38px",
                        }}
                      />
                    </div>
                  </div>

                  {/* 1-Click Semantic Status Buttons */}
                  <div
                    style={{
                      display: "flex",
                      gap: "8px",
                      flexWrap: "wrap",
                      paddingTop: "2px",
                    }}
                  >
                    {["terlaksana", "tugas", "tidak_terlaksana"].map((key) => {
                      const meta = STATUS_META[key];
                      const active = statusKey === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          disabled={isReadOnly}
                          onClick={() => handleStatusClick(p, key)}
                          style={{
                            flex: "1 1 130px",
                            minHeight: "38px",
                            padding: "7px 12px",
                            borderRadius: "9px",
                            fontSize: "0.8rem",
                            fontWeight: "700",
                            fontFamily: "inherit",
                            cursor: isReadOnly ? "not-allowed" : "pointer",
                            opacity: isReadOnly ? 0.6 : 1,
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: "6px",
                            transition: "all 0.15s ease",
                            backgroundColor: active
                              ? meta.activeBg
                              : "var(--bg-tertiary)",
                            border: active
                              ? `1px solid ${meta.activeBorder}`
                              : "1px solid var(--border-color)",
                            color: active
                              ? meta.activeColor
                              : "var(--text-primary)",
                          }}
                        >
                          <span aria-hidden="true">{meta.icon}</span>
                          <span>{meta.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
