"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import SaveStatusBadge from "@/components/SaveStatusBadge";
import {
  SCHOOL_DAYS,
  DAY_NAMES_ID,
  getLocalIsoDate,
  formatIndonesianFullDate,
  normalizeDayList,
  detectClassSchedulePatterns,
  buildWeeklyRoutineSummary,
} from "@/lib/weeklyPattern";

export default function TodayTeachingPanel({
  activeClasses = [],
  activityLogs = [],
  isLocked = false,
  onClassUpdated,
}) {
  const [selectedDay, setSelectedDay] = useState(null);
  const [showScheduleEditor, setShowScheduleEditor] = useState(false);
  const [busyKey, setBusyKey] = useState("");
  const [saveState, setSaveState] = useState("idle");
  const [errorMsg, setErrorMsg] = useState("");

  const [isDayOffToday, setIsDayOffToday] = useState(() => {
    try {
      if (typeof window === "undefined") return false;
      return (
        window.localStorage.getItem(`ceknilai_day_off_${getLocalIsoDate()}`) ===
        "1"
      );
    } catch {
      return false;
    }
  });

  const [dismissedNudgeIds, setDismissedNudgeIds] = useState(() => {
    try {
      if (typeof window === "undefined") return [];
      const raw = window.localStorage.getItem(
        `ceknilai_dismissed_nudges_${getLocalIsoDate()}`
      );
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const summary = useMemo(
    () =>
      buildWeeklyRoutineSummary(
        activeClasses,
        activityLogs,
        new Date(),
        selectedDay
      ),
    [activeClasses, activityLogs, selectedDay]
  );

  const classPatternsMap = useMemo(() => {
    const map = {};
    const now = new Date();
    for (const k of activeClasses) {
      if (!k || k.archived) continue;
      map[k.id] = detectClassSchedulePatterns(k, now);
    }
    return map;
  }, [activeClasses]);

  const visibleNudges = useMemo(
    () => summary.weeklyNudges.filter((n) => !dismissedNudgeIds.includes(n.id)),
    [summary.weeklyNudges, dismissedNudgeIds]
  );

  if (!Array.isArray(activeClasses) || activeClasses.length === 0) {
    return null;
  }

  const patchClassSkema = async (kelas, buildNextSkemaFn, key) => {
    if (isLocked) {
      setErrorMsg(
        "Akun sedang dalam mode baca saja (terkunci). Perubahan jadwal atau jurnal tidak dapat disimpan."
      );
      setSaveState("error");
      return false;
    }
    setBusyKey(key);
    setSaveState("saving");
    setErrorMsg("");

    const prevSkema = kelas.skemaPenilaian || {};
    const updatedSkema = buildNextSkemaFn(prevSkema);

    try {
      const res = await fetch(`/api/kelas/${kelas.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skemaPenilaian: updatedSkema }),
      });
      if (!res.ok) {
        throw new Error("Gagal menyimpan perubahan ke server.");
      }
      if (typeof onClassUpdated === "function") {
        onClassUpdated({ ...kelas, skemaPenilaian: updatedSkema });
      }
      setSaveState("saved");
      return true;
    } catch (err) {
      console.error("Failed updating class routine:", err);
      setSaveState("error");
      setErrorMsg(
        err?.message || "Gagal menyimpan perubahan. Silakan coba lagi."
      );
      return false;
    } finally {
      setBusyKey("");
    }
  };

  const handleQuickMarkTerlaksana = async (entry) => {
    const { kelas, todayPertemuan, lastMateri } = entry;
    await patchClassSkema(
      kelas,
      (prevSkema) => {
        const list = Array.isArray(prevSkema.pertemuan)
          ? prevSkema.pertemuan
          : [];
        if (todayPertemuan) {
          const nextStatus =
            todayPertemuan.statusJurnal === "terlaksana" ? "" : "terlaksana";
          return {
            ...prevSkema,
            pertemuan: list.map((p) =>
              String(p.id) === String(todayPertemuan.id)
                ? { ...p, statusJurnal: nextStatus }
                : p
            ),
          };
        }
        const newMeeting = {
          id: Date.now().toString(),
          nama: `Pert. ${list.length + 1}`,
          tanggal: summary.todayIso,
          materi: lastMateri || "",
          kegiatan: "",
          statusJurnal: "terlaksana",
        };
        return {
          ...prevSkema,
          pertemuan: [...list, newMeeting],
        };
      },
      `jurnal-${kelas.id}`
    );
  };

  const handleNudgeMarkTerlaksana = async (nudge) => {
    const targetClass = activeClasses.find(
      (k) => String(k.id) === String(nudge.kelasId)
    );
    if (!targetClass) return;
    await patchClassSkema(
      targetClass,
      (prevSkema) => {
        const list = Array.isArray(prevSkema.pertemuan)
          ? prevSkema.pertemuan
          : [];
        return {
          ...prevSkema,
          pertemuan: list.map((p) =>
            String(p.id) === String(nudge.pertemuanId)
              ? { ...p, statusJurnal: "terlaksana" }
              : p
          ),
        };
      },
      `nudge-${nudge.id}`
    );
  };

  const handlePinDay = async (kelas, dayId) => {
    await patchClassSkema(
      kelas,
      (prevSkema) => {
        const nextFixed = normalizeDayList([
          ...normalizeDayList(prevSkema.jadwalHari),
          dayId,
        ]);
        const nextHidden = normalizeDayList(prevSkema.jadwalHiddenDays).filter(
          (d) => d !== dayId
        );
        return {
          ...prevSkema,
          jadwalHari: nextFixed,
          jadwalHiddenDays: nextHidden,
        };
      },
      `pin-${kelas.id}-${dayId}`
    );
  };

  const handleHideDay = async (kelas, dayId) => {
    await patchClassSkema(
      kelas,
      (prevSkema) => {
        const nextFixed = normalizeDayList(prevSkema.jadwalHari).filter(
          (d) => d !== dayId
        );
        const nextHidden = normalizeDayList([
          ...normalizeDayList(prevSkema.jadwalHiddenDays),
          dayId,
        ]);
        return {
          ...prevSkema,
          jadwalHari: nextFixed,
          jadwalHiddenDays: nextHidden,
        };
      },
      `hide-${kelas.id}-${dayId}`
    );
  };

  const handleToggleScheduleDay = async (kelas, dayId) => {
    const pattern = classPatternsMap[kelas.id] || {
      fixedDays: [],
      hiddenDays: [],
      detectedDaysMap: {},
    };
    const isFixed = pattern.fixedDays.includes(dayId);
    const isDetected = Boolean(pattern.detectedDaysMap[dayId]);

    await patchClassSkema(
      kelas,
      (prevSkema) => {
        const currFixed = normalizeDayList(prevSkema.jadwalHari);
        const currHidden = normalizeDayList(prevSkema.jadwalHiddenDays);

        if (isFixed || isDetected) {
          const nextFixed = currFixed.filter((d) => d !== dayId);
          const nextHidden = isDetected
            ? normalizeDayList([...currHidden, dayId])
            : currHidden;
          return {
            ...prevSkema,
            jadwalHari: nextFixed,
            jadwalHiddenDays: nextHidden,
          };
        }

        return {
          ...prevSkema,
          jadwalHari: normalizeDayList([...currFixed, dayId]),
          jadwalHiddenDays: currHidden.filter((d) => d !== dayId),
        };
      },
      `day-${kelas.id}-${dayId}`
    );
  };

  const handleToggleDayOff = () => {
    const nextVal = !isDayOffToday;
    setIsDayOffToday(nextVal);
    try {
      const key = `ceknilai_day_off_${summary.todayIso}`;
      if (nextVal) {
        window.localStorage.setItem(key, "1");
      } else {
        window.localStorage.removeItem(key);
      }
    } catch {
      // Abaikan kegagalan localStorage
    }
  };

  const handleDismissNudge = (nudgeId) => {
    const next = Array.from(new Set([...dismissedNudgeIds, nudgeId]));
    setDismissedNudgeIds(next);
    try {
      window.localStorage.setItem(
        `ceknilai_dismissed_nudges_${summary.todayIso}`,
        JSON.stringify(next)
      );
    } catch {
      // Abaikan kegagalan localStorage
    }
  };

  const activeDayName = DAY_NAMES_ID[summary.effectiveDay] || "Senin";
  const showRestState = isDayOffToday && summary.isViewingToday;

  return (
    <section
      className="glass-card"
      aria-label="Mengajar dan rutinitas hari ini"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "16px",
        padding: "clamp(16px, 2.6vw, 22px)",
      }}
    >
      {/* Header Row */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: "12px",
        }}
      >
        <div style={{ flex: "1 1 260px", minWidth: 0 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              flexWrap: "wrap",
            }}
          >
            <h4
              style={{
                margin: 0,
                fontSize: "1.18rem",
                fontWeight: "800",
                color: "var(--text-primary)",
              }}
            >
              🗓️ Mengajar &amp; Rutinitas {summary.isViewingToday ? "Hari Ini" : `Hari ${activeDayName}`}
            </h4>
            <span
              style={{
                fontSize: "0.72rem",
                fontWeight: "700",
                padding: "2px 9px",
                borderRadius: "999px",
                backgroundColor: "var(--bg-tertiary)",
                border: "1px solid var(--border-color)",
                color: "var(--text-secondary)",
              }}
            >
              {formatIndonesianFullDate(new Date())}
            </span>
            <SaveStatusBadge
              status={saveState}
              idleLabel="Pola aktif"
              savedLabel="Tersimpan"
              compact
            />
          </div>
          <p
            style={{
              margin: "5px 0 0",
              fontSize: "0.8rem",
              color: "var(--text-secondary)",
              lineHeight: 1.45,
            }}
          >
            Daftar kelas dikenali otomatis dari pola pertemuan mingguan Anda atau
            hari yang Anda tandai — tanpa perlu isi jadwal rumit.
          </p>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            flexWrap: "wrap",
          }}
        >
          {summary.isViewingToday && (
            <button
              type="button"
              onClick={handleToggleDayOff}
              className="btn btn-secondary"
              style={{
                padding: "6px 12px",
                fontSize: "0.76rem",
                fontWeight: "700",
                minHeight: "34px",
                borderColor: isDayOffToday
                  ? "rgba(217, 119, 6, 0.45)"
                  : undefined,
                backgroundColor: isDayOffToday
                  ? "rgba(245, 158, 11, 0.14)"
                  : undefined,
                color: isDayOffToday ? "#d97706" : undefined,
              }}
            >
              {isDayOffToday ? "✓ Mode Libur Aktif" : "🏖️ Libur Hari Ini"}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowScheduleEditor((v) => !v)}
            className={showScheduleEditor ? "btn btn-primary" : "btn btn-secondary"}
            style={{
              padding: "6px 12px",
              fontSize: "0.76rem",
              fontWeight: "700",
              minHeight: "34px",
            }}
          >
            {showScheduleEditor ? "✕ Tutup Atur Hari" : "⚙️ Atur Hari"}
          </button>
        </div>
      </div>

      {/* Error Banner */}
      {errorMsg && (
        <div
          role="alert"
          style={{
            padding: "9px 12px",
            borderRadius: "var(--radius-sm)",
            backgroundColor: "var(--danger-glow)",
            border: "1px solid rgba(239, 68, 68, 0.35)",
            color: "var(--danger)",
            fontSize: "0.79rem",
            fontWeight: "700",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "8px",
          }}
        >
          <span>⚠️ {errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg("")}
            style={{
              background: "none",
              border: "none",
              color: "var(--danger)",
              cursor: "pointer",
              fontWeight: "800",
            }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Weekday Pill Strip */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "8px",
          flexWrap: "wrap",
        }}
      >
        <div
          style={{
            display: "flex",
            gap: "6px",
            flexWrap: "wrap",
            alignItems: "center",
          }}
        >
          {SCHOOL_DAYS.map((day) => {
            const isSelected = summary.effectiveDay === day.id;
            const isActualToday =
              !summary.isSunday && summary.todayDay === day.id;
            const count = summary.weekCounts[day.id] || 0;
            return (
              <button
                key={day.id}
                type="button"
                onClick={() => setSelectedDay(day.id)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  minHeight: "36px",
                  padding: "6px 12px",
                  borderRadius: "999px",
                  fontSize: "0.79rem",
                  fontWeight: "700",
                  fontFamily: "inherit",
                  cursor: "pointer",
                  transition: "all 0.15s ease",
                  border: isSelected
                    ? "1px solid var(--primary)"
                    : "1px solid var(--border-color)",
                  backgroundColor: isSelected
                    ? "var(--primary)"
                    : "var(--bg-tertiary)",
                  color: isSelected ? "#ffffff" : "var(--text-primary)",
                }}
              >
                {isActualToday && (
                  <span
                    aria-hidden="true"
                    title="Hari ini"
                    style={{
                      width: "6px",
                      height: "6px",
                      borderRadius: "50%",
                      backgroundColor: isSelected ? "#ffffff" : "var(--success)",
                      flexShrink: 0,
                    }}
                  />
                )}
                <span>{day.short}</span>
                {count > 0 && (
                  <span
                    style={{
                      minWidth: "18px",
                      height: "18px",
                      padding: "0 5px",
                      borderRadius: "999px",
                      fontSize: "0.68rem",
                      fontWeight: "800",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: isSelected
                        ? "rgba(255,255,255,0.24)"
                        : "var(--primary-glow)",
                      color: isSelected ? "#ffffff" : "var(--primary)",
                    }}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {summary.isSunday && (
          <span
            style={{
              fontSize: "0.75rem",
              fontWeight: "600",
              color: "var(--text-muted)",
              fontStyle: "italic",
            }}
          >
            Hari Minggu — menampilkan pratinjau jadwal {activeDayName}
          </span>
        )}
      </div>

      {/* Collapsible Inline Schedule Editor */}
      {showScheduleEditor && (
        <div
          className="animate-fade-in"
          style={{
            padding: "14px 16px",
            borderRadius: "var(--radius-md)",
            backgroundColor: "var(--bg-tertiary)",
            border: "1px solid var(--border-color)",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
          }}
        >
          <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)", lineHeight: 1.45 }}>
            <strong style={{ color: "var(--text-primary)" }}>
              Atur Hari Mengajar (Opsional):
            </strong>{" "}
            Ketuk hari untuk menjadikan jadwal tetap. Hari bertanda garis putus
            adalah hasil deteksi otomatis sistem.
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {activeClasses.map((kelas) => {
              const pat = classPatternsMap[kelas.id] || {
                fixedDays: [],
                detectedDaysMap: {},
              };
              return (
                <div
                  key={kelas.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "10px",
                    flexWrap: "wrap",
                    padding: "9px 12px",
                    borderRadius: "var(--radius-sm)",
                    backgroundColor: "var(--bg-secondary)",
                    border: "1px solid var(--border-color)",
                  }}
                >
                  <div style={{ minWidth: "150px", flex: "1 1 160px" }}>
                    <div
                      style={{
                        fontSize: "0.88rem",
                        fontWeight: "800",
                        color: "var(--text-primary)",
                      }}
                    >
                      {kelas.nama}
                    </div>
                    <div
                      style={{
                        fontSize: "0.73rem",
                        color: "var(--text-muted)",
                      }}
                    >
                      {kelas.mataPelajaran || "Mata Pelajaran"}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: "5px", flexWrap: "wrap" }}>
                    {SCHOOL_DAYS.map((day) => {
                      const isFixed = pat.fixedDays.includes(day.id);
                      const isDetected =
                        !isFixed && Boolean(pat.detectedDaysMap[day.id]);
                      const isBusy = busyKey === `day-${kelas.id}-${day.id}`;
                      return (
                        <button
                          key={day.id}
                          type="button"
                          disabled={isBusy || isLocked}
                          onClick={() => handleToggleScheduleDay(kelas, day.id)}
                          title={
                            isFixed
                              ? `Jadwal tetap ${day.full} (klik untuk hapus)`
                              : isDetected
                                ? `${pat.detectedDaysMap[day.id].reason} (klik untuk sembunyikan)`
                                : `Jadikan jadwal tetap ${day.full}`
                          }
                          style={{
                            minWidth: "44px",
                            minHeight: "34px",
                            padding: "4px 9px",
                            borderRadius: "8px",
                            fontSize: "0.74rem",
                            fontWeight: "700",
                            fontFamily: "inherit",
                            cursor: isLocked ? "not-allowed" : "pointer",
                            opacity: isBusy ? 0.65 : 1,
                            border: isFixed
                              ? "1px solid var(--primary)"
                              : isDetected
                                ? "1px dashed var(--primary)"
                                : "1px solid var(--border-color)",
                            backgroundColor: isFixed
                              ? "var(--primary)"
                              : isDetected
                                ? "var(--primary-glow)"
                                : "var(--bg-tertiary)",
                            color: isFixed
                              ? "#ffffff"
                              : isDetected
                                ? "var(--primary)"
                                : "var(--text-secondary)",
                          }}
                        >
                          {day.short}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Resting State or Cross-Class Cards */}
      {showRestState ? (
        <div
          style={{
            padding: "22px 18px",
            borderRadius: "var(--radius-md)",
            backgroundColor: "rgba(245, 158, 11, 0.08)",
            border: "1px dashed rgba(217, 119, 6, 0.35)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "12px",
          }}
        >
          <div style={{ fontSize: "0.86rem", color: "var(--text-primary)", lineHeight: 1.5, flex: "1 1 240px" }}>
            <strong style={{ color: "#d97706" }}>
              🏖️ Mode Libur / Tidak Mengajar Hari Ini aktif
            </strong>{" "}
            — saran jadwal diistirahatkan sementara tanpa mengubah pola mengajar
            Anda untuk minggu depan.
          </div>
          <button
            type="button"
            onClick={handleToggleDayOff}
            className="btn btn-secondary"
            style={{ padding: "7px 14px", fontSize: "0.8rem", fontWeight: "700" }}
          >
            Aktifkan Lagi
          </button>
        </div>
      ) : summary.dayClasses.length > 0 ? (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(270px, 1fr))",
            gap: "12px",
          }}
        >
          {summary.dayClasses.map((entry) => {
            const {
              kelas,
              isFixed,
              isAutoDetected,
              reason,
              lastMateri,
              todayPertemuan,
              attendanceSummary,
              statusJurnal,
            } = entry;
            const isTerlaksana = statusJurnal === "terlaksana";
            const isTugas = statusJurnal === "tugas";
            const isJurnalBusy = busyKey === `jurnal-${kelas.id}`;
            const isPinBusy = busyKey === `pin-${kelas.id}-${summary.effectiveDay}`;
            const isHideBusy = busyKey === `hide-${kelas.id}-${summary.effectiveDay}`;

            return (
              <div
                key={kelas.id}
                style={{
                  padding: "14px 16px",
                  borderRadius: "var(--radius-md)",
                  backgroundColor: "var(--bg-tertiary)",
                  border: isTerlaksana
                    ? "1px solid rgba(5, 150, 105, 0.4)"
                    : "1px solid var(--border-color)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "10px",
                }}
              >
                {/* Top Info */}
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: "8px",
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: "1.06rem",
                        fontWeight: "900",
                        color: "var(--text-primary)",
                        lineHeight: 1.2,
                      }}
                    >
                      {kelas.nama}
                    </div>
                    <div
                      style={{
                        fontSize: "0.76rem",
                        color: "var(--text-secondary)",
                        marginTop: "2px",
                      }}
                    >
                      {kelas.mataPelajaran || "Mata Pelajaran"} ·{" "}
                      {kelas.siswa?.length || 0} siswa
                    </div>
                  </div>
                  <span
                    style={{
                      fontSize: "0.68rem",
                      fontWeight: "700",
                      padding: "2px 8px",
                      borderRadius: "999px",
                      whiteSpace: "nowrap",
                      backgroundColor: isFixed
                        ? "var(--primary-glow)"
                        : "rgba(139, 92, 246, 0.14)",
                      color: isFixed ? "var(--primary)" : "#7c3aed",
                      border: isFixed
                        ? "1px solid rgba(59, 130, 246, 0.25)"
                        : "1px solid rgba(139, 92, 246, 0.3)",
                    }}
                  >
                    {isFixed ? "📌 Jadwal Tetap" : "✨ Pola Otomatis"}
                  </span>
                </div>

                {/* Explainable UI reason */}
                <div
                  style={{
                    fontSize: "0.73rem",
                    color: "var(--text-secondary)",
                    lineHeight: 1.4,
                  }}
                >
                  {reason}
                </div>

                {/* Today status strip */}
                {summary.isViewingToday && (
                  <div
                    style={{
                      padding: "7px 10px",
                      borderRadius: "var(--radius-sm)",
                      backgroundColor: "var(--bg-secondary)",
                      border: "1px solid var(--border-color)",
                      fontSize: "0.74rem",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: "6px",
                    }}
                  >
                    {todayPertemuan ? (
                      <>
                        <span
                          style={{
                            fontWeight: "700",
                            color:
                              attendanceSummary && attendanceSummary.filledCount > 0
                                ? "var(--success)"
                                : "#d97706",
                          }}
                        >
                          {attendanceSummary && attendanceSummary.filledCount > 0
                            ? `✅ ${attendanceSummary.hadirCount} hadir${
                                attendanceSummary.absentCount > 0
                                  ? ` · ${attendanceSummary.absentCount} tdk hadir`
                                  : ""
                              }`
                            : `⚠️ ${todayPertemuan.nama}: belum diabsen`}
                        </span>
                        <span
                          style={{
                            fontWeight: "700",
                            color: isTerlaksana
                              ? "#059669"
                              : isTugas
                                ? "#d97706"
                                : "var(--text-muted)",
                          }}
                        >
                          {isTerlaksana
                            ? "✓ Terlaksana"
                            : isTugas
                              ? "📝 Diganti Tugas"
                              : statusJurnal === "tidak_terlaksana"
                                ? "✕ Tdk Terlaksana"
                                : "Jurnal belum"}
                        </span>
                      </>
                    ) : (
                      <span style={{ color: "var(--text-muted)" }}>
                        Belum ada pertemuan hari ini
                        {lastMateri
                          ? ` · Materi terakhir: ${lastMateri.length > 26 ? `${lastMateri.slice(0, 26)}…` : lastMateri}`
                          : ""}
                      </span>
                    )}
                  </div>
                )}

                {/* Quick Actions */}
                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                  <Link
                    href={`/guru/kelas/${kelas.id}?action=focus-today`}
                    className="btn btn-primary"
                    style={{
                      flex: "1 1 85px",
                      padding: "7px 10px",
                      fontSize: "0.75rem",
                      fontWeight: "700",
                      justifyContent: "center",
                      textDecoration: "none",
                      minHeight: "36px",
                    }}
                  >
                    ✅ Absen
                  </Link>
                  {summary.isViewingToday && (
                    <button
                      type="button"
                      disabled={isJurnalBusy || isLocked}
                      onClick={() => handleQuickMarkTerlaksana(entry)}
                      style={{
                        flex: "1 1 110px",
                        padding: "7px 10px",
                        borderRadius: "var(--radius-sm)",
                        fontSize: "0.75rem",
                        fontWeight: "700",
                        fontFamily: "inherit",
                        cursor: isLocked ? "not-allowed" : "pointer",
                        opacity: isJurnalBusy || isLocked ? 0.65 : 1,
                        minHeight: "36px",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "4px",
                        backgroundColor: isTerlaksana
                          ? "#059669"
                          : "var(--bg-secondary)",
                        border: isTerlaksana
                          ? "1px solid #059669"
                          : "1px solid rgba(5, 150, 105, 0.4)",
                        color: isTerlaksana ? "#ffffff" : "#059669",
                      }}
                    >
                      {isJurnalBusy
                        ? "⏳..."
                        : isTerlaksana
                          ? "✓ Terlaksana"
                          : "✓ Jurnal"}
                    </button>
                  )}
                  <Link
                    href={`/guru/kelas/${kelas.id}?action=jurnal`}
                    className="btn btn-secondary"
                    style={{
                      padding: "7px 10px",
                      fontSize: "0.75rem",
                      fontWeight: "700",
                      textDecoration: "none",
                      minHeight: "36px",
                      justifyContent: "center",
                    }}
                    title="Buka Jurnal Mengajar lengkap"
                  >
                    📖
                  </Link>
                  <Link
                    href={`/guru/kelas/${kelas.id}`}
                    className="btn btn-secondary"
                    style={{
                      padding: "7px 10px",
                      fontSize: "0.75rem",
                      fontWeight: "700",
                      textDecoration: "none",
                      minHeight: "36px",
                      justifyContent: "center",
                    }}
                    title="Buka Buku Nilai"
                  >
                    📝 Nilai
                  </Link>
                </div>

                {/* Progressive Setup Confirmation Row for Auto-Detected Classes */}
                {isAutoDetected && (
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "6px",
                      flexWrap: "wrap",
                      paddingTop: "8px",
                      borderTop: "1px dashed var(--border-color)",
                    }}
                  >
                    <button
                      type="button"
                      disabled={isPinBusy || isLocked}
                      onClick={() => handlePinDay(kelas, summary.effectiveDay)}
                      style={{
                        background: "none",
                        border: "none",
                        padding: "2px 0",
                        fontSize: "0.72rem",
                        fontWeight: "800",
                        color: "#059669",
                        cursor: isLocked ? "not-allowed" : "pointer",
                        fontFamily: "inherit",
                      }}
                    >
                      {isPinBusy ? "Menyimpan..." : "✓ Jadikan jadwal tetap"}
                    </button>
                    <button
                      type="button"
                      disabled={isHideBusy || isLocked}
                      onClick={() => handleHideDay(kelas, summary.effectiveDay)}
                      style={{
                        background: "none",
                        border: "none",
                        padding: "2px 0",
                        fontSize: "0.72rem",
                        fontWeight: "700",
                        color: "var(--text-muted)",
                        cursor: isLocked ? "not-allowed" : "pointer",
                        fontFamily: "inherit",
                      }}
                    >
                      {isHideBusy ? "Menyimpan..." : "✕ Bukan hari ini"}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div
          style={{
            padding: "24px 18px",
            borderRadius: "var(--radius-md)",
            backgroundColor: "var(--bg-tertiary)",
            border: "1.5px dashed var(--border-color)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            textAlign: "center",
            gap: "10px",
          }}
        >
          <div style={{ fontSize: "1.9rem" }}>🧭</div>
          <div
            style={{
              fontSize: "0.94rem",
              fontWeight: "800",
              color: "var(--text-primary)",
            }}
          >
            {summary.hasAnyScheduleOrPattern
              ? `Belum ada jadwal mengajar terdeteksi untuk hari ${activeDayName}`
              : "Pola Mengajar Sedang Dipelajari Secara Otomatis"}
          </div>
          <p
            style={{
              margin: 0,
              fontSize: "0.8rem",
              color: "var(--text-secondary)",
              maxWidth: "480px",
              lineHeight: 1.5,
            }}
          >
            {summary.hasAnyScheduleOrPattern
              ? "Pilih hari lain di atas untuk melihat kelas terjadwal, atau tandai hari mengajar secara manual bila ada perubahan."
              : "Gunakan presensi seperti biasa selama 2 minggu dan CekNilai akan otomatis mengenali jadwal mingguan Anda. Ingin langsung tampil hari ini?"}
          </p>
          <button
            type="button"
            onClick={() => setShowScheduleEditor(true)}
            className="btn btn-secondary"
            style={{
              padding: "8px 16px",
              fontSize: "0.8rem",
              fontWeight: "700",
              marginTop: "2px",
            }}
          >
            ⚙️ Tandai Hari Mengajar (5 Detik)
          </button>
        </div>
      )}

      {/* Weekly Gentle Nudges Strip (Max 3) */}
      {!showRestState && visibleNudges.length > 0 && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "8px",
            paddingTop: "8px",
            borderTop: "1px solid var(--border-color)",
          }}
        >
          <div
            style={{
              fontSize: "0.78rem",
              fontWeight: "800",
              color: "var(--text-secondary)",
              textTransform: "uppercase",
              letterSpacing: "0.04em",
            }}
          >
            💡 Saran Rutinitas Minggu Ini ({visibleNudges.length})
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))",
              gap: "10px",
            }}
          >
            {visibleNudges.map((nudge) => {
              const isBusy = busyKey === `nudge-${nudge.id}`;
              return (
                <div
                  key={nudge.id}
                  style={{
                    padding: "12px 14px",
                    borderRadius: "var(--radius-sm)",
                    backgroundColor: "var(--bg-secondary)",
                    border: "1px solid var(--border-color)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "7px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      gap: "8px",
                    }}
                  >
                    <div
                      style={{
                        fontSize: "0.84rem",
                        fontWeight: "800",
                        color: "var(--text-primary)",
                        lineHeight: 1.35,
                      }}
                    >
                      {nudge.icon} {nudge.title}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDismissNudge(nudge.id)}
                      aria-label={`Sembunyikan saran ${nudge.title}`}
                      title="Sembunyikan untuk hari ini"
                      style={{
                        background: "none",
                        border: "none",
                        color: "var(--text-muted)",
                        cursor: "pointer",
                        fontSize: "0.82rem",
                        padding: "0 2px",
                        flexShrink: 0,
                      }}
                    >
                      ✕
                    </button>
                  </div>
                  <div
                    style={{
                      fontSize: "0.77rem",
                      color: "var(--text-secondary)",
                      lineHeight: 1.4,
                    }}
                  >
                    {nudge.desc}
                  </div>
                  <div
                    style={{
                      fontSize: "0.71rem",
                      color: "var(--text-muted)",
                      fontStyle: "italic",
                    }}
                  >
                    {nudge.reason}
                  </div>
                  <div
                    style={{
                      display: "flex",
                      gap: "6px",
                      flexWrap: "wrap",
                      marginTop: "auto",
                      paddingTop: "4px",
                    }}
                  >
                    {nudge.type === "unmarked_jurnal" && (
                      <button
                        type="button"
                        disabled={isBusy || isLocked}
                        onClick={() => handleNudgeMarkTerlaksana(nudge)}
                        style={{
                          padding: "5px 10px",
                          borderRadius: "7px",
                          fontSize: "0.73rem",
                          fontWeight: "700",
                          fontFamily: "inherit",
                          cursor: isLocked ? "not-allowed" : "pointer",
                          backgroundColor: "#059669",
                          border: "1px solid #059669",
                          color: "#ffffff",
                          opacity: isBusy || isLocked ? 0.65 : 1,
                        }}
                      >
                        {isBusy ? "⏳..." : "✓ Tandai Terlaksana"}
                      </button>
                    )}
                    <Link
                      href={nudge.href}
                      className="btn btn-secondary"
                      style={{
                        padding: "5px 10px",
                        fontSize: "0.73rem",
                        fontWeight: "700",
                        textDecoration: "none",
                      }}
                    >
                      {nudge.actionLabel || "Buka →"}
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
