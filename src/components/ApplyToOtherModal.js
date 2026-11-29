"use client";

export default function ApplyToOtherModal({
  kelas,
  totalBobot,
  applySearchQuery,
  setApplySearchQuery,
  fetchingClasses,
  availableClasses,
  applySelectedClassIds,
  setApplySelectedClassIds,
  applyMode,
  setApplyMode,
  applySyncBobot,
  setApplySyncBobot,
  applyRemoveMissing,
  setApplyRemoveMissing,
  isApplyingToOther,
  handleApplyToOtherClasses,
  onClose,
}) {
  return (
    <div className="modal-overlay animate-fade-in" style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.5)", backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1050, padding: "16px" }}>
      <div className="glass-card" style={{ width: "100%", maxWidth: "540px", padding: "18px 20px", display: "flex", flexDirection: "column", gap: "10px", maxHeight: "92vh", overflow: "hidden", position: "relative" }}>
        {/* Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid var(--border-color)", paddingBottom: "10px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <h3 style={{ fontSize: "1.1rem", fontWeight: "800", margin: 0, display: "flex", alignItems: "center", gap: "6px" }}>
              📤 Terapkan ke Kelas Lain
            </h3>
          </div>
          <button
            onClick={onClose}
            style={{ background: "none", border: "none", fontSize: "1.1rem", cursor: "pointer", color: "var(--text-muted)", padding: "2px 6px" }}
            disabled={isApplyingToOther}
          >
            ✕
          </button>
        </div>

        {/* Info Sumber Ringkas */}
        <div style={{ backgroundColor: "var(--bg-tertiary)", padding: "6px 12px", borderRadius: "var(--radius-sm)", border: "1px solid var(--border-color)", display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "0.8rem" }}>
          <div>
            <span style={{ color: "var(--text-muted)" }}>Asal: </span>
            <strong style={{ color: "var(--primary)" }}>{kelas?.nama}</strong>
          </div>
          <div style={{ color: "var(--text-secondary)", fontSize: "0.75rem" }}>
            <strong>{kelas?.kolomNilai?.length || 0}</strong> Komponen &bull; Bobot: <strong>{totalBobot}%</strong>
          </div>
        </div>

        {/* Search & Toggle All */}
        <div style={{ display: "flex", flexDirection: "column", gap: "6px", flex: 1, minHeight: 0 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
            <input
              type="text"
              className="form-input"
              placeholder="🔍 Cari nama kelas..."
              value={applySearchQuery}
              onChange={(e) => setApplySearchQuery(e.target.value)}
              style={{ flex: 1, padding: "5px 10px", fontSize: "0.8rem" }}
            />
            {!fetchingClasses && availableClasses.length > 0 && (
              <button
                onClick={() => {
                  const filtered = availableClasses.filter(c => c.nama.toLowerCase().includes(applySearchQuery.toLowerCase()) || (c.mataPelajaran || "").toLowerCase().includes(applySearchQuery.toLowerCase()));
                  const filteredIds = filtered.map(c => c.id);
                  const allSelected = filteredIds.every(id => applySelectedClassIds.includes(id));
                  if (allSelected) {
                    setApplySelectedClassIds(applySelectedClassIds.filter(id => !filteredIds.includes(id)));
                  } else {
                    setApplySelectedClassIds(Array.from(new Set([...applySelectedClassIds, ...filteredIds])));
                  }
                }}
                style={{ background: "none", border: "none", color: "var(--primary)", fontSize: "0.78rem", fontWeight: "700", cursor: "pointer", padding: "4px 8px", whiteSpace: "nowrap" }}
              >
                {availableClasses
                  .filter(c => c.nama.toLowerCase().includes(applySearchQuery.toLowerCase()) || (c.mataPelajaran || "").toLowerCase().includes(applySearchQuery.toLowerCase()))
                  .every(c => applySelectedClassIds.includes(c.id)) ? "Batal Semua" : "Pilih Semua"}
              </button>
            )}
          </div>

          {/* Class List Multi-select (Expanded Space) */}
          <div style={{ flex: 1, minHeight: "180px", maxHeight: "380px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "4px", border: "1px solid var(--border-color)", borderRadius: "var(--radius-sm)", padding: "6px" }}>
            {fetchingClasses ? (
              <div style={{ display: "flex", justifyContent: "center", padding: "20px" }}>
                <span className="spinner" style={{ width: "24px", height: "24px", border: "3px solid var(--primary)", borderTopColor: "transparent", borderRadius: "50%", display: "inline-block", animation: "spin 0.8s linear infinite" }}></span>
              </div>
            ) : availableClasses.length === 0 ? (
              <p style={{ textAlign: "center", color: "var(--text-muted)", fontSize: "0.85rem", padding: "20px", margin: 0 }}>Belum ada kelas lain yang tersedia.</p>
            ) : (
              availableClasses
                .filter(c => c.nama.toLowerCase().includes(applySearchQuery.toLowerCase()) || (c.mataPelajaran || "").toLowerCase().includes(applySearchQuery.toLowerCase()))
                .map(c => {
                  const isChecked = applySelectedClassIds.includes(c.id);
                  return (
                    <label
                      key={c.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                        padding: "6px 10px",
                        borderRadius: "var(--radius-sm)",
                        cursor: "pointer",
                        border: `1px solid ${isChecked ? "var(--primary)" : "var(--border-color)"}`,
                        backgroundColor: isChecked ? "rgba(59,130,246,0.08)" : "var(--bg-secondary)",
                        transition: "all 0.15s ease"
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => {
                          if (isChecked) {
                            setApplySelectedClassIds(applySelectedClassIds.filter(id => id !== c.id));
                          } else {
                            setApplySelectedClassIds([...applySelectedClassIds, c.id]);
                          }
                        }}
                        style={{ width: "15px", height: "15px", cursor: "pointer", accentColor: "var(--primary)" }}
                      />
                      <div style={{ flex: 1 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <h4 style={{ fontSize: "0.85rem", fontWeight: "700", margin: 0 }}>{c.nama}</h4>
                          <span className="badge" style={{ fontSize: "0.65rem", backgroundColor: "var(--bg-tertiary)", color: "var(--text-secondary)", padding: "1px 6px" }}>
                            {c.siswa?.length || 0} Siswa
                          </span>
                        </div>
                        <p style={{ fontSize: "0.7rem", color: "var(--text-muted)", margin: "1px 0 0 0" }}>
                          {c.mataPelajaran || "Umum"} &bull; {c.kolomNilai?.length || 0} Komponen Saat Ini
                        </p>
                      </div>
                    </label>
                  );
                })
            )}
          </div>
        </div>

        {/* Pilihan Mode Penerapan */}
        <div style={{ display: "flex", flexDirection: "column", gap: "6px", backgroundColor: "var(--bg-tertiary)", padding: "8px 10px", borderRadius: "var(--radius-sm)", border: "1px solid var(--border-color)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "6px" }}>
            <span style={{ fontSize: "0.75rem", fontWeight: "700", color: "var(--text-secondary)" }}>Metode Penerapan:</span>
            <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
              <label style={{ display: "flex", alignItems: "center", gap: "5px", fontSize: "0.78rem", cursor: "pointer", fontWeight: applyMode === "add" ? "700" : "500", color: applyMode === "add" ? "var(--primary)" : "var(--text-secondary)" }}>
                <input
                  type="radio"
                  name="applyMode"
                  value="add"
                  checked={applyMode === "add"}
                  onChange={() => setApplyMode("add")}
                  style={{ accentColor: "var(--primary)", cursor: "pointer" }}
                />
                ➕ Gabung (Tambah)
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: "5px", fontSize: "0.78rem", cursor: "pointer", fontWeight: applyMode === "replace" ? "700" : "500", color: applyMode === "replace" ? "var(--warning)" : "var(--text-secondary)" }}>
                <input
                  type="radio"
                  name="applyMode"
                  value="replace"
                  checked={applyMode === "replace"}
                  onChange={() => setApplyMode("replace")}
                  style={{ accentColor: "var(--primary)", cursor: "pointer" }}
                />
                🔄 Ganti Total
              </label>
            </div>
          </div>

          {applyMode === "add" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "4px", paddingTop: "5px", borderTop: "1px dashed var(--border-color)", fontSize: "0.75rem" }}>
              <label style={{ display: "flex", alignItems: "center", gap: "6px", cursor: "pointer", color: "var(--text-primary)" }}>
                <input
                  type="checkbox"
                  checked={applySyncBobot}
                  onChange={(e) => setApplySyncBobot(e.target.checked)}
                  style={{ accentColor: "var(--primary)", cursor: "pointer" }}
                />
                <span>Sesuaikan bobot komponen yang sudah ada</span>
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: "6px", cursor: "pointer", color: applyRemoveMissing ? "var(--danger)" : "var(--text-secondary)" }}>
                <input
                  type="checkbox"
                  checked={applyRemoveMissing}
                  onChange={(e) => setApplyRemoveMissing(e.target.checked)}
                  style={{ accentColor: "var(--danger)", cursor: "pointer" }}
                />
                <span>Hapus komponen tujuan jika tidak ada di kelas asal</span>
              </label>
            </div>
          ) : (
            <div style={{ fontSize: "0.7rem", color: "var(--warning)", fontStyle: "italic", paddingTop: "2px" }}>
              ⚠️ Seluruh komponen lama di kelas tujuan akan dihapus dan diganti.
            </div>
          )}
        </div>

        {/* Footer Buttons */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid var(--border-color)", paddingTop: "10px", marginTop: "2px" }}>
          <span style={{ fontSize: "0.8rem", fontWeight: "700", color: applySelectedClassIds.length > 0 ? "var(--primary)" : "var(--text-muted)" }}>
            {applySelectedClassIds.length > 0 ? `+${applySelectedClassIds.length} Kelas Dipilih` : "Belum ada kelas dipilih"}
          </span>
          <div style={{ display: "flex", gap: "8px" }}>
            <button
              onClick={onClose}
              className="btn btn-secondary"
              style={{ padding: "6px 12px", fontSize: "0.8rem" }}
              disabled={isApplyingToOther}
            >
              Batal
            </button>
            <button
              onClick={handleApplyToOtherClasses}
              className="btn btn-primary"
              style={{ padding: "6px 14px", fontSize: "0.8rem", display: "flex", alignItems: "center", gap: "6px" }}
              disabled={applySelectedClassIds.length === 0 || isApplyingToOther}
            >
              {isApplyingToOther ? (
                <>
                  <span className="btn-spinner" />
                  Menerapkan...
                </>
              ) : (
                <>🚀 Terapkan ke {applySelectedClassIds.length} Kelas</>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
