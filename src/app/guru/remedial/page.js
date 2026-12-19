"use client";

import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import Link from "next/link";
import { useConfirm } from "@/components/ConfirmProvider";
import { usePrivacyMask } from "@/components/PrivacyMaskContext";
import SaveStatusBadge, { deriveSaveBadgeState } from "@/components/SaveStatusBadge";
import { ContextualHelpToggle, ContextualHelpPanel } from "@/components/ContextualHelpBar";
import {
  REMEDIAL_POLICY_LABELS,
  getRemedialConfig,
  getCellOriginalGrade,
  computeRemedialOrPengayaanFinal,
  buildRemedialCellPayload,
  recalculateAllRemedialUpdates,
} from "@/lib/remedial";
import {
  getTicketTypeMeta,
  autoCloseMatchingTickets,
} from "@/lib/klarifikasi";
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
  const { alertAsync, confirmAsync } = useConfirm();
  const { maskName, maskNisn } = usePrivacyMask();
  const searchInputRef = useRef(null);

  const [loading, setLoading] = useState(true);
  const [classes, setClasses] = useState([]);
  const [isLocked, setIsLocked] = useState(false);
  const [savingPolicyClassId, setSavingPolicyClassId] = useState(null);

  // Pencarian tunggal lintas kelas
  const [searchQuery, setSearchQuery] = useState("");

  // Selection & editing states
  const [selectedTarget, setSelectedTarget] = useState(null); // { kelasId, nisn }
  const [onlyIssueComponents, setOnlyIssueComponents] = useState(false);
  const [onlyWithTickets, setOnlyWithTickets] = useState(false);
  const [draftInputs, setDraftInputs] = useState({}); // { [`${kelasId}|${nisn}|${colId}`]: string }
  const [saveStates, setSaveStates] = useState({}); // { [`${kelasId}|${nisn}|${colId}`]: 'saving' | 'saved' | 'error' }
  const [recentHistory, setRecentHistory] = useState([]);
  const [showContextHelp, setShowContextHelp] = useState(false);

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

        if (active && typeof window !== "undefined") {
          const initialCari = new URLSearchParams(window.location.search).get("cari");
          if (initialCari && initialCari.trim()) {
            setSearchQuery(initialCari.trim());
          }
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

  // Indeks siswa lintas seluruh kelas aktif
  const indexedEntries = useMemo(() => {
    const list = [];
    classes.forEach((cls) => {
      const mapel = cls.mataPelajaran || "Informatika";
      const assessmentCols = flattenAssessmentColumns(cls.kolomNilai);
      const { kkm } = getRemedialConfig(cls.skemaPenilaian);

      (cls.siswa || []).forEach((student) => {
        let belowKkmCount = 0;
        let blankCount = 0;

        assessmentCols.forEach((col) => {
          const { originalGrade, currentGrade, isBlank } = getCellOriginalGrade(student, col.id);
          if (isBlank) {
            blankCount++;
          } else {
            const activeScore = currentGrade !== null ? currentGrade : originalGrade;
            if (activeScore < kkm) {
              belowKkmCount++;
            }
          }
        });

        const rawTickets = Array.isArray(student.nilai?._klarifikasi)
          ? student.nilai._klarifikasi
          : [];
        const openTickets = rawTickets.filter(
          (t) => t.status === "menunggu" || t.status === "diproses"
        );

        list.push({
          key: `${cls.id}|${student.nisn}`,
          kelasId: cls.id,
          namaKelas: cls.nama,
          mataPelajaran: mapel,
          kkm,
          belowKkmCount,
          blankCount,
          openTickets,
          openTicketCount: openTickets.length,
          student,
          cls,
        });
      });
    });

    return list;
  }, [classes]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const terms = q.split(/\s+/).filter(Boolean);

    const basePool = onlyWithTickets
      ? indexedEntries.filter((e) => e.openTicketCount > 0)
      : indexedEntries;

    const matched = terms.length === 0
      ? (onlyWithTickets
          ? basePool
          : basePool.filter((e) => e.belowKkmCount > 0 || e.blankCount > 0 || e.openTicketCount > 0))
      : basePool.filter((e) => {
          const haystack = `${e.student.nama || ""} ${e.student.nisn || ""} ${e.namaKelas || ""} ${e.mataPelajaran || ""}`.toLowerCase();
          return terms.every((t) => haystack.includes(t));
        });

    return [...matched].sort((a, b) => {
      if (terms.length > 0) {
        const aName = (a.student.nama || "").toLowerCase();
        const bName = (b.student.nama || "").toLowerCase();
        const aStarts = aName.startsWith(q) || String(a.student.nisn || "").toLowerCase() === q;
        const bStarts = bName.startsWith(q) || String(b.student.nisn || "").toLowerCase() === q;
        if (aStarts !== bStarts) return aStarts ? -1 : 1;
      }
      if (terms.length === 0 && (a.openTicketCount > 0) !== (b.openTicketCount > 0)) {
        return a.openTicketCount > 0 ? -1 : 1;
      }
      if (terms.length === 0 && b.openTicketCount !== a.openTicketCount) {
        return b.openTicketCount - a.openTicketCount;
      }
      const issueDiff = (b.belowKkmCount + b.blankCount) - (a.belowKkmCount + a.blankCount);
      if (terms.length === 0 && issueDiff !== 0) return issueDiff;
      const cmpName = (a.student.nama || "").localeCompare(b.student.nama || "", "id");
      if (cmpName !== 0) return cmpName;
      return (a.namaKelas || "").localeCompare(b.namaKelas || "", "id");
    });
  }, [indexedEntries, searchQuery, onlyWithTickets]);

  const totalNeedRemedialCount = useMemo(
    () => indexedEntries.filter((e) => e.belowKkmCount > 0).length,
    [indexedEntries]
  );

  const totalOpenTicketCount = useMemo(
    () => indexedEntries.reduce((sum, e) => sum + e.openTicketCount, 0),
    [indexedEntries]
  );

  const totalIndexedCount = indexedEntries.length;
  const tuntasStudentCount = Math.max(0, totalIndexedCount - totalNeedRemedialCount);
  const tuntasPercent =
    totalIndexedCount > 0
      ? Math.round((tuntasStudentCount / totalIndexedCount) * 100)
      : 100;
  const totalBlankStudentCount = useMemo(
    () => indexedEntries.filter((e) => e.blankCount > 0).length,
    [indexedEntries]
  );
  const saveBadgeState = useMemo(
    () => deriveSaveBadgeState(saveStates),
    [saveStates]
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

  const selectedColsStats = useMemo(() => {
    if (!selectedEntry) return { all: [], issues: [] };
    const { cls, student } = selectedEntry;
    const cols = flattenAssessmentColumns(cls.kolomNilai);
    const cfg = getRemedialConfig(cls.skemaPenilaian);
    const openTickets = (Array.isArray(student.nilai?._klarifikasi) ? student.nilai._klarifikasi : []).filter(
      (t) => t.status === "menunggu" || t.status === "diproses"
    );

    const mapped = cols.map((col) => {
      const info = getCellOriginalGrade(student, col.id);
      const effectiveVal = info.currentGrade !== null ? info.currentGrade : info.originalGrade;
      const isBelowKkm = !info.isBlank && effectiveVal < cfg.kkm;
      const isInitialBelowKkm = !info.isBlank && info.originalGrade < cfg.kkm;
      const openTicket = openTickets.find((t) => String(t.subId || t.kolomId) === String(col.id)) || null;
      return {
        ...col,
        ...info,
        effectiveVal,
        isBelowKkm,
        isInitialBelowKkm,
        openTicket,
      };
    });

    const sorted = [...mapped].sort((a, b) => {
      const rank = (x) =>
        x.openTicket ? 0 : x.isBelowKkm ? 1 : x.isBlank ? 2 : x.isInitialBelowKkm ? 3 : 4;
      return rank(a) - rank(b);
    });

    return {
      all: sorted,
      issues: sorted.filter((c) => c.openTicket || c.isBelowKkm || c.isBlank || c.isInitialBelowKkm),
    };
  }, [selectedEntry]);

  const selectedCols = onlyIssueComponents ? selectedColsStats.issues : selectedColsStats.all;

  const selectStudent = useCallback((entry) => {
    setSelectedTarget({ kelasId: entry.kelasId, nisn: entry.student.nisn });
  }, []);

  const clearSelectionAndFocusSearch = useCallback(() => {
    setSelectedTarget(null);
    setTimeout(() => {
      searchInputRef.current?.focus();
    }, 30);
  }, []);

  const handleDraftChange = (compositeKey, val) => {
    setSaveStates((prev) =>
      prev[compositeKey] && prev[compositeKey] !== "idle"
        ? { ...prev, [compositeKey]: "idle" }
        : prev
    );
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
      statusSummary = `Awal ${numVal}`;
    } else {
      if (trimmed === "") {
        if (!activeRemedial) return;
        nilaiPatch = {
          [col.id]: originalGrade,
          [`${col.id}_remedial`]: null,
        };
        statusSummary = `Reset (${originalGrade})`;
      } else {
        const numTes = Number(trimmed);
        if (isNaN(numTes) || numTes < 0 || numTes > 100) {
          await alertAsync("Nilai tes perbaikan harus berada di rentang 0 sampai 100.");
          return;
        }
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
          ? `${remMeta.nilaiAwal} → ${remMeta.nilaiAkhir}`
          : `${nilaiPatch[col.id]}`;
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

      const resData = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(resData.error || "Gagal menyimpan nilai perbaikan.");
      }

      setClasses((prev) =>
        prev.map((c) => {
          if (c.id !== cls.id) return c;
          const nextSiswa = (c.siswa || []).map((s) => {
            if (s.nisn !== student.nisn) return s;
            if (resData?.siswa?.nilai) {
              return { ...s, nilai: resData.siswa.nilai };
            }
            const nextNilai = { ...(s.nilai || {}) };
            Object.keys(nilaiPatch).forEach((k) => {
              if (nilaiPatch[k] === null) {
                delete nextNilai[k];
              } else {
                nextNilai[k] = nilaiPatch[k];
              }
            });
            autoCloseMatchingTickets(
              nextNilai,
              [col.id],
              "Nilai perbaikan/remedial telah disimpan"
            );
            return { ...s, nilai: nextNilai };
          });
          return {
            ...c,
            siswa: nextSiswa,
          };
        })
      );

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
            colId: col.id,
            colName: col.nama,
            statusText: statusSummary,
            time: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
          },
          ...filtered,
        ].slice(0, 10);
      });
    } catch (err) {
      console.error(err);
      setSaveStates((prev) => ({ ...prev, [compositeKey]: "error" }));
      await alertAsync(err.message || "Gagal menyimpan nilai perbaikan.");
    } finally {
      inFlightRemedialSaves.delete(compositeKey);
    }
  };

  const handleChangeClassRemedialPolicy = async (cls, nextPolicy) => {
    if (isLocked) {
      await alertAsync("Akun Anda sedang dikunci (Read-Only). Perubahan tidak dapat disimpan.");
      return;
    }
    if (!cls || !nextPolicy || cls.skemaPenilaian?.remedialPolicy === nextPolicy) return;

    setSavingPolicyClassId(cls.id);
    const updatedSkema = {
      ...(cls.skemaPenilaian || {}),
      remedialPolicy: nextPolicy,
    };

    try {
      const res = await fetch(`/api/kelas/${cls.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skemaPenilaian: updatedSkema }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "Gagal memperbarui rumus remedial kelas.");
      }

      const assessmentColIds = flattenAssessmentColumns(cls.kolomNilai || []).map((c) => c.id);
      const { updates, updatedSiswaList, changedCount } = recalculateAllRemedialUpdates({
        siswaList: cls.siswa || [],
        assessmentColIds,
        skemaPenilaian: updatedSkema,
      });

      let finalSiswaList = cls.siswa || [];
      if (updates.length > 0) {
        const shouldRecalc = await confirmAsync(
          `Rumus remedial kelas "${cls.nama}" berhasil diubah ke "${REMEDIAL_POLICY_LABELS[nextPolicy] || nextPolicy}".\n\nDitemukan ${changedCount} komponen remedial pada ${updates.length} siswa yang nilai akhirnya berubah dengan rumus baru. Hitung ulang otomatis sekarang?`,
          {
            title: "Hitung Ulang Nilai Remedial",
            confirmText: "Ya, Hitung Ulang",
            cancelText: "Nanti Saja",
          }
        );
        if (shouldRecalc) {
          const bulkRes = await fetch(`/api/kelas/${cls.id}/siswa/bulk-nilai`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ updates }),
          });
          if (!bulkRes.ok) {
            const errBulk = await bulkRes.json().catch(() => ({}));
            throw new Error(errBulk.error || "Rumus kelas tersimpan, namun gagal menghitung ulang nilai siswa.");
          }
          finalSiswaList = updatedSiswaList;
        }
      }

      setClasses((prev) =>
        prev.map((c) =>
          c.id === cls.id
            ? { ...c, skemaPenilaian: updatedSkema, siswa: finalSiswaList }
            : c
        )
      );
    } catch (err) {
      console.error(err);
      await alertAsync(err.message || "Gagal memperbarui rumus remedial kelas.");
    } finally {
      setSavingPolicyClassId(null);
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
    <div className="posko-page animate-fade-in">
      <style jsx global>{`
        .posko-page {
          display: flex;
          flex-direction: column;
          gap: 14px;
          padding-bottom: 48px;
          width: 100%;
          max-width: 1240px;
          margin: 0 auto;
        }

        .posko-topbar {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }

        .posko-search-card {
          padding: 10px 12px;
          display: flex;
          align-items: center;
          gap: 8px;
          border-radius: 14px;
        }

        .posko-search-wrap {
          position: relative;
          flex: 1;
          min-width: 0;
        }

        .posko-search-input {
          width: 100%;
          padding: 10px 38px 10px 38px;
          font-size: 0.95rem;
          font-weight: 600;
          border-radius: 10px;
          border: 1.5px solid var(--border-color);
          background-color: var(--bg-secondary);
          color: var(--text-primary);
          outline: none;
          transition: border-color 0.15s ease, box-shadow 0.15s ease;
        }

        .posko-search-input:focus {
          border-color: var(--primary);
          box-shadow: 0 0 0 3px var(--primary-glow);
        }

        .posko-workspace {
          display: grid;
          grid-template-columns: minmax(290px, 360px) minmax(0, 1fr);
          gap: 16px;
          align-items: start;
        }

        .posko-card-pane {
          padding: 14px;
          display: flex;
          flex-direction: column;
          gap: 10px;
          min-width: 0;
        }

        .posko-list-scroll {
          display: flex;
          flex-direction: column;
          gap: 6px;
          max-height: calc(100dvh - 270px);
          min-height: 220px;
          overflow-y: auto;
          padding-right: 2px;
        }

        .posko-student-row {
          text-align: left;
          width: 100%;
          padding: 10px 12px;
          border-radius: 10px;
          border: 1px solid var(--border-color);
          background-color: var(--bg-secondary);
          cursor: pointer;
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
          transition: border-color 0.15s ease, background-color 0.15s ease;
        }

        .posko-student-row.is-selected {
          border: 1.5px solid var(--primary);
          background-color: rgba(59, 130, 246, 0.08);
        }

        .posko-comp-scroll {
          display: flex;
          flex-direction: column;
          gap: 8px;
          max-height: calc(100dvh - 340px);
          overflow-y: auto;
          padding-right: 2px;
        }

        .posko-comp-item {
          padding: 10px 12px;
          border-radius: 10px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
        }

        .posko-comp-info {
          min-width: 0;
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: 3px;
        }

        .posko-comp-actions {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-shrink: 0;
        }

        .posko-grade-input {
          width: 68px;
          height: 38px;
          padding: 4px 6px;
          text-align: center;
          font-weight: 800;
          font-size: 1rem;
          border-radius: 8px;
          background-color: var(--bg-primary);
          color: var(--text-primary);
          outline: none;
        }

        .posko-save-btn {
          height: 38px;
          padding: 0 12px;
          font-size: 0.78rem;
          font-weight: 700;
          border-radius: 8px;
          white-space: nowrap;
        }

        .posko-segment {
          display: inline-flex;
          padding: 3px;
          border-radius: 9px;
          background-color: var(--bg-secondary);
          border: 1px solid var(--border-color);
          gap: 2px;
        }

        .posko-segment-btn {
          border: none;
          background: transparent;
          color: var(--text-secondary);
          font-size: 0.75rem;
          font-weight: 700;
          padding: 5px 10px;
          border-radius: 7px;
          cursor: pointer;
          transition: all 0.15s ease;
          white-space: nowrap;
        }

        .posko-segment-btn.is-active {
          background-color: var(--primary);
          color: #ffffff;
        }

        .posko-history-strip {
          display: flex;
          gap: 8px;
          overflow-x: auto;
          padding-bottom: 4px;
          -webkit-overflow-scrolling: touch;
        }

        .posko-history-chip {
          flex: 0 0 auto;
          text-align: left;
          padding: 7px 10px;
          border-radius: 9px;
          border: 1px solid var(--border-color);
          background-color: var(--bg-secondary);
          cursor: pointer;
          display: flex;
          flex-direction: column;
          gap: 2px;
        }

        .posko-mobile-back {
          display: none;
        }

        @media (min-width: 768px) and (max-width: 1024px) {
          .posko-workspace {
            grid-template-columns: minmax(230px, 285px) minmax(0, 1fr);
            gap: 12px;
          }
        }

        @media (max-width: 767px) {
          .posko-page {
            gap: 10px;
            padding-bottom: 76px;
          }

          .posko-search-card {
            position: sticky;
            top: 68px;
            z-index: 30;
            padding: 8px 10px;
            backdrop-filter: blur(12px);
          }

          .posko-search-input {
            font-size: 16px;
            padding: 10px 34px 10px 34px;
          }

          .posko-workspace {
            grid-template-columns: 1fr;
            gap: 10px;
          }

          .posko-list-scroll {
            max-height: none;
            min-height: 0;
            overflow-y: visible;
          }

          .posko-comp-scroll {
            max-height: none;
            overflow-y: visible;
          }

          .posko-pane-hidden-mobile {
            display: none !important;
          }

          .posko-mobile-back {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            min-height: 40px;
            padding: 8px 12px;
            border-radius: 8px;
            border: 1px solid var(--border-color);
            background-color: var(--bg-secondary);
            color: var(--text-primary);
            font-size: 0.78rem;
            font-weight: 700;
            cursor: pointer;
          }

          .posko-comp-item {
            padding: 10px;
            gap: 8px;
          }

          .posko-grade-input {
            width: 62px;
            height: 42px;
            font-size: 16px;
          }

          .posko-save-btn {
            height: 42px;
            padding: 0 11px;
          }
        }
      `}</style>

      {/* Top Bar Compact */}
      <div className="posko-topbar">
        <div className="page-title-section" style={{ marginBottom: 0 }}>
          <h1 className="page-title" style={{ fontSize: "clamp(1.18rem, 2.5vw, 1.48rem)", margin: 0 }}>
            ✨ Posko Remedial
          </h1>
          <p className="page-subtitle" style={{ margin: "3px 0 0 0", fontSize: "0.82rem", lineHeight: 1.4 }}>
            Nilai perbaikan di sini tersimpan otomatis, langsung memperbarui Buku Nilai kelas, dan menutup tiket klarifikasi siswa.
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
          <SaveStatusBadge
            status={saveBadgeState.status}
            savingCount={saveBadgeState.savingCount}
            failedCount={saveBadgeState.failedCount}
            idleLabel="Tersimpan otomatis"
            savedLabel="Nilai tersimpan"
            compact
          />
          <span
            style={{
              padding: "5px 10px",
              borderRadius: "999px",
              fontSize: "0.73rem",
              fontWeight: "700",
              backgroundColor: "var(--bg-secondary)",
              border: "1px solid var(--border-color)",
              color: "var(--text-secondary)",
            }}
          >
            📚 {classes.length} Kelas
          </span>
          <button
            type="button"
            onClick={() => setOnlyWithTickets((v) => !v)}
            title="Saring siswa yang memiliki tiket klarifikasi / pengajuan susulan aktif"
            style={{
              padding: "5px 10px",
              borderRadius: "999px",
              fontSize: "0.73rem",
              fontWeight: "700",
              cursor: "pointer",
              backgroundColor: onlyWithTickets
                ? "#d97706"
                : totalOpenTicketCount > 0
                  ? "rgba(245, 158, 11, 0.14)"
                  : "var(--bg-secondary)",
              border: onlyWithTickets
                ? "1px solid #d97706"
                : totalOpenTicketCount > 0
                  ? "1px solid rgba(245, 158, 11, 0.4)"
                  : "1px solid var(--border-color)",
              color: onlyWithTickets
                ? "#ffffff"
                : totalOpenTicketCount > 0
                  ? "#b45309"
                  : "var(--text-secondary)",
            }}
          >
            📩 {totalOpenTicketCount} Tiket Aktif
          </button>
          <span
            style={{
              padding: "5px 10px",
              borderRadius: "999px",
              fontSize: "0.73rem",
              fontWeight: "700",
              backgroundColor: totalNeedRemedialCount > 0 ? "rgba(239, 68, 68, 0.1)" : "rgba(16, 185, 129, 0.1)",
              border: totalNeedRemedialCount > 0 ? "1px solid rgba(239, 68, 68, 0.25)" : "1px solid rgba(16, 185, 129, 0.25)",
              color: totalNeedRemedialCount > 0 ? "#ef4444" : "#10b981",
            }}
          >
            {totalNeedRemedialCount > 0 ? `${totalNeedRemedialCount} Siswa < KKM` : "✓ Tuntas"}
          </span>
          <ContextualHelpToggle
            isOpen={showContextHelp}
            onToggle={() => setShowContextHelp((v) => !v)}
            label="Panduan"
          />
        </div>
      </div>

      {/* Priority 7: Contextual Help Panel */}
      <ContextualHelpPanel
        isOpen={showContextHelp}
        title="Panduan Cepat Posko Remedial"
        flowSummary="Setiap nilai perbaikan yang disimpan di sini langsung dikirim ke Buku Nilai kelas terkait, menghitung ulang nilai akhir sesuai kebijakan remedial kelas, dan menutup tiket klarifikasi yang cocok."
        steps={[
          { title: "Cari atau Pilih dari Antrean", desc: "Ketik nama/NISN/kelas, atau langsung pilih siswa di panel kiri yang memiliki nilai di bawah KKM / kosong." },
          { title: "Ketik Nilai Perbaikan", desc: "Masukkan angka perbaikan pada komponen bermasalah lalu tekan Enter atau klik Simpan." },
          { title: "Selesai Tanpa Pindah Kelas", desc: "Progres ketuntasan langsung naik dan perubahan otomatis tercatat di Buku Nilai kelas." },
        ]}
        tip="Tekan tombol / atau Ctrl+K kapan saja untuk langsung fokus ke kotak pencarian siswa."
        onClose={() => setShowContextHelp(false)}
      />

      {/* Priority 4: Concrete "Kurang Berapa" Progress Strip */}
      {totalIndexedCount > 0 && (
        <div
          className="glass-card"
          style={{
            padding: "12px 16px",
            display: "flex",
            flexDirection: "column",
            gap: "8px",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "10px",
              flexWrap: "wrap",
              fontSize: "0.82rem",
            }}
          >
            <span style={{ color: "var(--text-primary)", fontWeight: "700" }}>
              {tuntasStudentCount} / {totalIndexedCount} siswa tuntas ({tuntasPercent}%)
              {totalNeedRemedialCount > 0 ? (
                <span style={{ color: "var(--danger)", fontWeight: "700" }}>
                  {" "}· kurang {totalNeedRemedialCount} siswa di bawah KKM
                </span>
              ) : (
                <span style={{ color: "var(--success)", fontWeight: "700" }}>
                  {" "}· ✓ Semua siswa sudah memenuhi KKM
                </span>
              )}
              {totalBlankStudentCount > 0 && (
                <span style={{ color: "#d97706", fontWeight: "700" }}>
                  {" "}· {totalBlankStudentCount} ada nilai kosong
                </span>
              )}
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
                width: `${tuntasPercent}%`,
                height: "100%",
                borderRadius: "999px",
                backgroundColor:
                  totalNeedRemedialCount === 0 ? "var(--success)" : "var(--primary)",
                transition: "width 0.25s ease",
              }}
            />
          </div>
        </div>
      )}

      {/* Single Clean Global Search Bar */}
      <div className="glass-card posko-search-card">
        <div className="posko-search-wrap">
          <span
            style={{
              position: "absolute",
              left: "12px",
              top: "50%",
              transform: "translateY(-50%)",
              fontSize: "0.95rem",
              opacity: 0.7,
              pointerEvents: "none",
            }}
          >
            🔍
          </span>
          <input
            ref={searchInputRef}
            type="text"
            autoFocus
            className="posko-search-input"
            placeholder="Cari nama siswa, NISN, atau kelas..."
            value={searchQuery}
            onChange={(e) => {
              const nextVal = e.target.value;
              setSearchQuery(nextVal);
              if (typeof window !== "undefined" && window.innerWidth <= 767 && selectedTarget) {
                setSelectedTarget(null);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && searchResults.length > 0) {
                e.preventDefault();
                selectStudent(searchResults[0]);
              }
            }}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                if (typeof window !== "undefined" && window.innerWidth <= 767) {
                  setSelectedTarget(null);
                }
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
                padding: "6px",
              }}
              aria-label="Bersihkan pencarian"
              title="Bersihkan pencarian"
            >
              ✕
            </button>
          )}
        </div>

        <span
          className="hide-on-mobile"
          style={{
            fontSize: "0.72rem",
            color: "var(--text-muted)",
            whiteSpace: "nowrap",
            padding: "4px 8px",
            borderRadius: "6px",
            backgroundColor: "var(--bg-secondary)",
            border: "1px solid var(--border-color)",
          }}
        >
          Tekan / atau Enter
        </span>
      </div>

      {/* Main Master-Detail Workspace */}
      <div className="posko-workspace">
        {/* Left Pane: Student Queue / Search Results (auto-hidden on mobile when a student is selected) */}
        <div className={`glass-card posko-card-pane ${selectedEntry ? "posko-pane-hidden-mobile" : ""}`}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              borderBottom: "1px solid var(--border-color)",
              paddingBottom: "8px",
              gap: "8px",
            }}
          >
            <h2 style={{ fontSize: "0.88rem", fontWeight: "800", margin: 0, color: "var(--text-primary)" }}>
              {onlyWithTickets
                ? `Siswa Dengan Tiket Aktif (${searchResults.length})`
                : searchQuery.trim()
                  ? `Hasil Pencarian (${searchResults.length})`
                  : `Perlu Perbaikan / Kosong (${searchResults.length})`}
            </h2>
            <span style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>
              Ketuk siswa
            </span>
          </div>

          {classes.length === 0 ? (
            <div style={{ padding: "28px 12px", textAlign: "center", color: "var(--text-muted)", fontSize: "0.84rem" }}>
              Belum ada kelas aktif.
            </div>
          ) : searchResults.length === 0 ? (
            <div style={{ padding: "28px 12px", textAlign: "center", color: "var(--text-muted)", fontSize: "0.84rem", lineHeight: 1.5 }}>
              {onlyWithTickets
                ? (searchQuery.trim()
                    ? `Tidak ada tiket aktif yang cocok dengan "${searchQuery}".`
                    : "Tidak ada tiket klarifikasi atau pengajuan susulan yang menunggu tanggapan.")
                : searchQuery.trim()
                  ? `Tidak ada siswa yang cocok dengan "${searchQuery}".`
                  : "Semua nilai sudah tuntas. Ketik nama siswa di kotak pencarian atas jika ingin mengisi nilai pengayaan."}
            </div>
          ) : (
            <div className="posko-list-scroll">
              {searchResults.slice(0, 80).map((entry) => {
                const isSelected =
                  selectedTarget?.kelasId === entry.kelasId && selectedTarget?.nisn === entry.student.nisn;
                return (
                  <button
                    key={entry.key}
                    type="button"
                    onClick={() => selectStudent(entry)}
                    className={`posko-student-row ${isSelected ? "is-selected" : ""}`}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontWeight: "800",
                          fontSize: "0.88rem",
                          color: "var(--text-primary)",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {maskName(entry.student.nama)}
                      </div>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "6px",
                          flexWrap: "wrap",
                          marginTop: "3px",
                          fontSize: "0.72rem",
                          color: "var(--text-secondary)",
                        }}
                      >
                        <span
                          style={{
                            fontWeight: "700",
                            color: "var(--primary)",
                            backgroundColor: "var(--primary-glow)",
                            padding: "1px 6px",
                            borderRadius: "4px",
                          }}
                        >
                          {entry.namaKelas}
                        </span>
                        <span>{entry.mataPelajaran}</span>
                        {!isTemporaryNisn(entry.student.nisn) && (
                          <span style={{ color: "var(--text-muted)", fontFamily: "monospace" }}>
                            {maskNisn(entry.student.nisn)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "3px", flexShrink: 0 }}>
                      {entry.openTicketCount > 0 && (
                        <span
                          style={{
                            fontSize: "0.66rem",
                            fontWeight: "800",
                            padding: "1px 7px",
                            borderRadius: "999px",
                            backgroundColor: "rgba(245, 158, 11, 0.16)",
                            color: "#b45309",
                            border: "1px solid rgba(245, 158, 11, 0.35)",
                          }}
                        >
                          📩 {entry.openTicketCount} Tiket
                        </span>
                      )}
                      {entry.belowKkmCount > 0 && (
                        <span
                          style={{
                            fontSize: "0.68rem",
                            fontWeight: "800",
                            padding: "2px 7px",
                            borderRadius: "999px",
                            backgroundColor: "rgba(239, 68, 68, 0.12)",
                            color: "#ef4444",
                          }}
                        >
                          {entry.belowKkmCount} &lt; KKM
                        </span>
                      )}
                      {entry.blankCount > 0 && (
                        <span
                          style={{
                            fontSize: "0.66rem",
                            fontWeight: "700",
                            padding: "1px 6px",
                            borderRadius: "999px",
                            backgroundColor: "rgba(245, 158, 11, 0.12)",
                            color: "#d97706",
                          }}
                        >
                          {entry.blankCount} Kosong
                        </span>
                      )}
                      {entry.belowKkmCount === 0 && entry.blankCount === 0 && (
                        <span
                          style={{
                            fontSize: "0.68rem",
                            fontWeight: "700",
                            padding: "2px 7px",
                            borderRadius: "999px",
                            backgroundColor: "rgba(16, 185, 129, 0.12)",
                            color: "#10b981",
                          }}
                        >
                          ✓ Tuntas
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
              {searchResults.length > 80 && (
                <div style={{ fontSize: "0.72rem", color: "var(--text-muted)", textAlign: "center", padding: "6px" }}>
                  Menampilkan 80 dari {searchResults.length} hasil. Persempit dengan mengetik nama siswa.
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Pane: Selected Student Editor (shown only when selected on mobile; always visible on desktop) */}
        <div className={`glass-card posko-card-pane ${!selectedEntry ? "posko-pane-hidden-mobile" : ""}`}>
          {!selectedEntry ? (
            <div style={{ padding: "56px 16px", textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: "10px" }}>
              <span style={{ fontSize: "2.2rem" }}>👈</span>
              <h3 style={{ margin: 0, fontSize: "1rem", fontWeight: "800", color: "var(--text-primary)" }}>
                Pilih Siswa Terlebih Dahulu
              </h3>
              <p style={{ margin: 0, fontSize: "0.83rem", color: "var(--text-secondary)", maxWidth: "340px", lineHeight: 1.5 }}>
                Ketik nama atau NISN siswa di kotak pencarian atas, atau pilih salah satu siswa dari daftar di sebelah kiri.
              </p>
            </div>
          ) : (() => {
            const { cls, student } = selectedEntry;
            const cfg = getRemedialConfig(cls.skemaPenilaian);
            const isUsingDefaultPolicy = !cls.skemaPenilaian?.remedialPolicy;
            const isUsingDefaultKkm =
              cls.skemaPenilaian?.kkm === undefined ||
              cls.skemaPenilaian?.kkm === null ||
              cls.skemaPenilaian?.kkm === "";
            const isSavingThisPolicy = savingPolicyClassId === cls.id;

            return (
              <>
                {/* Selected Student Header */}
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "10px",
                    borderBottom: "1px solid var(--border-color)",
                    paddingBottom: "12px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      onClick={clearSelectionAndFocusSearch}
                      className="posko-mobile-back"
                    >
                      ← Daftar
                    </button>

                    <div style={{ flex: 1, minWidth: "160px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                        <h2 style={{ margin: 0, fontSize: "1.06rem", fontWeight: "800", color: "var(--text-primary)" }}>
                          {maskName(student.nama)}
                        </h2>
                        <span className="badge badge-primary" style={{ fontSize: "0.68rem", fontWeight: "700" }}>
                          {cls.nama} • {cls.mataPelajaran || "Informatika"}
                        </span>
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                      {(() => {
                        const idxInQueue = searchResults.findIndex(
                          (item) => item.kelasId === cls.id && item.student.nisn === student.nisn
                        );
                        const nextEntry =
                          idxInQueue >= 0 && idxInQueue + 1 < searchResults.length
                            ? searchResults[idxInQueue + 1]
                            : null;
                        return nextEntry ? (
                          <button
                            type="button"
                            onClick={() => selectStudent(nextEntry)}
                            className="btn btn-secondary"
                            style={{ padding: "5px 9px", fontSize: "0.73rem", fontWeight: "700", whiteSpace: "nowrap" }}
                            title={`Lanjut ke ${maskName(nextEntry.student.nama)}`}
                          >
                            Siswa Berikutnya →
                          </button>
                        ) : null;
                      })()}
                      <Link
                        href={`/guru/kelas/${cls.id}`}
                        className="btn btn-secondary"
                        style={{ padding: "5px 9px", fontSize: "0.73rem", fontWeight: "700", whiteSpace: "nowrap" }}
                      >
                        Buka Kelas ↗
                      </Link>
                    </div>
                  </div>

                  {/* Clean Compact Config Strip */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: "8px",
                      padding: "8px 10px",
                      borderRadius: "9px",
                      backgroundColor: "var(--bg-secondary)",
                      border: "1px solid var(--border-color)",
                      fontSize: "0.75rem",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", color: "var(--text-secondary)" }}>
                      <span>
                        KKM <strong>{cfg.kkm}</strong>
                        {isUsingDefaultKkm && (
                          <span
                            style={{
                              marginLeft: "4px",
                              fontSize: "0.62rem",
                              fontWeight: "700",
                              padding: "1px 5px",
                              borderRadius: "999px",
                              backgroundColor: "rgba(245, 158, 11, 0.14)",
                              color: "#d97706",
                            }}
                            title="Kelas ini belum mengatur KKM secara manual, sehingga memakai nilai bawaan 75."
                          >
                            Default
                          </span>
                        )}
                      </span>
                      <span style={{ color: "var(--border-color)" }}>|</span>
                      <span>MaxCap <strong>{cfg.effectiveMaxCap}</strong></span>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: "6px", flex: "1 1 220px", justifyContent: "flex-end", flexWrap: "wrap" }}>
                      <span style={{ color: "var(--text-muted)", fontWeight: "600" }}>Rumus Kelas ({cls.nama}):</span>
                      <select
                        className="form-input"
                        value={cfg.remedialPolicy}
                        disabled={isLocked || isSavingThisPolicy}
                        onChange={(e) => handleChangeClassRemedialPolicy(cls, e.target.value)}
                        aria-label={`Rumus remedial kelas ${cls.nama}`}
                        style={{
                          padding: "4px 8px",
                          fontSize: "0.76rem",
                          fontWeight: "700",
                          borderRadius: "7px",
                          width: "auto",
                          maxWidth: "100%",
                          appearance: "auto",
                          backgroundColor: "var(--bg-primary)",
                          color: "var(--text-primary)",
                          border: isUsingDefaultPolicy
                            ? "1px solid rgba(245, 158, 11, 0.55)"
                            : "1px solid var(--border-color)",
                          cursor: isLocked || isSavingThisPolicy ? "not-allowed" : "pointer",
                        }}
                      >
                        {Object.entries(REMEDIAL_POLICY_LABELS).map(([key, label]) => (
                          <option key={key} value={key} style={{ backgroundColor: "var(--bg-secondary)" }}>
                            {label}
                          </option>
                        ))}
                      </select>
                      {isUsingDefaultPolicy && (
                        <span
                          style={{
                            fontSize: "0.62rem",
                            fontWeight: "700",
                            padding: "1px 6px",
                            borderRadius: "999px",
                            backgroundColor: "rgba(245, 158, 11, 0.14)",
                            color: "#d97706",
                          }}
                          title="Kelas ini belum mengatur rumus remedial secara manual, sehingga memakai bawaan Maksimal Nilai KKM."
                        >
                          Default
                        </span>
                      )}
                      {isSavingThisPolicy && (
                        <span style={{ fontSize: "0.7rem", color: "var(--primary)", fontWeight: "700" }}>
                          Menyimpan...
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Segmented Toggle: All vs Issue Components */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <div className="posko-segment" role="tablist" aria-label="Filter komponen siswa">
                    <button
                      type="button"
                      onClick={() => setOnlyIssueComponents(false)}
                      className={`posko-segment-btn ${!onlyIssueComponents ? "is-active" : ""}`}
                    >
                      Semua ({selectedColsStats.all.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setOnlyIssueComponents(true)}
                      className={`posko-segment-btn ${onlyIssueComponents ? "is-active" : ""}`}
                    >
                      Perlu Perbaikan ({selectedColsStats.issues.length})
                    </button>
                  </div>

                  <span style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>
                    Auto-simpan saat Enter / pindah kolom
                  </span>
                </div>

                {/* Component List */}
                {selectedCols.length === 0 ? (
                  <div
                    style={{
                      padding: "24px 14px",
                      textAlign: "center",
                      borderRadius: "10px",
                      backgroundColor: "var(--bg-secondary)",
                      border: "1px dashed var(--border-color)",
                      fontSize: "0.84rem",
                      color: "var(--text-muted)",
                    }}
                  >
                    {onlyIssueComponents
                      ? "Semua komponen sudah tuntas (≥ KKM). Pilih tab Semua di atas bila ingin mengisi pengayaan."
                      : "Kelas ini belum memiliki komponen penilaian."}
                  </div>
                ) : (
                  <div className="posko-comp-scroll">
                    {selectedCols.map((col, idx) => {
                      const compositeKey = `${cls.id}|${student.nisn}|${col.id}`;
                      const storedTes =
                        col.activeRemedial?.nilaiTes !== undefined && col.activeRemedial?.nilaiTes !== null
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
                          className="posko-comp-item"
                          style={{
                            border: isStillBelow
                              ? "1px solid rgba(239, 68, 68, 0.35)"
                              : col.isBlank
                                ? "1px dashed rgba(245, 158, 11, 0.45)"
                                : "1px solid var(--border-color)",
                            backgroundColor: isStillBelow ? "rgba(239, 68, 68, 0.04)" : "var(--bg-secondary)",
                          }}
                        >
                          <div className="posko-comp-info">
                            <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                              <span style={{ fontWeight: "700", fontSize: "0.86rem", color: "var(--text-primary)", wordBreak: "break-word" }}>
                                {col.fullName}
                              </span>
                              <span
                                style={{
                                  fontSize: "0.64rem",
                                  fontWeight: "800",
                                  padding: "1px 6px",
                                  borderRadius: "999px",
                                  backgroundColor: col.isBlank
                                    ? "rgba(245, 158, 11, 0.14)"
                                    : isStillBelow
                                      ? "rgba(239, 68, 68, 0.14)"
                                      : "rgba(16, 185, 129, 0.14)",
                                  color: col.isBlank ? "#d97706" : isStillBelow ? "#ef4444" : "#10b981",
                                  flexShrink: 0,
                                }}
                              >
                                {col.isBlank ? "Kosong" : isStillBelow ? `< ${cfg.kkm}` : "Tuntas"}
                              </span>
                            </div>

                            <div style={{ fontSize: "0.74rem", color: "var(--text-secondary)", display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
                              {col.isBlank ? (
                                <span>Isi nilai awal (0–100)</span>
                              ) : (
                                <>
                                  <span>
                                    Murni <strong style={{ color: col.originalGrade < cfg.kkm ? "#ef4444" : "#10b981" }}>{col.originalGrade}</strong>
                                  </span>
                                  {col.activeRemedial && (
                                    <span style={{ color: "#8b5cf6", fontWeight: "700" }}>
                                      • Akhir <strong>{col.activeRemedial.nilaiAkhir}</strong> (Tes {col.activeRemedial.nilaiTes})
                                    </span>
                                  )}
                                  {previewResult && (
                                    <span style={{ color: previewResult.finalVal >= cfg.kkm ? "#10b981" : "#f59e0b", fontWeight: "700" }}>
                                      ➔ {previewResult.finalVal}
                                    </span>
                                  )}
                                </>
                              )}
                            </div>
                            {col.openTicket && (() => {
                              const typeMeta = getTicketTypeMeta(col.openTicket.jenis);
                              return (
                                <div
                                  style={{
                                    marginTop: "4px",
                                    padding: "5px 8px",
                                    borderRadius: "7px",
                                    backgroundColor: "rgba(245, 158, 11, 0.1)",
                                    border: "1px solid rgba(245, 158, 11, 0.3)",
                                    fontSize: "0.72rem",
                                    color: "var(--text-primary)",
                                    display: "flex",
                                    flexDirection: "column",
                                    gap: "2px",
                                  }}
                                >
                                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", flexWrap: "wrap" }}>
                                    <span style={{ fontWeight: "800", color: "#b45309" }}>
                                      {typeMeta.icon} {typeMeta.label}
                                      {col.openTicket.konteks ? ` • ${col.openTicket.konteks}` : ""}
                                    </span>
                                    <span style={{ fontSize: "0.64rem", color: "#059669", fontWeight: "700" }}>
                                      Otomatis selesai saat nilai disimpan
                                    </span>
                                  </div>
                                  <div style={{ color: "var(--text-secondary)", lineHeight: 1.35 }}>
                                    &ldquo;{col.openTicket.alasan}&rdquo;
                                  </div>
                                </div>
                              );
                            })()}
                          </div>

                          <div className="posko-comp-actions">
                            <input
                              id={`posko-rem-input-${idx}`}
                              type="text"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              maxLength={3}
                              disabled={isLocked}
                              value={draftVal}
                              placeholder={col.isBlank ? "0-100" : "Tes"}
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
                              className="posko-grade-input"
                              style={{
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
                              className="btn btn-primary posko-save-btn"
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

      {/* Compact Horizontal Session History Strip */}
      {recentHistory.length > 0 && (
        <div className="glass-card" style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: "8px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "0.8rem", fontWeight: "800", color: "var(--text-primary)" }}>
              🕒 Baru Diinput ({recentHistory.length})
            </span>
            <span style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>
              Ketuk untuk buka ulang
            </span>
          </div>
          <div className="posko-history-strip">
            {recentHistory.map((item) => (
              <button
                key={`${item.kelasId}-${item.nisn}-${item.colId}`}
                type="button"
                onClick={() => setSelectedTarget({ kelasId: item.kelasId, nisn: item.nisn })}
                className="posko-history-chip"
              >
                <span style={{ fontWeight: "700", fontSize: "0.76rem", color: "var(--text-primary)" }}>
                  {maskName(item.nama)} <span style={{ color: "var(--primary)" }}>({item.namaKelas})</span>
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
