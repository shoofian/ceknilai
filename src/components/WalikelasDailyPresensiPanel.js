"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import DailyPresensiEditor from "@/components/DailyPresensiEditor";
import { WEEKDAY_OPTIONS } from "@/lib/presensiHarian";
import {
  buildPresensiDayStrip,
  buildPresensiMonthDays,
  formatReadableDateId,
  getAvailablePresensiMonths,
  isSchoolDayDate,
  summarizeSessionEntries,
} from "@/lib/presensiDateHelpers";
import { usePrivacyMask } from "@/components/PrivacyMaskContext";
import { useConfirm } from "@/components/ConfirmProvider";

export default function WalikelasDailyPresensiPanel({
  tingkatan,
  rombelNama,
  tahunAjaran,
  semester,
  onReminderStateChange,
}) {
  const { maskName } = usePrivacyMask();
  const { alertAsync } = useConfirm();

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [config, setConfig] = useState(null);
  const [todayStatus, setTodayStatus] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [students, setStudents] = useState([]);

  const [subView, setSubView] = useState("harian"); // "harian" | "rekap"
  const [monitoringPeriod, setMonitoringPeriod] = useState("recent14"); // "recent14" | "all_submitted" | "YYYY-MM"
  const [monitoringFilter, setMonitoringFilter] = useState("all"); // "all" | "missing" | "submitted"
  const [configOpen, setConfigOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState("");

  // Config form states
  const [isEnabled, setIsEnabled] = useState(true);
  const [activeDays, setActiveDays] = useState([1, 2, 3, 4, 5]);
  const [pinDraft, setPinDraft] = useState("");
  const [savingConfig, setSavingConfig] = useState(false);
  const [savingSession, setSavingSession] = useState(false);
  const [copyToast, setCopyToast] = useState("");

  const fetchDailyData = useCallback(async () => {
    if (!tingkatan || !rombelNama) return;
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetch(
        `/api/walikelas/presensi-harian?tingkatan=${encodeURIComponent(tingkatan)}&rombel_nama=${encodeURIComponent(rombelNama)}`
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || "Gagal memuat data presensi harian kelas.");
        setLoading(false);
        return;
      }

      setConfig(data.config || null);
      setTodayStatus(data.todayStatus || null);
      setSessions(data.sessions || []);
      setStudents(data.students || []);
      onReminderStateChange?.(data.todayStatus || null);

      if (data.config) {
        setIsEnabled(Boolean(data.config.is_enabled));
        setActiveDays(data.config.active_days || [1, 2, 3, 4, 5]);
      } else {
        setConfigOpen(true);
      }

      setSelectedDate((prev) => prev || data.todayStatus?.dateStr || "");
    } catch {
      setErrorMsg("Gagal terhubung ke server.");
    } finally {
      setLoading(false);
    }
  }, [tingkatan, rombelNama, onReminderStateChange]);

  useEffect(() => {
    if (!tingkatan || !rombelNama) return;
    let active = true;
    fetch(
      `/api/walikelas/presensi-harian?tingkatan=${encodeURIComponent(tingkatan)}&rombel_nama=${encodeURIComponent(rombelNama)}`
    )
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })).catch(() => ({ ok: res.ok, data: {} })))
      .then(({ ok, data }) => {
        if (!active) return;
        if (!ok) {
          setErrorMsg(data.error || "Gagal memuat data presensi harian kelas.");
          setLoading(false);
          return;
        }
        setConfig(data.config || null);
        setTodayStatus(data.todayStatus || null);
        setSessions(data.sessions || []);
        setStudents(data.students || []);
        onReminderStateChange?.(data.todayStatus || null);

        if (data.config) {
          setIsEnabled(Boolean(data.config.is_enabled));
          setActiveDays(data.config.active_days || [1, 2, 3, 4, 5]);
        } else {
          setConfigOpen(true);
        }
        setSelectedDate((prev) => prev || data.todayStatus?.dateStr || "");
        setLoading(false);
      })
      .catch(() => {
        if (active) {
          setErrorMsg("Gagal terhubung ke server.");
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [tingkatan, rombelNama, onReminderStateChange]);

  const activeSession = useMemo(() => {
    return sessions.find((s) => String(s.tanggal) === String(selectedDate)) || null;
  }, [sessions, selectedDate]);

  const semesterRekap = useMemo(() => {
    const map = new Map();
    students.forEach((s) => {
      map.set(String(s.nisn), { nisn: s.nisn, nama: s.nama, S: 0, I: 0, D: 0, A: 0 });
    });

    sessions.forEach((sess) => {
      if (!sess?.is_submitted || !sess?.entries) return;
      Object.entries(sess.entries).forEach(([nisn, info]) => {
        const rec = map.get(String(nisn));
        if (!rec) return;
        const st = String(info?.status || "").toUpperCase();
        if (st === "S" || st === "I" || st === "D" || st === "A") {
          rec[st] += 1;
        }
      });
    });

    return Array.from(map.values()).sort((a, b) =>
      String(a.nama || "").localeCompare(String(b.nama || ""), "id")
    );
  }, [students, sessions]);

  const effectiveTodayStr = todayStatus?.dateStr || selectedDate || "";
  const dayStrip = useMemo(
    () => buildPresensiDayStrip(effectiveTodayStr, sessions, activeDays, 14),
    [effectiveTodayStr, sessions, activeDays]
  );
  const availableMonths = useMemo(
    () => getAvailablePresensiMonths(effectiveTodayStr, sessions),
    [effectiveTodayStr, sessions]
  );
  const monitoringBaseDays = useMemo(() => {
    if (monitoringPeriod === "recent14") return dayStrip;
    if (monitoringPeriod === "all_submitted") {
      return sessions
        .filter((s) => s?.is_submitted)
        .sort((a, b) => String(b.tanggal).localeCompare(String(a.tanggal)))
        .map((s) => ({
          dateStr: String(s.tanggal),
          fullDateLabel: formatReadableDateId(String(s.tanggal)),
          isToday: String(s.tanggal) === effectiveTodayStr,
          isSchoolDay: isSchoolDayDate(String(s.tanggal), activeDays),
          isSubmitted: true,
          isMissing: false,
          submittedBy: s.submitted_by || null,
          submittedAt: s.submitted_at || null,
          session: s,
        }));
    }
    return buildPresensiMonthDays(monitoringPeriod, effectiveTodayStr, sessions, activeDays);
  }, [monitoringPeriod, dayStrip, sessions, effectiveTodayStr, activeDays]);
  const missingDaysCount = useMemo(
    () => dayStrip.filter((d) => d.isMissing).length,
    [dayStrip]
  );
  const periodMissingCount = useMemo(
    () => monitoringBaseDays.filter((d) => d.isMissing).length,
    [monitoringBaseDays]
  );
  const filteredMonitoringDays = useMemo(() => {
    if (monitoringFilter === "missing") return monitoringBaseDays.filter((d) => d.isMissing);
    if (monitoringFilter === "submitted") return monitoringBaseDays.filter((d) => d.isSubmitted);
    return monitoringBaseDays;
  }, [monitoringBaseDays, monitoringFilter]);

  const selectedDayAbsences = useMemo(() => {
    const entries = activeSession?.entries || {};
    const statusLabels = { S: "Sakit", I: "Izin", D: "Dispen", A: "Alpha" };
    return students
      .map((s) => {
        const e = entries[s.nisn];
        const st = String(e?.status || "H").toUpperCase();
        if (st === "H") return null;
        return {
          nisn: s.nisn,
          nama: s.nama,
          status: st,
          statusLabel: statusLabels[st] || st,
          catatan: e?.catatan || "",
        };
      })
      .filter(Boolean);
  }, [activeSession, students]);

  const handleDownloadRekapCsv = () => {
    const header = ["No", "NISN", "Nama Siswa", "Sakit (S)", "Izin (I)", "Dispen (D)", "Alpha (A)", "Total S/I/A"];
    const escapeCsv = (val) => `"${String(val ?? "").replace(/"/g, '""')}"`;
    const rows = semesterRekap.map((row, idx) => [
      idx + 1,
      row.nisn,
      row.nama,
      row.S,
      row.I,
      row.D,
      row.A,
      row.S + row.I + row.A,
    ]);
    const csvContent = "\uFEFF" + [header, ...rows].map((r) => r.map(escapeCsv).join(",")).join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `rekap-presensi-kelas-${tingkatan}-${rombelNama}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleToggleDay = (dayId) => {
    setActiveDays((prev) => {
      if (prev.includes(dayId)) {
        if (prev.length === 1) return prev;
        return prev.filter((d) => d !== dayId);
      }
      return [...prev, dayId].sort((a, b) => a - b);
    });
  };

  const handleSaveConfig = async (regenerateCode = false) => {
    setSavingConfig(true);
    try {
      const res = await fetch("/api/walikelas/presensi-harian", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tingkatan,
          rombel_nama: rombelNama,
          is_enabled: isEnabled,
          active_days: activeDays,
          regenerate_code: regenerateCode,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        await alertAsync(data.error || "Gagal menyimpan pengaturan.", "Gagal");
        return;
      }
      setConfig(data.config);
      setPinDraft("");
      setCopyToast("✓ Pengaturan hari sekolah & akses perwakilan tersimpan.");
      setTimeout(() => setCopyToast(""), 3500);
      await fetchDailyData();
    } catch {
      await alertAsync("Terjadi kesalahan jaringan saat menyimpan pengaturan.", "Gagal");
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSaveEntries = async (entries, meta = {}) => {
    if (!selectedDate) return false;
    setSavingSession(true);
    try {
      const res = await fetch("/api/walikelas/presensi-harian", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tingkatan,
          rombel_nama: rombelNama,
          tanggal: selectedDate,
          tahun_ajaran: tahunAjaran,
          semester,
          entries,
          changedNisns: meta.changedNisns,
          expectedUpdatedAt: activeSession?.updated_at || null,
          forceOverwrite: Boolean(meta.forceOverwrite),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409 && data.conflict) {
        await alertAsync(
          "Perwakilan kelas baru saja mengubah siswa yang sama. Data akan dimuat ulang agar Anda melihat versi terbaru.",
          "Perubahan Bersamaan"
        );
        await fetchDailyData();
        return false;
      }
      if (!res.ok) {
        await alertAsync(data.error || "Gagal menyimpan presensi harian.", "Gagal");
        return false;
      }
      await fetchDailyData();
      return true;
    } catch {
      await alertAsync("Gagal terhubung ke server.", "Gagal");
      return false;
    } finally {
      setSavingSession(false);
    }
  };

  const shareUrl =
    typeof window !== "undefined" && config?.access_code
      ? `${window.location.origin}/absen-kelas/${config.access_code}`
      : "";

  const handleCopy = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyToast(`✓ ${label} berhasil disalin!`);
      setTimeout(() => setCopyToast(""), 3000);
    } catch {
      await alertAsync("Gagal menyalin ke clipboard.", "Gagal");
    }
  };

  if (loading) {
    return (
      <div className="glass-card" style={{ padding: "36px", textAlign: "center" }}>
        <div className="spinner" style={{ width: "30px", height: "30px", margin: "0 auto 10px" }} />
        <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--text-secondary)" }}>
          Memuat Presensi Harian Kelas...
        </p>
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="glass-card" style={{ padding: "24px", border: "1px solid rgba(239, 68, 68, 0.35)" }}>
        <strong style={{ color: "#dc2626" }}>⚠️ {errorMsg}</strong>
      </div>
    );
  }

  const todayStr = todayStatus?.dateStr || selectedDate;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      {/* Reminder Banner if > 08:30 WITA and today's attendance isn't submitted */}
      {todayStatus?.shouldRemindNow && (
        <div
          style={{
            padding: "12px 16px",
            borderRadius: "12px",
            border: "1px solid rgba(245, 158, 11, 0.45)",
            backgroundColor: "rgba(245, 158, 11, 0.1)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "12px",
            flexWrap: "wrap",
          }}
        >
          <div style={{ flex: "1 1 260px", fontSize: "0.82rem", color: "#92400e", lineHeight: 1.45 }}>
            <strong>⏰ Pengingat Pukul 08.30 WITA:</strong> Kolom presensi hari ini ({todayStr}) sudah terbentuk otomatis sejak pukul 06.00, namun belum diisi oleh perwakilan kelas.
          </div>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => {
                setSubView("harian");
                setSelectedDate(todayStr);
              }}
              className="btn btn-primary"
              style={{ padding: "6px 12px", fontSize: "0.78rem", fontWeight: "700", minHeight: "36px" }}
            >
              Isi Sekarang
            </button>
            {shareUrl && (
              <button
                type="button"
                onClick={() => handleCopy(shareUrl, "Link absen perwakilan")}
                className="btn btn-secondary"
                style={{ padding: "6px 12px", fontSize: "0.78rem", fontWeight: "700", minHeight: "36px" }}
              >
                📋 Salin Link
              </button>
            )}
          </div>
        </div>
      )}

      {/* Quick Bar: Config Accordion + SubView Toggle */}
      <div className="glass-card" style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: "12px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => setSubView("harian")}
              style={{
                minHeight: "38px",
                padding: "6px 14px",
                borderRadius: "9px",
                border: subView === "harian" ? "1px solid var(--primary)" : "1px solid var(--border-color)",
                backgroundColor: subView === "harian" ? "rgba(59, 130, 246, 0.12)" : "var(--bg-secondary)",
                color: subView === "harian" ? "var(--primary)" : "var(--text-secondary)",
                fontSize: "0.8rem",
                fontWeight: "700",
                cursor: "pointer",
              }}
            >
              📅 Input &amp; Cek Harian
            </button>
            <button
              type="button"
              onClick={() => setSubView("rekap")}
              style={{
                minHeight: "38px",
                padding: "6px 14px",
                borderRadius: "9px",
                border: subView === "rekap" ? "1px solid var(--primary)" : "1px solid var(--border-color)",
                backgroundColor: subView === "rekap" ? "rgba(59, 130, 246, 0.12)" : "var(--bg-secondary)",
                color: subView === "rekap" ? "var(--primary)" : "var(--text-secondary)",
                fontSize: "0.8rem",
                fontWeight: "700",
                cursor: "pointer",
              }}
            >
              📊 Rekap Semester ({sessions.filter((s) => s.is_submitted).length} hari)
            </button>
          </div>

          <button
            type="button"
            onClick={() => setConfigOpen((v) => !v)}
            className="btn btn-secondary"
            style={{ minHeight: "38px", padding: "6px 14px", fontSize: "0.78rem", fontWeight: "700" }}
          >
            ⚙️ Hari Sekolah &amp; Link Perwakilan {configOpen ? "▴" : "▾"}
          </button>
        </div>

        {copyToast && (
          <div style={{ padding: "8px 12px", borderRadius: "8px", backgroundColor: "rgba(16, 185, 129, 0.12)", color: "#059669", fontSize: "0.8rem", fontWeight: "700" }}>
            {copyToast}
          </div>
        )}

        {/* Expandable Settings & Representative Link */}
        {configOpen && (
          <div
            style={{
              padding: "14px",
              borderRadius: "12px",
              backgroundColor: "var(--bg-secondary)",
              border: "1px solid var(--border-color)",
              display: "flex",
              flexDirection: "column",
              gap: "14px",
            }}
          >
            {/* Enable Toggle */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
              <div>
                <div style={{ fontSize: "0.86rem", fontWeight: "700", color: "var(--text-primary)" }}>
                  🔑 Delegasi Presensi Harian ke Perwakilan Kelas
                </div>
                <div style={{ fontSize: "0.76rem", color: "var(--text-secondary)", marginTop: "2px" }}>
                  Otomatis membentuk kolom absen hari ini setiap pukul 06.00 WITA pada hari sekolah aktif.
                </div>
              </div>
              <label style={{ display: "inline-flex", alignItems: "center", gap: "8px", fontSize: "0.8rem", fontWeight: "700", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={isEnabled}
                  onChange={(e) => setIsEnabled(e.target.checked)}
                  style={{ accentColor: "var(--primary)", width: "18px", height: "18px" }}
                />
                <span>{isEnabled ? "Aktif" : "Nonaktif"}</span>
              </label>
            </div>

            {/* Active School Days */}
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <span style={{ fontSize: "0.8rem", fontWeight: "700", color: "var(--text-primary)" }}>
                  📅 Hari Sekolah Aktif (Otomatis Buat Kolom 06.00 WITA):
                </span>
                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={() => setActiveDays([1, 2, 3, 4, 5])}
                    style={{ padding: "3px 8px", borderRadius: "6px", border: "1px solid var(--border-color)", background: "var(--bg-primary)", fontSize: "0.72rem", fontWeight: "700", cursor: "pointer" }}
                  >
                    5 Hari (Sen–Jum)
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveDays([1, 2, 3, 4, 5, 6])}
                    style={{ padding: "3px 8px", borderRadius: "6px", border: "1px solid var(--border-color)", background: "var(--bg-primary)", fontSize: "0.72rem", fontWeight: "700", cursor: "pointer" }}
                  >
                    6 Hari (Sen–Sab)
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveDays([0, 1, 2, 3, 4, 5, 6])}
                    style={{ padding: "3px 8px", borderRadius: "6px", border: "1px solid var(--border-color)", background: "var(--bg-primary)", fontSize: "0.72rem", fontWeight: "700", cursor: "pointer" }}
                  >
                    🏫 Boarding (Sen–Min)
                  </button>
                </div>
              </div>
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                {WEEKDAY_OPTIONS.map((d) => {
                  const active = activeDays.includes(d.id);
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => handleToggleDay(d.id)}
                      style={{
                        minHeight: "38px",
                        minWidth: "56px",
                        padding: "6px 12px",
                        borderRadius: "9px",
                        border: active ? "1px solid var(--primary)" : "1px solid var(--border-color)",
                        backgroundColor: active ? "var(--primary)" : "var(--bg-primary)",
                        color: active ? "#ffffff" : "var(--text-secondary)",
                        fontSize: "0.78rem",
                        fontWeight: "700",
                        cursor: "pointer",
                      }}
                    >
                      {d.short}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Save Config & Reset Link */}
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  disabled={savingConfig}
                  onClick={() => handleSaveConfig(false)}
                  className="btn btn-primary"
                  style={{ minHeight: "40px", padding: "8px 16px", fontSize: "0.82rem", fontWeight: "700" }}
                >
                  {savingConfig ? "Menyimpan..." : "💾 Simpan Pengaturan"}
                </button>
                {config?.access_code && (
                  <button
                    type="button"
                    disabled={savingConfig}
                    onClick={() => handleSaveConfig(true)}
                    className="btn btn-secondary"
                    style={{ minHeight: "40px", padding: "8px 12px", fontSize: "0.78rem", fontWeight: "700" }}
                    title="Buat link baru dan putus akses perangkat lama"
                  >
                    🔄 Reset Link
                  </button>
                )}
              </div>
              {config?.access_code && (
                <div style={{ fontSize: "0.74rem", color: "var(--text-secondary)" }}>
                  ℹ️ Menekan <strong>Reset Link</strong> hanya mengganti tautan akses perwakilan — seluruh data absen yang sudah tersimpan tetap aman dan tidak terhapus.
                </div>
              )}
            </div>

            {/* Share Box */}
            {config?.access_code && (
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: "10px",
                  border: "1px dashed rgba(59, 130, 246, 0.45)",
                  backgroundColor: "var(--bg-primary)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "10px",
                  flexWrap: "wrap",
                }}
              >
                <div style={{ minWidth: 0, flex: "1 1 240px" }}>
                  <div style={{ fontSize: "0.74rem", fontWeight: "700", color: "var(--text-secondary)" }}>
                    Tautan Khusus Perwakilan Kelas {tingkatan} {rombelNama}:
                  </div>
                  <div style={{ fontSize: "0.8rem", fontFamily: "monospace", color: "var(--primary)", wordBreak: "break-all", marginTop: "2px" }}>
                    {shareUrl}
                  </div>
                </div>
                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={() => handleCopy(shareUrl, "Link absen kelas")}
                    className="btn btn-secondary"
                    style={{ minHeight: "36px", padding: "6px 12px", fontSize: "0.76rem", fontWeight: "700" }}
                  >
                    📋 Salin Link
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        `Halo perwakilan Kelas ${tingkatan} ${rombelNama},\nSilakan isi presensi harian kelas setiap pagi melalui tautan ini:\n${shareUrl}\n\nCukup masuk sekali menggunakan NISN & PIN 6 digit (yang sudah diatur di halaman Cek Nilai), lalu simpan ke Bookmark/Home Screen HP agar tidak perlu login ulang.`,
                        "Pesan undangan WA"
                      )
                    }
                    className="btn btn-secondary"
                    style={{ minHeight: "36px", padding: "6px 12px", fontSize: "0.76rem", fontWeight: "700" }}
                  >
                    💬 Salin Teks WA
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* SubView Content */}
      {subView === "harian" ? (
        <div className="glass-card" style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: "12px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
              className="form-input"
              style={{ padding: "6px 10px", fontSize: "16px", minHeight: "38px", width: "auto" }}
            />
            <div style={{ display: "flex", gap: "6px", overflowX: "auto", flex: 1, paddingBottom: "2px" }}>
              {dayStrip.map((day) => {
                const active = selectedDate === day.dateStr;
                return (
                  <button
                    key={day.dateStr}
                    type="button"
                    onClick={() => setSelectedDate(day.dateStr)}
                    title={day.fullDateLabel}
                    style={{
                      padding: "6px 10px",
                      minHeight: "36px",
                      borderRadius: "8px",
                      border: active
                        ? "1px solid var(--primary)"
                        : day.isMissing
                          ? "1px solid rgba(245, 158, 11, 0.55)"
                          : "1px solid var(--border-color)",
                      backgroundColor: active
                        ? "rgba(59, 130, 246, 0.12)"
                        : day.isMissing
                          ? "rgba(245, 158, 11, 0.08)"
                          : "var(--bg-secondary)",
                      color: active
                        ? "var(--primary)"
                        : day.isMissing
                          ? "#b45309"
                          : "var(--text-secondary)",
                      opacity: !active && !day.isSchoolDay && !day.isSubmitted ? 0.6 : 1,
                      fontSize: "0.74rem",
                      fontWeight: "700",
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {day.isSubmitted ? "✓" : day.isSchoolDay ? "!" : "•"}{" "}
                    {day.isToday ? `Hari Ini (${day.subLabel})` : day.subLabel}
                  </button>
                );
              })}
            </div>
            {missingDaysCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMonitoringFilter("missing");
                  setSubView("rekap");
                }}
                style={{
                  padding: "6px 10px",
                  minHeight: "36px",
                  borderRadius: "8px",
                  border: "1px solid rgba(245, 158, 11, 0.5)",
                  backgroundColor: "rgba(245, 158, 11, 0.12)",
                  color: "#b45309",
                  fontSize: "0.74rem",
                  fontWeight: "800",
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
                title="Lihat daftar hari yang belum diisi"
              >
                ⚠️ {missingDaysCount} Hari Belum Diisi
              </button>
            )}
          </div>

          {/* Executive Summary Card for Senior Teachers */}
          <div
            style={{
              padding: "12px 14px",
              borderRadius: "12px",
              border: activeSession?.is_submitted
                ? "1px solid rgba(16, 185, 129, 0.35)"
                : "1px solid rgba(245, 158, 11, 0.45)",
              backgroundColor: activeSession?.is_submitted
                ? "rgba(16, 185, 129, 0.06)"
                : "rgba(245, 158, 11, 0.07)",
              display: "flex",
              flexDirection: "column",
              gap: "6px",
            }}
          >
            <div style={{ fontSize: "0.92rem", fontWeight: "800", color: "var(--text-primary)" }}>
              {activeSession?.is_submitted ? "✅" : "⏳"} Ringkasan {formatReadableDateId(selectedDate)}
              {selectedDate === todayStr ? " (Hari Ini)" : ""}
            </div>
            <div style={{ fontSize: "0.84rem", color: "var(--text-primary)", lineHeight: 1.5 }}>
              {activeSession?.is_submitted ? (
                <>
                  Sudah diisi oleh <strong>{activeSession.submitted_by || "Perwakilan"}</strong>
                  {activeSession.submitted_at
                    ? ` pukul ${new Date(activeSession.submitted_at).toLocaleTimeString("id-ID", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}`
                    : ""}
                  .{" "}
                  {selectedDayAbsences.length === 0 ? (
                    <strong style={{ color: "#059669" }}>Semua {students.length} siswa hadir.</strong>
                  ) : (
                    <span>
                      Yang tidak hadir / dispen ({selectedDayAbsences.length} siswa):{" "}
                      <strong>
                        {selectedDayAbsences
                          .map((a) => `${maskName(a.nama)} (${a.statusLabel})`)
                          .join(", ")}
                      </strong>
                      .
                    </span>
                  )}
                </>
              ) : (
                <span>
                  Belum diisi untuk tanggal ini. Secara bawaan semua siswa dianggap <strong>Hadir</strong>; tandai siswa yang <strong>Sakit / Izin / Dispen / Alpha</strong> di bawah lalu klik <strong>Simpan Absen</strong>.
                </span>
              )}
            </div>
          </div>

          <DailyPresensiEditor
            key={`${selectedDate}-${activeSession?.updated_at || "new"}`}
            students={students}
            initialEntries={activeSession?.entries || {}}
            dateLabel={formatReadableDateId(selectedDate)}
            isToday={selectedDate === todayStr}
            isSchoolDay={isSchoolDayDate(selectedDate, activeDays)}
            showFullLabels={true}
            isSubmitted={Boolean(activeSession?.is_submitted)}
            submittedBy={activeSession?.submitted_by}
            submittedAt={activeSession?.submitted_at}
            saving={savingSession}
            onSave={handleSaveEntries}
          />
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          {/* Tabel Monitoring Pengisian Harian (14 Hari Terakhir) */}
          <div className="glass-card" style={{ padding: "0", overflow: "hidden" }}>
            <div
              style={{
                padding: "12px 16px",
                borderBottom: "1px solid var(--border-color)",
                backgroundColor: "var(--bg-secondary)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "10px",
                flexWrap: "wrap",
              }}
            >
              <div>
                <div style={{ fontSize: "0.84rem", fontWeight: "800" }}>
                  📅 Monitoring Pengisian Harian
                </div>
                <div style={{ fontSize: "0.73rem", color: "var(--text-secondary)", marginTop: "2px" }}>
                  Pilih bulan atau rentang waktu untuk melihat seluruh hari yang sudah maupun belum diisi.
                </div>
              </div>
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
                <select
                  value={monitoringPeriod}
                  onChange={(e) => {
                    setMonitoringPeriod(e.target.value);
                    if (e.target.value === "all_submitted" && monitoringFilter === "missing") {
                      setMonitoringFilter("all");
                    }
                  }}
                  aria-label="Pilih bulan atau periode monitoring"
                  className="form-input"
                  style={{
                    padding: "5px 10px",
                    fontSize: "0.76rem",
                    fontWeight: "700",
                    minHeight: "32px",
                    width: "auto",
                  }}
                >
                  <option value="recent14">14 Hari Terakhir</option>
                  {availableMonths.map((m) => (
                    <option key={m.monthStr} value={m.monthStr}>
                      {m.label} ({m.submittedCount} terisi)
                    </option>
                  ))}
                  <option value="all_submitted">
                    Semua Terisi ({sessions.filter((s) => s.is_submitted).length} hari)
                  </option>
                </select>
                {[
                  { id: "all", label: `Semua (${monitoringBaseDays.length})` },
                  { id: "missing", label: `Belum Diisi (${periodMissingCount})` },
                  { id: "submitted", label: `Sudah (${monitoringBaseDays.filter((d) => d.isSubmitted).length})` },
                ].map((tab) => {
                  const active = monitoringFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setMonitoringFilter(tab.id)}
                      style={{
                        padding: "5px 10px",
                        borderRadius: "8px",
                        border: active ? "1px solid var(--primary)" : "1px solid var(--border-color)",
                        backgroundColor: active ? "rgba(59, 130, 246, 0.12)" : "var(--bg-primary)",
                        color: active ? "var(--primary)" : "var(--text-secondary)",
                        fontSize: "0.74rem",
                        fontWeight: "700",
                        cursor: "pointer",
                      }}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div style={{ overflowX: "auto" }}>
              <table className="premium-table" style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    <th style={{ textAlign: "left", padding: "10px 14px" }}>Hari &amp; Tanggal</th>
                    <th style={{ textAlign: "left", padding: "10px 10px" }}>Status</th>
                    <th style={{ textAlign: "left", padding: "10px 10px" }}>Penyimpan</th>
                    <th style={{ textAlign: "center", padding: "10px 10px" }}>H / S / I / D / A</th>
                    <th style={{ textAlign: "right", padding: "10px 14px" }}>Navigasi</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredMonitoringDays.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ padding: "18px", textAlign: "center", color: "var(--text-muted)", fontSize: "0.82rem" }}>
                        Tidak ada hari pada filter ini.
                      </td>
                    </tr>
                  ) : (
                    filteredMonitoringDays.map((day) => {
                      const counts = day.isSubmitted
                        ? summarizeSessionEntries(day.session, students.length)
                        : null;
                      return (
                        <tr
                          key={day.dateStr}
                          style={{
                            backgroundColor: day.isMissing ? "rgba(245, 158, 11, 0.06)" : undefined,
                          }}
                        >
                          <td style={{ padding: "9px 14px", fontSize: "0.82rem", fontWeight: "700" }}>
                            {day.fullDateLabel}
                            {day.isToday && (
                              <span style={{ marginLeft: "6px", fontSize: "0.7rem", color: "var(--primary)" }}>
                                (Hari Ini)
                              </span>
                            )}
                          </td>
                          <td style={{ padding: "9px 10px", fontSize: "0.76rem", fontWeight: "700" }}>
                            {day.isSubmitted ? (
                              <span style={{ color: "#059669" }}>✓ Sudah Disimpan</span>
                            ) : day.isSchoolDay ? (
                              <span style={{ color: "#b45309" }}>⚠️ Belum Diisi</span>
                            ) : (
                              <span style={{ color: "var(--text-muted)" }}>⚪ Hari Libur</span>
                            )}
                          </td>
                          <td style={{ padding: "9px 10px", fontSize: "0.78rem", color: "var(--text-secondary)" }}>
                            {day.isSubmitted ? (
                              <>
                                <strong>{day.submittedBy || "Perwakilan"}</strong>
                                {day.submittedAt
                                  ? ` • ${new Date(day.submittedAt).toLocaleTimeString("id-ID", {
                                      hour: "2-digit",
                                      minute: "2-digit",
                                    })}`
                                  : ""}
                              </>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td style={{ textAlign: "center", padding: "9px 10px", fontSize: "0.78rem", fontWeight: "700" }}>
                            {counts ? (
                              <span>
                                <span style={{ color: "#059669" }}>{counts.H}</span> /{" "}
                                <span style={{ color: "#b45309" }}>{counts.S}</span> /{" "}
                                <span style={{ color: "#1d4ed8" }}>{counts.I}</span> /{" "}
                                <span style={{ color: "#6d28d9" }}>{counts.D}</span> /{" "}
                                <span style={{ color: "#b91c1c" }}>{counts.A}</span>
                              </span>
                            ) : (
                              <span style={{ color: "var(--text-muted)" }}>—</span>
                            )}
                          </td>
                          <td style={{ textAlign: "right", padding: "9px 14px" }}>
                            {(day.isSchoolDay || day.isSubmitted) && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedDate(day.dateStr);
                                  setSubView("harian");
                                }}
                                className={day.isMissing ? "btn btn-primary" : "btn btn-secondary"}
                                style={{
                                  padding: "5px 10px",
                                  fontSize: "0.74rem",
                                  fontWeight: "700",
                                  minHeight: "32px",
                                }}
                              >
                                {day.isMissing ? "Isi Sekarang →" : "Lihat / Edit"}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Rekap Ketidakhadiran Semester */}
          <div className="glass-card" style={{ padding: "0", overflow: "hidden" }}>
            <div
              style={{
                padding: "12px 16px",
                borderBottom: "1px solid var(--border-color)",
                backgroundColor: "var(--bg-secondary)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "10px",
                flexWrap: "wrap",
              }}
            >
              <div>
                <div style={{ fontSize: "0.88rem", fontWeight: "800", color: "var(--text-primary)" }}>
                  Rekap Ketidakhadiran Harian Kelas ({sessions.filter((s) => s.is_submitted).length} hari tercatat)
                </div>
                <div style={{ fontSize: "0.76rem", color: "var(--text-secondary)", marginTop: "2px" }}>
                  Akumulasi dari absensi harian kelas (Wali Kelas / Perwakilan), terpisah dari absensi per mata pelajaran.
                </div>
              </div>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={handleDownloadRekapCsv}
                  className="btn btn-secondary"
                  style={{ minHeight: "36px", padding: "6px 12px", fontSize: "0.78rem", fontWeight: "700" }}
                >
                  📥 Unduh Excel (CSV)
                </button>
                <button
                  type="button"
                  onClick={() => typeof window !== "undefined" && window.print()}
                  className="btn btn-secondary"
                  style={{ minHeight: "36px", padding: "6px 12px", fontSize: "0.78rem", fontWeight: "700" }}
                >
                  🖨️ Cetak Rekap
                </button>
              </div>
            </div>
            <div style={{ overflowX: "auto" }}>
              <table className="premium-table" style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    <th style={{ textAlign: "left", padding: "11px 14px", fontSize: "0.82rem" }}>No</th>
                    <th style={{ textAlign: "left", padding: "11px 14px", fontSize: "0.82rem" }}>Nama Siswa</th>
                    <th style={{ textAlign: "center", padding: "11px 10px", fontSize: "0.82rem", color: "#b45309" }}>Sakit (S)</th>
                    <th style={{ textAlign: "center", padding: "11px 10px", fontSize: "0.82rem", color: "#1d4ed8" }}>Izin (I)</th>
                    <th style={{ textAlign: "center", padding: "11px 10px", fontSize: "0.82rem", color: "#6d28d9" }}>Dispen (D)</th>
                    <th style={{ textAlign: "center", padding: "11px 10px", fontSize: "0.82rem", color: "#b91c1c" }}>Alpha (A)</th>
                    <th style={{ textAlign: "center", padding: "11px 10px", fontSize: "0.82rem" }}>Total S/I/A</th>
                  </tr>
                </thead>
                <tbody>
                  {semesterRekap.map((row, idx) => {
                    const total = row.S + row.I + row.A;
                    return (
                      <tr key={row.nisn}>
                        <td style={{ padding: "10px 14px", color: "var(--text-secondary)", fontSize: "0.85rem" }}>{idx + 1}</td>
                        <td style={{ padding: "10px 14px", fontWeight: "600", fontSize: "0.9rem" }}>{maskName(row.nama)}</td>
                        <td style={{ textAlign: "center", padding: "10px 10px", fontSize: "0.88rem", fontWeight: row.S > 0 ? "800" : "600", color: row.S > 0 ? "#b45309" : "var(--text-secondary)" }}>{row.S}</td>
                        <td style={{ textAlign: "center", padding: "10px 10px", fontSize: "0.88rem", fontWeight: row.I > 0 ? "800" : "600", color: row.I > 0 ? "#1d4ed8" : "var(--text-secondary)" }}>{row.I}</td>
                        <td style={{ textAlign: "center", padding: "10px 10px", fontSize: "0.88rem", fontWeight: row.D > 0 ? "800" : "600", color: row.D > 0 ? "#6d28d9" : "var(--text-secondary)" }}>{row.D}</td>
                        <td style={{ textAlign: "center", padding: "10px 10px", fontSize: "0.88rem", fontWeight: row.A > 0 ? "800" : "600", color: row.A > 0 ? "#b91c1c" : "var(--text-secondary)" }}>{row.A}</td>
                        <td style={{ textAlign: "center", padding: "10px 10px", fontSize: "0.9rem", fontWeight: "800" }}>{total}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
