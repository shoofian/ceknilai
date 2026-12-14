"use client";

import { useMemo, useState } from "react";

const STATUS_META = [
  { id: "H", label: "H", full: "Hadir", bg: "rgba(16, 185, 129, 0.14)", activeBg: "#10b981", color: "#059669", border: "rgba(16, 185, 129, 0.4)" },
  { id: "S", label: "S", full: "Sakit", bg: "rgba(245, 158, 11, 0.14)", activeBg: "#f59e0b", color: "#b45309", border: "rgba(245, 158, 11, 0.4)" },
  { id: "I", label: "I", full: "Izin", bg: "rgba(59, 130, 246, 0.14)", activeBg: "#3b82f6", color: "#1d4ed8", border: "rgba(59, 130, 246, 0.4)" },
  { id: "A", label: "A", full: "Alpha", bg: "rgba(239, 68, 68, 0.14)", activeBg: "#ef4444", color: "#b91c1c", border: "rgba(239, 68, 68, 0.4)" },
];

export default function DailyPresensiEditor({
  students = [],
  initialEntries = {},
  isSubmitted = false,
  submittedBy = null,
  submittedAt = null,
  saving = false,
  readOnly = false,
  onSave,
}) {
  const [entries, setEntries] = useState(() => ({ ...(initialEntries || {}) }));
  const [searchTerm, setSearchTerm] = useState("");
  const [filterMode, setFilterMode] = useState("all"); // "all" | "absent"
  const [openNoteNisn, setOpenNoteNisn] = useState(null);
  const [dirty, setDirty] = useState(false);

  const summary = useMemo(() => {
    const counts = { H: 0, S: 0, I: 0, A: 0 };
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
      if (filterMode === "absent" && st === "H") return false;
      if (!q) return true;
      return (
        String(s.nama || "").toLowerCase().includes(q) ||
        String(s.nisn || "").toLowerCase().includes(q)
      );
    });
  }, [students, entries, searchTerm, filterMode]);

  const handleSetStatus = (nisn, status) => {
    if (readOnly || saving) return;
    setDirty(true);
    setEntries((prev) => {
      const existing = prev[nisn] || {};
      const nextCatatan = status === "H" ? "" : (existing.catatan || "");
      const next = { ...prev };
      if (status === "H" && !nextCatatan) {
        delete next[nisn];
      } else {
        next[nisn] = { status, catatan: nextCatatan };
      }
      return next;
    });
    if (status !== "H") {
      setOpenNoteNisn(nisn);
    } else if (openNoteNisn === nisn) {
      setOpenNoteNisn(null);
    }
  };

  const handleNoteChange = (nisn, catatan) => {
    if (readOnly || saving) return;
    setDirty(true);
    setEntries((prev) => {
      const existing = prev[nisn] || { status: "H" };
      return {
        ...prev,
        [nisn]: { status: existing.status || "H", catatan },
      };
    });
  };

  const handleSubmit = async () => {
    if (readOnly || saving) return;
    const ok = await onSave?.(entries);
    if (ok !== false) {
      setDirty(false);
    }
  };

  const absentCount = summary.S + summary.I + summary.A;

  return (
    <div className="dpe-root">
      {/* Status & Summary Strip */}
      <div className="dpe-summary-bar">
        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
          <span className="dpe-stat-pill" style={{ backgroundColor: "rgba(16, 185, 129, 0.12)", color: "#059669" }}>
            ✓ Hadir: {summary.H}
          </span>
          <span className="dpe-stat-pill" style={{ backgroundColor: "rgba(245, 158, 11, 0.14)", color: "#b45309" }}>
            S: {summary.S}
          </span>
          <span className="dpe-stat-pill" style={{ backgroundColor: "rgba(59, 130, 246, 0.14)", color: "#1d4ed8" }}>
            I: {summary.I}
          </span>
          <span className="dpe-stat-pill" style={{ backgroundColor: "rgba(239, 68, 68, 0.14)", color: "#b91c1c" }}>
            A: {summary.A}
          </span>
        </div>

        <div style={{ fontSize: "0.74rem", color: "var(--text-secondary)" }}>
          {isSubmitted ? (
            <span style={{ color: "#059669", fontWeight: "700" }}>
              ✓ Tersimpan ({submittedBy || "Perwakilan"}
              {submittedAt
                ? ` • ${new Date(submittedAt).toLocaleTimeString("id-ID", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}`
                : ""}
              )
            </span>
          ) : (
            <span style={{ color: "#d97706", fontWeight: "700" }}>
              ⏳ Belum disimpan — default semua Hadir, tandai yang S/I/A lalu simpan
            </span>
          )}
        </div>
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
        <div style={{ display: "flex", gap: "6px", flexShrink: 0 }}>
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
        </div>
      </div>

      {/* Student Roll Call List */}
      <div className="dpe-list">
        {students.length === 0 ? (
          <div style={{ padding: "32px 16px", textAlign: "center", color: "var(--text-muted)", fontSize: "0.86rem" }}>
            Belum ada data siswa di rombel ini. Pastikan Bank Siswa atau kelas mapel sudah memiliki daftar siswa.
          </div>
        ) : filteredStudents.length === 0 ? (
          <div style={{ padding: "28px 16px", textAlign: "center", color: "var(--text-muted)", fontSize: "0.85rem" }}>
            {filterMode === "absent"
              ? "Semua siswa hadir (0 yang S/I/A)."
              : "Tidak ada siswa yang cocok dengan pencarian."}
          </div>
        ) : (
          filteredStudents.map((s, idx) => {
            const entry = entries[s.nisn] || {};
            const activeStatus = String(entry.status || "H").toUpperCase();
            const hasNote = Boolean(entry.catatan && entry.catatan.trim());
            const showNoteBox = openNoteNisn === s.nisn || (activeStatus !== "H" && hasNote);

            return (
              <div
                key={s.nisn}
                className="dpe-row"
                style={{
                  borderColor:
                    activeStatus !== "H"
                      ? STATUS_META.find((m) => m.id === activeStatus)?.border || "var(--border-color)"
                      : "var(--border-color)",
                  backgroundColor:
                    activeStatus !== "H"
                      ? STATUS_META.find((m) => m.id === activeStatus)?.bg || "var(--bg-secondary)"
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
                    {hasNote && !showNoteBox && (
                      <div style={{ fontSize: "0.74rem", color: "var(--text-secondary)", marginTop: "3px" }}>
                        💬 {entry.catatan}
                      </div>
                    )}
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
                          className="dpe-status-btn"
                          style={{
                            backgroundColor: active ? st.activeBg : "var(--bg-primary)",
                            color: active ? "#ffffff" : "var(--text-secondary)",
                            borderColor: active ? st.activeBg : "var(--border-color)",
                          }}
                        >
                          {st.label}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setOpenNoteNisn(openNoteNisn === s.nisn ? null : s.nisn)}
                      title="Tambah / ubah catatan singkat"
                      aria-label={`Catatan untuk ${s.nama}`}
                      className="dpe-note-toggle"
                      style={{
                        borderColor: hasNote ? "var(--primary)" : "var(--border-color)",
                        color: hasNote ? "var(--primary)" : "var(--text-muted)",
                        backgroundColor: hasNote ? "rgba(59, 130, 246, 0.1)" : "var(--bg-primary)",
                      }}
                    >
                      💬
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
                      placeholder="Keterangan singkat (opsional), mis. Sakit demam, izin lomba..."
                      className="form-input dpe-note-input"
                    />
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Sticky Bottom Save Bar */}
      {!readOnly && students.length > 0 && (
        <div className="dpe-save-bar">
          <div style={{ fontSize: "0.78rem", color: dirty ? "var(--primary)" : "var(--text-secondary)", fontWeight: dirty ? "700" : "500" }}>
            {dirty
              ? "● Perubahan belum disimpan"
              : isSubmitted
                ? "✓ Data absen sudah sah & tersimpan"
                : "Ketuk Simpan untuk mengesahkan absen"}
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={handleSubmit}
            className="btn btn-primary dpe-save-btn"
          >
            {saving ? "⏳ Menyimpan..." : isSubmitted && !dirty ? "✓ Simpan Ulang Absen" : "💾 Simpan Absen"}
          </button>
        </div>
      )}

      <style jsx>{`
        .dpe-root {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .dpe-summary-bar {
          padding: 10px 14px;
          border-radius: 12px;
          border: 1px solid var(--border-color);
          background-color: var(--bg-secondary);
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }
        .dpe-stat-pill {
          font-size: 0.76rem;
          font-weight: 800;
          padding: 4px 10px;
          border-radius: 999px;
          white-space: nowrap;
        }
        .dpe-filter-row {
          display: flex;
          gap: 8px;
          align-items: center;
          flex-wrap: wrap;
        }
        .dpe-search-input {
          flex: 1 1 200px;
          min-height: 42px;
          padding: 8px 12px;
          font-size: 0.88rem;
        }
        .dpe-filter-btn {
          min-height: 40px;
          padding: 6px 12px;
          border-radius: 9px;
          border: 1px solid var(--border-color);
          background-color: var(--bg-primary);
          color: var(--text-secondary);
          font-size: 0.78rem;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
        }
        .dpe-filter-btn.is-active {
          border-color: var(--primary);
          background-color: rgba(59, 130, 246, 0.12);
          color: var(--primary);
        }
        .dpe-list {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .dpe-row {
          padding: 10px 12px;
          border-radius: 12px;
          border: 1px solid var(--border-color);
          display: flex;
          flex-direction: column;
          gap: 8px;
          transition: background-color 0.15s ease, border-color 0.15s ease;
        }
        .dpe-row-main {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          flex-wrap: wrap;
        }
        .dpe-status-group {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-shrink: 0;
        }
        .dpe-status-btn {
          min-width: 40px;
          min-height: 38px;
          padding: 4px 8px;
          border-radius: 9px;
          border: 1.5px solid var(--border-color);
          font-size: 0.82rem;
          font-weight: 800;
          cursor: pointer;
          transition: all 0.12s ease;
        }
        .dpe-note-toggle {
          min-width: 38px;
          min-height: 38px;
          border-radius: 9px;
          border: 1px solid var(--border-color);
          cursor: pointer;
          font-size: 0.86rem;
          display: inline-flex;
          align-items: center;
          justify-content: center;
        }
        .dpe-note-box {
          padding-top: 4px;
        }
        .dpe-note-input {
          width: 100%;
          min-height: 38px;
          padding: 7px 12px;
          font-size: 0.84rem;
        }
        .dpe-save-bar {
          position: sticky;
          bottom: 10px;
          z-index: 20;
          padding: 10px 14px;
          border-radius: 12px;
          border: 1px solid var(--border-color);
          background-color: var(--bg-primary);
          box-shadow: 0 8px 24px rgba(15, 23, 42, 0.14);
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          flex-wrap: wrap;
        }
        .dpe-save-btn {
          min-height: 42px;
          padding: 8px 18px;
          font-size: 0.86rem;
          font-weight: 700;
        }

        @media (max-width: 640px) {
          .dpe-search-input,
          .dpe-note-input {
            font-size: 16px !important;
          }
          .dpe-status-group {
            width: 100%;
            justify-content: space-between;
          }
          .dpe-status-btn {
            flex: 1;
            min-height: 42px;
          }
          .dpe-note-toggle {
            min-width: 42px;
            min-height: 42px;
          }
          .dpe-save-bar {
            flex-direction: column;
            align-items: stretch;
          }
          .dpe-save-btn {
            width: 100%;
            min-height: 46px;
          }
        }
      `}</style>
    </div>
  );
}
