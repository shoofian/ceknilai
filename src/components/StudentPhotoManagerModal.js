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
  const [savingToggle, setSavingToggle] = useState(false);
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

  const allowStudentUpload = Boolean(kelas?.skemaPenilaian?.allowStudentPhotoUpload);
  const requireStudentPhoto = Boolean(kelas?.skemaPenilaian?.requireStudentPhoto);
  const requireFormalPhoto = kelas?.skemaPenilaian?.requireFormalPhoto !== false;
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

  const updatePhotoSkemaPatch = async (patch) => {
    if (isReadOnly || savingToggle) return;
    setSavingToggle(true);
    try {
      const nextSkema = {
        ...(kelas.skemaPenilaian || {}),
        ...patch,
      };
      const res = await fetch(`/api/kelas/${kelas.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skemaPenilaian: nextSkema }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Gagal mengubah pengaturan foto siswa.");
      onSkemaUpdated?.(data?.kelas?.skemaPenilaian || nextSkema);
    } catch (err) {
      await alertAsync(err?.message || "Gagal memperbarui pengaturan.", { isDanger: true });
    } finally {
      setSavingToggle(false);
    }
  };

  const handleToggleAllowStudent = () => {
    const nextVal = !allowStudentUpload;
    return updatePhotoSkemaPatch(
      nextVal
        ? { allowStudentPhotoUpload: true }
        : { allowStudentPhotoUpload: false, requireStudentPhoto: false }
    );
  };

  const handleToggleRequirePhoto = () =>
    updatePhotoSkemaPatch({ requireStudentPhoto: !requireStudentPhoto });

  const handleToggleRequireFormal = () =>
    updatePhotoSkemaPatch({ requireFormalPhoto: !requireFormalPhoto });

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

  return createPortal(
    <>
      <div
        onClick={() => !bulkUploading && !cropTargetStudent && onClose()}
        style={{
          position: "fixed",
          inset: 0,
          backgroundColor: "rgba(15, 23, 42, 0.58)",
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
            maxHeight: "90vh",
            backgroundColor: "var(--bg-primary)",
            borderRadius: "16px",
            border: "1px solid var(--border-color)",
            boxShadow: "0 20px 50px rgba(0, 0, 0, 0.3)",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          }}
        >
          {/* Header */}
          <div
            style={{
              padding: "14px 18px",
              borderBottom: "1px solid var(--border-color)",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "12px",
            }}
          >
            <div>
              <h3 style={{ margin: 0, fontSize: "1.05rem", fontWeight: "800", color: "var(--text-primary)" }}>
                📷 Kelola Foto Profil Siswa — {kelas.nama}
              </h3>
              <p style={{ margin: "2px 0 0 0", fontSize: "0.76rem", color: "var(--text-secondary)" }}>
                {stats.withPhoto} dari {stats.total} siswa memiliki foto •{" "}
                <strong style={{ color: "var(--primary)" }}>1 foto berlaku di seluruh mapel</strong>
              </p>
            </div>
            <button
              type="button"
              disabled={bulkUploading}
              onClick={onClose}
              aria-label="Tutup pengelola foto siswa"
              style={{
                background: "none",
                border: "none",
                fontSize: "1.15rem",
                color: "var(--text-muted)",
                cursor: "pointer",
                padding: "4px 6px",
              }}
            >
              ✕
            </button>
          </div>

          {/* Controls */}
          <div
            style={{
              padding: "14px 18px",
              borderBottom: "1px solid var(--border-color)",
              backgroundColor: "var(--bg-secondary)",
              display: "flex",
              flexDirection: "column",
              gap: "12px",
            }}
          >
            {/* Hybrid student self-upload switch & policies */}
            <div
              style={{
                padding: "10px 12px",
                borderRadius: "10px",
                backgroundColor: "var(--bg-primary)",
                border: "1px solid var(--border-color)",
                display: "flex",
                flexDirection: "column",
                gap: "10px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "12px",
                  flexWrap: "wrap",
                }}
              >
                <div style={{ flex: "1 1 260px" }}>
                  <div style={{ fontSize: "0.84rem", fontWeight: "700", color: "var(--text-primary)" }}>
                    🧑‍🎓 Izinkan siswa mengunggah foto profil sendiri
                  </div>
                  <div style={{ fontSize: "0.73rem", color: "var(--text-secondary)", marginTop: "2px", lineHeight: 1.4 }}>
                    Siswa di Portal Siswa dapat mengganti foto 1× setiap 7 hari. Foto yang Anda unggah atau kunci (🔒) tetap terlindungi.
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={allowStudentUpload}
                  disabled={isReadOnly || savingToggle}
                  onClick={handleToggleAllowStudent}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "8px",
                    padding: "5px 12px",
                    borderRadius: "999px",
                    border: allowStudentUpload
                      ? "1px solid rgba(16, 185, 129, 0.45)"
                      : "1px solid var(--border-color)",
                    backgroundColor: allowStudentUpload
                      ? "rgba(16, 185, 129, 0.14)"
                      : "var(--bg-secondary)",
                    color: allowStudentUpload ? "#059669" : "var(--text-secondary)",
                    fontSize: "0.78rem",
                    fontWeight: "800",
                    cursor: isReadOnly ? "not-allowed" : "pointer",
                  }}
                >
                  <span>{savingToggle ? "..." : allowStudentUpload ? "✅ Diizinkan" : "⛔ Nonaktif"}</span>
                </button>
              </div>

              {allowStudentUpload && (
                <div
                  style={{
                    paddingTop: "10px",
                    borderTop: "1px dashed var(--border-color)",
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
                      gap: "12px",
                      flexWrap: "wrap",
                    }}
                  >
                    <div style={{ flex: "1 1 240px" }}>
                      <div style={{ fontSize: "0.8rem", fontWeight: "700", color: "var(--text-primary)" }}>
                        🔒 Wajibkan unggah foto sebelum bisa cek nilai
                      </div>
                      <div style={{ fontSize: "0.71rem", color: "var(--text-secondary)", marginTop: "1px" }}>
                        Siswa yang belum punya foto diminta unggah/ambil foto terlebih dahulu sebelum rapor kelas tampil.
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={requireStudentPhoto}
                      disabled={isReadOnly || savingToggle}
                      onClick={handleToggleRequirePhoto}
                      style={{
                        padding: "4px 11px",
                        borderRadius: "999px",
                        border: requireStudentPhoto
                          ? "1px solid rgba(245, 158, 11, 0.5)"
                          : "1px solid var(--border-color)",
                        backgroundColor: requireStudentPhoto
                          ? "rgba(245, 158, 11, 0.14)"
                          : "var(--bg-secondary)",
                        color: requireStudentPhoto ? "#b45309" : "var(--text-secondary)",
                        fontSize: "0.74rem",
                        fontWeight: "800",
                        cursor: isReadOnly ? "not-allowed" : "pointer",
                      }}
                    >
                      {requireStudentPhoto ? "🔐 Wajib" : "Opsional"}
                    </button>
                  </div>

                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "12px",
                      flexWrap: "wrap",
                    }}
                  >
                    <div style={{ flex: "1 1 240px" }}>
                      <div style={{ fontSize: "0.8rem", fontWeight: "700", color: "var(--text-primary)" }}>
                        🤖 Deteksi otomatis pose formal (AI)
                      </div>
                      <div style={{ fontSize: "0.71rem", color: "var(--text-secondary)", marginTop: "1px" }}>
                        Tolak otomatis foto non-formal (kartun, meme, pose santai, foto beramai-ramai, atau wajah tertutup).
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={requireFormalPhoto}
                      disabled={isReadOnly || savingToggle}
                      onClick={handleToggleRequireFormal}
                      style={{
                        padding: "4px 11px",
                        borderRadius: "999px",
                        border: requireFormalPhoto
                          ? "1px solid rgba(59, 130, 246, 0.45)"
                          : "1px solid var(--border-color)",
                        backgroundColor: requireFormalPhoto
                          ? "rgba(59, 130, 246, 0.12)"
                          : "var(--bg-secondary)",
                        color: requireFormalPhoto ? "var(--primary)" : "var(--text-secondary)",
                        fontSize: "0.74rem",
                        fontWeight: "800",
                        cursor: isReadOnly ? "not-allowed" : "pointer",
                      }}
                    >
                      {requireFormalPhoto ? "🤖 Aktif (Wajib Formal)" : "Bebas"}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Bulk upload strip */}
            <div
              style={{
                padding: "10px 12px",
                borderRadius: "10px",
                backgroundColor: "var(--bg-primary)",
                border: "1px dashed rgba(59, 130, 246, 0.45)",
                display: "flex",
                flexDirection: "column",
                gap: "8px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                <div>
                  <div style={{ fontSize: "0.82rem", fontWeight: "700", color: "var(--text-primary)" }}>
                    📂 Upload Massal Pas Foto
                  </div>
                  <div style={{ fontSize: "0.72rem", color: "var(--text-secondary)" }}>
                    Namai file sesuai NISN (<code>0081234567.jpg</code>) atau nama siswa (<code>Budi Santoso.jpg</code>), lalu pilih banyak sekaligus.
                  </div>
                </div>
                <input
                  ref={bulkFileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleBulkFilesSelected}
                  style={{ display: "none" }}
                />
                <button
                  type="button"
                  disabled={isReadOnly || bulkUploading || validStudents.length === 0}
                  onClick={() => bulkFileInputRef.current?.click()}
                  className="btn btn-secondary"
                  style={{ padding: "6px 12px", fontSize: "0.78rem", fontWeight: "700" }}
                >
                  📁 Pilih Banyak Foto
                </button>
              </div>

              {(bulkQueue.length > 0 || bulkUnmatched.length > 0) && (
                <div style={{ display: "flex", flexDirection: "column", gap: "6px", paddingTop: "4px", borderTop: "1px solid var(--border-color)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <div style={{ fontSize: "0.76rem", color: "var(--text-primary)" }}>
                      <strong style={{ color: "#059669" }}>✓ {bulkQueue.length} file cocok</strong>
                      {bulkUnmatched.length > 0 && (
                        <span style={{ color: "#d97706", marginLeft: "8px" }}>
                          • {bulkUnmatched.length} tidak cocok ({bulkUnmatched.slice(0, 3).join(", ")}
                          {bulkUnmatched.length > 3 ? ", ..." : ""})
                        </span>
                      )}
                    </div>
                    {bulkQueue.length > 0 && (
                      <div style={{ display: "flex", gap: "6px" }}>
                        {!bulkUploading && (
                          <button
                            type="button"
                            onClick={() => {
                              setBulkQueue([]);
                              setBulkUnmatched([]);
                            }}
                            style={{ background: "none", border: "none", fontSize: "0.75rem", color: "var(--text-muted)", cursor: "pointer" }}
                          >
                            Batal
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={bulkUploading}
                          onClick={handleStartBulkUpload}
                          className="btn btn-primary"
                          style={{ padding: "5px 12px", fontSize: "0.78rem", fontWeight: "700" }}
                        >
                          {bulkUploading
                            ? `⏳ Mengunggah ${bulkProgress.done}/${bulkProgress.total}...`
                            : `🚀 Unggah ${bulkQueue.length} Foto`}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Search & filter row */}
            <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="🔍 Cari nama atau NISN siswa..."
                className="form-input"
                style={{ flex: "1 1 200px", padding: "7px 12px", fontSize: "0.82rem" }}
              />
              <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
                {[
                  { id: "all", label: `Semua (${stats.total})` },
                  { id: "missing", label: `Belum Ada (${stats.total - stats.withPhoto})` },
                  { id: "student_uploaded", label: `Unggahan Siswa (${stats.studentUploaded})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterMode(tab.id)}
                    style={{
                      padding: "6px 10px",
                      borderRadius: "8px",
                      border:
                        filterMode === tab.id
                          ? "1px solid var(--primary)"
                          : "1px solid var(--border-color)",
                      backgroundColor:
                        filterMode === tab.id ? "rgba(59, 130, 246, 0.1)" : "var(--bg-primary)",
                      color: filterMode === tab.id ? "var(--primary)" : "var(--text-secondary)",
                      fontSize: "0.74rem",
                      fontWeight: "700",
                      cursor: "pointer",
                    }}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Student List */}
          <div style={{ padding: "12px 18px", overflowY: "auto", flex: 1, display: "flex", flexDirection: "column", gap: "8px" }}>
            {filteredStudents.length === 0 ? (
              <div style={{ padding: "28px 14px", textAlign: "center", color: "var(--text-muted)", fontSize: "0.84rem" }}>
                Tidak ada siswa yang sesuai dengan filter ini.
              </div>
            ) : (
              filteredStudents.map((s) => {
                const isTmp = isTemporaryNisn(s.nisn);
                const isBusy = busyNisn === s.nisn;
                return (
                  <div
                    key={s.nisn}
                    style={{
                      padding: "8px 12px",
                      borderRadius: "10px",
                      border: "1px solid var(--border-color)",
                      backgroundColor: "var(--bg-secondary)",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "10px",
                      flexWrap: "wrap",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0, flex: "1 1 220px" }}>
                      <UserAvatar
                        src={s.fotoUrl}
                        name={s.nama}
                        size={40}
                        rounded="md"
                        masked={isPrivacyMasked}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: "0.86rem", fontWeight: "700", color: "var(--text-primary)", wordBreak: "break-word" }}>
                          {maskName(s.nama)}
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap", marginTop: "2px" }}>
                          <span style={{ fontSize: "0.72rem", fontFamily: "monospace", color: "var(--text-secondary)" }}>
                            {maskNisn(s.nisn)}
                          </span>
                          {isTmp ? (
                            <span style={{ fontSize: "0.68rem", fontWeight: "700", color: "#d97706" }}>
                              ⚠️ Lengkapi NISN asli terlebih dahulu
                            </span>
                          ) : s.fotoUrl ? (
                            <span
                              style={{
                                fontSize: "0.68rem",
                                fontWeight: "700",
                                padding: "1px 6px",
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
                                ? "🔒 Resmi (Terkunci)"
                                : s.fotoSource === "siswa"
                                  ? "🧑‍🎓 Foto Siswa"
                                  : "Foto Guru"}
                            </span>
                          ) : s.fotoLocked ? (
                            <span style={{ fontSize: "0.68rem", fontWeight: "700", color: "#dc2626" }}>
                              🚫 Unggah mandiri dikunci
                            </span>
                          ) : (
                            <span style={{ fontSize: "0.68rem", color: "var(--text-muted)" }}>
                              Belum ada foto
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {!isTmp && (
                      <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
                        <button
                          type="button"
                          disabled={isReadOnly || isBusy}
                          onClick={() => setCropTargetStudent(s)}
                          className="btn btn-secondary"
                          style={{ padding: "5px 10px", fontSize: "0.74rem", fontWeight: "700" }}
                        >
                          📷 {s.fotoUrl ? "Ganti" : "Unggah"}
                        </button>
                        {(s.fotoUrl || s.fotoLocked) && (
                          <button
                            type="button"
                            disabled={isReadOnly || isBusy}
                            onClick={() => handleToggleLock(s)}
                            title={s.fotoLocked ? "Buka kunci foto (siswa bisa ganti)" : "Kunci foto agar tidak bisa diubah siswa"}
                            style={{
                              padding: "5px 9px",
                              borderRadius: "8px",
                              border: "1px solid var(--border-color)",
                              backgroundColor: s.fotoLocked ? "rgba(59, 130, 246, 0.12)" : "var(--bg-primary)",
                              color: s.fotoLocked ? "var(--primary)" : "var(--text-secondary)",
                              fontSize: "0.74rem",
                              fontWeight: "700",
                              cursor: "pointer",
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
                            style={{
                              padding: "5px 9px",
                              borderRadius: "8px",
                              border: "1px solid rgba(239, 68, 68, 0.3)",
                              backgroundColor: "rgba(239, 68, 68, 0.08)",
                              color: "#dc2626",
                              fontSize: "0.74rem",
                              fontWeight: "700",
                              cursor: "pointer",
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
