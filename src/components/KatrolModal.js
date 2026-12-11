"use client";

import { useState } from "react";
import { usePrivacyMask } from "@/components/PrivacyMaskContext";
import { formatScore, formatSignedScore } from "@/lib/gradeFormat";

export default function KatrolModal({
  classId,
  kelas,
  katrolSiswa,
  handleLockedAction,
  triggerConfirm,
  alertAsync,
  fetchClassDetail,
  onClose,
}) {
  const { maskName, maskNisn } = usePrivacyMask();
  const [katrolValue, setKatrolValue] = useState(
    katrolSiswa?.nilai?._katrol !== undefined && katrolSiswa?.nilai?._katrol !== null
      ? katrolSiswa.nilai._katrol.toString()
      : ""
  );
  const [isSavingKatrol, setIsSavingKatrol] = useState(false);
  const [katrolMultiSiswa, setKatrolMultiSiswa] = useState([]);
  const [katrolShowMulti, setKatrolShowMulti] = useState(false);

  if (!katrolSiswa) return null;

  return (
    <div style={{ position: "fixed", top: 0, left: 0, width: "100%", height: "100%", backgroundColor: "rgba(0,0,0,0.5)", backdropFilter: "blur(4px)", zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center", padding: "12px" }}>
      <div className="glass-card animate-fade-in" style={{ width: "100%", maxWidth: "480px", display: "flex", flexDirection: "column", padding: 0, maxHeight: "90dvh", overflow: "hidden" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "10px", borderBottom: "1px solid var(--border-color)", padding: "clamp(12px, 3vw, 18px) clamp(14px, 4vw, 22px)", flexShrink: 0 }}>
          <div style={{ minWidth: 0 }}>
            <h3 style={{ fontSize: "clamp(1rem, 3.6vw, 1.18rem)", fontWeight: "800", margin: 0 }}>🔒 Katrol / Penyesuaian Nilai</h3>
            <p style={{ fontSize: "0.74rem", color: "var(--text-secondary)", marginTop: "4px", marginBottom: 0 }}>Set nilai tambahan khusus secara rahasia.</p>
          </div>
          <button onClick={onClose} aria-label="Tutup" style={{ background: "var(--bg-tertiary)", border: "1px solid var(--border-color)", borderRadius: "8px", width: "32px", height: "32px", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--text-muted)", fontSize: "1rem", cursor: "pointer", flexShrink: 0 }}>✕</button>
        </div>

        <div style={{ flex: 1, minHeight: 0, padding: "clamp(12px, 3.2vw, 18px) clamp(14px, 4vw, 22px)", display: "flex", flexDirection: "column", gap: "14px", overflowY: "auto" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: "4px", backgroundColor: "var(--bg-secondary)", padding: "12px", borderRadius: "8px", border: "1px solid var(--border-color)" }}>
            <span style={{ fontSize: "0.85rem", fontWeight: "700" }}>{maskName(katrolSiswa.nama)}</span>
            <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>NISN: {maskNisn(katrolSiswa.nisn)}</span>
            <div style={{ borderTop: "1px solid var(--border-color)", marginTop: "8px", paddingTop: "8px", display: "flex", justifyContent: "space-between", fontSize: "0.8rem" }}>
              <span>Nilai Sebelum Katrol:</span>
              <strong>{formatScore((katrolSiswa.finalScore || 0) - (Number(katrolSiswa.nilai?._katrol) || 0))}</strong>
            </div>
            {Number(katrolSiswa.nilai?._norm) !== 0 && (
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem", color: "#a78bfa", marginTop: "2px" }}>
                <span>📐 Termasuk Normalisasi Kelas:</span>
                <strong>{formatSignedScore(katrolSiswa.nilai._norm)}</strong>
              </div>
            )}
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8rem", marginTop: "4px" }}>
              <span>Nilai Akhir Saat Ini:</span>
              <strong style={{ color: "var(--primary)" }}>{formatScore(katrolSiswa.finalScore ?? 0)}</strong>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <label style={{ fontSize: "0.82rem", fontWeight: "700", display: "flex", alignItems: "center", gap: "4px" }}>
              🔒 Tambahan Poin Katrol (Rahasia) <span style={{ fontWeight: "500", color: "var(--text-muted)", fontSize: "0.75rem" }}>(opsional)</span>
            </label>
            <input
              type="number"
              className="form-input"
              placeholder="Contoh: 5 (menambah 5 poin)"
              value={katrolValue}
              onChange={(e) => setKatrolValue(e.target.value)}
              style={{ padding: "8px 12px", fontSize: "0.9rem" }}
              autoFocus
            />
            <span style={{ fontSize: "0.7rem", color: "var(--text-muted)", fontStyle: "italic" }}>
              *Nilai katrol ditambahkan langsung ke Nilai Akhir siswa, bersifat tersembunyi bagi siswa di portal pencarian.
            </span>
          </div>

          {/* === Multi-siswa section === */}
          <div style={{ borderTop: "1px solid var(--border-color)", paddingTop: "12px" }}>
            <button
              onClick={() => setKatrolShowMulti(!katrolShowMulti)}
              style={{ background: "none", border: "none", color: "var(--primary)", fontSize: "0.82rem", fontWeight: "700", cursor: "pointer", padding: 0, display: "flex", alignItems: "center", gap: "6px" }}
            >
              {katrolShowMulti ? "▾" : "▸"} Terapkan ke siswa lain juga
              {katrolMultiSiswa.length > 0 && (
                <span style={{ fontSize: "0.7rem", backgroundColor: "var(--primary)", color: "#fff", borderRadius: "10px", padding: "2px 8px", fontWeight: "700" }}>
                  +{katrolMultiSiswa.length}
                </span>
              )}
            </button>

            {katrolShowMulti && kelas?.siswa && (
              <div style={{ marginTop: "10px", display: "flex", flexDirection: "column", gap: "4px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                  <span style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>Pilih siswa yang juga akan menerima nilai katrol yang sama:</span>
                  <button
                    onClick={() => {
                      const otherNisns = kelas.siswa.filter(s => s.nisn !== katrolSiswa.nisn).map(s => s.nisn);
                      setKatrolMultiSiswa(katrolMultiSiswa.length === otherNisns.length ? [] : otherNisns);
                    }}
                    style={{ background: "none", border: "none", color: "var(--primary)", fontSize: "0.72rem", fontWeight: "700", cursor: "pointer", padding: 0, whiteSpace: "nowrap" }}
                  >
                    {katrolMultiSiswa.length === kelas.siswa.filter(s => s.nisn !== katrolSiswa.nisn).length ? "Batal Semua" : "Pilih Semua"}
                  </button>
                </div>
                <div style={{ maxHeight: "180px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "2px", border: "1px solid var(--border-color)", borderRadius: "8px", padding: "6px" }}>
                  {kelas.siswa
                    .filter(s => s.nisn !== katrolSiswa.nisn)
                    .sort((a, b) => (a.nama || "").localeCompare(b.nama || ""))
                    .map(s => (
                      <label
                        key={s.nisn}
                        style={{ display: "flex", alignItems: "center", gap: "8px", padding: "6px 8px", borderRadius: "6px", cursor: "pointer", fontSize: "0.8rem", backgroundColor: katrolMultiSiswa.includes(s.nisn) ? "rgba(59,130,246,0.08)" : "transparent", transition: "background 0.15s" }}
                      >
                        <input
                          type="checkbox"
                          checked={katrolMultiSiswa.includes(s.nisn)}
                          onChange={() => {
                            setKatrolMultiSiswa(prev =>
                              prev.includes(s.nisn)
                                ? prev.filter(n => n !== s.nisn)
                                : [...prev, s.nisn]
                            );
                          }}
                          style={{ accentColor: "var(--primary)", width: "16px", height: "16px" }}
                        />
                        <span style={{ fontWeight: katrolMultiSiswa.includes(s.nisn) ? "700" : "500" }}>{maskName(s.nama)}</span>
                      </label>
                    ))
                  }
                </div>
              </div>
            )}
          </div>

          <div style={{ display: "flex", gap: "8px", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", borderTop: "1px solid var(--border-color)", paddingTop: "12px", marginTop: "4px" }}>
            <div>
              {(katrolSiswa.nilai?._katrol !== undefined && katrolSiswa.nilai?._katrol !== null && katrolSiswa.nilai?._katrol !== "" && Number(katrolSiswa.nilai?._katrol) !== 0) && (
                <button
                  type="button"
                  onClick={async () => {
                    if (handleLockedAction()) return;
                    triggerConfirm(`Kembalikan nilai ${katrolSiswa.nama} ke nilai asli/murni (hapus nilai katrol)?`, async () => {
                      setIsSavingKatrol(true);
                      try {
                        const res = await fetch(`/api/kelas/${classId}/siswa/${katrolSiswa.nisn}`, {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ nilai: { _katrol: null } }),
                        });
                        if (!res.ok) throw new Error("Gagal mengembalikan nilai ke asli");
                        onClose();
                        fetchClassDetail();
                      } catch (err) {
                        await alertAsync(err.message || "Gagal mengembalikan nilai.");
                      } finally {
                        setIsSavingKatrol(false);
                      }
                    }, { confirmText: "Ya, Kembalikan ke Asli", isDanger: true });
                  }}
                  className="btn btn-secondary"
                  style={{ padding: "6px 12px", fontSize: "0.8rem", color: "var(--danger)", borderColor: "rgba(239, 68, 68, 0.3)" }}
                  disabled={isSavingKatrol}
                >
                  ↩️ Reset ke Nilai Asli
                </button>
              )}
            </div>

            <div style={{ display: "flex", gap: "8px" }}>
              <button
                onClick={onClose}
                className="btn btn-secondary"
                style={{ padding: "6px 14px", fontSize: "0.82rem" }}
                disabled={isSavingKatrol}
              >
                Batal
              </button>
              <button
                onClick={async () => {
                  if (handleLockedAction()) return;
                  setIsSavingKatrol(true);
                  try {
                    const _katrol = katrolValue !== "" && katrolValue !== null && katrolValue !== undefined ? Number(katrolValue) : null;
                    const allTargetNisns = [katrolSiswa.nisn, ...katrolMultiSiswa];
                    const promises = allTargetNisns.map(nisn =>
                      fetch(`/api/kelas/${classId}/siswa/${nisn}`, {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ nilai: { _katrol } }),
                      })
                    );
                    const responses = await Promise.all(promises);
                    const failedCount = responses.filter(r => !r.ok).length;
                    if (failedCount > 0) {
                      await alertAsync(`${failedCount} dari ${allTargetNisns.length} siswa gagal disimpan.`);
                    }
                    onClose();
                    fetchClassDetail();
                  } catch (err) {
                    await alertAsync(err.message || "Gagal menyimpan.");
                  } finally {
                    setIsSavingKatrol(false);
                  }
                }}
                className="btn btn-primary"
                style={{ padding: "6px 16px", fontSize: "0.82rem", minWidth: "90px", display: "flex", justifyContent: "center" }}
                disabled={isSavingKatrol}
              >
                {isSavingKatrol ? (
                  <>
                    <span className="btn-spinner" />
                    Menyimpan...
                  </>
                ) : (
                  katrolMultiSiswa.length > 0
                    ? `Simpan (${1 + katrolMultiSiswa.length} siswa)`
                    : "Simpan"
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
