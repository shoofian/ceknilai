"use client";

import { useMemo, useState } from "react";

const STATUS_META = [
  { id: "H", label: "H", full: "Hadir", bg: "rgba(16, 185, 129, 0.14)", activeBg: "#10b981", color: "#059669", border: "rgba(16, 185, 129, 0.4)" },
  { id: "S", label: "S", full: "Sakit", bg: "rgba(245, 158, 11, 0.14)", activeBg: "#f59e0b", color: "#b45309", border: "rgba(245, 158, 11, 0.4)" },
  { id: "I", label: "I", full: "Izin", bg: "rgba(59, 130, 246, 0.14)", activeBg: "#3b82f6", color: "#1d4ed8", border: "rgba(59, 130, 246, 0.4)" },
  { id: "D", label: "D", full: "Dispen", bg: "rgba(139, 92, 246, 0.14)", activeBg: "#8b5cf6", color: "#6d28d9", border: "rgba(139, 92, 246, 0.4)" },
  { id: "A", label: "A", full: "Alpha", bg: "rgba(239, 68, 68, 0.14)", activeBg: "#ef4444", color: "#b91c1c", border: "rgba(239, 68, 68, 0.4)" },
];

const NOTE_PLACEHOLDERS = {
  H: "Tambah catatan (opsional)...",
  S: "Catatan sakit (mis. demam)...",
  I: "Catatan izin (mis. acara keluarga)...",
  D: "Catatan dispen (mis. lomba OSN)...",
  A: "Catatan alpha (opsional)...",
};

export default function DailyPresensiEditor({
  students = [],
  initialEntries = {},
  dateLabel = "",
  isToday = false,
  isSchoolDay = true,
  loadingDate = false,
  showFullLabels = false,
  isSubmitted = false,
  submittedBy = null,
  submittedAt = null,
  saving = false,
  readOnly = false,
  remoteUpdateNotice = null,
  conflictInfo = null,
  onReloadLatest = null,
  onDismissConflict = null,
  onSave,
}) {
  const [entries, setEntries] = useState(() => ({ ...(initialEntries || {}) }));
  const [changedNisns, setChangedNisns] = useState(() => new Set());
  const [searchTerm, setSearchTerm] = useState("");
  const [filterMode, setFilterMode] = useState("all"); // "all" | "absent" | "dispen"
  const [openNoteNisn, setOpenNoteNisn] = useState(null);
  const [lastUndo, setLastUndo] = useState(null);

  const dirty = changedNisns.size > 0;

  const studentNameByNisn = useMemo(
    () => new Map(students.map((s) => [String(s.nisn), s.nama])),
    [students]
  );

  const summary = useMemo(() => {
    const counts = { H: 0, S: 0, I: 0, D: 0, A: 0 };
    students.forEach((s) => {
      const st = String(entries[s.nisn]?.status || "H").toUpperCase();
      if (counts[st] !== undefined) counts[st] += 1;
      else counts.H += 1;
    });
    return counts;
  }, [students, entries]);

  const filteredStudents = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return students.filter((s) => {
      const st = String(entries[s.nisn]?.status || "H").toUpperCase();
      if (filterMode === "absent" && (st === "H" || st === "D")) return false;
      if (filterMode === "dispen" && st !== "D") return false;
      if (!q) return true;
      return (
        String(s.nama || "").toLowerCase().includes(q) ||
        String(s.nisn || "").toLowerCase().includes(q)
      );
    });
  }, [students, entries, searchTerm, filterMode]);

  const markDirtyNisn = (nisn) => {
    setChangedNisns((prev) => {
      if (prev.has(nisn)) return prev;
      const next = new Set(prev);
      next.add(nisn);
      return next;
    });
  };

  const handleSetStatus = (nisn, status) => {
    if (readOnly || saving) return;
    const prevEntry = entries[nisn] ? { ...entries[nisn] } : null;
    const prevStatus = String(prevEntry?.status || "H").toUpperCase();
    if (prevStatus === status) return;

    setLastUndo({
      nisn,
      nama: studentNameByNisn.get(String(nisn)) || "Siswa",
      prevEntry,
      nextStatus: status,
      wasAlreadyDirty: changedNisns.has(nisn),
    });

    markDirtyNisn(nisn);
    setEntries((prev) => {
      const existing = prev[nisn] || {};
      const nextCatatan = status === "H" ? "" : (existing.catatan || "");
      const next = { ...prev };
      if (status === "H" && !nextCatatan) {
        delete next[nisn];
      } else {
        next[nisn] = { ...existing, status, catatan: nextCatatan };
      }
      return next;
    });

    if (status !== "H") {
      setOpenNoteNisn(nisn);
    } else if (openNoteNisn === nisn) {
      setOpenNoteNisn(null);
    }
  };

  const handleUndo = () => {
    if (!lastUndo || readOnly || saving) return;
    const { nisn, prevEntry, wasAlreadyDirty } = lastUndo;
    setEntries((prev) => {
      const next = { ...prev };
      if (prevEntry) next[nisn] = prevEntry;
      else delete next[nisn];
      return next;
    });
    if (!wasAlreadyDirty) {
      setChangedNisns((prev) => {
        const next = new Set(prev);
        next.delete(nisn);
        return next;
      });
    }
    setOpenNoteNisn(null);
    setLastUndo(null);
  };

  const handleNoteChange = (nisn, catatan) => {
    if (readOnly || saving) return;
    markDirtyNisn(nisn);
    setEntries((prev) => {
      const existing = prev[nisn] || { status: "H" };
      return {
        ...prev,
        [nisn]: { ...existing, status: existing.status || "H", catatan },
      };
    });
  };

  const handleResetUnsaved = () => {
    if (readOnly || saving || !dirty) return;
    setEntries({ ...(initialEntries || {}) });
    setChangedNisns(new Set());
    setLastUndo(null);
    setOpenNoteNisn(null);
  };

  const handleSubmit = async (forceOverwrite = false) => {
    if (readOnly || saving) return;
    const ok = await onSave?.(entries, {
      changedNisns: Array.from(changedNisns),
      forceOverwrite,
    });
    if (ok !== false) {
      setChangedNisns(new Set());
      setLastUndo(null);
    }
  };

  const absentCount = summary.S + summary.I + summary.A;

  return (
    <div className="dpe-root">
      {/* Awareness Banner when another role updates concurrently */}
      {remoteUpdateNotice && (
        <div className="dpe-awareness-banner" role="status">
          <span>
            🔔 Data baru diperbarui oleh <strong>{remoteUpdateNotice.submittedBy || "pengisi lain"}</strong>
            {remoteUpdateNotice.submittedAt
              ? ` (${new Date(remoteUpdateNotice.submittedAt).toLocaleTimeString("id-ID", {
                  hour: "2-digit",
                  minute: "2-digit",
                })})`
              : ""}
            .
          </span>
          {onReloadLatest && (
            <button type="button" onClick={onReloadLatest} className="dpe-inline-action">
              Muat Terbaru
            </button>
          )}
        </div>
      )}

      {/* Active Day & Save Status Banner (always visible immediately on mobile & desktop) */}
      {(dateLabel || isSubmitted || !isSchoolDay) && (
        <div
          className={`dpe-context-banner ${
            isSubmitted ? "is-saved" : !isSchoolDay ? "is-holiday" : "is-pending"
          }`}
          role="status"
          aria-live="polite"
        >
          <div className="dpe-context-top">
            <div className="dpe-context-date">
              <span>📅 {dateLabel || "Presensi Harian"}</span>
              {isToday && <span className="dpe-day-badge is-today">Hari Ini</span>}
              {!isToday && dateLabel && !isSchoolDay && (
                <span className="dpe-day-badge is-holiday">Hari Libur</span>
              )}
            </div>
            {loadingDate && (
              <span className="dpe-loading-chip">⏳ Memuat data...</span>
            )}
          </div>
          <div className="dpe-context-status">
            {isSubmitted ? (
              <span style={{ color: "#059669", fontWeight: "700" }}>
                ✓ Terakhir disimpan: <strong>{submittedBy || "Perwakilan"}</strong>
                {submittedAt
                  ? ` • pukul ${new Date(submittedAt).toLocaleTimeString("id-ID", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}`
                  : ""}
              </span>
            ) : !isSchoolDay ? (
              <span style={{ color: "var(--text-secondary)", fontWeight: "600" }}>
                ⚪ Bukan hari aktif sekolah — pengisian opsional
              </span>
            ) : (
              <span style={{ color: "#b45309", fontWeight: "700" }}>
                ⚠️ Belum disimpan — default Hadir, tandai S/I/D/A lalu ketuk Simpan
              </span>
            )}
          </div>
        </div>
      )}

      {/* Status & Summary Strip */}
      <div className="dpe-summary-bar">
        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
          <span className="dpe-stat-pill" title="Hadir" style={{ backgroundColor: "rgba(16, 185, 129, 0.12)", color: "#059669" }}>
            ✓ Hadir: {loadingDate ? "…" : summary.H}
          </span>
          <span className="dpe-stat-pill" title="Sakit" style={{ backgroundColor: "rgba(245, 158, 11, 0.14)", color: "#b45309" }}>
            S: {loadingDate ? "…" : summary.S}
          </span>
          <span className="dpe-stat-pill" title="Izin" style={{ backgroundColor: "rgba(59, 130, 246, 0.14)", color: "#1d4ed8" }}>
            I: {loadingDate ? "…" : summary.I}
          </span>
          <span className="dpe-stat-pill" title="Dispen" style={{ backgroundColor: "rgba(139, 92, 246, 0.14)", color: "#6d28d9" }}>
            D: {loadingDate ? "…" : summary.D}
          </span>
          <span className="dpe-stat-pill" title="Alpha" style={{ backgroundColor: "rgba(239, 68, 68, 0.14)", color: "#b91c1c" }}>
            A: {loadingDate ? "…" : summary.A}
          </span>
        </div>

        {!dateLabel && (
          <div style={{ fontSize: "0.74rem", color: "var(--text-secondary)" }}>
            {isSubmitted ? (
              <span style={{ color: "#059669", fontWeight: "700" }}>
                ✓ Terakhir disimpan: {submittedBy || "Perwakilan"}
                {submittedAt
                  ? ` • ${new Date(submittedAt).toLocaleTimeString("id-ID", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}`
                  : ""}
              </span>
            ) : (
              <span style={{ color: "#d97706", fontWeight: "700" }}>
                ⏳ Belum disimpan — default Hadir, tandai S/I/D/A lalu simpan
              </span>
            )}
          </div>
        )}
      </div>

      {/* Search & Filter */}
      <div className="dpe-filter-row">
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="🔍 Cari nama siswa..."
          className="form-input dpe-search-input"
        />
        <div className="dpe-filter-pills">
          <button
            type="button"
            onClick={() => setFilterMode("all")}
            className={`dpe-filter-btn ${filterMode === "all" ? "is-active" : ""}`}
          >
            Semua ({students.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode("absent")}
            className={`dpe-filter-btn ${filterMode === "absent" ? "is-active" : ""}`}
          >
            Tidak Hadir ({absentCount})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode("dispen")}
            className={`dpe-filter-btn ${filterMode === "dispen" ? "is-active is-dispen" : ""}`}
          >
            Dispen ({summary.D})
          </button>
        </div>
      </div>

      {/* Student Roll Call List */}
      <div className="dpe-list">
        {loadingDate ? (
          Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="dpe-skeleton-row" aria-hidden="true">
              <div className="dpe-skeleton-line" style={{ width: "55%" }} />
              <div className="dpe-skeleton-pills" />
            </div>
          ))
        ) : students.length === 0 ? (
          <div style={{ padding: "32px 16px", textAlign: "center", color: "var(--text-muted)", fontSize: "0.86rem" }}>
            Belum ada data siswa di rombel ini. Pastikan Bank Siswa atau kelas mapel sudah memiliki daftar siswa.
          </div>
        ) : filteredStudents.length === 0 ? (
          <div style={{ padding: "28px 16px", textAlign: "center", color: "var(--text-muted)", fontSize: "0.85rem" }}>
            {filterMode === "absent"
              ? "Tidak ada siswa yang Sakit / Izin / Alpha."
              : filterMode === "dispen"
                ? "Tidak ada siswa yang berstatus Dispen."
                : "Tidak ada siswa yang cocok dengan pencarian."}
          </div>
        ) : (
          filteredStudents.map((s, idx) => {
            const entry = entries[s.nisn] || {};
            const activeStatus = String(entry.status || "H").toUpperCase();
            const hasNote = Boolean(entry.catatan && entry.catatan.trim());
            const showNoteBox = openNoteNisn === s.nisn;
            const activeMeta = STATUS_META.find((m) => m.id === activeStatus);

            return (
              <div
                key={s.nisn}
                className="dpe-row"
                style={{
                  borderColor:
                    activeStatus !== "H"
                      ? activeMeta?.border || "var(--border-color)"
                      : "var(--border-color)",
                  backgroundColor:
                    activeStatus !== "H"
                      ? activeMeta?.bg || "var(--bg-secondary)"
                      : "var(--bg-secondary)",
                }}
              >
                <div className="dpe-row-main">
                  <div style={{ minWidth: 0, flex: "1 1 180px" }}>
                    <div style={{ fontSize: "0.9rem", fontWeight: "700", color: "var(--text-primary)", wordBreak: "break-word", lineHeight: 1.3 }}>
                      <span style={{ color: "var(--text-muted)", fontWeight: "600", marginRight: "6px", fontSize: "0.78rem" }}>
                        {idx + 1}.
                      </span>
                      {s.nama}
                    </div>
                    {(hasNote && !showNoteBox) || (activeStatus !== "H" && entry.updatedBy) ? (
                      <div className="dpe-row-meta">
                        {hasNote && !showNoteBox && <span>💬 {entry.catatan}</span>}
                        {activeStatus !== "H" && entry.updatedBy && (
                          <span className="dpe-row-actor">• oleh {entry.updatedBy}</span>
                        )}
                      </div>
                    ) : null}
                  </div>

                  <div className="dpe-status-group" role="group" aria-label={`Status kehadiran ${s.nama}`}>
                    {STATUS_META.map((st) => {
                      const active = activeStatus === st.id;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          disabled={readOnly || saving}
                          onClick={() => handleSetStatus(s.nisn, st.id)}
                          aria-pressed={active}
                          title={st.full}
                          className={`dpe-status-btn ${showFullLabels ? "has-desktop-label" : ""}`}
                          style={{
                            backgroundColor: active ? st.activeBg : "var(--bg-primary)",
                            color: active ? "#ffffff" : "var(--text-secondary)",
                            borderColor: active ? st.activeBg : "var(--border-color)",
                          }}
                        >
                          <span className="dpe-btn-short">{st.label}</span>
                          {showFullLabels && (
                            <span className="dpe-btn-full">{st.full}</span>
                          )}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setOpenNoteNisn(openNoteNisn === s.nisn ? null : s.nisn)}
                      title="Tambah / ubah catatan singkat"
                      aria-label={`Catatan untuk ${s.nama}`}
                      aria-expanded={showNoteBox}
                      className={`dpe-note-toggle ${showFullLabels ? "has-desktop-label" : ""}`}
                      style={{
                        borderColor: hasNote || showNoteBox ? "var(--primary)" : "var(--border-color)",
                        color: hasNote || showNoteBox ? "var(--primary)" : "var(--text-secondary)",
                        backgroundColor: hasNote || showNoteBox ? "rgba(59, 130, 246, 0.1)" : "var(--bg-primary)",
                      }}
                    >
                      <span>💬</span>
                      {showFullLabels && <span className="dpe-btn-full">Catatan</span>}
                    </button>
                  </div>
                </div>

                {showNoteBox && (
                  <div className="dpe-note-box">
                    <input
                      type="text"
                      maxLength={160}
                      disabled={readOnly || saving}
                      value={entry.catatan || ""}
                      onChange={(e) => handleNoteChange(s.nisn, e.target.value)}
                      placeholder={NOTE_PLACEHOLDERS[activeStatus] || NOTE_PLACEHOLDERS.H}
                      className="form-input dpe-note-input"
                    />
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Conflict Resolution Banner when two roles edited the same student */}
      {conflictInfo?.conflicts?.length > 0 && (
        <div className="dpe-conflict-box" role="alert">
          <div style={{ fontWeight: "800", fontSize: "0.82rem", color: "#b91c1c" }}>
            ⚠️ Perubahan Bersamaan Terdeteksi
          </div>
          <div style={{ fontSize: "0.76rem", color: "var(--text-primary)", lineHeight: 1.45 }}>
            {conflictInfo.conflicts.map((c) => (
              <div key={c.nisn}>
                • <strong>{studentNameByNisn.get(String(c.nisn)) || c.nisn}</strong> baru saja diubah menjadi{" "}
                <strong>{c.existingStatus}</strong> oleh {c.existingBy || "pengisi lain"} (pilihan Anda:{" "}
                <strong>{c.incomingStatus}</strong>).
              </div>
            ))}
          </div>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "4px" }}>
            {onReloadLatest && (
              <button type="button" onClick={onReloadLatest} className="btn btn-secondary" style={{ fontSize: "0.76rem", padding: "6px 12px" }}>
                Muat Data Terbaru
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSubmit(true)}
              className="btn btn-primary"
              style={{ fontSize: "0.76rem", padding: "6px 12px", backgroundColor: "#dc2626", borderColor: "#dc2626" }}
            >
              Tetap Simpan Pilihan Saya
            </button>
            {onDismissConflict && (
              <button type="button" onClick={onDismissConflict} className="btn btn-secondary" style={{ fontSize: "0.76rem", padding: "6px 10px" }}>
                Tutup
              </button>
            )}
          </div>
        </div>
      )}

      {/* Quick Undo Bar to prevent accidental tap-while-scrolling errors */}
      {lastUndo && !readOnly && (
        <div className="dpe-undo-bar" role="status">
          <span style={{ fontSize: "0.76rem", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            <strong>{lastUndo.nama}</strong> → <strong>{lastUndo.nextStatus}</strong>
          </span>
          <button type="button" onClick={handleUndo} className="dpe-undo-btn">
            Urungkan
          </button>
        </div>
      )}

      {/* Sticky Bottom Save Bar */}
      {!readOnly && !loadingDate && students.length > 0 && (
        <div className="dpe-save-bar">
          <div style={{ fontSize: "0.8rem", color: dirty ? "var(--primary)" : "var(--text-secondary)", fontWeight: dirty ? "700" : "500" }}>
            {dirty
              ? `● ${changedNisns.size} siswa diubah (belum disimpan)`
              : isSubmitted
                ? "✓ Data absen sudah sah & tersimpan"
                : "Ketuk Simpan untuk mengesahkan absen"}
          </div>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
            {dirty && (
              <button
                type="button"
                disabled={saving}
                onClick={handleResetUnsaved}
                className="btn btn-secondary"
                style={{ minHeight: "42px", padding: "8px 12px", fontSize: "0.8rem", fontWeight: "700" }}
                title="Batalkan semua perubahan yang belum disimpan"
              >
                ↩️ Batal Ubah
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSubmit(false)}
              className="btn btn-primary dpe-save-btn"
            >
              {saving ? "⏳ Menyimpan..." : isSubmitted && !dirty ? "✓ Simpan Ulang Absen" : "💾 Simpan Absen"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
