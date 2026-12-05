"use client";

import { useState } from "react";
import { getBonusStarWeight } from "@/lib/bonusStars";
import { getRemedialConfig } from "@/lib/remedial";

const REMEDIAL_POLICY_CHOICES = [
  { id: "max_kkm", label: "Maksimal KKM", desc: "Lulus dibatasi maks KKM" },
  { id: "average", label: "Rata-rata", desc: "(Murni + Perbaikan) ÷ 2" },
  { id: "max_value", label: "Nilai Tertinggi", desc: "Ambil skor tertinggi" },
  { id: "actual", label: "Apa Adanya", desc: "Pakai nilai perbaikan langsung" },
];

export default function FocusColumnSettingsPanel({
  kelas,
  focusColumn,
  onSaveSuccess,
  onCancel,
  onOpenRemedial,
}) {
  const parentCol = (kelas?.kolomNilai || []).find(
    (c) =>
      c.id === focusColumn?.id ||
      (c.isGroup && c.subKolom?.some((s) => s.id === focusColumn?.id))
  );

  const isSubFocus = Boolean(
    parentCol?.isGroup &&
      parentCol?.id !== focusColumn?.id &&
      parentCol?.subKolom?.some((s) => s.id === focusColumn?.id)
  );

  const initialRemedial = getRemedialConfig(kelas?.skemaPenilaian || {});
  const initialHidden = Array.isArray(kelas?.skemaPenilaian?.hiddenAspek)
    ? kelas.skemaPenilaian.hiddenAspek
    : [];

  const [colDraft, setColDraft] = useState(() =>
    parentCol ? JSON.parse(JSON.stringify(parentCol)) : null
  );
  const [isHidden, setIsHidden] = useState(() =>
    parentCol ? initialHidden.includes(parentCol.id) : false
  );
  const [kkm, setKkm] = useState(String(initialRemedial.kkm));
  const [maxCap, setMaxCap] = useState(String(initialRemedial.effectiveMaxCap));
  const [enableRemedial, setEnableRemedial] = useState(
    kelas?.skemaPenilaian?.enableRemedial !== false
  );
  const [remedialPolicy, setRemedialPolicy] = useState(initialRemedial.remedialPolicy);
  const [enableBonusStars, setEnableBonusStars] = useState(
    Boolean(kelas?.skemaPenilaian?.enableBonusStars)
  );
  const [bonusStarsAddToFinal, setBonusStarsAddToFinal] = useState(
    kelas?.skemaPenilaian?.bonusStarsAddToFinal !== false
  );
  const [bonusStarWeight, setBonusStarWeight] = useState(
    String(getBonusStarWeight(kelas?.skemaPenilaian || {}))
  );

  const [errorMsg, setErrorMsg] = useState("");
  const [saving, setSaving] = useState(false);

  if (!colDraft) {
    return (
      <div style={{ padding: "20px", textAlign: "center", color: "var(--text-muted)" }}>
        Komponen tidak ditemukan.
      </div>
    );
  }

  const otherColsTotalBobot = (kelas?.kolomNilai || [])
    .filter((c) => c.id !== colDraft.id)
    .reduce((sum, c) => sum + (Number(c.bobot) || 0), 0);
  const nextTotalBobot = otherColsTotalBobot + (Number(colDraft.bobot) || 0);
  const otherPresensiExists = (kelas?.kolomNilai || []).some(
    (c) => c.isPresensi && c.id !== colDraft.id
  );
  const subBobotSum = colDraft.isGroup
    ? (colDraft.subKolom || []).reduce((sum, s) => sum + (Number(s.bobot) || 0), 0)
    : 100;

  const focusedSubIndex = isSubFocus
    ? (colDraft.subKolom || []).findIndex((s) => s.id === focusColumn.id)
    : -1;
  const focusedSub = focusedSubIndex >= 0 ? colDraft.subKolom[focusedSubIndex] : null;

  const handleSubNameChange = (subIdx, value) => {
    const nextSubs = [...(colDraft.subKolom || [])];
    nextSubs[subIdx] = { ...nextSubs[subIdx], nama: value };
    setColDraft({ ...colDraft, subKolom: nextSubs });
  };

  const handleSubBobotChange = (subIdx, value) => {
    const nextSubs = [...(colDraft.subKolom || [])];
    nextSubs[subIdx] = { ...nextSubs[subIdx], bobot: parseInt(value, 10) || 0 };
    setColDraft({ ...colDraft, subKolom: nextSubs });
  };

  const handleMethodChange = (mode) => {
    const nextDraft = { ...colDraft, hitungMetode: mode };
    if (mode === "persentase" && Array.isArray(nextDraft.subKolom) && nextDraft.subKolom.length > 0) {
      const hasMissing = nextDraft.subKolom.some((s) => !s.bobot && s.bobot !== 0);
      const currentSum = nextDraft.subKolom.reduce((acc, s) => acc + (Number(s.bobot) || 0), 0);
      if (hasMissing || currentSum !== 100) {
        const count = nextDraft.subKolom.length;
        const base = Math.floor(100 / count);
        let rem = 100;
        nextDraft.subKolom = nextDraft.subKolom.map((sub, idx) => {
          const b = idx === count - 1 ? rem : base;
          if (idx !== count - 1) rem -= base;
          return { ...sub, bobot: b };
        });
      }
    }
    setColDraft(nextDraft);
  };

  const handleSave = async () => {
    setErrorMsg("");

    if (!String(colDraft.nama || "").trim()) {
      setErrorMsg("Nama komponen wajib diisi.");
      return;
    }
    if (focusedSub && !String(focusedSub.nama || "").trim()) {
      setErrorMsg("Nama sub-komponen wajib diisi.");
      return;
    }
    const colBobotNum = Number(colDraft.bobot);
    if (Number.isNaN(colBobotNum) || colBobotNum < 0 || colBobotNum > 100) {
      setErrorMsg("Bobot komponen harus berada di antara 0–100%.");
      return;
    }
    if (otherColsTotalBobot + colBobotNum > 100) {
      setErrorMsg(
        `Total bobot kelas menjadi ${otherColsTotalBobot + colBobotNum}% (melebihi 100%). Kurangi bobot atau sesuaikan komponen lain.`
      );
      return;
    }
    if (colDraft.isGroup && colDraft.hitungMetode === "persentase" && subBobotSum !== 100) {
      setErrorMsg(`Total bobot sub-komponen harus tepat 100% (saat ini ${subBobotSum}%).`);
      return;
    }

    const kkmNum = Number(kkm);
    if (kkm === "" || Number.isNaN(kkmNum) || kkmNum < 0 || kkmNum > 100) {
      setErrorMsg("KKM harus berupa angka antara 0–100.");
      return;
    }
    const maxCapNum = Number(maxCap);
    if (maxCap === "" || Number.isNaN(maxCapNum) || maxCapNum < 50 || maxCapNum > 100) {
      setErrorMsg("Batas Maksimal Nilai (MaxCap) harus antara 50–100.");
      return;
    }
    const starWeightNum = Number(bonusStarWeight);
    if (enableBonusStars && (bonusStarWeight === "" || Number.isNaN(starWeightNum) || starWeightNum < 0)) {
      setErrorMsg("Poin per bintang harus berupa angka ≥ 0.");
      return;
    }

    const updatedKolomNilai = (kelas.kolomNilai || []).map((c) =>
      c.id === colDraft.id ? colDraft : c
    );
    const prevHidden = Array.isArray(kelas?.skemaPenilaian?.hiddenAspek)
      ? kelas.skemaPenilaian.hiddenAspek
      : [];
    const nextHidden = isHidden
      ? Array.from(new Set([...prevHidden, colDraft.id]))
      : prevHidden.filter((id) => id !== colDraft.id);

    const updatedSkema = {
      ...(kelas?.skemaPenilaian || {}),
      hiddenAspek: nextHidden,
      kkm: kkmNum,
      maxCap: maxCapNum,
      enableRemedial,
      remedialPolicy,
      enableBonusStars,
      bonusStarsAddToFinal,
      bonusStarWeight: enableBonusStars
        ? starWeightNum
        : kelas?.skemaPenilaian?.bonusStarWeight ?? 1,
    };

    const nextFocusNama = isSubFocus
      ? `${colDraft.nama.trim()} - ${focusedSub.nama.trim()}`
      : colDraft.nama.trim();

    setSaving(true);
    try {
      const res = await fetch(`/api/kelas/${kelas.id}/kolom`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kolomNilai: updatedKolomNilai,
          skemaPenilaian: updatedSkema,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "Gagal menyimpan pengaturan komponen.");
      }

      onSaveSuccess({
        kolomNilai: updatedKolomNilai,
        skemaPenilaian: updatedSkema,
        nextFocusNama,
      });
    } catch (err) {
      setErrorMsg(err?.message || "Terjadi kesalahan saat menyimpan ke server.");
    } finally {
      setSaving(false);
    }
  };

  const sectionCardStyle = {
    backgroundColor: "var(--bg-secondary)",
    border: "1px solid var(--border-color)",
    borderRadius: "10px",
    padding: "12px 14px",
    display: "flex",
    flexDirection: "column",
    gap: "10px",
  };

  const sectionHeaderStyle = {
    fontSize: "0.74rem",
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: "0.04em",
    color: "var(--text-muted)",
    margin: 0,
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
      <div
        style={{
          maxHeight: "56vh",
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
          paddingRight: "2px",
        }}
      >
        {/* 1. Identitas & Bobot Komponen */}
        <div style={sectionCardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <h5 style={sectionHeaderStyle}>1. Komponen &amp; Bobot</h5>
            <span
              style={{
                fontSize: "0.72rem",
                fontWeight: "700",
                color: nextTotalBobot > 100 ? "var(--danger)" : nextTotalBobot === 100 ? "var(--success)" : "var(--text-secondary)",
              }}
            >
              Total bobot kelas: {nextTotalBobot}% / 100%
            </span>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
              gap: "10px",
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
              <label style={{ fontSize: "0.78rem", fontWeight: "700", color: "var(--text-secondary)" }}>
                {colDraft.isGroup ? "Nama Grup Komponen" : "Nama Komponen"}
              </label>
              <input
                type="text"
                className="form-input"
                value={colDraft.nama}
                onChange={(e) => setColDraft({ ...colDraft, nama: e.target.value })}
                style={{ padding: "7px 10px", fontSize: "0.85rem" }}
              />
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
              <label style={{ fontSize: "0.78rem", fontWeight: "700", color: "var(--text-secondary)" }}>
                Bobot Komponen (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                className="form-input"
                value={colDraft.bobot !== undefined ? colDraft.bobot : ""}
                onChange={(e) => setColDraft({ ...colDraft, bobot: parseInt(e.target.value, 10) || 0 })}
                style={{ padding: "7px 10px", fontSize: "0.85rem" }}
              />
            </div>

            {focusedSub && (
              <div style={{ display: "flex", flexDirection: "column", gap: "4px", gridColumn: "1 / -1" }}>
                <label style={{ fontSize: "0.78rem", fontWeight: "700", color: "var(--primary)" }}>
                  Nama Sub-Komponen yang Sedang Diisi
                </label>
                <input
                  type="text"
                  className="form-input"
                  value={focusedSub.nama}
                  onChange={(e) => handleSubNameChange(focusedSubIndex, e.target.value)}
                  style={{ padding: "7px 10px", fontSize: "0.85rem", borderColor: "rgba(59, 130, 246, 0.4)" }}
                />
              </div>
            )}
          </div>

          {colDraft.isGroup ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "8px", paddingTop: "6px", borderTop: "1px dashed var(--border-color)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <span style={{ fontSize: "0.78rem", fontWeight: "700", color: "var(--text-secondary)" }}>
                  Metode Hitung Sub-Komponen
                </span>
                <div style={{ display: "inline-flex", gap: "4px", backgroundColor: "var(--bg-primary)", padding: "2px", borderRadius: "8px", border: "1px solid var(--border-color)" }}>
                  {[
                    { id: "rata-rata", label: "🧮 Rata-rata" },
                    { id: "persentase", label: "⚖️ Bobot (%)" },
                  ].map((opt) => {
                    const active = (colDraft.hitungMetode || "rata-rata") === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleMethodChange(opt.id)}
                        style={{
                          padding: "4px 10px",
                          borderRadius: "6px",
                          border: "none",
                          fontSize: "0.74rem",
                          fontWeight: "700",
                          cursor: "pointer",
                          backgroundColor: active ? "var(--primary)" : "transparent",
                          color: active ? "#ffffff" : "var(--text-secondary)",
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {colDraft.hitungMetode === "persentase" && Array.isArray(colDraft.subKolom) && (
                <div style={{ display: "flex", flexDirection: "column", gap: "6px", backgroundColor: "var(--bg-primary)", padding: "8px 10px", borderRadius: "8px", border: "1px solid var(--border-color)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "0.74rem" }}>
                    <span style={{ fontWeight: "700", color: "var(--text-secondary)" }}>Bobot Sub-Komponen</span>
                    <span style={{ fontWeight: "700", color: subBobotSum === 100 ? "var(--success)" : "var(--danger)" }}>
                      Total: {subBobotSum}% {subBobotSum === 100 ? "✓" : "(harus 100%)"}
                    </span>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: "6px" }}>
                    {colDraft.subKolom.map((sub, sIdx) => (
                      <div key={sub.id} style={{ display: "flex", alignItems: "center", gap: "6px", padding: "4px 6px", borderRadius: "6px", backgroundColor: sub.id === focusColumn.id ? "rgba(59,130,246,0.08)" : "var(--bg-secondary)" }}>
                        <span style={{ fontSize: "0.76rem", fontWeight: sub.id === focusColumn.id ? "700" : "500", flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {sub.nama}
                        </span>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          className="form-input"
                          value={sub.bobot !== undefined && sub.bobot !== null ? sub.bobot : ""}
                          onChange={(e) => handleSubBobotChange(sIdx, e.target.value)}
                          style={{ width: "58px", padding: "3px 6px", fontSize: "0.78rem", textAlign: "center" }}
                        />
                        <span style={{ fontSize: "0.74rem", color: "var(--text-muted)" }}>%</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                paddingTop: "6px",
                borderTop: "1px dashed var(--border-color)",
                cursor: otherPresensiExists ? "not-allowed" : "pointer",
                opacity: otherPresensiExists ? 0.6 : 1,
                fontSize: "0.8rem",
                fontWeight: "600",
                color: "var(--text-primary)",
              }}
            >
              <input
                type="checkbox"
                checked={Boolean(colDraft.isPresensi)}
                disabled={otherPresensiExists}
                onChange={(e) => setColDraft({ ...colDraft, isPresensi: e.target.checked })}
                style={{ width: "15px", height: "15px", accentColor: "var(--primary)" }}
              />
              <span>
                Integrasikan otomatis dengan persentase kehadiran (Presensi)
                {otherPresensiExists ? " (sudah dipakai komponen lain)" : ""}
              </span>
            </label>
          )}
        </div>

        {/* 2. Visibilitas di Portal Siswa */}
        <div
          style={{
            ...sectionCardStyle,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
          }}
        >
          <div style={{ flex: "1 1 200px", minWidth: 0 }}>
            <h5 style={{ ...sectionHeaderStyle, marginBottom: "2px" }}>2. Visibilitas Portal Siswa</h5>
            <p style={{ margin: 0, fontSize: "0.76rem", color: "var(--text-secondary)" }}>
              {isHidden
                ? "Komponen ini disembunyikan saat siswa mengecek nilai."
                : "Siswa dapat melihat nilai komponen ini di portal."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsHidden((prev) => !prev)}
            className="btn btn-secondary"
            style={{
              padding: "6px 12px",
              fontSize: "0.76rem",
              fontWeight: "700",
              borderColor: isHidden ? "var(--danger)" : "var(--success)",
              color: isHidden ? "var(--danger)" : "var(--success)",
              backgroundColor: isHidden ? "rgba(239, 68, 68, 0.08)" : "rgba(16, 185, 129, 0.08)",
              whiteSpace: "nowrap",
            }}
          >
            {isHidden ? "🔒 Tersembunyi (Siswa)" : "👁️ Tampil (Siswa)"}
          </button>
        </div>

        {/* 3. KKM, Batas Nilai & Aturan Remedial */}
        <div style={sectionCardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <h5 style={sectionHeaderStyle}>3. KKM, MaxCap &amp; Remedial</h5>
            {enableRemedial && onOpenRemedial && (
              <button
                type="button"
                onClick={onOpenRemedial}
                style={{
                  background: "none",
                  border: "none",
                  padding: 0,
                  fontSize: "0.74rem",
                  fontWeight: "700",
                  color: "var(--primary)",
                  cursor: "pointer",
                }}
              >
                ✨ Input Nilai Remedial →
              </button>
            )}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: "10px" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
              <label style={{ fontSize: "0.78rem", fontWeight: "700", color: "var(--text-secondary)" }}>
                KKM Kelas (0–100)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                className="form-input"
                value={kkm}
                onChange={(e) => setKkm(e.target.value)}
                style={{ padding: "7px 10px", fontSize: "0.85rem" }}
              />
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
              <label style={{ fontSize: "0.78rem", fontWeight: "700", color: "var(--text-secondary)" }}>
                Batas Maksimal Nilai / MaxCap (50–100)
              </label>
              <input
                type="number"
                min="50"
                max="100"
                className="form-input"
                value={maxCap}
                onChange={(e) => setMaxCap(e.target.value)}
                style={{ padding: "7px 10px", fontSize: "0.85rem" }}
              />
            </div>
          </div>

          <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer", fontSize: "0.8rem", fontWeight: "600", color: "var(--text-primary)" }}>
            <input
              type="checkbox"
              checked={enableRemedial}
              onChange={(e) => setEnableRemedial(e.target.checked)}
              style={{ width: "15px", height: "15px", accentColor: "var(--primary)" }}
            />
            <span>Aktifkan program Remedial &amp; Pengayaan di kelas ini</span>
          </label>

          {enableRemedial && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))", gap: "6px" }}>
              {REMEDIAL_POLICY_CHOICES.map((opt) => {
                const active = remedialPolicy === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRemedialPolicy(opt.id)}
                    style={{
                      textAlign: "left",
                      padding: "7px 9px",
                      borderRadius: "8px",
                      border: active ? "1.5px solid var(--primary)" : "1px solid var(--border-color)",
                      backgroundColor: active ? "rgba(59, 130, 246, 0.08)" : "var(--bg-primary)",
                      cursor: "pointer",
                      display: "flex",
                      flexDirection: "column",
                      gap: "2px",
                    }}
                  >
                    <span style={{ fontSize: "0.75rem", fontWeight: "800", color: active ? "var(--primary)" : "var(--text-primary)" }}>
                      {opt.label}
                    </span>
                    <span style={{ fontSize: "0.68rem", color: "var(--text-muted)", lineHeight: 1.25 }}>
                      {opt.desc}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 4. Bonus Bintang Keaktifan */}
        <div style={sectionCardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <h5 style={sectionHeaderStyle}>4. Bonus Bintang Keaktifan (⭐)</h5>
            <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer", fontSize: "0.78rem", fontWeight: "700", color: "var(--text-primary)" }}>
              <input
                type="checkbox"
                checked={enableBonusStars}
                onChange={(e) => setEnableBonusStars(e.target.checked)}
                style={{ width: "15px", height: "15px", accentColor: "#d97706" }}
              />
              <span>{enableBonusStars ? "Aktif" : "Nonaktif"}</span>
            </label>
          </div>

          {enableBonusStars && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "10px", alignItems: "center" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <label style={{ fontSize: "0.76rem", fontWeight: "700", color: "var(--text-secondary)" }}>
                  Poin Tambahan per Bintang
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  className="form-input"
                  value={bonusStarWeight}
                  onChange={(e) => setBonusStarWeight(e.target.value)}
                  style={{ padding: "6px 10px", fontSize: "0.84rem" }}
                />
              </div>

              <label style={{ display: "flex", alignItems: "center", gap: "7px", cursor: "pointer", fontSize: "0.78rem", fontWeight: "600", color: "var(--text-primary)", paddingTop: "14px" }}>
                <input
                  type="checkbox"
                  checked={bonusStarsAddToFinal}
                  onChange={(e) => setBonusStarsAddToFinal(e.target.checked)}
                  style={{ width: "15px", height: "15px", accentColor: "#d97706" }}
                />
                <span>Tambahkan poin bintang ke nilai akhir</span>
              </label>
            </div>
          )}
        </div>
      </div>

      {errorMsg && (
        <div
          style={{
            padding: "8px 10px",
            borderRadius: "8px",
            backgroundColor: "rgba(239, 68, 68, 0.1)",
            border: "1px solid rgba(239, 68, 68, 0.3)",
            color: "var(--danger)",
            fontSize: "0.78rem",
            fontWeight: "600",
          }}
        >
          ⚠️ {errorMsg}
        </div>
      )}

      <div
        style={{
          display: "flex",
          justifyContent: "flex-end",
          alignItems: "center",
          gap: "8px",
          paddingTop: "8px",
          borderTop: "1px solid var(--border-color)",
          flexWrap: "wrap",
        }}
      >
        <button
          type="button"
          onClick={onCancel}
          className="btn btn-secondary"
          disabled={saving}
          style={{ padding: "7px 14px", fontSize: "0.82rem" }}
        >
          Batal
        </button>
        <button
          type="button"
          onClick={handleSave}
          className="btn btn-primary"
          disabled={saving}
          style={{ padding: "7px 16px", fontSize: "0.82rem", fontWeight: "700" }}
        >
          {saving ? "Menyimpan..." : "💾 Simpan Pengaturan"}
        </button>
      </div>
    </div>
  );
}
