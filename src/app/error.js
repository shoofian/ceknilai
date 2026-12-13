"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function ErrorPage({ error, reset, unstable_retry }) {
  useEffect(() => {
    console.error("App Error Boundary:", error);
  }, [error]);

  const handleRetry = () => {
    if (typeof unstable_retry === "function") {
      unstable_retry();
    } else if (typeof reset === "function") {
      reset();
    } else if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  return (
    <div
      style={{
        flex: 1,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px 16px",
        minHeight: "70vh",
      }}
    >
      <div
        className="glass-card animate-fade-in"
        style={{
          width: "100%",
          maxWidth: "480px",
          textAlign: "center",
          padding: "32px 24px",
          borderTop: "4px solid #ef4444",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: "12px",
        }}
      >
        <div style={{ fontSize: "2.4rem", lineHeight: 1 }}>⚠️</div>
        <h1 style={{ margin: 0, fontSize: "1.4rem", fontWeight: "800", color: "var(--text-primary)" }}>
          Terjadi Gangguan Sementara
        </h1>
        <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--text-secondary)", lineHeight: 1.55 }}>
          Halaman gagal dimuat sempurna (kemungkinan koneksi terputus atau sesi terinterupsi). Data yang sudah tersimpan tetap aman.
        </p>

        {error?.digest && (
          <div
            style={{
              fontSize: "0.72rem",
              fontFamily: "monospace",
              color: "var(--text-muted)",
              backgroundColor: "var(--bg-secondary)",
              border: "1px solid var(--border-color)",
              padding: "3px 10px",
              borderRadius: "999px",
            }}
          >
            Kode Ref: {error.digest}
          </div>
        )}

        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", justifyContent: "center", marginTop: "8px", width: "100%" }}>
          <button
            type="button"
            onClick={handleRetry}
            className="btn btn-primary"
            style={{ padding: "10px 18px", fontSize: "0.86rem", fontWeight: "700" }}
          >
            🔄 Coba Muat Ulang
          </button>
          <Link
            href="/"
            className="btn btn-secondary"
            style={{ textDecoration: "none", padding: "10px 18px", fontSize: "0.86rem", fontWeight: "700" }}
          >
            🏠 Kembali ke Beranda
          </Link>
        </div>
      </div>
    </div>
  );
}
