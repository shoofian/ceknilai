"use client";

import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import FocusStudentModal from "@/components/FocusStudentModal";
import GradeNoteModal from "@/components/GradeNoteModal";
import { useConfirm } from "@/components/ConfirmProvider";
import { getColPureScore } from "@/lib/normalisasi";
import { getStudentTotalStarsCount, getStudentBonusFinalPoints } from "@/lib/bonusStars";
import { getCellOriginalGrade, buildRemedialCellPayload } from "@/lib/remedial";

function computeColScoreWithTemp(student, col, skemaPenilaian, tempScores) {
  if (!tempScores || col.isPresensi) {
    return getColPureScore(student, col, skemaPenilaian);
  }
  const patchedNilai = { ...(student.nilai || {}) };
  if (col.isGroup && Array.isArray(col.subKolom)) {
    col.subKolom.forEach((sub) => {
      const k = `${student.nisn}-${sub.id}`;
      if (tempScores[k] !== undefined) {
        patchedNilai[sub.id] = tempScores[k] === "" ? null : Number(tempScores[k]);
      }
    });
  } else {
    const k = `${student.nisn}-${col.id}`;
    if (tempScores[k] !== undefined) {
      patchedNilai[col.id] = tempScores[k] === "" ? null : Number(tempScores[k]);
    }
  }
  return getColPureScore({ ...student, nilai: patchedNilai }, col, skemaPenilaian);
}

export default function QuickStudentCardModal({
  kelasId,
  initialNisn,
  isLocked = false,
  onClose,
}) {
  const { triggerConfirm, triggerAlert, alertAsync } = useConfirm();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [kelas, setKelas] = useState(null);
  const [focusNisn, setFocusNisn] = useState(initialNisn);
  const [focusStudentTab, setFocusStudentTab] = useState("nilai");
  const [temporaryScores, setTemporaryScores] = useState({});
  const [temporaryRemedialScores, setTemporaryRemedialScores] = useState({});
  const [saveStatus, setSaveStatus] = useState({});
  const [gradeNoteState, setGradeNoteState] = useState({
    isOpen: false,
    student: null,
    col: null,
    initialNote: "",
  });

  const debounceTimers = useRef({});
  const pendingRequests = useRef({});
  const saveSeqRef = useRef({});

  useEffect(() => {
    let active = true;
    const timers = debounceTimers.current;
    const reqs = pendingRequests.current;

    fetch(`/api/kelas/${kelasId}`)
      .then(async (res) => {
        if (!res.ok) throw new Error("Gagal memuat data kelas.");
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        const normalizedSiswa = (data.siswa || [])
          .map((s) => ({ ...s, nilai: s.nilai || {} }))
          .sort((a, b) => (a.nama || "").localeCompare(b.nama || ""));
        setKelas({ ...data, siswa: normalizedSiswa });
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err?.message || "Gagal memuat kartu siswa.");
        setLoading(false);
      });

    return () => {
      active = false;
      Object.values(timers).forEach((t) => clearTimeout(t));
      Object.values(reqs).forEach((c) => c.abort());
    };
  }, [kelasId]);

  const sortedStudents = useMemo(() => {
    if (!kelas?.siswa) return [];
    const skema = kelas.skemaPenilaian || {};
    const maxCap = Number(skema.maxCap) || 100;

    return kelas.siswa.map((student) => {
      let totalNilaiTerisi = 0;
      (kelas.kolomNilai || []).forEach((col) => {
        const { score, isFilled } = computeColScoreWithTemp(student, col, skema, temporaryScores);
        if (isFilled) {
          totalNilaiTerisi += score * (col.bobot / 100);
        }
      });
      const totalPoinBonus = getStudentBonusFinalPoints(student.nilai, skema);
      const rawFinal =
        totalNilaiTerisi +
        (Number(student.nilai?._katrol) || 0) +
        (Number(student.nilai?._norm) || 0) +
        totalPoinBonus;
      const finalScore = Math.min(maxCap, Math.max(0, rawFinal));
      return { ...student, finalScore };
    });
  }, [kelas, temporaryScores]);

  const currentFocusStudentIndex = useMemo(() => {
    if (sortedStudents.length === 0) return -1;
    const idx = sortedStudents.findIndex((s) => String(s.nisn) === String(focusNisn));
    return idx >= 0 ? idx : 0;
  }, [sortedStudents, focusNisn]);

  const currentFocusStudent =
    currentFocusStudentIndex >= 0 ? sortedStudents[currentFocusStudentIndex] : null;

  const kolomNilai = kelas?.kolomNilai;
  const skemaPenilaian = kelas?.skemaPenilaian;

  const flatGradeComponents = useMemo(() => {
    if (!kolomNilai) return [];
    const list = [];
    kolomNilai.forEach((col) => {
      if (col.isGroup && col.subKolom?.length > 0) {
        col.subKolom.forEach((sub) => {
          list.push({
            ...sub,
            parentGroup: col,
            isSub: true,
            groupName: col.nama,
            fullName: `${col.nama} - ${sub.nama}`,
          });
        });
      } else {
        list.push({
          ...col,
          parentGroup: null,
          isSub: false,
          fullName: col.nama,
        });
      }
    });
    return list;
  }, [kolomNilai]);

  const analyticsData = useMemo(
    () => ({ kkmVal: Number(skemaPenilaian?.kkm) || 75 }),
    [skemaPenilaian]
  );

  const focusPresensiStats = useMemo(() => {
    const pList = skemaPenilaian?.pertemuan || [];
    const stats = { H: 0, I: 0, S: 0, A: 0, D: 0, totalPertemuan: pList.length, pct: 0 };
    if (!currentFocusStudent || pList.length === 0) return stats;
    const statusHitung = skemaPenilaian?.presensi?.statusHitung || ["H"];
    let counted = 0;
    pList.forEach((p) => {
      const val = currentFocusStudent.nilai?.[`_presensi_${p.id}`];
      if (val && stats[val] !== undefined) stats[val]++;
      if (val && statusHitung.includes(val)) counted++;
    });
    stats.pct = Math.round((counted / pList.length) * 100);
    return stats;
  }, [skemaPenilaian, currentFocusStudent]);

  const handlePrevFocusStudent = useCallback(() => {
    if (currentFocusStudentIndex > 0) {
      setFocusNisn(sortedStudents[currentFocusStudentIndex - 1].nisn);
    }
  }, [currentFocusStudentIndex, sortedStudents]);

  const handleNextFocusStudent = useCallback(() => {
    if (currentFocusStudentIndex >= 0 && currentFocusStudentIndex < sortedStudents.length - 1) {
      setFocusNisn(sortedStudents[currentFocusStudentIndex + 1].nisn);
    }
  }, [currentFocusStudentIndex, sortedStudents]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (gradeNoteState.isOpen) return;
      if (e.key === "Escape") {
        onClose();
        return;
      }
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        handlePrevFocusStudent();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        handleNextFocusStudent();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [gradeNoteState.isOpen, onClose, handlePrevFocusStudent, handleNextFocusStudent]);

  const applyLocalNilaiPatch = (nisn, patch) => {
    setKelas((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        siswa: prev.siswa.map((s) => {
          if (String(s.nisn) !== String(nisn)) return s;
          const nextNilai = { ...(s.nilai || {}) };
          Object.keys(patch).forEach((k) => {
            if (
              (patch[k] === null || patch[k] === "") &&
              (k.endsWith("_remedial") ||
                k.endsWith("_catatan") ||
                k.endsWith("_bonus") ||
                k === "_katrol" ||
                k === "_norm")
            ) {
              delete nextNilai[k];
            } else {
              nextNilai[k] = patch[k];
            }
          });
          return { ...s, nilai: nextNilai };
        }),
      };
    });
  };

  const handleGradeBlur = async (studentNisn, colId, value) => {
    const key = `${studentNisn}-${colId}`;
    if (debounceTimers.current[key]) {
      clearTimeout(debounceTimers.current[key]);
      delete debounceTimers.current[key];
    }

    const student = kelas?.siswa?.find((s) => String(s.nisn) === String(studentNisn));
    if (!student) return;
    const originalValue = student.nilai?.[colId] ?? null;
    const parsedValue = value === "" ? null : Number(value);

    if (parsedValue === originalValue) {
      setTemporaryScores((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      return;
    }

    if (parsedValue !== null && (isNaN(parsedValue) || parsedValue < 0 || parsedValue > 100)) {
      await alertAsync("Nilai harus berupa angka di antara 0 sampai 100!");
      return;
    }

    if (pendingRequests.current[key]) pendingRequests.current[key].abort();
    const controller = new AbortController();
    pendingRequests.current[key] = controller;
    const seq = (saveSeqRef.current[key] || 0) + 1;
    saveSeqRef.current[key] = seq;

    setSaveStatus((prev) => ({ ...prev, [key]: "saving" }));
    const payloadNilai = { [colId]: parsedValue };
    if (student.nilai?.[`${colId}_remedial`]) {
      payloadNilai[`${colId}_remedial`] = null;
    }

    try {
      const res = await fetch(`/api/kelas/${kelasId}/siswa/${studentNisn}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nilai: payloadNilai }),
        signal: controller.signal,
      });
      if (saveSeqRef.current[key] !== seq) return;
      if (!res.ok) throw new Error("Gagal menyimpan nilai");
      applyLocalNilaiPatch(studentNisn, payloadNilai);
      setTemporaryScores((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      setSaveStatus((prev) => ({ ...prev, [key]: "saved" }));
      setTimeout(() => {
        setSaveStatus((prev) => {
          if (prev[key] !== "saved") return prev;
          const next = { ...prev };
          delete next[key];
          return next;
        });
      }, 1500);
    } catch (err) {
      if (err?.name === "AbortError") return;
      setSaveStatus((prev) => ({ ...prev, [key]: "failed" }));
    }
  };

  const handleGradeChange = (studentNisn, colId, rawVal) => {
    let val = rawVal;
    if (val !== "") {
      val = val.replace(/[^0-9]/g, "");
      if (val !== "") {
        const num = parseInt(val, 10);
        val = num > 100 ? val.slice(0, 2) : num.toString();
      }
    }
    const key = `${studentNisn}-${colId}`;
    setTemporaryScores((prev) => ({ ...prev, [key]: val }));
    if (debounceTimers.current[key]) clearTimeout(debounceTimers.current[key]);
    debounceTimers.current[key] = setTimeout(() => {
      delete debounceTimers.current[key];
      handleGradeBlur(studentNisn, colId, val);
    }, 5000);
  };

  const handleRemedialGradeBlur = async (studentNisn, colId, value) => {
    const cellKey = `${studentNisn}-${colId}`;
    const remKey = `rem-${cellKey}`;
    if (debounceTimers.current[remKey]) {
      clearTimeout(debounceTimers.current[remKey]);
      delete debounceTimers.current[remKey];
    }

    const student = kelas?.siswa?.find((s) => String(s.nisn) === String(studentNisn));
    if (!student) return;

    const { activeRemedial } = getCellOriginalGrade(student, colId);
    const existingTes = activeRemedial?.nilaiTes !== undefined ? String(activeRemedial.nilaiTes) : "";
    const normalizedInput = value === null || value === undefined ? "" : String(value).trim();

    if (normalizedInput === existingTes) {
      setTemporaryRemedialScores((prev) => {
        const next = { ...prev };
        delete next[cellKey];
        return next;
      });
      return;
    }

    if (normalizedInput !== "") {
      const numVal = Number(normalizedInput);
      if (isNaN(numVal) || numVal < 0 || numVal > 100) {
        await alertAsync("Nilai tes remedial/pengayaan harus antara 0 sampai 100!");
        return;
      }
    }

    const payloadNilai = buildRemedialCellPayload({
      student,
      colId,
      tesInput: normalizedInput,
      skemaPenilaian: kelas?.skemaPenilaian || {},
    });
    if (!payloadNilai) {
      setTemporaryRemedialScores((prev) => {
        const next = { ...prev };
        delete next[cellKey];
        return next;
      });
      return;
    }

    if (pendingRequests.current[remKey]) pendingRequests.current[remKey].abort();
    const controller = new AbortController();
    pendingRequests.current[remKey] = controller;
    const seq = (saveSeqRef.current[remKey] || 0) + 1;
    saveSeqRef.current[remKey] = seq;

    setSaveStatus((prev) => ({ ...prev, [remKey]: "saving" }));
    try {
      const res = await fetch(`/api/kelas/${kelasId}/siswa/${studentNisn}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nilai: payloadNilai }),
        signal: controller.signal,
      });
      if (saveSeqRef.current[remKey] !== seq) return;
      if (!res.ok) throw new Error("Gagal menyimpan nilai remedial");
      applyLocalNilaiPatch(studentNisn, payloadNilai);
      setTemporaryRemedialScores((prev) => {
        const next = { ...prev };
        delete next[cellKey];
        return next;
      });
      setSaveStatus((prev) => ({ ...prev, [remKey]: "saved" }));
      setTimeout(() => {
        setSaveStatus((prev) => {
          if (prev[remKey] !== "saved") return prev;
          const next = { ...prev };
          delete next[remKey];
          return next;
        });
      }, 1500);
    } catch (err) {
      if (err?.name === "AbortError") return;
      setSaveStatus((prev) => ({ ...prev, [remKey]: "failed" }));
    }
  };

  const handleRemedialGradeChange = (studentNisn, colId, rawVal) => {
    let val = rawVal;
    if (val !== "") {
      val = val.replace(/[^0-9]/g, "");
      if (val !== "") {
        const num = parseInt(val, 10);
        val = num > 100 ? val.slice(0, 2) : num.toString();
      }
    }
    const cellKey = `${studentNisn}-${colId}`;
    const remKey = `rem-${cellKey}`;
    setTemporaryRemedialScores((prev) => ({ ...prev, [cellKey]: val }));
    if (debounceTimers.current[remKey]) clearTimeout(debounceTimers.current[remKey]);
    debounceTimers.current[remKey] = setTimeout(() => {
      delete debounceTimers.current[remKey];
      handleRemedialGradeBlur(studentNisn, colId, val);
    }, 5000);
  };

  const handleApplyPresensi = async (studentNisn, pertemuanId, nextStatus) => {
    if (isLocked || kelas?.archived) return;
    const key = `_presensi_${pertemuanId}`;
    const patch = { [key]: nextStatus === "" ? null : nextStatus };
    applyLocalNilaiPatch(studentNisn, patch);
    try {
      const res = await fetch(`/api/kelas/${kelasId}/siswa/${studentNisn}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nilai: patch }),
      });
      if (!res.ok) throw new Error("Gagal menyimpan presensi");
    } catch {
      triggerAlert("Gagal menyimpan presensi siswa.", null, { title: "Gagal", isDanger: true });
    }
  };

  const handleQuickStarDelta = async (student, delta) => {
    if (isLocked || kelas?.archived || !student) return;
    const currentTotal = getStudentTotalStarsCount(student.nilai);
    const newPoin = Math.max(0, currentTotal + delta);
    if (newPoin === currentTotal) return;

    const bonusPayload = {
      poin: newPoin,
      catatan: delta > 0 ? "Apresiasi Bonus Keaktifan Kelas ⭐" : "Penyesuaian Bonus Keaktifan Kelas ⭐",
      tanggal: new Date().toISOString().split("T")[0],
    };
    const patchNilai = { _kelas_bonus: bonusPayload };
    Object.keys(student.nilai || {}).forEach((k) => {
      if (k.endsWith("_bonus") && k !== "_kelas_bonus") {
        patchNilai[k] = null;
      }
    });
    applyLocalNilaiPatch(student.nisn, patchNilai);

    try {
      const res = await fetch(`/api/kelas/${kelasId}/siswa/${student.nisn}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nilai: patchNilai }),
      });
      if (!res.ok) throw new Error("Gagal menyimpan bintang keaktifan");
    } catch {
      triggerAlert("Gagal memperbarui bintang keaktifan.", null, { title: "Gagal", isDanger: true });
    }
  };

  const handleGradePaste = (e, studentNisn, colId) => {
    const pasted = e.clipboardData?.getData("text")?.trim();
    if (!pasted) return;
    if (/^\d{1,3}$/.test(pasted) && Number(pasted) <= 100) {
      e.preventDefault();
      handleGradeChange(studentNisn, colId, pasted);
    }
  };

  const handleSaveGradeNote = async (noteText) => {
    const { student, col } = gradeNoteState;
    if (!student || !col) return;
    const key = `${col.id}_catatan`;
    const patch = { [key]: noteText.trim() ? noteText.trim() : null };
    const res = await fetch(`/api/kelas/${kelasId}/siswa/${student.nisn}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nilai: patch }),
    });
    if (!res.ok) throw new Error("Gagal menyimpan catatan");
    applyLocalNilaiPatch(student.nisn, patch);
  };

  if (loading || loadError) {
    return (
      <div
        onClick={onClose}
        style={{
          position: "fixed",
          inset: 0,
          backgroundColor: "rgba(0,0,0,0.65)",
          backdropFilter: "blur(6px)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 99999,
          padding: "16px",
        }}
      >
        <div
          className="glass-card"
          onClick={(e) => e.stopPropagation()}
          style={{ width: "100%", maxWidth: "400px", padding: "28px", textAlign: "center" }}
        >
          {loading ? (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "12px" }}>
              <span
                className="spinner"
                style={{
                  width: "30px",
                  height: "30px",
                  border: "3px solid var(--primary)",
                  borderTopColor: "transparent",
                  borderRadius: "50%",
                  display: "inline-block",
                  animation: "spin 0.8s linear infinite",
                }}
              />
              <span style={{ fontSize: "0.88rem", fontWeight: "600", color: "var(--text-secondary)" }}>
                Memuat kartu nilai &amp; kehadiran siswa...
              </span>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <span style={{ fontSize: "0.9rem", color: "var(--danger)", fontWeight: "700" }}>{loadError}</span>
              <button type="button" onClick={onClose} className="btn btn-secondary">
                Tutup
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      <FocusStudentModal
        focusStudent={currentFocusStudent}
        currentFocusStudent={currentFocusStudent}
        currentFocusStudentIndex={currentFocusStudentIndex}
        sortedStudents={sortedStudents}
        returnToColumn={null}
        setReturnToColumn={() => {}}
        setFocusStudent={(s) => {
          if (!s) onClose();
          else setFocusNisn(s.nisn);
        }}
        setFocusColumn={() => {}}
        handlePrevFocusStudent={handlePrevFocusStudent}
        handleNextFocusStudent={handleNextFocusStudent}
        kelas={kelas}
        classInfo={{ id: kelas.id, nama: kelas.nama, mataPelajaran: kelas.mataPelajaran }}
        analyticsData={analyticsData}
        focusPresensiStats={focusPresensiStats}
        getStudentTotalStars={(s) => getStudentTotalStarsCount(s?.nilai)}
        getColScore={(student, col, temp) =>
          computeColScoreWithTemp(student, col, kelas?.skemaPenilaian || {}, temp)
        }
        focusStudentTab={focusStudentTab}
        setFocusStudentTab={setFocusStudentTab}
        flatGradeComponents={flatGradeComponents}
        temporaryScores={temporaryScores}
        temporaryRemedialScores={temporaryRemedialScores}
        saveStatus={saveStatus}
        isLocked={isLocked}
        handleGradeChange={handleGradeChange}
        handleGradeBlur={handleGradeBlur}
        handleRemedialGradeChange={handleRemedialGradeChange}
        handleRemedialGradeBlur={handleRemedialGradeBlur}
        handleGradePaste={handleGradePaste}
        openGradeNoteModal={(student, col) =>
          setGradeNoteState({
            isOpen: true,
            student,
            col,
            initialNote: student?.nilai?.[`${col.id}_catatan`] || "",
          })
        }
        handleQuickRemoveStar={(s) => handleQuickStarDelta(s, -1)}
        handleQuickAddStar={(s) => handleQuickStarDelta(s, 1)}
        triggerConfirm={triggerConfirm}
        triggerAlert={triggerAlert}
        handleApplyPresensi={handleApplyPresensi}
      />

      {gradeNoteState.isOpen && (
        <GradeNoteModal
          key={`${gradeNoteState.student?.nisn}-${gradeNoteState.col?.id}`}
          isOpen={gradeNoteState.isOpen}
          onClose={() => setGradeNoteState({ isOpen: false, student: null, col: null, initialNote: "" })}
          student={gradeNoteState.student}
          col={gradeNoteState.col}
          initialNote={gradeNoteState.initialNote}
          onSave={handleSaveGradeNote}
        />
      )}
    </>
  );
}
