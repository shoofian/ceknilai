"use client";
import { useConfirm } from "@/components/ConfirmProvider";
import CraftedCredit from "@/components/CraftedCredit";


import { useState, useEffect, Fragment, Suspense } from "react";
import Link from "next/link";
import html2canvas from "html2canvas";
import PushNotificationManager from "@/components/PushNotificationManager";
import PinDigitInput from "@/components/PinDigitInput";
import UserAvatar from "@/components/UserAvatar";
import PhotoCropUploadModal from "@/components/PhotoCropUploadModal";
import { canStudentUpdatePhoto } from "@/lib/avatarHelpers";
import { getBonusStarWeight } from "@/lib/bonusStars";
import { roundScore, formatScore } from "@/lib/gradeFormat";
import {
  TICKET_TYPES,
  TICKET_CONTEXT_OPTIONS,
  MAX_ACTIVE_TICKETS_PER_STUDENT,
  getTicketStatusMeta,
} from "@/lib/klarifikasi";
import {
  computeRemedialOrPengayaanFinal,
  getRemedialConfig,
  REMEDIAL_POLICY_LABELS,
} from "@/lib/remedial";

function StudentPortalContent() {
  const { confirmAsync, alertAsync, promptAsync } = useConfirm();

  const [nisn, setNisn] = useState("");
  const [tanggalLahir, setTanggalLahir] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [results, setResults] = useState(null);
  const [activeClassId, setActiveClassId] = useState(null);
  const [simulationScores, setSimulationScores] = useState({});
  const [isSimulatorOpen, setIsSimulatorOpen] = useState(false);
  const [simMode, setSimMode] = useState("goal"); // 'goal' | 'manual'
  const [simTargetScore, setSimTargetScore] = useState(75);
  const [isPresensiOpen, setIsPresensiOpen] = useState(false);
  const [infoModalItem, setInfoModalItem] = useState(null);
  const [generatedImage, setGeneratedImage] = useState(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState({});

  // Tiket Klarifikasi & Tautan Pantau Orang Tua
  const [klarifikasiModal, setKlarifikasiModal] = useState(null); // { kelasId, kolomId, subId, kolomNama, existingTicket, ... }
  const [klarifikasiJenis, setKlarifikasiJenis] = useState("sudah_kumpul");
  const [klarifikasiKonteks, setKlarifikasiKonteks] = useState("");
  const [klarifikasiAlasan, setKlarifikasiAlasan] = useState("");
  const [klarifikasiSubmitting, setKlarifikasiSubmitting] = useState(false);
  const [klarifikasiError, setKlarifikasiError] = useState("");

  const [parentShareModal, setParentShareModal] = useState(null); // { kelasId, namaKelas, mapel, active, loading, token, passcode, error }
  const [parentLinkCopied, setParentLinkCopied] = useState(false);

  // Student PIN Security & Flexible Login States
  const [loginMode, setLoginMode] = useState("dob"); // 'dob' | 'pin'
  const [quickPin, setQuickPin] = useState("");
  const [forgotPinHint, setForgotPinHint] = useState(false);
  const [autoOpenReset, setAutoOpenReset] = useState(false);
  const [pinFlowMode, setPinFlowMode] = useState(""); // "" | "setup" | "reset"
  const [pinReturnTo, setPinReturnTo] = useState("");
  const [rememberNisn, setRememberNisn] = useState(false);
  const [pinRequired, setPinRequired] = useState(false);
  const [hasPin, setHasPin] = useState(false);
  const [pinSecurityQuestion, setPinSecurityQuestion] = useState("");
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState("");
  const [pinVerifying, setPinVerifying] = useState(false);
  const [forgotPinMode, setForgotPinMode] = useState(false);
  const [resetAnswer, setResetAnswer] = useState("");
  const [resetNewPin, setResetNewPin] = useState("");
  const [resetLoading, setResetLoading] = useState(false);

  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pinPromptOpen, setPinPromptOpen] = useState(false);
  const [setupCurrentPin, setSetupCurrentPin] = useState("");
  const [setupNewPin, setSetupNewPin] = useState("");
  const [setupQuestion, setSetupQuestion] = useState("Siapa nama panggilan masa kecilmu?");
  const [setupAnswer, setSetupAnswer] = useState("");
  const [setupSaving, setSetupSaving] = useState(false);
  const [setupError, setSetupError] = useState("");

  // Filter States
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTahunAjaran, setSelectedTahunAjaran] = useState("Semua");
  const [selectedSemester, setSelectedSemester] = useState("Semua");
  const [selectedMataPelajaran, setSelectedMataPelajaran] = useState("Semua");
  const [selectedTingkatan, setSelectedTingkatan] = useState("Semua");
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [isDark, setIsDark] = useState(false);
  const [hideStudentPrivacy, setHideStudentPrivacy] = useState(false);
  const [pendingNotifKelasId, setPendingNotifKelasId] = useState("");
  const [fromNotifBanner, setFromNotifBanner] = useState(false);
  const [showPushBanner, setShowPushBanner] = useState(false);
  const [pushStatus, setPushStatus] = useState({
    supported: false,
    subscribed: false,
    isIosNeedsPwa: false,
  });
  const [studentProfile, setStudentProfile] = useState(null);
  const [studentPhotoCropOpen, setStudentPhotoCropOpen] = useState(false);

  const maskStudentName = (fullName) => {
    const clean = String(fullName || "").trim();
    if (!clean) return "Siswa Disamarkan";
    return clean
      .split(/\s+/)
      .map((part) => (part.length <= 1 ? "•" : `${part[0]}${"•".repeat(Math.min(5, part.length - 1))}`))
      .join(" ");
  };

  const getTicketBadgeMeta = (status) => getTicketStatusMeta(status);

  const openKlarifikasiForItem = (kelasId, item) => {
    const classRes = (results || []).find((r) => r.kelasId === kelasId);
    const tickets = Array.isArray(classRes?.klarifikasiTiket) ? classRes.klarifikasiTiket : [];
    const targetColId = item.kolomId;
    const targetSubId = item.subId || null;
    const existingTicket =
      tickets.find(
        (t) => String(t.kolomId) === String(targetColId) && String(t.subId || "") === String(targetSubId || "")
      ) || null;
    const kkmVal = Number(classRes?.kkm ?? 75);
    const activePendingCount = tickets.filter((t) => t.status === "menunggu").length;

    if (item.isMayoritasSudah) {
      setKlarifikasiJenis("sudah_kumpul");
    } else if (typeof item.nilaiAsli === "number" && item.nilaiAsli < kkmVal) {
      setKlarifikasiJenis("minta_susulan");
    } else {
      setKlarifikasiJenis("dugaan_salah_input");
    }
    setKlarifikasiKonteks("");
    setKlarifikasiAlasan("");
    setKlarifikasiError("");
    setKlarifikasiModal({
      kelasId,
      kolomId: targetColId,
      subId: targetSubId,
      kolomNama: item.parentName ? `${item.parentName} › ${item.namaKolom || item.nama}` : (item.namaKolom || item.nama),
      nilaiAsli: item.nilaiAsli ?? null,
      remedial: item.remedial || null,
      catatan: item.catatan || null,
      kkm: kkmVal,
      remedialPolicy: classRes?.skema?.remedialPolicy || "max_kkm",
      isMayoritasSudah: Boolean(item.isMayoritasSudah),
      activePendingCount,
      existingTicket,
    });
  };

  const handleSubmitKlarifikasi = async (e) => {
    e.preventDefault();
    if (!klarifikasiModal || klarifikasiSubmitting) return;
    if (klarifikasiAlasan.trim().length < 4) {
      setKlarifikasiError("Tuliskan keterangan singkat (minimal 4 karakter).");
      return;
    }
    setKlarifikasiSubmitting(true);
    setKlarifikasiError("");
    try {
      const effectivePin = loginMode === "pin" ? quickPin.trim() : pinInput.trim();
      const res = await fetch("/api/pencarian/klarifikasi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kelasId: klarifikasiModal.kelasId,
          nisn: nisn.trim(),
          tanggalLahir: loginMode === "dob" ? tanggalLahir : null,
          pin: effectivePin || null,
          loginMode,
          kolomId: klarifikasiModal.kolomId,
          subId: klarifikasiModal.subId,
          kolomNama: klarifikasiModal.kolomNama,
          jenis: klarifikasiJenis,
          konteks: klarifikasiKonteks,
          alasan: klarifikasiAlasan.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal mengirim laporan.");

      setResults((prev) =>
        (prev || []).map((r) =>
          r.kelasId === klarifikasiModal.kelasId
            ? { ...r, klarifikasiTiket: data.klarifikasiTiket }
            : r
        )
      );
      setKlarifikasiModal((prev) =>
        prev
          ? {
              ...prev,
              existingTicket: data.ticket,
              activePendingCount: Array.isArray(data.klarifikasiTiket)
                ? data.klarifikasiTiket.filter((t) => t.status === "menunggu").length
                : (prev.activePendingCount || 0) + 1,
            }
          : null
      );
      setKlarifikasiKonteks("");
      setKlarifikasiAlasan("");
    } catch (err) {
      setKlarifikasiError(err.message || "Gagal mengirim laporan.");
    } finally {
      setKlarifikasiSubmitting(false);
    }
  };

  const handleParentShareAction = async (kelasId, action) => {
    setParentLinkCopied(false);
    setParentShareModal((prev) => (prev ? { ...prev, loading: true, error: "" } : null));
    try {
      const effectivePin = loginMode === "pin" ? quickPin.trim() : pinInput.trim();
      const res = await fetch("/api/pencarian/parent-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          nisn: nisn.trim(),
          tanggalLahir: loginMode === "dob" ? tanggalLahir : null,
          pin: effectivePin || null,
          loginMode,
          kelasId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal memproses tautan orang tua.");

      setResults((prev) =>
        (prev || []).map((r) =>
          r.kelasId === kelasId ? { ...r, parentShareActive: Boolean(data.parentShareActive) } : r
        )
      );

      if (action === "revoke") {
        setParentShareModal((prev) =>
          prev ? { ...prev, loading: false, active: false, token: "", passcode: "" } : null
        );
      } else {
        setParentShareModal((prev) =>
          prev
            ? {
                ...prev,
                loading: false,
                active: true,
                token: data.token,
                passcode: data.passcode,
              }
            : null
        );
      }
    } catch (err) {
      setParentShareModal((prev) =>
        prev ? { ...prev, loading: false, error: err.message || "Gagal memproses tautan." } : null
      );
    }
  };

  // Dynamic filter options derived from search results
  const tahunAjaranOptions = results ? ["Semua", ...Array.from(new Set(results.map(r => r.tahunAjaran).filter(Boolean))).sort()] : [];
  const semesterOptions = results ? ["Semua", ...Array.from(new Set(results.map(r => r.semester || "Ganjil").filter(Boolean))).sort()] : [];
  const mataPelajaranOptions = results ? ["Semua", ...Array.from(new Set(results.map(r => r.mataPelajaran || "Informatika").filter(Boolean))).sort()] : [];
  const tingkatanOptions = results ? ["Semua", ...Array.from(new Set(results.map(r => r.tingkatan).filter(Boolean))).sort((a, b) => a - b).map(String)] : [];

  const filteredResults = results ? results.filter(r => {
    const matchesSearch = r.namaKelas.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          (r.mataPelajaran || "Informatika").toLowerCase().includes(searchQuery.toLowerCase());
    const matchesTahun = selectedTahunAjaran === "Semua" || r.tahunAjaran === selectedTahunAjaran;
    const matchesSemester = selectedSemester === "Semua" || (r.semester || "Ganjil") === selectedSemester;
    const matchesMapel = selectedMataPelajaran === "Semua" || (r.mataPelajaran || "Informatika") === selectedMataPelajaran;
    const matchesTingkatan = selectedTingkatan === "Semua" || String(r.tingkatan) === selectedTingkatan;
    return matchesSearch && matchesTahun && matchesSemester && matchesMapel && matchesTingkatan;
  }) : [];

  // States untuk Fitur Gabung Kelas
  const [joinModalOpen, setJoinModalOpen] = useState(false);
  const [joinKodeKelas, setJoinKodeKelas] = useState("");
  const [joinNisn, setJoinNisn] = useState("");
  const [joinNama, setJoinNama] = useState("");
  const [joinTglLahir, setJoinTglLahir] = useState("");
  const [checkingJoinNisn, setCheckingJoinNisn] = useState(false);
  const [joinLookupResult, setJoinLookupResult] = useState(null); // null | { found, profile?, kelas }
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState("");
  const [joinSuccess, setJoinSuccess] = useState("");

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const kelas = params.get("kelas");
      const nisnParam = params.get("nisn");
      const kelasIdParam = params.get("kelasId");
      const fromParam = params.get("from");
      const pinFlowParam = params.get("pinFlow");
      const returnToParam = params.get("returnTo");
      queueMicrotask(() => {
        let shouldCleanUrl = false;
        if (kelas) {
          setJoinKodeKelas(kelas);
          setJoinModalOpen(true);
          shouldCleanUrl = true;
        }
        if (nisnParam && nisnParam.trim()) {
          setNisn(nisnParam.trim());
          setPendingNotifKelasId(kelasIdParam ? kelasIdParam.trim() : "");
          if (fromParam === "notif") {
            setFromNotifBanner(true);
          }
          shouldCleanUrl = true;
        }
        if (pinFlowParam === "setup" || pinFlowParam === "reset") {
          setPinFlowMode(pinFlowParam);
          setLoginMode("dob");
          if (pinFlowParam === "reset") {
            setAutoOpenReset(true);
          }
          if (returnToParam && returnToParam.startsWith("/absen-kelas/")) {
            setPinReturnTo(returnToParam);
          }
          shouldCleanUrl = true;
        } else if (returnToParam && returnToParam.startsWith("/absen-kelas/")) {
          setPinReturnTo(returnToParam);
          shouldCleanUrl = true;
        }
        if (shouldCleanUrl) {
          // Remove parameters from URL to prevent reopening on manual refresh
          window.history.replaceState({}, document.title, window.location.pathname);
        }
        try {
          if (!nisnParam || !nisnParam.trim()) {
            const savedNisn = localStorage.getItem("ceknilai_saved_nisn");
            if (savedNisn) {
              setNisn(savedNisn);
              setRememberNisn(true);
            }
          }
          const savedTheme = localStorage.getItem("theme");
          const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
          const dark = savedTheme ? savedTheme === "dark" : prefersDark;
          setIsDark(dark);
          document.documentElement.classList.toggle("dark", dark);
        } catch (_) {}
      });
    }
  }, []);

  const togglePortalTheme = () => {
    const next = !isDark;
    setIsDark(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("theme", next ? "dark" : "light");
    } catch (_) {}
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key !== "Escape") return;
      if (pinModalOpen) { setPinModalOpen(false); return; }
      if (pinPromptOpen) { setPinPromptOpen(false); return; }
      if (generatedImage) { setGeneratedImage(null); return; }
      if (infoModalItem) { setInfoModalItem(null); return; }
      if (joinModalOpen) { closeJoinModal(); return; }
      if (isPresensiOpen) { setIsPresensiOpen(false); return; }
      if (isSimulatorOpen) { setIsSimulatorOpen(false); }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [pinModalOpen, pinPromptOpen, generatedImage, infoModalItem, joinModalOpen, isPresensiOpen, isSimulatorOpen]);

  const handleResetFilters = () => {
    setSearchQuery("");
    setSelectedTahunAjaran("Semua");
    setSelectedSemester("Semua");
    setSelectedMataPelajaran("Semua");
    setSelectedTingkatan("Semua");
  };

  const closeJoinModal = () => {
    setJoinModalOpen(false);
    setJoinLookupResult(null);
    setJoinError("");
    setJoinSuccess("");
  };

  const handleCheckJoinNisn = async (e) => {
    e.preventDefault();
    setCheckingJoinNisn(true);
    setJoinError("");
    setJoinSuccess("");

    try {
      const res = await fetch("/api/kelas/join/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kodeKelas: joinKodeKelas,
          nisn: joinNisn,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Gagal memeriksa NISN.");
      }

      setJoinLookupResult(data);
      if (data.found && data.profile?.nama) {
        setJoinNama(data.profile.nama);
      } else {
        setJoinNama("");
      }
      setJoinTglLahir("");
    } catch (err) {
      setJoinError(err.message);
    } finally {
      setCheckingJoinNisn(false);
    }
  };

  const handleJoinClass = async (e) => {
    e.preventDefault();
    setJoining(true);
    setJoinError("");
    setJoinSuccess("");

    try {
      const isExisting = Boolean(joinLookupResult?.found);
      const res = await fetch("/api/kelas/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kodeKelas: joinKodeKelas,
          nisn: joinNisn,
          nama: isExisting ? joinLookupResult.profile?.nama : joinNama,
          tanggalLahir: isExisting && joinLookupResult.profile?.hasTanggalLahir ? "" : joinTglLahir
        })
      });
      const data = await res.json();
      
      if (!res.ok) {
        throw new Error(data.error || "Gagal mendaftar ke kelas.");
      }

      setJoinSuccess(data.message || "Berhasil bergabung ke kelas!");
      // Reset form on success after a short delay
      setTimeout(() => {
        closeJoinModal();
        setJoinKodeKelas("");
        setJoinNisn("");
        setJoinNama("");
        setJoinTglLahir("");
      }, 2000);
      
    } catch (err) {
      setJoinError(err.message);
    } finally {
      setJoining(false);
    }
  };

  const handleDownloadImage = async (kelasId) => {
    const element = document.getElementById(`export-dashboard-${kelasId}`);
    if (!element) return;
    
    setIsGenerating(true);
    try {
      const canvas = await html2canvas(element, {
        scale: 2, 
        backgroundColor: "#0f172a", // Cocok dengan tema gelap
        logging: false,
        useCORS: true
      });
      
      const image = canvas.toDataURL("image/png");
      setGeneratedImage({ url: image, filename: `Rapor_CekNilai_${kelasId}.png` });
    } catch (err) {
      console.error(err);
      await alertAsync("Gagal memproses gambar. Silakan coba kembali.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handlePrintKHS = async () => {
    // 1. Tambahkan style element untuk set size: A4 portrait
    const printStyle = document.createElement("style");
    printStyle.id = "dynamic-print-portrait-style";
    printStyle.innerHTML = "@media print { @page { size: A4 portrait !important; margin: 15mm 15mm 15mm 15mm !important; } }";
    document.head.appendChild(printStyle);

    // 2. Tambahkan class print-portrait-mode pada body
    document.body.classList.add("print-portrait-mode");

    // 3. Panggil print dialog
    window.print();

    // 4. Bersihkan setelah dialog print ditutup
    setTimeout(() => {
      document.body.classList.remove("print-portrait-mode");
      const styleEl = document.getElementById("dynamic-print-portrait-style");
      if (styleEl) styleEl.remove();
    }, 1000);
  };

  const executeSearch = async (pinToVerify = null, overrideMode = null) => {
    const activeMode = overrideMode || loginMode;
    const isPinSubmit = pinToVerify !== null && activeMode === "dob";
    if (isPinSubmit) {
      setPinVerifying(true);
      setPinError("");
    } else {
      setLoading(true);
      setError("");
      setResults(null);
      setPinRequired(false);
      setHasPin(false);
      setPinInput("");
      setPinError("");
      setForgotPinMode(false);
      setForgotPinHint(false);
      setResetAnswer("");
      setResetNewPin("");
      setActiveClassId(null);
      setSearchQuery("");
      setSelectedTahunAjaran("Semua");
      setSelectedSemester("Semua");
      setSelectedMataPelajaran("Semua");
      setSelectedTingkatan("Semua");
    }

    try {
      const effectivePin = activeMode === "pin" ? (pinToVerify ?? quickPin.trim()) : pinToVerify;
      const res = await fetch("/api/pencarian", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nisn: nisn.trim(),
          tanggalLahir: activeMode === "dob" ? tanggalLahir : null,
          pin: effectivePin,
          loginMode: activeMode
        })
      });
      const data = await res.json();

      if (res.status === 400 && data.requiresBirthDate) {
        setLoginMode("dob");
        setAutoOpenReset(false);
        setError(data.error || "Siswa ini belum mengaktifkan PIN. Silakan masuk dengan NISN + Tanggal Lahir.");
        return;
      }

      if (res.status === 401 && data.requiresPin) {
        setPinRequired(true);
        setPinSecurityQuestion(data.securityQuestion || "");
        setPinError(data.error || "PIN pengaman salah.");
        return;
      }

      if (!res.ok) {
        throw new Error(data.error || "Gagal memuat data");
      }

      if (data.requiresPin) {
        setPinRequired(true);
        setHasPin(true);
        setPinSecurityQuestion(data.securityQuestion || "Pertanyaan Keamanan");
        if (autoOpenReset) {
          setForgotPinMode(true);
          setAutoOpenReset(false);
        }
        setTimeout(() => {
          const el = document.getElementById("pin-gate");
          if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 100);
        return;
      }

      const resolvedNisn = data.resolvedNisn || nisn.trim();
      setAutoOpenReset(false);
      setPinRequired(false);
      setHasPin(!!data.hasPin);
      if (data.securityQuestion) setPinSecurityQuestion(data.securityQuestion);

      if (data.hasil && data.hasil.length > 0) {
        try {
          if (rememberNisn && resolvedNisn) {
            localStorage.setItem("ceknilai_saved_nisn", resolvedNisn);
          } else {
            localStorage.removeItem("ceknilai_saved_nisn");
          }
        } catch (_) {}
        setStudentProfile(data.studentProfile || null);
        setResults(data.hasil);
        const matchedNotifClass =
          pendingNotifKelasId &&
          data.hasil.find((r) => String(r.kelasId) === String(pendingNotifKelasId));
        setActiveClassId(
          matchedNotifClass
            ? matchedNotifClass.kelasId
            : data.hasil.length === 1
              ? data.hasil[0].kelasId
              : null
        );
        if (pendingNotifKelasId || fromNotifBanner) {
          setPendingNotifKelasId("");
          setFromNotifBanner(false);
        }
        setSimulationScores({});

        if (!data.hasPin) {
          if (pinFlowMode === "setup") {
            setPinModalOpen(true);
          } else {
            try {
              const dismissed = localStorage.getItem(`pin_prompt_dismissed_${resolvedNisn}`);
              if (dismissed !== "true") {
                setPinPromptOpen(true);
              }
            } catch (_) {
              setPinPromptOpen(true);
            }
          }
        }

        setTimeout(() => {
          const el = document.getElementById("search-results");
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        }, 100);
      } else {
        setResults([]);
        setError(
          activeMode === "pin"
            ? "Data kelas tidak ditemukan. Periksa kembali NISN & PIN Anda, atau pastikan guru sudah memasukkan Anda ke kelas."
            : "Data kelas tidak ditemukan. Periksa kembali NISN & Tanggal Lahir Anda, atau pastikan guru sudah memasukkan Anda ke kelas."
        );
      }
    } catch (err) {
      console.error(err);
      if (isPinSubmit) {
        setPinError(err.message || "Gagal memverifikasi PIN.");
      } else {
        setError(err.message || "Terjadi kesalahan saat mencari data.");
      }
    } finally {
      if (isPinSubmit) setPinVerifying(false);
      else setLoading(false);
    }
  };

  const handleSearch = async (e) => {
    e.preventDefault();
    if (loginMode === "pin") {
      if (!nisn.trim() || !/^\d{6}$/.test(quickPin.trim())) {
        setError("Harap isi NISN dan tepat 6 digit PIN.");
        return;
      }
      await executeSearch(quickPin.trim(), "pin");
      return;
    }
    if (!nisn.trim() || !tanggalLahir) {
      setError("Harap isi NISN dan Tanggal Lahir.");
      return;
    }
    await executeSearch(null, "dob");
  };

  const handleVerifyPin = async (e) => {
    e.preventDefault();
    if (!pinInput.trim()) {
      setPinError("Masukkan PIN pengaman Anda.");
      return;
    }
    await executeSearch(pinInput.trim(), "dob");
  };

  const handleResetPin = async (e) => {
    e.preventDefault();
    if (!tanggalLahir) {
      setPinError("Isi Tanggal Lahir siswa untuk verifikasi reset PIN.");
      return;
    }
    if (!resetAnswer.trim() || !/^\d{6}$/.test(resetNewPin.trim())) {
      setPinError("Isi jawaban pertanyaan keamanan dan PIN baru (tepat 6 digit angka).");
      return;
    }
    setResetLoading(true);
    setPinError("");
    try {
      const res = await fetch("/api/pencarian/pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reset",
          nisn: nisn.trim(),
          tanggalLahir,
          answer: resetAnswer.trim(),
          newPin: resetNewPin.trim()
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal mereset PIN.");
      const newPinVal = resetNewPin.trim();
      setForgotPinMode(false);
      setResetAnswer("");
      setResetNewPin("");
      setPinInput(newPinVal);
      if (pinReturnTo && typeof window !== "undefined") {
        const sep = pinReturnTo.includes("?") ? "&" : "?";
        window.location.assign(
          `${pinReturnTo}${sep}nisn=${encodeURIComponent(nisn.trim())}&pinReady=1`
        );
        return;
      }
      await executeSearch(newPinVal, "dob");
    } catch (err) {
      setPinError(err.message || "Gagal mereset PIN.");
    } finally {
      setResetLoading(false);
    }
  };

  const handleSavePinConfig = async (e) => {
    e.preventDefault();
    setSetupError("");
    if (!/^\d{6}$/.test(setupNewPin.trim())) {
      setSetupError("PIN harus berupa tepat 6 digit angka.");
      return;
    }
    if (!setupQuestion.trim() || setupAnswer.trim().length < 2) {
      setSetupError("Pertanyaan keamanan dan jawaban (min. 2 huruf) wajib diisi.");
      return;
    }
    if (hasPin && !setupCurrentPin.trim()) {
      setSetupError("Masukkan PIN saat ini untuk mengubah PIN.");
      return;
    }
    setSetupSaving(true);
    try {
      const res = await fetch("/api/pencarian/pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "setup",
          nisn: nisn.trim(),
          tanggalLahir: tanggalLahir || null,
          currentPin: hasPin ? setupCurrentPin.trim() : undefined,
          newPin: setupNewPin.trim(),
          question: setupQuestion.trim(),
          answer: setupAnswer.trim()
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan PIN.");
      setHasPin(true);
      setPinInput(setupNewPin.trim());
      setQuickPin(setupNewPin.trim());
      setPinSecurityQuestion(setupQuestion.trim());
      setPinModalOpen(false);
      setSetupCurrentPin("");
      setSetupNewPin("");
      setSetupAnswer("");
      if (pinReturnTo && typeof window !== "undefined") {
        const sep = pinReturnTo.includes("?") ? "&" : "?";
        window.location.assign(
          `${pinReturnTo}${sep}nisn=${encodeURIComponent(nisn.trim())}&pinReady=1`
        );
        return;
      }
      await alertAsync(data.message || "PIN pengaman berhasil diaktifkan!");
    } catch (err) {
      setSetupError(err.message || "Gagal menyimpan PIN.");
    } finally {
      setSetupSaving(false);
    }
  };

  const handleDisablePin = async () => {
    if (!setupCurrentPin.trim()) {
      setSetupError("Masukkan PIN saat ini untuk menonaktifkan pengaman PIN.");
      return;
    }
    setSetupSaving(true);
    setSetupError("");
    try {
      const res = await fetch("/api/pencarian/pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "disable",
          nisn: nisn.trim(),
          tanggalLahir: tanggalLahir || null,
          currentPin: setupCurrentPin.trim()
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menonaktifkan PIN.");
      setHasPin(false);
      setPinInput("");
      setQuickPin("");
      setPinModalOpen(false);
      setSetupCurrentPin("");
      await alertAsync(data.message || "PIN pengaman dinonaktifkan.");
    } catch (err) {
      setSetupError(err.message || "Gagal menonaktifkan PIN.");
    } finally {
      setSetupSaving(false);
    }
  };

  return (
    <>
      <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }} className="animate-fade-in">
      {/* Navbar Portal */}
      <nav className="header no-print">
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <div
            style={{
              width: "40px",
              height: "40px",
              borderRadius: "10px",
              background: "linear-gradient(135deg, var(--primary), var(--success))",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontWeight: "800",
              color: "#ffffff",
              fontSize: "1.2rem",
              fontFamily: "var(--font-heading)"
            }}
          >
            N
          </div>
          <div>
            <h1 style={{ fontSize: "1.2rem", fontWeight: "800", letterSpacing: "-0.02em" }}>CekNilai</h1>
            <p style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>Sistem Penilaian Online</p>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <button
            type="button"
            onClick={togglePortalTheme}
            className="btn btn-secondary"
            aria-label={isDark ? "Ubah ke mode terang" : "Ubah ke mode gelap"}
            title={isDark ? "Ubah ke mode terang" : "Ubah ke mode gelap"}
            style={{ padding: "8px 11px", fontSize: "0.9rem", minHeight: "38px" }}
          >
            {isDark ? "☀️" : "🌙"}
          </button>
          <Link href="/login" className="btn btn-secondary" style={{ padding: "8px 16px", fontSize: "0.85rem", minHeight: "38px" }}>
            🔐 Area Guru
          </Link>
        </div>
      </nav>

      {/* Main Container */}
      <main style={{ flex: 1, padding: results && results.length > 0 ? "18px 16px 32px" : "24px 16px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: results && results.length > 0 ? "flex-start" : "center" }}>
        
        {/* Split Hero Layout (tersembunyi otomatis ketika nilai sudah dimuat agar fokus ke hasil) */}
        {!(results && results.length > 0) && (
        <div className="portal-hero-container no-print">
          
          {/* Left Column: Branding & Value Props */}
          <div className="portal-info-panel">
            <span style={{ display: "inline-block", width: "max-content", padding: "6px 12px", borderRadius: "99px", background: "var(--success-glow)", border: "1px solid rgba(16, 185, 129, 0.2)", fontSize: "0.78rem", fontWeight: "700", color: "var(--success)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "4px" }}>
              ⚡ Cek Nilai Instan
            </span>
            <h2 style={{ fontSize: "clamp(1.75rem, 5vw, 2.8rem)", fontWeight: "800", letterSpacing: "-0.04em", lineHeight: 1.15, background: "linear-gradient(135deg, var(--text-primary) 30%, var(--primary))", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>
              Pantau Hasil Belajar Kamu Secara Transparan
            </h2>
            <div className="portal-steps-list" style={{ display: "flex", flexDirection: "column", gap: "10px", marginTop: "6px" }}>
              {[
                { icon: "📊", title: "Rincian Tugas & Bobot Jelas", desc: "Lihat nilai tiap komponen lengkap dengan catatan guru dan status KKM." },
                { icon: "✨", title: "Kalkulator Simulasi Target", desc: "Hitung perkiraan nilai akhir jika masih ada tugas yang belum dinilai." },
                { icon: "🔐", title: "Privasi Terlindungi PIN", desc: "Pasang PIN 6 digit agar catatan belajar hanya bisa diakses olehmu." },
              ].map((step) => (
                <div key={step.title} style={{ display: "flex", alignItems: "flex-start", gap: "10px", padding: "10px 12px", borderRadius: "10px", backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border-color)" }}>
                  <span style={{ fontSize: "1.15rem", lineHeight: 1.2 }}>{step.icon}</span>
                  <div>
                    <div style={{ fontSize: "0.84rem", fontWeight: "800", color: "var(--text-primary)" }}>{step.title}</div>
                    <div style={{ fontSize: "0.76rem", color: "var(--text-secondary)", lineHeight: 1.4 }}>{step.desc}</div>
                  </div>
                </div>
              ))}
            </div>
            <div style={{ marginTop: "4px" }}>
              <CraftedCredit size="0.86rem" />
            </div>
          </div>

          {/* Right Column: Search Card Form / PIN Gate Terpadu */}
          <div className="portal-form-panel">
            {pinRequired ? (
              <div id="pin-gate" className="glass-card shadow-lg animate-fade-in" style={{ width: "100%", padding: "24px", border: "1px solid var(--border-color)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                  <button
                    type="button"
                    onClick={() => { setPinRequired(false); setPinError(""); setForgotPinMode(false); setAutoOpenReset(false); setPinInput(""); }}
                    style={{ background: "none", border: "none", color: "var(--primary)", fontSize: "0.8rem", fontWeight: "700", cursor: "pointer", padding: "4px 0" }}
                  >
                    ← Ganti NISN / Metode
                  </button>
                  <span style={{ fontSize: "0.72rem", fontFamily: "monospace", color: "var(--text-muted)", fontWeight: "700" }}>
                    NISN: {nisn}
                  </span>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "10px" }}>
                  <span style={{ fontSize: "1.6rem" }}>{forgotPinMode ? "🔑" : "🔒"}</span>
                  <div>
                    <h3 style={{ margin: 0, fontSize: "1.12rem", fontWeight: "800" }}>
                      {forgotPinMode ? "Reset PIN Pengaman" : "Masukkan PIN Pengaman"}
                    </h3>
                    <p style={{ margin: "2px 0 0 0", fontSize: "0.78rem", color: "var(--text-secondary)" }}>
                      {forgotPinMode
                        ? "Jawab pertanyaan keamanan yang Anda buat untuk mengatur PIN baru."
                        : "Akun ini dilindungi PIN pribadi agar nilai tidak dilihat orang lain."}
                    </p>
                  </div>
                </div>

                {pinError && (
                  <div role="alert" style={{ padding: "8px 12px", borderRadius: "8px", backgroundColor: "rgba(239, 68, 68, 0.1)", border: "1px solid rgba(239, 68, 68, 0.3)", color: "#ef4444", fontSize: "0.8rem", fontWeight: "600", marginBottom: "12px" }}>
                    {pinError}
                  </div>
                )}

                {!forgotPinMode ? (
                  <form onSubmit={handleVerifyPin} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                    <div style={{ padding: "8px 0 4px 0" }}>
                      <PinDigitInput
                        value={pinInput}
                        onChange={setPinInput}
                        autoFocus
                        disabled={pinVerifying}
                      />
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                      <button
                        type="button"
                        onClick={() => { setForgotPinMode(true); setPinError(""); }}
                        style={{ background: "none", border: "none", color: "var(--primary)", fontSize: "0.8rem", fontWeight: "700", cursor: "pointer", padding: "6px 0" }}
                      >
                        Lupa PIN?
                      </button>
                      <button type="submit" disabled={pinVerifying} className="btn btn-primary" style={{ padding: "10px 18px", fontSize: "0.85rem", fontWeight: "700" }}>
                        {pinVerifying ? "Memeriksa..." : "🔓 Buka Nilai"}
                      </button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleResetPin} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                    <div style={{ padding: "10px 12px", borderRadius: "8px", backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border-color)", fontSize: "0.82rem" }}>
                      <div style={{ fontSize: "0.72rem", color: "var(--text-muted)", fontWeight: "700", textTransform: "uppercase", marginBottom: "2px" }}>Pertanyaan Keamanan:</div>
                      <div style={{ fontWeight: "700", color: "var(--text-primary)" }}>{pinSecurityQuestion || "Pertanyaan Keamanan"}</div>
                    </div>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="Jawaban Anda..."
                      value={resetAnswer}
                      onChange={(e) => setResetAnswer(e.target.value)}
                      autoFocus
                    />
                    <div>
                      <label style={{ fontSize: "0.75rem", fontWeight: "700", display: "block", marginBottom: "6px", color: "var(--text-secondary)" }}>
                        PIN Baru (6 digit angka)
                      </label>
                      <PinDigitInput
                        value={resetNewPin}
                        onChange={setResetNewPin}
                        disabled={resetLoading}
                      />
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                      <button
                        type="button"
                        onClick={() => { setForgotPinMode(false); setPinError(""); }}
                        style={{ background: "none", border: "none", color: "var(--text-secondary)", fontSize: "0.8rem", fontWeight: "600", cursor: "pointer", padding: "6px 0" }}
                      >
                        ← Kembali ke PIN
                      </button>
                      <button type="submit" disabled={resetLoading} className="btn btn-primary" style={{ padding: "10px 16px", fontSize: "0.85rem", fontWeight: "700" }}>
                        {resetLoading ? "Menyimpan..." : "Reset & Buka Nilai"}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ) : (
            <div className="glass-card shadow-lg animate-fade-in" style={{ width: "100%", padding: "24px", border: "1px solid var(--border-color)" }}>
              {fromNotifBanner && (
                <div
                  style={{
                    marginBottom: "12px",
                    padding: "8px 11px",
                    borderRadius: "8px",
                    backgroundColor: "rgba(59, 130, 246, 0.08)",
                    border: "1px solid rgba(59, 130, 246, 0.25)",
                    color: "var(--primary)",
                    fontSize: "0.76rem",
                    fontWeight: "600",
                    lineHeight: 1.4,
                    display: "flex",
                    alignItems: "flex-start",
                    justifyContent: "space-between",
                    gap: "8px",
                  }}
                >
                  <span>
                    🔔 Anda membuka dari notifikasi nilai baru — NISN sudah terisi, silakan
                    masukkan Tanggal Lahir atau PIN.
                  </span>
                  <button
                    type="button"
                    onClick={() => setFromNotifBanner(false)}
                    aria-label="Tutup info notifikasi"
                    style={{
                      background: "none",
                      border: "none",
                      color: "var(--primary)",
                      cursor: "pointer",
                      padding: "0 2px",
                      fontSize: "0.85rem",
                      lineHeight: 1,
                    }}
                  >
                    ✕
                  </button>
                </div>
              )}
              {(pinFlowMode === "setup" || pinFlowMode === "reset") && (
                <div
                  style={{
                    marginBottom: "14px",
                    padding: "12px 14px",
                    borderRadius: "12px",
                    backgroundColor: "rgba(59, 130, 246, 0.08)",
                    border: "1px solid rgba(59, 130, 246, 0.3)",
                    color: "var(--text-primary)",
                    fontSize: "0.78rem",
                    lineHeight: 1.5,
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                  }}
                >
                  <div style={{ fontWeight: "800", color: "var(--primary)", fontSize: "0.84rem" }}>
                    {pinFlowMode === "setup"
                      ? "🔑 Langkah Buat PIN untuk Presensi Kelas"
                      : "🔓 Langkah Reset PIN untuk Presensi Kelas"}
                  </div>
                  <ol style={{ margin: 0, paddingLeft: "18px", display: "flex", flexDirection: "column", gap: "2px" }}>
                    <li>
                      Masukkan <strong>NISN</strong> dan <strong>Tanggal Lahir</strong> Anda di bawah, lalu ketuk <strong>Lihat Nilai</strong>.
                    </li>
                    <li>
                      {pinFlowMode === "setup"
                        ? "Setelah masuk, buat PIN 6 digit pada jendela yang muncul."
                        : "Jawab pertanyaan keamanan untuk membuat PIN 6 digit baru."}
                    </li>
                    <li>
                      {pinReturnTo
                        ? "Setelah selesai, Anda akan otomatis kembali ke halaman Presensi Kelas."
                        : "Setelah selesai, kembali ke halaman Presensi Kelas untuk login."}
                    </li>
                  </ol>
                  {pinReturnTo && (
                    <a
                      href={pinReturnTo}
                      style={{
                        alignSelf: "flex-start",
                        fontSize: "0.75rem",
                        fontWeight: "700",
                        color: "var(--primary)",
                        textDecoration: "none",
                        marginTop: "2px",
                      }}
                    >
                      ← Kembali ke Presensi Kelas
                    </a>
                  )}
                </div>
              )}
              <div style={{ marginBottom: "14px", textAlign: "center" }}>
                <h3 style={{ fontSize: "1.4rem", fontWeight: "800", color: "var(--text-primary)", letterSpacing: "-0.02em" }}>Cari Nilai Siswa</h3>
                <p style={{ fontSize: "0.82rem", color: "var(--text-secondary)", marginTop: "4px" }}>Pilih metode masuk untuk mengakses nilai rapor.</p>
              </div>

              {/* Mode Login Toggle */}
              <div style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "6px",
                padding: "4px",
                borderRadius: "10px",
                backgroundColor: "var(--bg-secondary)",
                border: "1px solid var(--border-color)",
                marginBottom: "16px"
              }}>
                <button
                  type="button"
                  onClick={() => { setLoginMode("dob"); setAutoOpenReset(false); setForgotPinHint(false); setError(""); }}
                  style={{
                    padding: "8px 10px",
                    borderRadius: "7px",
                    border: "none",
                    fontSize: "0.78rem",
                    fontWeight: "700",
                    cursor: "pointer",
                    backgroundColor: loginMode === "dob" ? "var(--primary)" : "transparent",
                    color: loginMode === "dob" ? "#ffffff" : "var(--text-secondary)",
                    transition: "all 0.15s ease"
                  }}
                >
                  📅 NISN + Tgl Lahir
                </button>
                <button
                  type="button"
                  onClick={() => { setLoginMode("pin"); setAutoOpenReset(false); setForgotPinHint(false); setError(""); setPinRequired(false); }}
                  style={{
                    padding: "8px 10px",
                    borderRadius: "7px",
                    border: "none",
                    fontSize: "0.78rem",
                    fontWeight: "700",
                    cursor: "pointer",
                    backgroundColor: loginMode === "pin" ? "var(--primary)" : "transparent",
                    color: loginMode === "pin" ? "#ffffff" : "var(--text-secondary)",
                    transition: "all 0.15s ease"
                  }}
                >
                  🔐 NISN + PIN
                </button>
              </div>

              <form onSubmit={handleSearch} style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                    <label className="form-label" htmlFor="nisn" style={{ fontSize: "0.8rem", fontWeight: "700", color: "var(--text-secondary)", margin: 0 }}>NISN Siswa</label>
                    {nisn && (
                      <button
                        type="button"
                        onClick={() => {
                          setNisn("");
                          setRememberNisn(false);
                          try { localStorage.removeItem("ceknilai_saved_nisn"); } catch (_) {}
                        }}
                        style={{ background: "none", border: "none", color: "var(--text-muted)", fontSize: "0.72rem", fontWeight: "600", cursor: "pointer", padding: 0 }}
                        title="Hapus NISN yang tersimpan"
                      >
                        ✕ Ganti NISN
                      </button>
                    )}
                  </div>
                  <div style={{ position: "relative" }}>
                    <span style={{ position: "absolute", left: "14px", top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)", display: "flex" }}>
                      <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c0 2 2.5 3 6 3s6-1 6-3v-5"/></svg>
                    </span>
                    <input
                      id="nisn"
                      type="text"
                      inputMode="numeric"
                      placeholder="Contoh: 1234567890"
                      className="form-input"
                      style={{ paddingLeft: "42px" }}
                      value={nisn}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNisn(val);
                        if (rememberNisn) {
                          try {
                            if (val.trim()) localStorage.setItem("ceknilai_saved_nisn", val.trim());
                            else localStorage.removeItem("ceknilai_saved_nisn");
                          } catch (_) {}
                        }
                      }}
                      maxLength={20}
                      required
                    />
                  </div>
                  <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", marginTop: "8px", fontSize: "0.74rem", color: "var(--text-secondary)", cursor: "pointer", userSelect: "none" }}>
                    <input
                      type="checkbox"
                      checked={rememberNisn}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setRememberNisn(checked);
                        try {
                          if (checked && nisn.trim()) localStorage.setItem("ceknilai_saved_nisn", nisn.trim());
                          else if (!checked) localStorage.removeItem("ceknilai_saved_nisn");
                        } catch (_) {}
                      }}
                      style={{ accentColor: "var(--primary)", cursor: "pointer" }}
                    />
                    <span>Ingat NISN di perangkat ini</span>
                  </label>
                </div>
                
                {loginMode === "dob" ? (
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" htmlFor="tgl-lahir" style={{ fontSize: "0.8rem", fontWeight: "700", color: "var(--text-secondary)", marginBottom: "6px" }}>Tanggal Lahir</label>
                    <div style={{ position: "relative" }}>
                      <span style={{ position: "absolute", left: "14px", top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)", display: "flex" }}>
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><rect width="18" height="18" x="3" y="4" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                      </span>
                      <input
                        id="tgl-lahir"
                        type="date"
                        className="form-input"
                        style={{ paddingLeft: "42px" }}
                        value={tanggalLahir}
                        onChange={(e) => setTanggalLahir(e.target.value)}
                        required
                      />
                    </div>
                    {forgotPinHint && (
                      <p style={{ marginTop: "8px", marginBottom: 0, padding: "8px 10px", borderRadius: "var(--radius-sm)", backgroundColor: "rgba(59, 130, 246, 0.08)", border: "1px solid rgba(59, 130, 246, 0.2)", color: "var(--primary)", fontSize: "0.75rem", lineHeight: 1.45 }}>
                        💡 Untuk mereset PIN: masukkan <strong>NISN &amp; Tanggal Lahir</strong> Anda lalu tekan <strong>Cari Nilai Saya</strong> — layar Reset PIN akan langsung terbuka otomatis.
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={{ fontSize: "0.8rem", fontWeight: "700", color: "var(--text-secondary)", marginBottom: "6px" }}>
                      PIN Pengaman (6 Digit)
                    </label>
                    <PinDigitInput
                      value={quickPin}
                      onChange={setQuickPin}
                      disabled={loading}
                    />
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px", marginTop: "6px", flexWrap: "wrap" }}>
                      <p style={{ fontSize: "0.72rem", color: "var(--text-muted)", margin: 0, lineHeight: 1.4, flex: 1 }}>
                        Untuk siswa yang sudah memasang PIN pengaman. Belum punya PIN? Masuk lewat NISN + Tgl Lahir.
                      </p>
                      <button
                        type="button"
                        onClick={() => { setLoginMode("dob"); setError(""); setForgotPinHint(true); setAutoOpenReset(true); }}
                        style={{ background: "none", border: "none", color: "var(--primary)", fontSize: "0.72rem", fontWeight: "700", cursor: "pointer", padding: "4px 0", whiteSpace: "nowrap" }}
                      >
                        Lupa PIN?
                      </button>
                    </div>
                  </div>
                )}

                <button 
                  type="submit" 
                  className="btn btn-primary" 
                  style={{ 
                    width: "100%", 
                    padding: "14px", 
                    marginTop: "6px",
                    fontWeight: "800",
                    fontSize: "0.95rem",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "8px",
                    boxShadow: "0 4px 12px var(--primary-glow)"
                  }} 
                  disabled={loading}
                >
                  {loading ? (
                    <>
                      <span className="spinner" style={{ width: "16px", height: "16px", border: "2px solid #ffffff", borderTopColor: "transparent", borderRadius: "50%", display: "inline-block", animation: "spin 0.8s linear infinite" }}></span>
                      Mencari Data...
                    </>
                  ) : (
                    <>
                      <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                      Cari Nilai Saya
                    </>
                  )}
                </button>
              </form>

              {error && (
                <div role="alert" style={{ marginTop: "16px", padding: "10px 14px", borderRadius: "var(--radius-sm)", backgroundColor: "var(--danger-glow)", border: "1px solid rgba(239, 68, 68, 0.2)", color: "var(--danger)", fontSize: "0.82rem", display: "flex", alignItems: "center", gap: "8px" }} className="animate-fade-in">
                  <span style={{ fontSize: "1.1rem" }}>⚠️</span>
                  <span>{error}</span>
                </div>
              )}

              {/* Gabung Kelas Section */}
              <div style={{ marginTop: "24px", textAlign: "center", borderTop: "1px solid var(--border-color)", paddingTop: "20px" }}>
                <p style={{ fontSize: "0.82rem", color: "var(--text-secondary)", marginBottom: "10px", fontWeight: "600" }}>
                  Diminta guru mendaftar mandiri?
                </p>
                <button 
                  onClick={() => setJoinModalOpen(true)}
                  className="btn btn-secondary btn-join-class" 
                  style={{ 
                    width: "100%",
                    padding: "10px 16px", 
                    fontSize: "0.85rem", 
                    fontWeight: "700",
                    borderRadius: "var(--radius-sm)", 
                    border: "1px solid var(--border-color)",
                    backgroundColor: "var(--bg-secondary)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "8px",
                    cursor: "pointer",
                    transition: "var(--transition)"
                  }}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
                  Gabung Kelas via Kode
                </button>
              </div>
              
              {/* Secondary Info WhatsApp */}
              <div style={{ marginTop: "14px", textAlign: "center" }}>
                <a 
                  href="https://wa.me/6285157544004"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ 
                    fontSize: "0.78rem", 
                    color: "var(--text-secondary)", 
                    fontWeight: "600", 
                    display: "inline-flex", 
                    alignItems: "center", 
                    justifyContent: "center",
                    gap: "6px", 
                    textDecoration: "none",
                    padding: "6px 10px",
                    borderRadius: "var(--radius-sm)"
                  }}
                >
                  <span style={{ color: "#16a34a" }}>💬</span>
                  <span>Ingin pakai CekNilai di sekolah Anda? <strong style={{ color: "var(--primary)" }}>Hubungi Admin →</strong></span>
                </a>
              </div>
            </div>
            )}
          </div>

        </div>
        )}

        {/* Search Results */}
        {results && results.length > 0 && (
          <div id="search-results" style={{ width: "100%", maxWidth: "900px" }} className="animate-fade-in">
            
            {/* Banner Notifikasi Push Web PWA */}
            <PushNotificationManager
              nisn={results[0]?.siswa?.nisn || nisn.trim()}
              studentName={hideStudentPrivacy ? maskStudentName(results[0]?.siswa?.nama) : (results[0]?.siswa?.nama || "")}
              tanggalLahir={loginMode === "dob" ? tanggalLahir : null}
              pin={(loginMode === "pin" ? quickPin.trim() : pinInput.trim()) || null}
              loginMode={loginMode}
              forceShow={showPushBanner}
              onForceShowHandled={() => setShowPushBanner(false)}
              onStatusChange={setPushStatus}
            />

            {/* Header pencarian */}
            <div className="no-print" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px", flexWrap: "wrap", gap: "10px" }}>
              <h3 style={{ fontSize: "clamp(1.15rem, 3vw, 1.45rem)", fontWeight: "800", display: "flex", alignItems: "center", gap: "8px", margin: 0 }}>
                <span>
                  {results.length === 1
                    ? "📊 Rapor Nilai Siswa"
                    : activeClassId !== null
                    ? "📊 Detail Nilai Kelas"
                    : "📊 Daftar Nilai Kelas"}
                </span>
              </h3>
              <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                {(pushStatus.supported || pushStatus.isIosNeedsPwa) && (
                  <button
                    type="button"
                    onClick={() => setShowPushBanner(true)}
                    className="btn btn-secondary"
                    title={
                      pushStatus.isIosNeedsPwa
                        ? "Lihat panduan notifikasi iPhone/iPad"
                        : pushStatus.subscribed
                          ? "Notifikasi nilai harian pukul 07.00 aktif — klik untuk kelola"
                          : "Aktifkan notifikasi nilai harian pukul 07.00"
                    }
                    style={{
                      padding: "6px 10px",
                      fontSize: "0.76rem",
                      fontWeight: "700",
                      borderColor: pushStatus.subscribed
                        ? "var(--success, #10b981)"
                        : "var(--border-color)",
                      color: pushStatus.subscribed
                        ? "var(--success, #10b981)"
                        : "var(--text-primary)",
                    }}
                  >
                    {pushStatus.subscribed ? "🔔 Notif 07.00" : "🔕 Notif"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setHideStudentPrivacy((prev) => !prev)}
                  className="btn btn-secondary"
                  aria-pressed={hideStudentPrivacy}
                  title={hideStudentPrivacy ? "Tampilkan kembali nama, NISN, nilai & status di layar" : "Samarkan nama, NISN, nilai & status jika berada di tempat umum"}
                  style={{
                    padding: "6px 10px",
                    fontSize: "0.76rem",
                    fontWeight: "700",
                    borderColor: hideStudentPrivacy ? "var(--primary)" : "var(--border-color)",
                    color: hideStudentPrivacy ? "var(--primary)" : "var(--text-secondary)",
                  }}
                >
                  {hideStudentPrivacy ? "🙈 Disamarkan" : "👁️ Samarkan"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSetupError("");
                    setSetupCurrentPin("");
                    setSetupNewPin("");
                    setSetupAnswer("");
                    if (pinSecurityQuestion) setSetupQuestion(pinSecurityQuestion);
                    setPinModalOpen(true);
                  }}
                  className="btn btn-secondary"
                  style={{
                    padding: "6px 10px",
                    fontSize: "0.76rem",
                    fontWeight: "700",
                    borderColor: hasPin ? "var(--success, #10b981)" : "var(--border-color)",
                    color: hasPin ? "var(--success, #10b981)" : "var(--text-primary)"
                  }}
                >
                  {hasPin ? "🔐 PIN Aktif" : "🔓 Pasang PIN"}
                </button>
                {activeClassId === null && (
                  <span
                    className="badge badge-primary"
                    style={{
                      fontSize: "0.82rem",
                      padding: "4px 10px 4px 6px",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "7px",
                    }}
                  >
                    <UserAvatar
                      src={studentProfile?.fotoUrl ?? results[0]?.siswa?.fotoUrl}
                      name={results[0].siswa.nama}
                      size={24}
                      masked={hideStudentPrivacy}
                    />
                    <span>{hideStudentPrivacy ? maskStudentName(results[0].siswa.nama) : results[0].siswa.nama}</span>
                  </span>
                )}
                {results.some((r) => !r.archived && r.skema?.allowStudentPhotoUpload === true) && (() => {
                  const uploadPerm = canStudentUpdatePhoto({
                    profile: studentProfile,
                    allowStudentUpload: true,
                  });
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        if (!uploadPerm.allowed) {
                          alertAsync(uploadPerm.message || "Unggah foto tidak tersedia saat ini.");
                          return;
                        }
                        setStudentPhotoCropOpen(true);
                      }}
                      className="btn btn-secondary"
                      title={
                        uploadPerm.allowed
                          ? "Unggah atau ubah foto profil Anda"
                          : uploadPerm.message
                      }
                      style={{
                        padding: "6px 10px",
                        fontSize: "0.76rem",
                        fontWeight: "700",
                        opacity: uploadPerm.allowed ? 1 : 0.72,
                      }}
                    >
                      {studentProfile?.fotoLocked ? "🔒 Foto Resmi" : "📷 Foto Profil"}
                    </button>
                  );
                })()}
                <button
                  type="button"
                  onClick={() => {
                    setResults(null);
                    setStudentProfile(null);
                    setStudentPhotoCropOpen(false);
                    setActiveClassId(null);
                    setHideStudentPrivacy(false);
                    setPinRequired(false);
                    setPinInput("");
                    setQuickPin("");
                    setPendingNotifKelasId("");
                    setFromNotifBanner(false);
                    setShowPushBanner(false);
                    setError("");
                  }}
                  className="btn btn-secondary"
                  style={{ padding: "6px 10px", fontSize: "0.76rem", fontWeight: "700" }}
                >
                  ↩ Ganti Siswa
                </button>
              </div>
            </div>

            {results.every((r) => r.requiresPhotoUpload === true) ? (
              <div
                className="glass-card animate-fade-in"
                style={{
                  padding: "28px 22px",
                  borderTop: "4px solid var(--primary)",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  textAlign: "center",
                  gap: "14px",
                }}
              >
                <UserAvatar
                  src={studentProfile?.fotoUrl ?? results[0]?.siswa?.fotoUrl}
                  name={results[0]?.siswa?.nama || ""}
                  size={88}
                  rounded="md"
                  masked={hideStudentPrivacy}
                  border="2px solid var(--primary)"
                />
                <div style={{ maxWidth: "540px" }}>
                  <span
                    style={{
                      display: "inline-block",
                      fontSize: "0.72rem",
                      fontWeight: "800",
                      padding: "4px 10px",
                      borderRadius: "999px",
                      backgroundColor: "rgba(245, 158, 11, 0.14)",
                      color: "#b45309",
                      border: "1px solid rgba(245, 158, 11, 0.35)",
                      marginBottom: "8px",
                    }}
                  >
                    🔐 Unggah Foto Profil Diperlukan
                  </span>
                  <h4 style={{ margin: "0 0 6px 0", fontSize: "1.25rem", fontWeight: "800", color: "var(--text-primary)" }}>
                    Lengkapi Pas Foto Formal untuk Melihat Nilai
                  </h4>
                  <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--text-secondary)", lineHeight: 1.55 }}>
                    Guru kelas ({results.map((r) => `${r.mataPelajaran} — ${r.namaKelas}`).slice(0, 3).join(", ")}
                    {results.length > 3 ? `, +${results.length - 3} kelas lainnya` : ""}) mewajibkan siswa mengunggah pas foto formal sebelum nilai rapor dapat dibuka.
                  </p>
                </div>

                <div
                  style={{
                    maxWidth: "520px",
                    width: "100%",
                    padding: "12px 14px",
                    borderRadius: "10px",
                    backgroundColor: "var(--bg-secondary)",
                    border: "1px solid var(--border-color)",
                    textAlign: "left",
                    fontSize: "0.78rem",
                    color: "var(--text-secondary)",
                    lineHeight: 1.5,
                  }}
                >
                  <div style={{ fontWeight: "800", color: "var(--text-primary)", marginBottom: "4px" }}>
                    📋 Ketentuan Foto Formal:
                  </div>
                  <ul style={{ margin: 0, paddingLeft: "18px" }}>
                    <li>Tepat 1 wajah manusia jelas menghadap kamera, sopan, dan tanpa masker/kacamata hitam.</li>
                    <li>Anda dapat langsung mengambil foto via kamera dan mengganti warna latar belakang (merah/biru/putih) secara otomatis.</li>
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => setStudentPhotoCropOpen(true)}
                  className="btn btn-primary"
                  style={{
                    padding: "11px 22px",
                    fontSize: "0.9rem",
                    fontWeight: "800",
                    boxShadow: "0 6px 18px var(--primary-glow)",
                  }}
                >
                  📸 Unggah / Ambil Foto Formal Sekarang
                </button>
              </div>
            ) : (
              <>
                {results.some((r) => r.requiresPhotoUpload === true) && (
                  <div
                    className="glass-card no-print animate-fade-in"
                    style={{
                      marginBottom: "14px",
                      padding: "12px 16px",
                      borderLeft: "4px solid #d97706",
                      backgroundColor: "rgba(245, 158, 11, 0.08)",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "12px",
                      flexWrap: "wrap",
                    }}
                  >
                    <div style={{ fontSize: "0.82rem", color: "var(--text-primary)", lineHeight: 1.45, flex: "1 1 260px" }}>
                      <strong>🔐 Beberapa kelas mewajibkan foto profil formal</strong> sebelum nilai dapat dibuka (
                      {results
                        .filter((r) => r.requiresPhotoUpload === true)
                        .map((r) => r.namaKelas)
                        .slice(0, 3)
                        .join(", ")}
                      ).
                    </div>
                    <button
                      type="button"
                      onClick={() => setStudentPhotoCropOpen(true)}
                      className="btn btn-primary"
                      style={{ padding: "7px 14px", fontSize: "0.8rem", fontWeight: "700" }}
                    >
                      📸 Unggah Foto Sekarang
                    </button>
                  </div>
                )}
             {activeClassId === null ? (
              /* CARD GRID VIEW */
              <>
                {/* Filter Bar (adaptif: tampil penuh jika kelas > 2, ringkas di ponsel) */}
                {results.length > 2 && (
                  <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: "12px", padding: "14px 16px", marginBottom: "16px" }}>
                    <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                      <input
                        type="text"
                        placeholder="🔍 Cari nama kelas atau mapel..."
                        className="form-input"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        style={{ padding: "8px 12px", fontSize: "0.85rem", flex: 1, minWidth: 0 }}
                      />
                      <button
                        type="button"
                        onClick={() => setShowMobileFilters((prev) => !prev)}
                        className="btn btn-secondary portal-filter-toggle-btn"
                        aria-expanded={showMobileFilters}
                        style={{ padding: "8px 12px", fontSize: "0.78rem", fontWeight: "700", whiteSpace: "nowrap" }}
                      >
                        ⚙️ {showMobileFilters ? "Tutup ▲" : "Filter ▼"}
                      </button>
                    </div>
                    
                    <div className={`portal-filter-dropdowns ${showMobileFilters ? "is-open" : ""}`}>
                      <div style={{ display: "flex", flexDirection: "column", gap: "4px", minWidth: 0 }}>
                        <label style={{ fontSize: "0.72rem", fontWeight: "700", color: "var(--text-secondary)" }}>Tahun Pelajaran</label>
                        <select
                          className="form-input"
                          value={selectedTahunAjaran}
                          onChange={(e) => setSelectedTahunAjaran(e.target.value)}
                          style={{ padding: "7px 10px", fontSize: "0.82rem", borderRadius: "var(--radius-sm)", width: "100%", minWidth: 0 }}
                        >
                          {tahunAjaranOptions.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                        </select>
                      </div>

                      <div style={{ display: "flex", flexDirection: "column", gap: "4px", minWidth: 0 }}>
                        <label style={{ fontSize: "0.72rem", fontWeight: "700", color: "var(--text-secondary)" }}>Semester</label>
                        <select
                          className="form-input"
                          value={selectedSemester}
                          onChange={(e) => setSelectedSemester(e.target.value)}
                          style={{ padding: "7px 10px", fontSize: "0.82rem", borderRadius: "var(--radius-sm)", width: "100%", minWidth: 0 }}
                        >
                          {semesterOptions.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                        </select>
                      </div>

                      <div style={{ display: "flex", flexDirection: "column", gap: "4px", minWidth: 0 }}>
                        <label style={{ fontSize: "0.72rem", fontWeight: "700", color: "var(--text-secondary)" }}>Mata Pelajaran</label>
                        <select
                          className="form-input"
                          value={selectedMataPelajaran}
                          onChange={(e) => setSelectedMataPelajaran(e.target.value)}
                          style={{ padding: "7px 10px", fontSize: "0.82rem", borderRadius: "var(--radius-sm)", width: "100%", minWidth: 0 }}
                        >
                          {mataPelajaranOptions.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                        </select>
                      </div>

                      <div style={{ display: "flex", flexDirection: "column", gap: "4px", minWidth: 0 }}>
                        <label style={{ fontSize: "0.72rem", fontWeight: "700", color: "var(--text-secondary)" }}>Tingkatan</label>
                        <select
                          className="form-input"
                          value={selectedTingkatan}
                          onChange={(e) => setSelectedTingkatan(e.target.value)}
                          style={{ padding: "7px 10px", fontSize: "0.82rem", borderRadius: "var(--radius-sm)", width: "100%", minWidth: 0 }}
                        >
                          {tingkatanOptions.map(opt => <option key={opt} value={opt}>{opt === "Semua" ? "Semua" : `Kelas ${opt}`}</option>)}
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                {(() => {
                  const activeResults = filteredResults.filter(r => !r.archived);
                  const archivedResults = filteredResults.filter(r => r.archived);

                  const renderClassCard = (res, index, isArchived = false) => {
                    const gradients = isArchived ? [
                      "linear-gradient(135deg, #64748b, #475569)",
                      "linear-gradient(135deg, #6b7280, #4b5563)",
                      "linear-gradient(135deg, #78716c, #57534e)",
                    ] : [
                      "linear-gradient(135deg, #3b82f6, #1d4ed8)",
                      "linear-gradient(135deg, #10b981, #047857)",
                      "linear-gradient(135deg, #8b5cf6, #5b21b6)",
                      "linear-gradient(135deg, #f59e0b, #b45309)",
                      "linear-gradient(135deg, #ec4899, #be185d)",
                    ];
                    const cardGradient = gradients[index % gradients.length];
                    const isTopPred =
                      res.predikat === (res.skema?.statusA || "A") ||
                      res.predikat === (res.skema?.statusB || "B") ||
                      res.predikat === "A" ||
                      res.predikat === "B";
                    const isMidPred = res.predikat === (res.skema?.statusC || "C") || res.predikat === "C";
                    
                    const isGated = res.requiresPhotoUpload === true;
                    return (
                      <div
                        key={res.kelasId}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            if (isGated) {
                              setStudentPhotoCropOpen(true);
                            } else {
                              setActiveClassId(res.kelasId);
                              setSimulationScores({});
                            }
                          }
                        }}
                        className="glass-card animate-fade-in portal-class-card"
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          padding: 0,
                          overflow: "hidden",
                          border: "1px solid var(--border-color)",
                          cursor: "pointer",
                          transition: "all 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
                          opacity: isArchived ? 0.85 : 1,
                        }}
                        onClick={() => {
                          if (isGated) {
                            setStudentPhotoCropOpen(true);
                          } else {
                            setActiveClassId(res.kelasId);
                            setSimulationScores({});
                          }
                        }}
                      >
                        {/* Accent Header */}
                        <div style={{ background: cardGradient, padding: "12px 16px", color: "#ffffff", position: "relative" }}>
                          <h4 style={{ fontSize: "1.35rem", fontWeight: "800", margin: 0, color: "#ffffff", paddingRight: "80px" }}>{res.namaKelas}</h4>
                          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginTop: "6px" }}>
                            {res.tingkatan && (
                              <span style={{ fontSize: "0.7rem", padding: "2px 8px", borderRadius: "4px", backgroundColor: "rgba(255,255,255,0.25)", color: "#ffffff", fontWeight: "700" }}>
                                🎓 Kelas {res.tingkatan}
                              </span>
                            )}
                            <span style={{ fontSize: "0.7rem", padding: "2px 8px", borderRadius: "4px", backgroundColor: "rgba(255,255,255,0.2)", color: "#ffffff", fontWeight: "600" }}>
                              📚 TA: {res.tahunAjaran}
                            </span>
                            <span style={{ fontSize: "0.7rem", padding: "2px 8px", borderRadius: "4px", backgroundColor: "rgba(255,255,255,0.2)", color: "#ffffff", fontWeight: "600" }}>
                              ⏱️ Sem. {res.semester || "Ganjil"}
                            </span>
                            <span style={{ fontSize: "0.7rem", padding: "2px 8px", borderRadius: "4px", backgroundColor: "rgba(255,255,255,0.15)", color: "#ffffff", fontWeight: "600" }}>
                              💻 {res.mataPelajaran || "Informatika"}
                            </span>
                          </div>
                          {res.archived ? (
                            <span className="badge" style={{ position: "absolute", top: "16px", right: "16px", backgroundColor: "rgba(0,0,0,0.3)", color: "#ffffff", fontSize: "0.65rem", fontWeight: "700", border: "1px solid rgba(255,255,255,0.2)" }}>ARSIP</span>
                          ) : (
                            <span className="badge" style={{ position: "absolute", top: "16px", right: "16px", backgroundColor: "var(--success)", color: "#fff", fontSize: "0.65rem", fontWeight: "800", padding: "4px 8px", boxShadow: "0 2px 10px rgba(16, 185, 129, 0.5)", border: "1px solid rgba(255,255,255,0.2)" }}>🟢 AKTIF</span>
                          )}
                        </div>

                        {/* Content */}
                        <div style={{ padding: "12px 16px", display: "flex", flexDirection: "column", gap: "14px", flex: 1 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "9px", minWidth: 0 }}>
                              <UserAvatar src={res.guruFotoUrl} name={res.guruNama} size={30} />
                              <div style={{ minWidth: 0 }}>
                                <span style={{ fontSize: "0.72rem", color: "var(--text-muted)", fontWeight: "700", textTransform: "uppercase", display: "block" }}>Guru Pengampu</span>
                                <p style={{ fontSize: "0.88rem", fontWeight: "700", color: "var(--text-primary)", margin: "1px 0 0 0", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{res.guruNama}</p>
                              </div>
                            </div>
                            
                            {/* Predikat Circle */}
                            {res.isNilaiAkhirGenerated && (
                              <div
                                style={{
                                  width: "42px",
                                  height: "42px",
                                  borderRadius: "50%",
                                  backgroundColor: hideStudentPrivacy
                                    ? "var(--bg-secondary)"
                                    : isTopPred
                                    ? "var(--success-glow)"
                                    : isMidPred
                                    ? "var(--warning-glow)"
                                    : "var(--danger-glow)",
                                  border: `1.5px solid ${
                                    hideStudentPrivacy
                                      ? "var(--border-color)"
                                      : isTopPred
                                      ? "var(--success)"
                                      : isMidPred
                                      ? "var(--warning)"
                                      : "var(--danger)"
                                  }`,
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  fontSize: "1.1rem",
                                  fontWeight: "800",
                                  color: hideStudentPrivacy
                                    ? "var(--text-muted)"
                                    : isTopPred
                                    ? "var(--success)"
                                    : isMidPred
                                    ? "var(--warning)"
                                    : "var(--danger)"
                                }}
                              >
                                {hideStudentPrivacy ? "•" : res.predikat}
                              </div>
                            )}
                          </div>

                          {isGated ? (
                            <div
                              style={{
                                borderTop: "1px dashed var(--border-color)",
                                paddingTop: "12px",
                                display: "flex",
                                flexDirection: "column",
                                gap: "6px",
                              }}
                            >
                              <span
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "6px",
                                  width: "max-content",
                                  padding: "4px 10px",
                                  borderRadius: "8px",
                                  backgroundColor: "rgba(245, 158, 11, 0.14)",
                                  border: "1px solid rgba(245, 158, 11, 0.35)",
                                  color: "#b45309",
                                  fontSize: "0.78rem",
                                  fontWeight: "800",
                                }}
                              >
                                🔒 Wajib Foto Profil Formal
                              </span>
                              <p style={{ margin: 0, fontSize: "0.75rem", color: "var(--text-secondary)", lineHeight: 1.4 }}>
                                Unggah pas foto formal terlebih dahulu untuk membuka nilai kelas ini.
                              </p>
                            </div>
                          ) : (
                            <>
                              <div style={{ borderTop: "1px dashed var(--border-color)", paddingTop: "12px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                <div>
                                  <span style={{ fontSize: "0.72rem", color: "var(--text-muted)", fontWeight: "700", textTransform: "uppercase" }}>Nilai Akhir</span>
                                  {res.isNilaiAkhirGenerated ? (
                                    <p style={{ fontSize: "1.5rem", fontWeight: "800", color: hideStudentPrivacy ? "var(--text-muted)" : "var(--primary)", margin: 0 }}>
                                      {hideStudentPrivacy ? "••" : formatScore(res.nilaiAkhir)}
                                    </p>
                                  ) : (
                                    <p style={{ fontSize: "1rem", fontWeight: "700", color: "var(--text-muted)", margin: 0 }}>🔒 Menunggu</p>
                                  )}
                                </div>
                                
                                {res.isNilaiAkhirGenerated ? (
                                  hideStudentPrivacy ? (
                                    <span
                                      className="badge"
                                      style={{
                                        fontSize: "0.72rem",
                                        padding: "5px 10px",
                                        borderRadius: "6px",
                                        backgroundColor: "var(--bg-tertiary)",
                                        color: "var(--text-muted)",
                                        border: "1px solid var(--border-color)",
                                      }}
                                    >
                                      TERSEMBUNYI
                                    </span>
                                  ) : (
                                    <span
                                      className={`badge ${res.statusKelulusan === "LULUS" ? "badge-success" : "badge-danger"}`}
                                      style={{ fontSize: "0.72rem", padding: "5px 10px", borderRadius: "6px" }}
                                    >
                                      {res.statusKelulusan}
                                    </span>
                                  )
                                ) : null}
                              </div>

                              {/* Progress (hanya ditampilkan jika nilai akhir sudah dipublikasi) */}
                              {res.isNilaiAkhirGenerated && (
                                <div style={{ width: "100%", height: "6px", backgroundColor: "var(--bg-tertiary)", borderRadius: "99px", overflow: "hidden", marginTop: "4px" }}>
                                  <div
                                    style={{
                                      width: hideStudentPrivacy ? "100%" : `${Math.min(res.nilaiAkhir, 100)}%`,
                                      height: "100%",
                                      backgroundColor: hideStudentPrivacy
                                        ? "var(--border-color)"
                                        : res.nilaiAkhir >= res.kkm
                                        ? "var(--success)"
                                        : "var(--danger)",
                                      borderRadius: "99px",
                                    }}
                                  ></div>
                                </div>
                              )}

                              {/* Progress Komponen Terisi */}
                              {res.totalAspekCount > 0 && (
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "0.72rem", color: "var(--text-muted)", marginTop: "4px" }}>
                                  <span>Progres Komponen Terisi:</span>
                                  <span style={{ fontWeight: "700", color: res.jumlahAspekTerisi === res.totalAspekCount ? "var(--success)" : "var(--text-secondary)" }}>
                                    {res.jumlahAspekTerisi} / {res.totalAspekCount} ({res.totalBobotTerisi}% Bobot)
                                  </span>
                                </div>
                              )}
                            </>
                          )}
                        </div>

                        {/* Card Action Link */}
                        <div 
                          style={{ 
                            borderTop: "1px solid var(--border-color)", 
                            padding: "12px 16px", 
                            backgroundColor: "var(--bg-secondary)", 
                            display: "flex", 
                            justifyContent: "space-between", 
                            alignItems: "center" 
                          }}
                        >
                          <span style={{ fontSize: "0.82rem", fontWeight: "700", color: isGated ? "#b45309" : "var(--primary)" }}>
                            {isGated ? "📸 Unggah Foto untuk Buka Nilai" : "Buka Rincian Nilai"}
                          </span>
                          <span style={{ fontSize: "0.95rem", color: isGated ? "#b45309" : "var(--primary)" }}>
                            {isGated ? "🔒" : "➔"}
                          </span>
                        </div>
                      </div>
                    );
                  };

                  if (filteredResults.length === 0) {
                    return (
                      <div style={{ padding: "60px 20px", textAlign: "center", backgroundColor: "var(--bg-secondary)", borderRadius: "var(--radius-md)", border: "1px dashed var(--border-color)" }}>
                        <h3 style={{ fontSize: "1.25rem", color: "var(--text-secondary)", marginBottom: "8px" }}>Pencarian Tidak Ditemukan</h3>
                        <p style={{ color: "var(--text-muted)", fontSize: "0.9rem", marginBottom: "16px" }}>Tidak ada kelas yang cocok dengan filter pencarian Anda.</p>
                        <button
                          type="button"
                          onClick={handleResetFilters}
                          className="btn btn-secondary"
                          style={{ fontSize: "0.85rem", fontWeight: "700", padding: "8px 16px" }}
                        >
                          🔄 Reset Semua Filter
                        </button>
                      </div>
                    );
                  }

                  return (
                    <>
                      {/* Kelas Aktif */}
                      {activeResults.length > 0 && (
                        <div style={{ marginTop: "10px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "16px" }}>
                            <span style={{ fontSize: "1.05rem", fontWeight: "800", color: "var(--text-primary)" }}>🟢 Kelas Aktif</span>
                            <span style={{ fontSize: "0.72rem", fontWeight: "700", padding: "3px 10px", borderRadius: "99px", backgroundColor: "rgba(16,185,129,0.12)", color: "var(--success)", border: "1px solid rgba(16,185,129,0.25)" }}>{activeResults.length}</span>
                          </div>
                          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: "12px" }}>
                            {activeResults.map((res, index) => renderClassCard(res, index, false))}
                          </div>
                        </div>
                      )}

                      {/* Kelas Arsip */}
                      {archivedResults.length > 0 && (
                        <div style={{ marginTop: activeResults.length > 0 ? "36px" : "10px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "16px", paddingTop: activeResults.length > 0 ? "20px" : "0", borderTop: activeResults.length > 0 ? "1px dashed var(--border-color)" : "none" }}>
                            <span style={{ fontSize: "1.05rem", fontWeight: "800", color: "var(--text-secondary)" }}>📦 Kelas Arsip</span>
                            <span style={{ fontSize: "0.72rem", fontWeight: "700", padding: "3px 10px", borderRadius: "99px", backgroundColor: "var(--bg-tertiary)", color: "var(--text-muted)", border: "1px solid var(--border-color)" }}>{archivedResults.length}</span>
                          </div>
                          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: "12px" }}>
                            {archivedResults.map((res, index) => renderClassCard(res, index, true))}
                          </div>
                        </div>
                      )}
                    </>
                  );
                })()}
              </>
            ) : (
              /* DETAIL CLASS VIEW WITH BACK BUTTON */
              <div>
                {results.map((res) => {
                  if (res.kelasId !== activeClassId) return null;

                  if (res.requiresPhotoUpload === true) {
                    return (
                      <div key={res.kelasId} className="glass-card animate-fade-in" style={{ padding: "24px 20px", borderTop: "4px solid #d97706", textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: "12px" }}>
                        <UserAvatar
                          src={studentProfile?.fotoUrl ?? res.siswa?.fotoUrl}
                          name={res.siswa?.nama || ""}
                          size={76}
                          rounded="md"
                          masked={hideStudentPrivacy}
                        />
                        <div>
                          <div style={{ fontSize: "0.74rem", fontWeight: "800", color: "#b45309", textTransform: "uppercase" }}>
                            {res.mataPelajaran} • {res.namaKelas}
                          </div>
                          <h4 style={{ margin: "4px 0 6px 0", fontSize: "1.15rem", fontWeight: "800", color: "var(--text-primary)" }}>
                            🔐 Wajib Unggah Foto Formal Terlebih Dahulu
                          </h4>
                          <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--text-secondary)", maxWidth: "460px" }}>
                            Guru kelas mewajibkan siswa memiliki pas foto profil formal sebelum nilai kelas ini dapat dibuka.
                          </p>
                        </div>
                        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", justifyContent: "center", marginTop: "4px" }}>
                          {results.length > 1 && (
                            <button
                              type="button"
                              onClick={() => { setActiveClassId(null); setSimulationScores({}); }}
                              className="btn btn-secondary"
                              style={{ padding: "8px 14px", fontSize: "0.82rem" }}
                            >
                              ⬅️ Daftar Kelas
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setStudentPhotoCropOpen(true)}
                            className="btn btn-primary"
                            style={{ padding: "9px 18px", fontSize: "0.85rem", fontWeight: "800" }}
                          >
                            📸 Unggah / Ambil Foto Sekarang
                          </button>
                        </div>
                      </div>
                    );
                  }

                  const notesCount = (res.detailNilai || []).reduce((acc, col) => {
                    let count = col.catatan ? 1 : 0;
                    if (col.isGroup && col.subDetail) {
                      count += col.subDetail.filter(s => s.catatan).length;
                    }
                    return acc + count;
                  }, 0);

                  const isFinalTuntas = res.isNilaiAkhirGenerated && Number(res.nilaiAkhir) >= Number(res.kkm);
                  const getPredikatColor = (pred) => {
                    if (pred === (res.skema?.statusA || "A") || pred === (res.skema?.statusB || "B") || pred === "A" || pred === "B") {
                      return { color: "var(--success)", bg: "rgba(16, 185, 129, 0.1)", border: "rgba(16, 185, 129, 0.35)" };
                    }
                    if (pred === (res.skema?.statusC || "C") || pred === "C") {
                      return { color: "var(--warning, #d97706)", bg: "rgba(245, 158, 11, 0.1)", border: "rgba(245, 158, 11, 0.35)" };
                    }
                    return { color: "var(--danger)", bg: "rgba(239, 68, 68, 0.1)", border: "rgba(239, 68, 68, 0.35)" };
                  };

                  const getScoreTone = (val, isMayoritasSudah) => {
                    if (isMayoritasSudah) return { color: "var(--warning, #d97706)", label: "Perlu dilengkapi" };
                    if (val === null || val === "" || val === "-") return { color: "var(--text-muted)", label: null };
                    if (val === "Tuntas" || (typeof val === "number" && val >= res.kkm)) return { color: "var(--success)", label: "Tuntas" };
                    if (val === "Belum Tuntas" || (typeof val === "number" && val < res.kkm)) return { color: "var(--danger)", label: "< KKM" };
                    return { color: "var(--text-primary)", label: null };
                  };

                  const predStyle = getPredikatColor(res.predikat);
                  const hasBelowKkmInRes = (res.detailNilai || []).some((col) => {
                    if (col.isPresensi || col.isTersembunyi) return false;
                    if (col.isGroup && col.subDetail?.length > 0) {
                      return col.subDetail.some(
                        (sub) => typeof sub.nilaiAsli === "number" && sub.nilaiAsli < res.kkm
                      );
                    }
                    return typeof col.nilaiAsli === "number" && col.nilaiAsli < res.kkm;
                  });
                  const showSimBtn =
                    !res.isLengkap ||
                    res.jumlahAspekTerisi < res.totalAspekCount ||
                    hasBelowKkmInRes;

                  return (
                    <Fragment key={res.kelasId}>
                      {/* Class Switcher Bar (hanya tampil jika siswa punya > 1 kelas) */}
                      {results.length > 1 && (
                        <div
                          className="no-print animate-fade-in"
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "8px",
                            flexWrap: "wrap",
                            marginBottom: "12px",
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => { setActiveClassId(null); setSimulationScores({}); setIsSimulatorOpen(false); }}
                            className="btn btn-secondary"
                            style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "7px 12px", fontSize: "0.8rem", borderRadius: "var(--radius-sm)" }}
                          >
                            ⬅️ Daftar Kelas
                          </button>
                          <select
                            aria-label="Pindah cepat kelas atau mata pelajaran"
                            value={activeClassId || ""}
                            onChange={(e) => {
                              setActiveClassId(e.target.value);
                              setSimulationScores({});
                              setIsSimulatorOpen(false);
                            }}
                            className="form-input"
                            style={{
                              width: "auto",
                              flex: "1 1 180px",
                              maxWidth: "300px",
                              padding: "7px 10px",
                              fontSize: "0.82rem",
                              fontWeight: "700",
                              borderRadius: "var(--radius-sm)",
                            }}
                          >
                            {results.map((item) => (
                              <option key={item.kelasId} value={item.kelasId}>
                                {item.mataPelajaran || "Mapel"} — {item.namaKelas}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div id={`rapor-card-${res.kelasId}`} className="glass-card animate-fade-in" style={{ borderTop: "4px solid var(--primary)", position: "relative" }}>
                        <div className="no-print">
                          {/* ZONA 1: Academic Identity Header */}
                          <div style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "flex-start",
                            flexWrap: "wrap",
                            gap: "14px",
                            paddingBottom: "16px",
                            marginBottom: "16px",
                            borderBottom: "1px solid var(--border-color)",
                          }}>
                            <div style={{ minWidth: "220px", flex: 1 }}>
                              <div style={{ fontSize: "0.75rem", fontWeight: "700", textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--primary)", marginBottom: "4px" }}>
                                {res.mataPelajaran || "Mata Pelajaran"} • Semester {res.semester || "Ganjil"} {res.tahunAjaran}
                              </div>
                              <h4 style={{ fontSize: "1.38rem", fontWeight: "800", margin: 0, color: "var(--text-primary)", lineHeight: 1.25 }}>
                                {res.namaKelas}
                              </h4>
                              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", color: "var(--text-secondary)", fontSize: "0.85rem", margin: "6px 0 0 0" }}>
                                <UserAvatar src={res.guruFotoUrl} name={res.guruNama} size={24} />
                                <span>
                                  Guru Pengampu: <strong style={{ color: "var(--text-primary)" }}>{res.guruNama}</strong>
                                  <span style={{ margin: "0 8px", opacity: 0.45 }}>|</span>
                                  KKM: <strong style={{ color: "var(--text-primary)" }}>{res.kkm}</strong>
                                </span>
                              </div>
                            </div>

                            <div className="portal-student-badge-box" style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "10px",
                              padding: "8px 12px",
                              borderRadius: "10px",
                              backgroundColor: "var(--bg-secondary)",
                              border: "1px solid var(--border-color)",
                            }}>
                              <UserAvatar
                                src={studentProfile?.fotoUrl ?? res.siswa.fotoUrl}
                                name={res.siswa.nama}
                                size={40}
                                rounded="md"
                                masked={hideStudentPrivacy}
                              />
                              <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: "2px" }}>
                                <span style={{ fontSize: "0.9rem", fontWeight: "800", color: "var(--text-primary)" }}>
                                  {hideStudentPrivacy ? maskStudentName(res.siswa.nama) : res.siswa.nama}
                                </span>
                                <span style={{ fontSize: "0.76rem", fontFamily: "monospace", color: "var(--text-secondary)", fontWeight: "600" }}>
                                  NISN: {hideStudentPrivacy && String(res.siswa.nisn || "").length > 4 ? `${"•".repeat(Math.max(4, String(res.siswa.nisn).length - 4))}${String(res.siswa.nisn).slice(-4)}` : res.siswa.nisn}
                                </span>
                                {!res.isLengkap && (
                                  <span style={{ fontSize: "0.7rem", fontWeight: "700", color: "#d97706", marginTop: "1px" }}>
                                    ⚠️ Bobot kelas {res.totalBobotTerisi ?? 0}% (belum 100%)
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Papan Pengumuman Kelas Singkat */}
                          {(() => {
                            const infoKelas = res.pengumumanKelas?.teks
                              ? res.pengumumanKelas
                              : (res.skema?.pengumumanKelas?.teks ? res.skema.pengumumanKelas : null);
                            if (!infoKelas) return null;
                            return (
                              <div
                                style={{
                                  marginBottom: "14px",
                                  padding: "10px 14px",
                                  borderRadius: "10px",
                                  backgroundColor: "rgba(59, 130, 246, 0.08)",
                                  border: "1px solid rgba(59, 130, 246, 0.28)",
                                  borderLeft: "4px solid var(--primary)",
                                  display: "flex",
                                  flexDirection: "column",
                                  gap: "4px",
                                }}
                              >
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                                  <span style={{ fontSize: "0.75rem", fontWeight: "800", color: "var(--primary)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                                    📢 Info dari Guru Kelas
                                  </span>
                                  {infoKelas.updatedAt && (
                                    <span style={{ fontSize: "0.68rem", color: "var(--text-muted)" }}>
                                      Diperbarui{" "}
                                      {new Date(infoKelas.updatedAt).toLocaleDateString("id-ID", {
                                        day: "numeric",
                                        month: "short",
                                        year: "numeric",
                                      })}
                                    </span>
                                  )}
                                </div>
                                <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--text-primary)", lineHeight: 1.5, whiteSpace: "pre-wrap" }}>
                                  {infoKelas.teks}
                                </p>
                              </div>
                            );
                          })()}

                          {/* ZONA 2: Unified Academic Summary Grid */}
                          <div className="portal-kpi-grid" style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
                            gap: "10px",
                            marginBottom: "14px",
                          }}>
                            {/* Tile 1: Nilai Akhir / Status Rilis */}
                            <div style={{
                              backgroundColor: "var(--bg-secondary)",
                              border: "1px solid var(--border-color)",
                              borderRadius: "10px",
                              padding: "14px 16px",
                              display: "flex",
                              flexDirection: "column",
                              justifyContent: "space-between",
                              gap: "6px",
                            }}>
                              <span style={{ fontSize: "0.72rem", fontWeight: "700", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--text-muted)" }}>
                                {res.isNilaiAkhirGenerated ? "Nilai Akhir Resmi" : "Status Nilai Akhir"}
                              </span>
                              {res.isNilaiAkhirGenerated ? (
                                <>
                                  <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                                    <span style={{ fontSize: "2rem", fontWeight: "800", color: hideStudentPrivacy ? "var(--text-muted)" : "var(--text-primary)", lineHeight: 1 }}>
                                      {hideStudentPrivacy ? "••" : formatScore(res.nilaiAkhir)}
                                    </span>
                                    <span style={{
                                      fontSize: "0.72rem",
                                      fontWeight: "700",
                                      padding: "2px 8px",
                                      borderRadius: "999px",
                                      backgroundColor: hideStudentPrivacy
                                        ? "var(--bg-tertiary)"
                                        : isFinalTuntas
                                        ? "rgba(16, 185, 129, 0.12)"
                                        : "rgba(239, 68, 68, 0.12)",
                                      color: hideStudentPrivacy
                                        ? "var(--text-muted)"
                                        : isFinalTuntas
                                        ? "#059669"
                                        : "#dc2626",
                                      border: `1px solid ${
                                        hideStudentPrivacy
                                          ? "var(--border-color)"
                                          : isFinalTuntas
                                          ? "rgba(16, 185, 129, 0.3)"
                                          : "rgba(239, 68, 68, 0.3)"
                                      }`,
                                    }}>
                                      {hideStudentPrivacy ? "Disamarkan" : isFinalTuntas ? "Tuntas KKM" : "Di Bawah KKM"}
                                    </span>
                                  </div>
                                  <div style={{ width: "100%", height: "5px", backgroundColor: "var(--border-color)", borderRadius: "99px", overflow: "hidden", marginTop: "2px" }}>
                                    <div style={{
                                      width: hideStudentPrivacy ? "100%" : `${Math.min(Number(res.nilaiAkhir) || 0, 100)}%`,
                                      height: "100%",
                                      backgroundColor: hideStudentPrivacy ? "var(--border-color)" : isFinalTuntas ? "var(--success)" : "var(--danger)",
                                      borderRadius: "99px",
                                    }} />
                                  </div>
                                </>
                              ) : (
                                <>
                                  <div style={{ fontSize: "0.95rem", fontWeight: "700", color: "#d97706" }}>
                                    🔒 Belum Dirilis Guru
                                  </div>
                                  <span style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>
                                    {res.jumlahAspekTerisi || 0} dari {res.totalAspekCount || res.detailNilai?.length || 0} komponen dinilai
                                  </span>
                                </>
                              )}
                            </div>

                            {/* Tile 2: Predikat (hanya jika Nilai Akhir dirilis) */}
                            {res.isNilaiAkhirGenerated && (
                              <div style={{
                                backgroundColor: "var(--bg-secondary)",
                                border: "1px solid var(--border-color)",
                                borderRadius: "10px",
                                padding: "14px 16px",
                                display: "flex",
                                flexDirection: "column",
                                justifyContent: "space-between",
                                gap: "6px",
                              }}>
                                <span style={{ fontSize: "0.72rem", fontWeight: "700", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--text-muted)" }}>
                                  Predikat Capaian
                                </span>
                                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                                  <span style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    minWidth: "42px",
                                    height: "42px",
                                    padding: "0 10px",
                                    borderRadius: "10px",
                                    fontSize: "1.4rem",
                                    fontWeight: "800",
                                    backgroundColor: hideStudentPrivacy ? "var(--bg-tertiary)" : predStyle.bg,
                                    color: hideStudentPrivacy ? "var(--text-muted)" : predStyle.color,
                                    border: `1.5px solid ${hideStudentPrivacy ? "var(--border-color)" : predStyle.border}`,
                                  }}>
                                    {hideStudentPrivacy ? "•" : res.predikat}
                                  </span>
                                  <span style={{ fontSize: "0.78rem", color: "var(--text-secondary)", lineHeight: 1.35 }}>
                                    Batas KKM kelas: <strong>{res.kkm}</strong>
                                  </span>
                                </div>
                              </div>
                            )}

                            {/* Tile 3: Kehadiran (jika ada presensi) */}
                            {res.rekapPresensi && res.rekapPresensi.totalPertemuan > 0 && (
                              <div
                                role="button"
                                tabIndex={0}
                                onClick={() => setIsPresensiOpen(true)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    setIsPresensiOpen(true);
                                  }
                                }}
                                title="Klik untuk melihat rincian tanggal dan materi per pertemuan"
                                style={{
                                  backgroundColor: "var(--bg-secondary)",
                                  border: "1px solid var(--border-color)",
                                  borderRadius: "10px",
                                  padding: "14px 16px",
                                  display: "flex",
                                  flexDirection: "column",
                                  justifyContent: "space-between",
                                  gap: "6px",
                                  cursor: "pointer",
                                  transition: "var(--transition)",
                                }}
                                onMouseEnter={(e) => { e.currentTarget.style.borderColor = "var(--primary)"; }}
                                onMouseLeave={(e) => { e.currentTarget.style.borderColor = "var(--border-color)"; }}
                              >
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "6px" }}>
                                  <span style={{ fontSize: "0.72rem", fontWeight: "700", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--text-muted)" }}>
                                    Kehadiran
                                  </span>
                                  <span style={{ fontSize: "0.74rem", fontWeight: "700", color: "var(--primary)" }}>
                                    Rincian →
                                  </span>
                                </div>
                                <div style={{ fontSize: "1.65rem", fontWeight: "800", color: hideStudentPrivacy ? "var(--text-muted)" : "var(--success)", lineHeight: 1.1 }}>
                                  {hideStudentPrivacy ? "••%" : `${res.rekapPresensi.persentase}%`}
                                </div>
                                <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", display: "flex", flexWrap: "wrap", gap: "6px" }}>
                                  <span>{hideStudentPrivacy ? "Rincian disamarkan" : `Hadir ${res.rekapPresensi.summary.H}/${res.rekapPresensi.totalPertemuan}`}</span>
                                  {!hideStudentPrivacy && (res.rekapPresensi.summary.I > 0 || res.rekapPresensi.summary.S > 0 || res.rekapPresensi.summary.D > 0 || res.rekapPresensi.summary.A > 0) && (
                                    <span style={{ color: "var(--text-muted)" }}>
                                      • {[
                                        res.rekapPresensi.summary.I > 0 ? `I:${res.rekapPresensi.summary.I}` : null,
                                        res.rekapPresensi.summary.S > 0 ? `S:${res.rekapPresensi.summary.S}` : null,
                                        res.rekapPresensi.summary.D > 0 ? `D:${res.rekapPresensi.summary.D}` : null,
                                        res.rekapPresensi.summary.A > 0 ? `A:${res.rekapPresensi.summary.A}` : null,
                                      ].filter(Boolean).join(" ")}
                                    </span>
                                  )}
                                </div>
                              </div>
                            )}

                            {/* Tile 4: Keaktifan Bintang (jika fitur aktif) */}
                            {res.skema?.enableBonusStars && (() => {
                              const starWeight = getBonusStarWeight(res.skema);
                              const addToFinal = res.skema?.bonusStarsAddToFinal !== false;
                              const bonusPoints = roundScore(res.bonusPoints !== undefined ? res.bonusPoints : (res.bonusStars || 0) * starWeight) ?? 0;
                              return (
                                <div style={{
                                  backgroundColor: "var(--bg-secondary)",
                                  border: "1px solid var(--border-color)",
                                  borderRadius: "10px",
                                  padding: "14px 16px",
                                  display: "flex",
                                  flexDirection: "column",
                                  justifyContent: "space-between",
                                  gap: "6px",
                                }}>
                                  <span style={{ fontSize: "0.72rem", fontWeight: "700", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--text-muted)" }}>
                                    Keaktifan Kelas
                                  </span>
                                  <div style={{ fontSize: "1.55rem", fontWeight: "800", color: hideStudentPrivacy ? "var(--text-muted)" : (res.bonusStars > 0 ? "#d97706" : "var(--text-muted)"), lineHeight: 1.1 }}>
                                    {hideStudentPrivacy
                                      ? "•• ⭐"
                                      : res.bonusStars > 0
                                      ? (addToFinal ? `+${bonusPoints} Poin` : `${res.bonusStars} ⭐`)
                                      : "0 ⭐"}
                                  </div>
                                  <span style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>
                                    {hideStudentPrivacy
                                      ? "Poin keaktifan disamarkan"
                                      : res.bonusStars > 0
                                      ? `${res.bonusStars} ⭐ (1⭐ = +${starWeight}) • ${addToFinal ? "Masuk Nilai Akhir" : "Apresiasi"}`
                                      : "Belum ada poin keaktifan"}
                                  </span>
                                </div>
                              );
                            })()}
                          </div>

                          {/* Strip Aksi Sekunder (diletakkan setelah ringkasan agar skor tetap prioritas utama di atas lipatan) */}
                          <div className="portal-detail-actions" style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "flex-end",
                            gap: "8px",
                            flexWrap: "wrap",
                            paddingBottom: "16px",
                            marginBottom: "16px",
                            borderBottom: "1px dashed var(--border-color)",
                          }}>
                            {showSimBtn && (
                              <button
                                type="button"
                                onClick={() => {
                                  const defaultTarget = Math.min(100, Math.max(50, Number(res.kkm) || 75));
                                  setSimTargetScore(defaultTarget);
                                  setSimMode("goal");
                                  setIsSimulatorOpen(true);
                                }}
                                className="compact-action-btn"
                                style={{ border: "1px solid rgba(59,130,246,0.3)", background: "rgba(59,130,246,0.08)", color: "var(--primary)" }}
                              >
                                🎯 Target &amp; Simulasi
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setParentLinkCopied(false);
                                setParentShareModal({
                                  kelasId: res.kelasId,
                                  namaKelas: res.namaKelas,
                                  mapel: res.mataPelajaran || "Mata Pelajaran",
                                  active: Boolean(res.parentShareActive),
                                  loading: false,
                                  token: "",
                                  passcode: "",
                                  error: "",
                                });
                              }}
                              className="compact-action-btn"
                              style={{ border: "1px solid rgba(139,92,246,0.3)", background: "rgba(139,92,246,0.08)", color: "#7c3aed" }}
                            >
                              👨‍👩‍👧 Pantau Ortu
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadImage(res.kelasId)}
                              disabled={isGenerating}
                              className="compact-action-btn"
                              style={{ border: "1px solid rgba(16,185,129,0.3)", background: "rgba(16,185,129,0.08)", color: "#059669", cursor: isGenerating ? "wait" : "pointer", opacity: isGenerating ? 0.6 : 1 }}
                            >
                              {isGenerating ? "⏳ Menyiapkan..." : "📸 Bagikan"}
                            </button>
                            <button
                              type="button"
                              onClick={handlePrintKHS}
                              className="compact-action-btn"
                              style={{ border: "1px solid rgba(245,158,11,0.3)", background: "rgba(245,158,11,0.08)", color: "#d97706" }}
                            >
                              🖨️ Cetak KHS
                            </button>
                          </div>

                          {/* ZONA 3: Detailed Grades Table */}
                          {(() => {
                            let tuntasComp = 0;
                            let belowKkmComp = 0;
                            let missingComp = 0;
                            let emptyComp = 0;
                            let totalComp = 0;
                            (res.detailNilai || []).forEach((col) => {
                              const itemsToCheck = col.isGroup && col.subDetail?.length > 0 ? col.subDetail : [col];
                              itemsToCheck.forEach((it) => {
                                totalComp++;
                                const v = it.nilaiAsli;
                                if (it.isMayoritasSudah) missingComp++;
                                else if (v === null || v === "" || v === "-") emptyComp++;
                                else if (v === "Tuntas" || (typeof v === "number" && v >= res.kkm)) tuntasComp++;
                                else if (v === "Belum Tuntas" || (typeof v === "number" && v < res.kkm)) belowKkmComp++;
                              });
                            });
                            return (
                              <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginBottom: "12px" }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                                  <h5 style={{ fontSize: "1rem", fontWeight: "700", margin: 0, fontFamily: "var(--font-heading)", color: "var(--text-primary)" }}>
                                    Rincian Komponen Nilai
                                  </h5>
                                  <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                                    {notesCount > 0 && !hideStudentPrivacy && (
                                      <span style={{
                                        fontSize: "0.72rem",
                                        fontWeight: "700",
                                        padding: "2px 8px",
                                        borderRadius: "999px",
                                        backgroundColor: "rgba(245, 158, 11, 0.12)",
                                        color: "#b45309",
                                        border: "1px solid rgba(245, 158, 11, 0.3)",
                                      }}>
                                        💬 {notesCount} catatan guru
                                      </span>
                                    )}
                                    <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", fontWeight: "600" }}>
                                      KKM: {res.kkm}
                                    </span>
                                  </div>
                                </div>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "6px", fontSize: "0.72rem" }}>
                                  <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                                    {hideStudentPrivacy ? (
                                      <span style={{ padding: "2px 8px", borderRadius: "999px", backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border-color)", color: "var(--text-muted)", fontWeight: "700" }}>
                                        🙈 {totalComp} Komponen Disamarkan
                                      </span>
                                    ) : (
                                      <>
                                        <span style={{ padding: "2px 8px", borderRadius: "999px", backgroundColor: "rgba(16, 185, 129, 0.1)", color: "#059669", fontWeight: "700" }}>
                                          ✅ {tuntasComp} Tuntas
                                        </span>
                                        {belowKkmComp > 0 && (
                                          <span style={{ padding: "2px 8px", borderRadius: "999px", backgroundColor: "rgba(239, 68, 68, 0.1)", color: "#dc2626", fontWeight: "700" }}>
                                            ⚠️ {belowKkmComp} &lt; KKM
                                          </span>
                                        )}
                                        {missingComp > 0 && (
                                          <span style={{ padding: "2px 8px", borderRadius: "999px", backgroundColor: "rgba(245, 158, 11, 0.12)", border: "1px solid rgba(245, 158, 11, 0.3)", color: "#b45309", fontWeight: "700" }}>
                                            ⚠️ {missingComp} Kosong (Susulan)
                                          </span>
                                        )}
                                        {emptyComp > 0 && (
                                          <span style={{ padding: "2px 8px", borderRadius: "999px", backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border-color)", color: "var(--text-secondary)", fontWeight: "700" }}>
                                            ⏳ {emptyComp} Belum Diisi
                                          </span>
                                        )}
                                      </>
                                    )}
                                  </div>
                                  <span style={{ color: "var(--text-muted)" }}>
                                    Ketuk <strong>ⓘ</strong> untuk rincian bobot &amp; status
                                  </span>
                                </div>
                              </div>
                            );
                          })()}

                          <div className="portal-detail-grid">
                            {res.detailNilai.map((col, colIdx) => {
                              const isExpanded = expandedGroups[col.kolomId] !== false;
                              const colTone = getScoreTone(col.nilaiAsli, col.isMayoritasSudah);
                              let isOrphanStandalone = false;
                              if (!col.isGroup) {
                                const nextCol = res.detailNilai[colIdx + 1];
                                const endsStandaloneRun = !nextCol || nextCol.isGroup;
                                if (endsStandaloneRun) {
                                  let runLen = 0;
                                  for (let j = colIdx; j >= 0 && !res.detailNilai[j].isGroup; j--) {
                                    runLen++;
                                  }
                                  isOrphanStandalone = runLen % 2 === 1;
                                }
                              }

                              const renderInfoBtn = (item, ariaLabel, titleText, size = 28) => (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setInfoModalItem(item);
                                  }}
                                  style={{
                                    width: `${size}px`,
                                    height: `${size}px`,
                                    minWidth: `${size}px`,
                                    borderRadius: "50%",
                                    border: "1px solid var(--border-color)",
                                    backgroundColor: "var(--bg-tertiary)",
                                    color: size < 28 ? "var(--text-muted)" : "var(--text-secondary)",
                                    display: "inline-flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    fontSize: size < 28 ? "0.74rem" : "0.8rem",
                                    fontWeight: "800",
                                    cursor: "pointer",
                                    transition: "all 0.2s ease",
                                    padding: 0,
                                    lineHeight: 1,
                                  }}
                                  onMouseEnter={(e) => {
                                    e.currentTarget.style.color = "var(--primary)";
                                    e.currentTarget.style.borderColor = "var(--primary)";
                                    e.currentTarget.style.backgroundColor = "var(--primary-glow)";
                                  }}
                                  onMouseLeave={(e) => {
                                    e.currentTarget.style.color = size < 28 ? "var(--text-muted)" : "var(--text-secondary)";
                                    e.currentTarget.style.borderColor = "var(--border-color)";
                                    e.currentTarget.style.backgroundColor = "var(--bg-tertiary)";
                                  }}
                                  title={titleText}
                                  aria-label={ariaLabel}
                                >
                                  ⓘ
                                </button>
                              );

                              const renderScoreReadout = (val, isMayoritas, tone, remObj, isCompact = false, infoItem = null) => (
                                <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "2px" }}>
                                  <span style={{ fontWeight: isCompact ? "700" : "800", fontSize: isCompact ? "0.9rem" : "1.02rem", color: hideStudentPrivacy ? "var(--text-muted)" : tone.color, lineHeight: 1.15 }}>
                                    {hideStudentPrivacy ? (
                                      val === null || val === "" || val === "-" ? (isMayoritas ? "••" : "Belum Diisi") : "••"
                                    ) : isMayoritas ? (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          if (infoItem) {
                                            e.stopPropagation();
                                            setInfoModalItem(infoItem);
                                          }
                                        }}
                                        title="Mayoritas siswa di kelas sudah memiliki nilai — ketuk untuk penjelasan"
                                        style={{ display: "inline-flex", alignItems: "center", gap: "4px", background: "none", border: "none", padding: 0, color: "inherit", font: "inherit", cursor: infoItem ? "pointer" : "default", textDecoration: infoItem ? "underline dotted" : "none" }}
                                      >
                                        Kosong ⚠️
                                      </button>
                                    ) : val === null || val === "" || val === "-" ? (
                                      "Belum Diisi"
                                    ) : typeof val === "number" ? (
                                      formatScore(val)
                                    ) : (
                                      val
                                    )}
                                  </span>
                                  {!hideStudentPrivacy && tone.label && !remObj && !isMayoritas && typeof val === "number" && (
                                    <span style={{ fontSize: isCompact ? "0.62rem" : "0.66rem", fontWeight: "700", color: tone.color, opacity: 0.9 }}>
                                      {tone.label}
                                    </span>
                                  )}
                                  {remObj && !hideStudentPrivacy && (
                                    <span
                                      style={{
                                        fontSize: isCompact ? "0.62rem" : "0.65rem",
                                        color: remObj.status === "PENGAYAAN" ? "#059669" : "#7c3aed",
                                        fontWeight: "700",
                                        backgroundColor: remObj.status === "PENGAYAAN" ? "rgba(16, 185, 129, 0.12)" : "rgba(139, 92, 246, 0.12)",
                                        padding: "1px 6px",
                                        borderRadius: "4px",
                                      }}
                                      title={`${remObj.status === "PENGAYAAN" ? "Pengayaan" : "Remedial"}: Nilai murni ${formatScore(remObj.nilaiAwal)}, tes ${formatScore(remObj.nilaiTes)} → akhir ${formatScore(remObj.nilaiAkhir)}`}
                                    >
                                      {remObj.status === "PENGAYAAN" ? "Pengayaan" : "Remedial"} ({formatScore(remObj.nilaiAwal)}→{formatScore(remObj.nilaiAkhir)})
                                    </span>
                                  )}
                                </div>
                              );

                              if (!col.isGroup) {
                                const cellTicket = (res.klarifikasiTiket || []).find(
                                  (t) => String(t.kolomId) === String(col.kolomId) && !t.subId
                                );
                                const ticketMeta = cellTicket ? getTicketBadgeMeta(cellTicket.status) : null;
                                const canClarify = !col.isPresensi && (col.isMayoritasSudah || (typeof col.nilaiAsli === "number" && col.nilaiAsli < res.kkm) || Boolean(cellTicket));
                                return (
                                  <div
                                    key={col.kolomId}
                                    className={isOrphanStandalone ? "portal-detail-card-span" : undefined}
                                    style={{
                                      border: "1px solid var(--border-color)",
                                      borderRadius: "10px",
                                      padding: "12px 14px",
                                      backgroundColor: "var(--bg-primary)",
                                      display: "flex",
                                      justifyContent: "space-between",
                                      alignItems: "center",
                                      gap: "12px",
                                    }}
                                  >
                                    <div style={{ display: "flex", flexDirection: "column", gap: "4px", minWidth: 0, flex: 1 }}>
                                      <div style={{ display: "flex", alignItems: "center", gap: "7px", flexWrap: "wrap" }}>
                                        <span style={{ fontWeight: "700", fontSize: "0.94rem", color: "var(--text-primary)" }}>
                                          {col.namaKolom}
                                        </span>
                                        {col.bobot !== undefined && col.bobot !== null && (
                                          <span style={{
                                            fontSize: "0.68rem",
                                            fontWeight: "700",
                                            color: "var(--text-secondary)",
                                            backgroundColor: "var(--bg-tertiary)",
                                            border: "1px solid var(--border-color)",
                                            padding: "1px 6px",
                                            borderRadius: "4px",
                                          }}>
                                            Bobot {col.bobot}%
                                          </span>
                                        )}
                                        {col.isPresensi && (
                                          <span style={{
                                            fontSize: "0.68rem",
                                            color: "var(--success)",
                                            backgroundColor: "rgba(16, 185, 129, 0.1)",
                                            padding: "1px 6px",
                                            borderRadius: "4px",
                                            fontWeight: "700",
                                          }}>
                                            Presensi
                                          </span>
                                        )}
                                      </div>
                                      {col.catatan && (
                                        <div style={{
                                          padding: "4px 10px",
                                          backgroundColor: "rgba(245, 158, 11, 0.08)",
                                          borderLeft: "2.5px solid #d97706",
                                          borderRadius: "4px",
                                          fontSize: "0.78rem",
                                          color: "var(--text-primary)",
                                          width: "fit-content",
                                        }}>
                                          💬 <strong style={{ color: "#b45309" }}>Catatan:</strong> {hideStudentPrivacy ? "Disamarkan (mode privasi)" : col.catatan}
                                        </div>
                                      )}
                                      {ticketMeta && !hideStudentPrivacy && (
                                        <button
                                          type="button"
                                          onClick={() => openKlarifikasiForItem(res.kelasId, { ...col, kelasId: res.kelasId })}
                                          style={{
                                            width: "fit-content",
                                            fontSize: "0.69rem",
                                            fontWeight: "700",
                                            padding: "2px 8px",
                                            borderRadius: "999px",
                                            backgroundColor: ticketMeta.bg,
                                            color: ticketMeta.color,
                                            border: `1px solid ${ticketMeta.border}`,
                                            cursor: "pointer",
                                          }}
                                          title="Klik untuk melihat status & balasan guru"
                                        >
                                          {ticketMeta.label}
                                        </button>
                                      )}
                                    </div>

                                    <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
                                      {renderScoreReadout(col.nilaiAsli, col.isMayoritasSudah, colTone, col.remedial, false, { ...col, kelasId: res.kelasId })}
                                      {canClarify && !hideStudentPrivacy && !cellTicket && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            openKlarifikasiForItem(res.kelasId, { ...col, kelasId: res.kelasId });
                                          }}
                                          title="Konfirmasi nilai atau ajukan susulan ke guru"
                                          aria-label="Konfirmasi nilai atau ajukan susulan"
                                          style={{
                                            width: "26px",
                                            height: "26px",
                                            minWidth: "26px",
                                            borderRadius: "50%",
                                            border: "1px solid rgba(245, 158, 11, 0.4)",
                                            backgroundColor: "rgba(245, 158, 11, 0.1)",
                                            color: "#b45309",
                                            display: "inline-flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                            fontSize: "0.78rem",
                                            cursor: "pointer",
                                            padding: 0,
                                          }}
                                        >
                                          🙋
                                        </button>
                                      )}
                                      {renderInfoBtn({ ...col, kelasId: res.kelasId }, "Info Komponen", "Klik untuk info bobot & penjelasan nilai", 24)}
                                    </div>
                                  </div>
                                );
                              }

                              return (
                                <div
                                  key={col.kolomId}
                                  className="portal-detail-group-card"
                                  style={{
                                    border: "1px solid rgba(59, 130, 246, 0.28)",
                                    borderRadius: "10px",
                                    backgroundColor: "rgba(59, 130, 246, 0.03)",
                                    overflow: "hidden",
                                  }}
                                >
                                  {/* Header Ringkasan Grup */}
                                  <div
                                    role="button"
                                    tabIndex={0}
                                    onClick={() => setExpandedGroups(prev => ({ ...prev, [col.kolomId]: prev[col.kolomId] === false ? true : false }))}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        setExpandedGroups(prev => ({ ...prev, [col.kolomId]: prev[col.kolomId] === false ? true : false }));
                                      }
                                    }}
                                    style={{
                                      padding: "12px 14px",
                                      backgroundColor: "rgba(59, 130, 246, 0.06)",
                                      borderBottom: isExpanded ? "1px solid rgba(59, 130, 246, 0.16)" : "none",
                                      cursor: "pointer",
                                      display: "flex",
                                      justifyContent: "space-between",
                                      alignItems: "center",
                                      gap: "10px",
                                    }}
                                  >
                                    <div style={{ display: "flex", flexDirection: "column", gap: "4px", minWidth: 0, flex: 1 }}>
                                      <div style={{ display: "flex", alignItems: "center", gap: "7px", flexWrap: "wrap" }}>
                                        <span style={{ fontWeight: "800", fontSize: "0.95rem", color: "var(--text-primary)" }}>
                                          {col.namaKolom}
                                        </span>
                                        {col.bobot !== undefined && col.bobot !== null && (
                                          <span style={{
                                            fontSize: "0.68rem",
                                            fontWeight: "700",
                                            color: "var(--text-secondary)",
                                            backgroundColor: "var(--bg-primary)",
                                            border: "1px solid var(--border-color)",
                                            padding: "1px 6px",
                                            borderRadius: "4px",
                                          }}>
                                            Bobot {col.bobot}%
                                          </span>
                                        )}
                                      </div>
                                      <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap", fontSize: "0.73rem", color: "var(--primary)", fontWeight: "600" }}>
                                        <span>
                                          {col.hitungMetode === "persentase" ? "Gabungan berbobot" : "Rata-rata"} dari {col.subDetail?.length || 0} komponen
                                        </span>
                                        <span style={{ color: "var(--text-muted)", fontSize: "0.68rem" }}>
                                          ({isExpanded ? "Tutup rincian ▲" : "Lihat rincian ▼"})
                                        </span>
                                      </div>
                                      {col.catatan && (
                                        <div style={{
                                          padding: "4px 10px",
                                          backgroundColor: "rgba(245, 158, 11, 0.08)",
                                          borderLeft: "2.5px solid #d97706",
                                          borderRadius: "4px",
                                          fontSize: "0.78rem",
                                          color: "var(--text-primary)",
                                          width: "fit-content",
                                        }}>
                                          💬 <strong style={{ color: "#b45309" }}>Catatan:</strong> {hideStudentPrivacy ? "Disamarkan (mode privasi)" : col.catatan}
                                        </div>
                                      )}
                                    </div>

                                    {/* Nilai Agregat Grup dibingkai sebagai Ringkasan */}
                                    <div style={{ display: "inline-flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
                                      <div style={{
                                        backgroundColor: "var(--bg-primary)",
                                        border: "1px solid rgba(59, 130, 246, 0.25)",
                                        borderRadius: "8px",
                                        padding: "5px 10px",
                                        display: "flex",
                                        flexDirection: "column",
                                        alignItems: "flex-end",
                                        gap: "1px",
                                      }}>
                                        <span style={{ fontSize: "0.58rem", fontWeight: "800", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--primary)" }}>
                                          Nilai Grup
                                        </span>
                                          {renderScoreReadout(col.nilaiAsli, col.isMayoritasSudah, colTone, col.remedial, false, col)}
                                        </div>
                                        {renderInfoBtn(col, "Info Komponen Grup", "Klik untuk info bobot & cara hitung nilai grup", 24)}
                                      </div>
                                    </div>

                                    {/* Sub-komponen diratakan menjadi daftar indent ringan tanpa kotak ganda */}
                                    {isExpanded && col.subDetail?.length > 0 && (
                                      <div style={{
                                        borderTop: "1px dashed rgba(59, 130, 246, 0.22)",
                                        backgroundColor: "var(--bg-primary)",
                                        paddingLeft: "10px",
                                      }} className="animate-fade-in">
                                        {col.subDetail.map((sub, idx) => {
                                          const isLast = idx === col.subDetail.length - 1;
                                          const subTone = getScoreTone(sub.nilaiAsli, sub.isMayoritasSudah);
                                          const subInfoItem = {
                                            ...sub,
                                            kelasId: res.kelasId,
                                            kolomId: col.kolomId,
                                            namaKolom: sub.nama,
                                            isSub: true,
                                            parentName: col.namaKolom,
                                            parentBobot: col.bobot,
                                          };
                                          const subTicket = (res.klarifikasiTiket || []).find(
                                            (t) => String(t.kolomId) === String(col.kolomId) && String(t.subId || "") === String(sub.subId)
                                          );
                                          const subTicketMeta = subTicket ? getTicketBadgeMeta(subTicket.status) : null;
                                          const canClarifySub = sub.isMayoritasSudah || (typeof sub.nilaiAsli === "number" && sub.nilaiAsli < res.kkm) || Boolean(subTicket);
                                          return (
                                            <div
                                              key={sub.subId}
                                              style={{
                                                padding: "9px 12px 9px 10px",
                                                borderLeft: "2px solid rgba(59, 130, 246, 0.35)",
                                                borderBottom: isLast ? "none" : "1px solid var(--border-color)",
                                                display: "flex",
                                                justifyContent: "space-between",
                                                alignItems: "center",
                                                gap: "10px",
                                              }}
                                            >
                                              <div style={{ display: "flex", flexDirection: "column", gap: "3px", minWidth: 0, flex: 1 }}>
                                                <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                                                  <span style={{ fontSize: "0.86rem", fontWeight: "600", color: "var(--text-secondary)" }}>
                                                    {sub.nama}
                                                  </span>
                                                  {col.hitungMetode === "persentase" && sub.bobot !== null && sub.bobot !== undefined && (
                                                    <span style={{ fontSize: "0.65rem", color: "var(--text-muted)", fontWeight: "700", backgroundColor: "var(--bg-tertiary)", padding: "1px 5px", borderRadius: "4px", border: "1px solid var(--border-color)" }}>
                                                      Porsi {sub.bobot}%
                                                    </span>
                                                  )}
                                                </div>
                                                {sub.catatan && (
                                                  <div style={{
                                                    padding: "3px 8px",
                                                    backgroundColor: "rgba(245, 158, 11, 0.08)",
                                                    borderLeft: "2.5px solid #d97706",
                                                    borderRadius: "4px",
                                                    fontSize: "0.76rem",
                                                    color: "var(--text-primary)",
                                                    width: "fit-content",
                                                  }}>
                                                    💬 <strong style={{ color: "#b45309" }}>Catatan:</strong> {hideStudentPrivacy ? "Disamarkan (mode privasi)" : sub.catatan}
                                                  </div>
                                                )}
                                                {subTicketMeta && !hideStudentPrivacy && (
                                                  <button
                                                    type="button"
                                                    onClick={() => openKlarifikasiForItem(res.kelasId, subInfoItem)}
                                                    style={{
                                                      width: "fit-content",
                                                      fontSize: "0.66rem",
                                                      fontWeight: "700",
                                                      padding: "1px 7px",
                                                      borderRadius: "999px",
                                                      backgroundColor: subTicketMeta.bg,
                                                      color: subTicketMeta.color,
                                                      border: `1px solid ${subTicketMeta.border}`,
                                                      cursor: "pointer",
                                                    }}
                                                  >
                                                    {subTicketMeta.label}
                                                  </button>
                                                )}
                                              </div>

                                              <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
                                                {renderScoreReadout(sub.nilaiAsli, sub.isMayoritasSudah, subTone, sub.remedial, true, subInfoItem)}
                                                {canClarifySub && !hideStudentPrivacy && !subTicket && (
                                                  <button
                                                    type="button"
                                                    onClick={(e) => {
                                                      e.stopPropagation();
                                                      openKlarifikasiForItem(res.kelasId, subInfoItem);
                                                    }}
                                                    title="Konfirmasi nilai atau ajukan susulan"
                                                    aria-label="Konfirmasi nilai atau ajukan susulan"
                                                    style={{
                                                      width: "24px",
                                                      height: "24px",
                                                      minWidth: "24px",
                                                      borderRadius: "50%",
                                                      border: "1px solid rgba(245, 158, 11, 0.4)",
                                                      backgroundColor: "rgba(245, 158, 11, 0.1)",
                                                      color: "#b45309",
                                                      display: "inline-flex",
                                                      alignItems: "center",
                                                      justifyContent: "center",
                                                      fontSize: "0.72rem",
                                                      cursor: "pointer",
                                                      padding: 0,
                                                    }}
                                                  >
                                                    🙋
                                                  </button>
                                                )}
                                                {renderInfoBtn(subInfoItem, "Info Sub-Komponen", `Klik info sub-komponen: ${sub.nama}`, 26)}
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}
                                </div>
                              );
                            })}
                          </div>

                          <p style={{ fontSize: "0.78rem", color: "var(--text-muted)", marginTop: "10px", marginBottom: 0, textAlign: "right" }}>
                            * Ketuk ikon (ⓘ) di sebelah nilai untuk rincian bobot &amp; keterangan. Batas ketuntasan (KKM): {res.kkm}.
                          </p>

                          {/* Catatan Guru Pengampu (Semi-formal di bawah tabel nilai) */}
                          {res.siswa.catatan && (
                            <div
                              className="animate-fade-in"
                              style={{
                                marginTop: "16px",
                                padding: "12px 16px",
                                backgroundColor: "var(--bg-secondary)",
                                border: "1px solid var(--border-color)",
                                borderLeft: "4px solid #d97706",
                                borderRadius: "8px",
                                display: "flex",
                                flexDirection: "column",
                                gap: "4px",
                              }}
                            >
                              <span style={{ fontSize: "0.72rem", fontWeight: "700", textTransform: "uppercase", letterSpacing: "0.05em", color: "#b45309" }}>
                                Catatan Guru Pengampu
                              </span>
                              <p style={{ margin: 0, fontSize: "0.92rem", color: "var(--text-primary)", lineHeight: 1.55, fontWeight: "500" }}>
                                {hideStudentPrivacy ? "Catatan disamarkan saat mode privasi aktif." : `\u201c${res.siswa.catatan}\u201d`}
                              </p>
                            </div>
                          )}

                          {/* Watermark for Image Download */}
                          <div className="watermark" style={{ textAlign: "center", color: "var(--text-muted)", fontSize: "0.72rem", marginTop: "20px", opacity: 0.55, fontWeight: "600", letterSpacing: "1px" }}>
                            CEKNILAI ACADEMIC PORTAL
                          </div>
                        </div> {/* End of no-print wrapper */}

                      {/* PORTRAIT KHS / RAPOR BAYANGAN PRINT-ONLY VIEW */}
                      {(() => {
                        const config = res.skemaPenilaian?.laporanConfig || res.skema?.laporanConfig || {
                          namaSekolah: "",
                          alamatSekolah: "",
                          telpSekolah: "",
                          namaKepsek: "",
                          nipKepsek: "",
                          kotaCetak: "",
                          nipGuru: ""
                        };

                        return (
                          <div id="printable-khs-area">
                            {/* KOP SEKOLAH */}
                            <div className="khs-kop">
                              <h2>LAPORAN HASIL BELAJAR SISWA</h2>
                              {config.namaSekolah && <h3>{config.namaSekolah}</h3>}
                              {(config.alamatSekolah || config.telpSekolah) && (
                                <p>
                                  {[
                                    config.alamatSekolah ? `Alamat: ${config.alamatSekolah}` : "",
                                    config.telpSekolah ? `Telp: ${config.telpSekolah}` : "",
                                  ].filter(Boolean).join(" • ")}
                                </p>
                              )}
                            </div>

                            <div className="khs-title">KARTU HASIL STUDI (RAPOR BAYANGAN)</div>

                            {/* BIODATA SISWA */}
                            <table className="khs-identity-table">
                              <tbody>
                                <tr>
                                  <td style={{ width: "20%", fontWeight: "bold" }}>Nama Siswa</td>
                                  <td style={{ width: "2%" }}>:</td>
                                  <td style={{ width: "28%" }}><strong>{res.siswa.nama}</strong></td>
                                  <td style={{ width: "20%", fontWeight: "bold" }}>Mata Pelajaran</td>
                                  <td style={{ width: "2%" }}>:</td>
                                  <td style={{ width: "28%" }}>{res.mataPelajaran || "Informatika"}</td>
                                </tr>
                                <tr>
                                  <td style={{ fontWeight: "bold" }}>NISN</td>
                                  <td>:</td>
                                  <td>{res.siswa.nisn}</td>
                                  <td style={{ fontWeight: "bold" }}>Kelas</td>
                                  <td>:</td>
                                  <td>{res.namaKelas}</td>
                                </tr>
                                <tr>
                                  <td style={{ fontWeight: "bold" }}>Tahun Ajaran</td>
                                  <td>:</td>
                                  <td>{res.tahunAjaran}</td>
                                  <td style={{ fontWeight: "bold" }}>Semester</td>
                                  <td>:</td>
                                  <td>{res.semester || "Ganjil"}</td>
                                </tr>
                                {res.guruNama && (
                                  <tr>
                                    <td style={{ fontWeight: "bold" }}>Guru Pengampu</td>
                                    <td>:</td>
                                    <td colSpan={4}>{res.guruNama}</td>
                                  </tr>
                                )}
                              </tbody>
                            </table>

                            {/* TABEL NILAI */}
                            <table className="khs-grades-table">
                              <thead>
                                <tr>
                                  <th style={{ width: "5%", textAlign: "center" }}>No</th>
                                  <th style={{ width: "45%", textAlign: "left" }}>Komponen Penilaian</th>
                                  <th style={{ width: "10%", textAlign: "center" }}>KKM</th>
                                  <th style={{ width: "15%", textAlign: "center" }}>Nilai Angka</th>
                                  <th style={{ width: "25%", textAlign: "center" }}>Keterangan</th>
                                </tr>
                              </thead>
                              <tbody>
                                {res.detailNilai.map((col, idx) => {
                                  const isTuntas = col.nilaiAsli === "Tuntas" || (typeof col.nilaiAsli === 'number' && col.nilaiAsli >= res.kkm);
                                  const ketText = col.isMayoritasSudah
                                    ? "Kosong (Menunggu Penilaian)"
                                    : (col.nilaiAsli === null || col.nilaiAsli === "" || col.nilaiAsli === "-" 
                                       ? "Belum Diisi" 
                                       : isTuntas ? "Tuntas" : "Belum Tuntas");
                                    
                                  return (
                                    <Fragment key={col.kolomId}>
                                      {/* Baris Komponen Utama */}
                                      <tr style={col.isGroup ? { fontWeight: "bold" } : {}}>
                                        <td style={{ textAlign: "center" }}>{idx + 1}</td>
                                        <td style={{ textAlign: "left" }}>
                                          
                                          {col.namaKolom}
                                          {(res.skemaPenilaian?.tpConfig?.[col.kolomId] || res.skema?.tpConfig?.[col.kolomId]) && (
                                            <div style={{ fontSize: "0.75rem", fontStyle: "italic", fontWeight: "normal", color: "#4b5563", marginTop: "2px" }}>
                                              {res.skemaPenilaian?.tpConfig?.[col.kolomId] || res.skema?.tpConfig?.[col.kolomId]}
                                            </div>
                                          )}
                                          {col.catatan && (
                                            <div style={{ fontSize: "0.75rem", color: "#b45309", fontWeight: "600", marginTop: "2px" }}>
                                              💬 Catatan: {col.catatan}
                                            </div>
                                          )}
                                        </td>
                                        <td style={{ textAlign: "center" }}>{res.kkm}</td>
                                        <td style={{ textAlign: "center", fontWeight: "bold" }}>
                                          {col.nilaiAsli === null || col.nilaiAsli === "" || col.nilaiAsli === "-" ? "—" : typeof col.nilaiAsli === "number" ? formatScore(col.nilaiAsli) : col.nilaiAsli}
                                        </td>
                                        <td style={{ textAlign: "center", fontWeight: "bold", color: col.isMayoritasSudah ? "#d97706" : isTuntas ? "#15803d" : "#b91c1c" }}>
                                          {ketText}
                                        </td>
                                      </tr>

                                      {/* Baris sub-komponen jika merupakan Grup */}
                                      {col.isGroup && col.subDetail?.map((sub) => {
                                        const subTuntas = sub.nilaiAsli === "Tuntas" || (typeof sub.nilaiAsli === "number" && sub.nilaiAsli >= res.kkm);
                                        const subKet = sub.isMayoritasSudah
                                          ? "Kosong (Menunggu Penilaian)"
                                          : (sub.nilaiAsli === null || sub.nilaiAsli === "" || sub.nilaiAsli === "-" ? "Belum Diisi" : subTuntas ? "Tuntas" : "Belum Tuntas");
                                        const subTp = res.skemaPenilaian?.tpConfig?.[sub.subId] || res.skema?.tpConfig?.[sub.subId];
                                        return (
                                          <tr key={sub.subId} className="khs-sub-row">
                                            <td></td>
                                            <td style={{ fontStyle: "italic" }}>
                                              ↳ {sub.nama}
                                              {subTp && (
                                                <div style={{ fontSize: "0.72rem", fontStyle: "italic", fontWeight: "normal", color: "#4b5563", marginTop: "1px", paddingLeft: "12px" }}>
                                                  {subTp}
                                                </div>
                                              )}
                                              {sub.catatan && (
                                                <div style={{ fontSize: "0.72rem", color: "#b45309", fontWeight: "600", marginTop: "2px", paddingLeft: "12px" }}>
                                                  💬 Catatan: {sub.catatan}
                                                </div>
                                              )}
                                            </td>
                                            <td style={{ textAlign: "center" }}>{res.kkm}</td>
                                            <td style={{ textAlign: "center" }}>
                                              {sub.nilaiAsli === null || sub.nilaiAsli === "" || sub.nilaiAsli === "-" ? "—" : typeof sub.nilaiAsli === "number" ? formatScore(sub.nilaiAsli) : sub.nilaiAsli}
                                            </td>
                                            <td style={{ textAlign: "center", fontSize: "0.85em", color: sub.isMayoritasSudah ? "#d97706" : subTuntas ? "#15803d" : "#b91c1c" }}>
                                              {subKet}
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </Fragment>
                                  );
                                })}
                              </tbody>
                            </table>

                            {/* RINGKASAN HASIL AKHIR */}
                            <div className="khs-summary-box">
                              <div className="khs-summary-column">
                                <div className="khs-summary-item">
                                  <span>KKM Kelulusan</span>
                                  <strong>{res.kkm}</strong>
                                </div>
                                <div className="khs-summary-item">
                                  <span>Nilai Akhir Rapor</span>
                                  <strong>{res.isNilaiAkhirGenerated ? formatScore(res.nilaiAkhir) : "Sedang Diproses"}</strong>
                                </div>
                              </div>
                              <div className="khs-summary-column">
                                <div className="khs-summary-item">
                                  <span>Predikat Capaian</span>
                                  <strong>{res.isNilaiAkhirGenerated ? res.predikat : "-"}</strong>
                                </div>
                                <div className="khs-summary-item">
                                  <span>Status Kelulusan</span>
                                  <strong style={{ color: res.isNilaiAkhirGenerated ? (res.nilaiAkhir >= res.kkm ? "#15803d" : "#b91c1c") : "#64748b" }}>
                                    {res.isNilaiAkhirGenerated ? res.statusKelulusan : "Menunggu"}
                                  </strong>
                                </div>
                              </div>
                            </div>

                            {/* PRESENSI KEHADIRAN (Hanya jika diaktifkan) */}
                            {res.rekapPresensi && res.rekapPresensi.totalPertemuan > 0 && (
                              <div style={{ pageBreakInside: "avoid", breakInside: "avoid" }}>
                                <h4 style={{ margin: "10pt 0 4pt 0", fontSize: "10pt", fontWeight: "bold" }}>Rekapitulasi Kehadiran</h4>
                                <table className="khs-presensi-table">
                                  <thead>
                                    <tr>
                                      <th style={{ width: "70%" }}>Keadaan Kehadiran</th>
                                      <th style={{ width: "30%", textAlign: "center" }}>Jumlah Hari</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    <tr>
                                      <td>1. Hadir (H)</td>
                                      <td>{res.rekapPresensi.summary.H || 0} hari</td>
                                    </tr>
                                    <tr>
                                      <td>2. Izin (I)</td>
                                      <td>{res.rekapPresensi.summary.I || 0} hari</td>
                                    </tr>
                                    <tr>
                                      <td>3. Sakit (S)</td>
                                      <td>{res.rekapPresensi.summary.S || 0} hari</td>
                                    </tr>
                                    <tr>
                                      <td>4. Dispensasi (D)</td>
                                      <td>{res.rekapPresensi.summary.D || 0} hari</td>
                                    </tr>
                                    <tr>
                                      <td>5. Alpha (A)</td>
                                      <td>{res.rekapPresensi.summary.A || 0} hari</td>
                                    </tr>
                                    <tr>
                                      <td>6. Persentase Kehadiran</td>
                                      <td>{res.rekapPresensi.persentase || 0}%</td>
                                    </tr>
                                  </tbody>
                                </table>
                              </div>
                            )}

                            {/* CATATAN GURU */}
                            {res.siswa.catatan && (
                              <div style={{ marginTop: "10pt", pageBreakInside: "avoid", breakInside: "avoid" }}>
                                <h4 style={{ margin: "0 0 4pt 0", fontSize: "10pt", fontWeight: "bold" }}>Catatan Perkembangan dari Guru</h4>
                                <div className="khs-catatan-box">
                                  "{res.siswa.catatan}"
                                </div>
                              </div>
                            )}

                            {/* TANDA TANGAN (SIGNATURES) */}
                            <div className="khs-signature-section">
                              <div className="khs-signature-col" style={{ width: "30%" }}>
                                <span>Orang Tua / Wali Siswa,</span>
                                <span style={{ borderBottom: "1px solid #000000", width: "120px", margin: "40px auto 0 auto" }}></span>
                              </div>
                              
                              <div className="khs-signature-col" style={{ width: "40%" }}>
                                <span>Mengetahui,</span>
                                <span>Kepala Sekolah,</span>
                                <span style={{ fontWeight: "bold", borderBottom: "1px solid #000000", width: "160px", margin: "30px auto 0 auto" }}>
                                  {config.namaKepsek}
                                </span>
                                <span style={{ fontSize: "0.8em" }}>NIP. {config.nipKepsek}</span>
                              </div>

                              <div className="khs-signature-col" style={{ width: "30%" }}>
                                <span>{config.kotaCetak || "Jakarta"}, {new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}</span>
                                <span>Guru Pengampu,</span>
                                <span style={{ fontWeight: "bold", borderBottom: "1px solid #000000", width: "120px", margin: "30px auto 0 auto" }}>
                                  {res.guruNama}
                                </span>
                                <span style={{ fontSize: "0.8em" }}>{config.nipGuru && config.nipGuru !== "-" ? `NIP. ${config.nipGuru}` : "NIP. —"}</span>
                              </div>
                            </div>
                          </div>
                        );
                      })()}

                      {/* Modals moved to root level */}

                      {/* Off-Screen Dashboard for Export (Portrait mode 4:5 ratio = 1000x1250) */}
                      <div id={`export-dashboard-${res.kelasId}`} style={{
                        position: "absolute", left: "-9999px", top: 0, width: "1000px", minHeight: "1250px", height: "auto",
                        backgroundColor: "#0f172a", padding: "60px 70px", 
                        boxSizing: "border-box", display: "flex", flexDirection: "column", gap: "12px",
                        color: "#f8fafc", fontFamily: "sans-serif"
                      }}>
                        
                        {/* Header */}
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: "10px", borderBottom: "2px solid #334155", paddingBottom: "20px" }}>
                          <div>
                            <h2 style={{ fontSize: "2.8rem", fontWeight: "900", color: "#10b981", margin: 0, letterSpacing: "-1px" }}>RAPOR HASIL BELAJAR</h2>
                            <p style={{ fontSize: "1.2rem", color: "#94a3b8", margin: "8px 0 0 0", fontWeight: "600" }}>Tahun Ajaran {res.tahunAjaran} &bull; Semester {res.semester || "Ganjil"}</p>
                          </div>
                          <div>
                            <h3 style={{ fontSize: "2.2rem", fontWeight: "800", margin: 0, letterSpacing: "-1px", background: "linear-gradient(135deg, #f8fafc 30%, #10b981)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>CekNilai</h3>
                          </div>
                        </div>

                        {/* SECTION 1: Data Siswa */}
                        <div style={{ backgroundColor: "#1e293b", padding: "30px", borderRadius: "20px", border: "1px solid #334155" }}>
                          <p style={{ color: "#38bdf8", fontSize: "1.1rem", margin: "0 0 10px 0", fontWeight: "800", letterSpacing: "1px", textTransform: "uppercase" }}>1. Data Siswa</p>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <div>
                              <p style={{ color: "#94a3b8", fontSize: "1rem", margin: "0 0 4px 0", fontWeight: "600" }}>NAMA LENGKAP</p>
                              <h3 style={{ fontSize: "2.5rem", fontWeight: "800", margin: 0, color: "#f8fafc" }}>{res.siswa.nama}</h3>
                            </div>
                            <div style={{ textAlign: "right" }}>
                              <p style={{ color: "#94a3b8", fontSize: "1rem", margin: "0 0 4px 0", fontWeight: "600" }}>NISN</p>
                              <h3 style={{ fontSize: "2rem", fontWeight: "700", margin: 0, color: "#e2e8f0", fontFamily: "monospace" }}>{res.siswa.nisn}</h3>
                            </div>
                          </div>
                        </div>

                        {/* SECTION 2: Data Kelas */}
                        <div style={{ backgroundColor: "#1e293b", padding: "30px", borderRadius: "20px", border: "1px solid #334155" }}>
                          <p style={{ color: "#38bdf8", fontSize: "1.1rem", margin: "0 0 16px 0", fontWeight: "800", letterSpacing: "1px", textTransform: "uppercase" }}>2. Data Kelas</p>
                          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "12px" }}>
                            <div>
                              <p style={{ color: "#94a3b8", fontSize: "1rem", margin: "0 0 4px 0", fontWeight: "600" }}>NAMA KELAS</p>
                              <p style={{ fontSize: "1.5rem", fontWeight: "700", margin: 0, color: "#f8fafc" }}>{res.namaKelas}</p>
                            </div>
                            <div>
                              <p style={{ color: "#94a3b8", fontSize: "1rem", margin: "0 0 4px 0", fontWeight: "600" }}>MATA PELAJARAN</p>
                              <p style={{ fontSize: "1.5rem", fontWeight: "700", margin: 0, color: "#f8fafc" }}>{res.mataPelajaran || "Informatika"}</p>
                            </div>
                            <div>
                              <p style={{ color: "#94a3b8", fontSize: "1rem", margin: "0 0 4px 0", fontWeight: "600" }}>GURU PENGAMPU</p>
                              <p style={{ fontSize: "1.5rem", fontWeight: "700", margin: 0, color: "#f8fafc" }}>{res.guruNama}</p>
                            </div>
                          </div>
                        </div>

                        {/* SECTION 3: Nilai dan Predikat */}
                        <div style={{ backgroundColor: res.nilaiAkhir >= res.kkm ? "rgba(16, 185, 129, 0.1)" : "rgba(244, 63, 94, 0.1)", padding: "30px", borderRadius: "20px", border: `2px solid ${res.nilaiAkhir >= res.kkm ? "rgba(16, 185, 129, 0.3)" : "rgba(244, 63, 94, 0.3)"}`, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <div>
                            <p style={{ color: res.nilaiAkhir >= res.kkm ? "#34d399" : "#fb7185", fontSize: "1.1rem", margin: "0 0 10px 0", fontWeight: "800", letterSpacing: "1px", textTransform: "uppercase" }}>3. Hasil Akhir</p>
                            <h1 style={{ fontSize: "5rem", fontWeight: "900", margin: 0, lineHeight: 1, color: res.nilaiAkhir >= res.kkm ? "#10b981" : "#f43f5e" }}>
                              {res.isNilaiAkhirGenerated ? formatScore(res.nilaiAkhir) : "🔒"}
                            </h1>
                            <p style={{ fontSize: "1.2rem", fontWeight: "700", color: "#e2e8f0", margin: "10px 0 0 0" }}>Standar KKM: {res.kkm}</p>
                          </div>
                          
                          <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                            {res.isNilaiAkhirGenerated && (
                              <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "10px" }}>
                                <span style={{ backgroundColor: res.nilaiAkhir >= res.kkm ? "rgba(16, 185, 129, 0.2)" : "rgba(244, 63, 94, 0.2)", color: res.nilaiAkhir >= res.kkm ? "#34d399" : "#fb7185", padding: "12px 16px", borderRadius: "99px", fontSize: "1.4rem", fontWeight: "800" }}>
                                  {res.statusKelulusan}
                                </span>
                                <div style={{ width: "90px", height: "90px", borderRadius: "50%", backgroundColor: res.predikat === 'A' || res.predikat === 'B' ? '#10b981' : res.predikat === 'C' ? '#f59e0b' : '#f43f5e', color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "3.5rem", fontWeight: "900", boxShadow: "0 10px 20px rgba(0,0,0,0.3)" }}>
                                  {res.predikat}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* SECTION 4: Grafik Performa Radar */}
                        <div style={{ backgroundColor: "#1e293b", padding: "30px", borderRadius: "20px", border: "1px solid #334155", flex: 1 }}>
                          <p style={{ color: "#38bdf8", fontSize: "1.1rem", margin: "0 0 20px 0", fontWeight: "800", letterSpacing: "1px", textTransform: "uppercase" }}>4. Grafik Performa</p>
                          {(() => {
                            const chartItems = [];
                            res.detailNilai.forEach(col => {
                              const aspectName = col.namaKomom || col.namaKolom || "";
                              if (col.isGroup && col.subDetail && col.subDetail.length > 0) {
                                col.subDetail.forEach(sub => {
                                  if (sub.nilaiAsli !== null && typeof sub.nilaiAsli === 'number') {
                                    chartItems.push({
                                      nama: `${aspectName} - ${sub.nama || "sub-komponen"}`,
                                      nilaiAsli: sub.nilaiAsli,
                                      bobot: sub.bobot,
                                      isSub: true
                                    });
                                  }
                                });
                              } else {
                                if (col.nilaiAsli !== null && typeof col.nilaiAsli === 'number') {
                                  chartItems.push({
                                    nama: aspectName,
                                    nilaiAsli: col.nilaiAsli,
                                    bobot: col.bobot,
                                    isSub: false
                                  });
                                }
                              }
                            });

                            if (chartItems.length < 3) {
                              return (
                                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px" }}>
                                  {chartItems.map((col, idx) => (
                                    <div key={idx} style={{ backgroundColor: "#0f172a", padding: "20px", borderRadius: "16px", border: "1px solid #334155", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                      <div>
                                        <h4 style={{ margin: 0, fontSize: "1.3rem", fontWeight: "700", color: "#e2e8f0" }}>{col.nama}</h4>
                                        <p style={{ margin: "6px 0 0 0", fontSize: "1rem", color: "#64748b", fontWeight: "600" }}>
                                          {col.isSub ? `sub-komponen (Bobot ${col.bobot}%)` : `Bobot ${col.bobot ?? 0}%`}
                                        </p>
                                      </div>
                                      <div style={{ 
                                        fontSize: "2.2rem", 
                                        fontWeight: "800", 
                                        color: col.nilaiAsli === null 
                                          ? "#475569" 
                                          : col.nilaiAsli === "Tuntas" || (typeof col.nilaiAsli === 'number' && col.nilaiAsli >= res.kkm)
                                            ? "#10b981" 
                                            : "#f43f5e" 
                                      }}>
                                        {col.nilaiAsli === null ? "-" : typeof col.nilaiAsli === "number" ? formatScore(col.nilaiAsli) : col.nilaiAsli}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              );
                            }
                            const N = chartItems.length;
                            const CX = 270, CY = 250, R = 200;
                            const toXY = (i, val) => {
                              const angle = (Math.PI * 2 * i) / N - Math.PI / 2;
                              const r = (val / 100) * R;
                              return [CX + r * Math.cos(angle), CY + r * Math.sin(angle)];
                            };
                            const gridLevels = [20, 40, 60, 80, 100];
                            return (
                              <div style={{ display: "flex", alignItems: "center", gap: "40px" }}>
                                <div style={{ flexShrink: 0 }}>
                                  <svg width="540" height="500" xmlns="http://www.w3.org/2000/svg">
                                    {gridLevels.map(level => (
                                      <polygon
                                        key={level}
                                        points={Array.from({ length: N }, (_, i) => {
                                          const angle = (Math.PI * 2 * i) / N - Math.PI / 2;
                                          const r = (level / 100) * R;
                                          return `${CX + r * Math.cos(angle)},${CY + r * Math.sin(angle)}`;
                                        }).join(" ")}
                                        fill="none" stroke={level === 100 ? "#475569" : "#1e3a5f"} strokeWidth={level === 100 ? "1.5" : "1"}
                                      />
                                    ))}
                                    {chartItems.map((_, i) => {
                                      const [x, y] = toXY(i, 100);
                                      return <line key={i} x1={CX} y1={CY} x2={x} y2={y} stroke="#334155" strokeWidth="1" />;
                                    })}
                                    <polygon
                                      points={chartItems.map((col, i) => toXY(i, col.nilaiAsli).join(",")).join(" ")}
                                      fill="rgba(59,130,246,0.2)" stroke="#3b82f6" strokeWidth="2.5"
                                    />
                                    {chartItems.map((col, i) => {
                                      const [x, y] = toXY(i, col.nilaiAsli);
                                      return <circle key={i} cx={x} cy={y} r="6" fill="#3b82f6" stroke="#f8fafc" strokeWidth="2.5" />;
                                    })}
                                    {chartItems.map((col, i) => {
                                      const [x, y] = toXY(i, col.nilaiAsli);
                                      const offsetY = y < CY ? -14 : 20;
                                      return <text key={i} x={x} y={y + offsetY} fill="#38bdf8" fontSize="16" fontWeight="800" textAnchor="middle">{typeof col.nilaiAsli === "number" ? formatScore(col.nilaiAsli) : col.nilaiAsli}</text>;
                                    })}
                                    {chartItems.map((col, i) => {
                                      const angle = (Math.PI * 2 * i) / N - Math.PI / 2;
                                      const lr = R + 38;
                                      const lx = CX + lr * Math.cos(angle);
                                      const ly = CY + lr * Math.sin(angle);
                                      const label = col.nama;
                                      const words = label.split(" ");
                                      const lineH = 18;
                                      return (
                                        <text key={i} x={lx} y={ly} fill="#cbd5e1" fontSize="15" fontWeight="600" textAnchor="middle" dominantBaseline="middle">
                                          {words.length <= 2 ? label : (
                                            <>
                                              <tspan x={lx} dy={`-${lineH/2}px`}>{words.slice(0, Math.ceil(words.length/2)).join(" ")}</tspan>
                                              <tspan x={lx} dy={`${lineH}px`}>{words.slice(Math.ceil(words.length/2)).join(" ")}</tspan>
                                            </>
                                          )}
                                        </text>
                                      );
                                    })}
                                    {gridLevels.map(level => (
                                      <text key={level} x={CX + 5} y={CY - (level / 100) * R + 5} fill="#475569" fontSize="12">{ level}</text>
                                    ))}
                                  </svg>
                                </div>
                                <div style={{ display: "flex", flexDirection: "column", gap: "14px", flex: 1 }}>
                                  <p style={{ color: "#64748b", fontSize: "0.95rem", fontWeight: "700", margin: "0 0 8px 0", textTransform: "uppercase", letterSpacing: "0.05em" }}>Legenda Aspek</p>
                                  {chartItems.map((col, i) => (
                                    <div key={i} style={{ 
                                      display: "flex", 
                                      alignItems: "center", 
                                      justifyContent: "space-between", 
                                      padding: "12px 16px", 
                                      backgroundColor: "#0f172a", 
                                      borderRadius: "12px", 
                                      border: `1px solid ${
                                        col.nilaiAsli === null 
                                          ? "#1e293b" 
                                          : col.nilaiAsli === "Tuntas" || (typeof col.nilaiAsli === 'number' && col.nilaiAsli >= res.kkm)
                                            ? "rgba(16,185,129,0.2)" 
                                            : "rgba(244,63,94,0.2)"
                                      }` 
                                    }}>
                                      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                                        <div style={{ 
                                          width: "10px", 
                                          height: "10px", 
                                          borderRadius: "50%", 
                                          backgroundColor: col.nilaiAsli === null 
                                            ? "#475569" 
                                            : col.nilaiAsli === "Tuntas" || (typeof col.nilaiAsli === 'number' && col.nilaiAsli >= res.kkm)
                                              ? "#10b981" 
                                              : "#f43f5e", 
                                          flexShrink: 0 
                                        }} />
                                        <div>
                                          <p style={{ margin: 0, fontSize: "1rem", color: "#cbd5e1", fontWeight: "600" }}>{col.nama}</p>
                                          <p style={{ margin: 0, fontSize: "0.85rem", color: "#475569", fontWeight: "500" }}>
                                            {col.isSub ? `sub-komponen (Bobot ${col.bobot}%)` : `Bobot ${col.bobot}%`}
                                          </p>
                                        </div>
                                      </div>
                                      <span style={{ 
                                        fontSize: "1.4rem", 
                                        fontWeight: "800", 
                                        color: col.nilaiAsli === null 
                                          ? "#475569" 
                                          : col.nilaiAsli === "Tuntas" || (typeof col.nilaiAsli === 'number' && col.nilaiAsli >= res.kkm)
                                            ? "#10b981" 
                                            : "#f43f5e" 
                                      }}>
                                        {col.nilaiAsli === null ? "-" : typeof col.nilaiAsli === "number" ? formatScore(col.nilaiAsli) : col.nilaiAsli}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            );
                          })()}
                        </div>

                        {/* SECTION 5: Rekap Presensi */}
                        {res.rekapPresensi && res.rekapPresensi.totalPertemuan > 0 && (
                          <div style={{ backgroundColor: "#1e293b", padding: "30px", borderRadius: "20px", border: "1px solid #334155" }}>
                            <p style={{ color: "#38bdf8", fontSize: "1.1rem", margin: "0 0 16px 0", fontWeight: "800", letterSpacing: "1px", textTransform: "uppercase" }}>5. Rekap Presensi Kehadiran</p>
                            
                            <div style={{ display: "flex", gap: "40px", alignItems: "center" }}>
                              {/* Summary badges */}
                              <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: "12px", flex: 1 }}>
                                <div style={{ backgroundColor: "rgba(16, 185, 129, 0.1)", border: "1px solid rgba(16, 185, 129, 0.2)", padding: "12px 6px", borderRadius: "12px", textAlign: "center" }}>
                                  <p style={{ margin: 0, fontSize: "0.85rem", color: "#34d399", fontWeight: "800" }}>HADIR</p>
                                  <h4 style={{ margin: "4px 0 0 0", fontSize: "1.8rem", fontWeight: "800", color: "#10b981" }}>{res.rekapPresensi.summary.H}</h4>
                                </div>
                                <div style={{ backgroundColor: "rgba(245, 158, 11, 0.1)", border: "1px solid rgba(245, 158, 11, 0.2)", padding: "12px 6px", borderRadius: "12px", textAlign: "center" }}>
                                  <p style={{ margin: 0, fontSize: "0.85rem", color: "#fbbf24", fontWeight: "800" }}>IZIN</p>
                                  <h4 style={{ margin: "4px 0 0 0", fontSize: "1.8rem", fontWeight: "800", color: "#f59e0b" }}>{res.rekapPresensi.summary.I}</h4>
                                </div>
                                <div style={{ backgroundColor: "rgba(59, 130, 246, 0.1)", border: "1px solid rgba(59, 130, 246, 0.2)", padding: "12px 6px", borderRadius: "12px", textAlign: "center" }}>
                                  <p style={{ margin: 0, fontSize: "0.85rem", color: "#60a5fa", fontWeight: "800" }}>SAKIT</p>
                                  <h4 style={{ margin: "4px 0 0 0", fontSize: "1.8rem", fontWeight: "800", color: "#3b82f6" }}>{res.rekapPresensi.summary.S}</h4>
                                </div>
                                <div style={{ backgroundColor: "rgba(239, 68, 68, 0.1)", border: "1px solid rgba(239, 68, 68, 0.2)", padding: "12px 6px", borderRadius: "12px", textAlign: "center" }}>
                                  <p style={{ margin: 0, fontSize: "0.85rem", color: "#f87171", fontWeight: "800" }}>ALFA</p>
                                  <h4 style={{ margin: "4px 0 0 0", fontSize: "1.8rem", fontWeight: "800", color: "#ef4444" }}>{res.rekapPresensi.summary.A}</h4>
                                </div>
                                <div style={{ backgroundColor: "rgba(59, 130, 246, 0.2)", border: "1px solid rgba(59, 130, 246, 0.3)", padding: "12px 6px", borderRadius: "12px", textAlign: "center", display: "flex", flexDirection: "column", justifyContent: "center" }}>
                                  <p style={{ margin: 0, fontSize: "0.75rem", color: "#38bdf8", fontWeight: "800" }}>PERSENTASE</p>
                                  <h4 style={{ margin: "4px 0 0 0", fontSize: "1.6rem", fontWeight: "800", color: "#38bdf8" }}>{res.rekapPresensi.persentase}%</h4>
                                </div>
                              </div>

                              <div style={{ width: "300px", color: "#cbd5e1", fontSize: "0.95rem", lineHeight: "1.4" }}>
                                <p style={{ margin: 0 }}>
                                  Total Pertemuan: <strong>{res.rekapPresensi.totalPertemuan}</strong> kali
                                </p>
                                <p style={{ margin: "4px 0 0 0" }}>
                                  Kehadiran dinilai dengan bobot dari guru sebesar <strong>{res.rekapPresensi.bobot}%</strong> dari nilai akhir.
                                </p>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Footer Info */}
                        <div style={{ marginTop: "auto", borderTop: "2px solid #334155", paddingTop: "20px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <div>
                            <p style={{ margin: 0, color: "#64748b", fontSize: "1.1rem", fontWeight: "600" }}>Dicetak pada: {new Date().toLocaleDateString('id-ID', { year: 'numeric', month: 'long', day: 'numeric' })}</p>
                            <p style={{ margin: "4px 0 0 0", color: "#475569", fontSize: "0.95rem", fontWeight: "500" }}>* Dokumen ini valid sebagai informasi pencapaian sementara/akhir.</p>
                          </div>
                          <div style={{ textAlign: "right" }}>
                            <p style={{ margin: 0, color: "#475569", fontSize: "1.1rem", fontWeight: "900", letterSpacing: "3px" }}>GENERATED BY CEKNILAI APP</p>
                            <p style={{ margin: "4px 0 0 0", color: "#475569", fontSize: "0.95rem", fontWeight: "600", fontStyle: "italic" }}>Crafted by NIAL</p>
                          </div>
                        </div>

                      </div>
                    </div>
                    </Fragment>
                  );
                })}
              </div>
            )}
              </>
            )}

          </div>
        )}
      </main>


      </div>

      {/* Modal Preview Gambar (Global to Portal) */}
      {generatedImage && (
        <div
          onClick={() => setGeneratedImage(null)}
          style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.85)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 9999, backdropFilter: "blur(8px)", padding: "16px" }}
          className="animate-fade-in"
        >
          <div onClick={(e) => e.stopPropagation()} style={{ display: "flex", flexDirection: "column", gap: "12px", alignItems: "center", width: "100%", maxWidth: "560px" }}>
            
            <div style={{ position: "relative", width: "100%", maxHeight: "75vh", overflow: "auto", borderRadius: "16px", boxShadow: "0 20px 50px rgba(0,0,0,0.5)", border: "1px solid rgba(255,255,255,0.1)", display: "flex", justifyContent: "center" }}>
              <img src={generatedImage.url} alt="Pratinjau Rapor" style={{ width: "100%", objectFit: "contain" }} />
            </div>

            <div style={{ display: "flex", gap: "16px", width: "100%", justifyContent: "center" }}>
              <button 
                onClick={() => setGeneratedImage(null)} 
                className="btn btn-secondary" 
                style={{ padding: "14px 24px", borderRadius: "99px", flex: 1, fontSize: "1rem", fontWeight: "700" }}
              >
                Tutup
              </button>
              <a 
                href={generatedImage.url} 
                download={generatedImage.filename} 
                onClick={() => setGeneratedImage(null)}
                className="btn btn-primary" 
                style={{ padding: "14px 24px", borderRadius: "99px", backgroundColor: "#10b981", borderColor: "#10b981", textDecoration: "none", flex: 2, textAlign: "center", fontSize: "1rem", fontWeight: "700" }}
              >
                💾 Unduh ke Perangkat
              </a>
            </div>

          </div>
        </div>
      )}

      
      {/* ===================== STUDENT MODALS ===================== */}
      {(() => {
        const activeRes = results && activeClassId ? results.find(r => r.kelasId === activeClassId) : null;
        if (!activeRes) return null;
        
        let displayNilaiAkhir = activeRes.nilaiAkhir;
        let displayPredikat = activeRes.predikat;
        const remCfg = getRemedialConfig(activeRes.skema);
        const simItems = [];

        activeRes.detailNilai.forEach((col) => {
          if (col.isPresensi) return;
          if (col.isGroup && col.subDetail?.length > 0) {
            col.subDetail.forEach((sub) => {
              const subInfoItem = {
                ...sub,
                kelasId: activeRes.kelasId,
                kolomId: col.kolomId,
                namaKolom: sub.nama,
                isSub: true,
                parentName: col.namaKolom,
                parentBobot: col.bobot,
              };
              const isBlankSub =
                sub.nilaiAsli === null || sub.nilaiAsli === "-" || sub.nilaiAsli === "";
              const isBelowKkmSub =
                !col.isTersembunyi &&
                typeof sub.nilaiAsli === "number" &&
                sub.nilaiAsli < activeRes.kkm;
              if (isBlankSub) {
                simItems.push({
                  simKey: `${col.kolomId}__${sub.subId}`,
                  mode: "blank",
                  title: `${col.namaKolom} › ${sub.nama}`,
                  subtitle:
                    col.hitungMetode === "persentase"
                      ? `Porsi ${sub.bobot || 0}% di grup (${col.bobot}% total)`
                      : `Bagian dari ${col.namaKolom} (${col.bobot}% total)`,
                  itemRef: subInfoItem,
                });
              } else if (isBelowKkmSub) {
                simItems.push({
                  simKey: `${col.kolomId}__${sub.subId}`,
                  mode: "remedial",
                  currentVal: sub.nilaiAsli,
                  originalGrade: sub.remedial?.nilaiAwal ?? sub.nilaiAsli,
                  title: `${col.namaKolom} › ${sub.nama}`,
                  subtitle: `Remedial (KKM ${activeRes.kkm}) • Bobot grup ${col.bobot}%`,
                  itemRef: subInfoItem,
                });
              }
            });
          } else {
            const colInfoItem = { ...col, kelasId: activeRes.kelasId };
            const isBlankCol =
              col.nilaiAsli === null || col.nilaiAsli === "-" || col.nilaiAsli === "";
            const isBelowKkmCol =
              !col.isTersembunyi &&
              typeof col.nilaiAsli === "number" &&
              col.nilaiAsli < activeRes.kkm;
            if (isBlankCol) {
              simItems.push({
                simKey: col.kolomId,
                mode: "blank",
                title: col.namaKolom,
                subtitle: `Bobot: ${col.bobot}%`,
                itemRef: colInfoItem,
              });
            } else if (isBelowKkmCol) {
              simItems.push({
                simKey: col.kolomId,
                mode: "remedial",
                currentVal: col.nilaiAsli,
                originalGrade: col.remedial?.nilaiAwal ?? col.nilaiAsli,
                title: col.namaKolom,
                subtitle: `Remedial (KKM ${activeRes.kkm}) • Bobot ${col.bobot}%`,
                itemRef: colInfoItem,
              });
            }
          }
        });

        const hasRemedialSimItems = simItems.some((it) => it.mode === "remedial");

        const evalSimulatedFinal = (candidateScores) => {
          let simTotalNilai = 0;
          let simTotalBobot = 0;

          activeRes.detailNilai.forEach((col) => {
            let scoreVal = null;
            if (col.isGroup && col.subDetail?.length > 0) {
              let subSum = 0;
              let subWeight = 0;
              let subCount = 0;
              col.subDetail.forEach((sub) => {
                const rawSub = sub.nilaiAsli;
                const simStr = candidateScores[`${col.kolomId}__${sub.subId}`];
                let sVal = null;
                if (typeof rawSub === "number" && !isNaN(rawSub)) {
                  if (
                    !col.isPresensi &&
                    !col.isTersembunyi &&
                    rawSub < remCfg.kkm &&
                    simStr !== undefined &&
                    simStr !== ""
                  ) {
                    const baseOrig = sub.remedial?.nilaiAwal ?? rawSub;
                    sVal = computeRemedialOrPengayaanFinal({
                      nilaiAwal: baseOrig,
                      tesInput: Number(simStr),
                      kkm: remCfg.kkm,
                      remedialPolicy: remCfg.remedialPolicy,
                      effectiveMaxCap: remCfg.effectiveMaxCap,
                    }).finalVal;
                  } else {
                    sVal = rawSub;
                  }
                } else {
                  sVal = simStr !== undefined && simStr !== "" ? Number(simStr) : 0;
                }
                if (col.hitungMetode === "persentase") {
                  subSum += sVal * (sub.bobot || 0);
                  subWeight += (sub.bobot || 0);
                } else {
                  subSum += sVal;
                }
                subCount++;
              });
              if (subCount > 0) {
                scoreVal = col.hitungMetode === "persentase"
                  ? (subWeight > 0 ? subSum / subWeight : 0)
                  : (subSum / subCount);
              }
            } else {
              const simStr = candidateScores[col.kolomId];
              if (typeof col.nilaiAsli === "number" && !isNaN(col.nilaiAsli)) {
                if (
                  !col.isPresensi &&
                  !col.isTersembunyi &&
                  col.nilaiAsli < remCfg.kkm &&
                  simStr !== undefined &&
                  simStr !== ""
                ) {
                  const baseOrig = col.remedial?.nilaiAwal ?? col.nilaiAsli;
                  scoreVal = computeRemedialOrPengayaanFinal({
                    nilaiAwal: baseOrig,
                    tesInput: Number(simStr),
                    kkm: remCfg.kkm,
                    remedialPolicy: remCfg.remedialPolicy,
                    effectiveMaxCap: remCfg.effectiveMaxCap,
                  }).finalVal;
                } else {
                  scoreVal = col.nilaiAsli;
                }
              } else if (
                col.nilaiAsli === null ||
                col.nilaiAsli === "-" ||
                col.nilaiAsli === ""
              ) {
                scoreVal = simStr !== undefined && simStr !== "" ? Number(simStr) : 0;
              } else {
                scoreVal = col.nilaiAsli;
              }
            }
            if (typeof scoreVal === 'number' && !isNaN(scoreVal)) {
              simTotalNilai += (scoreVal * (col.bobot / 100));
              simTotalBobot += col.bobot;
            }
          });

          if (simTotalBobot <= 0) return null;
          const baseNormalized = (simTotalNilai / simTotalBobot) * 100;
          const bonusPts =
            activeRes.skema?.enableBonusStars && activeRes.skema?.bonusStarsAddToFinal !== false
              ? Number(activeRes.bonusPoints) || 0
              : 0;
          const clamped = Math.min(remCfg.effectiveMaxCap, Math.max(0, baseNormalized + bonusPts));
          return roundScore(clamped);
        };

        let goalPlan = null;
        if (isSimulatorOpen) {
          const simFinal = evalSimulatedFinal(simulationScores);
          if (simFinal !== null) {
            displayNilaiAkhir = simFinal;
            const skema = activeRes.skema || {};
            displayPredikat = skema.statusD || 'D';
            if (displayNilaiAkhir >= skema.A) displayPredikat = skema.statusA || 'A';
            else if (displayNilaiAkhir >= skema.B) displayPredikat = skema.statusB || 'B';
            else if (displayNilaiAkhir >= skema.C) displayPredikat = skema.statusC || 'C';
            else if (displayNilaiAkhir >= skema.D) displayPredikat = skema.statusD || 'D';
          }

          if (simItems.length > 0) {
            const targetVal = Number(simTargetScore) || Number(activeRes.kkm) || 75;
            const all100 = {};
            simItems.forEach((it) => { all100[it.simKey] = "100"; });
            const maxPossible = evalSimulatedFinal(all100) ?? 0;

            const findMinInt = (buildMapFn) => {
              if ((evalSimulatedFinal(buildMapFn(100)) ?? 0) < targetVal) return null;
              let lo = 0, hi = 100, ans = 100;
              while (lo <= hi) {
                const mid = Math.floor((lo + hi) / 2);
                const val = evalSimulatedFinal(buildMapFn(mid)) ?? 0;
                if (val >= targetVal) {
                  ans = mid;
                  hi = mid - 1;
                } else {
                  lo = mid + 1;
                }
              }
              return ans;
            };

            const uniformMin = findMinInt((x) => {
              const m = {};
              simItems.forEach((it) => { m[it.simKey] = String(x); });
              return m;
            });

            const singlePaths = simItems
              .map((it) => {
                const minNeeded = findMinInt((x) => ({ [it.simKey]: String(x) }));
                return minNeeded !== null ? { ...it, minNeeded } : null;
              })
              .filter(Boolean)
              .sort((a, b) => a.minNeeded - b.minNeeded);

            const belowKkmItems = [];
            (activeRes.detailNilai || []).forEach((col) => {
              if (col.isGroup && col.subDetail?.length > 0) {
                col.subDetail.forEach((sub) => {
                  if (typeof sub.nilaiAsli === "number" && sub.nilaiAsli < activeRes.kkm) {
                    belowKkmItems.push(`${col.namaKolom} › ${sub.nama} (${formatScore(sub.nilaiAsli)})`);
                  }
                });
              } else if (typeof col.nilaiAsli === "number" && col.nilaiAsli < activeRes.kkm) {
                belowKkmItems.push(`${col.namaKolom} (${formatScore(col.nilaiAsli)})`);
              }
            });

            goalPlan = {
              targetVal,
              maxPossible,
              uniformMin,
              singlePaths,
              belowKkmItems,
            };
          }
        }

        const handleSimulationChange = (simKey, val) => {
          if (val === "") {
            setSimulationScores(prev => ({ ...prev, [simKey]: "" }));
            return;
          }
          const clean = val.replace(/[^0-9]/g, "").slice(0, 3);
          const clamped = clean !== "" && Number(clean) > 100 ? "100" : clean;
          setSimulationScores(prev => ({ ...prev, [simKey]: clamped }));
        };

        return (
          <>
                      {/* Simulator Modal Pop-up */}
                      {isSimulatorOpen && (
                        <div
                          onClick={() => setIsSimulatorOpen(false)}
                          style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.55)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1150, backdropFilter: "blur(4px)", padding: "12px" }}
                          className="animate-fade-in"
                        >
                          <div onClick={(e) => e.stopPropagation()} className="glass-card portal-modal-card" style={{ width: "100%", maxWidth: "520px", display: "flex", flexDirection: "column", gap: "12px", position: "relative", backgroundColor: "var(--bg-primary)", maxHeight: "90dvh", overflow: "hidden" }}>
                            <button aria-label="Tutup simulasi target" onClick={() => setIsSimulatorOpen(false)} style={{ position: "absolute", top: "12px", right: "12px", background: "none", border: "none", fontSize: "1.2rem", cursor: "pointer", color: "var(--text-muted)", minWidth: "36px", minHeight: "36px" }}>✕</button>
                            
                            <div style={{ textAlign: "center", flexShrink: 0 }}>
                              <span style={{ fontSize: "1.7rem" }}>🎯</span>
                              <h3 style={{ fontSize: "1.18rem", fontWeight: "800", color: "var(--primary)", marginTop: "4px", marginBottom: "4px" }}>Rencana &amp; Simulasi Nilai</h3>
                              <p style={{ color: "var(--text-secondary)", fontSize: "0.8rem", lineHeight: "1.4", margin: 0 }}>
                                Hitung nilai minimal yang dibutuhkan untuk mencapai target atau uji angka secara manual.
                              </p>
                            </div>

                            {/* Mode Switcher */}
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px", padding: "4px", borderRadius: "10px", backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border-color)", flexShrink: 0 }}>
                              <button
                                type="button"
                                onClick={() => setSimMode("goal")}
                                style={{
                                  padding: "7px 10px",
                                  borderRadius: "7px",
                                  border: "none",
                                  fontSize: "0.78rem",
                                  fontWeight: "700",
                                  cursor: "pointer",
                                  backgroundColor: simMode === "goal" ? "var(--primary)" : "transparent",
                                  color: simMode === "goal" ? "#ffffff" : "var(--text-secondary)",
                                }}
                              >
                                🎯 Targetkan Nilai
                              </button>
                              <button
                                type="button"
                                onClick={() => setSimMode("manual")}
                                style={{
                                  padding: "7px 10px",
                                  borderRadius: "7px",
                                  border: "none",
                                  fontSize: "0.78rem",
                                  fontWeight: "700",
                                  cursor: "pointer",
                                  backgroundColor: simMode === "manual" ? "var(--primary)" : "transparent",
                                  color: simMode === "manual" ? "#ffffff" : "var(--text-secondary)",
                                }}
                              >
                                ✏️ Isi Manual
                              </button>
                            </div>

                            {simMode === "goal" ? (
                              <div style={{ display: "flex", flexDirection: "column", gap: "12px", flex: 1, minHeight: 0, overflowY: "auto", paddingRight: "2px" }}>
                                <div style={{ padding: "12px 14px", borderRadius: "10px", backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border-color)", display: "flex", flexDirection: "column", gap: "8px" }}>
                                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                    <span style={{ fontSize: "0.78rem", fontWeight: "700", color: "var(--text-secondary)" }}>Target Nilai Akhir Anda:</span>
                                    <strong style={{ fontSize: "1.25rem", fontWeight: "800", color: "var(--primary)" }}>{simTargetScore}</strong>
                                  </div>
                                  <input
                                    type="range"
                                    min={50}
                                    max={100}
                                    value={simTargetScore}
                                    onChange={(e) => setSimTargetScore(Number(e.target.value))}
                                    style={{ width: "100%", accentColor: "var(--primary)" }}
                                  />
                                  <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                                    {Array.from(new Set([Number(activeRes.kkm) || 75, 80, 85, 90])).sort((a, b) => a - b).map((preset) => (
                                      <button
                                        key={preset}
                                        type="button"
                                        onClick={() => setSimTargetScore(preset)}
                                        style={{
                                          padding: "4px 10px",
                                          fontSize: "0.72rem",
                                          fontWeight: "700",
                                          borderRadius: "999px",
                                          border: simTargetScore === preset ? "1px solid var(--primary)" : "1px solid var(--border-color)",
                                          backgroundColor: simTargetScore === preset ? "var(--primary-glow)" : "var(--bg-primary)",
                                          color: simTargetScore === preset ? "var(--primary)" : "var(--text-secondary)",
                                          cursor: "pointer",
                                        }}
                                      >
                                        {preset === Number(activeRes.kkm) ? `KKM (${preset})` : preset}
                                      </button>
                                    ))}
                                  </div>
                                </div>

                                {!goalPlan ? (
                                  <div style={{ padding: "16px", borderRadius: "10px", backgroundColor: "var(--bg-secondary)", fontSize: "0.82rem", color: "var(--text-secondary)", textAlign: "center" }}>
                                    Seluruh komponen nilai di kelas ini sudah terisi.
                                  </div>
                                ) : (
                                  <>
                                    {goalPlan.uniformMin !== null ? (
                                      <div style={{ padding: "12px 14px", borderRadius: "10px", backgroundColor: "rgba(16, 185, 129, 0.08)", border: "1px solid rgba(16, 185, 129, 0.3)", display: "flex", flexDirection: "column", gap: "8px" }}>
                                        <div style={{ fontSize: "0.82rem", fontWeight: "800", color: "#059669" }}>
                                          ✅ Target {goalPlan.targetVal} Bisa Dicapai!
                                        </div>
                                        <p style={{ margin: 0, fontSize: "0.8rem", color: "var(--text-primary)", lineHeight: 1.5 }}>
                                          Opsi paling seimbang: cukup raih rata-rata minimal <strong>{goalPlan.uniformMin}</strong> di setiap komponen tersisa ({simItems.length} bagian).
                                        </p>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const next = {};
                                            simItems.forEach((it) => { next[it.simKey] = String(goalPlan.uniformMin); });
                                            setSimulationScores(next);
                                            setSimMode("manual");
                                          }}
                                          className="btn btn-primary"
                                          style={{ padding: "7px 12px", fontSize: "0.78rem", fontWeight: "700", alignSelf: "flex-start" }}
                                        >
                                          ✨ Terapkan ke Simulasi Manual
                                        </button>
                                      </div>
                                    ) : (
                                      <div style={{ padding: "12px 14px", borderRadius: "10px", backgroundColor: "rgba(245, 158, 11, 0.1)", border: "1px solid rgba(245, 158, 11, 0.35)", display: "flex", flexDirection: "column", gap: "6px" }}>
                                        <div style={{ fontSize: "0.82rem", fontWeight: "800", color: "#b45309" }}>
                                          ⚠️ Target {goalPlan.targetVal} Belum Tercapai dari Simulasi Saat Ini
                                        </div>
                                        <p style={{ margin: 0, fontSize: "0.78rem", color: "var(--text-secondary)", lineHeight: 1.5 }}>
                                          Jika semua komponen tersisa maupun remedial mendapat nilai tes 100
                                          {hasRemedialSimItems
                                            ? ` (dengan aturan kelas "${REMEDIAL_POLICY_LABELS[remCfg.remedialPolicy] || remCfg.remedialPolicy}")`
                                            : ""}, nilai akhir maksimal Anda adalah <strong>{goalPlan.maxPossible}</strong>.
                                          {goalPlan.belowKkmItems.length > 0 && (
                                            <> Diskusikan peluang perbaikan tambahan dengan guru untuk: <strong>{goalPlan.belowKkmItems.slice(0, 2).join(", ")}</strong>.</>
                                          )}
                                        </p>
                                      </div>
                                    )}

                                    {goalPlan.singlePaths.length > 0 && (
                                      <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                                        <div style={{ fontSize: "0.75rem", fontWeight: "800", color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                                          💡 Jalur Fokus 1 Komponen:
                                        </div>
                                        {goalPlan.singlePaths.map((p) => (
                                          <div key={p.simKey} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", padding: "9px 12px", borderRadius: "8px", backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border-color)" }}>
                                            <div style={{ minWidth: 0, flex: 1 }}>
                                              <div style={{ fontSize: "0.82rem", fontWeight: "700", color: "var(--text-primary)" }}>{p.title}</div>
                                              <div style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>{p.subtitle}</div>
                                            </div>
                                            <span style={{ fontSize: "0.78rem", fontWeight: "800", padding: "3px 9px", borderRadius: "999px", backgroundColor: "var(--primary-glow)", color: "var(--primary)", whiteSpace: "nowrap" }}>
                                              Min. {p.minNeeded}
                                            </span>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </>
                                )}
                              </div>
                            ) : (
                              <>
                                <div style={{ background: "var(--primary-glow)", padding: "12px", borderRadius: "var(--radius-sm)", textAlign: "center", border: "1px solid rgba(59, 130, 246, 0.2)", flexShrink: 0 }}>
                                  <span style={{ fontSize: "0.72rem", color: "var(--text-muted)", fontWeight: "700" }}>PROYEKSI NILAI AKHIR AKTUAL</span>
                                  <h3 style={{ fontSize: "2.2rem", fontWeight: "800", color: "var(--primary)", margin: "4px 0", lineHeight: 1 }}>{displayNilaiAkhir !== null && displayNilaiAkhir !== undefined ? formatScore(displayNilaiAkhir) : "-"}</h3>
                                  <span className="badge badge-primary" style={{ fontSize: "0.7rem" }}>PREDIKAT: {displayPredikat ?? "-"}</span>
                                  {hasRemedialSimItems && (
                                    <div style={{ marginTop: "6px", fontSize: "0.7rem", fontWeight: "600", color: "var(--text-secondary)" }}>
                                      Aturan remedial kelas: <strong>{REMEDIAL_POLICY_LABELS[remCfg.remedialPolicy] || remCfg.remedialPolicy}</strong> (KKM {remCfg.kkm})
                                    </div>
                                  )}
                                </div>

                                <div style={{ display: "flex", flexDirection: "column", gap: "8px", flex: 1, minHeight: 0, overflowY: "auto", paddingRight: "4px" }}>
                                  {simItems.map((item) => {
                                    const rawSimStr = simulationScores[item.simKey] || "";
                                    const simNum = rawSimStr !== "" && !isNaN(Number(rawSimStr)) ? Number(rawSimStr) : null;
                                    const remResult =
                                      item.mode === "remedial" && simNum !== null
                                        ? computeRemedialOrPengayaanFinal({
                                            nilaiAwal: item.originalGrade,
                                            tesInput: simNum,
                                            kkm: remCfg.kkm,
                                            remedialPolicy: remCfg.remedialPolicy,
                                            effectiveMaxCap: remCfg.effectiveMaxCap,
                                          }).finalVal
                                        : null;
                                    return (
                                      <div key={item.simKey} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", padding: "10px 12px", border: "1px solid var(--border-color)", borderRadius: "var(--radius-sm)", background: "var(--bg-secondary)" }}>
                                        <div style={{ minWidth: 0, flex: 1 }}>
                                          <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                                            <h4 style={{ fontSize: "0.86rem", fontWeight: "700", margin: 0, wordBreak: "break-word" }}>{item.title}</h4>
                                            <span
                                              style={{
                                                fontSize: "0.62rem",
                                                fontWeight: "800",
                                                padding: "1px 6px",
                                                borderRadius: "999px",
                                                backgroundColor: item.mode === "remedial" ? "rgba(239,68,68,0.12)" : "rgba(245,158,11,0.14)",
                                                color: item.mode === "remedial" ? "#dc2626" : "#b45309",
                                              }}
                                            >
                                              {item.mode === "remedial"
                                                ? `Remedial • Saat ini: ${formatScore(item.currentVal)}`
                                                : "Kosong"}
                                            </span>
                                          </div>
                                          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginTop: "2px" }}>
                                            <span style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>{item.subtitle}</span>
                                            {remResult !== null && (
                                              <span style={{ fontSize: "0.68rem", fontWeight: "800", color: "#7c3aed" }}>
                                                ➔ Masuk {formatScore(remResult)}
                                              </span>
                                            )}
                                            {!hideStudentPrivacy && item.itemRef && (
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setIsSimulatorOpen(false);
                                                  openKlarifikasiForItem(activeRes.kelasId, item.itemRef);
                                                }}
                                                style={{
                                                  background: "none",
                                                  border: "none",
                                                  padding: 0,
                                                  fontSize: "0.68rem",
                                                  fontWeight: "700",
                                                  color: "var(--primary)",
                                                  cursor: "pointer",
                                                }}
                                              >
                                                📩 Ajukan
                                              </button>
                                            )}
                                          </div>
                                        </div>
                                        <input
                                          type="text"
                                          inputMode="numeric"
                                          pattern="[0-9]*"
                                          maxLength={3}
                                          placeholder={item.mode === "remedial" ? "Tes" : "0–100"}
                                          value={rawSimStr}
                                          onChange={(e) => handleSimulationChange(item.simKey, e.target.value)}
                                          style={{ padding: "8px 10px", borderRadius: "6px", border: "1px solid var(--primary)", background: "var(--bg-primary)", color: "var(--text-primary)", fontWeight: "700", width: "92px", textAlign: "center", fontSize: "0.9rem", outline: "none", flexShrink: 0 }}
                                        />
                                      </div>
                                    );
                                  })}
                                </div>
                                
                                <button type="button" onClick={() => setSimulationScores({})} className="btn btn-secondary" style={{ width: "100%", padding: "10px", fontSize: "0.85rem", flexShrink: 0 }}>Reset Simulasi</button>
                              </>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Attendance Recap Modal Pop-up */}
                      {isPresensiOpen && activeRes.rekapPresensi && activeRes.rekapPresensi.totalPertemuan > 0 && (
                        <div
                          onClick={() => setIsPresensiOpen(false)}
                          style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.55)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1150, backdropFilter: "blur(4px)", padding: "12px" }}
                          className="animate-fade-in"
                        >
                          <div onClick={(e) => e.stopPropagation()} className="glass-card portal-modal-card" style={{ width: "100%", maxWidth: "600px", display: "flex", flexDirection: "column", gap: "12px", position: "relative", backgroundColor: "var(--bg-primary)", maxHeight: "90dvh", overflow: "hidden" }}>
                            <button aria-label="Tutup rekap presensi" onClick={() => setIsPresensiOpen(false)} style={{ position: "absolute", top: "12px", right: "12px", background: "none", border: "none", fontSize: "1.2rem", cursor: "pointer", color: "var(--text-muted)", zIndex: 10, minWidth: "36px", minHeight: "36px" }}>✕</button>
                            
                            <div style={{ textAlign: "center", flexShrink: 0 }}>
                              <span style={{ fontSize: "1.8rem" }}>📅</span>
                              <h3 style={{ fontSize: "1.2rem", fontWeight: "800", color: "var(--primary)", marginTop: "6px", marginBottom: "4px" }}>Rekap Presensi Kehadiran</h3>
                              <p style={{ color: "var(--text-secondary)", fontSize: "0.82rem", lineHeight: "1.45", margin: 0 }}>Detail catatan kehadiran Anda selama semester ini.</p>
                            </div>
                            
                            {/* Attendance Summary Cards */}
                            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(75px, 1fr))", gap: "6px", textAlign: "center", flexShrink: 0 }}>
                              <div style={{ background: "rgba(16, 185, 129, 0.1)", border: "1px solid rgba(16, 185, 129, 0.2)", padding: "8px 3px", borderRadius: "var(--radius-sm)" }}>
                                <div style={{ fontSize: "0.62rem", color: "var(--success)", fontWeight: "800" }}>HADIR</div>
                                <div style={{ fontSize: "1.1rem", fontWeight: "800", color: "var(--success)" }}>{activeRes.rekapPresensi.summary.H}</div>
                              </div>
                              <div style={{ background: "rgba(245, 158, 11, 0.1)", border: "1px solid rgba(245, 158, 11, 0.2)", padding: "8px 3px", borderRadius: "var(--radius-sm)" }}>
                                <div style={{ fontSize: "0.62rem", color: "var(--warning)", fontWeight: "800" }}>IZIN</div>
                                <div style={{ fontSize: "1.1rem", fontWeight: "800", color: "var(--warning)" }}>{activeRes.rekapPresensi.summary.I}</div>
                              </div>
                              <div style={{ background: "rgba(59, 130, 246, 0.1)", border: "1px solid rgba(59, 130, 246, 0.2)", padding: "8px 3px", borderRadius: "var(--radius-sm)" }}>
                                <div style={{ fontSize: "0.62rem", color: "#3b82f6", fontWeight: "800" }}>SAKIT</div>
                                <div style={{ fontSize: "1.1rem", fontWeight: "800", color: "#3b82f6" }}>{activeRes.rekapPresensi.summary.S}</div>
                              </div>
                              <div style={{ background: "rgba(139, 92, 246, 0.1)", border: "1px solid rgba(139, 92, 246, 0.2)", padding: "8px 3px", borderRadius: "var(--radius-sm)" }}>
                                <div style={{ fontSize: "0.62rem", color: "#8b5cf6", fontWeight: "800" }}>DISPEN</div>
                                <div style={{ fontSize: "1.1rem", fontWeight: "800", color: "#8b5cf6" }}>{activeRes.rekapPresensi.summary.D || 0}</div>
                              </div>
                              <div style={{ background: "rgba(239, 68, 68, 0.1)", border: "1px solid rgba(239, 68, 68, 0.2)", padding: "8px 3px", borderRadius: "var(--radius-sm)" }}>
                                <div style={{ fontSize: "0.62rem", color: "var(--danger)", fontWeight: "800" }}>ALPHA</div>
                                <div style={{ fontSize: "1.1rem", fontWeight: "800", color: "var(--danger)" }}>{activeRes.rekapPresensi.summary.A}</div>
                              </div>
                              <div style={{ background: "var(--primary-glow)", border: "1px solid rgba(59, 130, 246, 0.2)", padding: "8px 3px", borderRadius: "var(--radius-sm)", display: "flex", flexDirection: "column", justifyContent: "center" }}>
                                <div style={{ fontSize: "0.6rem", color: "var(--primary)", fontWeight: "800" }}>HADIR %</div>
                                <div style={{ fontSize: "1.05rem", fontWeight: "800", color: "var(--primary)" }}>{activeRes.rekapPresensi.persentase}%</div>
                              </div>
                            </div>

                            {/* Meeting list */}
                            <div style={{ flex: 1, minHeight: 0, overflowY: "auto", overflowX: "auto" }}>
                              <table className="premium-table" style={{ fontSize: "0.84rem", width: "100%" }}>
                                <thead>
                                  <tr>
                                    <th>Pertemuan</th>
                                    <th>Tanggal</th>
                                    <th>Materi</th>
                                    <th style={{ textAlign: "center" }}>Status</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {activeRes.rekapPresensi.detail.map((p, idx) => (
                                    <tr key={p.pertemuanId || idx}>
                                      <td style={{ fontWeight: "700" }}>{p.nama}</td>
                                      <td style={{ whiteSpace: "nowrap" }}>{p.tanggal ? new Date(p.tanggal).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }) : "-"}</td>
                                      <td style={{ color: "var(--text-secondary)" }}>{p.materi || "—"}</td>
                                      <td style={{ textAlign: "center" }}>
                                        <span style={{ 
                                          fontWeight: "800", 
                                          fontSize: "0.85rem",
                                          padding: "2px 8px",
                                          borderRadius: "4px",
                                          backgroundColor: 
                                            p.status === 'H' ? "rgba(16, 185, 129, 0.15)" :
                                            p.status === 'I' ? "rgba(245, 158, 11, 0.15)" :
                                            p.status === 'S' ? "rgba(59, 130, 246, 0.15)" :
                                            p.status === 'D' ? "rgba(139, 92, 246, 0.15)" :
                                            p.status === 'A' ? "rgba(239, 68, 68, 0.15)" : "rgba(255,255,255,0.05)",
                                          color:
                                            p.status === 'H' ? "var(--success)" :
                                            p.status === 'I' ? "var(--warning)" :
                                            p.status === 'S' ? "#3b82f6" :
                                            p.status === 'D' ? "#8b5cf6" :
                                            p.status === 'A' ? "var(--danger)" : "var(--text-muted)"
                                        }}>
                                          {p.status}
                                        </span>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                            
                            <button type="button" onClick={() => setIsPresensiOpen(false)} className="btn btn-secondary" style={{ width: "100%", padding: "10px", fontSize: "0.85rem", flexShrink: 0 }}>Tutup</button>
                          </div>
                        </div>
                      )}
          </>
        );
      })()}


      {/* MODAL: INFORMASI BOBOT & PENJELASAN KOMPONEN NILAI */}
      {infoModalItem && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(0,0,0,0.55)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            backdropFilter: "blur(4px)",
            padding: "16px"
          }}
          className="animate-fade-in"
          onClick={() => setInfoModalItem(null)}
        >
          <div
            className="glass-card"
            style={{
              width: "100%",
              maxWidth: "460px",
              padding: "24px",
              display: "flex",
              flexDirection: "column",
              gap: "14px",
              position: "relative",
              backgroundColor: "var(--bg-primary)",
              maxHeight: "90vh",
              overflowY: "auto"
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Close button */}
            <button
              onClick={() => setInfoModalItem(null)}
              style={{
                position: "absolute",
                top: "14px",
                right: "14px",
                background: "none",
                border: "none",
                fontSize: "1.2rem",
                cursor: "pointer",
                color: "var(--text-muted)",
                padding: "4px"
              }}
              aria-label="Tutup"
            >
              ✕
            </button>

            {/* Header */}
            <div style={{ display: "flex", alignItems: "flex-start", gap: "12px", borderBottom: "1px solid var(--border-color)", paddingBottom: "12px" }}>
              <div style={{
                width: "40px",
                height: "40px",
                borderRadius: "10px",
                backgroundColor: "var(--primary-glow)",
                color: "var(--primary)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "1.2rem",
                fontWeight: "800",
                flexShrink: 0
              }}>
                !
              </div>
              <div>
                <span style={{ fontSize: "0.7rem", color: "var(--text-muted)", fontWeight: "700", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                  Informasi Komponen Nilai
                </span>
                <h4 style={{ margin: "2px 0 0 0", fontSize: "1.1rem", fontWeight: "800", color: "var(--text-primary)" }}>
                  {infoModalItem.namaKolom || infoModalItem.nama}
                </h4>
                {infoModalItem.parentName && (
                  <p style={{ margin: "2px 0 0 0", fontSize: "0.75rem", color: "var(--primary)", fontWeight: "600" }}>
                    Bagian dari: {infoModalItem.parentName}
                  </p>
                )}
              </div>
            </div>

            {/* Card 1: Porsi Bobot Komponen */}
            <div style={{
              backgroundColor: "var(--bg-secondary)",
              padding: "12px 14px",
              borderRadius: "10px",
              border: "1px solid var(--border-color)",
              display: "flex",
              flexDirection: "column",
              gap: "6px"
            }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: "0.82rem", fontWeight: "700", color: "var(--text-primary)" }}>
                  ⚖️ Bobot Komponen
                </span>
                <span style={{
                  fontSize: "0.85rem",
                  fontWeight: "800",
                  color: "var(--primary)",
                  backgroundColor: "var(--primary-glow)",
                  padding: "2px 10px",
                  borderRadius: "99px",
                  border: "1px solid rgba(59, 130, 246, 0.25)"
                }}>
                  {infoModalItem.bobot != null ? `${infoModalItem.bobot}%` : (infoModalItem.parentBobot != null ? `Bagian dari ${infoModalItem.parentBobot}%` : "—")}
                </span>
              </div>
              <p style={{ margin: 0, fontSize: "0.76rem", color: "var(--text-secondary)", lineHeight: "1.45" }}>
                {infoModalItem.isSub ? (
                  infoModalItem.bobot != null
                    ? `Sub-komponen ini memiliki bobot porsi ${infoModalItem.bobot}% di dalam kelompok "${infoModalItem.parentName}".`
                    : `Nilai sub-komponen ini dirata-ratakan bersama sub-komponen lainnya untuk membentuk nilai "${infoModalItem.parentName}" (bobot total ${infoModalItem.parentBobot || 0}% terhadap nilai akhir).`
                ) : (
                  `Komponen ini menyumbang porsi sebesar ${infoModalItem.bobot || 0}% dalam pembentukan Nilai Akhir semester Anda.`
                )}
              </p>
            </div>

            {/* Card 2: Arti Nilai 0 vs Belum Diisi */}
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              <span style={{ fontSize: "0.78rem", fontWeight: "800", color: "var(--text-primary)", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                💡 Pahami Arti Status Nilai:
              </span>

              {/* Arti Nilai 0 */}
              <div style={{
                backgroundColor: "rgba(239, 68, 68, 0.06)",
                border: "1px solid rgba(239, 68, 68, 0.25)",
                borderRadius: "8px",
                padding: "10px 12px"
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "4px" }}>
                  <span style={{ fontSize: "0.9rem" }}>❌</span>
                  <strong style={{ fontSize: "0.82rem", color: "var(--danger)" }}>Jika Tertulis Angka 0:</strong>
                </div>
                <p style={{ margin: 0, fontSize: "0.75rem", color: "var(--text-secondary)", lineHeight: "1.45" }}>
                  Tugas atau ujian ini <strong>sudah dinilai</strong> oleh guru dan Anda mendapatkan skor <strong>0</strong> (misalnya karena belum mengumpulkan, tidak mengikuti ujian, atau hasil jawaban belum tepat). Nilai 0 ini <strong>berpengaruh langsung menurunkan</strong> nilai akhir Anda.
                </p>
              </div>

              {/* Arti Belum Diisi */}
              <div style={{
                backgroundColor: "rgba(245, 158, 11, 0.08)",
                border: "1px solid rgba(245, 158, 11, 0.25)",
                borderRadius: "8px",
                padding: "10px 12px"
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "4px" }}>
                  <span style={{ fontSize: "0.9rem" }}>⏳</span>
                  <strong style={{ fontSize: "0.82rem", color: "var(--warning)" }}>Jika Tertulis "Belum Diisi":</strong>
                </div>
                <p style={{ margin: 0, fontSize: "0.75rem", color: "var(--text-secondary)", lineHeight: "1.45" }}>
                  Guru <strong>belum menginput nilai</strong> untuk komponen ini (misalnya materi belum selesai diajarkan, tugas masih berlangsung, atau sedang dalam proses koreksi). Status ini <strong>belum dihitung</strong> dan <strong>tidak merugikan</strong> nilai akhir Anda.
                </p>
              </div>
            </div>

            {/* Card 3: Komponen Gabungan */}
            {infoModalItem.isGroup && (
              <div style={{
                backgroundColor: "rgba(59, 130, 246, 0.06)",
                border: "1px solid rgba(59, 130, 246, 0.25)",
                borderRadius: "8px",
                padding: "10px 12px"
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "4px" }}>
                  <span style={{ fontSize: "0.9rem" }}>📂</span>
                  <strong style={{ fontSize: "0.82rem", color: "var(--primary)" }}>Nilai Hasil Rata-Rata:</strong>
                </div>
                <p style={{ margin: 0, fontSize: "0.75rem", color: "var(--text-secondary)", lineHeight: "1.45" }}>
                  Nilai pada baris komponen ini dihitung secara otomatis dari akumulasi rata-rata <strong>{infoModalItem.subDetail?.length || 0} sub-komponen</strong> di dalamnya.
                </p>
              </div>
            )}

            {/* Aksi Klarifikasi Nilai / Ajukan Susulan */}
            {infoModalItem.kelasId && !infoModalItem.isPresensi && !infoModalItem.isGroup && (
              <div style={{
                backgroundColor: "rgba(245, 158, 11, 0.08)",
                border: "1px solid rgba(245, 158, 11, 0.3)",
                borderRadius: "8px",
                padding: "10px 12px",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "10px",
                flexWrap: "wrap",
              }}>
                <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", lineHeight: 1.4, flex: 1 }}>
                  <strong style={{ color: "#b45309", display: "block" }}>🙋 Ada Kekeliruan / Ingin Susulan?</strong>
                  Laporkan langsung ke guru kelas terkait komponen ini tanpa perlu chat manual.
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const itemRef = infoModalItem;
                    setInfoModalItem(null);
                    openKlarifikasiForItem(itemRef.kelasId, itemRef);
                  }}
                  style={{
                    padding: "6px 12px",
                    borderRadius: "8px",
                    border: "1px solid rgba(245, 158, 11, 0.45)",
                    backgroundColor: "var(--bg-primary)",
                    color: "#b45309",
                    fontSize: "0.76rem",
                    fontWeight: "700",
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  Ajukan Klarifikasi →
                </button>
              </div>
            )}

            {/* Button Tutup */}
            <button
              onClick={() => setInfoModalItem(null)}
              className="btn btn-primary"
              style={{ width: "100%", padding: "10px", fontSize: "0.85rem", fontWeight: "700", marginTop: "2px" }}
            >
              Mengerti
            </button>
          </div>
        </div>
      )}

      {/* MODAL: TIKET KLARIFIKASI NILAI / PENGAJUAN SUSULAN */}
      {klarifikasiModal && (
        <div
          onClick={() => !klarifikasiSubmitting && setKlarifikasiModal(null)}
          style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.6)", backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1200, padding: "14px" }}
          className="animate-fade-in"
        >
          <div onClick={(e) => e.stopPropagation()} className="glass-card portal-modal-card" style={{ width: "100%", maxWidth: "480px", backgroundColor: "var(--bg-primary)", display: "flex", flexDirection: "column", gap: "12px", position: "relative" }}>
            <button
              type="button"
              aria-label="Tutup modal klarifikasi"
              onClick={() => !klarifikasiSubmitting && setKlarifikasiModal(null)}
              style={{ position: "absolute", top: "12px", right: "12px", background: "none", border: "none", fontSize: "1.15rem", cursor: "pointer", color: "var(--text-muted)", minWidth: "34px", minHeight: "34px" }}
            >
              ✕
            </button>

            <div>
              <div style={{ fontSize: "0.72rem", fontWeight: "800", color: "#b45309", textTransform: "uppercase" }}>
                🙋 Konfirmasi &amp; Susulan Resmi
              </div>
              <h3 style={{ margin: "2px 0 0 0", fontSize: "1.12rem", fontWeight: "800" }}>
                {klarifikasiModal.kolomNama}
              </h3>
            </div>

            {klarifikasiModal.existingTicket && (
              <div style={{ padding: "10px 12px", borderRadius: "10px", backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border-color)", display: "flex", flexDirection: "column", gap: "6px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <span style={{ fontSize: "0.74rem", fontWeight: "800" }}>Status Laporan Terakhir:</span>
                  {(() => {
                    const meta = getTicketBadgeMeta(klarifikasiModal.existingTicket.status);
                    return (
                      <span style={{ fontSize: "0.72rem", fontWeight: "800", padding: "2px 9px", borderRadius: "999px", backgroundColor: meta.bg, color: meta.color, border: `1px solid ${meta.border}` }}>
                        {meta.label}
                      </span>
                    );
                  })()}
                </div>
                {klarifikasiModal.existingTicket.konteks && (
                  <div style={{ fontSize: "0.72rem", fontWeight: "700", color: "var(--text-muted)" }}>
                    📌 Konteks: {klarifikasiModal.existingTicket.konteks}
                  </div>
                )}
                <p style={{ margin: 0, fontSize: "0.78rem", color: "var(--text-secondary)" }}>
                  &ldquo;{klarifikasiModal.existingTicket.alasan}&rdquo;
                </p>
                {klarifikasiModal.existingTicket.balasanGuru && (
                  <div style={{ padding: "7px 10px", borderRadius: "7px", backgroundColor: "var(--bg-primary)", borderLeft: "3px solid var(--primary)", fontSize: "0.78rem" }}>
                    <strong style={{ color: "var(--primary)" }}>Tanggapan Guru:</strong> {klarifikasiModal.existingTicket.balasanGuru}
                  </div>
                )}
              </div>
            )}

            {/* Self-Triage Otomatis (100% client-side sebelum mengirim tiket) */}
            {(klarifikasiModal.remedial || klarifikasiModal.catatan || typeof klarifikasiModal.nilaiAsli === "number") && (
              <div style={{ padding: "10px 12px", borderRadius: "10px", backgroundColor: "rgba(59, 130, 246, 0.06)", border: "1px solid rgba(59, 130, 246, 0.25)", display: "flex", flexDirection: "column", gap: "6px", fontSize: "0.76rem", lineHeight: 1.45 }}>
                <div style={{ fontWeight: "800", color: "var(--primary)" }}>
                  💡 Informasi Otomatis Nilai Saat Ini
                </div>
                {typeof klarifikasiModal.nilaiAsli === "number" && (
                  <div style={{ color: "var(--text-secondary)" }}>
                    Nilai tersimpan: <strong style={{ color: "var(--text-primary)" }}>{formatScore(klarifikasiModal.nilaiAsli)}</strong> (KKM kelas: <strong>{klarifikasiModal.kkm}</strong>).
                  </div>
                )}
                {klarifikasiModal.remedial && (
                  <div style={{ color: "var(--text-secondary)" }}>
                    Riwayat remedial tercatat: nilai murni <strong>{formatScore(klarifikasiModal.remedial.nilaiAwal)}</strong>, nilai tes <strong>{formatScore(klarifikasiModal.remedial.nilaiTes)}</strong> ➔ nilai akhir <strong>{formatScore(klarifikasiModal.remedial.nilaiAkhir)}</strong> sesuai aturan kelas (<em>{REMEDIAL_POLICY_LABELS[klarifikasiModal.remedialPolicy] || klarifikasiModal.remedialPolicy}</em>).
                  </div>
                )}
                {klarifikasiModal.catatan && (
                  <div style={{ padding: "6px 8px", borderRadius: "6px", backgroundColor: "rgba(245, 158, 11, 0.08)", borderLeft: "2.5px solid #d97706", color: "var(--text-primary)" }}>
                    💬 <strong style={{ color: "#b45309" }}>Catatan Guru:</strong> {klarifikasiModal.catatan}
                  </div>
                )}
              </div>
            )}

            {klarifikasiModal.existingTicket?.status !== "menunggu" ? (
              (klarifikasiModal.activePendingCount || 0) >= MAX_ACTIVE_TICKETS_PER_STUDENT ? (
                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  <div style={{ padding: "10px 12px", borderRadius: "8px", backgroundColor: "rgba(245,158,11,0.1)", border: "1px solid rgba(245,158,11,0.35)", color: "#b45309", fontSize: "0.78rem", lineHeight: 1.45 }}>
                    <strong>Antrean Laporan Penuh ({klarifikasiModal.activePendingCount}/{MAX_ACTIVE_TICKETS_PER_STUDENT})</strong><br />
                    Anda sudah memiliki {MAX_ACTIVE_TICKETS_PER_STUDENT} laporan aktif yang sedang menunggu tanggapan guru di kelas ini. Mohon tunggu hingga guru menanggapi salah satu laporan sebelum mengirim yang baru.
                  </div>
                  <button type="button" onClick={() => setKlarifikasiModal(null)} className="btn btn-primary" style={{ padding: "9px", fontSize: "0.84rem" }}>
                    Mengerti
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmitKlarifikasi} style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  {klarifikasiError && (
                    <div role="alert" style={{ padding: "8px 10px", borderRadius: "8px", backgroundColor: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)", color: "#dc2626", fontSize: "0.78rem", fontWeight: "600" }}>
                      {klarifikasiError}
                    </div>
                  )}

                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    <label style={{ fontSize: "0.76rem", fontWeight: "700", color: "var(--text-secondary)" }}>Pilih Jenis Laporan:</label>
                    {Object.values(TICKET_TYPES).map((opt) => {
                      const active = klarifikasiJenis === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setKlarifikasiJenis(opt.id);
                            setKlarifikasiKonteks("");
                          }}
                          style={{
                            textAlign: "left",
                            padding: "8px 10px",
                            borderRadius: "8px",
                            border: active ? "1.5px solid var(--primary)" : "1px solid var(--border-color)",
                            backgroundColor: active ? "var(--primary-glow)" : "var(--bg-secondary)",
                            cursor: "pointer",
                          }}
                        >
                          <div style={{ fontSize: "0.8rem", fontWeight: "700", color: active ? "var(--primary)" : "var(--text-primary)" }}>{opt.studentLabel}</div>
                          <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", marginTop: "2px" }}>{opt.desc}</div>
                        </button>
                      );
                    })}
                  </div>

                  {(TICKET_CONTEXT_OPTIONS[klarifikasiJenis] || []).length > 0 && (
                    <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                      <span style={{ fontSize: "0.74rem", fontWeight: "700", color: "var(--text-secondary)" }}>
                        Pilih Konteks Cepat (opsional):
                      </span>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                        {TICKET_CONTEXT_OPTIONS[klarifikasiJenis].map((ctxOpt) => {
                          const selected = klarifikasiKonteks === ctxOpt;
                          return (
                            <button
                              key={ctxOpt}
                              type="button"
                              onClick={() => setKlarifikasiKonteks(selected ? "" : ctxOpt)}
                              style={{
                                padding: "4px 9px",
                                borderRadius: "999px",
                                fontSize: "0.71rem",
                                fontWeight: "700",
                                border: selected ? "1px solid var(--primary)" : "1px solid var(--border-color)",
                                backgroundColor: selected ? "var(--primary-glow)" : "var(--bg-secondary)",
                                color: selected ? "var(--primary)" : "var(--text-secondary)",
                                cursor: "pointer",
                              }}
                            >
                              {ctxOpt}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div>
                    <label htmlFor="klarifikasi-alasan" style={{ display: "block", fontSize: "0.76rem", fontWeight: "700", color: "var(--text-secondary)", marginBottom: "4px" }}>
                      Keterangan Singkat untuk Guru (maks. 300 karakter):
                    </label>
                    <textarea
                      id="klarifikasi-alasan"
                      rows={3}
                      maxLength={300}
                      className="form-input"
                      placeholder="Contoh: Saya mengumpulkan tugas di meja guru hari Selasa jam ke-3, atau izin sakit saat ulangan..."
                      value={klarifikasiAlasan}
                      onChange={(e) => setKlarifikasiAlasan(e.target.value)}
                      style={{ width: "100%", fontSize: "0.82rem", resize: "vertical" }}
                      required
                    />
                  </div>

                  <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end" }}>
                    <button type="button" onClick={() => setKlarifikasiModal(null)} disabled={klarifikasiSubmitting} className="btn btn-secondary" style={{ padding: "8px 14px", fontSize: "0.82rem" }}>
                      Tutup
                    </button>
                    <button type="submit" disabled={klarifikasiSubmitting} className="btn btn-primary" style={{ padding: "8px 16px", fontSize: "0.82rem", fontWeight: "700" }}>
                      {klarifikasiSubmitting ? "Mengirim..." : "📩 Kirim ke Guru"}
                    </button>
                  </div>
                </form>
              )
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                <p style={{ margin: 0, fontSize: "0.78rem", color: "var(--text-secondary)", lineHeight: 1.45 }}>
                  Laporan Anda sudah masuk ke kotak klarifikasi guru kelas ini. Mohon tunggu tanggapan guru.
                </p>
                <button type="button" onClick={() => setKlarifikasiModal(null)} className="btn btn-primary" style={{ padding: "9px", fontSize: "0.84rem" }}>
                  Mengerti
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: BAGIKAN KARTU PANTAU ORANG TUA */}
      {parentShareModal && (
        <div
          onClick={() => !parentShareModal.loading && setParentShareModal(null)}
          style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.6)", backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1200, padding: "14px" }}
          className="animate-fade-in"
        >
          <div onClick={(e) => e.stopPropagation()} className="glass-card portal-modal-card" style={{ width: "100%", maxWidth: "460px", backgroundColor: "var(--bg-primary)", display: "flex", flexDirection: "column", gap: "12px", position: "relative" }}>
            <button
              type="button"
              aria-label="Tutup bagikan orang tua"
              onClick={() => !parentShareModal.loading && setParentShareModal(null)}
              style={{ position: "absolute", top: "12px", right: "12px", background: "none", border: "none", fontSize: "1.15rem", cursor: "pointer", color: "var(--text-muted)", minWidth: "34px", minHeight: "34px" }}
            >
              ✕
            </button>

            <div>
              <div style={{ fontSize: "0.72rem", fontWeight: "800", color: "#7c3aed", textTransform: "uppercase" }}>
                👨‍👩‍👧 Kartu Pantau Orang Tua
              </div>
              <h3 style={{ margin: "2px 0 0 0", fontSize: "1.12rem", fontWeight: "800" }}>
                {parentShareModal.mapel} — {parentShareModal.namaKelas}
              </h3>
              <p style={{ margin: "4px 0 0 0", fontSize: "0.78rem", color: "var(--text-secondary)", lineHeight: 1.45 }}>
                Buat tautan baca-saja ber-PIN agar orang tua/wali bisa memantau kehadiran, tugas yang belum lengkap, dan catatan guru.
              </p>
            </div>

            {parentShareModal.error && (
              <div role="alert" style={{ padding: "8px 10px", borderRadius: "8px", backgroundColor: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)", color: "#dc2626", fontSize: "0.78rem", fontWeight: "600" }}>
                {parentShareModal.error}
              </div>
            )}

            {parentShareModal.token ? (
              <div style={{ padding: "12px 14px", borderRadius: "10px", backgroundColor: "rgba(16,185,129,0.08)", border: "1px solid rgba(16,185,129,0.3)", display: "flex", flexDirection: "column", gap: "8px" }}>
                <div style={{ fontSize: "0.8rem", fontWeight: "800", color: "#059669" }}>✅ Tautan Pantau Siap Dibagikan</div>
                <div style={{ fontSize: "0.78rem", color: "var(--text-primary)" }}>
                  Kode Akses Orang Tua (4 Digit):{" "}
                  <strong style={{ fontSize: "1rem", letterSpacing: "2px", padding: "2px 8px", borderRadius: "6px", backgroundColor: "var(--bg-primary)", border: "1px solid var(--border-color)" }}>
                    {parentShareModal.passcode}
                  </strong>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const origin = typeof window !== "undefined" ? window.location.origin : "";
                    const shareUrl = `${origin}/pantau?t=${parentShareModal.token}`;
                    const msg = `Halo Bapak/Ibu, berikut tautan untuk memantau perkembangan belajar (${parentShareModal.mapel} - ${parentShareModal.namaKelas}):\n${shareUrl}\n\nKode Akses 4 Digit: ${parentShareModal.passcode}`;
                    try {
                      await navigator.clipboard.writeText(msg);
                      setParentLinkCopied(true);
                    } catch (_) {}
                  }}
                  className="btn btn-primary"
                  style={{ padding: "8px 14px", fontSize: "0.8rem", fontWeight: "700" }}
                >
                  {parentLinkCopied ? "✅ Tautan & Kode Tersalin ke Clipboard!" : "📋 Salin Pesan WhatsApp untuk Orang Tua"}
                </button>
              </div>
            ) : (
              <div style={{ padding: "12px", borderRadius: "10px", backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border-color)", fontSize: "0.78rem", color: "var(--text-secondary)", lineHeight: 1.45 }}>
                {parentShareModal.active
                  ? "Tautan pantau saat ini aktif. Buat tautan baru jika ingin mendapatkan ulang kode akses atau tautan yang baru."
                  : "Belum ada tautan pantau aktif. Tekan tombol di bawah untuk membuat tautan + kode akses 4 digit."}
              </div>
            )}

            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", justifyContent: "space-between" }}>
              {parentShareModal.active && (
                <button
                  type="button"
                  disabled={parentShareModal.loading}
                  onClick={() => handleParentShareAction(parentShareModal.kelasId, "revoke")}
                  className="btn btn-secondary"
                  style={{ padding: "8px 12px", fontSize: "0.78rem", color: "var(--danger)", borderColor: "rgba(239,68,68,0.3)" }}
                >
                  🔒 Nonaktifkan Tautan
                </button>
              )}
              <div style={{ display: "flex", gap: "8px", marginLeft: "auto" }}>
                <button
                  type="button"
                  disabled={parentShareModal.loading}
                  onClick={() => handleParentShareAction(parentShareModal.kelasId, "create")}
                  className="btn btn-primary"
                  style={{ padding: "8px 14px", fontSize: "0.8rem", fontWeight: "700" }}
                >
                  {parentShareModal.loading ? "Menyiapkan..." : parentShareModal.token ? "🔄 Buat Ulang Kode" : "🔗 Buat Tautan Pantau"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: GABUNG KELAS */}
      {joinModalOpen && (
        <div
          onClick={closeJoinModal}
          style={{ position: "fixed", top: 0, left: 0, width: "100%", height: "100%", backgroundColor: "rgba(0,0,0,0.5)", backdropFilter: "blur(4px)", zIndex: 1100, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}
        >
          <div onClick={(e) => e.stopPropagation()} className="glass-card animate-fade-in modal-content-scroll" style={{ width: "100%", maxWidth: "450px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
              <h3 style={{ fontSize: "1.4rem", fontWeight: "800", color: "var(--primary)" }}>
                🔗 Gabung Kelas Baru
              </h3>
              <button aria-label="Tutup modal gabung kelas" onClick={closeJoinModal} style={{ background: "none", border: "none", fontSize: "1.2rem", cursor: "pointer", color: "var(--text-muted)", minWidth: "36px", minHeight: "36px" }}>✕</button>
            </div>

            {!joinLookupResult ? (
              <>
                <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", marginBottom: "20px", lineHeight: "1.5" }}>
                  Masukkan Kode Kelas dari Guru dan NISN Anda terlebih dahulu untuk mengecek apakah profil Anda sudah terdaftar di sistem.
                </p>

                <form onSubmit={handleCheckJoinNisn} style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Kode Kelas (Diberikan Guru)</label>
                    <input
                      type="text"
                      placeholder="Contoh: kelas-8fk2x9"
                      className="form-input"
                      value={joinKodeKelas}
                      onChange={(e) => setJoinKodeKelas(e.target.value)}
                      style={{ fontFamily: "monospace", letterSpacing: "1px" }}
                      required
                    />
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">NISN Siswa</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder="Contoh: 1234567890"
                      className="form-input"
                      value={joinNisn}
                      onChange={(e) => setJoinNisn(e.target.value)}
                      maxLength={20}
                      required
                    />
                  </div>

                  {joinError && (
                    <div style={{ padding: "10px", borderRadius: "var(--radius-sm)", backgroundColor: "var(--danger-glow)", color: "var(--danger)", fontSize: "0.85rem", border: "1px solid rgba(239, 68, 68, 0.2)", marginTop: "4px" }}>
                      ❌ {joinError}
                    </div>
                  )}

                  <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end", marginTop: "10px" }}>
                    <button type="button" onClick={closeJoinModal} className="btn btn-secondary" disabled={checkingJoinNisn}>
                      Batal
                    </button>
                    <button type="submit" className="btn btn-primary" disabled={checkingJoinNisn}>
                      {checkingJoinNisn ? "Mengecek NISN..." : "Cek NISN & Lanjutkan →"}
                    </button>
                  </div>
                </form>
              </>
            ) : (
              <form onSubmit={handleJoinClass} style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                <div style={{ padding: "10px 12px", borderRadius: "var(--radius-sm)", backgroundColor: "rgba(59, 130, 246, 0.08)", border: "1px solid rgba(59, 130, 246, 0.2)", fontSize: "0.82rem", color: "var(--text-primary)" }}>
                  <div><strong>Kelas Tujuan:</strong> {joinLookupResult.kelas?.nama}</div>
                  {joinLookupResult.kelas?.mataPelajaran && (
                    <div style={{ color: "var(--text-secondary)", marginTop: "2px" }}>
                      Mapel: {joinLookupResult.kelas.mataPelajaran}
                    </div>
                  )}
                </div>

                {joinLookupResult.found ? (
                  <>
                    <div style={{ padding: "14px", borderRadius: "var(--radius-sm)", backgroundColor: "rgba(16, 185, 129, 0.08)", border: "1px solid rgba(16, 185, 129, 0.28)", display: "flex", flexDirection: "column", gap: "8px" }}>
                      <div style={{ fontSize: "0.84rem", fontWeight: "700", color: "var(--success)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                        <span>✅ Profil Siswa Ditemukan</span>
                        <span style={{ fontSize: "0.72rem", padding: "2px 8px", borderRadius: "999px", backgroundColor: "rgba(16, 185, 129, 0.16)", fontWeight: "700" }}>
                          🔒 Terkunci
                        </span>
                      </div>
                      <p style={{ margin: 0, fontSize: "0.78rem", color: "var(--text-secondary)", lineHeight: 1.45 }}>
                        NISN Anda sudah terdaftar di sistem. Anda akan langsung menggunakan profil berikut agar penulisan nama tetap konsisten:
                      </p>
                      <div style={{ display: "grid", gap: "6px", marginTop: "4px", fontSize: "0.85rem" }}>
                        <div>
                          <span style={{ color: "var(--text-muted)" }}>NISN: </span>
                          <strong style={{ fontFamily: "monospace" }}>{joinLookupResult.profile?.nisn}</strong>
                        </div>
                        <div>
                          <span style={{ color: "var(--text-muted)" }}>Nama Lengkap: </span>
                          <strong>{joinLookupResult.profile?.nama}</strong>
                        </div>
                        {joinLookupResult.profile?.hasTanggalLahir && (
                          <div>
                            <span style={{ color: "var(--text-muted)" }}>Tanggal Lahir: </span>
                            <span>Tersimpan di sistem (otomatis digunakan)</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {!joinLookupResult.profile?.hasTanggalLahir && (
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label">Tanggal Lahir (Belum tercatat di profil)</label>
                        <input
                          type="date"
                          className="form-input"
                          value={joinTglLahir}
                          onChange={(e) => setJoinTglLahir(e.target.value)}
                          required
                        />
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div style={{ padding: "10px 12px", borderRadius: "var(--radius-sm)", backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border-color)", fontSize: "0.82rem", color: "var(--text-secondary)" }}>
                      NISN <strong style={{ fontFamily: "monospace", color: "var(--text-primary)" }}>{joinNisn.trim()}</strong> belum terdaftar di sistem. Silakan lengkapi data diri Anda:
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Nama Lengkap (Sesuai Rapor)</label>
                      <input
                        type="text"
                        placeholder="Contoh: Aditya Pratama"
                        className="form-input"
                        value={joinNama}
                        onChange={(e) => setJoinNama(e.target.value)}
                        required
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Tanggal Lahir</label>
                      <input
                        type="date"
                        className="form-input"
                        value={joinTglLahir}
                        onChange={(e) => setJoinTglLahir(e.target.value)}
                        required
                      />
                    </div>
                  </>
                )}

                {joinError && (
                  <div style={{ padding: "10px", borderRadius: "var(--radius-sm)", backgroundColor: "var(--danger-glow)", color: "var(--danger)", fontSize: "0.85rem", border: "1px solid rgba(239, 68, 68, 0.2)", marginTop: "4px" }}>
                    ❌ {joinError}
                  </div>
                )}

                {joinSuccess && (
                  <div style={{ padding: "10px", borderRadius: "var(--radius-sm)", backgroundColor: "var(--success-glow)", color: "var(--success)", fontSize: "0.85rem", border: "1px solid rgba(16, 185, 129, 0.2)", marginTop: "4px", textAlign: "center", fontWeight: "600" }}>
                    ✅ {joinSuccess}
                  </div>
                )}

                <div style={{ display: "flex", gap: "10px", justifyContent: "space-between", marginTop: "10px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={() => {
                      setJoinLookupResult(null);
                      setJoinError("");
                      setJoinSuccess("");
                    }}
                    className="btn btn-secondary"
                    disabled={joining}
                  >
                    ← Ganti NISN
                  </button>
                  <div style={{ display: "flex", gap: "10px" }}>
                    <button type="button" onClick={closeJoinModal} className="btn btn-secondary" disabled={joining}>
                      Batal
                    </button>
                    <button type="submit" className="btn btn-primary" disabled={joining}>
                      {joining
                        ? "Memproses..."
                        : joinLookupResult.found
                          ? "Gabung dengan Profil Ini"
                          : "Daftar Sekarang"}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Pop-up Ajakan Pasang PIN Pengaman (jika siswa belum punya PIN) */}
      {pinPromptOpen && !pinModalOpen && (
        <div
          className="no-print"
          onClick={() => setPinPromptOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(15, 23, 42, 0.65)",
            backdropFilter: "blur(6px)",
            zIndex: 1290,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px"
          }}
        >
          <div
            className="glass-card animate-fade-in"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: "430px",
              padding: "24px",
              display: "flex",
              flexDirection: "column",
              gap: "14px",
              border: "1px solid var(--primary)"
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <div
                style={{
                  width: "44px",
                  height: "44px",
                  borderRadius: "12px",
                  backgroundColor: "rgba(59, 130, 246, 0.12)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "1.45rem",
                  flexShrink: 0
                }}
              >
                🔐
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: "1.08rem", fontWeight: "800" }}>
                  Amankan Nilai Anda dengan PIN
                </h3>
                <p style={{ margin: "2px 0 0 0", fontSize: "0.75rem", color: "var(--primary)", fontWeight: "700" }}>
                  Direkomendasikan untuk privasi siswa
                </p>
              </div>
            </div>

            <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--text-secondary)", lineHeight: 1.55 }}>
              Pasang <strong>PIN 6 digit angka</strong> agar orang lain yang mengetahui NISN &amp; Tanggal Lahir Anda tidak bisa membuka nilai Anda. Tersedia juga <strong>Pertanyaan Keamanan</strong> untuk reset mandiri jika lupa PIN.
            </p>

            <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "4px" }}>
              <button
                type="button"
                onClick={() => {
                  setPinPromptOpen(false);
                  setSetupError("");
                  setSetupCurrentPin("");
                  setSetupNewPin("");
                  setSetupAnswer("");
                  setPinModalOpen(true);
                }}
                className="btn btn-primary"
                style={{
                  width: "100%",
                  padding: "11px 16px",
                  fontSize: "0.92rem",
                  fontWeight: "800",
                  justifyContent: "center",
                  boxShadow: "0 6px 18px rgba(59, 130, 246, 0.35)"
                }}
              >
                🔐 Atur Sekarang
              </button>

              <div style={{ display: "flex", gap: "8px" }}>
                <button
                  type="button"
                  onClick={() => setPinPromptOpen(false)}
                  className="btn btn-secondary"
                  style={{ flex: 1, padding: "8px 10px", fontSize: "0.78rem", fontWeight: "600", justifyContent: "center" }}
                >
                  Ingatkan Nanti
                </button>
                <button
                  type="button"
                  onClick={() => {
                    try {
                      localStorage.setItem(`pin_prompt_dismissed_${nisn.trim()}`, "true");
                    } catch (_) {}
                    setPinPromptOpen(false);
                  }}
                  className="btn btn-secondary"
                  style={{ flex: 1, padding: "8px 10px", fontSize: "0.78rem", fontWeight: "600", color: "var(--text-muted)", justifyContent: "center" }}
                >
                  Jangan Tampilkan Lagi
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Atur / Pasang PIN Pengaman Siswa */}
      {pinModalOpen && (
        <div
          className="no-print"
          onClick={() => setPinModalOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(15, 23, 42, 0.65)",
            backdropFilter: "blur(6px)",
            zIndex: 1300,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px"
          }}
        >
          <div
            className="glass-card animate-fade-in"
            onClick={(e) => e.stopPropagation()}
            style={{ width: "100%", maxWidth: "460px", padding: "24px", display: "flex", flexDirection: "column", gap: "12px" }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ margin: 0, fontSize: "1.08rem", fontWeight: "800" }}>
                {hasPin ? "🔐 Kelola PIN Pengaman" : "🔐 Pasang PIN Pengaman"}
              </h3>
              <button onClick={() => setPinModalOpen(false)} style={{ background: "none", border: "none", fontSize: "1.2rem", cursor: "pointer", color: "var(--text-muted)" }}>✕</button>
            </div>
            <p style={{ margin: 0, fontSize: "0.8rem", color: "var(--text-secondary)", lineHeight: 1.5 }}>
              Dengan PIN Pengaman, orang lain yang mengetahui NISN &amp; Tanggal Lahir Anda tidak bisa membuka nilai Anda. Pertanyaan keamanan digunakan jika Anda lupa PIN.
            </p>

            {setupError && (
              <div style={{ padding: "8px 12px", borderRadius: "8px", backgroundColor: "rgba(239, 68, 68, 0.1)", border: "1px solid rgba(239, 68, 68, 0.3)", color: "#ef4444", fontSize: "0.78rem", fontWeight: "600" }}>
                {setupError}
              </div>
            )}

            <form onSubmit={handleSavePinConfig} style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {hasPin && (
                <div>
                  <label style={{ fontSize: "0.78rem", fontWeight: "700", display: "block", marginBottom: "6px" }}>PIN Saat Ini (6 digit)</label>
                  <PinDigitInput
                    value={setupCurrentPin}
                    onChange={setSetupCurrentPin}
                    disabled={setupSaving}
                  />
                </div>
              )}
              <div>
                <label style={{ fontSize: "0.78rem", fontWeight: "700", display: "block", marginBottom: "6px" }}>
                  {hasPin ? "PIN Baru (6 digit angka)" : "Buat PIN (6 digit angka)"}
                </label>
                <PinDigitInput
                  value={setupNewPin}
                  onChange={setSetupNewPin}
                  disabled={setupSaving}
                />
              </div>
              <div>
                <label style={{ fontSize: "0.78rem", fontWeight: "700", display: "block", marginBottom: "4px" }}>Pertanyaan Keamanan (untuk Reset jika Lupa PIN)</label>
                <select
                  className="form-input"
                  value={[
                    "Siapa nama panggilan masa kecilmu?",
                    "Apa nama SD tempat kamu bersekolah?",
                    "Apa makanan favoritmu?",
                    "Siapa nama hewan peliharaan pertamamu?",
                    "Apa cita-citamu waktu kecil?",
                    "Di kota mana kamu dilahirkan?",
                    "Siapa nama sahabat terdekatmu di sekolah?",
                    "Apa hobi atau olahraga favoritmu?",
                    "Apa warna kesukaanmu?",
                    "Siapa nama guru favoritmu waktu SD?",
                    "Apa judul film atau kartun favoritmu?",
                    "Apa nama jalan tempat tinggalmu sekarang?"
                  ].includes(setupQuestion) ? setupQuestion : "__custom__"}
                  onChange={(e) => {
                    if (e.target.value === "__custom__") {
                      setSetupQuestion("");
                    } else {
                      setSetupQuestion(e.target.value);
                    }
                  }}
                  style={{ marginBottom: "6px" }}
                >
                  <option value="Siapa nama panggilan masa kecilmu?">Siapa nama panggilan masa kecilmu?</option>
                  <option value="Apa nama SD tempat kamu bersekolah?">Apa nama SD tempat kamu bersekolah?</option>
                  <option value="Apa makanan favoritmu?">Apa makanan favoritmu?</option>
                  <option value="Siapa nama hewan peliharaan pertamamu?">Siapa nama hewan peliharaan pertamamu?</option>
                  <option value="Apa cita-citamu waktu kecil?">Apa cita-citamu waktu kecil?</option>
                  <option value="Di kota mana kamu dilahirkan?">Di kota mana kamu dilahirkan?</option>
                  <option value="Siapa nama sahabat terdekatmu di sekolah?">Siapa nama sahabat terdekatmu di sekolah?</option>
                  <option value="Apa hobi atau olahraga favoritmu?">Apa hobi atau olahraga favoritmu?</option>
                  <option value="Apa warna kesukaanmu?">Apa warna kesukaanmu?</option>
                  <option value="Siapa nama guru favoritmu waktu SD?">Siapa nama guru favoritmu waktu SD?</option>
                  <option value="Apa judul film atau kartun favoritmu?">Apa judul film atau kartun favoritmu?</option>
                  <option value="Apa nama jalan tempat tinggalmu sekarang?">Apa nama jalan tempat tinggalmu sekarang?</option>
                  <option value="__custom__">✏️ Tulis pertanyaan sendiri...</option>
                </select>
                {![
                  "Siapa nama panggilan masa kecilmu?",
                  "Apa nama SD tempat kamu bersekolah?",
                  "Apa makanan favoritmu?",
                  "Siapa nama hewan peliharaan pertamamu?",
                  "Apa cita-citamu waktu kecil?",
                  "Di kota mana kamu dilahirkan?",
                  "Siapa nama sahabat terdekatmu di sekolah?",
                  "Apa hobi atau olahraga favoritmu?",
                  "Apa warna kesukaanmu?",
                  "Siapa nama guru favoritmu waktu SD?",
                  "Apa judul film atau kartun favoritmu?",
                  "Apa nama jalan tempat tinggalmu sekarang?"
                ].includes(setupQuestion) && (
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Tulis pertanyaan keamanan Anda sendiri..."
                    value={setupQuestion}
                    onChange={(e) => setSetupQuestion(e.target.value)}
                    style={{ marginBottom: "6px" }}
                  />
                )}
                <input
                  type="text"
                  className="form-input"
                  placeholder="Jawaban rahasia Anda (spasi/tanda baca/huruf besar diabaikan)"
                  value={setupAnswer}
                  onChange={(e) => setSetupAnswer(e.target.value)}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", marginTop: "6px", flexWrap: "wrap" }}>
                {hasPin ? (
                  <button
                    type="button"
                    onClick={handleDisablePin}
                    disabled={setupSaving}
                    className="btn btn-secondary"
                    style={{ padding: "8px 12px", fontSize: "0.78rem", color: "#ef4444", borderColor: "rgba(239, 68, 68, 0.35)" }}
                  >
                    Nonaktifkan PIN
                  </button>
                ) : <span />}
                <div style={{ display: "flex", gap: "8px" }}>
                  <button type="button" onClick={() => setPinModalOpen(false)} className="btn btn-secondary" style={{ padding: "8px 14px", fontSize: "0.8rem" }}>
                    Batal
                  </button>
                  <button type="submit" disabled={setupSaving} className="btn btn-primary" style={{ padding: "8px 16px", fontSize: "0.8rem", fontWeight: "700" }}>
                    {setupSaving ? "Menyimpan..." : "Simpan PIN"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {studentPhotoCropOpen && results && results.length > 0 && (() => {
        const anyRequiresFormal = results.some(
          (r) =>
            !r.archived &&
            r.skema?.allowStudentPhotoUpload === true &&
            r.skema?.requireFormalPhoto !== false
        );
        const hasGatedClasses = results.some((r) => r.requiresPhotoUpload === true);
        return (
          <PhotoCropUploadModal
            isOpen={studentPhotoCropOpen}
            onClose={() => setStudentPhotoCropOpen(false)}
            title={`Foto Profil: ${results[0]?.siswa?.nama || ""}`}
            subtitle="Dapat diubah kembali setelah 7 hari (kecuali dikunci oleh guru)"
            currentUrl={studentProfile?.fotoUrl ?? results[0]?.siswa?.fotoUrl ?? null}
            name={results[0]?.siswa?.nama || ""}
            rounded="md"
            allowCamera={true}
            defaultCameraFacing="user"
            allowBackgroundEdit={true}
            formalNotice={
              anyRequiresFormal
                ? "Wajib pas foto formal: tepat 1 wajah menghadap kamera, jelas & sopan (tanpa masker/kacamata hitam). Anda bisa foto langsung dan mengganti warna latar merah/biru otomatis."
                : ""
            }
            canDelete={
              Boolean(studentProfile?.fotoUrl ?? results[0]?.siswa?.fotoUrl) &&
              !studentProfile?.fotoLocked
            }
            onUploadFile={async (compressedFile) => {
              const effectiveNisn = String(results[0]?.siswa?.nisn || nisn || "").trim();
              const effectivePin = loginMode === "pin" ? quickPin.trim() : pinInput.trim();
              const fd = new FormData();
              fd.append("nisn", effectiveNisn);
              if (loginMode === "dob" && tanggalLahir) fd.append("tanggalLahir", tanggalLahir);
              if (effectivePin) fd.append("pin", effectivePin);
              fd.append("loginMode", loginMode);
              fd.append("file", compressedFile);

              const res = await fetch("/api/pencarian/foto", { method: "POST", body: fd });
              const data = await res.json().catch(() => ({}));
              if (!res.ok) throw new Error(data.error || "Gagal mengunggah foto.");
              const nextProfile = data.studentProfile || null;
              setStudentProfile(nextProfile);

              if (hasGatedClasses) {
                try {
                  const refreshRes = await fetch("/api/pencarian", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      nisn: effectiveNisn,
                      tanggalLahir: loginMode === "dob" ? tanggalLahir : null,
                      pin: effectivePin || null,
                      loginMode,
                    }),
                  });
                  const refreshData = await refreshRes.json().catch(() => ({}));
                  if (refreshRes.ok && Array.isArray(refreshData.hasil)) {
                    setResults(refreshData.hasil);
                    if (refreshData.studentProfile) {
                      setStudentProfile(refreshData.studentProfile);
                    }
                    setActiveClassId(
                      refreshData.hasil.length === 1 ? refreshData.hasil[0].kelasId : null
                    );
                    return;
                  }
                } catch (_) {}
              }

              setResults((prev) =>
                (prev || []).map((r) => ({
                  ...r,
                  requiresPhotoUpload: false,
                  siswa: { ...r.siswa, fotoUrl: nextProfile?.fotoUrl || null },
                }))
              );
            }}
            onDeletePhoto={async () => {
              const effectiveNisn = String(results[0]?.siswa?.nisn || nisn || "").trim();
              const effectivePin = loginMode === "pin" ? quickPin.trim() : pinInput.trim();
              const res = await fetch("/api/pencarian/foto", {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  nisn: effectiveNisn,
                  tanggalLahir: loginMode === "dob" ? tanggalLahir : null,
                  pin: effectivePin || null,
                  loginMode,
                }),
              });
              const data = await res.json().catch(() => ({}));
              if (!res.ok) throw new Error(data.error || "Gagal menghapus foto.");
              const nextProfile = data.studentProfile || null;
              setStudentProfile(nextProfile);
              setResults((prev) =>
                (prev || []).map((r) => ({
                  ...r,
                  siswa: { ...r.siswa, fotoUrl: null },
                }))
              );
            }}
          />
        );
      })()}

      {/* Styles injector for spinning spinner and print styles */}
      <style jsx global>{`
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
        .portal-hero-container {
          display: flex;
          width: 100%;
          max-width: 960px;
          gap: 48px;
          align-items: center;
          margin: 20px auto 40px auto;
        }
        .portal-info-panel {
          flex: 1.1;
          display: flex;
          flex-direction: column;
          gap: 16px;
        }
        .portal-form-panel {
          flex: 0.9;
          width: 100%;
          max-width: 440px;
        }
        .btn-join-class:hover {
          background-color: var(--bg-tertiary) !important;
          color: var(--primary) !important;
          border-color: var(--primary) !important;
        }
        .btn-whatsapp-portal:hover {
          background-color: #128C7E !important;
          transform: translateY(-2px);
          box-shadow: 0 6px 14px rgba(37, 211, 102, 0.3) !important;
        }
        .compact-action-toolbar {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-bottom: 24px;
          margin-top: 8px;
          padding: 8px 4px;
          border-top: 1px solid var(--border-color);
          border-bottom: 1px solid var(--border-color);
          flex-wrap: wrap;
          width: 100%;
        }
        .compact-action-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          padding: 8px 14px;
          font-size: 0.8rem;
          font-weight: 700;
          border-radius: 8px;
          cursor: pointer;
          white-space: nowrap;
          transition: var(--transition);
          flex: 1 1 calc(50% - 8px);
          min-width: 120px;
          text-align: center;
        }
        .portal-class-card:hover,
        .portal-class-card:focus-visible {
          transform: translateY(-2px);
          border-color: var(--primary) !important;
          outline: none;
        }
        .portal-filter-toggle-btn {
          display: none;
        }
        .portal-filter-dropdowns {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
          gap: 10px;
          width: 100%;
        }
        .portal-detail-grid {
          display: grid;
          grid-template-columns: 1fr;
          gap: 10px;
        }
        .portal-modal-card {
          padding: 24px;
        }
        @media (min-width: 768px) {
          .portal-detail-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 12px;
            align-items: start;
          }
          .portal-detail-group-card,
          .portal-detail-card-span {
            grid-column: 1 / -1;
          }
        }
        @media (max-width: 600px) {
          .portal-filter-toggle-btn {
            display: inline-flex;
          }
          .portal-filter-dropdowns {
            display: none;
          }
          .portal-filter-dropdowns.is-open {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .portal-detail-actions {
            width: 100%;
          }
          .portal-student-badge-box {
            align-items: flex-start !important;
            width: 100%;
          }
          .portal-kpi-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
            gap: 8px !important;
          }
          .portal-modal-card {
            padding: 18px 16px !important;
          }
        }
        @media (min-width: 600px) {
          .compact-action-btn {
            flex: 0 1 auto;
            min-width: auto;
          }
        }
        @media (max-width: 900px) {
          .portal-hero-container {
            flex-direction: column;
            gap: 36px;
            margin-top: 10px;
            margin-bottom: 20px;
          }
          .portal-info-panel {
            text-align: center;
            align-items: center;
          }
          .portal-steps-list {
            display: none !important;
          }
          .portal-form-panel {
            max-width: 480px;
            margin: 0 auto;
          }
        }
      `}</style>
    </>
  );
}

export default function StudentPortal() {
  return (
    <Suspense fallback={<div style={{ display: "flex", justifyContent: "center", alignItems: "center", height: "100vh" }}>Memuat...</div>}>
      <StudentPortalContent />
    </Suspense>
  );
}
