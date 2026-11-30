"use client";

import { planExcelStudentReconciliation, isTemporaryNisn } from "@/lib/studentIdentity";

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

  const { plan, summary } = planExcelStudentReconciliation({
    existingStudents: kelas?.siswa || [],
    incomingStudents: previewList || [],
  });

  return (
    <div style={{ position: "fixed", top: 0, left: 0, width: "100%", height: "100%", backgroundColor: "rgba(0,0,0,0.5)", backdropFilter: "blur(4px)", zIndex: 250, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}>
      <div className="glass-card animate-fade-in" style={{ width: "100%", maxWidth: "840px", maxHeight: "85vh", display: "flex", flexDirection: "column", gap: "16px" }}>
        <div>
          <h3 style={{ fontSize: "1.5rem", fontWeight: "800" }}>📤 Pratinjau Impor Data Excel</h3>
          <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", marginTop: "2px" }}>
            Berikut adalah data siswa dan nilai yang berhasil di-parse dari file Excel Anda. Klik <strong>Konfirmasi Impor</strong> untuk menyimpannya ke basis data kelas.
          </p>
        </div>

        {summary.reconcileCount > 0 && (
          <div style={{
            backgroundColor: "rgba(59, 130, 246, 0.08)",
            border: "1px solid rgba(59, 130, 246, 0.3)",
            borderRadius: "var(--radius-sm)",
            padding: "10px 14px",
            fontSize: "0.82rem",
            color: "var(--text-primary)",
            lineHeight: 1.5,
          }}>
            🔄 <strong>Rekonsiliasi Identitas Otomatis:</strong> Sebanyak <strong>{summary.reconcileCount} siswa</strong> yang sebelumnya memakai <em>ID Sementara (TMP...)</em> otomatis dipasangkan ke NISN resmi dari file ini tanpa menghapus nilai, catatan, atau bintang yang sudah ada.
          </div>
        )}

        {summary.skippedDuplicateCount > 0 && (
          <div style={{
            backgroundColor: "rgba(245, 158, 11, 0.08)",
            border: "1px solid rgba(245, 158, 11, 0.3)",
            borderRadius: "var(--radius-sm)",
            padding: "10px 14px",
            fontSize: "0.82rem",
            color: "var(--text-primary)",
            lineHeight: 1.5,
          }}>
            ⚠️ <strong>Duplikat NISN di File:</strong> Sebanyak <strong>{summary.skippedDuplicateCount} baris</strong> memiliki NISN ganda di dalam file Excel dan akan dilewati otomatis saat impor.
          </div>
        )}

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
                <th>Status</th>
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
              {plan.map((item, idx) => {
                const ps = item.incoming;
                const isReconcile = item.action === "reconcile_tmp";
                const isUpdate = item.action === "update";
                const isDuplicate = item.action === "skip_duplicate_nisn";
                return (
                <tr key={idx} style={isDuplicate ? { opacity: 0.65, backgroundColor: "rgba(245, 158, 11, 0.04)" } : undefined}>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {isDuplicate ? (
                      <span
                        style={{
                          fontSize: "0.7rem",
                          fontWeight: "700",
                          padding: "2px 7px",
                          borderRadius: "999px",
                          backgroundColor: "rgba(239, 68, 68, 0.12)",
                          color: "#dc2626",
                        }}
                        title="NISN duplikat di dalam file Excel ini dan akan dilewati"
                      >
                        Duplikat (Dilewati)
                      </span>
                    ) : isReconcile ? (
                      <span
                        style={{
                          fontSize: "0.7rem",
                          fontWeight: "700",
                          padding: "2px 7px",
                          borderRadius: "999px",
                          backgroundColor: "rgba(59, 130, 246, 0.14)",
                          color: "#2563eb",
                        }}
                        title={`Memperbarui ID sementara ${item.targetNisn} menjadi ${item.newNisn} tanpa menghapus nilai lama`}
                      >
                        🔄 Pasangkan TMP
                      </span>
                    ) : isUpdate ? (
                      <span
                        style={{
                          fontSize: "0.7rem",
                          fontWeight: "700",
                          padding: "2px 7px",
                          borderRadius: "999px",
                          backgroundColor: "rgba(245, 158, 11, 0.14)",
                          color: "#d97706",
                        }}
                      >
                        Perbarui
                      </span>
                    ) : (
                      <span
                        style={{
                          fontSize: "0.7rem",
                          fontWeight: "700",
                          padding: "2px 7px",
                          borderRadius: "999px",
                          backgroundColor: isTemporaryNisn(ps.nisn) ? "rgba(139, 92, 246, 0.12)" : "rgba(16, 185, 129, 0.14)",
                          color: isTemporaryNisn(ps.nisn) ? "#7c3aed" : "#059669",
                        }}
                      >
                        {isTemporaryNisn(ps.nisn) ? "Baru (ID TMP)" : "Siswa Baru"}
                      </span>
                    )}
                  </td>
                  <td style={{ fontFamily: "monospace", fontSize: "0.8rem", fontWeight: "600" }}>
                    {isReconcile ? (
                      <span>
                        <del style={{ opacity: 0.55, marginRight: "4px" }}>{item.targetNisn}</del>
                        <strong style={{ color: "#2563eb" }}>{ps.nisn}</strong>
                      </span>
                    ) : (
                      ps.nisn
                    )}
                  </td>
                  <td style={{ fontWeight: "700" }}>{ps.nama}</td>
                  <td>{ps.tanggalLahir || <span style={{ color: "var(--text-muted)" }}>-</span>}</td>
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
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Confirm Actions */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid var(--border-color)", paddingTop: "16px", flexWrap: "wrap", gap: "8px" }}>
          <span style={{ fontSize: "0.85rem", color: "var(--text-primary)", fontWeight: "600" }}>
            Total: <strong>{previewList.length}</strong> baris ({summary.createCount} baru, {summary.reconcileCount} pasangkan TMP, {summary.updateCount} perbarui{summary.skippedDuplicateCount > 0 ? `, ${summary.skippedDuplicateCount} duplikat dilewati` : ""}).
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
