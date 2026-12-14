"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import UserAvatar from "@/components/UserAvatar";
import PhotoCropUploadModal from "@/components/PhotoCropUploadModal";
import { usePrivacyMask } from "@/components/PrivacyMaskContext";
import { useConfirm } from "@/components/ConfirmProvider";
import { isTemporaryNisn } from "@/lib/studentIdentity";
import { matchPhotoFilenameToStudent } from "@/lib/avatarHelpers";
import { compressImageToSquareWebp } from "@/lib/imageCropCompress";

function PolicySwitchRow({
  title,
  description,
  checked,
  disabled,
  loading,
  onToggle,
  activeColor = "#10b981",
  activeStatusText = "Aktif",
  inactiveStatusText = "Nonaktif",
}) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        gap: "12px",
        minHeight: "44px",
      }}
    >
      <div style={{ flex: "1 1 220px", minWidth: 0 }}>
        <div style={{ fontSize: "0.84rem", fontWeight: "700", color: "var(--text-primary)", lineHeight: 1.35 }}>
          {title}
        </div>
        {description && (
          <div style={{ fontSize: "0.76rem", color: "var(--text-secondary)", marginTop: "2px", lineHeight: 1.45 }}>
            {description}
          </div>
        )}
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-busy={loading}
        disabled={disabled || loading}
        onClick={onToggle}
        className={`spm-switch-btn${loading ? " is-loading" : ""}`}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "8px",
          padding: "6px 8px 6px 10px",
          minHeight: "38px",
          borderRadius: "10px",
          border: loading ? `1px solid ${activeColor}` : "1px solid var(--border-color)",
          backgroundColor: "var(--bg-secondary)",
          cursor: loading ? "wait" : disabled ? "not-allowed" : "pointer",
          opacity: loading ? 0.92 : disabled ? 0.55 : 1,
          flexShrink: 0,
          transition: "border-color 0.15s ease, opacity 0.15s ease",
        }}
      >
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "flex-end",
            gap: "5px",
            fontSize: "0.74rem",
            fontWeight: "700",
            color: loading ? activeColor : checked ? activeColor : "var(--text-muted)",
            minWidth: "48px",
            whiteSpace: "nowrap",
          }}
        >
          {loading ? (
            <>
              <span
                aria-hidden="true"
                className="spm-spinner"
                style={{ borderTopColor: activeColor }}
              />
              <span>Menyimpan...</span>
            </>
          ) : checked ? (
            activeStatusText
          ) : (
            inactiveStatusText
          )}
        </span>
        <span
          aria-hidden="true"
          style={{
            position: "relative",
            width: "40px",
            height: "22px",
            borderRadius: "999px",
            backgroundColor: checked ? activeColor : "rgba(148, 163, 184, 0.45)",
            transition: "background-color 0.18s ease",
            flexShrink: 0,
          }}
        >
          <span
            style={{
              position: "absolute",
              top: "2px",
              left: "2px",
              width: "18px",
              height: "18px",
              borderRadius: "50%",
              backgroundColor: "#ffffff",
              boxShadow: "0 1px 3px rgba(0, 0, 0, 0.25)",
              transform: checked ? "translateX(18px)" : "translateX(0px)",
              transition: "transform 0.18s ease",
            }}
          />
        </span>
      </button>
    </div>
  );
}

export default function StudentPhotoManagerModal({
  isOpen,
  onClose,
  kelas,
  isLocked = false,
  onStudentsUpdated,
  onSkemaUpdated,
}) {
  const { maskName, maskNisn, isPrivacyMasked } = usePrivacyMask();
  const { alertAsync, confirmAsync } = useConfirm();
  const bulkFileInputRef = useRef(null);

  const [searchTerm, setSearchTerm] = useState("");
  const [filterMode, setFilterMode] = useState("all"); // 'all' | 'missing' | 'student_uploaded'
  const [policyExpanded, setPolicyExpanded] = useState(false);
  const [bulkExpanded, setBulkExpanded] = useState(false);
  const [savingToggleKey, setSavingToggleKey] = useState(null);
  const [optimisticSkema, setOptimisticSkema] = useState(null);
  const [busyNisn, setBusyNisn] = useState(null);
  const [cropTargetStudent, setCropTargetStudent] = useState(null);

  const [bulkQueue, setBulkQueue] = useState([]); // { file, student, matchType }
  const [bulkUnmatched, setBulkUnmatched] = useState([]); // file names
  const [bulkUploading, setBulkUploading] = useState(false);
  const [bulkProgress, setBulkProgress] = useState({ done: 0, total: 0, success: 0, failed: 0 });

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !cropTargetStudent && !bulkUploading) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose, cropTargetStudent, bulkUploading]);

  const students = useMemo(() => (Array.isArray(kelas?.siswa) ? kelas.siswa : []), [kelas]);
  const validStudents = useMemo(
    () => students.filter((s) => !isTemporaryNisn(s.nisn)),
    [students]
  );

  const effectiveSkema = optimisticSkema ?? kelas?.skemaPenilaian;
  const allowStudentUpload = Boolean(effectiveSkema?.allowStudentPhotoUpload);
  const requireStudentPhoto = Boolean(effectiveSkema?.requireStudentPhoto);
  const requireFormalPhoto = effectiveSkema?.requireFormalPhoto !== false;
  const isReadOnly = Boolean(kelas?.archived) || Boolean(isLocked);

  const stats = useMemo(() => {
    let withPhoto = 0;
    let studentUploaded = 0;
    students.forEach((s) => {
      if (s.fotoUrl) {
        withPhoto += 1;
        if (s.fotoSource === "siswa") studentUploaded += 1;
      }
    });
    return { total: students.length, withPhoto, studentUploaded };
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return students.filter((s) => {
      if (filterMode === "missing" && s.fotoUrl) return false;
      if (filterMode === "student_uploaded" && !(s.fotoUrl && s.fotoSource === "siswa")) {
        return false;
      }
      if (!q) return true;
      return (
        String(s.nama || "").toLowerCase().includes(q) ||
        String(s.nisn || "").toLowerCase().includes(q)
      );
    });
  }, [students, searchTerm, filterMode]);

  if (!isOpen || !kelas || typeof document === "undefined") return null;

  const patchStudentLocal = (targetNisn, patch) => {
    const nextStudents = students.map((s) =>
      String(s.nisn) === String(targetNisn) ? { ...s, ...patch } : s
    );
    onStudentsUpdated?.(nextStudents);
  };

  const updatePhotoSkemaPatch = async (toggleKey, patch) => {
    if (isReadOnly || savingToggleKey) return;
    const nextSkema = {
      ...(kelas.skemaPenilaian || {}),
      ...patch,
    };
    setSavingToggleKey(toggleKey);
    setOptimisticSkema(nextSkema);
    try {
      const res = await fetch(`/api/kelas/${kelas.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skemaPenilaian: nextSkema }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Gagal mengubah pengaturan foto siswa.");
      onSkemaUpdated?.(data?.kelas?.skemaPenilaian || nextSkema);
    } catch (err) {
      setOptimisticSkema(null);
      await alertAsync(err?.message || "Gagal memperbarui pengaturan.", { isDanger: true });
    } finally {
      setOptimisticSkema(null);
      setSavingToggleKey(null);
    }
  };

  const handleToggleAllowStudent = () => {
    const nextVal = !allowStudentUpload;
    return updatePhotoSkemaPatch(
      "allowStudentPhotoUpload",
      nextVal
        ? { allowStudentPhotoUpload: true }
        : { allowStudentPhotoUpload: false, requireStudentPhoto: false }
    );
  };

  const handleToggleRequirePhoto = () =>
    updatePhotoSkemaPatch("requireStudentPhoto", { requireStudentPhoto: !requireStudentPhoto });

  const handleToggleRequireFormal = () =>
    updatePhotoSkemaPatch("requireFormalPhoto", { requireFormalPhoto: !requireFormalPhoto });

  const uploadSingleStudentPhoto = async (nisn, compressedFile) => {
    const fd = new FormData();
    fd.append("nisn", nisn);
    fd.append("lock", "true");
    fd.append("file", compressedFile);

    const res = await fetch(`/api/kelas/${kelas.id}/siswa/foto`, {
      method: "POST",
      body: fd,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Gagal mengunggah foto siswa.");
    patchStudentLocal(nisn, {
      fotoUrl: data.fotoUrl,
      fotoSource: data.fotoSource || "guru",
      fotoLocked: Boolean(data.fotoLocked),
    });
    return data;
  };

  const handleToggleLock = async (student) => {
    if (isReadOnly || busyNisn || isTemporaryNisn(student.nisn)) return;
    setBusyNisn(student.nisn);
    try {
      const res = await fetch(`/api/kelas/${kelas.id}/siswa/foto`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nisn: student.nisn, locked: !student.fotoLocked }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Gagal mengubah kunci foto.");
      patchStudentLocal(student.nisn, { fotoLocked: Boolean(data.fotoLocked) });
    } catch (err) {
      await alertAsync(err?.message || "Gagal memperbarui status kunci.", { isDanger: true });
    } finally {
      setBusyNisn(null);
    }
  };

  const handleDeleteStudentPhoto = async (student, lockAfterDelete = false) => {
    if (isReadOnly || busyNisn || isTemporaryNisn(student.nisn)) return;
    const ok = await confirmAsync(
      lockAfterDelete
        ? `Hapus foto "${student.nama}" dan kunci agar siswa tidak dapat mengunggah foto mandiri?`
        : `Hapus foto profil "${student.nama}"?`
    );
    if (!ok) return;

    setBusyNisn(student.nisn);
    try {
      const res = await fetch(`/api/kelas/${kelas.id}/siswa/foto`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nisn: student.nisn, lockAfterDelete }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Gagal menghapus foto siswa.");
      patchStudentLocal(student.nisn, {
        fotoUrl: null,
        fotoSource: "guru",
        fotoLocked: Boolean(data.fotoLocked),
      });
    } catch (err) {
      await alertAsync(err?.message || "Gagal menghapus foto.", { isDanger: true });
    } finally {
      setBusyNisn(null);
    }
  };

  const handleBulkFilesSelected = (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;

    const matched = [];
    const unmatched = [];
    const usedNisns = new Set();

    files.forEach((file) => {
      if (!file.type.startsWith("image/")) {
        unmatched.push(`${file.name} (bukan gambar)`);
        return;
      }
      const res = matchPhotoFilenameToStudent(file.name, validStudents);
      if (res && !usedNisns.has(res.student.nisn)) {
        usedNisns.add(res.student.nisn);
        matched.push({ file, student: res.student, matchType: res.matchType });
      } else if (res) {
        unmatched.push(`${file.name} (duplikat siswa)`);
      } else {
        unmatched.push(file.name);
      }
    });

    setBulkQueue(matched);
    setBulkUnmatched(unmatched);
    setBulkProgress({ done: 0, total: matched.length, success: 0, failed: 0 });
  };

  const handleStartBulkUpload = async () => {
    if (bulkUploading || bulkQueue.length === 0 || isReadOnly) return;
    setBulkUploading(true);

    let done = 0;
    let success = 0;
    let failed = 0;
    const total = bulkQueue.length;
    const latestUpdates = new Map();

    setBulkProgress({ done: 0, total, success: 0, failed: 0 });

    const CHUNK_SIZE = 3;
    for (let i = 0; i < bulkQueue.length; i += CHUNK_SIZE) {
      const chunk = bulkQueue.slice(i, i + CHUNK_SIZE);
      await Promise.all(
        chunk.map(async ({ file, student }) => {
          try {
            const compressed = await compressImageToSquareWebp(file, {
              size: 256,
              quality: 0.8,
              portraitBias: true,
            });
            const fd = new FormData();
            fd.append("nisn", student.nisn);
            fd.append("lock", "true");
            fd.append("file", compressed.file);

            const res = await fetch(`/api/kelas/${kelas.id}/siswa/foto`, {
              method: "POST",
              body: fd,
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok) {
              success += 1;
              latestUpdates.set(String(student.nisn), {
                fotoUrl: data.fotoUrl,
                fotoSource: data.fotoSource || "guru",
                fotoLocked: Boolean(data.fotoLocked),
              });
            } else {
              failed += 1;
            }
          } catch (_) {
            failed += 1;
          } finally {
            done += 1;
            setBulkProgress({ done, total, success, failed });
          }
        })
      );
    }

    if (latestUpdates.size > 0) {
      const mergedStudents = students.map((s) => {
        const u = latestUpdates.get(String(s.nisn));
        return u ? { ...s, ...u } : s;
      });
      onStudentsUpdated?.(mergedStudents);
    }

    setBulkUploading(false);
    setBulkQueue([]);
    await alertAsync(
      `Unggah massal selesai: ${success} berhasil${failed > 0 ? `, ${failed} gagal` : ""}.`
    );
  };

  const missingCount = Math.max(0, stats.total - stats.withPhoto);
  const photoPct = stats.total > 0 ? Math.round((stats.withPhoto / stats.total) * 100) : 0;
  const showBulkPanel =
    bulkExpanded || bulkUploading || bulkQueue.length > 0 || bulkUnmatched.length > 0;
  const bulkPct =
    bulkProgress.total > 0
      ? Math.round((bulkProgress.done / bulkProgress.total) * 100)
      : 0;

  return createPortal(
    <>
      <div
        onClick={() => !bulkUploading && !cropTargetStudent && onClose()}
        className="animate-fade-in spm-overlay"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="glass-card spm-card"
        >
          {/* Header */}
          <div className="spm-header">
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <h3 className="spm-title">
                  📷 Kelola Foto Profil Siswa — {kelas.nama}
                </h3>
                {isReadOnly && (
                  <span
                    style={{
                      fontSize: "0.7rem",
                      fontWeight: "700",
                      padding: "2px 8px",
                      borderRadius: "999px",
                      backgroundColor: "rgba(245, 158, 11, 0.14)",
                      color: "#b45309",
                    }}
                  >
                    🔒 Mode Baca
                  </span>
                )}
              </div>

              <div
                style={{
                  marginTop: "6px",
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  flexWrap: "wrap",
                }}
              >
                <div
                  aria-label={`${photoPct}% siswa sudah memiliki foto`}
                  style={{
                    width: "96px",
                    height: "6px",
                    borderRadius: "999px",
                    backgroundColor: "var(--border-color)",
                    overflow: "hidden",
                    flexShrink: 0,
                  }}
                >
                  <div
                    style={{
                      width: `${photoPct}%`,
                      height: "100%",
                      borderRadius: "999px",
                      backgroundColor: photoPct === 100 ? "#10b981" : "var(--primary)",
                      transition: "width 0.25s ease",
                    }}
                  />
                </div>
                <p style={{ margin: 0, fontSize: "0.78rem", color: "var(--text-secondary)", lineHeight: 1.35 }}>
                  <strong style={{ color: "var(--text-primary)" }}>
                    {stats.withPhoto}/{stats.total}
                  </strong>{" "}
                  siswa berfoto ({photoPct}%) •{" "}
                  <strong style={{ color: "var(--primary)" }}>1 foto berlaku di seluruh mapel</strong>
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={bulkUploading}
              onClick={onClose}
              aria-label="Tutup pengelola foto siswa"
              className="spm-close-btn"
            >
              ✕
            </button>
          </div>

          {/* Controls */}
          <div className="spm-controls">
            <input
              ref={bulkFileInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handleBulkFilesSelected}
              style={{ display: "none" }}
            />

            {/* Quick action bar: collapses policy & bulk upload by default */}
            <div className="spm-quickbar">
              <button
                type="button"
                aria-expanded={policyExpanded}
                onClick={() => setPolicyExpanded((prev) => !prev)}
                className={`spm-quickbar-btn spm-quickbar-policy ${policyExpanded ? "is-open" : ""}`}
              >
                <span className="spm-quickbar-summary">
                  <span>⚙️ Izin Siswa:</span>
                  <span
                    className="spm-summary-pill"
                    style={{
                      backgroundColor: allowStudentUpload
                        ? "rgba(16, 185, 129, 0.14)"
                        : "var(--bg-secondary)",
                      color: allowStudentUpload ? "#059669" : "var(--text-secondary)",
                    }}
                  >
                    {allowStudentUpload ? "Diizinkan" : "Hanya Guru"}
                  </span>
                  {allowStudentUpload && (
                    <>
                      <span
                        className="spm-summary-pill"
                        style={{
                          backgroundColor: requireStudentPhoto
                            ? "rgba(245, 158, 11, 0.16)"
                            : "var(--bg-secondary)",
                          color: requireStudentPhoto ? "#b45309" : "var(--text-secondary)",
                        }}
                      >
                        {requireStudentPhoto ? "🔒 Wajib Cek Nilai" : "Opsional"}
                      </span>
                      <span
                        className="spm-summary-pill"
                        style={{
                          backgroundColor: requireFormalPhoto
                            ? "rgba(59, 130, 246, 0.14)"
                            : "var(--bg-secondary)",
                          color: requireFormalPhoto ? "var(--primary)" : "var(--text-secondary)",
                        }}
                      >
                        {requireFormalPhoto ? "🤖 AI Formal" : "Pose Bebas"}
                      </span>
                    </>
                  )}
                </span>
                <span className="spm-chevron-label">
                  {policyExpanded ? "Tutup ▴" : "Atur ▾"}
                </span>
              </button>

              <button
                type="button"
                aria-expanded={showBulkPanel}
                onClick={() => setBulkExpanded((prev) => !prev)}
                className={`spm-quickbar-btn spm-quickbar-bulk ${showBulkPanel ? "is-open" : ""}`}
              >
                <span>
                  📂 Upload Massal
                  {bulkQueue.length > 0 ? ` (${bulkQueue.length} siap)` : ""}
                </span>
                <span className="spm-chevron-label">
                  {showBulkPanel ? "▴" : "▾"}
                </span>
              </button>
            </div>

            {/* Collapsible Policy Settings Drawer */}
            {policyExpanded && (
              <div className="spm-drawer">
                <PolicySwitchRow
                  title="🧑‍🎓 Izinkan siswa mengunggah foto profil sendiri"
                  description="Siswa di Portal Siswa dapat mengganti foto 1× setiap 7 hari. Foto yang Anda unggah atau kunci (🔒) tetap terlindungi."
                  checked={allowStudentUpload}
                  disabled={isReadOnly || (Boolean(savingToggleKey) && savingToggleKey !== "allowStudentPhotoUpload")}
                  loading={savingToggleKey === "allowStudentPhotoUpload"}
                  onToggle={handleToggleAllowStudent}
                  activeColor="#10b981"
                  activeStatusText="Aktif"
                  inactiveStatusText="Nonaktif"
                />

                {allowStudentUpload && (
                  <div
                    style={{
                      paddingTop: "10px",
                      borderTop: "1px dashed var(--border-color)",
                      display: "flex",
                      flexDirection: "column",
                      gap: "10px",
                    }}
                  >
                    <PolicySwitchRow
                      title="🔒 Wajibkan unggah foto sebelum bisa cek nilai"
                      description="Siswa yang belum punya foto diminta unggah/ambil foto terlebih dahulu sebelum rapor kelas tampil."
                      checked={requireStudentPhoto}
                      disabled={isReadOnly || (Boolean(savingToggleKey) && savingToggleKey !== "requireStudentPhoto")}
                      loading={savingToggleKey === "requireStudentPhoto"}
                      onToggle={handleToggleRequirePhoto}
                      activeColor="#d97706"
                      activeStatusText="Wajib"
                      inactiveStatusText="Opsional"
                    />

                    <PolicySwitchRow
                      title="🤖 Deteksi otomatis pose formal (AI)"
                      description="Tolak otomatis foto non-formal (kartun, meme, pose santai, foto beramai-ramai, atau wajah tertutup)."
                      checked={requireFormalPhoto}
                      disabled={isReadOnly || (Boolean(savingToggleKey) && savingToggleKey !== "requireFormalPhoto")}
                      loading={savingToggleKey === "requireFormalPhoto"}
                      onToggle={handleToggleRequireFormal}
                      activeColor="#2563eb"
                      activeStatusText="Wajib Formal"
                      inactiveStatusText="Bebas"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Collapsible Bulk Upload Drawer */}
            {showBulkPanel && (
              <div className="spm-drawer spm-bulk-drawer">
                <div className="spm-bulk-header">
                  <div style={{ flex: "1 1 240px", minWidth: 0 }}>
                    <div style={{ fontSize: "0.84rem", fontWeight: "700", color: "var(--text-primary)" }}>
                      📂 Upload Massal Pas Foto
                    </div>
                    <div style={{ fontSize: "0.76rem", color: "var(--text-secondary)", marginTop: "3px", lineHeight: 1.45 }}>
                      Namai file sesuai NISN (<code className="spm-code">0081234567.jpg</code>) atau nama siswa (
                      <code className="spm-code">Budi Santoso.jpg</code>), lalu pilih banyak sekaligus.
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isReadOnly || bulkUploading || validStudents.length === 0}
                    onClick={() => bulkFileInputRef.current?.click()}
                    className="btn btn-secondary spm-bulk-pick-btn"
                  >
                    📁 Pilih Banyak Foto
                  </button>
                </div>

                {(bulkQueue.length > 0 || bulkUnmatched.length > 0) && (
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
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "8px",
                        flexWrap: "wrap",
                      }}
                    >
                      <div style={{ fontSize: "0.78rem", color: "var(--text-primary)" }}>
                        <strong style={{ color: "#059669" }}>✓ {bulkQueue.length} file cocok</strong>
                        {bulkUnmatched.length > 0 && (
                          <span style={{ color: "#d97706", marginLeft: "8px" }}>
                            • {bulkUnmatched.length} tidak cocok ({bulkUnmatched.slice(0, 3).join(", ")}
                            {bulkUnmatched.length > 3 ? ", ..." : ""})
                          </span>
                        )}
                      </div>
                      {bulkQueue.length > 0 && (
                        <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                          {!bulkUploading && (
                            <button
                              type="button"
                              onClick={() => {
                                setBulkQueue([]);
                                setBulkUnmatched([]);
                              }}
                              style={{
                                background: "none",
                                border: "none",
                                padding: "6px 8px",
                                fontSize: "0.78rem",
                                color: "var(--text-muted)",
                                cursor: "pointer",
                              }}
                            >
                              Batal
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={bulkUploading}
                            onClick={handleStartBulkUpload}
                            className="btn btn-primary"
                            style={{ padding: "7px 14px", fontSize: "0.8rem", fontWeight: "700", minHeight: "36px" }}
                          >
                            {bulkUploading
                              ? `⏳ Mengunggah ${bulkProgress.done}/${bulkProgress.total}...`
                              : `🚀 Unggah ${bulkQueue.length} Foto`}
                          </button>
                        </div>
                      )}
                    </div>
                    {bulkUploading && (
                      <div
                        style={{
                          width: "100%",
                          height: "6px",
                          borderRadius: "999px",
                          backgroundColor: "var(--border-color)",
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            width: `${bulkPct}%`,
                            height: "100%",
                            borderRadius: "999px",
                            backgroundColor: "var(--primary)",
                            transition: "width 0.2s ease",
                          }}
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Sticky Search & Filter Row */}
            <div className="spm-search-row">
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="🔍 Cari nama atau NISN siswa..."
                className="form-input spm-search-input"
              />
              <div className="spm-filter-tabs" role="tablist" aria-label="Filter daftar foto siswa">
                {[
                  { id: "all", label: `Semua (${stats.total})`, muted: false, highlight: false },
                  { id: "missing", label: `Belum Ada (${missingCount})`, muted: missingCount === 0, highlight: false },
                  {
                    id: "student_uploaded",
                    label: `Unggahan Siswa (${stats.studentUploaded})`,
                    muted: stats.studentUploaded === 0,
                    highlight: stats.studentUploaded > 0,
                  },
                ].map((tab) => {
                  const active = filterMode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setFilterMode(tab.id)}
                      className={`spm-filter-btn ${active ? "is-active" : ""}`}
                      style={{
                        opacity: !active && tab.muted ? 0.62 : 1,
                      }}
                    >
                      {tab.highlight && !active && (
                        <span
                          aria-hidden="true"
                          style={{
                            width: "7px",
                            height: "7px",
                            borderRadius: "50%",
                            backgroundColor: "#10b981",
                            display: "inline-block",
                            marginRight: "5px",
                          }}
                        />
                      )}
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Student List */}
          <div className="spm-list">
            {filteredStudents.length === 0 ? (
              <div style={{ padding: "36px 14px", textAlign: "center", color: "var(--text-muted)", fontSize: "0.86rem" }}>
                Tidak ada siswa yang sesuai dengan filter ini.
              </div>
            ) : (
              filteredStudents.map((s) => {
                const isTmp = isTemporaryNisn(s.nisn);
                const isBusy = busyNisn === s.nisn;
                const canOpenCrop = !isTmp && !isReadOnly && !isBusy;

                return (
                  <div key={s.nisn} className="spm-row">
                    <div className="spm-row-info">
                      <button
                        type="button"
                        disabled={!canOpenCrop}
                        onClick={() => canOpenCrop && setCropTargetStudent(s)}
                        title={
                          isTmp
                            ? "Lengkapi NISN asli terlebih dahulu"
                            : isReadOnly
                              ? "Kelas dalam mode baca"
                              : `Klik untuk ${s.fotoUrl ? "ubah" : "unggah"} foto ${maskName(s.nama)}`
                        }
                        aria-label={`Kelola foto ${maskName(s.nama)}`}
                        className={`spm-avatar-btn ${canOpenCrop ? "is-clickable" : ""}`}
                      >
                        <UserAvatar
                          src={s.fotoUrl}
                          name={s.nama}
                          size={44}
                          rounded="md"
                          masked={isPrivacyMasked}
                        />
                      </button>

                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="spm-student-name">
                          {maskName(s.nama)}
                        </div>
                        <div className="spm-student-meta">
                          <span className="spm-nisn">{maskNisn(s.nisn)}</span>
                          {isTmp ? (
                            <span style={{ fontSize: "0.72rem", fontWeight: "700", color: "#d97706" }}>
                              ⚠️ Lengkapi NISN asli dahulu
                            </span>
                          ) : s.fotoUrl ? (
                            <span
                              style={{
                                fontSize: "0.7rem",
                                fontWeight: "700",
                                padding: "2px 7px",
                                borderRadius: "999px",
                                backgroundColor: s.fotoLocked
                                  ? "rgba(59, 130, 246, 0.12)"
                                  : s.fotoSource === "siswa"
                                    ? "rgba(16, 185, 129, 0.12)"
                                    : "var(--bg-primary)",
                                color: s.fotoLocked
                                  ? "var(--primary)"
                                  : s.fotoSource === "siswa"
                                    ? "#059669"
                                    : "var(--text-secondary)",
                                border: "1px solid var(--border-color)",
                              }}
                            >
                              {s.fotoLocked
                                ? "🔒 Resmi"
                                : s.fotoSource === "siswa"
                                  ? "🧑‍🎓 Foto Siswa"
                                  : "Foto Guru"}
                            </span>
                          ) : s.fotoLocked ? (
                            <span style={{ fontSize: "0.7rem", fontWeight: "700", color: "#dc2626" }}>
                              🚫 Unggah mandiri dikunci
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    {!isTmp && (
                      <div className="spm-row-actions">
                        <button
                          type="button"
                          disabled={isReadOnly || isBusy}
                          onClick={() => setCropTargetStudent(s)}
                          className="btn btn-secondary spm-action-primary"
                        >
                          📷 {s.fotoUrl ? "Ganti" : "Unggah"}
                        </button>
                        {(s.fotoUrl || s.fotoLocked) && (
                          <button
                            type="button"
                            disabled={isReadOnly || isBusy}
                            onClick={() => handleToggleLock(s)}
                            title={s.fotoLocked ? "Buka kunci foto (siswa bisa ganti)" : "Kunci foto agar tidak bisa diubah siswa"}
                            aria-label={s.fotoLocked ? "Buka kunci foto" : "Kunci foto"}
                            className="spm-action-icon"
                            style={{
                              border: "1px solid var(--border-color)",
                              backgroundColor: s.fotoLocked ? "rgba(59, 130, 246, 0.12)" : "var(--bg-primary)",
                              color: s.fotoLocked ? "var(--primary)" : "var(--text-secondary)",
                            }}
                          >
                            {s.fotoLocked ? "🔒" : "🔓"}
                          </button>
                        )}
                        {s.fotoUrl && (
                          <button
                            type="button"
                            disabled={isReadOnly || isBusy}
                            onClick={() =>
                              handleDeleteStudentPhoto(s, s.fotoSource === "siswa")
                            }
                            title={s.fotoSource === "siswa" ? "Hapus foto unggahan siswa & kunci" : "Hapus foto"}
                            aria-label={s.fotoSource === "siswa" ? "Hapus foto unggahan siswa dan kunci" : "Hapus foto"}
                            className="spm-action-icon"
                            style={{
                              border: "1px solid rgba(239, 68, 68, 0.3)",
                              backgroundColor: "rgba(239, 68, 68, 0.08)",
                              color: "#dc2626",
                            }}
                          >
                            {s.fotoSource === "siswa" ? "🚫 Hapus & Kunci" : "🗑️"}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      <style jsx global>{`
        .spm-overlay {
          position: fixed;
          inset: 0;
          background-color: rgba(15, 23, 42, 0.58);
          backdrop-filter: blur(4px);
          z-index: 1300;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 16px;
        }
        .spm-card {
          width: 100%;
          max-width: 780px;
          height: min(88dvh, 780px);
          max-height: 92dvh;
          background-color: var(--bg-primary);
          border-radius: 16px;
          border: 1px solid var(--border-color);
          box-shadow: 0 20px 50px rgba(0, 0, 0, 0.3);
          display: flex;
          flex-direction: column;
          overflow: hidden;
        }
        .spm-header {
          padding: 14px 18px;
          border-bottom: 1px solid var(--border-color);
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 12px;
          flex-shrink: 0;
        }
        .spm-title {
          margin: 0;
          font-size: 1.05rem;
          font-weight: 800;
          color: var(--text-primary);
          line-height: 1.3;
        }
        .spm-close-btn {
          width: 40px;
          height: 40px;
          min-width: 40px;
          min-height: 40px;
          border-radius: 10px;
          border: 1px solid var(--border-color);
          background-color: var(--bg-secondary);
          font-size: 1.1rem;
          color: var(--text-secondary);
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          transition: background-color 0.15s ease, color 0.15s ease;
          flex-shrink: 0;
        }
        .spm-close-btn:hover:not(:disabled) {
          background-color: rgba(239, 68, 68, 0.1);
          color: #dc2626;
          border-color: rgba(239, 68, 68, 0.3);
        }
        .spm-controls {
          padding: 12px 18px;
          border-bottom: 1px solid var(--border-color);
          background-color: var(--bg-secondary);
          display: flex;
          flex-direction: column;
          gap: 10px;
          flex-shrink: 0;
          max-height: 48dvh;
          overflow-y: auto;
        }
        .spm-quickbar {
          display: flex;
          gap: 8px;
          align-items: stretch;
          flex-wrap: wrap;
        }
        .spm-quickbar-btn {
          min-height: 40px;
          padding: 7px 12px;
          border-radius: 10px;
          border: 1px solid var(--border-color);
          background-color: var(--bg-primary);
          color: var(--text-primary);
          font-size: 0.78rem;
          font-weight: 700;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          transition: border-color 0.15s ease, background-color 0.15s ease;
        }
        .spm-quickbar-btn.is-open {
          border-color: var(--primary);
          background-color: rgba(59, 130, 246, 0.06);
        }
        .spm-quickbar-policy {
          flex: 1 1 320px;
          text-align: left;
        }
        .spm-quickbar-bulk {
          flex: 0 1 auto;
        }
        .spm-quickbar-summary {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-wrap: wrap;
        }
        .spm-summary-pill {
          font-size: 0.72rem;
          font-weight: 700;
          padding: 2px 8px;
          border-radius: 999px;
          white-space: nowrap;
        }
        .spm-chevron-label {
          font-size: 0.74rem;
          font-weight: 700;
          color: var(--primary);
          white-space: nowrap;
        }
        .spm-drawer {
          padding: 12px 14px;
          border-radius: 12px;
          background-color: var(--bg-primary);
          border: 1px solid var(--border-color);
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .spm-spinner {
          width: 12px;
          height: 12px;
          border-radius: 50%;
          border: 2px solid rgba(148, 163, 184, 0.35);
          border-top-color: var(--primary);
          animation: spm-spin 0.7s linear infinite;
          flex-shrink: 0;
        }
        @keyframes spm-spin {
          to {
            transform: rotate(360deg);
          }
        }
        .spm-bulk-drawer {
          border: 1px dashed rgba(59, 130, 246, 0.45);
        }
        .spm-bulk-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          flex-wrap: wrap;
        }
        .spm-bulk-pick-btn {
          padding: 8px 14px;
          min-height: 38px;
          font-size: 0.8rem;
          font-weight: 700;
          flex-shrink: 0;
        }
        .spm-code {
          background-color: var(--bg-secondary);
          border: 1px solid var(--border-color);
          padding: 1px 6px;
          border-radius: 5px;
          font-size: 0.74rem;
        }
        .spm-search-row {
          display: flex;
          gap: 8px;
          align-items: center;
          flex-wrap: wrap;
        }
        .spm-search-input {
          flex: 1 1 210px;
          min-height: 40px;
          padding: 8px 12px;
          font-size: 0.86rem;
        }
        .spm-filter-tabs {
          display: flex;
          gap: 6px;
          align-items: center;
          overflow-x: auto;
          scrollbar-width: none;
          max-width: 100%;
          padding-bottom: 1px;
        }
        .spm-filter-tabs::-webkit-scrollbar {
          display: none;
        }
        .spm-filter-btn {
          min-height: 38px;
          padding: 6px 12px;
          border-radius: 9px;
          border: 1px solid var(--border-color);
          background-color: var(--bg-primary);
          color: var(--text-secondary);
          font-size: 0.76rem;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
          display: inline-flex;
          align-items: center;
          flex-shrink: 0;
          transition: border-color 0.15s ease, background-color 0.15s ease;
        }
        .spm-filter-btn.is-active {
          border-color: var(--primary);
          background-color: rgba(59, 130, 246, 0.12);
          color: var(--primary);
        }
        .spm-list {
          padding: 12px 18px 18px;
          overflow-y: auto;
          flex: 1;
          min-height: 200px;
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .spm-row {
          padding: 10px 12px;
          border-radius: 12px;
          border: 1px solid var(--border-color);
          background-color: var(--bg-secondary);
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }
        .spm-row-info {
          display: flex;
          align-items: center;
          gap: 12px;
          min-width: 0;
          flex: 1 1 220px;
        }
        .spm-avatar-btn {
          padding: 0;
          margin: 0;
          border: none;
          background: none;
          border-radius: 10px;
          display: inline-flex;
          flex-shrink: 0;
          transition: transform 0.15s ease, box-shadow 0.15s ease;
        }
        .spm-avatar-btn.is-clickable {
          cursor: pointer;
        }
        .spm-avatar-btn.is-clickable:hover {
          transform: scale(1.04);
          box-shadow: 0 0 0 2px var(--primary);
        }
        .spm-student-name {
          font-size: 0.9rem;
          font-weight: 700;
          color: var(--text-primary);
          word-break: break-word;
          line-height: 1.3;
        }
        .spm-student-meta {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-wrap: wrap;
          margin-top: 3px;
        }
        .spm-nisn {
          font-size: 0.75rem;
          font-family: monospace;
          color: var(--text-secondary);
        }
        .spm-row-actions {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-shrink: 0;
        }
        .spm-action-primary {
          padding: 6px 12px;
          min-height: 36px;
          font-size: 0.76rem;
          font-weight: 700;
        }
        .spm-action-icon {
          padding: 6px 10px;
          min-height: 36px;
          min-width: 36px;
          border-radius: 8px;
          font-size: 0.78rem;
          font-weight: 700;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
        }

        @media (max-width: 640px) {
          .spm-overlay {
            padding: 0;
            align-items: flex-end;
          }
          .spm-card {
            height: 94dvh;
            max-height: 94dvh;
            border-radius: 18px 18px 0 0;
            border-bottom: none;
          }
          .spm-header {
            padding: 12px 14px;
          }
          .spm-title {
            font-size: 0.98rem;
          }
          .spm-controls {
            padding: 10px 14px;
            max-height: 52dvh;
          }
          .spm-quickbar-policy,
          .spm-quickbar-bulk {
            flex: 1 1 100%;
          }
          .spm-bulk-pick-btn {
            width: 100%;
          }
          .spm-search-input {
            font-size: 16px;
          }
          .spm-filter-tabs {
            width: 100%;
          }
          .spm-list {
            padding: 10px 14px 16px;
          }
          .spm-row {
            padding: 10px;
          }
          .spm-row-actions {
            width: 100%;
            justify-content: flex-end;
          }
          .spm-action-primary {
            flex: 1;
            min-height: 38px;
          }
          .spm-action-icon {
            min-height: 38px;
            min-width: 40px;
          }
        }
      `}</style>

      {cropTargetStudent && (
        <PhotoCropUploadModal
          isOpen={Boolean(cropTargetStudent)}
          onClose={() => setCropTargetStudent(null)}
          title={`Foto Profil: ${cropTargetStudent.nama}`}
          subtitle={`NISN: ${cropTargetStudent.nisn} • Tersimpan & terkunci otomatis sebagai foto resmi`}
          currentUrl={cropTargetStudent.fotoUrl}
          name={cropTargetStudent.nama}
          rounded="md"
          allowCamera={true}
          defaultCameraFacing="environment"
          allowBackgroundEdit={true}
          canDelete={Boolean(cropTargetStudent.fotoUrl) && !isReadOnly}
          onUploadFile={async (compressedFile) => {
            await uploadSingleStudentPhoto(cropTargetStudent.nisn, compressedFile);
          }}
          onDeletePhoto={async () => {
            const res = await fetch(`/api/kelas/${kelas.id}/siswa/foto`, {
              method: "DELETE",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ nisn: cropTargetStudent.nisn, lockAfterDelete: false }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || "Gagal menghapus foto siswa.");
            patchStudentLocal(cropTargetStudent.nisn, {
              fotoUrl: null,
              fotoSource: "guru",
              fotoLocked: Boolean(data.fotoLocked),
            });
          }}
        />
      )}
    </>,
    document.body
  );
}
