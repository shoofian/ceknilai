"use client";

import { useMemo, useState } from "react";
import { usePrivacyMask } from "@/components/PrivacyMaskContext";
import {
  getTicketTypeMeta,
  getTicketStatusMeta,
  QUICK_REPLIES,
} from "@/lib/klarifikasi";
import {
  getRemedialConfig,
  getCellOriginalGrade,
  computeRemedialOrPengayaanFinal,
  REMEDIAL_POLICY_LABELS,
} from "@/lib/remedial";

export default function ClassClarificationModal({
  isOpen,
  onClose,
  classId,
  kelas,
  isLocked,
  fetchClassDetail,
  onApplyStudentUpdates,
}) {
  const { maskName, maskNisn } = usePrivacyMask();
  const [filterStatus, setFilterStatus] = useState("menunggu"); // 'menunggu' | 'selesai' | 'semua'
  const [draftScores, setDraftScores] = useState({});
  const [draftReplies, setDraftReplies] = useState({});
  const [useRemedialMap, setUseRemedialMap] = useState({});
  const [selectedIds, setSelectedIds] = useState({});
  const [batchReply, setBatchReply] = useState("");
  const [batchSubmitting, setBatchSubmitting] = useState(false);
  const [submittingId, setSubmittingId] = useState(null);
  const [actionError, setActionError] = useState("");

  const cfg = useMemo(
    () => getRemedialConfig(kelas?.skemaPenilaian),
    [kelas?.skemaPenilaian]
  );

  const allTickets = useMemo(() => {
    const list = [];
    (kelas?.siswa || []).forEach((s) => {
      const tickets = Array.isArray(s.nilai?._klarifikasi) ? s.nilai._klarifikasi : [];
      tickets.forEach((t) => {
        const cellKey = t.subId || t.kolomId;
        const currentCellVal = s.nilai?.[cellKey];
        const cellInfo = getCellOriginalGrade(s, cellKey);
        list.push({
          ...t,
          nisn: s.nisn,
          studentName: s.nama,
          cellKey,
          cellInfo,
          currentCellVal:
            currentCellVal !== undefined && currentCellVal !== null && currentCellVal !== ""
              ? currentCellVal
              : "-",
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

  const canEdit = !kelas?.archived && !isLocked;
  const pendingCount = allTickets.filter(
    (t) => t.status === "menunggu" || t.status === "diproses"
  ).length;

  const filteredTickets = allTickets.filter((t) => {
    if (filterStatus === "menunggu") return t.status === "menunggu" || t.status === "diproses";
    if (filterStatus === "selesai") return t.status === "disetujui" || t.status === "ditolak";
    return true;
  });

  const pendingVisible = filteredTickets.filter(
    (t) => t.status === "menunggu" || t.status === "diproses"
  );
  const allPendingVisibleSelected =
    pendingVisible.length > 0 && pendingVisible.every((t) => Boolean(selectedIds[t.id]));

  const selectedItems = allTickets.filter(
    (t) => Boolean(selectedIds[t.id]) && (t.status === "menunggu" || t.status === "diproses")
  );

  const toggleTicketSelection = (ticketId) => {
    setSelectedIds((prev) => {
      const next = { ...prev };
      if (next[ticketId]) {
        delete next[ticketId];
      } else {
        next[ticketId] = true;
      }
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = { ...prev };
      if (allPendingVisibleSelected) {
        pendingVisible.forEach((t) => delete next[t.id]);
      } else {
        pendingVisible.forEach((t) => {
          next[t.id] = true;
        });
      }
      return next;
    });
  };

  const handleResolve = async (ticket, nextStatus, applyRemedialPolicy) => {
    if (!canEdit || submittingId || batchSubmitting) return;
    setSubmittingId(ticket.id);
    setActionError("");
    try {
      const rawNewScore = draftScores[ticket.id];
      const balasan =
        draftReplies[ticket.id] !== undefined
          ? draftReplies[ticket.id]
          : ticket.balasanGuru || "";
      const hasScore = rawNewScore !== undefined && String(rawNewScore).trim() !== "";
      const res = await fetch(`/api/kelas/${classId}/klarifikasi`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nisn: ticket.nisn,
          ticketId: ticket.id,
          status: nextStatus,
          balasanGuru: balasan,
          newScore: hasScore ? Number(rawNewScore) : null,
          applyRemedialPolicy: Boolean(applyRemedialPolicy),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan tanggapan.");

      if (typeof onApplyStudentUpdates === "function" && data.nilai) {
        onApplyStudentUpdates([{ nisn: data.nisn || ticket.nisn, nilai: data.nilai }]);
      } else {
        await fetchClassDetail();
      }

      setDraftScores((prev) => {
        const next = { ...prev };
        delete next[ticket.id];
        return next;
      });
      setSelectedIds((prev) => {
        if (!prev[ticket.id]) return prev;
        const next = { ...prev };
        delete next[ticket.id];
        return next;
      });
    } catch (err) {
      setActionError(err.message || "Gagal memproses tiket klarifikasi.");
    } finally {
      setSubmittingId(null);
    }
  };

  const handleBatchResolve = async (nextStatus) => {
    if (!canEdit || selectedItems.length === 0 || batchSubmitting || submittingId) return;
    setBatchSubmitting(true);
    setActionError("");
    try {
      const res = await fetch(`/api/kelas/${classId}/klarifikasi`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          batch: selectedItems.map((t) => ({ nisn: t.nisn, ticketId: t.id })),
          status: nextStatus,
          balasanGuru: batchReply,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal memproses tiket terpilih.");

      if (typeof onApplyStudentUpdates === "function" && Array.isArray(data.updatedStudents)) {
        onApplyStudentUpdates(data.updatedStudents);
      } else {
        await fetchClassDetail();
      }

      setSelectedIds({});
      setBatchReply("");
    } catch (err) {
      setActionError(err.message || "Gagal memproses tiket massal.");
    } finally {
      setBatchSubmitting(false);
    }
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(0,0,0,0.6)",
        backdropFilter: "blur(4px)",
        zIndex: 1300,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "14px",
      }}
      className="animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-card"
        style={{
          width: "100%",
          maxWidth: "740px",
          maxHeight: "90dvh",
          padding: 0,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          backgroundColor: "var(--bg-primary)",
        }}
      >
        <div
          style={{
            padding: "16px 20px",
            borderBottom: "1px solid var(--border-color)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "10px",
            backgroundColor: "var(--bg-tertiary)",
          }}
        >
          <div>
            <h3
              style={{
                margin: 0,
                fontSize: "1.12rem",
                fontWeight: "800",
                display: "flex",
                alignItems: "center",
                gap: "8px",
                flexWrap: "wrap",
              }}
            >
              <span>📩 Kotak Klarifikasi &amp; Susulan</span>
              {pendingCount > 0 && (
                <span
                  style={{
                    fontSize: "0.72rem",
                    fontWeight: "800",
                    padding: "2px 8px",
                    borderRadius: "999px",
                    backgroundColor: "rgba(245,158,11,0.16)",
                    color: "#b45309",
                  }}
                >
                  {pendingCount} Perlu Ditanggapi
                </span>
              )}
            </h3>
            <p style={{ margin: "2px 0 0 0", fontSize: "0.76rem", color: "var(--text-secondary)" }}>
              Laporan langsung dari Portal Siswa terkait nilai kosong, susulan, atau koreksi di kelas {kelas?.nama}.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            style={{
              background: "none",
              border: "none",
              fontSize: "1.2rem",
              cursor: "pointer",
              color: "var(--text-muted)",
              minWidth: "36px",
              minHeight: "36px",
            }}
          >
            ✕
          </button>
        </div>

        {/* Filter Tabs + Select All Bar */}
        <div
          style={{
            padding: "10px 20px",
            borderBottom: "1px solid var(--border-color)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "8px",
            flexWrap: "wrap",
            backgroundColor: "var(--bg-secondary)",
          }}
        >
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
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

          {canEdit && pendingVisible.length > 0 && (
            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                fontSize: "0.75rem",
                fontWeight: "700",
                color: "var(--text-secondary)",
                cursor: "pointer",
                padding: "4px 8px",
                borderRadius: "8px",
                backgroundColor: "var(--bg-primary)",
                border: "1px solid var(--border-color)",
              }}
            >
              <input
                type="checkbox"
                checked={allPendingVisibleSelected}
                onChange={toggleSelectAllVisible}
              />
              <span>Pilih Semua ({pendingVisible.length})</span>
            </label>
          )}
        </div>

        {/* Sticky Batch Action Bar */}
        {canEdit && selectedItems.length > 0 && (
          <div
            style={{
              padding: "10px 20px",
              borderBottom: "1px solid rgba(59, 130, 246, 0.3)",
              backgroundColor: "rgba(59, 130, 246, 0.08)",
              display: "flex",
              flexDirection: "column",
              gap: "8px",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <span style={{ fontSize: "0.8rem", fontWeight: "800", color: "var(--primary)" }}>
                ☑️ {selectedItems.length} tiket dipilih — Tanggapi Sekaligus (1 Request)
              </span>
              <button
                type="button"
                onClick={() => setSelectedIds({})}
                disabled={batchSubmitting}
                style={{
                  background: "none",
                  border: "none",
                  fontSize: "0.74rem",
                  fontWeight: "700",
                  color: "var(--text-muted)",
                  cursor: "pointer",
                }}
              >
                Batal Pilih
              </button>
            </div>

            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
              <input
                type="text"
                placeholder="Tulis balasan seragam untuk semua tiket terpilih (opsional)..."
                value={batchReply}
                onChange={(e) => setBatchReply(e.target.value)}
                maxLength={300}
                className="form-input"
                style={{ flex: "1 1 240px", padding: "6px 10px", fontSize: "0.78rem" }}
              />
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  disabled={batchSubmitting}
                  onClick={() => handleBatchResolve("ditolak")}
                  className="btn btn-secondary"
                  style={{
                    padding: "5px 10px",
                    fontSize: "0.74rem",
                    color: "#475569",
                    borderColor: "rgba(100,116,139,0.35)",
                  }}
                >
                  ℹ️ Nilai Sudah Sesuai
                </button>
                <button
                  type="button"
                  disabled={batchSubmitting}
                  onClick={() => handleBatchResolve("diproses")}
                  className="btn btn-secondary"
                  style={{ padding: "5px 10px", fontSize: "0.74rem", color: "#2563eb" }}
                >
                  ⏳ Tandai Diproses
                </button>
                <button
                  type="button"
                  disabled={batchSubmitting}
                  onClick={() => handleBatchResolve("disetujui")}
                  className="btn btn-primary"
                  style={{ padding: "5px 12px", fontSize: "0.74rem", fontWeight: "700" }}
                >
                  {batchSubmitting ? "Menyimpan..." : `✅ Setujui (${selectedItems.length})`}
                </button>
              </div>
            </div>

            <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
              {QUICK_REPLIES.map((qr) => (
                <button
                  key={`batch-${qr}`}
                  type="button"
                  onClick={() => setBatchReply(qr)}
                  style={{
                    fontSize: "0.68rem",
                    padding: "2px 8px",
                    borderRadius: "999px",
                    border: "1px solid var(--border-color)",
                    backgroundColor: "var(--bg-primary)",
                    color: "var(--text-secondary)",
                    cursor: "pointer",
                  }}
                >
                  + {qr}
                </button>
              ))}
            </div>
          </div>
        )}

        <div
          style={{
            padding: "16px 20px",
            overflowY: "auto",
            flex: 1,
            display: "flex",
            flexDirection: "column",
            gap: "12px",
          }}
        >
          {actionError && (
            <div
              role="alert"
              style={{
                padding: "8px 12px",
                borderRadius: "8px",
                backgroundColor: "rgba(239,68,68,0.1)",
                border: "1px solid rgba(239,68,68,0.3)",
                color: "#dc2626",
                fontSize: "0.8rem",
                fontWeight: "600",
              }}
            >
              {actionError}
            </div>
          )}

          {filteredTickets.length === 0 ? (
            <div
              style={{
                textAlign: "center",
                padding: "36px 16px",
                color: "var(--text-muted)",
                fontSize: "0.86rem",
              }}
            >
              <div style={{ fontSize: "2rem", marginBottom: "6px" }}>📭</div>
              Tidak ada laporan klarifikasi pada kategori ini.
            </div>
          ) : (
            filteredTickets.map((t) => {
              const jMeta = getTicketTypeMeta(t.jenis);
              const sMeta = getTicketStatusMeta(t.status);
              const isPendingTicket = t.status === "menunggu" || t.status === "diproses";
              const isSelected = Boolean(selectedIds[t.id]);
              const isBusy = submittingId === t.id || (batchSubmitting && isSelected);

              const canApplyRemedial = !t.cellInfo.isBlank;
              const isRemedialDefault =
                canApplyRemedial &&
                t.jenis === "minta_susulan" &&
                t.cellInfo.originalGrade < cfg.kkm;
              const useRemedial =
                useRemedialMap[t.id] !== undefined ? useRemedialMap[t.id] : isRemedialDefault;

              const rawScoreStr = draftScores[t.id] ?? "";
              const parsedScore =
                rawScoreStr !== "" && !isNaN(Number(rawScoreStr)) ? Number(rawScoreStr) : null;
              const validPreviewScore =
                parsedScore !== null && parsedScore >= 0 && parsedScore <= 100
                  ? parsedScore
                  : null;
              const remedialPreview =
                canApplyRemedial && useRemedial && validPreviewScore !== null
                  ? computeRemedialOrPengayaanFinal({
                      nilaiAwal: t.cellInfo.originalGrade,
                      tesInput: validPreviewScore,
                      kkm: cfg.kkm,
                      remedialPolicy: cfg.remedialPolicy,
                      effectiveMaxCap: cfg.effectiveMaxCap,
                    })
                  : null;

              return (
                <div
                  key={t.id}
                  style={{
                    padding: "12px 14px",
                    borderRadius: "10px",
                    border: isSelected
                      ? "1.5px solid var(--primary)"
                      : "1px solid var(--border-color)",
                    backgroundColor: isSelected
                      ? "rgba(59,130,246,0.05)"
                      : "var(--bg-secondary)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      gap: "8px",
                      flexWrap: "wrap",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "flex-start", gap: "8px", minWidth: 0, flex: 1 }}>
                      {canEdit && isPendingTicket && (
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleTicketSelection(t.id)}
                          aria-label={`Pilih tiket ${t.studentName}`}
                          style={{ marginTop: "4px", cursor: "pointer" }}
                        />
                      )}
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: "800", fontSize: "0.92rem", color: "var(--text-primary)" }}>
                          {maskName(t.studentName)}{" "}
                          <span
                            style={{
                              fontSize: "0.72rem",
                              fontFamily: "monospace",
                              fontWeight: "600",
                              color: "var(--text-muted)",
                            }}
                          >
                            ({maskNisn(t.nisn)})
                          </span>
                        </div>
                        <div style={{ fontSize: "0.78rem", color: "var(--primary)", fontWeight: "700", marginTop: "2px" }}>
                          Kolom: {t.kolomNama} • Nilai saat ini: <strong>{t.currentCellVal}</strong>
                          {t.cellInfo.activeRemedial && (
                            <span style={{ color: "#7c3aed", fontWeight: "600", marginLeft: "6px" }}>
                              (Murni: {t.cellInfo.originalGrade})
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                      {t.konteks && (
                        <span
                          style={{
                            fontSize: "0.68rem",
                            fontWeight: "700",
                            padding: "2px 8px",
                            borderRadius: "999px",
                            backgroundColor: "var(--bg-primary)",
                            border: "1px solid var(--border-color)",
                            color: "var(--text-secondary)",
                          }}
                        >
                          📌 {t.konteks}
                        </span>
                      )}
                      <span
                        style={{
                          fontSize: "0.7rem",
                          fontWeight: "700",
                          padding: "2px 8px",
                          borderRadius: "999px",
                          backgroundColor: jMeta.bg,
                          color: jMeta.color,
                        }}
                      >
                        {jMeta.icon} {jMeta.label}
                      </span>
                      <span
                        style={{
                          fontSize: "0.68rem",
                          fontWeight: "700",
                          padding: "2px 8px",
                          borderRadius: "999px",
                          backgroundColor: sMeta.bg,
                          color: sMeta.color,
                          border: `1px solid ${sMeta.border}`,
                        }}
                      >
                        {sMeta.label}
                      </span>
                    </div>
                  </div>

                  <div
                    style={{
                      padding: "8px 10px",
                      borderRadius: "8px",
                      backgroundColor: "var(--bg-primary)",
                      border: "1px solid var(--border-color)",
                      fontSize: "0.8rem",
                      color: "var(--text-primary)",
                      lineHeight: 1.45,
                    }}
                  >
                    &ldquo;{t.alasan}&rdquo;
                  </div>

                  {!canEdit && t.balasanGuru && (
                    <div
                      style={{
                        padding: "7px 10px",
                        borderRadius: "8px",
                        backgroundColor: "var(--bg-primary)",
                        borderLeft: "3px solid var(--primary)",
                        fontSize: "0.78rem",
                        color: "var(--text-secondary)",
                      }}
                    >
                      <strong style={{ color: "var(--primary)" }}>Tanggapan Guru:</strong>{" "}
                      {t.balasanGuru}
                    </div>
                  )}

                  {canEdit && (
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px", paddingTop: "4px" }}>
                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          placeholder={useRemedial && canApplyRemedial ? "Nilai tes (0–100)" : "Nilai baru (opsional)"}
                          value={rawScoreStr}
                          onChange={(e) =>
                            setDraftScores((prev) => ({ ...prev, [t.id]: e.target.value }))
                          }
                          className="form-input"
                          style={{ width: "165px", padding: "6px 10px", fontSize: "0.78rem" }}
                        />
                        <input
                          type="text"
                          placeholder="Balasan singkat untuk siswa..."
                          value={draftReplies[t.id] !== undefined ? draftReplies[t.id] : t.balasanGuru || ""}
                          onChange={(e) =>
                            setDraftReplies((prev) => ({ ...prev, [t.id]: e.target.value }))
                          }
                          maxLength={300}
                          className="form-input"
                          style={{ flex: "1 1 200px", padding: "6px 10px", fontSize: "0.78rem" }}
                        />
                      </div>

                      {canApplyRemedial && (
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                          <label
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "6px",
                              fontSize: "0.73rem",
                              fontWeight: "600",
                              color: "var(--text-secondary)",
                              cursor: "pointer",
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={useRemedial}
                              onChange={(e) =>
                                setUseRemedialMap((prev) => ({
                                  ...prev,
                                  [t.id]: e.target.checked,
                                }))
                              }
                            />
                            <span>
                              Terapkan aturan remedial kelas ({REMEDIAL_POLICY_LABELS[cfg.remedialPolicy] || cfg.remedialPolicy})
                            </span>
                          </label>

                          {remedialPreview && (
                            <span
                              style={{
                                fontSize: "0.72rem",
                                fontWeight: "700",
                                padding: "2px 9px",
                                borderRadius: "999px",
                                backgroundColor: "rgba(124, 58, 237, 0.12)",
                                color: "#7c3aed",
                                border: "1px solid rgba(124, 58, 237, 0.25)",
                              }}
                            >
                              Murni {t.cellInfo.originalGrade} + Tes {validPreviewScore} ➔ Akhir{" "}
                              {remedialPreview.finalVal} ({remedialPreview.status})
                            </span>
                          )}
                        </div>
                      )}

                      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                        {QUICK_REPLIES.map((qr) => (
                          <button
                            key={qr}
                            type="button"
                            onClick={() =>
                              setDraftReplies((prev) => ({ ...prev, [t.id]: qr }))
                            }
                            style={{
                              fontSize: "0.68rem",
                              padding: "2px 8px",
                              borderRadius: "999px",
                              border: "1px solid var(--border-color)",
                              backgroundColor: "var(--bg-primary)",
                              color: "var(--text-secondary)",
                              cursor: "pointer",
                            }}
                          >
                            + {qr}
                          </button>
                        ))}
                      </div>

                      <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end", flexWrap: "wrap" }}>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleResolve(t, "ditolak", false)}
                          className="btn btn-secondary"
                          style={{
                            padding: "5px 10px",
                            fontSize: "0.75rem",
                            color: "#475569",
                            borderColor: "rgba(100,116,139,0.35)",
                          }}
                        >
                          ℹ️ Nilai Sudah Sesuai
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleResolve(t, "diproses", useRemedial)}
                          className="btn btn-secondary"
                          style={{ padding: "5px 10px", fontSize: "0.75rem", color: "#2563eb" }}
                        >
                          ⏳ Tandai Diproses
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleResolve(t, "disetujui", useRemedial)}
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
