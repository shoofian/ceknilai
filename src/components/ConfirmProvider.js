"use client";

import React, { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';

const ConfirmContext = createContext();

export function useConfirm() {
  const context = useContext(ConfirmContext);
  if (!context) {
    throw new Error('useConfirm must be used within a ConfirmProvider');
  }
  return context;
}

function AnimatedSuccessCheck({ size = 56 }) {
  return (
    <div className="success-check-wrapper" style={{ width: size, height: size }}>
      <div className="success-check-ring" />
      <svg className="success-check-svg" viewBox="0 0 52 52" style={{ width: size, height: size }}>
        <circle className="success-check-circle" cx="26" cy="26" r="24" />
        <path className="success-check-path" d="M15 27 L22.5 34.5 L37.5 18.5" />
      </svg>
    </div>
  );
}

export function ConfirmProvider({ children }) {
  const activeModalIdRef = useRef(0);
  const processingRef = useRef(false);
  const successTimerRef = useRef(null);

  const [globalLoading, setGlobalLoading] = useState({
    isOpen: false,
    message: "Sedang memproses..."
  });

  const [successToast, setSuccessToast] = useState({
    isOpen: false,
    id: 0,
    title: "Berhasil!",
    message: "",
    duration: 1900
  });

  const [confirmConfig, setConfirmConfig] = useState({
    modalId: 0,
    isOpen: false,
    title: "",
    message: "",
    confirmText: "OK",
    cancelText: "Batal",
    loadingText: "Memproses...",
    isDanger: false,
    isAlert: false,
    isPrompt: false,
    isProcessing: false,
    promptValue: "",
    onConfirm: null,
    onCancel: null
  });

  useEffect(() => {
    return () => {
      if (successTimerRef.current) clearTimeout(successTimerRef.current);
    };
  }, []);

  const dismissSuccess = useCallback(() => {
    if (successTimerRef.current) {
      clearTimeout(successTimerRef.current);
      successTimerRef.current = null;
    }
    setSuccessToast(prev => prev.isOpen ? { ...prev, isOpen: false } : prev);
  }, []);

  const showSuccess = useCallback((message, options = {}) => {
    if (successTimerRef.current) {
      clearTimeout(successTimerRef.current);
      successTimerRef.current = null;
    }
    const duration = options.duration ?? 1900;
    const toastId = Date.now() + Math.random();
    setSuccessToast({
      isOpen: true,
      id: toastId,
      title: options.title || "Berhasil!",
      message: message || "Proses telah selesai dijalankan.",
      duration
    });
    if (duration > 0) {
      successTimerRef.current = setTimeout(() => {
        setSuccessToast(prev => prev.id === toastId ? { ...prev, isOpen: false } : prev);
        successTimerRef.current = null;
      }, duration);
    }
  }, []);

  const startLoading = useCallback((message = "Sedang memproses...") => {
    setGlobalLoading({ isOpen: true, message });
  }, []);

  const stopLoading = useCallback(() => {
    setGlobalLoading(prev => prev.isOpen ? { ...prev, isOpen: false } : prev);
  }, []);

  const withLoading = useCallback(async (message, asyncFn, successMessage = null) => {
    if (typeof message === 'function') {
      successMessage = asyncFn || null;
      asyncFn = message;
      message = "Sedang memproses...";
    }
    setGlobalLoading({ isOpen: true, message: message || "Sedang memproses..." });
    let result;
    let hadError = false;
    try {
      result = await asyncFn();
    } catch (err) {
      hadError = true;
      throw err;
    } finally {
      setGlobalLoading(prev => prev.isOpen ? { ...prev, isOpen: false } : prev);
    }
    if (!hadError && successMessage && result !== false) {
      showSuccess(successMessage);
    }
    return result;
  }, [showSuccess]);

  const triggerConfirm = useCallback((message, onConfirm, options = {}) => {
    const modalId = ++activeModalIdRef.current;
    processingRef.current = false;
    setConfirmConfig({
      modalId,
      isOpen: true,
      title: options.title || "Konfirmasi",
      message: message,
      confirmText: options.confirmText || "OK",
      cancelText: options.cancelText !== undefined ? options.cancelText : "Batal",
      loadingText: options.loadingText || "Memproses...",
      isDanger: !!options.isDanger,
      isAlert: false,
      isPrompt: false,
      isProcessing: false,
      promptValue: "",
      onConfirm: async () => {
        if (processingRef.current) return;
        if (!onConfirm) {
          setConfirmConfig(prev => prev.modalId === modalId ? { ...prev, isOpen: false, isProcessing: false } : prev);
          return;
        }
        processingRef.current = true;
        setConfirmConfig(prev => prev.modalId === modalId ? { ...prev, isProcessing: true } : prev);
        let result;
        let hadError = false;
        try {
          result = await onConfirm();
        } catch (err) {
          hadError = true;
          throw err;
        } finally {
          processingRef.current = false;
          setConfirmConfig(prev => prev.modalId === modalId ? { ...prev, isOpen: false, isProcessing: false } : prev);
        }
        if (!hadError && options.successText && result !== false && activeModalIdRef.current === modalId) {
          showSuccess(options.successText);
        }
      },
      onCancel: () => {
        if (processingRef.current) return;
        if (options.onCancel) options.onCancel();
        setConfirmConfig(prev => prev.modalId === modalId ? { ...prev, isOpen: false, isProcessing: false } : prev);
      }
    });
  }, [showSuccess]);

  const triggerAlert = useCallback((message, onConfirm = null, options = {}) => {
    const modalId = ++activeModalIdRef.current;
    processingRef.current = false;
    setConfirmConfig({
      modalId,
      isOpen: true,
      title: options.title || "Informasi",
      message: message,
      confirmText: options.confirmText || "Tutup",
      cancelText: "",
      loadingText: "Memproses...",
      isDanger: !!options.isDanger,
      isAlert: true,
      isPrompt: false,
      isProcessing: false,
      promptValue: "",
      onConfirm: () => {
        if (onConfirm) onConfirm();
        setConfirmConfig(prev => prev.modalId === modalId ? { ...prev, isOpen: false, isProcessing: false } : prev);
      },
      onCancel: () => {
        setConfirmConfig(prev => prev.modalId === modalId ? { ...prev, isOpen: false, isProcessing: false } : prev);
      }
    });
  }, []);

  const triggerPrompt = useCallback((message, onSubmit, options = {}) => {
    const modalId = ++activeModalIdRef.current;
    processingRef.current = false;
    setConfirmConfig({
      modalId,
      isOpen: true,
      title: options.title || "Input",
      message: message,
      confirmText: options.confirmText || "OK",
      cancelText: options.cancelText !== undefined ? options.cancelText : "Batal",
      loadingText: options.loadingText || "Memproses...",
      isDanger: !!options.isDanger,
      isAlert: false,
      isPrompt: true,
      isProcessing: false,
      promptValue: options.defaultValue || "",
      onConfirm: async (val) => {
        if (processingRef.current) return;
        if (!onSubmit) {
          setConfirmConfig(prev => prev.modalId === modalId ? { ...prev, isOpen: false, isProcessing: false } : prev);
          return;
        }
        processingRef.current = true;
        setConfirmConfig(prev => prev.modalId === modalId ? { ...prev, isProcessing: true } : prev);
        let result;
        let hadError = false;
        try {
          result = await onSubmit(val);
        } catch (err) {
          hadError = true;
          throw err;
        } finally {
          processingRef.current = false;
          setConfirmConfig(prev => prev.modalId === modalId ? { ...prev, isOpen: false, isProcessing: false } : prev);
        }
        if (!hadError && options.successText && result !== false && activeModalIdRef.current === modalId) {
          showSuccess(options.successText);
        }
      },
      onCancel: () => {
        if (processingRef.current) return;
        if (options.onCancel) options.onCancel();
        setConfirmConfig(prev => prev.modalId === modalId ? { ...prev, isOpen: false, isProcessing: false } : prev);
      }
    });
  }, [showSuccess]);

  const confirmAsync = useCallback((message, options = {}) => {
    return new Promise((resolve) => {
      triggerConfirm(message, () => resolve(true), { ...options, onCancel: () => resolve(false) });
    });
  }, [triggerConfirm]);

  const alertAsync = useCallback((message, options = {}) => {
    return new Promise((resolve) => {
      triggerAlert(message, () => resolve(), options);
    });
  }, [triggerAlert]);

  const promptAsync = useCallback((message, options = {}) => {
    return new Promise((resolve) => {
      triggerPrompt(message, (val) => resolve(val), { ...options, onCancel: () => resolve(null) });
    });
  }, [triggerPrompt]);

  return (
    <ConfirmContext.Provider value={{ triggerConfirm, triggerAlert, triggerPrompt, confirmAsync, alertAsync, promptAsync, startLoading, stopLoading, withLoading, showSuccess, dismissSuccess }}>
      {children}
      {globalLoading.isOpen && !confirmConfig.isOpen && (
        <div
          className="modal-overlay"
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(0,0,0,0.45)",
            backdropFilter: "blur(4px)",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            zIndex: 999998,
            padding: "20px"
          }}
        >
          <div
            className="glass-card animate-fade-in"
            style={{
              width: "100%",
              maxWidth: "340px",
              padding: "24px",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              textAlign: "center",
              gap: "14px",
              border: "1px solid var(--border-focus)",
              boxShadow: "var(--shadow-lg), 0 0 30px rgba(0,0,0,0.2)"
            }}
          >
            <div style={{ position: "relative", width: "44px", height: "44px", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <span
                className="spinner"
                style={{
                  width: "40px",
                  height: "40px",
                  border: "3px solid rgba(59, 130, 246, 0.2)",
                  borderTopColor: "var(--primary)",
                  borderRadius: "50%",
                  display: "inline-block",
                  animation: "spin 0.8s linear infinite"
                }}
              />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "4px", width: "100%" }}>
              <div style={{ fontSize: "0.95rem", fontWeight: "700", color: "var(--text-primary)" }}>
                {globalLoading.message}
              </div>
              <div style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
                Mohon tunggu sebentar...
              </div>
            </div>
            <div className="progress-bar-indeterminate" style={{ color: "var(--primary)" }} />
          </div>
        </div>
      )}
      {successToast.isOpen && !confirmConfig.isOpen && !globalLoading.isOpen && (
        <div
          key={successToast.id}
          style={{
            position: "fixed",
            inset: 0,
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            zIndex: 1000000,
            padding: "20px",
            pointerEvents: "none"
          }}
        >
          <div
            onClick={dismissSuccess}
            className="glass-card success-toast-card"
            title="Klik untuk menutup"
            style={{
              pointerEvents: "auto",
              cursor: "pointer",
              width: "100%",
              maxWidth: "340px",
              padding: "22px 24px 18px",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              textAlign: "center",
              gap: "12px",
              border: "1px solid rgba(16, 185, 129, 0.35)",
              boxShadow: "var(--shadow-lg), 0 12px 35px rgba(16, 185, 129, 0.18)"
            }}
          >
            <AnimatedSuccessCheck size={56} />
            <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
              <div style={{ fontSize: "1.05rem", fontWeight: "800", color: "#10b981" }}>
                {successToast.title}
              </div>
              <div style={{ fontSize: "0.9rem", fontWeight: "600", color: "var(--text-primary)", lineHeight: "1.45" }}>
                {successToast.message}
              </div>
            </div>
            <div className="success-countdown-bar" style={{ marginTop: "4px" }}>
              <div
                className="success-countdown-fill"
                style={{ animationDuration: `${successToast.duration}ms` }}
              />
            </div>
          </div>
        </div>
      )}
      {confirmConfig.isOpen && (
        <div className="modal-overlay" style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.5)", backdropFilter: confirmConfig.isProcessing ? "blur(3px)" : undefined, display: "flex", justifyContent: "center", alignItems: "center", zIndex: 999999, padding: "20px" }}>
          <div className="glass-card animate-fade-in" style={{ width: "100%", maxWidth: "420px", padding: "24px", display: "flex", flexDirection: "column", gap: "16px", border: confirmConfig.isDanger ? "1px solid rgba(239, 68, 68, 0.3)" : "1px solid var(--border-focus)", boxShadow: "var(--shadow-lg), 0 0 30px rgba(0,0,0,0.2)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <div style={{ width: "40px", height: "40px", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", backgroundColor: confirmConfig.isDanger ? "rgba(239, 68, 68, 0.1)" : "rgba(59, 130, 246, 0.1)", color: confirmConfig.isDanger ? "var(--danger)" : "var(--primary)", fontSize: "1.2rem", flexShrink: 0 }}>
                {confirmConfig.isProcessing ? (
                  <span
                    className="spinner"
                    style={{
                      width: "20px",
                      height: "20px",
                      border: `2.5px solid ${confirmConfig.isDanger ? "rgba(239, 68, 68, 0.25)" : "rgba(59, 130, 246, 0.25)"}`,
                      borderTopColor: confirmConfig.isDanger ? "var(--danger)" : "var(--primary)",
                      borderRadius: "50%",
                      display: "inline-block",
                      animation: "spin 0.8s linear infinite"
                    }}
                  />
                ) : (() => {
                  const titleLower = (confirmConfig.title || "").toLowerCase();
                  if (confirmConfig.isDanger || titleLower.includes("⚠️") || titleLower.includes("hapus") || titleLower.includes("delete")) return "⚠️";
                  if (titleLower.includes("sukses") || titleLower.includes("berhasil")) {
                    return <AnimatedSuccessCheck size={40} />;
                  }
                  return "ℹ️";
                })()}
              </div>
              <div>
                <h4 style={{ margin: 0, fontSize: "1.1rem", fontWeight: "800", color: confirmConfig.isDanger ? "var(--danger)" : "var(--text-primary)" }}>
                  {confirmConfig.title.replace("⚠️", "").trim() || "Konfirmasi"}
                </h4>
              </div>
            </div>
            
            <p style={{ margin: 0, fontSize: "0.95rem", color: "var(--text-secondary)", lineHeight: "1.5", whiteSpace: "pre-line" }}>
              {confirmConfig.message}
            </p>
            
            {confirmConfig.isPrompt && (
              <input 
                type="text" 
                value={confirmConfig.promptValue} 
                onChange={(e) => setConfirmConfig(prev => ({ ...prev, promptValue: e.target.value }))}
                disabled={confirmConfig.isProcessing}
                className="form-input" 
                autoFocus
                style={{ width: "100%", padding: "10px", borderRadius: "8px", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)", outline: "none", opacity: confirmConfig.isProcessing ? 0.6 : 1 }}
              />
            )}

            {confirmConfig.isProcessing && (
              <div style={{ display: "flex", flexDirection: "column", gap: "8px", padding: "10px 12px", borderRadius: "8px", backgroundColor: confirmConfig.isDanger ? "rgba(239, 68, 68, 0.06)" : "rgba(59, 130, 246, 0.06)", border: confirmConfig.isDanger ? "1px solid rgba(239, 68, 68, 0.18)" : "1px solid rgba(59, 130, 246, 0.18)" }}>
                <div style={{ fontSize: "0.82rem", fontWeight: "600", color: confirmConfig.isDanger ? "var(--danger)" : "var(--primary)", display: "flex", alignItems: "center", gap: "8px" }}>
                  <span>Sedang menjalankan proses di server, mohon tunggu...</span>
                </div>
                <div className="progress-bar-indeterminate" style={{ color: confirmConfig.isDanger ? "var(--danger)" : "var(--primary)" }} />
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "8px" }}>
              {!confirmConfig.isAlert && confirmConfig.cancelText && (
                <button 
                  onClick={confirmConfig.onCancel}
                  disabled={confirmConfig.isProcessing}
                  className="btn btn-secondary"
                  style={{ padding: "8px 16px", fontWeight: "600", color: "var(--text-secondary)", backgroundColor: "var(--bg-tertiary)", border: "1px solid var(--border-color)", borderRadius: "8px", cursor: confirmConfig.isProcessing ? "not-allowed" : "pointer", opacity: confirmConfig.isProcessing ? 0.5 : 1 }}
                >
                  {confirmConfig.cancelText}
                </button>
              )}
              <button 
                onClick={() => confirmConfig.isPrompt ? confirmConfig.onConfirm(confirmConfig.promptValue) : confirmConfig.onConfirm()}
                disabled={confirmConfig.isProcessing}
                className={confirmConfig.isDanger ? "btn btn-danger" : "btn btn-primary"}
                style={{ 
                  padding: "8px 16px", 
                  fontWeight: "600",
                  backgroundColor: confirmConfig.isDanger ? "var(--danger)" : "var(--primary)",
                  color: "white",
                  border: confirmConfig.isDanger ? "1px solid var(--danger)" : "1px solid var(--primary)",
                  borderRadius: "8px",
                  cursor: confirmConfig.isProcessing ? "not-allowed" : "pointer",
                  opacity: confirmConfig.isProcessing ? 0.85 : 1,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "6px"
                }}
              >
                {confirmConfig.isProcessing ? (
                  <>
                    <span className="btn-spinner" />
                    <span>{confirmConfig.loadingText}</span>
                  </>
                ) : (
                  confirmConfig.confirmText
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}
