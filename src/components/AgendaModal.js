"use client";

export default function AgendaModal({
  kelas,
  handleOpenEditPertemuan,
  onClose,
}) {
  return (
    <div className="animate-fade-in" onClick={onClose} style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.5)", backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1050, padding: "20px" }}>
      <div className="glass-card animate-fade-in" onClick={e => e.stopPropagation()} style={{ backgroundColor: "var(--bg-primary)", maxWidth: "600px", width: "100%", padding: 0, maxHeight: "85vh", display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <div className="modal-header" style={{ padding: "16px 20px", borderBottom: "1px solid var(--border-color)", display: "flex", justifyContent: "space-between", alignItems: "center", backgroundColor: "var(--bg-tertiary)", position: "sticky", top: 0, zIndex: 10 }}>
          <h3 style={{ margin: 0, fontSize: "1.2rem", display: "flex", alignItems: "center", gap: "8px" }}>
            📖 Jurnal Agenda Pembelajaran
          </h3>
          <button onClick={onClose} style={{ background: "none", border: "none", fontSize: "1.2rem", cursor: "pointer", color: "var(--text-muted)" }}>✕</button>
        </div>
        <div style={{ padding: "16px 20px", overflowY: "auto" }}>
          {kelas.skemaPenilaian?.pertemuan?.length > 0 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <p style={{ margin: "0 0 12px 0", fontSize: "0.85rem", color: "var(--text-muted)" }}>
                Terisi: {kelas.skemaPenilaian.pertemuan.filter(p => p.materi || p.kegiatan || p.keterangan).length} dari {kelas.skemaPenilaian.pertemuan.length} Pertemuan
              </p>
              {kelas.skemaPenilaian.pertemuan.map(p => {
                const currentKegiatan = p.kegiatan || p.keterangan || "";
                return (
                  <div key={p.id} style={{ display: "flex", gap: "16px", alignItems: "flex-start", padding: "12px", backgroundColor: "var(--bg-secondary)", borderRadius: "var(--radius-md)", border: "1px solid var(--border-color)", flexWrap: "wrap" }}>
                    <div style={{ minWidth: "120px", flex: "0 0 auto" }}>
                      <strong style={{ fontSize: "0.95rem", color: "var(--text-primary)" }}>{p.nama}</strong>
                      <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: "4px" }}>{p.tanggal}</div>
                    </div>
                    <div style={{ flex: "1 1 200px", fontSize: "0.85rem", alignSelf: "center", display: "flex", flexDirection: "column", gap: "6px" }}>
                      {p.materi ? (
                        <div>
                          <span style={{ fontWeight: "700", color: "var(--text-primary)" }}>Materi: </span>
                          <span style={{ color: "var(--text-primary)" }}>{p.materi}</span>
                        </div>
                      ) : (
                        <div style={{ fontStyle: "italic", color: "var(--text-muted)" }}>Materi belum diisi</div>
                      )}
                      {currentKegiatan ? (
                        <div>
                          <span style={{ fontWeight: "700", color: "var(--text-secondary)" }}>Kegiatan: </span>
                          <span style={{ color: "var(--text-secondary)" }}>{currentKegiatan}</span>
                        </div>
                      ) : (
                        <div style={{ fontStyle: "italic", color: "var(--text-muted)" }}>Kegiatan belum diisi</div>
                      )}
                    </div>
                    <button
                      onClick={() => { onClose(); handleOpenEditPertemuan(p); }}
                      className="btn btn-secondary"
                      style={{ padding: "6px 12px", fontSize: "0.8rem", borderColor: "var(--border-color)", flex: "0 0 auto", marginLeft: "auto" }}
                    >
                      ✏️ Tulis
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{ textAlign: "center", padding: "40px 20px", color: "var(--text-muted)", fontStyle: "italic" }}>
              Belum ada data pertemuan.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
