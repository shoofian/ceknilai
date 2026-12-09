"use client";

import { useMemo, useState } from "react";
import { usePrivacyMask } from "@/components/PrivacyMaskContext";

const JENIS_META = {
  sudah_kumpul: { label: "Sudah Kumpul / Ikut", icon: "📤", color: "#2563eb", bg: "rgba(59,130,246,0.12)" },
  minta_susulan: { label: "Ajukan Susulan / Remedial", icon: "📝", color: "#b45309", bg: "rgba(245,158,11,0.12)" },
  dugaan_salah_input: { label: "Dugaan Salah Input", icon: "🔎", color: "#dc2626", bg: "rgba(239,68,68,0.12)" },
};

const QUICK_REPLIES = [
  "Sudah dicek dan nilai diperbarui",
  "Silakan kerjakan susulan / hubungi saat jam pelajaran",
  "Nilai sudah sesuai dengan lembar hasil koreksi",
];

export default function ClassClarificationModal({
  isOpen,
  onClose,
  classId,
  kelas,
  isLocked,
  fetchClassDetail,
}) {
  const { maskName, maskNisn } = usePrivacyMask();
  const [filterStatus, setFilterStatus] = useState("menunggu"); // 'menunggu' | 'selesai' | 'semua'
  const [draftScores, setDraftScores] = useState({});
  const [draftReplies, setDraftReplies] = useState({});
  const [submittingId, setSubmittingId] = useState(null);
  const [actionError, setActionError] = useState("");

  const allTickets = useMemo(() => {
    const list = [];
    (kelas?.siswa || []).forEach((s) => {
      const tickets = Array.isArray(s.nilai?._klarifikasi) ? s.nilai._klarifikasi : [];
      tickets.forEach((t) => {
        const currentCellVal = s.nilai?.[t.subId || t.kolomId];
        list.push({
          ...t,
          nisn: s.nisn,
          studentName: s.nama,
          currentCellVal: currentCellVal !== undefined && currentCellVal !== null && currentCellVal !== "" ? currentCellVal : "-",
        });
      });
    });
    return list.sort((a, b) => {
      const rank = (st) => (st === "menunggu" ? 0 : st === "diproses" ? 1 : 2);
      if (rank(a.status) !== rank(b.status)) return rank(a.status) - rank(b.status);
      return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
    });
  }, [kelas]);

  if (!isOpen) return null;

  const pendingCount = allTickets.filter((t) => t.status === "menunggu" || t.status === "diproses").length;
  const filteredTickets = allTickets.filter((t) => {
    if (filterStatus === "menunggu") return t.status === "menunggu" || t.status === "diproses";
    if (filterStatus === "selesai") return t.status === "disetujui" || t.status === "ditolak";
    return true;
  });

  const handleResolve = async (ticket, nextStatus) => {
    if (isLocked || kelas?.archived || submittingId) return;
    setSubmittingId(ticket.id);
    setActionError("");
    try {
      const rawNewScore = draftScores[ticket.id];
      const balasan = draftReplies[ticket.id] !== undefined ? draftReplies[ticket.id] : (ticket.balasanGuru || "");
      const res = await fetch(`/api/kelas/${classId}/klarifikasi`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nisn: ticket.nisn,
          ticketId: ticket.id,
          status: nextStatus,
          balasanGuru: balasan,
          newScore: rawNewScore !== undefined && rawNewScore !== "" ? Number(rawNewScore) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan tanggapan.");
      await fetchClassDetail();
    } catch (err) {
      setActionError(err.message || "Gagal memproses tiket klarifikasi.");
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div
      onClick={onClose}
      style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.6)", backdropFilter: "blur(4px)", zIndex: 1300, display: "flex", alignItems: "center", justifyContent: "center", padding: "14px" }}
      className="animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-card"
        style={{ width: "100%", maxWidth: "700px", maxHeight: "90dvh", padding: 0, display: "flex", flexDirection: "column", overflow: "hidden", backgroundColor: "var(--bg-primary)" }}
      >
        <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--border-color)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", backgroundColor: "var(--bg-tertiary)" }}>
          <div>
            <h3 style={{ margin: 0, fontSize: "1.12rem", fontWeight: "800", display: "flex", alignItems: "center", gap: "8px" }}>
              <span>📩 Kotak Klarifikasi &amp; Susulan</span>
              {pendingCount > 0 && (
                <span style={{ fontSize: "0.72rem", fontWeight: "800", padding: "2px 8px", borderRadius: "999px", backgroundColor: "rgba(245,158,11,0.16)", color: "#b45309" }}>
                  {pendingCount} Perlu Ditanggapi
                </span>
              )}
            </h3>
            <p style={{ margin: "2px 0 0 0", fontSize: "0.76rem", color: "var(--text-secondary)" }}>
              Laporan langsung dari Portal Siswa terkait nilai kosong, susulan, atau koreksi di kelas {kelas?.nama}.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Tutup" style={{ background: "none", border: "none", fontSize: "1.2rem", cursor: "pointer", color: "var(--text-muted)" }}>
            ✕
          </button>
        </div>

        {/* Filter Tabs */}
        <div style={{ padding: "10px 20px", borderBottom: "1px solid var(--border-color)", display: "flex", gap: "8px", flexWrap: "wrap", backgroundColor: "var(--bg-secondary)" }}>
          {[
            { id: "menunggu", label: `Perlu Ditanggapi (${pendingCount})` },
            { id: "selesai", label: `Selesai (${allTickets.length - pendingCount})` },
            { id: "semua", label: `Semua (${allTickets.length})` },
          ].map((tab) => {
            const active = filterStatus === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterStatus(tab.id)}
                style={{
                  padding: "5px 12px",
                  borderRadius: "999px",
                  border: active ? "1px solid var(--primary)" : "1px solid var(--border-color)",
                  backgroundColor: active ? "var(--primary)" : "var(--bg-primary)",
                  color: active ? "#ffffff" : "var(--text-secondary)",
                  fontSize: "0.76rem",
                  fontWeight: "700",
                  cursor: "pointer",
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div style={{ padding: "16px 20px", overflowY: "auto", flex: 1, display: "flex", flexDirection: "column", gap: "12px" }}>
          {actionError && (
            <div role="alert" style={{ padding: "8px 12px", borderRadius: "8px", backgroundColor: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)", color: "#dc2626", fontSize: "0.8rem", fontWeight: "600" }}>
              {actionError}
            </div>
          )}

          {filteredTickets.length === 0 ? (
            <div style={{ textAlign: "center", padding: "36px 16px", color: "var(--text-muted)", fontSize: "0.86rem" }}>
              <div style={{ fontSize: "2rem", marginBottom: "6px" }}>📭</div>
              Tidak ada laporan klarifikasi pada kategori ini.
            </div>
          ) : (
            filteredTickets.map((t) => {
              const jMeta = JENIS_META[t.jenis] || JENIS_META.sudah_kumpul;
              const isBusy = submittingId === t.id;
              return (
                <div key={t.id} style={{ padding: "12px 14px", borderRadius: "10px", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-secondary)", display: "flex", flexDirection: "column", gap: "8px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px", flexWrap: "wrap" }}>
                    <div>
                      <div style={{ fontWeight: "800", fontSize: "0.92rem", color: "var(--text-primary)" }}>
                        {maskName(t.studentName)}{" "}
                        <span style={{ fontSize: "0.72rem", fontFamily: "monospace", fontWeight: "600", color: "var(--text-muted)" }}>
                          ({maskNisn(t.nisn)})
                        </span>
                      </div>
                      <div style={{ fontSize: "0.78rem", color: "var(--primary)", fontWeight: "700", marginTop: "2px" }}>
                        Kolom: {t.kolomNama} • Nilai saat ini: <strong>{t.currentCellVal}</strong>
                      </div>
                    </div>
                    <span style={{ fontSize: "0.7rem", fontWeight: "700", padding: "2px 8px", borderRadius: "999px", backgroundColor: jMeta.bg, color: jMeta.color }}>
                      {jMeta.icon} {jMeta.label}
                    </span>
                  </div>

                  <div style={{ padding: "8px 10px", borderRadius: "8px", backgroundColor: "var(--bg-primary)", border: "1px solid var(--border-color)", fontSize: "0.8rem", color: "var(--text-primary)", lineHeight: 1.45 }}>
                    &ldquo;{t.alasan}&rdquo;
                  </div>

                  {!kelas?.archived && !isLocked && (
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px", paddingTop: "4px" }}>
                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          placeholder="Nilai baru (opsional)"
                          value={draftScores[t.id] ?? ""}
                          onChange={(e) => setDraftScores((prev) => ({ ...prev, [t.id]: e.target.value }))}
                          className="form-input"
                          style={{ width: "160px", padding: "6px 10px", fontSize: "0.78rem" }}
                        />
                        <input
                          type="text"
                          placeholder="Balasan singkat untuk siswa..."
                          value={draftReplies[t.id] !== undefined ? draftReplies[t.id] : (t.balasanGuru || "")}
                          onChange={(e) => setDraftReplies((prev) => ({ ...prev, [t.id]: e.target.value }))}
                          className="form-input"
                          style={{ flex: "1 1 200px", padding: "6px 10px", fontSize: "0.78rem" }}
                        />
                      </div>

                      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                        {QUICK_REPLIES.map((qr) => (
                          <button
                            key={qr}
                            type="button"
                            onClick={() => setDraftReplies((prev) => ({ ...prev, [t.id]: qr }))}
                            style={{ fontSize: "0.68rem", padding: "2px 8px", borderRadius: "999px", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-primary)", color: "var(--text-secondary)", cursor: "pointer" }}
                          >
                            + {qr}
                          </button>
                        ))}
                      </div>

                      <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end", flexWrap: "wrap" }}>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleResolve(t, "ditolak")}
                          className="btn btn-secondary"
                          style={{ padding: "5px 10px", fontSize: "0.75rem", color: "#dc2626", borderColor: "rgba(239,68,68,0.3)" }}
                        >
                          ❌ Tolak
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleResolve(t, "diproses")}
                          className="btn btn-secondary"
                          style={{ padding: "5px 10px", fontSize: "0.75rem", color: "#2563eb" }}
                        >
                          ⏳ Tandai Diproses
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleResolve(t, "disetujui")}
                          className="btn btn-primary"
                          style={{ padding: "5px 12px", fontSize: "0.75rem", fontWeight: "700" }}
                        >
                          {isBusy ? "Menyimpan..." : "✅ Setujui & Simpan"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
