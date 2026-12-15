"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import DailyPresensiEditor from "@/components/DailyPresensiEditor";
import {
  buildPresensiDayStrip,
  formatReadableDateId,
  isSchoolDayDate,
} from "@/lib/presensiDateHelpers";

export default function AbsenKelasRepresentativePage() {
  const { kode } = useParams();

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [rombelInfo, setRombelInfo] = useState(null);

  const [repName, setRepName] = useState("Perwakilan Kelas");
  const [authStep, setAuthStep] = useState("nisn"); // "nisn" | "pin" | "setup"
  const [checkedStudentName, setCheckedStudentName] = useState("");
  const [nisnInput, setNisnInput] = useState("");
  const [dobInput, setDobInput] = useState("");
  const [studentPinInput, setStudentPinInput] = useState("");
  const [newPinInput, setNewPinInput] = useState("");
  const [confirmPinInput, setConfirmPinInput] = useState("");
  const [securityQuestion, setSecurityQuestion] = useState("Apa nama SD asal Anda?");
  const [securityAnswer, setSecurityAnswer] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [authError, setAuthError] = useState("");

  const [selectedDate, setSelectedDate] = useState("");
  const [session, setSession] = useState(null);
  const [isLockedByWali, setIsLockedByWali] = useState(false);
  const [recentSessions, setRecentSessions] = useState([]);
  const [students, setStudents] = useState([]);
  const [switchingDate, setSwitchingDate] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveToast, setSaveToast] = useState("");
  const [conflictInfo, setConflictInfo] = useState(null);
  const [remoteUpdateNotice, setRemoteUpdateNotice] = useState(null);

  const sessionCacheRef = useRef({});
  const activeRequestDateRef = useRef("");

  const loadData = useCallback(
    async (dateOverride = null, { silent = false } = {}) => {
      if (!kode) return;
      if (!silent) {
        if (rombelInfo) setSwitchingDate(true);
        else setLoading(true);
      }
      setErrorMsg("");
      try {
        const qs = dateOverride ? `?tanggal=${encodeURIComponent(dateOverride)}` : "";
        const res = await fetch(`/api/absen-kelas/${encodeURIComponent(kode)}${qs}`, {
          credentials: "same-origin",
        });
        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
          setErrorMsg(data.error || "Tautan absen kelas tidak tersedia.");
          setLoading(false);
          setSwitchingDate(false);
          return;
        }

        setRombelInfo(data.rombelInfo || null);
        if (!data.authenticated) {
          setAuthenticated(false);
          setLoading(false);
          setSwitchingDate(false);
          return;
        }

        const resolvedDate = data.tanggal || data.rombelInfo?.todayWita || "";
        sessionCacheRef.current[resolvedDate] = {
          session: data.session || null,
          isLockedByWali: Boolean(data.isLockedByWali),
        };

        // Ignore stale response if user already tapped another date
        if (
          dateOverride &&
          activeRequestDateRef.current &&
          activeRequestDateRef.current !== dateOverride
        ) {
          return;
        }

        setAuthenticated(true);
        if (data.repName) setRepName(data.repName);
        setSelectedDate(resolvedDate);
        setSession(data.session || null);
        setIsLockedByWali(Boolean(data.isLockedByWali));
        setConflictInfo(null);
        setRemoteUpdateNotice(null);
        setRecentSessions(data.recentSessions || []);
        setStudents(data.students || []);
      } catch {
        if (!silent) {
          setErrorMsg("Gagal terhubung ke server. Periksa koneksi internet Anda.");
        }
      } finally {
        setLoading(false);
        setSwitchingDate(false);
      }
    },
    [kode, rombelInfo]
  );

  useEffect(() => {
    if (!kode) return;
    let active = true;

    fetch(`/api/absen-kelas/${encodeURIComponent(kode)}`, {
      credentials: "same-origin",
    })
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })).catch(() => ({ ok: res.ok, data: {} })))
      .then(({ ok, data }) => {
        if (!active) return;
        if (!ok) {
          setErrorMsg(data.error || "Tautan absen kelas tidak tersedia.");
          setLoading(false);
          return;
        }
        setRombelInfo(data.rombelInfo || null);
        if (!data.authenticated) {
          setAuthenticated(false);
          setLoading(false);
          return;
        }
        const resolvedDate = data.tanggal || data.rombelInfo?.todayWita || "";
        sessionCacheRef.current[resolvedDate] = {
          session: data.session || null,
          isLockedByWali: Boolean(data.isLockedByWali),
        };
        activeRequestDateRef.current = resolvedDate;

        setAuthenticated(true);
        if (data.repName) setRepName(data.repName);
        setSelectedDate(resolvedDate);
        setSession(data.session || null);
        setIsLockedByWali(Boolean(data.isLockedByWali));
        setConflictInfo(null);
        setRemoteUpdateNotice(null);
        setRecentSessions(data.recentSessions || []);
        setStudents(data.students || []);
        setLoading(false);
      })
      .catch(() => {
        if (active) {
          setErrorMsg("Gagal terhubung ke server. Periksa koneksi internet Anda.");
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [kode]);

  const handleCheckNisn = async (e) => {
    e.preventDefault();
    if (!nisnInput.trim() || verifying) return;
    setVerifying(true);
    setAuthError("");
    try {
      const res = await fetch(`/api/absen-kelas/${encodeURIComponent(kode)}`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "check_nisn",
          nisn: nisnInput.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAuthError(data.error || "NISN tidak dapat diverifikasi.");
        return;
      }
      setCheckedStudentName(data.studentName || "");
      setStudentPinInput("");
      setNewPinInput("");
      setConfirmPinInput("");
      setAuthStep(data.hasPin ? "pin" : "setup");
    } catch {
      setAuthError("Terjadi kesalahan jaringan saat memeriksa NISN.");
    } finally {
      setVerifying(false);
    }
  };

  const handleLoginWithPin = async (e) => {
    e.preventDefault();
    if (!nisnInput.trim() || studentPinInput.length !== 6 || verifying) return;
    setVerifying(true);
    setAuthError("");
    try {
      const res = await fetch(`/api/absen-kelas/${encodeURIComponent(kode)}`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "login",
          nisn: nisnInput.trim(),
          studentPin: studentPinInput.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAuthError(data.error || "PIN tidak sesuai.");
        return;
      }
      setStudentPinInput("");
      await loadData();
    } catch {
      setAuthError("Terjadi kesalahan jaringan saat memverifikasi PIN.");
    } finally {
      setVerifying(false);
    }
  };

  const handleSetupAndLogin = async (e) => {
    e.preventDefault();
    if (!nisnInput.trim() || verifying) return;
    if (!/^\d{6}$/.test(newPinInput)) {
      setAuthError("PIN baru harus berupa tepat 6 digit angka.");
      return;
    }
    if (newPinInput !== confirmPinInput) {
      setAuthError("Konfirmasi PIN tidak sama dengan PIN baru.");
      return;
    }
    setVerifying(true);
    setAuthError("");
    try {
      const res = await fetch(`/api/absen-kelas/${encodeURIComponent(kode)}`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "setup_and_login",
          nisn: nisnInput.trim(),
          tanggalLahir: dobInput.trim(),
          newPin: newPinInput.trim(),
          question: securityQuestion.trim(),
          answer: securityAnswer.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAuthError(data.error || "Gagal membuat PIN baru.");
        return;
      }
      setNewPinInput("");
      setConfirmPinInput("");
      setSecurityAnswer("");
      await loadData();
    } catch {
      setAuthError("Terjadi kesalahan jaringan saat menyimpan PIN baru.");
    } finally {
      setVerifying(false);
    }
  };

  const handleSaveEntries = async (entries, meta = {}) => {
    setSaving(true);
    setSaveToast("");
    setConflictInfo(null);
    try {
      const res = await fetch(`/api/absen-kelas/${encodeURIComponent(kode)}`, {
        method: "PUT",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          tanggal: selectedDate,
          entries,
          changedNisns: meta.changedNisns,
          expectedUpdatedAt: session?.updated_at || null,
          forceOverwrite: Boolean(meta.forceOverwrite),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        setAuthenticated(false);
        setAuthError(data.error || "Sesi berakhir atau PIN kelas telah diperbarui. Silakan login kembali.");
        return false;
      }
      if (res.status === 409 && data.conflict) {
        setConflictInfo(data);
        return false;
      }
      if (!res.ok) {
        setSaveToast(data.error || "Gagal menyimpan presensi.");
        return false;
      }
      sessionCacheRef.current[selectedDate] = {
        session: data.session || null,
        isLockedByWali: false,
      };
      setSession(data.session);
      setConflictInfo(null);
      setRemoteUpdateNotice(null);
      setSaveToast("✓ Absen kelas berhasil disimpan!");
      await loadData(selectedDate, { silent: true });
      return true;
    } catch {
      setSaveToast("Gagal terhubung ke server.");
      return false;
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    if (!authenticated || !kode || !selectedDate) return;
    const checkRemoteUpdates = async () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      try {
        const res = await fetch(
          `/api/absen-kelas/${encodeURIComponent(kode)}?tanggal=${encodeURIComponent(selectedDate)}`,
          { credentials: "same-origin" }
        );
        if (!res.ok) return;
        const data = await res.json().catch(() => null);
        const remoteUpdatedAt = data?.session?.updated_at;
        if (remoteUpdatedAt && remoteUpdatedAt !== session?.updated_at) {
          setRemoteUpdateNotice({
            submittedBy: data.session.submitted_by,
            submittedAt: data.session.submitted_at,
          });
        }
      } catch {
        // Ignore transient background check failures
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") checkRemoteUpdates();
    };
    window.addEventListener("focus", checkRemoteUpdates);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", checkRemoteUpdates);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [authenticated, kode, selectedDate, session?.updated_at]);

  const handleResetDevice = async () => {
    try {
      await fetch(`/api/absen-kelas/${encodeURIComponent(kode)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
    } catch {
      // Ignore network errors during logout
    }
    sessionCacheRef.current = {};
    setAuthenticated(false);
  };

  const handleSelectDate = useCallback(
    (nextDate) => {
      if (!nextDate) return;
      activeRequestDateRef.current = nextDate;
      setSelectedDate(nextDate);
      setSaveToast("");
      setConflictInfo(null);
      setRemoteUpdateNotice(null);
      setHistoryOpen(false);

      const cached = sessionCacheRef.current[nextDate];
      if (cached !== undefined) {
        setSession(cached.session);
        setIsLockedByWali(Boolean(cached.isLockedByWali));
        setSwitchingDate(false);
        loadData(nextDate, { silent: true });
      } else {
        // Immediately show metadata from recentSessions so user sees who saved & when without waiting
        const meta = recentSessions.find((s) => String(s.tanggal) === String(nextDate));
        setSession(
          meta
            ? {
                tanggal: nextDate,
                is_submitted: Boolean(meta.is_submitted),
                submitted_by: meta.submitted_by || null,
                submitted_at: meta.submitted_at || null,
                entries: {},
              }
            : null
        );
        setIsLockedByWali(Boolean(meta?.submitted_by?.startsWith("Wali Kelas")));
        loadData(nextDate);
      }
    },
    [recentSessions, loadData]
  );

  const todayWita = rombelInfo?.todayWita || selectedDate;
  const maxPastDays = rombelInfo?.maxPastDays ?? 7;
  const isOutsideRepWindow = useMemo(() => {
    if (!selectedDate || !todayWita) return false;
    if (selectedDate > todayWita) return true;
    const [ty, tm, td] = todayWita.split("-").map(Number);
    const [y, m, d] = selectedDate.split("-").map(Number);
    const diff = Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(y, m - 1, d)) / 86400000);
    return diff > maxPastDays;
  }, [selectedDate, todayWita, maxPastDays]);
  const pastDaysStrip = useMemo(
    () => buildPresensiDayStrip(todayWita, recentSessions, rombelInfo?.activeDays, 14),
    [todayWita, recentSessions, rombelInfo?.activeDays]
  );
  const missingSchoolDaysCount = useMemo(
    () => pastDaysStrip.filter((d) => d.isMissing).length,
    [pastDaysStrip]
  );
  const selectedIsSchoolDay = useMemo(
    () => isSchoolDayDate(selectedDate, rombelInfo?.activeDays),
    [selectedDate, rombelInfo?.activeDays]
  );

  if (loading && !rombelInfo) {
    return (
      <div style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: "20px", backgroundColor: "var(--bg-secondary)" }}>
        <div className="glass-card" style={{ padding: "24px 32px", textAlign: "center" }}>
          <div className="spinner" style={{ width: "32px", height: "32px", margin: "0 auto 12px" }} />
          <div style={{ fontSize: "0.9rem", color: "var(--text-secondary)", fontWeight: "600" }}>
            Memuat Presensi Harian Kelas...
          </div>
        </div>
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: "20px", backgroundColor: "var(--bg-secondary)" }}>
        <div className="glass-card" style={{ maxWidth: "420px", width: "100%", padding: "24px", textAlign: "center", display: "flex", flexDirection: "column", gap: "12px" }}>
          <div style={{ fontSize: "2.4rem" }}>🔒</div>
          <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: "800" }}>Tautan Tidak Tersedia</h2>
          <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--text-secondary)", lineHeight: 1.5 }}>
            {errorMsg}
          </p>
        </div>
      </div>
    );
  }

  if (!authenticated) {
    const onSubmitAuth =
      authStep === "nisn"
        ? handleCheckNisn
        : authStep === "pin"
          ? handleLoginWithPin
          : handleSetupAndLogin;

    return (
      <div style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: "16px", backgroundColor: "var(--bg-secondary)" }}>
        <form
          onSubmit={onSubmitAuth}
          className="glass-card animate-fade-in"
          style={{
            width: "100%",
            maxWidth: "420px",
            padding: "24px",
            display: "flex",
            flexDirection: "column",
            gap: "14px",
            backgroundColor: "var(--bg-primary)",
          }}
        >
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: "2.2rem", marginBottom: "6px" }}>📋</div>
            <h1 style={{ margin: 0, fontSize: "1.2rem", fontWeight: "800" }}>
              Presensi Harian Kelas {rombelInfo?.tingkatan} {rombelInfo?.rombelNama}
            </h1>
            <p style={{ margin: "6px 0 0 0", fontSize: "0.8rem", color: "var(--text-secondary)", lineHeight: 1.45 }}>
              {authStep === "nisn"
                ? "Masukkan NISN Anda untuk masuk. Perangkat ini akan diingat selama 30 hari."
                : authStep === "pin"
                  ? "Masukkan PIN 6 digit Anda (sama dengan PIN halaman Cek Nilai)."
                  : "Anda belum memiliki PIN. Buat PIN baru sekarang (otomatis sinkron dengan Cek Nilai)."}
            </p>
          </div>

          {authStep === "nisn" && (
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label" style={{ fontSize: "0.82rem" }}>NISN Siswa</label>
              <input
                type="text"
                inputMode="numeric"
                value={nisnInput}
                onChange={(e) => setNisnInput(e.target.value.replace(/\D/g, ""))}
                placeholder="Masukkan NISN Anda"
                className="form-input"
                style={{ width: "100%", padding: "10px 12px", fontSize: "16px" }}
                autoFocus
                required
              />
            </div>
          )}

          {authStep !== "nisn" && (
            <div
              style={{
                padding: "10px 12px",
                borderRadius: "10px",
                border: "1px solid var(--border-color)",
                backgroundColor: "var(--bg-secondary)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "8px",
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: "0.84rem", fontWeight: "800", color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {checkedStudentName || "Siswa"}
                </div>
                <div style={{ fontSize: "0.74rem", color: "var(--text-secondary)" }}>
                  NISN: {nisnInput}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAuthStep("nisn");
                  setAuthError("");
                }}
                className="rep-today-link"
              >
                Ganti NISN
              </button>
            </div>
          )}

          {authStep === "pin" && (
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label" style={{ fontSize: "0.82rem" }}>PIN Siswa (6 digit)</label>
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                value={studentPinInput}
                onChange={(e) => setStudentPinInput(e.target.value.replace(/\D/g, ""))}
                placeholder="••••••"
                className="form-input"
                style={{ width: "100%", padding: "10px 12px", fontSize: "16px", textAlign: "center", letterSpacing: "0.25em", fontWeight: "800" }}
                autoFocus
                required
              />
            </div>
          )}

          {authStep === "setup" && (
            <>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" style={{ fontSize: "0.82rem" }}>Verifikasi Tanggal Lahir</label>
                <input
                  type="date"
                  value={dobInput}
                  onChange={(e) => setDobInput(e.target.value)}
                  className="form-input"
                  style={{ width: "100%", padding: "10px 12px", fontSize: "16px" }}
                  required
                />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" style={{ fontSize: "0.82rem" }}>Buat PIN Baru (6 digit angka)</label>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  value={newPinInput}
                  onChange={(e) => setNewPinInput(e.target.value.replace(/\D/g, ""))}
                  placeholder="6 digit angka"
                  className="form-input"
                  style={{ width: "100%", padding: "10px 12px", fontSize: "16px", textAlign: "center", letterSpacing: "0.2em", fontWeight: "700" }}
                  required
                />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" style={{ fontSize: "0.82rem" }}>Konfirmasi PIN Baru</label>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  value={confirmPinInput}
                  onChange={(e) => setConfirmPinInput(e.target.value.replace(/\D/g, ""))}
                  placeholder="Ulangi 6 digit PIN"
                  className="form-input"
                  style={{ width: "100%", padding: "10px 12px", fontSize: "16px", textAlign: "center", letterSpacing: "0.2em", fontWeight: "700" }}
                  required
                />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" style={{ fontSize: "0.82rem" }}>Pertanyaan Keamanan (Untuk Lupa PIN)</label>
                <select
                  value={securityQuestion}
                  onChange={(e) => setSecurityQuestion(e.target.value)}
                  className="form-input"
                  style={{ width: "100%", padding: "10px 12px", fontSize: "16px" }}
                >
                  <option value="Apa nama SD asal Anda?">Apa nama SD asal Anda?</option>
                  <option value="Siapa nama ibu kandung Anda?">Siapa nama ibu kandung Anda?</option>
                  <option value="Apa makanan favorit Anda?">Apa makanan favorit Anda?</option>
                  <option value="Apa hobi favorit Anda?">Apa hobi favorit Anda?</option>
                </select>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" style={{ fontSize: "0.82rem" }}>Jawaban Keamanan</label>
                <input
                  type="text"
                  value={securityAnswer}
                  onChange={(e) => setSecurityAnswer(e.target.value)}
                  placeholder="Minimal 2 huruf"
                  className="form-input"
                  style={{ width: "100%", padding: "10px 12px", fontSize: "16px" }}
                  required
                />
              </div>
            </>
          )}

          {authError && (
            <div style={{ padding: "8px 12px", borderRadius: "8px", backgroundColor: "rgba(239, 68, 68, 0.1)", color: "#dc2626", fontSize: "0.8rem", fontWeight: "700" }}>
              ⚠️ {authError}
            </div>
          )}

          <button
            type="submit"
            disabled={
              verifying ||
              !nisnInput.trim() ||
              (authStep === "pin" && studentPinInput.length !== 6) ||
              (authStep === "setup" && (newPinInput.length !== 6 || confirmPinInput.length !== 6 || !dobInput || securityAnswer.trim().length < 2))
            }
            className="btn btn-primary"
            style={{ width: "100%", minHeight: "44px", fontSize: "0.9rem", fontWeight: "700" }}
          >
            {verifying
              ? "Memproses..."
              : authStep === "nisn"
                ? "Lanjut →"
                : authStep === "pin"
                  ? "🔓 Masuk & Ingat Perangkat"
                  : "💾 Simpan PIN & Masuk"}
          </button>
        </form>
      </div>
    );
  }

  const isPastDate = Boolean(todayWita && selectedDate && selectedDate < todayWita);

  return (
    <div className="rep-shell">
      {/* Sticky Mobile-First Top App Bar */}
      <header className="rep-sticky-header">
        <div className="rep-header-inner">
          <div className="rep-header-top">
            <div style={{ minWidth: 0, flex: 1 }}>
              <h1 className="rep-title">
                📋 Kelas {rombelInfo?.tingkatan} {rombelInfo?.rombelNama}
              </h1>
              <div className="rep-subtitle">
                Anda: <strong>{repName}</strong> • {formatReadableDateId(selectedDate)}
              </div>
            </div>
            <button
              type="button"
              onClick={handleResetDevice}
              className="btn btn-secondary rep-switch-btn"
              title="Ganti pengisi atau PIN"
            >
              Ganti
            </button>
          </div>

          {/* 14-Day Past Date Ribbon + History Table Toggle + Calendar Jump */}
          <div className="rep-date-bar">
            <div className="rep-date-ribbon" role="tablist" aria-label="Pilih tanggal presensi">
              {pastDaysStrip.map((day) => {
                const active = selectedDate === day.dateStr;
                return (
                  <button
                    key={day.dateStr}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleSelectDate(day.dateStr)}
                    className={`rep-date-pill ${active ? "is-active" : ""} ${
                      !active && day.isMissing ? "is-missing" : ""
                    }`}
                    style={{
                      opacity: !active && !day.isSchoolDay && !day.isSubmitted ? 0.6 : 1,
                    }}
                  >
                    <span className="rep-date-pill-top">
                      <span
                        style={{
                          color: active
                            ? "#fff"
                            : day.isSubmitted
                              ? "#059669"
                              : day.isSchoolDay
                                ? "#d97706"
                                : "var(--text-muted)",
                        }}
                      >
                        {day.isSubmitted ? "✓" : day.isSchoolDay ? "!" : "•"}
                      </span>
                      <span>{day.label}</span>
                    </span>
                    <span className="rep-date-pill-sub">
                      {day.isSchoolDay || day.isSubmitted ? day.subLabel : `${day.subLabel} (Libur)`}
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setHistoryOpen((prev) => !prev)}
              className={`rep-history-toggle ${historyOpen ? "is-open" : ""}`}
              title="Lihat tabel status 14 hari terakhir"
              aria-expanded={historyOpen}
            >
              <span>📋</span>
              {missingSchoolDaysCount > 0 && (
                <span className="rep-missing-badge">{missingSchoolDaysCount}</span>
              )}
            </button>

            <label className="rep-calendar-btn" title="Pilih tanggal lain yang sudah lewat">
              <span>📅</span>
              <input
                type="date"
                max={todayWita || undefined}
                value={selectedDate}
                onChange={(e) => {
                  const next = e.target.value;
                  if (next) handleSelectDate(next);
                }}
                aria-label="Pilih tanggal presensi lainnya"
                className="rep-calendar-input"
              />
            </label>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="rep-main">
        {historyOpen && (
          <section className="glass-card rep-history-card" aria-label="Tabel status pengisian 14 hari">
            <div className="rep-history-head">
              <div>
                <div style={{ fontSize: "0.84rem", fontWeight: "800", color: "var(--text-primary)" }}>
                  📋 Status Pengisian 14 Hari Terakhir
                </div>
                <div style={{ fontSize: "0.72rem", color: "var(--text-secondary)" }}>
                  {missingSchoolDaysCount > 0
                    ? `${missingSchoolDaysCount} hari sekolah belum diisi — ketuk baris untuk langsung mengisi.`
                    : "Semua hari aktif sekolah sudah terisi."}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="rep-today-link"
              >
                Tutup ✕
              </button>
            </div>
            <div className="rep-history-list">
              {pastDaysStrip.map((day) => {
                const active = selectedDate === day.dateStr;
                return (
                  <button
                    key={day.dateStr}
                    type="button"
                    onClick={() => handleSelectDate(day.dateStr)}
                    className={`rep-history-row ${active ? "is-active" : ""} ${
                      day.isMissing ? "is-missing" : ""
                    }`}
                  >
                    <div style={{ minWidth: 0, textAlign: "left" }}>
                      <div style={{ fontSize: "0.8rem", fontWeight: "700", color: "var(--text-primary)" }}>
                        {day.fullDateLabel}
                        {day.isToday && (
                          <span style={{ marginLeft: "6px", fontSize: "0.68rem", color: "var(--primary)" }}>
                            (Hari Ini)
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: "0.71rem", color: "var(--text-secondary)", marginTop: "1px" }}>
                        {day.isSubmitted
                          ? `✓ ${day.submittedBy || "Perwakilan"}${
                              day.submittedAt
                                ? ` • ${new Date(day.submittedAt).toLocaleTimeString("id-ID", {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })}`
                                : ""
                            }`
                          : day.isSchoolDay
                            ? "⚠️ Belum diisi — ketuk untuk isi"
                            : "⚪ Hari libur sekolah"}
                      </div>
                    </div>
                    <span
                      className={`rep-history-pill ${
                        day.isSubmitted ? "is-ok" : day.isSchoolDay ? "is-warn" : "is-off"
                      }`}
                    >
                      {day.isSubmitted ? "Sudah" : day.isSchoolDay ? "Belum" : "Libur"}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {isPastDate && (
          <div className="rep-past-banner">
            <span>
              ⏪ Mengisi tanggal lewat: <strong>{formatReadableDateId(selectedDate)}</strong>
            </span>
            <button
              type="button"
              onClick={() => handleSelectDate(todayWita)}
              className="rep-today-link"
            >
              Ke Hari Ini →
            </button>
          </div>
        )}

        {saveToast && (
          <div
            style={{
              padding: "10px 14px",
              borderRadius: "10px",
              backgroundColor: saveToast.startsWith("✓")
                ? "rgba(16, 185, 129, 0.14)"
                : "rgba(239, 68, 68, 0.14)",
              color: saveToast.startsWith("✓") ? "#059669" : "#dc2626",
              fontSize: "0.84rem",
              fontWeight: "700",
            }}
          >
            {saveToast}
          </div>
        )}

        {(isLockedByWali || isOutsideRepWindow) && (
          <div
            style={{
              padding: "10px 14px",
              borderRadius: "10px",
              border: "1px solid rgba(100, 116, 139, 0.35)",
              backgroundColor: "var(--bg-primary)",
              color: "var(--text-secondary)",
              fontSize: "0.78rem",
              fontWeight: "600",
            }}
          >
            {isLockedByWali
              ? "🔒 Presensi tanggal ini sudah diverifikasi oleh Wali Kelas (mode baca saja)."
              : `🔒 Tanggal lebih dari ${maxPastDays} hari lalu hanya dapat diubah oleh Wali Kelas (mode baca saja).`}
          </div>
        )}

        <div className="glass-card rep-editor-card">
          <DailyPresensiEditor
            key={`${selectedDate}-${session?.updated_at || "new"}-${switchingDate ? "loading" : "ready"}`}
            students={students}
            initialEntries={session?.entries || {}}
            dateLabel={formatReadableDateId(selectedDate)}
            isToday={selectedDate === todayWita}
            isSchoolDay={selectedIsSchoolDay}
            loadingDate={switchingDate}
            readOnly={isLockedByWali || isOutsideRepWindow}
            isSubmitted={Boolean(session?.is_submitted)}
            submittedBy={session?.submitted_by}
            submittedAt={session?.submitted_at}
            saving={saving}
            remoteUpdateNotice={remoteUpdateNotice}
            conflictInfo={conflictInfo}
            onReloadLatest={() => loadData(selectedDate)}
            onDismissConflict={() => setConflictInfo(null)}
            onSave={handleSaveEntries}
          />
        </div>
      </main>

      <style jsx global>{`
        .rep-shell {
          min-height: 100dvh;
          background-color: var(--bg-secondary);
          padding-bottom: calc(20px + env(safe-area-inset-bottom, 0px));
        }
        .rep-sticky-header {
          position: sticky;
          top: 0;
          z-index: 30;
          background-color: var(--bg-primary);
          border-bottom: 1px solid var(--border-color);
          box-shadow: 0 4px 16px rgba(15, 23, 42, 0.06);
          padding-top: env(safe-area-inset-top, 0px);
        }
        .rep-header-inner {
          max-width: 680px;
          margin: 0 auto;
          padding: 10px 14px 10px;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .rep-header-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }
        .rep-title {
          margin: 0;
          font-size: 1.05rem;
          font-weight: 800;
          color: var(--text-primary);
          line-height: 1.25;
        }
        .rep-subtitle {
          font-size: 0.74rem;
          color: var(--text-secondary);
          margin-top: 2px;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .rep-switch-btn {
          min-height: 36px;
          padding: 6px 12px;
          font-size: 0.76rem;
          font-weight: 700;
          flex-shrink: 0;
        }
        .rep-date-bar {
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .rep-date-ribbon {
          display: flex;
          gap: 6px;
          overflow-x: auto;
          scrollbar-width: none;
          flex: 1;
          padding-bottom: 2px;
        }
        .rep-date-ribbon::-webkit-scrollbar {
          display: none;
        }
        .rep-date-pill {
          min-height: 44px;
          padding: 5px 11px;
          border-radius: 10px;
          border: 1px solid var(--border-color);
          background-color: var(--bg-secondary);
          color: var(--text-primary);
          cursor: pointer;
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          justify-content: center;
          gap: 1px;
          flex-shrink: 0;
          transition: all 0.15s ease;
        }
        .rep-date-pill.is-missing {
          border-color: rgba(245, 158, 11, 0.55);
          background-color: rgba(245, 158, 11, 0.08);
        }
        .rep-date-pill.is-active {
          border-color: var(--primary);
          background-color: var(--primary);
          color: #ffffff;
          box-shadow: 0 2px 8px rgba(59, 130, 246, 0.25);
        }
        .rep-history-toggle {
          position: relative;
          width: 44px;
          height: 44px;
          min-width: 44px;
          border-radius: 10px;
          border: 1px solid var(--border-color);
          background-color: var(--bg-secondary);
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-size: 1.05rem;
          cursor: pointer;
          flex-shrink: 0;
        }
        .rep-history-toggle.is-open {
          border-color: var(--primary);
          background-color: rgba(59, 130, 246, 0.12);
        }
        .rep-missing-badge {
          position: absolute;
          top: -4px;
          right: -4px;
          min-width: 18px;
          height: 18px;
          padding: 0 4px;
          border-radius: 999px;
          background-color: #d97706;
          color: #ffffff;
          font-size: 0.65rem;
          font-weight: 800;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          border: 2px solid var(--bg-primary);
        }
        .rep-history-card {
          padding: 12px;
          background-color: var(--bg-primary);
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .rep-history-head {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 8px;
        }
        .rep-history-list {
          display: flex;
          flex-direction: column;
          gap: 6px;
          max-height: 280px;
          overflow-y: auto;
        }
        .rep-history-row {
          width: 100%;
          padding: 8px 10px;
          border-radius: 10px;
          border: 1px solid var(--border-color);
          background-color: var(--bg-secondary);
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 8px;
          cursor: pointer;
        }
        .rep-history-row.is-missing {
          border-color: rgba(245, 158, 11, 0.45);
          background-color: rgba(245, 158, 11, 0.07);
        }
        .rep-history-row.is-active {
          border-color: var(--primary);
          box-shadow: 0 0 0 1px var(--primary);
        }
        .rep-history-pill {
          font-size: 0.68rem;
          font-weight: 800;
          padding: 3px 8px;
          border-radius: 999px;
          white-space: nowrap;
          flex-shrink: 0;
        }
        .rep-history-pill.is-ok {
          background-color: rgba(16, 185, 129, 0.14);
          color: #059669;
        }
        .rep-history-pill.is-warn {
          background-color: rgba(245, 158, 11, 0.18);
          color: #b45309;
        }
        .rep-history-pill.is-off {
          background-color: var(--bg-primary);
          color: var(--text-muted);
          border: 1px solid var(--border-color);
        }
        .rep-date-pill-top {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          font-size: 0.76rem;
          font-weight: 800;
          white-space: nowrap;
        }
        .rep-date-pill-sub {
          font-size: 0.66rem;
          opacity: 0.82;
          white-space: nowrap;
        }
        .rep-calendar-btn {
          position: relative;
          width: 44px;
          height: 44px;
          min-width: 44px;
          border-radius: 10px;
          border: 1px solid var(--border-color);
          background-color: var(--bg-secondary);
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-size: 1.1rem;
          cursor: pointer;
          flex-shrink: 0;
          overflow: hidden;
        }
        .rep-calendar-input {
          position: absolute;
          inset: 0;
          opacity: 0;
          width: 100%;
          height: 100%;
          font-size: 16px;
          cursor: pointer;
        }
        .rep-main {
          max-width: 680px;
          margin: 0 auto;
          padding: 12px 12px 0;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .rep-past-banner {
          padding: 8px 12px;
          border-radius: 10px;
          border: 1px solid rgba(59, 130, 246, 0.35);
          background-color: rgba(59, 130, 246, 0.08);
          color: var(--text-primary);
          font-size: 0.78rem;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          flex-wrap: wrap;
        }
        .rep-today-link {
          background: none;
          border: none;
          padding: 4px 6px;
          font-size: 0.76rem;
          font-weight: 800;
          color: var(--primary);
          cursor: pointer;
          white-space: nowrap;
        }
        .rep-editor-card {
          padding: 12px;
          background-color: var(--bg-primary);
        }

        @media (max-width: 640px) {
          .rep-main {
            padding: 10px 8px 0;
          }
          .rep-editor-card {
            padding: 10px;
            border-radius: 14px;
          }
        }
      `}</style>
    </div>
  );
}
