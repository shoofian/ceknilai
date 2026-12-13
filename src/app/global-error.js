"use client";

import { useEffect } from "react";

export default function GlobalError({ error, reset, unstable_retry }) {
  useEffect(() => {
    console.error("Global Error Boundary:", error);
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
    <html lang="id">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px 16px",
          fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
          backgroundColor: "#f8fafc",
          color: "#0f172a",
        }}
      >
        <div
          style={{
            width: "100%",
            maxWidth: "460px",
            backgroundColor: "#ffffff",
            border: "1px solid #e2e8f0",
            borderTop: "4px solid #ef4444",
            borderRadius: "16px",
            padding: "28px 24px",
            boxShadow: "0 10px 25px rgba(15, 23, 42, 0.08)",
            textAlign: "center",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: "12px",
          }}
        >
          <div style={{ fontSize: "2.4rem", lineHeight: 1 }}>🛠️</div>
          <h1 style={{ margin: 0, fontSize: "1.35rem", fontWeight: 800 }}>
            Aplikasi Mengalami Kendala Tak Terduga
          </h1>
          <p style={{ margin: 0, fontSize: "0.9rem", color: "#475569", lineHeight: 1.55 }}>
            Maaf atas ketidaknyamanannya. Muat ulang halaman untuk memulihkan tampilan CekNilai.
          </p>
          <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", justifyContent: "center", marginTop: "8px" }}>
            <button
              type="button"
              onClick={handleRetry}
              style={{
                padding: "10px 18px",
                borderRadius: "10px",
                border: "none",
                backgroundColor: "#3b82f6",
                color: "#ffffff",
                fontWeight: 700,
                fontSize: "0.86rem",
                cursor: "pointer",
              }}
            >
              🔄 Muat Ulang Halaman
            </button>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== "undefined") window.location.href = "/";
              }}
              style={{
                padding: "10px 18px",
                borderRadius: "10px",
                border: "1px solid #cbd5e1",
                backgroundColor: "#ffffff",
                color: "#334155",
                fontWeight: 700,
                fontSize: "0.86rem",
                cursor: "pointer",
              }}
            >
              🏠 Ke Beranda
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
