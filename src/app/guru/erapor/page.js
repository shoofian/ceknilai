"use client";

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FileText, Printer, Search, Users, CheckCircle, AlertTriangle, ArrowLeft, Download, Upload, Loader2 } from 'lucide-react';
import * as XLSX from 'xlsx';
import { usePrivacyMask } from '@/components/PrivacyMaskContext';
import { useConfirm } from '@/components/ConfirmProvider';
import SaveStatusBadge from '@/components/SaveStatusBadge';
import { ContextualHelpToggle, ContextualHelpPanel } from '@/components/ContextualHelpBar';
import TableDensityControl, { useTableDensity, getTableDensityClass } from '@/components/TableDensityControl';

export default function ERaporDashboard() {
  const router = useRouter();
  const fileInputRef = useRef(null);
  const { maskName, maskNisn, maskDob } = usePrivacyMask();
  const { confirmAsync } = useConfirm();
  const [tableDensity, setTableDensity] = useTableDensity();
  const densityClass = getTableDensityClass(tableDensity);
  
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  
  // Auth and Role States
  const [authorized, setAuthorized] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [guru, setGuru] = useState(null);
  const [showBiodataModal, setShowBiodataModal] = useState(false);
  const [onlyIncompleteModal, setOnlyIncompleteModal] = useState(false);
  const [showContextHelp, setShowContextHelp] = useState(false);

  const [selectedSemester, setSelectedSemester] = useState("Ganjil");

  const filteredStudents = students.filter(s => 
    (s.nama && s.nama.toLowerCase().includes(search.toLowerCase())) || 
    (s.nisn && s.nisn.includes(search))
  );

  const missingStats = React.useMemo(() => {
    let stats = {
      nipd: 0, tempat_lahir: 0, tanggal_lahir: 0, jenis_kelamin: 0, 
      agama: 0, alamat_lengkap: 0, telepon: 0, 
      nama_ayah: 0, pekerjaan_ayah: 0, nama_ibu: 0, pekerjaan_ibu: 0
    };
    students.forEach(s => {
      const b = s.biodata_detail || {};
      if (!b.nipd) stats.nipd++;
      if (!b.tempat_lahir) stats.tempat_lahir++;
      if (!b.tanggal_lahir) stats.tanggal_lahir++;
      if (!b.jenis_kelamin) stats.jenis_kelamin++;
      if (!b.agama) stats.agama++;
      if (!b.alamat_lengkap) stats.alamat_lengkap++;
      if (!b.telepon) stats.telepon++;
      if (!b.nama_ayah) stats.nama_ayah++;
      if (!b.pekerjaan_ayah) stats.pekerjaan_ayah++;
      if (!b.nama_ibu) stats.nama_ibu++;
      if (!b.pekerjaan_ibu) stats.pekerjaan_ibu++;
    });
    return stats;
  }, [students]);

  // Upload States
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState({ message: "", type: "" }); // type: 'success' | 'error' | 'info'

  const fetchStudents = async (semester) => {
    try {
      setLoading(true);
      const resSiswa = await fetch(`/api/erapor/siswa?semester=${semester}`);
      if (resSiswa.ok) {
        const dataSiswa = await resSiswa.json();
        setStudents(dataSiswa.siswa || []);
      } else {
        setErrorMsg("Gagal memuat daftar siswa dari database.");
      }
    } catch (err) {
      console.error(err);
      setErrorMsg("Terjadi kesalahan koneksi.");
    } finally {
      setLoading(false);
    }
  };

  const incompleteBiodataStudents = React.useMemo(
    () => students.filter((s) => s.status_pengisian !== "Selesai"),
    [students]
  );

  const completedBiodataCount = Math.max(0, students.length - incompleteBiodataStudents.length);
  const biodataPercent =
    students.length > 0
      ? Math.round((completedBiodataCount / students.length) * 100)
      : 0;
  const eraporSaveStatus = isUploading
    ? "saving"
    : uploadStatus.type === "error"
      ? "error"
      : uploadStatus.type === "success"
        ? "saved"
        : "idle";

  const handlePrintAllGuard = async () => {
    if (incompleteBiodataStudents.length > 0) {
      const ok = await confirmAsync(
        `⚠️ Pre-Flight Check e-Rapor:\nMasih ada ${incompleteBiodataStudents.length} dari ${students.length} siswa yang biodatanya belum lengkap (Status: Belum Selesai).\n\nApakah Anda tetap ingin melanjutkan ke halaman Cetak Semua Rapor?`,
        {
          title: "⚠️ Biodata Belum Lengkap",
          confirmText: "Ya, Tetap Cetak",
          cancelText: "Lengkapi Dulu",
        }
      );
      if (!ok) return;
    }
    router.push(`/guru/erapor/cetak-semua?semester=${selectedSemester}`);
  };

  useEffect(() => {
    const checkAuth = async () => {
      try {
        const res = await fetch("/api/auth/session");
        if (res.ok) {
          const data = await res.json();
          if (data.loggedIn && data.user) {
            setGuru(data.user);
            
            if (!data.user.walikelas_tingkatan || !data.user.walikelas_rombel_nama) {
              setErrorMsg("Akses Ditolak: Anda bukan Wali Kelas aktif. Hanya Wali Kelas yang dapat mengelola dan mencetak e-Rapor.");
              setLoading(false);
            } else {
              setAuthorized(true);
              fetchStudents(selectedSemester);
            }
          } else {
            router.push("/login");
          }
        } else {
          router.push("/login");
        }
      } catch (err) {
        console.error("Gagal memeriksa sesi", err);
        router.push("/login");
      }
    };
    checkAuth();
  }, [router]);

  const handleSemesterChange = (e) => {
    const newSemester = e.target.value;
    setSelectedSemester(newSemester);
    if (authorized) {
      fetchStudents(newSemester);
    }
  };

  // Fungsi Parser Excel Dapodik
  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    setUploadStatus({ message: "Membaca berkas Excel...", type: "info" });

    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const bstr = evt.target.result;
        const wb = XLSX.read(bstr, { type: "binary", cellDates: true });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        
        // Baca sebagai JSON raw
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: "" });

        if (rows.length < 2) {
          setUploadStatus({ message: "Berkas Excel kosong atau format tidak sesuai.", type: "error" });
          setIsUploading(false);
          return;
        }

        // Cari baris Header
        let headerRowIndex = -1;
        let headers = [];
        
        for (let r = 0; r < Math.min(rows.length, 20); r++) {
          if (!rows[r] || !Array.isArray(rows[r])) continue;
          const tempHeaders = Array.from({ length: rows[r].length }, (_, i) => String(rows[r][i] || "").trim().toLowerCase());
          
          if (tempHeaders.some(h => h.includes("nisn"))) {
            headerRowIndex = r;
            headers = tempHeaders;
            break;
          }
        }

        if (headerRowIndex === -1) {
          setUploadStatus({ message: "Gagal menemukan kolom NISN di dalam berkas Dapodik.", type: "error" });
          setIsUploading(false);
          return;
        }

        // Mapping index kolom
        const getIdx = (keywords) => headers.findIndex(h => keywords.some(k => h.includes(k)));
        
        const idxNISN = getIdx(["nisn"]);
        const idxNIPD = getIdx(["nipd", "no induk", "induk"]);
        const idxTmptLahir = getIdx(["tempat lahir"]);
        const idxTglLahir = getIdx(["tanggal lahir", "tgl lahir"]);
        const idxJK = getIdx(["jenis kelamin", "l/p"]);
        const idxAgama = getIdx(["agama"]);
        const idxAlamat = getIdx(["alamat", "jalan"]);
        const idxTelepon = getIdx(["telepon", "no hp", "hp"]);
        
        const idxAyah = getIdx(["nama ayah", "ayah"]);
        const idxKerjaAyah = getIdx(["pekerjaan ayah"]);
        const idxIbu = getIdx(["nama ibu", "ibu kandung"]);
        const idxKerjaIbu = getIdx(["pekerjaan ibu"]);
        const idxWali = getIdx(["nama wali"]);
        const idxKerjaWali = getIdx(["pekerjaan wali"]);

        const extractedData = [];

        for (let i = headerRowIndex + 1; i < rows.length; i++) {
          const cols = rows[i];
          if (!cols || !cols[idxNISN]) continue;
          
          const nisnVal = String(cols[idxNISN]).replace(/[,.\s]/g, "").trim();
          if (!nisnVal) continue;

          extractedData.push({
            nisn: nisnVal,
            nipd: idxNIPD > -1 ? cols[idxNIPD] : null,
            tempat_lahir: idxTmptLahir > -1 ? cols[idxTmptLahir] : null,
            tanggal_lahir: idxTglLahir > -1 ? cols[idxTglLahir] : null,
            jenis_kelamin: idxJK > -1 ? cols[idxJK] : null,
            agama: idxAgama > -1 ? cols[idxAgama] : null,
            alamat_lengkap: idxAlamat > -1 ? cols[idxAlamat] : null,
            telepon: idxTelepon > -1 ? cols[idxTelepon] : null,
            nama_ayah: idxAyah > -1 ? cols[idxAyah] : null,
            pekerjaan_ayah: idxKerjaAyah > -1 ? cols[idxKerjaAyah] : null,
            nama_ibu: idxIbu > -1 ? cols[idxIbu] : null,
            pekerjaan_ibu: idxKerjaIbu > -1 ? cols[idxKerjaIbu] : null,
            nama_wali: idxWali > -1 ? cols[idxWali] : null,
            pekerjaan_wali: idxKerjaWali > -1 ? cols[idxKerjaWali] : null,
          });
        }

        if (extractedData.length === 0) {
          setUploadStatus({ message: "Tidak ada data siswa yang valid untuk diimpor.", type: "error" });
          setIsUploading(false);
          return;
        }

        setUploadStatus({ message: `Ditemukan ${extractedData.length} baris. Menyimpan ke database...`, type: "info" });

        // Kirim ke Backend API
        const res = await fetch("/api/erapor/biodata/bulk-import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ biodataList: extractedData })
        });

        const dataRes = await res.json();
        
        if (res.ok) {
          setUploadStatus({ message: `Berhasil! ${dataRes.count || extractedData.length} Biodata berhasil diimpor.`, type: "success" });
          await fetchStudents(selectedSemester);
        } else {
          setUploadStatus({ message: dataRes.error || "Gagal menyimpan biodata ke database.", type: "error" });
        }

      } catch (err) {
        console.error("Upload error", err);
        setUploadStatus({ message: "Terjadi kesalahan saat memproses berkas excel.", type: "error" });
      } finally {
        setIsUploading(false);
        if (fileInputRef.current) fileInputRef.current.value = "";
      }
    };
    
    reader.readAsBinaryString(file);
  };

  const handleDownloadTemplate = () => {
    const headers = [
      "NISN", "NIPD", "Tempat Lahir", "Tanggal Lahir", "Jenis Kelamin", 
      "Agama", "Alamat Lengkap", "Telepon", "Nama Ayah", "Pekerjaan Ayah", 
      "Nama Ibu", "Pekerjaan Ibu", "Nama Wali", "Pekerjaan Wali"
    ];
    const ws = XLSX.utils.aoa_to_sheet([headers]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "FormatBiodata");
    XLSX.writeFile(wb, "Format_Biodata_Kosong.xlsx");
  };


  if (loading) {
    return (
      <div style={{ display: "flex", minHeight: "80vh", alignItems: "center", justifyContent: "center" }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "12px" }}>
          <span className="spinner" style={{ width: "36px", height: "36px", border: "3px solid var(--primary)", borderTopColor: "transparent", borderRadius: "50%", display: "inline-block", animation: "spin 0.8s linear infinite" }}></span>
          <p style={{ color: "var(--text-secondary)", fontSize: "0.9rem", fontWeight: "600" }}>Memverifikasi Akses...</p>
        </div>
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div style={{ padding: "40px 20px", display: "flex", justifyContent: "center" }}>
        <div className="glass-card" style={{ maxWidth: "480px", width: "100%", textAlign: "center", border: "1px solid rgba(239, 68, 68, 0.25)", padding: "32px" }}>
          <div style={{ display: "flex", justifyContent: "center", marginBottom: "16px" }}>
            <div style={{ backgroundColor: "var(--danger-glow)", padding: "16px", borderRadius: "50%", color: "var(--danger)" }}>
              <AlertTriangle size={40} />
            </div>
          </div>
          <h3 style={{ fontSize: "1.25rem", fontWeight: "800", margin: "0 0 8px", color: "var(--danger)" }}>Akses Terbatas</h3>
          <p style={{ color: "var(--text-secondary)", marginBottom: "24px", fontSize: "0.92rem", lineHeight: "1.6" }}>{errorMsg}</p>
          <Link href="/guru" className="btn btn-secondary" style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
            <ArrowLeft size={18} />
            Kembali ke Beranda
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="animate-fade-in" style={{ display: "flex", flexDirection: "column", gap: "24px", maxWidth: "1152px", margin: "0 auto", width: "100%" }}>
      
      {/* Upload Notification Alert */}
      {uploadStatus.message && (
        <div
          className="glass-card animate-fade-in"
          style={{
            padding: "14px 18px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
            borderLeft: `4px solid ${
              uploadStatus.type === 'error' ? 'var(--danger)' :
              uploadStatus.type === 'success' ? 'var(--success)' :
              'var(--primary)'
            }`,
            backgroundColor:
              uploadStatus.type === 'error' ? 'var(--danger-glow)' :
              uploadStatus.type === 'success' ? 'var(--success-glow)' :
              'var(--primary-glow)',
            color: 'var(--text-primary)'
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px", fontWeight: "600", fontSize: "0.9rem" }}>
            {uploadStatus.type === 'error' ? <AlertTriangle size={20} style={{ color: "var(--danger)", flexShrink: 0 }} /> : 
             uploadStatus.type === 'success' ? <CheckCircle size={20} style={{ color: "var(--success)", flexShrink: 0 }} /> : 
             <Loader2 size={20} className="animate-spin" style={{ color: "var(--primary)", flexShrink: 0 }} />}
            <span>{uploadStatus.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setUploadStatus({ message: "", type: "" })}
            style={{ background: "none", border: "none", color: "var(--text-secondary)", fontWeight: "800", cursor: "pointer", padding: "4px 8px" }}
            aria-label="Tutup notifikasi"
          >
            ✕
          </button>
        </div>
      )}

      {/* Header */}
      <div className="glass-card" style={{ padding: "24px", display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: "16px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "16px", flex: "1 1 300px", minWidth: 0 }}>
          <div style={{ backgroundColor: "var(--primary-glow)", padding: "16px", borderRadius: "16px", color: "var(--primary)", flexShrink: 0 }}>
            <FileText size={32} />
          </div>
          <div style={{ minWidth: 0 }}>
            <h1 style={{ fontSize: "clamp(1.35rem, 3vw, 1.8rem)", fontWeight: "800", margin: "0 0 6px 0", display: "flex", alignItems: "center", gap: "8px" }}>
              e-Rapor Kurikulum Merdeka
            </h1>
            <p className="page-subtitle" style={{ margin: 0, lineHeight: 1.45 }}>
              Kelola dan cetak rapor Kelas {guru?.walikelas_tingkatan} {guru?.walikelas_rombel_nama}. Biodata &amp; nilai di sini langsung masuk ke lembar Identitas Peserta Didik dan cetakan e-Rapor resmi.
            </p>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <SaveStatusBadge
            status={eraporSaveStatus}
            idleLabel="Tersimpan di database"
            savedLabel="Biodata tersimpan"
            compact
          />
          <ContextualHelpToggle
            isOpen={showContextHelp}
            onToggle={() => setShowContextHelp((v) => !v)}
            label="Panduan"
          />
        </div>
      </div>

      {/* Priority 7: Contextual Help Panel */}
      <ContextualHelpPanel
        isOpen={showContextHelp}
        title="Panduan Cepat e-Rapor & Biodata"
        flowSummary="Data siswa yang dilengkapi di sini langsung dipakai pada halaman Identitas Peserta Didik dan seluruh cetakan rapor semester agar tidak ada kolom penting yang terlewat kosong."
        steps={[
          { title: "Impor Excel atau Cek Kekurangan", desc: "Unduh Format Kosong / ekspor Dapodik, lalu impor ke sistem untuk mengisi biodata massal." },
          { title: "Pratinjau Rapor Per Siswa", desc: "Klik Pratinjau Rapor untuk memeriksa nama, nilai, catatan, dan tampilan cetak A4 sebelum mencetak." },
          { title: "Cetak Semua Rapor (Pre-Flight)", desc: "Sistem otomatis memberi peringatan jika masih ada siswa dengan biodata belum lengkap." },
        ]}
        tip="Gunakan tombol Filter: Belum Lengkap di modal Detail Kelengkapan agar cepat melihat data mana saja yang masih kurang."
        onClose={() => setShowContextHelp(false)}
      />

      {/* Dashboard Stats & Actions */}
      <div className="grid-cols-2" style={{ marginBottom: "8px" }}>
        <div className="stat-card" style={{ flexDirection: "column", alignItems: "stretch", gap: "10px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
            <div>
              <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", fontWeight: "600", textTransform: "uppercase", margin: 0 }}>Total Siswa Perwalian</p>
              <h3 style={{ fontSize: "2rem", margin: "4px 0 0" }}>{students.length}</h3>
            </div>
            <div className="stat-icon" style={{ backgroundColor: "var(--primary-glow)", color: "var(--primary)" }}>
              👥
            </div>
          </div>
          {students.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap", fontSize: "0.78rem" }}>
                <span style={{ fontWeight: "700", color: "var(--text-primary)" }}>
                  {completedBiodataCount} / {students.length} biodata lengkap ({biodataPercent}%)
                </span>
                <span style={{ fontWeight: "700", color: incompleteBiodataStudents.length === 0 ? "var(--success)" : "#d97706" }}>
                  {incompleteBiodataStudents.length === 0
                    ? "✓ Siap cetak"
                    : `kurang ${incompleteBiodataStudents.length} siswa`}
                </span>
              </div>
              <div style={{ width: "100%", height: "6px", borderRadius: "999px", backgroundColor: "var(--bg-tertiary)", overflow: "hidden" }}>
                <div style={{ width: `${biodataPercent}%`, height: "100%", borderRadius: "999px", backgroundColor: incompleteBiodataStudents.length === 0 ? "var(--success)" : "var(--warning)", transition: "width 0.25s ease" }} />
              </div>
            </div>
          )}
        </div>

        <div className="glass-card" style={{ display: "flex", flexDirection: "column", justifyContent: "center" }}>
          <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", fontWeight: "600", marginBottom: "12px" }}>Integrasi Dapodik</p>
          <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
            <input 
              type="file" 
              accept=".xlsx, .xls, .csv" 
              className="hidden" 
              ref={fileInputRef} 
              onChange={handleFileUpload} 
              style={{ display: "none" }}
            />
            <button 
              onClick={() => fileInputRef.current.click()} 
              disabled={isUploading}
              className="btn btn-success"
              style={{ flex: 1 }}
            >
              {isUploading ? <Loader2 size={18} className="animate-spin" /> : <Upload size={18} />}
              {isUploading ? "Mengimpor..." : "Impor Biodata Excel"}
            </button>
            <button className="btn btn-secondary" onClick={handleDownloadTemplate}>
              <Download size={18} /> Format Kosong
            </button>
          </div>
        </div>
      </div>

      {/* Pre-Flight Readiness Banner */}
      {students.length > 0 && incompleteBiodataStudents.length > 0 ? (
        <div
          className="glass-card"
          style={{
            padding: "14px 18px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "12px",
            borderLeft: "4px solid #f59e0b",
            backgroundColor: "rgba(245, 158, 11, 0.08)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px", fontSize: "0.88rem" }}>
            <AlertTriangle size={20} style={{ color: "#d97706", flexShrink: 0 }} />
            <span>
              <strong>Pre-Flight e-Rapor:</strong> {completedBiodataCount} / {students.length} biodata lengkap ({biodataPercent}%) ·{" "}
              <strong style={{ color: "#d97706" }}>kurang {incompleteBiodataStudents.length} siswa</strong> yang belum lengkap sebelum cetak rapor.
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setOnlyIncompleteModal(true);
              setShowBiodataModal(true);
            }}
            className="btn btn-secondary"
            style={{ padding: "6px 12px", fontSize: "0.8rem", fontWeight: "700" }}
          >
            Lengkapi {incompleteBiodataStudents.length} Siswa →
          </button>
        </div>
      ) : students.length > 0 ? (
        <div
          className="glass-card"
          style={{
            padding: "12px 18px",
            display: "flex",
            alignItems: "center",
            gap: "10px",
            fontSize: "0.86rem",
            borderLeft: "4px solid var(--success)",
            backgroundColor: "var(--success-glow)",
            color: "var(--text-primary)",
          }}
        >
          <CheckCircle size={18} style={{ color: "var(--success)", flexShrink: 0 }} />
          <span>
            <strong style={{ color: "var(--success)" }}>✓ Semua biodata lengkap ({students.length}/{students.length})</strong> — dokumen Identitas Peserta Didik dan e-Rapor siap dicetak.
          </span>
        </div>
      ) : null}

      {/* Table Section */}
      <div className="glass-card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px", flexWrap: "wrap", gap: "16px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "16px", flexWrap: "wrap" }}>
            <h3 style={{ fontSize: "1.2rem", margin: 0 }}>Daftar Siswa & Status Rapor</h3>
            <select 
              className="form-input" 
              style={{ width: "auto", padding: "6px 12px", fontSize: "0.85rem", fontWeight: "600" }}
              value={selectedSemester}
              onChange={handleSemesterChange}
            >
              <option value="Ganjil">Semester Ganjil</option>
              <option value="Genap">Semester Genap</option>
            </select>
            <div style={{ display: "flex", gap: "8px" }}>
              <button onClick={() => setShowBiodataModal(true)} className="btn btn-secondary" style={{ padding: "6px 16px", fontSize: "0.85rem", gap: "6px" }}>
                <FileText size={16} /> Detail Kelengkapan
              </button>
              <button
                type="button"
                onClick={handlePrintAllGuard}
                disabled={students.length === 0}
                className="btn btn-primary"
                style={{ padding: "6px 16px", fontSize: "0.85rem", gap: "6px", opacity: students.length === 0 ? 0.5 : 1, cursor: students.length === 0 ? "not-allowed" : "pointer" }}
              >
                <Printer size={16} /> Cetak Semua Rapor
              </button>
            </div>
          </div>
          
          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", width: "100%", maxWidth: "490px", justifyContent: "flex-end" }}>
            <TableDensityControl density={tableDensity} onChange={setTableDensity} compact />
            <div style={{ position: "relative", flex: "1 1 200px", maxWidth: "280px" }}>
              <Search size={18} style={{ position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)" }} />
              <input 
                type="text" 
                placeholder="Cari nama atau NISN..." 
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="form-input"
                style={{ paddingLeft: "36px" }}
              />
            </div>
          </div>
        </div>

        <div className="table-container" style={{ maxHeight: "72dvh", overflowY: "auto" }}>
          <table className={`premium-table ${densityClass}`}>
            <thead style={{ position: "sticky", top: 0, zIndex: 12 }}>
              <tr>
                <th style={{ width: "50px" }}>No</th>
                <th>Nama Lengkap</th>
                <th>NISN</th>
                <th>Status Biodata</th>
                <th style={{ textAlign: "right" }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filteredStudents.length > 0 ? (
                filteredStudents.map((siswa, idx) => (
                  <tr key={siswa.nisn || idx}>
                    <td>{idx + 1}</td>
                    <td style={{ fontWeight: "600" }}>{maskName(siswa.nama)}</td>
                    <td style={{ color: "var(--text-secondary)", fontFamily: "monospace" }}>{maskNisn(siswa.nisn)}</td>
                    <td>
                      <span className={`badge ${siswa.status_pengisian === "Selesai" ? "badge-success" : "badge-warning"}`}>
                        {siswa.status_pengisian}
                      </span>
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <Link 
                        href={`/guru/erapor/${siswa.nisn}?semester=${selectedSemester}`}
                        className="btn btn-primary"
                        style={{ padding: "6px 16px", fontSize: "0.85rem", gap: "6px" }}
                      >
                        <Printer size={16} /> Pratinjau Rapor
                      </Link>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="5" style={{ textAlign: "center", padding: "40px", color: "var(--text-muted)" }}>
                    {search ? "Siswa tidak ditemukan." : "Belum ada data siswa di kelas ini. Hubungi Operator Sekolah."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Detail Biodata */}
      {showBiodataModal && (
        <div style={{ position: "fixed", inset: 0, zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: "16px", backgroundColor: "rgba(0,0,0,0.5)", backdropFilter: "blur(8px)" }}>
          <div className="glass-card" style={{ padding: 0, overflow: "hidden", width: "100%", maxWidth: "1152px", maxHeight: "90vh", display: "flex", flexDirection: "column", boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.5)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "20px 24px", borderBottom: "1px solid var(--border-color)", background: "var(--bg-secondary)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
                <div style={{ backgroundColor: "var(--primary-glow)", color: "var(--primary)", padding: "8px", borderRadius: "10px" }}>
                  <FileText size={20} />
                </div>
                <h2 style={{ fontSize: "1.25rem", fontWeight: "700", color: "var(--text-primary)", margin: 0 }}>Detail Kelengkapan Biodata</h2>
                <button
                  type="button"
                  onClick={() => setOnlyIncompleteModal((prev) => !prev)}
                  className={onlyIncompleteModal ? "btn btn-primary" : "btn btn-secondary"}
                  style={{ padding: "5px 12px", fontSize: "0.78rem", fontWeight: "700" }}
                >
                  {onlyIncompleteModal ? "✓ Hanya Belum Lengkap" : "Filter: Belum Lengkap"}
                </button>
              </div>
              <button 
                onClick={() => setShowBiodataModal(false)}
                style={{ padding: "8px", borderRadius: "12px", color: "var(--text-secondary)", background: "transparent", border: "none", cursor: "pointer", fontSize: "1.2rem", display: "flex", alignItems: "center", justifyContent: "center", transition: "all 0.2s ease" }}
                onMouseOver={(e) => e.currentTarget.style.backgroundColor = "var(--bg-tertiary)"}
                onMouseOut={(e) => e.currentTarget.style.backgroundColor = "transparent"}
              >
                ✕
              </button>
            </div>
            
            <div style={{ flex: 1, padding: "32px", overflowY: "auto" }}>
              {/* Rekap Kelengkapan Data */}
              <div style={{ marginBottom: "32px", display: "flex", flexWrap: "wrap", gap: "12px", padding: "20px", background: "var(--bg-tertiary)", borderRadius: "12px", border: "1px solid var(--border-color)" }}>
                {missingStats.nipd > 0 && <span className="badge badge-warning">NIPD: {missingStats.nipd}</span>}
                {missingStats.tempat_lahir > 0 && <span className="badge badge-warning">T.Lahir: {missingStats.tempat_lahir}</span>}
                {missingStats.tanggal_lahir > 0 && <span className="badge badge-warning">Tgl.Lahir: {missingStats.tanggal_lahir}</span>}
                {missingStats.jenis_kelamin > 0 && <span className="badge badge-warning">JK: {missingStats.jenis_kelamin}</span>}
                {missingStats.agama > 0 && <span className="badge badge-warning">Agama: {missingStats.agama}</span>}
                {missingStats.alamat_lengkap > 0 && <span className="badge badge-warning">Alamat: {missingStats.alamat_lengkap}</span>}
                {missingStats.telepon > 0 && <span className="badge badge-warning">Telepon: {missingStats.telepon}</span>}
                {missingStats.nama_ayah > 0 && <span className="badge badge-warning">Nm.Ayah: {missingStats.nama_ayah}</span>}
                {missingStats.pekerjaan_ayah > 0 && <span className="badge badge-warning">Pkj.Ayah: {missingStats.pekerjaan_ayah}</span>}
                {missingStats.nama_ibu > 0 && <span className="badge badge-warning">Nm.Ibu: {missingStats.nama_ibu}</span>}
                {missingStats.pekerjaan_ibu > 0 && <span className="badge badge-warning">Pkj.Ibu: {missingStats.pekerjaan_ibu}</span>}
                {Object.values(missingStats).every(v => v === 0) && students.length > 0 && (
                  <span className="badge badge-success">Semua Data Biodata Lengkap!</span>
                )}
              </div>

              <div className="table-container" style={{ overflowX: "auto", margin: 0, borderRadius: "12px", border: "1px solid var(--border-color)" }}>
                <table className={`premium-table crosshair-highlight ${densityClass}`} style={{ minWidth: "1200px", margin: 0 }}>
                  <thead>
                    <tr>
                      <th style={{ width: "50px", position: "sticky", left: 0, zIndex: 10, backgroundColor: "var(--bg-secondary)" }}>No</th>
                      <th style={{ position: "sticky", left: "50px", zIndex: 10, backgroundColor: "var(--bg-secondary)", minWidth: "200px" }}>Nama Lengkap</th>
                      <th style={{ minWidth: "120px" }}>NISN / NIPD</th>
                      <th>Tempat/Tgl Lahir</th>
                      <th>L/P</th>
                      <th>Agama</th>
                      <th>Status & Anak Ke</th>
                      <th style={{ minWidth: "200px" }}>Alamat Lengkap</th>
                      <th>Telepon</th>
                      <th>Data Ayah</th>
                      <th>Data Ibu</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      const modalRows = onlyIncompleteModal
                        ? students.filter((s) => s.status_pengisian !== "Selesai")
                        : students;
                      return modalRows.length > 0 ? (
                      modalRows.map((siswa, idx) => (
                        <tr key={siswa.nisn || idx} style={{ backgroundColor: idx % 2 === 0 ? "var(--bg-secondary)" : "var(--bg-primary)" }}>
                          <td style={{ position: "sticky", left: 0, zIndex: 5, backgroundColor: idx % 2 === 0 ? "var(--bg-secondary)" : "var(--bg-primary)" }}>{idx + 1}</td>
                          <td style={{ fontWeight: "600", position: "sticky", left: "50px", zIndex: 5, backgroundColor: idx % 2 === 0 ? "var(--bg-secondary)" : "var(--bg-primary)", boxShadow: "3px 0 6px rgba(0,0,0,0.06)" }}>{maskName(siswa.nama)}</td>
                          <td>
                            <div style={{ fontFamily: "monospace", color: "var(--text-secondary)" }}>{maskNisn(siswa.nisn)}</div>
                            {siswa.biodata_detail?.nipd ? (
                              <div style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>{siswa.biodata_detail.nipd}</div>
                            ) : (
                              <div style={{ marginTop: "4px" }}><span className="badge badge-danger" style={{ fontSize: "0.7rem", padding: "2px 6px" }}>NIPD Kosong</span></div>
                            )}
                          </td>
                          <td>
                            {siswa.biodata_detail?.tempat_lahir ? (
                              <div>{siswa.biodata_detail.tempat_lahir}</div>
                            ) : (
                              <div><span className="badge badge-danger" style={{ fontSize: "0.7rem", padding: "2px 6px" }}>Tempat Kosong</span></div>
                            )}
                            {siswa.biodata_detail?.tanggal_lahir ? (
                              <div style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>{maskDob(siswa.biodata_detail.tanggal_lahir)}</div>
                            ) : (
                              <div style={{ marginTop: "4px" }}><span className="badge badge-danger" style={{ fontSize: "0.7rem", padding: "2px 6px" }}>Tgl Kosong</span></div>
                            )}
                          </td>
                          <td style={{ textAlign: "center" }}>
                            {siswa.biodata_detail?.jenis_kelamin ? (
                              siswa.biodata_detail.jenis_kelamin
                            ) : (
                              <span className="badge badge-danger" style={{ fontSize: "0.7rem", padding: "2px 6px" }}>-</span>
                            )}
                          </td>
                          <td>
                            {siswa.biodata_detail?.agama ? (
                              siswa.biodata_detail.agama
                            ) : (
                              <span className="badge badge-danger" style={{ fontSize: "0.7rem", padding: "2px 6px" }}>Kosong</span>
                            )}
                          </td>
                          <td style={{ textAlign: "center" }}>
                            {siswa.biodata_detail?.status_keluarga ? (
                              <div>{siswa.biodata_detail.status_keluarga}</div>
                            ) : (
                              <div><span style={{ color: "var(--text-muted)" }}>-</span></div>
                            )}
                            {siswa.biodata_detail?.anak_ke ? (
                              <div style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>Anak Ke-{siswa.biodata_detail.anak_ke}</div>
                            ) : (
                              <div style={{ marginTop: "4px" }}><span style={{ color: "var(--text-muted)" }}>-</span></div>
                            )}
                          </td>
                          <td style={{ fontSize: "0.85rem", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "250px" }} title={siswa.biodata_detail?.alamat_lengkap}>
                            {siswa.biodata_detail?.alamat_lengkap ? (
                              siswa.biodata_detail.alamat_lengkap
                            ) : (
                              <span className="badge badge-danger" style={{ fontSize: "0.7rem", padding: "2px 6px" }}>Alamat Kosong</span>
                            )}
                          </td>
                          <td>
                            {siswa.biodata_detail?.telepon ? (
                              <div style={{ fontFamily: "monospace", fontSize: "0.85rem" }}>{siswa.biodata_detail.telepon}</div>
                            ) : (
                              <span className="badge badge-danger" style={{ fontSize: "0.7rem", padding: "2px 6px" }}>Telp Kosong</span>
                            )}
                          </td>
                          <td>
                            {siswa.biodata_detail?.nama_ayah ? (
                              <div>{siswa.biodata_detail.nama_ayah}</div>
                            ) : (
                              <div><span className="badge badge-danger" style={{ fontSize: "0.7rem", padding: "2px 6px" }}>Nm Ayah Kosong</span></div>
                            )}
                            {siswa.biodata_detail?.pekerjaan_ayah ? (
                              <div style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>{siswa.biodata_detail.pekerjaan_ayah}</div>
                            ) : (
                              <div style={{ marginTop: "4px" }}><span className="badge badge-danger" style={{ fontSize: "0.7rem", padding: "2px 6px" }}>Pkj Ayah Kosong</span></div>
                            )}
                          </td>
                          <td>
                            {siswa.biodata_detail?.nama_ibu ? (
                              <div>{siswa.biodata_detail.nama_ibu}</div>
                            ) : (
                              <div><span className="badge badge-danger" style={{ fontSize: "0.7rem", padding: "2px 6px" }}>Nm Ibu Kosong</span></div>
                            )}
                            {siswa.biodata_detail?.pekerjaan_ibu ? (
                              <div style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>{siswa.biodata_detail.pekerjaan_ibu}</div>
                            ) : (
                              <div style={{ marginTop: "4px" }}><span className="badge badge-danger" style={{ fontSize: "0.7rem", padding: "2px 6px" }}>Pkj Ibu Kosong</span></div>
                            )}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan="11" style={{ textAlign: "center", padding: "40px", color: "var(--text-muted)" }}>
                          {onlyIncompleteModal
                            ? "🎉 Semua siswa sudah memiliki biodata lengkap!"
                            : "Belum ada data siswa di kelas ini."}
                        </td>
                      </tr>
                    );
                    })()}
                  </tbody>
                </table>
              </div>
            </div>
            
            <div style={{ padding: "16px 24px", borderTop: "1px solid var(--border-color)", background: "var(--bg-secondary)", display: "flex", justifyContent: "flex-end" }}>
              <button onClick={() => setShowBiodataModal(false)} className="btn btn-secondary" style={{ padding: "8px 24px", fontWeight: "600" }}>
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
