"use client";

export default function ExcelImportPreviewModal({
  isOpen,
  onClose,
  importWarnings,
  kelas,
  previewList,
  importing,
  confirmImport,
}) {
  if (!isOpen) return null;

  return (
    <div style={{ position: "fixed", top: 0, left: 0, width: "100%", height: "100%", backgroundColor: "rgba(0,0,0,0.5)", backdropFilter: "blur(4px)", zIndex: 250, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}>
      <div className="glass-card animate-fade-in" style={{ width: "100%", maxWidth: "800px", maxHeight: "85vh", display: "flex", flexDirection: "column", gap: "20px" }}>
        <div>
          <h3 style={{ fontSize: "1.5rem", fontWeight: "800" }}>📤 Pratinjau Impor Data Excel</h3>
          <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", marginTop: "2px" }}>
            Berikut adalah data siswa dan nilai yang berhasil di-parse dari file Excel Anda. Klik <strong>Konfirmasi Impor</strong> untuk menyimpannya ke basis data kelas.
          </p>
        </div>

        {importWarnings.length > 0 && (
          <div style={{
            maxHeight: "130px",
            overflowY: "auto",
            backgroundColor: "rgba(245, 158, 11, 0.08)",
            border: "1px solid rgba(245, 158, 11, 0.2)",
            borderRadius: "var(--radius-sm)",
            padding: "10px 14px",
            fontSize: "0.8rem",
            color: "var(--text-primary)",
            display: "flex",
            flexDirection: "column",
            gap: "6px"
          }}>
            <strong style={{ color: "var(--warning)" }}>⚠️ Pemberitahuan: {importWarnings.length} siswa tidak berhasil ditambahkan karena data tidak lengkap:</strong>
            <ul style={{ paddingLeft: "16px", margin: 0, display: "flex", flexDirection: "column", gap: "2px" }}>
              {importWarnings.map((warn, idx) => (
                <li key={idx}>{warn}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Table preview scrollable */}
        <div style={{ flex: 1, overflowY: "auto", border: "1px solid var(--border-color)", borderRadius: "var(--radius-sm)" }}>
          <table className="premium-table" style={{ margin: 0 }}>
            <thead>
              <tr>
                <th>NISN</th>
                <th>Nama</th>
                <th>Tanggal Lahir</th>
                {kelas.kolomNilai.map(col => (
                  col.isGroup && col.subKolom?.length > 0
                    ? col.subKolom.map(sub => (
                        <th key={sub.id} style={{ textAlign: "center" }}>{col.nama} - {sub.nama}</th>
                      ))
                    : <th key={col.id} style={{ textAlign: "center" }}>{col.nama}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {previewList.map((ps, idx) => (
                <tr key={idx}>
                  <td style={{ fontFamily: "monospace", fontSize: "0.8rem", fontWeight: "600" }}>{ps.nisn}</td>
                  <td style={{ fontWeight: "700" }}>{ps.nama}</td>
                  <td>{ps.tanggalLahir}</td>
                  {kelas.kolomNilai.map(col => (
                    col.isGroup && col.subKolom?.length > 0
                      ? col.subKolom.map(sub => (
                          <td key={sub.id} style={{ textAlign: "center", fontWeight: "700" }}>
                            {ps.nilai[sub.id] !== null && ps.nilai[sub.id] !== undefined ? ps.nilai[sub.id] : "-"}
                          </td>
                        ))
                      : <td key={col.id} style={{ textAlign: "center", fontWeight: "700" }}>
                          {ps.nilai[col.id] !== null && ps.nilai[col.id] !== undefined ? ps.nilai[col.id] : "-"}
                        </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Confirm Actions */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid var(--border-color)", paddingTop: "16px" }}>
          <span style={{ fontSize: "0.85rem", color: "var(--text-primary)", fontWeight: "600" }}>
            Total: <strong>{previewList.length}</strong> record siswa siap diimpor.
          </span>

          <div style={{ display: "flex", gap: "10px" }}>
            <button type="button" onClick={onClose} className="btn btn-secondary" disabled={importing}>
              Batal
            </button>
            <button type="button" onClick={confirmImport} className="btn btn-success" disabled={importing}>
              {importing ? (
                <>
                  <span className="btn-spinner" />
                  Mengimpor...
                </>
              ) : (
                "✅ Konfirmasi Impor"
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
