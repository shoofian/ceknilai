"use client";
 
import { useState, useEffect } from "react";
import Link from "next/link";
import { useConfirm } from "@/components/ConfirmProvider";
 
export default function ArsipKelas() {
  const { confirmAsync, alertAsync, promptAsync, withLoading } = useConfirm();

  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState("");
  const [kelas, setKelas] = useState([]);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  
  // Filter States
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTahunAjaran, setSelectedTahunAjaran] = useState("Semua");
  const [selectedSemester, setSelectedSemester] = useState("Semua");
  const [selectedMataPelajaran, setSelectedMataPelajaran] = useState("Semua");
  const [selectedTingkatan, setSelectedTingkatan] = useState("Semua");

  const fetchArchivedKelas = async () => {
    setLoading(true);
    setFetchError("");
    try {
      const response = await fetch("/api/kelas?archived=true&summary=true");
      if (response.ok) {
        const data = await response.json();
        setKelas(Array.isArray(data) ? data : []);
      } else {
        const errData = await response.json().catch(() => ({}));
        setFetchError(errData.error || "Gagal memuat daftar arsip kelas.");
      }
    } catch (err) {
      console.error("Gagal mengambil arsip kelas", err);
      setFetchError("Koneksi terputus saat memuat arsip kelas.");
    } finally {
      setLoading(false);
    }
  };
 
  useEffect(() => {
    fetchArchivedKelas();
  }, []);

  const toggleSelect = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
 
  const handleRestore = async (id, name) => {
    if (await confirmAsync(`Apakah Anda yakin ingin memulihkan kelas "${name}"? Kelas ini akan kembali muncul di daftar kelas aktif.`)) {
      await withLoading("Memulihkan kelas...", async () => {
        try {
          const response = await fetch(`/api/kelas/${id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ archived: false }),
          });
          
          if (response.ok) {
            await fetchArchivedKelas();
            return true;
          } else {
            const data = await response.json();
            await alertAsync(data.error || "Gagal memulihkan kelas.");
            return false;
          }
        } catch (err) {
          console.error("Restore failed", err);
          await alertAsync("Terjadi kesalahan koneksi.");
          return false;
        }
      }, `Kelas "${name}" berhasil dipulihkan!`);
    }
  };
 
  const handleDelete = async (id, name) => {
    const ok = await confirmAsync(
      `Tindakan ini PERMANEN dan akan menghapus kelas "${name}" beserta seluruh data siswa, presensi, dan nilainya.\n\nData yang sudah dihapus tidak dapat dipulihkan lagi.`,
      {
        title: "Hapus Permanen Kelas",
        confirmText: "Lanjut Hapus",
        cancelText: "Batal",
        isDanger: true,
      }
    );
    if (!ok) return;

    const typed = await promptAsync(
      `Ketik kata HAPUS untuk mengonfirmasi penghapusan permanen kelas "${name}":`,
      "",
      { title: "Verifikasi Hapus Permanen", placeholder: "Ketik HAPUS", confirmText: "Hapus Permanen", cancelText: "Batal" }
    );
    if (!typed || typed.trim().toUpperCase() !== "HAPUS") {
      if (typed !== null) {
        await alertAsync("Konfirmasi tidak cocok. Penghapusan dibatalkan.");
      }
      return;
    }

    await withLoading("Menghapus kelas permanen...", async () => {
      try {
        const response = await fetch(`/api/kelas/${id}`, {
          method: "DELETE",
        });
        
        if (response.ok) {
          setSelectedIds((prev) => {
            const next = new Set(prev);
            next.delete(id);
            return next;
          });
          await fetchArchivedKelas();
          return true;
        } else {
          const data = await response.json();
          await alertAsync(data.error || "Gagal menghapus kelas.");
          return false;
        }
      } catch (err) {
        console.error("Delete failed", err);
        await alertAsync("Terjadi kesalahan koneksi.");
        return false;
      }
    }, `Kelas "${name}" berhasil dihapus permanen.`);
  };

  const handleBulkRestore = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    const ok = await confirmAsync(`Pulihkan ${ids.length} kelas terpilih kembali ke daftar kelas aktif?`, {
      title: "Pulihkan Banyak Kelas",
      confirmText: `Pulihkan (${ids.length})`,
    });
    if (!ok) return;

    await withLoading(`Memulihkan ${ids.length} kelas...`, async () => {
      try {
        const res = await fetch("/api/kelas/batch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "restore", kelasIds: ids }),
        });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          await alertAsync(d.error || "Gagal memulihkan kelas terpilih.");
          return false;
        }
        setSelectedIds(new Set());
        await fetchArchivedKelas();
        return true;
      } catch {
        await alertAsync("Terjadi kesalahan koneksi.");
        return false;
      }
    }, `${ids.length} kelas berhasil dipulihkan!`);
  };

  const handleBulkDelete = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    const ok = await confirmAsync(
      `Anda akan menghapus PERMANEN ${ids.length} kelas arsip beserta seluruh siswa dan nilainya. Data tidak bisa dikembalikan.`,
      { title: "Hapus Permanen Banyak Kelas", confirmText: "Lanjut Hapus", isDanger: true }
    );
    if (!ok) return;

    const typed = await promptAsync(
      `Ketik kata HAPUS untuk mengonfirmasi penghapusan permanen ${ids.length} kelas:`,
      "",
      { title: "Verifikasi Hapus Massal", placeholder: "Ketik HAPUS", confirmText: `Hapus (${ids.length})` }
    );
    if (!typed || typed.trim().toUpperCase() !== "HAPUS") {
      if (typed !== null) await alertAsync("Konfirmasi tidak cocok. Penghapusan dibatalkan.");
      return;
    }

    await withLoading(`Menghapus ${ids.length} kelas permanen...`, async () => {
      try {
        const results = await Promise.all(
          ids.map((id) => fetch(`/api/kelas/${id}`, { method: "DELETE" }))
        );
        const failCount = results.filter((r) => !r.ok).length;
        setSelectedIds(new Set());
        await fetchArchivedKelas();
        if (failCount > 0) {
          await alertAsync(`${failCount} kelas gagal dihapus.`);
          return false;
        }
        return true;
      } catch {
        await alertAsync("Terjadi kesalahan koneksi.");
        return false;
      }
    }, `${ids.length} kelas berhasil dihapus permanen.`);
  };

  // Dynamic filter options derived from data
  const tahunAjaranOptions = ["Semua", ...Array.from(new Set(kelas.map(k => k.tahunAjaran).filter(Boolean))).sort()];
  const semesterOptions = ["Semua", ...Array.from(new Set(kelas.map(k => k.semester || "Ganjil").filter(Boolean))).sort()];
  const mataPelajaranOptions = ["Semua", ...Array.from(new Set(kelas.map(k => k.mataPelajaran || "Informatika").filter(Boolean))).sort()];
  const tingkatanOptions = [
    "Semua",
    ...Array.from(new Set(kelas.map(k => k.tingkatan).filter(Boolean)))
      .sort((a, b) => {
        const na = Number(a);
        const nb = Number(b);
        if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
        return String(a).localeCompare(String(b));
      })
      .map(String),
  ];

  const hasActiveFilter =
    searchQuery.trim() !== "" ||
    selectedTahunAjaran !== "Semua" ||
    selectedSemester !== "Semua" ||
    selectedMataPelajaran !== "Semua" ||
    selectedTingkatan !== "Semua";

  const resetFilters = () => {
    setSearchQuery("");
    setSelectedTahunAjaran("Semua");
    setSelectedSemester("Semua");
    setSelectedMataPelajaran("Semua");
    setSelectedTingkatan("Semua");
  };

  const filteredKelas = kelas.filter(k => {
    const matchesSearch = k.nama.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          (k.mataPelajaran || "Informatika").toLowerCase().includes(searchQuery.toLowerCase());
    const matchesTahun = selectedTahunAjaran === "Semua" || k.tahunAjaran === selectedTahunAjaran;
    const matchesSemester = selectedSemester === "Semua" || (k.semester || "Ganjil") === selectedSemester;
    const matchesMapel = selectedMataPelajaran === "Semua" || (k.mataPelajaran || "Informatika") === selectedMataPelajaran;
    const matchesTingkatan = selectedTingkatan === "Semua" || String(k.tingkatan) === selectedTingkatan;
    return matchesSearch && matchesTahun && matchesSemester && matchesMapel && matchesTingkatan;
  });
 
  return (
    <div className="animate-fade-in" style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
      
      {/* Title */}
      <div className="page-title-section">
        <h1 className="page-title">Arsip Kelas</h1>
        <p className="page-subtitle">Kelas yang diarsipkan tetap aman dan tidak terhapus. Anda dapat membukanya atau memulihkannya ke Daftar Kelas kapan saja.</p>
      </div>
 
      {loading ? (
        <div style={{ display: "flex", justifyContent: "center", padding: "40px 0" }}>
          <span className="spinner" style={{ width: "30px", height: "30px", border: "3px solid var(--primary)", borderTopColor: "transparent", borderRadius: "50%", display: "inline-block", animation: "spin 0.8s linear infinite" }}></span>
        </div>
      ) : fetchError ? (
        <div style={{ padding: "40px 20px", textAlign: "center", backgroundColor: "var(--danger-glow)", borderRadius: "var(--radius-md)", border: "1px solid rgba(239, 68, 68, 0.25)", display: "flex", flexDirection: "column", alignItems: "center", gap: "12px" }}>
          <div style={{ fontSize: "1.6rem" }}>⚠️</div>
          <div style={{ fontWeight: "700", color: "var(--danger)" }}>{fetchError}</div>
          <button type="button" onClick={fetchArchivedKelas} className="btn btn-primary" style={{ padding: "8px 16px", fontSize: "0.85rem" }}>
            🔄 Coba Lagi
          </button>
        </div>
      ) : kelas.length > 0 ? (
        <>
          {/* Filter Bar */}
          <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: "12px", padding: "16px" }}>
            <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", alignItems: "center" }}>
              <div style={{ flex: "1 1 220px", minWidth: 0, margin: 0 }}>
                <input
                  type="text"
                  placeholder="🔍 Cari nama kelas atau mapel..."
                  className="form-input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{ padding: "8px 12px", fontSize: "0.85rem", width: "100%" }}
                  aria-label="Cari nama kelas atau mata pelajaran"
                />
              </div>

              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                <button
                  type="button"
                  onClick={() => {
                    if (selectedIds.size === filteredKelas.length && filteredKelas.length > 0) {
                      setSelectedIds(new Set());
                    } else {
                      setSelectedIds(new Set(filteredKelas.map((k) => k.id)));
                    }
                  }}
                  className="btn btn-secondary"
                  style={{ padding: "7px 11px", fontSize: "0.8rem", fontWeight: "700" }}
                >
                  ☑️ {selectedIds.size > 0 && selectedIds.size === filteredKelas.length ? "Batal Pilih" : "Pilih Semua"}
                </button>
                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="btn btn-secondary"
                    style={{ padding: "7px 11px", fontSize: "0.8rem" }}
                  >
                    ✕ Reset Filter
                  </button>
                )}
              </div>
            </div>

            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "flex-end" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <label htmlFor="arsip-ta" style={{ fontSize: "0.72rem", fontWeight: "700", color: "var(--text-secondary)" }}>Tahun Pelajaran</label>
                <select
                  id="arsip-ta"
                  className="form-input"
                  value={selectedTahunAjaran}
                  onChange={(e) => setSelectedTahunAjaran(e.target.value)}
                  style={{ padding: "6px 10px", fontSize: "0.82rem", borderRadius: "var(--radius-sm)", width: "auto", minWidth: "120px" }}
                >
                  {tahunAjaranOptions.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </div>
 
              <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <label htmlFor="arsip-smt" style={{ fontSize: "0.72rem", fontWeight: "700", color: "var(--text-secondary)" }}>Semester</label>
                <select
                  id="arsip-smt"
                  className="form-input"
                  value={selectedSemester}
                  onChange={(e) => setSelectedSemester(e.target.value)}
                  style={{ padding: "6px 10px", fontSize: "0.82rem", borderRadius: "var(--radius-sm)", width: "auto", minWidth: "105px" }}
                >
                  {semesterOptions.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </div>
 
              <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <label htmlFor="arsip-mapel" style={{ fontSize: "0.72rem", fontWeight: "700", color: "var(--text-secondary)" }}>Mata Pelajaran</label>
                <select
                  id="arsip-mapel"
                  className="form-input"
                  value={selectedMataPelajaran}
                  onChange={(e) => setSelectedMataPelajaran(e.target.value)}
                  style={{ padding: "6px 10px", fontSize: "0.82rem", borderRadius: "var(--radius-sm)", width: "auto", minWidth: "130px" }}
                >
                  {mataPelajaranOptions.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <label htmlFor="arsip-tingkatan" style={{ fontSize: "0.72rem", fontWeight: "700", color: "var(--text-secondary)" }}>Tingkatan</label>
                <select
                  id="arsip-tingkatan"
                  className="form-input"
                  value={selectedTingkatan}
                  onChange={(e) => setSelectedTingkatan(e.target.value)}
                  style={{ padding: "6px 10px", fontSize: "0.82rem", borderRadius: "var(--radius-sm)", width: "auto", minWidth: "110px" }}
                >
                  {tingkatanOptions.map(opt => <option key={opt} value={opt}>{opt === "Semua" ? "Semua" : (opt === "Ekskul" ? "Ekskul" : `Kelas ${opt}`)}</option>)}
                </select>
              </div>

              <span style={{ fontSize: "0.76rem", color: "var(--text-muted)", marginLeft: "auto", alignSelf: "center" }}>
                Menampilkan <strong>{filteredKelas.length}</strong> dari {kelas.length} arsip
              </span>
            </div>

            {selectedIds.size > 0 && (
              <div className="animate-fade-in" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px", paddingTop: "10px", borderTop: "1px dashed var(--border-color)" }}>
                <span style={{ fontSize: "0.8rem", fontWeight: "700", color: "var(--primary)" }}>
                  {selectedIds.size} kelas dipilih
                </span>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                  <button type="button" onClick={handleBulkRestore} className="btn btn-primary" style={{ padding: "6px 12px", fontSize: "0.78rem" }}>
                    ♻️ Pulihkan ({selectedIds.size})
                  </button>
                  <button type="button" onClick={handleBulkDelete} className="btn btn-secondary" style={{ padding: "6px 12px", fontSize: "0.78rem", color: "var(--danger)", borderColor: "rgba(239, 68, 68, 0.35)", backgroundColor: "var(--danger-glow)" }}>
                    🗑️ Hapus Permanen ({selectedIds.size})
                  </button>
                </div>
              </div>
            )}
          </div>
 
          {filteredKelas.length > 0 ? (
            <div className="grid-kelas">
              {filteredKelas.map((k) => {
                const isSelected = selectedIds.has(k.id);
                return (
                <div key={k.id} className="glass-card animate-fade-in" style={{ display: "flex", flexDirection: "column", gap: "14px", border: isSelected ? "2px solid var(--primary)" : undefined, borderBottom: "4px solid var(--text-muted)" }}>
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px", marginBottom: "6px" }}>
                      <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer", minWidth: 0, flex: 1 }}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelect(k.id)}
                          aria-label={`Pilih kelas ${k.nama}`}
                          style={{ width: "16px", height: "16px", accentColor: "var(--primary)", flexShrink: 0 }}
                        />
                        <h3 style={{ fontSize: "1.3rem", fontWeight: "800", margin: 0 }}>{k.nama}</h3>
                      </label>
                      {k.tingkatan && (
                        <span className="badge" style={{ backgroundColor: "rgba(139, 92, 246, 0.1)", color: "#8b5cf6", border: "1px solid rgba(139, 92, 246, 0.15)", fontWeight: "700", flexShrink: 0 }}>
                          🎓 KLS {k.tingkatan}
                        </span>
                      )}
                    </div>
                    <div style={{ display: "flex", gap: "5px", flexWrap: "wrap", marginBottom: "6px" }}>
                      <span className="badge" style={{ backgroundColor: "rgba(100, 116, 139, 0.1)", color: "var(--text-secondary)", borderColor: "var(--border-color)" }}>
                        📁 {k.tahunAjaran} ({k.semester || "Ganjil"})
                      </span>
                      <span className="badge" style={{ backgroundColor: "rgba(59, 130, 246, 0.08)", color: "#3b82f6", borderColor: "rgba(59, 130, 246, 0.2)" }}>
                        {k.mataPelajaran || "Informatika"}
                      </span>
                    </div>
                    <p style={{ color: "var(--text-secondary)", fontSize: "0.84rem", margin: 0 }}>
                      👨‍🎓 <strong>{k.siswa?.length || 0}</strong> siswa &bull; 🏷️ <strong>{k.kolomNilai?.length || 0}</strong> komponen
                    </p>
                  </div>
 
                  {/* Actions */}
                  <div style={{ display: "flex", gap: "8px", marginTop: "auto", alignItems: "stretch" }}>
                    <Link href={`/guru/kelas/${k.id}`} className="btn btn-secondary" style={{ flex: 1.4, fontSize: "0.82rem", padding: "9px 8px", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "4px" }}>
                      👁️ Lihat
                    </Link>
                    <button type="button" onClick={() => handleRestore(k.id, k.nama)} className="btn btn-primary" style={{ flex: 1.3, fontSize: "0.82rem", padding: "9px 8px" }}>
                      ♻️ Pulihkan
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(k.id, k.nama)}
                      className="btn btn-secondary"
                      style={{ padding: "9px 11px", color: "var(--danger)", borderColor: "rgba(239, 68, 68, 0.25)", backgroundColor: "var(--danger-glow)", display: "inline-flex", alignItems: "center", justifyContent: "center", marginLeft: "4px" }}
                      title={`Hapus permanen kelas ${k.nama}`}
                      aria-label={`Hapus permanen kelas ${k.nama}`}
                    >
                      🗑️
                    </button>
                  </div>
                </div>
              );
              })}
            </div>
          ) : (
            <div style={{ padding: "48px 20px", textAlign: "center", backgroundColor: "var(--bg-secondary)", borderRadius: "var(--radius-md)", border: "1px dashed var(--border-color)", display: "flex", flexDirection: "column", alignItems: "center", gap: "10px" }}>
              <h3 style={{ fontSize: "1.2rem", color: "var(--text-secondary)", margin: 0 }}>Pencarian Tidak Ditemukan</h3>
              <p style={{ color: "var(--text-muted)", fontSize: "0.88rem", margin: 0 }}>Tidak ada kelas arsip yang cocok dengan filter pencarian Anda.</p>
              <button type="button" onClick={resetFilters} className="btn btn-primary" style={{ marginTop: "6px", padding: "8px 16px", fontSize: "0.84rem" }}>
                ✕ Reset Semua Filter
              </button>
            </div>
          )}
        </>
      ) : (
        <div style={{ padding: "60px 20px", textAlign: "center", backgroundColor: "var(--bg-secondary)", borderRadius: "var(--radius-md)", border: "1px dashed var(--border-color)", display: "flex", flexDirection: "column", alignItems: "center", gap: "10px" }}>
          <h3 style={{ fontSize: "1.25rem", color: "var(--text-secondary)", margin: 0 }}>Arsip Kelas Kosong</h3>
          <p style={{ color: "var(--text-muted)", fontSize: "0.9rem", margin: 0 }}>Belum ada kelas yang diarsipkan saat ini.</p>
          <Link href="/guru/kelas" className="btn btn-secondary" style={{ marginTop: "8px", fontSize: "0.85rem" }}>
            ← Kembali ke Daftar Kelas Aktif
          </Link>
        </div>
      )}
 
      <style jsx global>{`
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}
