"use client";
/* eslint-disable @next/next/no-img-element */

import { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import UserAvatar from "@/components/UserAvatar";
import {
  compressImageToSquareWebp,
  renderCroppedSourceCanvas,
} from "@/lib/imageCropCompress";
import {
  PAS_FOTO_BG_PRESETS,
  segmentPortraitCanvas,
  compositePortraitBackground,
} from "@/lib/backgroundRemoval";

const CHECKERBOARD_BG =
  "linear-gradient(45deg, rgba(148,163,184,0.22) 25%, transparent 25%), linear-gradient(-45deg, rgba(148,163,184,0.22) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(148,163,184,0.22) 75%), linear-gradient(-45deg, transparent 75%, rgba(148,163,184,0.22) 75%)";

export default function PhotoCropUploadModal({
  isOpen,
  onClose,
  title = "Ubah Foto Profil",
  subtitle = "",
  currentUrl = null,
  name = "",
  rounded = "full",
  allowCamera = true,
  defaultCameraFacing = "user",
  allowBackgroundEdit = true,
  formalNotice = "",
  onUploadFile,
  onDeletePhoto = null,
  canDelete = false,
}) {
  const fileInputRef = useRef(null);
  const videoRef = useRef(null);
  const cameraStreamRef = useRef(null);
  const cutoutCacheRef = useRef({ key: "", cutoutCanvas: null, engine: "ai" });

  const [selectedFile, setSelectedFile] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);

  const [bgMode, setBgMode] = useState("original");
  const [customBgColor, setCustomBgColor] = useState("#cc1d24");
  const [bgEngine, setBgEngine] = useState("");
  const [processingBg, setProcessingBg] = useState(false);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraFacing, setCameraFacing] = useState(defaultCameraFacing);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState("");

  const [previewData, setPreviewData] = useState({ url: "", sizeKb: 0, mimeType: "" });
  const [compressing, setCompressing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const stopCameraStream = useCallback(() => {
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch (_) {}
      });
      cameraStreamRef.current = null;
    }
    if (videoRef.current) {
      try {
        videoRef.current.srcObject = null;
      } catch (_) {}
    }
    setCameraReady(false);
  }, []);

  const handleClose = useCallback(() => {
    if (saving || deleting) return;
    stopCameraStream();
    setCameraOpen(false);
    onClose();
  }, [saving, deleting, stopCameraStream, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !saving && !deleting) {
        handleClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, handleClose, saving, deleting]);

  useEffect(() => {
    if (!isOpen || !cameraOpen) return;

    let cancelled = false;

    const startCamera = async () => {
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== "function"
      ) {
        if (!cancelled) {
          setCameraError(
            "Browser ini tidak mendukung kamera langsung. Gunakan tombol 'Pilih File' untuk mengambil atau memilih foto."
          );
          setCameraOpen(false);
        }
        return;
      }

      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch (_) {}
        });
        cameraStreamRef.current = null;
      }

      try {
        setCameraError("");
        setCameraReady(false);
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: cameraFacing },
            width: { ideal: 960 },
            height: { ideal: 960 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((track) => {
            try {
              track.stop();
            } catch (_) {}
          });
          return;
        }

        cameraStreamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        if (!cancelled) {
          setCameraReady(true);
        }
      } catch (err) {
        if (!cancelled) {
          const nameErr = String(err?.name || "");
          if (nameErr === "NotAllowedError" || nameErr === "PermissionDeniedError") {
            setCameraError(
              "Izin kamera ditolak browser. Aktifkan izin kamera pada situs ini atau gunakan tombol 'Pilih File'."
            );
          } else if (nameErr === "NotFoundError" || nameErr === "DevicesNotFoundError") {
            setCameraError("Kamera tidak ditemukan di perangkat ini.");
          } else {
            setCameraError("Gagal membuka kamera. Pastikan kamera tidak sedang dipakai aplikasi lain.");
          }
          setCameraOpen(false);
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch (_) {}
        });
        cameraStreamRef.current = null;
      }
    };
  }, [isOpen, cameraOpen, cameraFacing]);

  const resolvedBgColor =
    bgMode === "original"
      ? null
      : bgMode === "custom"
        ? customBgColor
        : PAS_FOTO_BG_PRESETS.find((p) => p.id === bgMode)?.color || null;

  useEffect(() => {
    if (!isOpen || !selectedFile) return;

    let cancelled = false;

    const timer = setTimeout(async () => {
      setCompressing(true);
      try {
        let res;
        if (allowBackgroundEdit && bgMode !== "original" && resolvedBgColor) {
          const cropKey = `${selectedFile.name}:${selectedFile.size}:${selectedFile.lastModified}:${zoom}:${offsetX}:${offsetY}`;
          let cutoutCanvas =
            cutoutCacheRef.current.key === cropKey
              ? cutoutCacheRef.current.cutoutCanvas
              : null;

          if (!cutoutCanvas) {
            setProcessingBg(true);
            const srcCanvas = await renderCroppedSourceCanvas(selectedFile, {
              size: 512,
              zoom,
              offsetX,
              offsetY,
              portraitBias: true,
            });
            if (cancelled) return;
            const segRes = await segmentPortraitCanvas(srcCanvas);
            if (cancelled) return;
            cutoutCacheRef.current = {
              key: cropKey,
              cutoutCanvas: segRes.cutoutCanvas,
              engine: segRes.engine,
            };
            cutoutCanvas = segRes.cutoutCanvas;
            setProcessingBg(false);
          }

          setBgEngine(cutoutCacheRef.current.engine || "ai");
          res = await compositePortraitBackground(cutoutCanvas, {
            background: resolvedBgColor,
            outputSize: 256,
            quality: 0.82,
          });
        } else {
          setBgEngine("");
          res = await compressImageToSquareWebp(selectedFile, {
            size: 256,
            quality: 0.82,
            zoom,
            offsetX,
            offsetY,
            portraitBias: true,
          });
        }

        if (cancelled) return;
        const objectUrl = URL.createObjectURL(res.blob);
        setPreviewData((prev) => {
          if (prev.url) URL.revokeObjectURL(prev.url);
          return { url: objectUrl, sizeKb: res.sizeKb, mimeType: res.mimeType };
        });
        setErrorMsg("");
      } catch (err) {
        if (!cancelled) {
          setProcessingBg(false);
          setErrorMsg(err?.message || "Gagal memproses pratinjau gambar.");
        }
      } finally {
        if (!cancelled) {
          setProcessingBg(false);
          setCompressing(false);
        }
      }
    }, 90);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    isOpen,
    selectedFile,
    zoom,
    offsetX,
    offsetY,
    bgMode,
    resolvedBgColor,
    allowBackgroundEdit,
  ]);

  useEffect(() => {
    return () => {
      if (previewData.url) URL.revokeObjectURL(previewData.url);
    };
  }, [previewData.url]);

  if (!isOpen || typeof document === "undefined") return null;

  const resetCropAndApplyFile = (file) => {
    cutoutCacheRef.current = { key: "", cutoutCanvas: null, engine: "ai" };
    setBgMode("original");
    setBgEngine("");
    setErrorMsg("");
    setCameraError("");
    setZoom(1);
    setOffsetX(0);
    setOffsetY(0);
    setSelectedFile(file);
  };

  const handleFilePicked = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setErrorMsg("Silakan pilih file gambar (JPG, PNG, atau WebP).");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setErrorMsg("Ukuran file mentah maksimal 15 MB.");
      return;
    }
    stopCameraStream();
    setCameraOpen(false);
    resetCropAndApplyFile(file);
  };

  const handleCapturePhoto = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", 0.92)
    );
    stopCameraStream();
    setCameraOpen(false);

    if (!blob) {
      setErrorMsg("Gagal menangkap gambar dari kamera.");
      return;
    }

    const capturedFile = new File([blob], `camera-${Date.now()}.jpg`, {
      type: "image/jpeg",
    });
    resetCropAndApplyFile(capturedFile);
  };

  const handleSave = async () => {
    if (!selectedFile || saving || compressing || processingBg) return;
    setSaving(true);
    setErrorMsg("");
    try {
      let fileToUpload;
      if (allowBackgroundEdit && bgMode !== "original" && resolvedBgColor) {
        const cropKey = `${selectedFile.name}:${selectedFile.size}:${selectedFile.lastModified}:${zoom}:${offsetX}:${offsetY}`;
        let cutoutCanvas =
          cutoutCacheRef.current.key === cropKey
            ? cutoutCacheRef.current.cutoutCanvas
            : null;
        if (!cutoutCanvas) {
          const srcCanvas = await renderCroppedSourceCanvas(selectedFile, {
            size: 512,
            zoom,
            offsetX,
            offsetY,
            portraitBias: true,
          });
          const segRes = await segmentPortraitCanvas(srcCanvas);
          cutoutCanvas = segRes.cutoutCanvas;
          cutoutCacheRef.current = {
            key: cropKey,
            cutoutCanvas,
            engine: segRes.engine,
          };
        }
        const compRes = await compositePortraitBackground(cutoutCanvas, {
          background: resolvedBgColor,
          outputSize: 256,
          quality: 0.82,
        });
        fileToUpload = compRes.file;
      } else {
        const res = await compressImageToSquareWebp(selectedFile, {
          size: 256,
          quality: 0.82,
          zoom,
          offsetX,
          offsetY,
          portraitBias: true,
        });
        fileToUpload = res.file;
      }

      await onUploadFile(fileToUpload);
      handleClose();
    } catch (err) {
      setErrorMsg(err?.message || "Gagal mengunggah foto profil.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!onDeletePhoto || deleting || saving) return;
    setDeleting(true);
    setErrorMsg("");
    try {
      await onDeletePhoto();
      handleClose();
    } catch (err) {
      setErrorMsg(err?.message || "Gagal menghapus foto profil.");
    } finally {
      setDeleting(false);
    }
  };

  return createPortal(
    <div
      onClick={handleClose}
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(15, 23, 42, 0.65)",
        backdropFilter: "blur(4px)",
        zIndex: 1450,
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
          maxWidth: "465px",
          maxHeight: "94vh",
          backgroundColor: "var(--bg-primary)",
          borderRadius: "16px",
          border: "1px solid var(--border-color)",
          boxShadow: "0 20px 50px rgba(0, 0, 0, 0.35)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div
          style={{
            padding: "14px 18px",
            borderBottom: "1px solid var(--border-color)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: "12px",
          }}
        >
          <div>
            <h3 style={{ margin: 0, fontSize: "1.02rem", fontWeight: "800", color: "var(--text-primary)" }}>
              {title}
            </h3>
            {subtitle && (
              <p style={{ margin: "2px 0 0 0", fontSize: "0.75rem", color: "var(--text-secondary)" }}>
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={saving || deleting}
            onClick={handleClose}
            aria-label="Tutup"
            style={{
              background: "none",
              border: "none",
              fontSize: "1.1rem",
              color: "var(--text-muted)",
              cursor: "pointer",
              padding: "2px 6px",
            }}
          >
            ✕
          </button>
        </div>

        <div
          style={{
            padding: "16px 18px",
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
            gap: "12px",
          }}
        >
          {formalNotice && (
            <div
              style={{
                padding: "8px 11px",
                borderRadius: "9px",
                backgroundColor: "rgba(59, 130, 246, 0.08)",
                border: "1px solid rgba(59, 130, 246, 0.25)",
                color: "var(--primary)",
                fontSize: "0.74rem",
                fontWeight: "600",
                lineHeight: 1.45,
              }}
            >
              🤖 {formalNotice}
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFilePicked}
            style={{ display: "none" }}
          />

          {cameraOpen ? (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "10px" }}>
              <div
                style={{
                  position: "relative",
                  width: "236px",
                  height: "236px",
                  borderRadius: "16px",
                  overflow: "hidden",
                  backgroundColor: "#0f172a",
                  border: "2.5px solid var(--primary)",
                  boxShadow: "0 10px 26px rgba(59, 130, 246, 0.22)",
                }}
              >
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    transform: cameraFacing === "user" ? "scaleX(-1)" : "none",
                  }}
                />
                {/* Pas-foto framing guide overlay */}
                <svg
                  viewBox="0 0 200 200"
                  style={{
                    position: "absolute",
                    inset: 0,
                    width: "100%",
                    height: "100%",
                    pointerEvents: "none",
                  }}
                >
                  <ellipse
                    cx="100"
                    cy="76"
                    rx="36"
                    ry="46"
                    fill="none"
                    stroke="rgba(255,255,255,0.75)"
                    strokeWidth="2"
                    strokeDasharray="6 4"
                  />
                  <path
                    d="M 40 198 C 44 150 68 134 100 134 C 132 134 156 150 160 198"
                    fill="none"
                    stroke="rgba(255,255,255,0.65)"
                    strokeWidth="2"
                    strokeDasharray="6 4"
                  />
                </svg>
                {!cameraReady && (
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: "rgba(15, 23, 42, 0.72)",
                      color: "#ffffff",
                      fontSize: "0.8rem",
                      fontWeight: "700",
                    }}
                  >
                    ⏳ Membuka kamera...
                  </div>
                )}
              </div>

              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", justifyContent: "center" }}>
                <button
                  type="button"
                  onClick={() =>
                    setCameraFacing((prev) => (prev === "user" ? "environment" : "user"))
                  }
                  className="btn btn-secondary"
                  style={{ padding: "7px 11px", fontSize: "0.78rem", fontWeight: "700" }}
                >
                  🔄 {cameraFacing === "user" ? "Kamera Belakang" : "Kamera Depan"}
                </button>
                <button
                  type="button"
                  disabled={!cameraReady}
                  onClick={handleCapturePhoto}
                  className="btn btn-primary"
                  style={{ padding: "7px 16px", fontSize: "0.82rem", fontWeight: "800" }}
                >
                  📸 Jepret Foto
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopCameraStream();
                    setCameraOpen(false);
                  }}
                  className="btn btn-secondary"
                  style={{ padding: "7px 11px", fontSize: "0.78rem" }}
                >
                  Tutup Kamera
                </button>
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "10px" }}>
              {selectedFile && previewData.url ? (
                <div
                  style={{
                    position: "relative",
                    width: "160px",
                    height: "160px",
                    borderRadius: rounded === "full" ? "50%" : "18px",
                    overflow: "hidden",
                    border: "3px solid var(--primary)",
                    boxShadow: "0 8px 24px rgba(59, 130, 246, 0.2)",
                    backgroundColor: bgMode === "transparent" ? "#f8fafc" : "var(--bg-secondary)",
                    backgroundImage: bgMode === "transparent" ? CHECKERBOARD_BG : undefined,
                    backgroundSize: bgMode === "transparent" ? "16px 16px" : undefined,
                    backgroundPosition:
                      bgMode === "transparent" ? "0 0, 0 8px, 8px -8px, -8px 0" : undefined,
                  }}
                >
                  <img
                    src={previewData.url}
                    alt="Pratinjau foto"
                    style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                  />
                  {(compressing || processingBg) && (
                    <div
                      style={{
                        position: "absolute",
                        inset: 0,
                        backgroundColor: "rgba(15, 23, 42, 0.45)",
                        color: "#ffffff",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "0.74rem",
                        fontWeight: "700",
                        textAlign: "center",
                        padding: "8px",
                      }}
                    >
                      {processingBg ? "✨ Memisahkan latar..." : "⏳ Mengompresi..."}
                    </div>
                  )}
                </div>
              ) : (
                <UserAvatar
                  src={currentUrl}
                  name={name}
                  size={108}
                  rounded={rounded}
                  border="3px solid var(--border-color)"
                />
              )}

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  flexWrap: "wrap",
                  justifyContent: "center",
                }}
              >
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={saving || deleting}
                  className="btn btn-secondary"
                  style={{ padding: "7px 12px", fontSize: "0.8rem", fontWeight: "700" }}
                >
                  📁 {selectedFile ? "Ganti File" : "Pilih File"}
                </button>
                {allowCamera && (
                  <button
                    type="button"
                    onClick={() => {
                      setCameraError("");
                      setErrorMsg("");
                      setCameraFacing(defaultCameraFacing);
                      setCameraOpen(true);
                    }}
                    disabled={saving || deleting}
                    className="btn btn-secondary"
                    style={{
                      padding: "7px 12px",
                      fontSize: "0.8rem",
                      fontWeight: "700",
                      borderColor: "rgba(59, 130, 246, 0.4)",
                      color: "var(--primary)",
                    }}
                  >
                    📸 Ambil Foto Langsung
                  </button>
                )}
              </div>

              {selectedFile && previewData.sizeKb > 0 && (
                <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap", justifyContent: "center" }}>
                  <span
                    style={{
                      fontSize: "0.72rem",
                      fontWeight: "700",
                      padding: "3px 10px",
                      borderRadius: "999px",
                      backgroundColor: "rgba(16, 185, 129, 0.12)",
                      color: "#059669",
                    }}
                  >
                    {compressing || processingBg
                      ? "⏳ Memproses foto..."
                      : `📦 Siap unggah: ${previewData.sizeKb} KB (256×256)`}
                  </span>
                  {bgMode !== "original" && bgEngine && (
                    <span
                      style={{
                        fontSize: "0.7rem",
                        fontWeight: "700",
                        padding: "3px 8px",
                        borderRadius: "999px",
                        backgroundColor: "rgba(59, 130, 246, 0.1)",
                        color: "var(--primary)",
                      }}
                    >
                      {bgEngine === "ai" ? "✨ AI Potong Latar" : "⚡ Potong Latar Cepat"}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {cameraError && (
            <div
              role="alert"
              style={{
                padding: "8px 11px",
                borderRadius: "8px",
                backgroundColor: "rgba(245, 158, 11, 0.12)",
                border: "1px solid rgba(245, 158, 11, 0.35)",
                color: "#b45309",
                fontSize: "0.76rem",
                fontWeight: "600",
              }}
            >
              ⚠️ {cameraError}
            </div>
          )}

          {/* Auto Background Removal & Studio Pas Foto Color Controls */}
          {!cameraOpen && selectedFile && allowBackgroundEdit && (
            <div
              style={{
                padding: "10px 12px",
                borderRadius: "10px",
                backgroundColor: "var(--bg-secondary)",
                border: "1px solid var(--border-color)",
                display: "flex",
                flexDirection: "column",
                gap: "8px",
              }}
            >
              <div style={{ fontSize: "0.76rem", fontWeight: "800", color: "var(--text-primary)" }}>
                ✨ Hapus &amp; Ganti Latar Belakang Otomatis
              </div>
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
                {PAS_FOTO_BG_PRESETS.map((preset) => {
                  const active = bgMode === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={saving || deleting}
                      onClick={() => setBgMode(preset.id)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "5px",
                        padding: "5px 9px",
                        borderRadius: "8px",
                        border: active
                          ? "1.5px solid var(--primary)"
                          : "1px solid var(--border-color)",
                        backgroundColor: active
                          ? "rgba(59, 130, 246, 0.12)"
                          : "var(--bg-primary)",
                        color: active ? "var(--primary)" : "var(--text-primary)",
                        fontSize: "0.73rem",
                        fontWeight: "700",
                        cursor: "pointer",
                      }}
                    >
                      {preset.id === "original" ? (
                        <span>🖼️</span>
                      ) : preset.id === "transparent" ? (
                        <span
                          style={{
                            width: "12px",
                            height: "12px",
                            borderRadius: "3px",
                            border: "1px solid rgba(148,163,184,0.6)",
                            backgroundImage: CHECKERBOARD_BG,
                            backgroundSize: "6px 6px",
                            display: "inline-block",
                          }}
                        />
                      ) : (
                        <span
                          style={{
                            width: "12px",
                            height: "12px",
                            borderRadius: "50%",
                            backgroundColor: preset.color,
                            border: "1px solid rgba(148,163,184,0.6)",
                            display: "inline-block",
                          }}
                        />
                      )}
                      <span>{preset.label}</span>
                    </button>
                  );
                })}
                <label
                  title="Pilih warna latar belakang kustom"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "5px",
                    padding: "4px 8px",
                    borderRadius: "8px",
                    border:
                      bgMode === "custom"
                        ? "1.5px solid var(--primary)"
                        : "1px solid var(--border-color)",
                    backgroundColor:
                      bgMode === "custom" ? "rgba(59, 130, 246, 0.12)" : "var(--bg-primary)",
                    fontSize: "0.73rem",
                    fontWeight: "700",
                    cursor: "pointer",
                    color: bgMode === "custom" ? "var(--primary)" : "var(--text-primary)",
                  }}
                >
                  <input
                    type="color"
                    value={customBgColor}
                    onChange={(e) => {
                      setCustomBgColor(e.target.value);
                      setBgMode("custom");
                    }}
                    style={{
                      width: "16px",
                      height: "16px",
                      padding: 0,
                      border: "none",
                      background: "none",
                      cursor: "pointer",
                    }}
                  />
                  <span>Kustom</span>
                </label>
              </div>
            </div>
          )}

          {!cameraOpen && selectedFile && (
            <div
              style={{
                padding: "10px 12px",
                borderRadius: "10px",
                backgroundColor: "var(--bg-secondary)",
                border: "1px solid var(--border-color)",
                display: "flex",
                flexDirection: "column",
                gap: "8px",
              }}
            >
              <label style={{ fontSize: "0.74rem", fontWeight: "700", color: "var(--text-secondary)", display: "flex", justifyContent: "space-between" }}>
                <span>🔍 Perbesar (Zoom)</span>
                <span>{zoom.toFixed(1)}×</span>
              </label>
              <input
                type="range"
                min={1}
                max={2.5}
                step={0.1}
                value={zoom}
                onChange={(e) => setZoom(parseFloat(e.target.value))}
                style={{ width: "100%", accentColor: "var(--primary)" }}
              />

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginTop: "2px" }}>
                <div>
                  <label style={{ fontSize: "0.72rem", fontWeight: "700", color: "var(--text-secondary)", display: "block", marginBottom: "2px" }}>
                    ↔️ Geser Kiri/Kanan
                  </label>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.05}
                    value={offsetX}
                    onChange={(e) => setOffsetX(parseFloat(e.target.value))}
                    style={{ width: "100%", accentColor: "var(--primary)" }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: "0.72rem", fontWeight: "700", color: "var(--text-secondary)", display: "block", marginBottom: "2px" }}>
                    ↕️ Geser Atas/Bawah
                  </label>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.05}
                    value={offsetY}
                    onChange={(e) => setOffsetY(parseFloat(e.target.value))}
                    style={{ width: "100%", accentColor: "var(--primary)" }}
                  />
                </div>
              </div>
            </div>
          )}

          {!cameraOpen && !selectedFile && (
            <p style={{ margin: 0, textAlign: "center", fontSize: "0.74rem", color: "var(--text-muted)", lineHeight: 1.45 }}>
              Pilih file atau ambil foto langsung lewat kamera. Setelah foto dipilih, Anda bisa memotong &amp; mengganti warna latar (merah/biru/putih/transparan) secara otomatis.
            </p>
          )}

          {errorMsg && (
            <div
              role="alert"
              style={{
                padding: "9px 12px",
                borderRadius: "8px",
                backgroundColor: "rgba(239, 68, 68, 0.1)",
                border: "1px solid rgba(239, 68, 68, 0.35)",
                color: "#dc2626",
                fontSize: "0.79rem",
                fontWeight: "600",
                lineHeight: 1.4,
              }}
            >
              ⚠️ {errorMsg}
            </div>
          )}
        </div>

        <div
          style={{
            padding: "12px 18px",
            borderTop: "1px solid var(--border-color)",
            backgroundColor: "var(--bg-secondary)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "8px",
            flexWrap: "wrap",
          }}
        >
          <div>
            {canDelete && currentUrl && onDeletePhoto && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={saving || deleting}
                style={{
                  background: "rgba(239, 68, 68, 0.1)",
                  border: "1px solid rgba(239, 68, 68, 0.3)",
                  color: "#dc2626",
                  padding: "7px 12px",
                  borderRadius: "8px",
                  fontSize: "0.78rem",
                  fontWeight: "700",
                  cursor: deleting ? "wait" : "pointer",
                }}
              >
                {deleting ? "Menghapus..." : "🗑️ Hapus Foto"}
              </button>
            )}
          </div>

          <div style={{ display: "flex", gap: "8px" }}>
            <button
              type="button"
              onClick={handleClose}
              disabled={saving || deleting}
              className="btn btn-secondary"
              style={{ padding: "7px 14px", fontSize: "0.82rem" }}
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={!selectedFile || cameraOpen || saving || compressing || processingBg || deleting}
              className="btn btn-primary"
              style={{ padding: "7px 16px", fontSize: "0.82rem", fontWeight: "700" }}
            >
              {saving ? "Memverifikasi & Mengunggah..." : "✅ Simpan Foto"}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
