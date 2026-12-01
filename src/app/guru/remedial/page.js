"use client";

import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import Link from "next/link";
import { useConfirm } from "@/components/ConfirmProvider";
import {
  REMEDIAL_POLICY_LABELS,
  getRemedialConfig,
  getCellOriginalGrade,
  computeRemedialOrPengayaanFinal,
  buildRemedialCellPayload,
} from "@/lib/remedial";
import { isTemporaryNisn } from "@/lib/studentIdentity";

function flattenAssessmentColumns(kolomNilai = []) {
  const cols = [];
  (kolomNilai || []).forEach((col) => {
    if (col.isPresensi) return;
    if (col.isGroup && Array.isArray(col.subKolom) && col.subKolom.length > 0) {
      col.subKolom.forEach((sub) => {
        cols.push({
          id: sub.id,
          nama: sub.nama,
          parentNama: col.nama,
          fullName: `${col.nama} — ${sub.nama}`,
          bobot: col.bobot,
          subBobot: sub.bobot,
          hitungMetode: col.hitungMetode || "rata-rata",
          isGroupSub: true,
        });
      });
    } else {
      cols.push({
        id: col.id,
        nama: col.nama,
        parentNama: null,
        fullName: col.nama,
        bobot: col.bobot,
        subBobot: null,
        hitungMetode: null,
        isGroupSub: false,
      });
    }
  });
  return cols;
}

const inFlightRemedialSaves = new Set();

export default function PoskoRemedialLintasKelas() {
  const { alertAsync } = useConfirm();
  const searchInputRef = useRef(null);

  const [loading, setLoading] = useState(true);
  const [classes, setClasses] = useState([]);
  const [isLocked, setIsLocked] = useState(false);

  // Filters & search
  const [searchQuery, setSearchQuery] = useState("");
  const [filterMapel, setFilterMapel] = useState("Semua");
  const [filterSemester, setFilterSemester] = useState("Semua");
  const [filterTingkatan, setFilterTingkatan] = useState("Semua");

  // Selection & editing states
  const [selectedTarget, setSelectedTarget] = useState(null); // { kelasId, nisn }
  const [onlyIssueComponents, setOnlyIssueComponents] = useState(false);
  const [draftInputs, setDraftInputs] = useState({}); // { [`${kelasId}|${nisn}|${colId}`]: string }
  const [saveStates, setSaveStates] = useState({}); // { [`${kelasId}|${nisn}|${colId}`]: 'saving' | 'saved' | 'error' }
  const [recentHistory, setRecentHistory] = useState([]);

  useEffect(() => {
    let active = true;
    const loadInitial = async () => {
      try {
        const [sessionRes, kelasRes] = await Promise.all([
          fetch("/api/auth/session"),
          fetch("/api/kelas"),
        ]);

        if (active && sessionRes.ok) {
          const sData = await sessionRes.json();
          if (sData?.loggedIn && sData.user) {
            setIsLocked(Boolean(sData.user.is_locked));
          }
        }

        if (active && kelasRes.ok) {
          const kData = await kelasRes.json();
          const activeOnly = Array.isArray(kData) ? kData.filter((k) => !k.archived) : [];
          setClasses(activeOnly);
        }
      } catch (err) {
        console.error("Gagal memuat data posko remedial:", err);
      } finally {
        if (active) setLoading(false);
      }
    };
    loadInitial();
    return () => {
      active = false;
    };
  }, []);

  // Shortcut Ctrl+K atau "/" untuk fokus ke kotak pencarian
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }
      if (e.key === "/") {
        const tag = e.target?.tagName?.toLowerCase();
        if (tag !== "input" && tag !== "textarea" && tag !== "select" && !e.target?.isContentEditable) {
          e.preventDefault();
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Derived filter options
  const mapelOptions = useMemo(() => {
    const set = new Set(classes.map((c) => c.mataPelajaran || "Informatika").filter(Boolean));
    return ["Semua", ...Array.from(set).sort()];
  }, [classes]);

  const semesterOptions = useMemo(() => {
    const set = new Set(classes.map((c) => c.semester || "Ganjil").filter(Boolean));
    return ["Semua", ...Array.from(set).sort()];
  }, [classes]);

  const tingkatanOptions = useMemo(() => {
    const set = new Set(classes.map((c) => c.tingkatan).filter(Boolean).map(String));
    return ["Semua", ...Array.from(set).sort((a, b) => Number(a) - Number(b) || a.localeCompare(b))];
  }, [classes]);

  // Flatten student-class index across all active filtered classes
  const indexedEntries = useMemo(() => {
    const list = [];
    classes.forEach((cls) => {
      const mapel = cls.mataPelajaran || "Informatika";
      const sem = cls.semester || "Ganjil";
      const tingkat = cls.tingkatan ? String(cls.tingkatan) : "";

      if (filterMapel !== "Semua" && mapel !== filterMapel) return;
      if (filterSemester !== "Semua" && sem !== filterSemester) return;
      if (filterTingkatan !== "Semua" && tingkat !== filterTingkatan) return;

      const assessmentCols = flattenAssessmentColumns(cls.kolomNilai);
      const { kkm } = getRemedialConfig(cls.skemaPenilaian);

      (cls.siswa || []).forEach((student) => {
        let belowKkmCount = 0;
        let blankCount = 0;
        let remedialDoneCount = 0;

        assessmentCols.forEach((col) => {
          const { originalGrade, currentGrade, isBlank, activeRemedial } = getCellOriginalGrade(student, col.id);
          if (isBlank) {
            blankCount++;
          } else {
            const activeScore = currentGrade !== null ? currentGrade : originalGrade;
            if (activeScore < kkm) {
              belowKkmCount++;
            }
            if (activeRemedial) {
              remedialDoneCount++;
            }
          }
        });

        list.push({
          key: `${cls.id}|${student.nisn}`,
          kelasId: cls.id,
          namaKelas: cls.nama,
          mataPelajaran: mapel,
          semester: sem,
          tahunAjaran: cls.tahunAjaran,
          tingkatan: tingkat,
          kkm,
          assessmentCount: assessmentCols.length,
          belowKkmCount,
          blankCount,
          remedialDoneCount,
          student,
          cls,
        });
      });
    });

    return list;
  }, [classes, filterMapel, filterSemester, filterTingkatan]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const terms = q.split(/\s+/).filter(Boolean);

    const matched = terms.length === 0
      ? indexedEntries.filter((e) => e.belowKkmCount > 0 || e.blankCount > 0)
      : indexedEntries.filter((e) => {
          const haystack = `${e.student.nama || ""} ${e.student.nisn || ""} ${e.namaKelas || ""} ${e.mataPelajaran || ""}`.toLowerCase();
          return terms.every((t) => haystack.includes(t));
        });

    return [...matched].sort((a, b) => {
      if (terms.length > 0) {
        // Prioritaskan kecocokan awal nama atau NISN persis
        const aName = (a.student.nama || "").toLowerCase();
        const bName = (b.student.nama || "").toLowerCase();
        const aStarts = aName.startsWith(q) || String(a.student.nisn || "").toLowerCase() === q;
        const bStarts = bName.startsWith(q) || String(b.student.nisn || "").toLowerCase() === q;
        if (aStarts !== bStarts) return aStarts ? -1 : 1;
      }
      // Siswa yang punya kendala (< KKM) lebih atas saat mode default
      const issueDiff = (b.belowKkmCount + b.blankCount) - (a.belowKkmCount + a.blankCount);
      if (terms.length === 0 && issueDiff !== 0) return issueDiff;
      const cmpName = (a.student.nama || "").localeCompare(b.student.nama || "", "id");
      if (cmpName !== 0) return cmpName;
      return (a.namaKelas || "").localeCompare(b.namaKelas || "", "id");
    });
  }, [indexedEntries, searchQuery]);

  const totalNeedRemedialCount = useMemo(
    () => indexedEntries.filter((e) => e.belowKkmCount > 0).length,
    [indexedEntries]
  );

  // Selected class & student object (live synced with `classes` state)
  const selectedEntry = useMemo(() => {
    if (!selectedTarget) return null;
    const cls = classes.find((c) => c.id === selectedTarget.kelasId);
    if (!cls) return null;
    const student = (cls.siswa || []).find((s) => s.nisn === selectedTarget.nisn);
    if (!student) return null;
    return { cls, student };
  }, [classes, selectedTarget]);

  const selectedCols = useMemo(() => {
    if (!selectedEntry) return [];
    const { cls, student } = selectedEntry;
    const cols = flattenAssessmentColumns(cls.kolomNilai);
    const cfg = getRemedialConfig(cls.skemaPenilaian);

    const mapped = cols.map((col) => {
      const info = getCellOriginalGrade(student, col.id);
      const effectiveVal = info.currentGrade !== null ? info.currentGrade : info.originalGrade;
      const isBelowKkm = !info.isBlank && effectiveVal < cfg.kkm;
      const isInitialBelowKkm = !info.isBlank && info.originalGrade < cfg.kkm;
      return {
        ...col,
        ...info,
        effectiveVal,
        isBelowKkm,
        isInitialBelowKkm,
      };
    });

    // Sort: masih < KKM dulu, lalu kosong, lalu tuntas
    const sorted = [...mapped].sort((a, b) => {
      const rank = (x) => (x.isBelowKkm ? 0 : x.isBlank ? 1 : x.isInitialBelowKkm ? 2 : 3);
      return rank(a) - rank(b);
    });

    return onlyIssueComponents ? sorted.filter((c) => c.isBelowKkm || c.isBlank || c.isInitialBelowKkm) : sorted;
  }, [selectedEntry, onlyIssueComponents]);

  const selectStudent = useCallback((entry) => {
    setSelectedTarget({ kelasId: entry.kelasId, nisn: entry.student.nisn });
  }, []);

  const clearSelectionAndFocusSearch = useCallback(() => {
    setSelectedTarget(null);
    setSearchQuery("");
    setTimeout(() => {
      searchInputRef.current?.focus();
    }, 30);
  }, []);

  const handleDraftChange = (compositeKey, val) => {
    if (val === "") {
      setDraftInputs((prev) => ({ ...prev, [compositeKey]: "" }));
      return;
    }
    const clean = val.replace(/[^0-9]/g, "").slice(0, 3);
    if (clean !== "" && Number(clean) > 100) {
      setDraftInputs((prev) => ({ ...prev, [compositeKey]: "100" }));
      return;
    }
    setDraftInputs((prev) => ({ ...prev, [compositeKey]: clean }));
  };

  const handleSaveComponent = async (cls, student, col, rawInputValue) => {
    if (isLocked) {
      await alertAsync("Akun Anda sedang dikunci (Read-Only). Perubahan tidak dapat disimpan.");
      return;
    }
    const compositeKey = `${cls.id}|${student.nisn}|${col.id}`;
    if (inFlightRemedialSaves.has(compositeKey)) return;
    const trimmed = String(rawInputValue ?? "").trim();

    const { originalGrade, isBlank, activeRemedial } = getCellOriginalGrade(student, col.id);

    let nilaiPatch = null;
    let statusSummary = "";

    if (isBlank) {
      if (trimmed === "") return;
      const numVal = Number(trimmed);
      if (isNaN(numVal) || numVal < 0 || numVal > 100) {
        await alertAsync("Nilai harus berada di rentang 0 sampai 100.");
        return;
      }
      nilaiPatch = { [col.id]: numVal };
      statusSummary = `Nilai awal diisi: ${numVal}`;
    } else {
      if (trimmed === "") {
        if (!activeRemedial) return;
        nilaiPatch = {
          [col.id]: originalGrade,
          [`${col.id}_remedial`]: null,
        };
        statusSummary = `Direset ke murni (${originalGrade})`;
      } else {
        const numTes = Number(trimmed);
        if (isNaN(numTes) || numTes < 0 || numTes > 100) {
          await alertAsync("Nilai tes perbaikan harus berada di rentang 0 sampai 100.");
          return;
        }
        // Skip PATCH if unchanged from currently stored activeRemedial.nilaiTes
        if (activeRemedial && Number(activeRemedial.nilaiTes) === numTes) {
          setSaveStates((prev) => ({ ...prev, [compositeKey]: "saved" }));
          return;
        }
        nilaiPatch = buildRemedialCellPayload({
          student,
          colId: col.id,
          tesInput: numTes,
          skemaPenilaian: cls.skemaPenilaian,
        });
        if (!nilaiPatch) return;
        const remMeta = nilaiPatch[`${col.id}_remedial`];
        statusSummary = remMeta
          ? `${remMeta.status === "PENGAYAAN" ? "Pengayaan" : "Remedial"}: ${remMeta.nilaiAwal} → ${remMeta.nilaiAkhir} (Tes ${remMeta.nilaiTes})`
          : `Diperbarui: ${nilaiPatch[col.id]}`;
      }
    }

    inFlightRemedialSaves.add(compositeKey);
    setSaveStates((prev) => ({ ...prev, [compositeKey]: "saving" }));
    try {
      const res = await fetch(`/api/kelas/${cls.id}/siswa/${encodeURIComponent(student.nisn)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nilai: nilaiPatch }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Gagal menyimpan nilai perbaikan.");
      }

      // Update local classes state optimistically & cleanly
      setClasses((prev) =>
        prev.map((c) => {
          if (c.id !== cls.id) return c;
          return {
            ...c,
            siswa: (c.siswa || []).map((s) => {
              if (s.nisn !== student.nisn) return s;
              const nextNilai = { ...(s.nilai || {}) };
              Object.keys(nilaiPatch).forEach((k) => {
                if (nilaiPatch[k] === null) {
                  delete nextNilai[k];
                } else {
                  nextNilai[k] = nilaiPatch[k];
                }
              });
              return { ...s, nilai: nextNilai };
            }),
          };
        })
      );

      // Clear draft so it reads directly from live synced state
      setDraftInputs((prev) => {
        const next = { ...prev };
        delete next[compositeKey];
        return next;
      });
      setSaveStates((prev) => ({ ...prev, [compositeKey]: "saved" }));

      setRecentHistory((prev) => {
        const filtered = prev.filter(
          (item) => !(item.kelasId === cls.id && item.nisn === student.nisn && item.colId === col.id)
        );
        return [
          {
            kelasId: cls.id,
            nisn: student.nisn,
            nama: student.nama,
            namaKelas: cls.nama,
            mataPelajaran: cls.mataPelajaran || "Informatika",
            colId: col.id,
            colName: col.fullName,
            statusText: statusSummary,
            time: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
          },
          ...filtered,
        ].slice(0, 12);
      });
    } catch (err) {
      console.error(err);
      setSaveStates((prev) => ({ ...prev, [compositeKey]: "error" }));
      await alertAsync(err.message || "Gagal menyimpan nilai perbaikan.");
    } finally {
      inFlightRemedialSaves.delete(compositeKey);
    }
  };

  if (loading) {
    return (
      <div style={{ flex: 1, display: "flex", minHeight: "60vh", alignItems: "center", justifyContent: "center" }}>
        <span
          className="spinner"
          style={{
            width: "32px",
            height: "32px",
            border: "3px solid var(--primary)",
            borderTopColor: "transparent",
            borderRadius: "50%",
            display: "inline-block",
            animation: "spin 0.8s linear infinite",
          }}
        />
      </div>
    );
  }

  return (
    <div className="animate-fade-in" style={{ display: "flex", flexDirection: "column", gap: "20px", paddingBottom: "40px" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px" }}>
        <div className="page-title-section" style={{ marginBottom: 0 }}>
          <h1 className="page-title" style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            <span>✨ Posko Input Perbaikan Lintas Kelas</span>
          </h1>
          <p className="page-subtitle">
            Cari nama atau NISN siswa dari kelas mana saja, lalu langsung input nilai remedial atau pengayaan tanpa berpindah-pindah kelas.
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <span
            style={{
              padding: "6px 12px",
              borderRadius: "999px",
              fontSize: "0.78rem",
              fontWeight: "700",
              backgroundColor: "var(--bg-secondary)",
              border: "1px solid var(--border-color)",
              color: "var(--text-secondary)",
            }}
          >
            📚 {classes.length} Kelas Aktif
          </span>
          <span
            style={{
              padding: "6px 12px",
              borderRadius: "999px",
              fontSize: "0.78rem",
              fontWeight: "700",
              backgroundColor: totalNeedRemedialCount > 0 ? "rgba(239, 68, 68, 0.1)" : "rgba(16, 185, 129, 0.1)",
              border: totalNeedRemedialCount > 0 ? "1px solid rgba(239, 68, 68, 0.25)" : "1px solid rgba(16, 185, 129, 0.25)",
              color: totalNeedRemedialCount > 0 ? "#ef4444" : "#10b981",
            }}
          >
            {totalNeedRemedialCount > 0
              ? `⚠️ ${totalNeedRemedialCount} Siswa punya nilai < KKM`
              : "✅ Semua Siswa Tuntas"}
          </span>
        </div>
      </div>

      {/* Global Search & Filter Bar */}
      <div className="glass-card" style={{ padding: "16px", display: "flex", flexDirection: "column", gap: "12px" }}>
        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
          <div style={{ position: "relative", flex: "1 1 280px", minWidth: 0 }}>
            <span style={{ position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)", fontSize: "1rem", opacity: 0.7, pointerEvents: "none" }}>
              🔍
            </span>
            <input
              ref={searchInputRef}
              type="text"
              autoFocus
              className="form-input"
              placeholder="Ketik nama siswa, NISN, atau nama kelas (Tekan Enter untuk pilih teratas, '/' untuk fokus)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && searchResults.length > 0) {
                  e.preventDefault();
                  selectStudent(searchResults[0]);
                }
              }}
              style={{ paddingLeft: "38px", paddingRight: searchQuery ? "36px" : "12px", fontSize: "0.92rem", fontWeight: "600" }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  searchInputRef.current?.focus();
                }}
                style={{
                  position: "absolute",
                  right: "8px",
                  top: "50%",
                  transform: "translateY(-50%)",
                  background: "none",
                  border: "none",
                  color: "var(--text-muted)",
                  cursor: "pointer",
                  fontSize: "0.95rem",
                  padding: "4px",
                }}
                title="Bersihkan pencarian"
              >
                ✕
              </button>
            )}
          </div>

          {selectedEntry && (
            <button
              type="button"
              onClick={clearSelectionAndFocusSearch}
              className="btn btn-secondary"
              style={{ padding: "9px 14px", fontSize: "0.82rem", fontWeight: "700", whiteSpace: "nowrap" }}
            >
              🔄 Cari Siswa Lain (Ctrl+K)
            </button>
          )}
        </div>

        {/* Optional Quick Filters */}
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
          <span style={{ fontSize: "0.75rem", fontWeight: "700", color: "var(--text-muted)" }}>Filter Kelas:</span>
          <select
            className="form-input"
            value={filterTingkatan}
            onChange={(e) => setFilterTingkatan(e.target.value)}
            style={{ width: "auto", minWidth: "120px", padding: "5px 10px", fontSize: "0.8rem" }}
            aria-label="Filter Tingkatan"
          >
            {tingkatanOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt === "Semua" ? "Semua Tingkatan" : `Kelas ${opt}`}
              </option>
            ))}
          </select>
          <select
            className="form-input"
            value={filterMapel}
            onChange={(e) => setFilterMapel(e.target.value)}
            style={{ width: "auto", minWidth: "140px", padding: "5px 10px", fontSize: "0.8rem" }}
            aria-label="Filter Mata Pelajaran"
          >
            {mapelOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt === "Semua" ? "Semua Mapel" : opt}
              </option>
            ))}
          </select>
          <select
            className="form-input"
            value={filterSemester}
            onChange={(e) => setFilterSemester(e.target.value)}
            style={{ width: "auto", minWidth: "120px", padding: "5px 10px", fontSize: "0.8rem" }}
            aria-label="Filter Semester"
          >
            {semesterOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt === "Semua" ? "Semua Semester" : `Sem. ${opt}`}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Main Two-Column Workspace */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(310px, 1fr))", gap: "18px", alignItems: "start" }}>
        {/* Left: Search Results & Walk-in Candidates */}
        <div className="glass-card" style={{ padding: "16px", display: "flex", flexDirection: "column", gap: "12px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid var(--border-color)", paddingBottom: "10px" }}>
            <h3 style={{ fontSize: "0.95rem", fontWeight: "800", margin: 0 }}>
              {searchQuery.trim()
                ? `🔎 Hasil Pencarian (${searchResults.length})`
                : `⏳ Antrean Perlu Perbaikan / Kosong (${searchResults.length})`}
            </h3>
            <span style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>
              Klik siswa untuk input
            </span>
          </div>

          {classes.length === 0 ? (
            <div style={{ padding: "30px 12px", textAlign: "center", color: "var(--text-muted)", fontSize: "0.85rem" }}>
              Belum ada kelas aktif. Buat kelas terlebih dahulu di menu Daftar Kelas.
            </div>
          ) : searchResults.length === 0 ? (
            <div style={{ padding: "30px 12px", textAlign: "center", color: "var(--text-muted)", fontSize: "0.85rem" }}>
              {searchQuery.trim()
                ? `Tidak ada siswa yang cocok dengan "${searchQuery}".`
                : "🎉 Tidak ada nilai di bawah KKM atau kosong untuk filter saat ini! Ketik nama siswa di atas jika ingin mengisi pengayaan."}
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "6px", maxHeight: "62vh", overflowY: "auto", paddingRight: "4px" }}>
              {searchResults.slice(0, 80).map((entry) => {
                const isSelected =
                  selectedTarget?.kelasId === entry.kelasId && selectedTarget?.nisn === entry.student.nisn;
                return (
                  <button
                    key={entry.key}
                    type="button"
                    onClick={() => selectStudent(entry)}
                    style={{
                      textAlign: "left",
                      width: "100%",
                      padding: "10px 12px",
                      borderRadius: "8px",
                      border: isSelected ? "1.5px solid var(--primary)" : "1px solid var(--border-color)",
                      backgroundColor: isSelected ? "rgba(59, 130, 246, 0.08)" : "var(--bg-secondary)",
                      cursor: "pointer",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "10px",
                      transition: "all 0.15s ease",
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: "800", fontSize: "0.88rem", color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {entry.student.nama}
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap", marginTop: "3px", fontSize: "0.72rem", color: "var(--text-secondary)" }}>
                        <span style={{ fontWeight: "700", color: "var(--primary)", backgroundColor: "var(--primary-glow)", padding: "1px 6px", borderRadius: "4px" }}>
                          {entry.namaKelas}
                        </span>
                        <span>{entry.mataPelajaran}</span>
                        <span style={{ color: "var(--text-muted)", fontFamily: "monospace" }}>
                          {isTemporaryNisn(entry.student.nisn) ? "ID Sementara" : entry.student.nisn}
                        </span>
                      </div>
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "3px", flexShrink: 0 }}>
                      {entry.belowKkmCount > 0 && (
                        <span style={{ fontSize: "0.68rem", fontWeight: "800", padding: "2px 7px", borderRadius: "999px", backgroundColor: "rgba(239, 68, 68, 0.12)", color: "#ef4444" }}>
                          {entry.belowKkmCount} &lt; KKM
                        </span>
                      )}
                      {entry.blankCount > 0 && (
                        <span style={{ fontSize: "0.66rem", fontWeight: "700", padding: "1px 6px", borderRadius: "999px", backgroundColor: "rgba(245, 158, 11, 0.12)", color: "#d97706" }}>
                          {entry.blankCount} Kosong
                        </span>
                      )}
                      {entry.belowKkmCount === 0 && entry.blankCount === 0 && (
                        <span style={{ fontSize: "0.68rem", fontWeight: "700", padding: "2px 7px", borderRadius: "999px", backgroundColor: "rgba(16, 185, 129, 0.12)", color: "#10b981" }}>
                          ✓ Tuntas
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
              {searchResults.length > 80 && (
                <div style={{ fontSize: "0.72rem", color: "var(--text-muted)", textAlign: "center", padding: "6px" }}>
                  Menampilkan 80 hasil teratas dari {searchResults.length}. Ketik nama lebih spesifik untuk mempersempit.
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Active Student Remedial Editor */}
        <div className="glass-card" style={{ padding: "18px", display: "flex", flexDirection: "column", gap: "14px" }}>
          {!selectedEntry ? (
            <div style={{ padding: "48px 16px", textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: "10px" }}>
              <span style={{ fontSize: "2.4rem" }}>👈</span>
              <h3 style={{ margin: 0, fontSize: "1.05rem", fontWeight: "800", color: "var(--text-primary)" }}>
                Pilih Siswa Terlebih Dahulu
              </h3>
              <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--text-secondary)", maxWidth: "360px", lineHeight: 1.5 }}>
                Ketik nama atau NISN siswa di kotak pencarian atas (atau klik salah satu siswa di panel kiri) untuk langsung menginput nilai perbaikan.
              </p>
            </div>
          ) : (() => {
            const { cls, student } = selectedEntry;
            const cfg = getRemedialConfig(cls.skemaPenilaian);
            const policyLabel = REMEDIAL_POLICY_LABELS[cfg.remedialPolicy] || cfg.remedialPolicy;

            return (
              <>
                {/* Selected Student Header */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "10px", borderBottom: "1px solid var(--border-color)", paddingBottom: "12px" }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <h3 style={{ margin: 0, fontSize: "1.15rem", fontWeight: "800", color: "var(--text-primary)" }}>
                        {student.nama}
                      </h3>
                      <span className="badge badge-primary" style={{ fontSize: "0.7rem", fontWeight: "700" }}>
                        {cls.nama} • {cls.mataPelajaran || "Informatika"}
                      </span>
                    </div>
                    <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", marginTop: "4px", display: "flex", gap: "10px", flexWrap: "wrap" }}>
                      <span>NISN: <strong style={{ fontFamily: "monospace" }}>{student.nisn}</strong></span>
                      <span>•</span>
                      <span>KKM: <strong>{cfg.kkm}</strong></span>
                      <span>•</span>
                      <span>Rumus: <strong>{policyLabel}</strong> (MaxCap {cfg.effectiveMaxCap})</span>
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                    <Link
                      href={`/guru/kelas/${cls.id}`}
                      className="btn btn-outline"
                      style={{ padding: "5px 10px", fontSize: "0.74rem", fontWeight: "700" }}
                    >
                      Buka Kelas ↗
                    </Link>
                  </div>
                </div>

                {/* Toggle filter component */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                  <label style={{ display: "inline-flex", alignItems: "center", gap: "7px", fontSize: "0.8rem", fontWeight: "700", cursor: "pointer", color: "var(--text-secondary)" }}>
                    <input
                      type="checkbox"
                      checked={onlyIssueComponents}
                      onChange={(e) => setOnlyIssueComponents(e.target.checked)}
                      style={{ accentColor: "var(--primary)", width: "15px", height: "15px", cursor: "pointer" }}
                    />
                    <span>Tampilkan hanya komponen &lt; KKM / kosong / pernah remedial</span>
                  </label>
                  <span style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>
                    Auto-simpan saat tekan Enter atau pindah kolom
                  </span>
                </div>

                {/* Component List */}
                {selectedCols.length === 0 ? (
                  <div style={{ padding: "24px", textAlign: "center", borderRadius: "8px", backgroundColor: "var(--bg-secondary)", border: "1px dashed var(--border-color)", fontSize: "0.84rem", color: "var(--text-muted)" }}>
                    {onlyIssueComponents
                      ? "Semua komponen siswa ini sudah tuntas (≥ KKM). Hapus centang di atas untuk melihat seluruh komponen atau mengisi pengayaan."
                      : "Kelas ini belum memiliki komponen penilaian."}
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px", maxHeight: "56vh", overflowY: "auto", paddingRight: "4px" }}>
                    {selectedCols.map((col, idx) => {
                      const compositeKey = `${cls.id}|${student.nisn}|${col.id}`;
                      const storedTes = col.activeRemedial?.nilaiTes !== undefined && col.activeRemedial?.nilaiTes !== null
                        ? String(col.activeRemedial.nilaiTes)
                        : "";
                      const draftVal = draftInputs[compositeKey] !== undefined ? draftInputs[compositeKey] : storedTes;
                      const saveState = saveStates[compositeKey] || "idle";

                      const previewResult =
                        !col.isBlank && draftVal !== "" && !isNaN(Number(draftVal))
                          ? computeRemedialOrPengayaanFinal({
                              nilaiAwal: col.originalGrade,
                              tesInput: Number(draftVal),
                              kkm: cfg.kkm,
                              remedialPolicy: cfg.remedialPolicy,
                              effectiveMaxCap: cfg.effectiveMaxCap,
                            })
                          : null;

                      const isStillBelow = col.isBelowKkm;
                      return (
                        <div
                          key={col.id}
                          style={{
                            padding: "11px 13px",
                            borderRadius: "8px",
                            border: isStillBelow
                              ? "1px solid rgba(239, 68, 68, 0.35)"
                              : col.isBlank
                                ? "1px dashed rgba(245, 158, 11, 0.45)"
                                : "1px solid var(--border-color)",
                            backgroundColor: isStillBelow
                              ? "rgba(239, 68, 68, 0.04)"
                              : "var(--bg-secondary)",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            flexWrap: "wrap",
                            gap: "10px",
                          }}
                        >
                          <div style={{ minWidth: "160px", flex: "1 1 180px", display: "flex", flexDirection: "column", gap: "4px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                              <span style={{ fontWeight: "700", fontSize: "0.88rem", color: "var(--text-primary)" }}>
                                {col.fullName}
                              </span>
                              <span
                                style={{
                                  fontSize: "0.66rem",
                                  fontWeight: "800",
                                  padding: "1px 6px",
                                  borderRadius: "999px",
                                  backgroundColor: col.isBlank
                                    ? "rgba(245, 158, 11, 0.14)"
                                    : isStillBelow
                                      ? "rgba(239, 68, 68, 0.14)"
                                      : "rgba(16, 185, 129, 0.14)",
                                  color: col.isBlank ? "#d97706" : isStillBelow ? "#ef4444" : "#10b981",
                                }}
                              >
                                {col.isBlank ? "Kosong" : isStillBelow ? `R (< ${cfg.kkm})` : "Tuntas"}
                              </span>
                            </div>

                            <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                              {col.isBlank ? (
                                <span>Belum ada nilai awal — ketik nilai langsung di kanan untuk mengisi.</span>
                              ) : (
                                <>
                                  <span>
                                    Murni: <strong style={{ color: col.originalGrade < cfg.kkm ? "#ef4444" : "#10b981" }}>{col.originalGrade}</strong>
                                  </span>
                                  {col.activeRemedial && (
                                    <span style={{ color: "#8b5cf6", fontWeight: "700" }}>
                                      • Tercatat Akhir: <strong>{col.activeRemedial.nilaiAkhir}</strong> (Tes {col.activeRemedial.nilaiTes})
                                    </span>
                                  )}
                                  {previewResult && (
                                    <span style={{ color: previewResult.finalVal >= cfg.kkm ? "#10b981" : "#f59e0b", fontWeight: "700" }}>
                                      ➔ Estimasi Akhir: <strong>{previewResult.finalVal}</strong>
                                    </span>
                                  )}
                                </>
                              )}
                            </div>
                          </div>

                          <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
                            <input
                              id={`posko-rem-input-${idx}`}
                              type="text"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              maxLength={3}
                              disabled={isLocked}
                              value={draftVal}
                              placeholder={col.isBlank ? "Nilai" : "Tes"}
                              onChange={(e) => handleDraftChange(compositeKey, e.target.value)}
                              onBlur={(e) => handleSaveComponent(cls, student, col, e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  handleSaveComponent(cls, student, col, e.target.value);
                                  const nextEl = document.getElementById(`posko-rem-input-${idx + 1}`);
                                  if (nextEl) {
                                    nextEl.focus();
                                    nextEl.select();
                                  }
                                }
                              }}
                              className="form-input"
                              style={{
                                width: "78px",
                                padding: "7px 8px",
                                textAlign: "center",
                                fontWeight: "800",
                                fontSize: "0.92rem",
                                border:
                                  saveState === "saved"
                                    ? "2px solid var(--success)"
                                    : saveState === "saving"
                                      ? "2px solid var(--primary)"
                                      : saveState === "error"
                                        ? "2px solid var(--danger)"
                                        : "1.5px solid var(--border-color)",
                              }}
                              title={col.isBlank ? "Isi nilai awal (0–100)" : "Isi nilai tes perbaikan (kosongkan untuk reset ke nilai murni)"}
                            />
                            <button
                              type="button"
                              disabled={isLocked || saveState === "saving"}
                              onClick={() => handleSaveComponent(cls, student, col, draftVal)}
                              className="btn btn-primary"
                              style={{ padding: "7px 11px", fontSize: "0.75rem", fontWeight: "700" }}
                            >
                              {saveState === "saving" ? "..." : saveState === "saved" ? "✓" : "Simpan"}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            );
          })()}
        </div>
      </div>

      {/* Session History */}
      {recentHistory.length > 0 && (
        <div className="glass-card" style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: "8px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "0.82rem", fontWeight: "800", color: "var(--text-primary)" }}>
              🕒 Riwayat Input Sesi Ini ({recentHistory.length})
            </span>
            <span style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>
              Klik untuk membuka kembali siswa
            </span>
          </div>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            {recentHistory.map((item) => (
              <button
                key={`${item.kelasId}-${item.nisn}-${item.colId}`}
                type="button"
                onClick={() => setSelectedTarget({ kelasId: item.kelasId, nisn: item.nisn })}
                style={{
                  textAlign: "left",
                  padding: "6px 10px",
                  borderRadius: "8px",
                  border: "1px solid var(--border-color)",
                  backgroundColor: "var(--bg-secondary)",
                  cursor: "pointer",
                  fontSize: "0.74rem",
                  display: "flex",
                  flexDirection: "column",
                  gap: "2px",
                }}
              >
                <span style={{ fontWeight: "700", color: "var(--text-primary)" }}>
                  {item.nama} <span style={{ color: "var(--primary)" }}>({item.namaKelas})</span>
                </span>
                <span style={{ color: "var(--text-secondary)", fontSize: "0.69rem" }}>
                  {item.colName}: <strong>{item.statusText}</strong> • {item.time}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
