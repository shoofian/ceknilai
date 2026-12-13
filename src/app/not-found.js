import Link from "next/link";

export default function NotFound() {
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
          maxWidth: "460px",
          textAlign: "center",
          padding: "32px 24px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: "12px",
        }}
      >
        <div
          style={{
            width: "64px",
            height: "64px",
            borderRadius: "50%",
            backgroundColor: "var(--primary-glow)",
            border: "1px solid rgba(59, 130, 246, 0.25)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "2rem",
          }}
        >
          🧭
        </div>
        <div
          style={{
            fontSize: "0.75rem",
            fontWeight: "800",
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: "var(--primary)",
          }}
        >
          Halaman 404 Tidak Ditemukan
        </div>
        <h1 style={{ margin: 0, fontSize: "1.45rem", fontWeight: "800", color: "var(--text-primary)" }}>
          Halaman Tidak Tersedia
        </h1>
        <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--text-secondary)", lineHeight: 1.55 }}>
          Alamat halaman atau tautan kelas yang Anda buka mungkin salah ketik, sudah dipindahkan, atau tidak lagi aktif.
        </p>

        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", justifyContent: "center", marginTop: "8px", width: "100%" }}>
          <Link
            href="/"
            className="btn btn-primary"
            style={{ textDecoration: "none", padding: "10px 18px", fontSize: "0.86rem", fontWeight: "700" }}
          >
            🏠 Ke Portal Siswa
          </Link>
          <Link
            href="/guru/kelas"
            className="btn btn-secondary"
            style={{ textDecoration: "none", padding: "10px 18px", fontSize: "0.86rem", fontWeight: "700" }}
          >
            👨‍🏫 Panel Guru
          </Link>
        </div>
      </div>
    </div>
  );
}
