"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { usePrivacyMask } from "@/components/PrivacyMaskContext";
import UserAvatar from "@/components/UserAvatar";

export default function GlobalStudentSearchModal({ isOpen, onClose }) {
  const router = useRouter();
  const { maskName, maskNisn, isPrivacyMasked } = usePrivacyMask();
  const inputRef = useRef(null);
  const cacheRef = useRef(new Map());

  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 30);
    return () => clearTimeout(timer);
  }, [isOpen]);

  const trimmedQuery = query.trim();
  const displayedResults = trimmedQuery.length < 2 ? [] : results;

  const handleQueryChange = (nextRaw) => {
    setQuery(nextRaw);
    setErrorMsg("");
    setActiveIdx(0);
    const clean = nextRaw.trim();
    if (clean.length < 2) {
      setLoading(false);
      return;
    }
    const cacheKey = clean.toLowerCase();
    if (cacheRef.current.has(cacheKey)) {
      setResults(cacheRef.current.get(cacheKey));
      setLoading(false);
    } else {
      setLoading(true);
    }
  };

  useEffect(() => {
    if (!isOpen || trimmedQuery.length < 2) return;
    const cacheKey = trimmedQuery.toLowerCase();
    if (cacheRef.current.has(cacheKey)) return;

    const controller = new AbortController();
    const debounce = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/guru/search-siswa?q=${encodeURIComponent(trimmedQuery)}`,
          { signal: controller.signal }
        );
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Gagal mencari siswa.");
        const list = Array.isArray(data.results) ? data.results : [];
        if (cacheRef.current.size > 40) {
          cacheRef.current.clear();
        }
        cacheRef.current.set(cacheKey, list);
        setResults(list);
        setActiveIdx(0);
      } catch (err) {
        if (err.name === "AbortError") return;
        setErrorMsg(err.message || "Gagal memuat hasil pencarian.");
      } finally {
        setLoading(false);
      }
    }, 260);

    return () => {
      clearTimeout(debounce);
      controller.abort();
    };
  }, [trimmedQuery, isOpen]);

  if (!isOpen) return null;

  const openInClass = (item) => {
    onClose();
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("ceknilai:focus-student-filter", {
          detail: { kelasId: item.kelasId, query: item.nisn },
        })
      );
    }
    router.push(`/guru/kelas/${item.kelasId}?cari=${encodeURIComponent(item.nisn)}`);
  };

  const openInRemedial = (item) => {
    onClose();
    router.push(`/guru/remedial?cari=${encodeURIComponent(item.nisn)}`);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === "ArrowDown" && displayedResults.length > 0) {
      e.preventDefault();
      setActiveIdx((prev) => (prev + 1) % displayedResults.length);
      return;
    }
    if (e.key === "ArrowUp" && displayedResults.length > 0) {
      e.preventDefault();
      setActiveIdx((prev) => (prev - 1 + displayedResults.length) % displayedResults.length);
      return;
    }
    if (e.key === "Enter" && displayedResults[activeIdx]) {
      e.preventDefault();
      openInClass(displayedResults[activeIdx]);
    }
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(15, 23, 42, 0.58)",
        backdropFilter: "blur(4px)",
        zIndex: 1400,
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "center",
        padding: "clamp(16px, 8vh, 72px) 14px 16px",
      }}
      className="animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        className="glass-card"
        style={{
          width: "100%",
          maxWidth: "600px",
          maxHeight: "82dvh",
          padding: 0,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          backgroundColor: "var(--bg-primary)",
          boxShadow: "0 20px 50px rgba(0, 0, 0, 0.35)",
        }}
      >
        {/* Search Input Header */}
        <div
          style={{
            padding: "12px 14px",
            borderBottom: "1px solid var(--border-color)",
            display: "flex",
            alignItems: "center",
            gap: "10px",
            backgroundColor: "var(--bg-tertiary)",
          }}
        >
          <span style={{ fontSize: "1.1rem" }}>🔍</span>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            placeholder="Cari nama atau NISN siswa di seluruh kelas aktif..."
            aria-label="Pencarian cepat siswa lintas kelas"
            style={{
              flex: 1,
              minWidth: 0,
              border: "none",
              background: "transparent",
              outline: "none",
              fontSize: "0.95rem",
              fontWeight: "600",
              color: "var(--text-primary)",
            }}
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                handleQueryChange("");
                inputRef.current?.focus();
              }}
              aria-label="Hapus kata kunci"
              style={{
                background: "none",
                border: "none",
                cursor: "pointer",
                fontSize: "0.9rem",
                color: "var(--text-muted)",
                padding: "4px 6px",
              }}
            >
              ✕
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: "4px 9px",
              borderRadius: "6px",
              border: "1px solid var(--border-color)",
              backgroundColor: "var(--bg-secondary)",
              color: "var(--text-muted)",
              fontSize: "0.72rem",
              fontWeight: "700",
              cursor: "pointer",
            }}
          >
            Esc
          </button>
        </div>

        {/* Results Body */}
        <div
          style={{
            padding: "12px 14px",
            overflowY: "auto",
            flex: 1,
            display: "flex",
            flexDirection: "column",
            gap: "8px",
          }}
        >
          {trimmedQuery.length < 2 ? (
            <div style={{ textAlign: "center", padding: "28px 14px", color: "var(--text-muted)", fontSize: "0.84rem", lineHeight: 1.5 }}>
              Ketik minimal <strong>2 huruf</strong> nama siswa atau NISN.<br />
              Gunakan panah <strong>↑ ↓</strong> dan <strong>Enter</strong> untuk langsung membuka kelas siswa.
            </div>
          ) : loading ? (
            <div style={{ textAlign: "center", padding: "28px 14px", color: "var(--text-secondary)", fontSize: "0.85rem" }}>
              ⏳ Mencari siswa lintas kelas...
            </div>
          ) : errorMsg ? (
            <div style={{ textAlign: "center", padding: "20px 14px", color: "#dc2626", fontSize: "0.84rem" }}>
              {errorMsg}
            </div>
          ) : displayedResults.length === 0 ? (
            <div style={{ textAlign: "center", padding: "28px 14px", color: "var(--text-muted)", fontSize: "0.84rem" }}>
              Tidak ditemukan siswa aktif yang cocok dengan &ldquo;{trimmedQuery}&rdquo;.
            </div>
          ) : (
            displayedResults.map((item, idx) => {
              const isActive = idx === activeIdx;
              return (
                <div
                  key={`${item.kelasId}-${item.nisn}`}
                  onMouseEnter={() => setActiveIdx(idx)}
                  style={{
                    padding: "10px 12px",
                    borderRadius: "10px",
                    border: isActive
                      ? "1.5px solid var(--primary)"
                      : "1px solid var(--border-color)",
                    backgroundColor: isActive
                      ? "rgba(59, 130, 246, 0.06)"
                      : "var(--bg-secondary)",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "10px",
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0, flex: "1 1 210px" }}>
                    <UserAvatar
                      src={item.fotoUrl}
                      name={item.nama}
                      size={34}
                      masked={isPrivacyMasked}
                    />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                        <span style={{ fontWeight: "800", fontSize: "0.9rem", color: "var(--text-primary)" }}>
                          {maskName(item.nama)}
                        </span>
                      <span style={{ fontSize: "0.72rem", fontFamily: "monospace", color: "var(--text-muted)" }}>
                        {maskNisn(item.nisn)}
                      </span>
                      {item.openTicketCount > 0 && (
                        <span
                          style={{
                            fontSize: "0.66rem",
                            fontWeight: "800",
                            padding: "1px 7px",
                            borderRadius: "999px",
                            backgroundColor: "rgba(245, 158, 11, 0.16)",
                            color: "#b45309",
                          }}
                        >
                          📩 {item.openTicketCount} Tiket
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", marginTop: "3px" }}>
                      <strong style={{ color: "var(--primary)" }}>{item.namaKelas}</strong> • {item.mataPelajaran}
                      {item.semester ? ` (${item.semester} ${item.tahunAjaran})` : ""}
                    </div>
                  </div>
                  </div>

                  <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      onClick={() => openInClass(item)}
                      className="btn btn-primary"
                      style={{ padding: "6px 10px", fontSize: "0.74rem", fontWeight: "700" }}
                    >
                      📊 Buka di Kelas
                    </button>
                    <button
                      type="button"
                      onClick={() => openInRemedial(item)}
                      className="btn btn-secondary"
                      style={{ padding: "6px 10px", fontSize: "0.74rem", fontWeight: "700" }}
                    >
                      ✨ Posko Remedial
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
