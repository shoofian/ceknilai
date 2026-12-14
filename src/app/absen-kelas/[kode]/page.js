"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import DailyPresensiEditor from "@/components/DailyPresensiEditor";

export default function AbsenKelasRepresentativePage() {
  const { kode } = useParams();

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [rombelInfo, setRombelInfo] = useState(null);

  const [repName, setRepName] = useState("Ketua Kelas");
  const [pinInput, setPinInput] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [authError, setAuthError] = useState("");

  const [selectedDate, setSelectedDate] = useState("");
  const [session, setSession] = useState(null);
  const [recentSessions, setRecentSessions] = useState([]);
  const [students, setStudents] = useState([]);
  const [saving, setSaving] = useState(false);
  const [saveToast, setSaveToast] = useState("");

  const tokenStorageKey = `ceknilai_rep_token_${kode}`;
  const nameStorageKey = `ceknilai_rep_name_${kode}`;

  const loadData = useCallback(
    async (dateOverride = null) => {
      if (!kode) return;
      setLoading(true);
      setErrorMsg("");
      try {
        const storedToken =
          typeof window !== "undefined" ? localStorage.getItem(tokenStorageKey) : null;
        const storedName =
          typeof window !== "undefined" ? localStorage.getItem(nameStorageKey) : null;
        if (storedName) setRepName(storedName);

        const qs = dateOverride ? `?tanggal=${encodeURIComponent(dateOverride)}` : "";
        const res = await fetch(`/api/absen-kelas/${encodeURIComponent(kode)}${qs}`, {
          headers: storedToken ? { "x-rep-token": storedToken } : {},
        });
        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
          setErrorMsg(data.error || "Tautan absen kelas tidak tersedia.");
          setLoading(false);
          return;
        }

        setRombelInfo(data.rombelInfo || null);
        if (!data.authenticated) {
          if (typeof window !== "undefined" && storedToken) {
            localStorage.removeItem(tokenStorageKey);
          }
          setAuthenticated(false);
          setLoading(false);
          return;
        }

        setAuthenticated(true);
        if (data.repName && !storedName) setRepName(data.repName);
        setSelectedDate(data.tanggal || data.rombelInfo?.todayWita || "");
        setSession(data.session || null);
        setRecentSessions(data.recentSessions || []);
        setStudents(data.students || []);
      } catch {
        setErrorMsg("Gagal terhubung ke server. Periksa koneksi internet Anda.");
      } finally {
        setLoading(false);
      }
    },
    [kode, tokenStorageKey, nameStorageKey]
  );

  useEffect(() => {
    if (!kode) return;
    let active = true;
    const storedToken =
      typeof window !== "undefined" ? localStorage.getItem(tokenStorageKey) : null;
    const storedName =
      typeof window !== "undefined" ? localStorage.getItem(nameStorageKey) : null;

    fetch(`/api/absen-kelas/${encodeURIComponent(kode)}`, {
      headers: storedToken ? { "x-rep-token": storedToken } : {},
    })
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })).catch(() => ({ ok: res.ok, data: {} })))
      .then(({ ok, data }) => {
        if (!active) return;
        if (storedName) setRepName(storedName);
        if (!ok) {
          setErrorMsg(data.error || "Tautan absen kelas tidak tersedia.");
          setLoading(false);
          return;
        }
        setRombelInfo(data.rombelInfo || null);
        if (!data.authenticated) {
          if (typeof window !== "undefined" && storedToken) {
            localStorage.removeItem(tokenStorageKey);
          }
          setAuthenticated(false);
          setLoading(false);
          return;
        }
        setAuthenticated(true);
        if (data.repName && !storedName) setRepName(data.repName);
        setSelectedDate(data.tanggal || data.rombelInfo?.todayWita || "");
        setSession(data.session || null);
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
  }, [kode, tokenStorageKey, nameStorageKey]);

  const handleVerifyPin = async (e) => {
    e.preventDefault();
    if (!pinInput.trim() || verifying) return;
    setVerifying(true);
    setAuthError("");
    try {
      const res = await fetch(`/api/absen-kelas/${encodeURIComponent(kode)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pin: pinInput.trim(),
          repName: repName.trim() || "Perwakilan Kelas",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAuthError(data.error || "PIN kelas tidak valid.");
        setVerifying(false);
        return;
      }
      if (typeof window !== "undefined") {
        localStorage.setItem(tokenStorageKey, data.token);
        localStorage.setItem(nameStorageKey, data.repName || repName);
      }
      setPinInput("");
      await loadData();
    } catch {
      setAuthError("Terjadi kesalahan jaringan saat memverifikasi PIN.");
    } finally {
      setVerifying(false);
    }
  };

  const handleSaveEntries = async (entries) => {
    const storedToken =
      typeof window !== "undefined" ? localStorage.getItem(tokenStorageKey) : null;
    if (!storedToken) {
      setAuthenticated(false);
      return false;
    }

    setSaving(true);
    setSaveToast("");
    try {
      const res = await fetch(`/api/absen-kelas/${encodeURIComponent(kode)}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "x-rep-token": storedToken,
        },
        body: JSON.stringify({
          tanggal: selectedDate,
          entries,
          repName: repName.trim() || "Perwakilan Kelas",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        if (typeof window !== "undefined") localStorage.removeItem(tokenStorageKey);
        setAuthenticated(false);
        setAuthError("PIN kelas telah diperbarui oleh Wali Kelas. Masukkan PIN terbaru.");
        return false;
      }
      if (!res.ok) {
        setSaveToast(data.error || "Gagal menyimpan presensi.");
        return false;
      }
      setSession(data.session);
      setSaveToast("✓ Absen kelas berhasil disimpan!");
      await loadData(selectedDate);
      return true;
    } catch {
      setSaveToast("Gagal terhubung ke server.");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleResetDevice = () => {
    if (typeof window !== "undefined") {
      localStorage.removeItem(tokenStorageKey);
      localStorage.removeItem(nameStorageKey);
    }
    setAuthenticated(false);
  };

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
    return (
      <div style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: "16px", backgroundColor: "var(--bg-secondary)" }}>
        <form
          onSubmit={handleVerifyPin}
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
              Cukup masukkan PIN sekali di HP ini. Setelah itu, buka bookmark langsung tanpa login ulang.
            </p>
          </div>

          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label" style={{ fontSize: "0.82rem" }}>Nama / Jabatan Pengisi</label>
            <input
              type="text"
              value={repName}
              onChange={(e) => setRepName(e.target.value)}
              placeholder="Contoh: Ketua Kelas — Budi"
              className="form-input"
              style={{ width: "100%", padding: "10px 12px", fontSize: "16px" }}
              required
            />
          </div>

          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label" style={{ fontSize: "0.82rem" }}>PIN Akses Kelas</label>
            <input
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={6}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ""))}
              placeholder="Masukkan 4–6 digit PIN"
              className="form-input"
              style={{ width: "100%", padding: "10px 12px", fontSize: "16px", textAlign: "center", letterSpacing: "0.25em", fontWeight: "800" }}
              required
            />
          </div>

          {authError && (
            <div style={{ padding: "8px 12px", borderRadius: "8px", backgroundColor: "rgba(239, 68, 68, 0.1)", color: "#dc2626", fontSize: "0.8rem", fontWeight: "700" }}>
              ⚠️ {authError}
            </div>
          )}

          <button
            type="submit"
            disabled={verifying || pinInput.length < 4}
            className="btn btn-primary"
            style={{ width: "100%", minHeight: "44px", fontSize: "0.9rem", fontWeight: "700" }}
          >
            {verifying ? "Memverifikasi..." : "🔓 Masuk & Ingat di Perangkat Ini"}
          </button>
        </form>
      </div>
    );
  }

  const todayWita = rombelInfo?.todayWita || selectedDate;

  return (
    <div style={{ minHeight: "100dvh", backgroundColor: "var(--bg-secondary)", padding: "14px 12px 28px" }}>
      <div style={{ maxWidth: "720px", margin: "0 auto", display: "flex", flexDirection: "column", gap: "12px" }}>
        {/* Header Card */}
        <div className="glass-card" style={{ padding: "14px 16px", backgroundColor: "var(--bg-primary)", display: "flex", flexDirection: "column", gap: "10px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "10px", flexWrap: "wrap" }}>
            <div>
              <h1 style={{ margin: 0, fontSize: "1.12rem", fontWeight: "800", color: "var(--text-primary)" }}>
                📋 Absen Harian — Kelas {rombelInfo?.tingkatan} {rombelInfo?.rombelNama}
              </h1>
              <div style={{ fontSize: "0.76rem", color: "var(--text-secondary)", marginTop: "2px" }}>
                Pengisi: <strong>{repName}</strong>
              </div>
            </div>
            <button
              type="button"
              onClick={handleResetDevice}
              className="btn btn-secondary"
              style={{ padding: "6px 10px", fontSize: "0.74rem", minHeight: "34px" }}
            >
              Ganti Pengisi
            </button>
          </div>

          {/* Date Selector & Quick Recent Dates */}
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", paddingTop: "8px", borderTop: "1px solid var(--border-color)" }}>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                const next = e.target.value;
                if (next) {
                  setSelectedDate(next);
                  loadData(next);
                }
              }}
              className="form-input"
              style={{ padding: "6px 10px", fontSize: "16px", minHeight: "38px", width: "auto" }}
            />
            <div style={{ display: "flex", gap: "6px", overflowX: "auto", flex: 1, paddingBottom: "2px" }}>
              <button
                type="button"
                onClick={() => loadData(todayWita)}
                style={{
                  padding: "6px 10px",
                  minHeight: "36px",
                  borderRadius: "8px",
                  border: selectedDate === todayWita ? "1px solid var(--primary)" : "1px solid var(--border-color)",
                  backgroundColor: selectedDate === todayWita ? "rgba(59, 130, 246, 0.12)" : "var(--bg-secondary)",
                  color: selectedDate === todayWita ? "var(--primary)" : "var(--text-secondary)",
                  fontSize: "0.75rem",
                  fontWeight: "700",
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                Hari Ini ({todayWita.slice(5)})
              </button>
              {recentSessions
                .filter((rs) => rs.tanggal !== todayWita)
                .slice(0, 5)
                .map((rs) => (
                  <button
                    key={rs.tanggal}
                    type="button"
                    onClick={() => loadData(rs.tanggal)}
                    style={{
                      padding: "6px 10px",
                      minHeight: "36px",
                      borderRadius: "8px",
                      border: selectedDate === rs.tanggal ? "1px solid var(--primary)" : "1px solid var(--border-color)",
                      backgroundColor: selectedDate === rs.tanggal ? "rgba(59, 130, 246, 0.12)" : "var(--bg-secondary)",
                      color: selectedDate === rs.tanggal ? "var(--primary)" : "var(--text-secondary)",
                      fontSize: "0.74rem",
                      fontWeight: "700",
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                    }}
                  >
                    <span>{rs.is_submitted ? "✓" : "•"}</span>
                    <span>{rs.tanggal.slice(5)}</span>
                  </button>
                ))}
            </div>
          </div>

          {saveToast && (
            <div
              style={{
                padding: "8px 12px",
                borderRadius: "8px",
                backgroundColor: saveToast.startsWith("✓") ? "rgba(16, 185, 129, 0.12)" : "rgba(239, 68, 68, 0.12)",
                color: saveToast.startsWith("✓") ? "#059669" : "#dc2626",
                fontSize: "0.8rem",
                fontWeight: "700",
              }}
            >
              {saveToast}
            </div>
          )}
        </div>

        {/* Roll Call Editor */}
        <div className="glass-card" style={{ padding: "14px", backgroundColor: "var(--bg-primary)" }}>
          <DailyPresensiEditor
            key={`${selectedDate}-${session?.updated_at || "new"}`}
            students={students}
            initialEntries={session?.entries || {}}
            isSubmitted={Boolean(session?.is_submitted)}
            submittedBy={session?.submitted_by}
            submittedAt={session?.submitted_at}
            saving={saving}
            onSave={handleSaveEntries}
          />
        </div>
      </div>
    </div>
  );
}
