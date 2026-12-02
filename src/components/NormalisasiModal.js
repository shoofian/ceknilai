"use client";

import { useState } from "react";
import { getBonusStarWeight, getStudentBonusFinalPoints } from "@/lib/bonusStars";

export default function NormalisasiModal({
  classId,
  kelas,
  getColScore,
  handleLockedAction,
  triggerConfirm,
  triggerAlert,
  alertAsync,
  fetchClassDetail,
  onClose,
}) {
  const [normMethod, setNormMethod] = useState("linear");
  const [normLinearPoin, setNormLinearPoin] = useState("");
  const [normMinTarget, setNormMinTarget] = useState("");
  const [normMaxTarget, setNormMaxTarget] = useState("");
  const [normMaxOnlyTarget, setNormMaxOnlyTarget] = useState("");
  const [normRescaleMin, setNormRescaleMin] = useState("");
  const [normRescaleMax, setNormRescaleMax] = useState("");
  const [bonusMode, setBonusMode] = useState("include"); // "include" | "after"
  const [resetExistingKatrol, setResetExistingKatrol] = useState(false);
  const [isSavingNorm, setIsSavingNorm] = useState(false);

  return (
    <div style={{ position: "fixed", top: 0, left: 0, width: "100%", height: "100%", backgroundColor: "rgba(0,0,0,0.6)", backdropFilter: "blur(4px)", zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center", padding: "12px" }}>
      <div className="glass-card animate-fade-in" style={{ width: "100%", maxWidth: "620px", display: "flex", flexDirection: "column", padding: 0, maxHeight: "90vh", overflow: "hidden" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", borderBottom: "1px solid var(--border-color)", padding: "20px 24px" }}>
          <div>
            <h3 style={{ fontSize: "1.2rem", fontWeight: "800", margin: 0, display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <span>📐 Normalisasi Nilai Akhir</span>
              <span style={{ fontSize: "0.7rem", fontWeight: "700", padding: "2px 8px", borderRadius: "999px", backgroundColor: "rgba(59,130,246,0.12)", color: "#3b82f6", border: "1px solid rgba(59,130,246,0.25)" }}>
                🔒 MaxCap Kelas: {Number(kelas?.skemaPenilaian?.maxCap) || 100}
              </span>
            </h3>
            <p style={{ fontSize: "0.75rem", color: "var(--text-secondary)", marginTop: "4px" }}>
              Sesuaikan rentang dan distribusi nilai siswa tanpa mengubah nilai komponen fisik. Hasil akhir otomatis dibatasi maksimal {Number(kelas?.skemaPenilaian?.maxCap) || 100}.
            </p>
          </div>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "var(--text-muted)", fontSize: "1.2rem", cursor: "pointer", lineHeight: 1, padding: "4px" }}>✕</button>
        </div>

        <div style={{ padding: "20px 24px", display: "flex", flexDirection: "column", gap: "16px", overflowY: "auto" }}>
          {(() => {
            if (!kelas?.siswa || !kelas?.kolomNilai || kelas.kolomNilai.length === 0) return null;
            const incompleteStudents = kelas.siswa.filter(student => {
              let filledCount = 0;
              kelas.kolomNilai.forEach(col => {
                const { isAllFilled } = getColScore(student, col, null);
                if (isAllFilled) filledCount++;
              });
              return filledCount < kelas.kolomNilai.length;
            });

            if (incompleteStudents.length === 0) return null;

            return (
              <div style={{
                backgroundColor: "rgba(245, 158, 11, 0.1)",
                border: "1px solid rgba(245, 158, 11, 0.35)",
                borderRadius: "8px",
                padding: "10px 14px",
                display: "flex",
                flexDirection: "column",
                gap: "4px"
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: "6px", color: "#f59e0b", fontWeight: "800", fontSize: "0.82rem" }}>
                  <span>⚠️</span> Perhatian: Komponen Nilai Belum Lengkap ({incompleteStudents.length} siswa)
                </div>
                <p style={{ margin: 0, fontSize: "0.74rem", color: "var(--text-secondary)", lineHeight: "1.45" }}>
                  Ada <strong>{incompleteStudents.length} dari {kelas.siswa.length} siswa</strong> yang belum memiliki nilai di seluruh komponen.
                  Jika normalisasi diterapkan sekarang, <em>pengisian nilai baru di masa mendatang akan menumpuk di atas nilai hasil normalisasi ini</em>.
                  Disarankan untuk <strong>melengkapi seluruh komponen nilai terlebih dahulu</strong> sebelum normalisasi.
                </p>
              </div>
            );
          })()}

          {/* Method Selector */}
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <label style={{ fontSize: "0.82rem", fontWeight: "700" }}>Pilih Metode Normalisasi:</label>
            <select
              className="form-input"
              value={normMethod}
              onChange={(e) => setNormMethod(e.target.value)}
              style={{ padding: "8px 12px", fontSize: "0.85rem" }}
            >
              <option value="linear">➕ Geser Linear (Tambah/Kurang Poin Tetap ke Semua Siswa)</option>
              <option value="minmax">📊 Skala Min-Max (Seragamkan ke Rentang Target, misal 60–100)</option>
              <option value="scalemax">🎯 Skala ke Max (Siswa Tertinggi Menjadi Target, misal 100)</option>
              <option value="rescale">🔄 Pemetaan Skala Baru (Konversi 0–100 ke Rentang Kustom, misal 25–95)</option>
            </select>
          </div>

          {/* Method Parameters */}
          <div style={{ backgroundColor: "var(--bg-secondary)", padding: "14px 16px", borderRadius: "8px", border: "1px solid var(--border-color)", display: "flex", flexDirection: "column", gap: "10px" }}>
            {normMethod === "linear" && (
              <div>
                <label style={{ fontSize: "0.8rem", fontWeight: "700", display: "block", marginBottom: "4px" }}>
                  Poin Tambahan (Bisa positif/negatif):
                </label>
                <input
                  type="number"
                  className="form-input"
                  value={normLinearPoin}
                  onChange={(e) => setNormLinearPoin(e.target.value)}
                  placeholder="Contoh: 5 atau -3"
                  style={{ padding: "6px 12px", fontSize: "0.85rem", width: "100%", maxWidth: "160px" }}
                />
                <span style={{ fontSize: "0.7rem", color: "var(--text-muted)", display: "block", marginTop: "4px" }}>
                  {normLinearPoin !== "" && !isNaN(Number(normLinearPoin)) ? (
                    <>Setiap siswa akan mendapat penyesuaian <strong>{Number(normLinearPoin) >= 0 ? `+${normLinearPoin}` : normLinearPoin}</strong> poin pada nilai akhirnya.</>
                  ) : (
                    "Ketikkan angka poin penambahan (misal 5) atau pengurangan (misal -3) untuk melihat simulasi."
                  )}
                </span>
              </div>
            )}

            {normMethod === "minmax" && (
              <div>
                <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
                  <div style={{ flex: 1, minWidth: "130px" }}>
                    <label style={{ fontSize: "0.8rem", fontWeight: "700", display: "block", marginBottom: "4px" }}>
                      Target Nilai Terendah (Min):
                    </label>
                    <input
                      type="number"
                      className="form-input"
                      value={normMinTarget}
                      onChange={(e) => setNormMinTarget(e.target.value)}
                      placeholder="Contoh: 60"
                      style={{ padding: "6px 12px", fontSize: "0.85rem", width: "100%" }}
                    />
                  </div>
                  <div style={{ flex: 1, minWidth: "130px" }}>
                    <label style={{ fontSize: "0.8rem", fontWeight: "700", display: "block", marginBottom: "4px" }}>
                      Target Nilai Tertinggi (Max):
                    </label>
                    <input
                      type="number"
                      className="form-input"
                      value={normMaxTarget}
                      onChange={(e) => setNormMaxTarget(e.target.value)}
                      placeholder={`Contoh: ${Number(kelas?.skemaPenilaian?.maxCap) || 100}`}
                      style={{ padding: "6px 12px", fontSize: "0.85rem", width: "100%" }}
                    />
                  </div>
                </div>
                <span style={{ fontSize: "0.7rem", color: "var(--text-muted)", display: "block", marginTop: "6px" }}>
                  {normMinTarget !== "" && normMaxTarget !== "" ? (
                    <>Nilai terendah akan diset ke <strong>{normMinTarget}</strong> dan tertinggi ke <strong>{normMaxTarget}</strong> secara proporsional.</>
                  ) : (
                    "Tentukan target batas bawah (misal 60) dan target batas atas (misal 100) untuk meratakan sebaran nilai."
                  )}
                </span>
              </div>
            )}

            {normMethod === "scalemax" && (
              <div>
                <label style={{ fontSize: "0.8rem", fontWeight: "700", display: "block", marginBottom: "4px" }}>
                  Target Nilai Tertinggi (Max):
                </label>
                <input
                  type="number"
                  className="form-input"
                  value={normMaxOnlyTarget}
                  onChange={(e) => setNormMaxOnlyTarget(e.target.value)}
                  placeholder={`Contoh: ${Number(kelas?.skemaPenilaian?.maxCap) || 100}`}
                  style={{ padding: "6px 12px", fontSize: "0.85rem", width: "100%", maxWidth: "160px" }}
                />
                <span style={{ fontSize: "0.7rem", color: "var(--text-muted)", display: "block", marginTop: "4px" }}>
                  {normMaxOnlyTarget !== "" ? (
                    <>Siswa dengan nilai murni tertinggi akan diset menjadi <strong>{normMaxOnlyTarget}</strong>, dan nilai siswa lainnya disesuaikan secara proporsional.</>
                  ) : (
                    "Ketikkan target nilai tertinggi (misal 100) yang akan menjadi patokan skala nilai kelas."
                  )}
                </span>
              </div>
            )}

            {normMethod === "rescale" && (
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                <div style={{ fontSize: "0.78rem", color: "var(--text-secondary)", padding: "8px 10px", backgroundColor: "rgba(59,130,246,0.06)", borderRadius: "6px", border: "1px solid rgba(59,130,246,0.12)", lineHeight: "1.5" }}>
                  <strong>📖 Cara Kerja:</strong> Seluruh nilai murni (skala 0–100) dipetakan secara linear ke rentang skala baru yang Anda tentukan.<br/>
                  <strong>Rumus:</strong> <code style={{ fontSize: "0.72rem", padding: "1px 4px", borderRadius: "3px", backgroundColor: "var(--bg-tertiary)" }}>Nilai Baru = Min Baru + (Nilai Lama / 100) × (Max Baru − Min Baru)</code>
                </div>
                <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
                  <div style={{ flex: 1, minWidth: "130px" }}>
                    <label style={{ fontSize: "0.8rem", fontWeight: "700", display: "block", marginBottom: "4px" }}>
                      Batas Bawah Skala Baru:
                    </label>
                    <input
                      type="number"
                      className="form-input"
                      value={normRescaleMin}
                      onChange={(e) => setNormRescaleMin(e.target.value)}
                      placeholder="Contoh: 25"
                      style={{ padding: "6px 12px", fontSize: "0.85rem", width: "100%" }}
                    />
                  </div>
                  <div style={{ flex: 1, minWidth: "130px" }}>
                    <label style={{ fontSize: "0.8rem", fontWeight: "700", display: "block", marginBottom: "4px" }}>
                      Batas Atas Skala Baru:
                    </label>
                    <input
                      type="number"
                      className="form-input"
                      value={normRescaleMax}
                      onChange={(e) => setNormRescaleMax(e.target.value)}
                      placeholder={`Contoh: ${Math.min(95, Number(kelas?.skemaPenilaian?.maxCap) || 100)}`}
                      style={{ padding: "6px 12px", fontSize: "0.85rem", width: "100%" }}
                    />
                  </div>
                </div>
                {normRescaleMax !== "" && !isNaN(Number(normRescaleMax)) && Number(normRescaleMax) > (Number(kelas?.skemaPenilaian?.maxCap) || 100) && (
                  <span style={{ fontSize: "0.72rem", color: "#f59e0b", fontWeight: "600" }}>
                    ⚠️ Target batas atas ({normRescaleMax}) melebihi MaxCap kelas ({Number(kelas?.skemaPenilaian?.maxCap) || 100}). Hasil akhir tetap dipotong maksimal {Number(kelas?.skemaPenilaian?.maxCap) || 100}.
                  </span>
                )}
                <span style={{ fontSize: "0.7rem", color: "var(--text-muted)", display: "block", marginTop: "2px", lineHeight: "1.5" }}>
                  {normRescaleMin !== "" && normRescaleMax !== "" && !isNaN(Number(normRescaleMin)) && !isNaN(Number(normRescaleMax)) ? (
                    <>
                      Nilai <strong>0</strong> akan menjadi <strong>{normRescaleMin}</strong>, nilai <strong>100</strong> akan menjadi <strong>{normRescaleMax}</strong> (dibulatkan ke bilangan bulat terdekat).
                      {" "}Contoh: nilai <strong>50</strong> → <strong>{Math.round(Number(normRescaleMin) + (50 / 100) * (Number(normRescaleMax) - Number(normRescaleMin)))}</strong>, nilai <strong>75</strong> → <strong>{Math.round(Number(normRescaleMin) + (75 / 100) * (Number(normRescaleMax) - Number(normRescaleMin)))}</strong>
                    </>
                  ) : (
                    "Masukkan batas bawah dan atas skala baru. Misal: 25 dan 95 untuk memetakan nilai 0–100 menjadi 25–95 (hasil dibulatkan ke bilangan bulat terdekat)."
                  )}
                </span>
              </div>
            )}
          </div>

          {/* Bonus Stars Interaction Mode (only if Bonus Stars add to final score) */}
          {Boolean(kelas?.skemaPenilaian?.enableBonusStars && kelas?.skemaPenilaian?.bonusStarsAddToFinal !== false) && (
            <div style={{ backgroundColor: "rgba(245, 158, 11, 0.06)", padding: "12px 14px", borderRadius: "8px", border: "1px solid rgba(245, 158, 11, 0.25)", display: "flex", flexDirection: "column", gap: "8px" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "6px" }}>
                <span style={{ fontSize: "0.8rem", fontWeight: "800", color: "#d97706" }}>
                  ⭐ Perlakuan Poin Bintang Keaktifan
                </span>
                <span style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>
                  1 ⭐ = +{getBonusStarWeight(kelas?.skemaPenilaian)} poin
                </span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: "8px" }}>
                {[
                  {
                    id: "include",
                    title: "⭐ Sertakan Bintang dalam Normalisasi",
                    desc: "Bintang digabung ke nilai dasar sebelum dinormalisasi. Target atas & MaxCap aman tidak terlewati, peringkat bintang tetap terjaga."
                  },
                  {
                    id: "after",
                    title: "➕ Tambah Bintang Setelah Normalisasi",
                    desc: "Kurva normalisasi dihitung dari nilai murni saja, lalu poin bintang ditambahkan di atasnya (tetap dibatasi MaxCap)."
                  }
                ].map(opt => {
                  const active = bonusMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setBonusMode(opt.id)}
                      style={{
                        textAlign: "left",
                        padding: "9px 11px",
                        borderRadius: "7px",
                        border: active ? "1.5px solid #d97706" : "1px solid var(--border-color)",
                        backgroundColor: active ? "rgba(245, 158, 11, 0.12)" : "var(--bg-primary)",
                        cursor: "pointer",
                        display: "flex",
                        flexDirection: "column",
                        gap: "3px",
                        transition: "all 0.15s ease"
                      }}
                    >
                      <span style={{ fontSize: "0.76rem", fontWeight: "800", color: active ? "#d97706" : "var(--text-primary)" }}>
                        {opt.title}
                      </span>
                      <span style={{ fontSize: "0.69rem", color: "var(--text-secondary)", lineHeight: 1.35 }}>
                        {opt.desc}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Calculation & Live Preview Table */}
          {(() => {
            if (!kelas?.siswa || kelas.siswa.length === 0) return null;

            const skema = kelas?.skemaPenilaian || {};
            const hasBonusPointsFeature = Boolean(skema.enableBonusStars && skema.bonusStarsAddToFinal !== false);
            const effectiveBonusMode = hasBonusPointsFeature ? bonusMode : "after";
            const maxCap = Number(skema.maxCap) || 100;

            const previewList = kelas.siswa.map(student => {
              let totalMurni = 0;
              kelas.kolomNilai.forEach(col => {
                const { score, isFilled } = getColScore(student, col, null);
                if (isFilled) {
                  totalMurni += score * (col.bobot / 100);
                }
              });

              const totalPoinBonus = hasBonusPointsFeature ? getStudentBonusFinalPoints(student.nilai, skema) : 0;

              totalMurni = parseFloat(totalMurni.toFixed(2));
              const normBase = effectiveBonusMode === "include"
                ? parseFloat((totalMurni + totalPoinBonus).toFixed(2))
                : totalMurni;
              const katrolLama = Number(student.nilai?._katrol) || 0;
              const effectiveKatrolAfter = resetExistingKatrol ? 0 : katrolLama;
              const normLama = Number(student.nilai?._norm) || 0;
              const finalCurrent = parseFloat(Math.min(maxCap, Math.max(0, totalMurni + katrolLama + normLama + totalPoinBonus)).toFixed(2));

              return {
                nisn: student.nisn,
                nama: student.nama,
                totalMurni,
                totalPoinBonus,
                normBase,
                katrolLama,
                effectiveKatrolAfter,
                normLama,
                finalCurrent
              };
            });

            const allBase = previewList.map(s => s.normBase);
            const minBase = Math.min(...allBase);
            const maxBase = Math.max(...allBase);
            const hasAnyBonusStars = previewList.some(s => s.totalPoinBonus > 0);
            const katrolStudentsCount = previewList.filter(s => s.katrolLama !== 0).length;

            const isParamReady = (() => {
              if (normMethod === "linear") return normLinearPoin !== "" && !isNaN(Number(normLinearPoin));
              if (normMethod === "minmax") return normMinTarget !== "" && normMaxTarget !== "" && !isNaN(Number(normMinTarget)) && !isNaN(Number(normMaxTarget));
              if (normMethod === "scalemax") return normMaxOnlyTarget !== "" && !isNaN(Number(normMaxOnlyTarget)) && Number(normMaxOnlyTarget) > 0;
              if (normMethod === "rescale") return normRescaleMin !== "" && normRescaleMax !== "" && !isNaN(Number(normRescaleMin)) && !isNaN(Number(normRescaleMax)) && Number(normRescaleMin) >= 0 && Number(normRescaleMax) <= 100 && Number(normRescaleMax) > Number(normRescaleMin);
              return false;
            })();

            const computedPreview = previewList.map(s => {
              if (!isParamReady) {
                return {
                  ...s,
                  normalizedScore: null,
                  predictedFinal: null,
                  newDelta: null,
                  isClippedByCap: false
                };
              }

              let rawNormalized = s.normBase;
              if (normMethod === "linear") {
                rawNormalized = s.normBase + (Number(normLinearPoin) || 0);
              } else if (normMethod === "minmax") {
                const minT = Number(normMinTarget);
                const maxT = Number(normMaxTarget);
                if (maxBase === minBase) {
                  rawNormalized = minT;
                } else {
                  rawNormalized = minT + ((s.normBase - minBase) / (maxBase - minBase)) * (maxT - minT);
                }
              } else if (normMethod === "scalemax") {
                const maxT = Number(normMaxOnlyTarget);
                if (maxBase === 0) {
                  rawNormalized = 0;
                } else {
                  rawNormalized = (s.normBase / maxBase) * maxT;
                }
              } else if (normMethod === "rescale") {
                const minB = Number(normRescaleMin);
                const maxB = Number(normRescaleMax);
                const cappedRatio = Math.min(100, Math.max(0, s.normBase)) / 100;
                rawNormalized = Math.min(maxB, Math.round(minB + cappedRatio * (maxB - minB)));
              }

              const clampedNormalized = parseFloat(Math.min(maxCap, Math.max(0, rawNormalized)).toFixed(2));
              const newDelta = parseFloat((clampedNormalized - s.normBase).toFixed(2));
              const extraBonusAfter = effectiveBonusMode === "after" ? s.totalPoinBonus : 0;
              const rawPredictedFinal = clampedNormalized + extraBonusAfter + s.effectiveKatrolAfter;
              const isClippedByCap = rawPredictedFinal > maxCap || rawNormalized > maxCap;
              const predictedFinal = parseFloat(Math.min(maxCap, Math.max(0, rawPredictedFinal)).toFixed(2));

              return {
                ...s,
                normalizedScore: clampedNormalized,
                predictedFinal,
                newDelta,
                isClippedByCap
              };
            });

            const avgCurrent = (computedPreview.reduce((sum, s) => sum + s.finalCurrent, 0) / computedPreview.length).toFixed(2);
            const avgPredictedFinal = isParamReady
              ? (computedPreview.reduce((sum, s) => sum + (s.predictedFinal || 0), 0) / computedPreview.length).toFixed(2)
              : "-";
            const clippedCount = isParamReady ? computedPreview.filter(s => s.isClippedByCap).length : 0;

            return (
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", fontSize: "0.78rem", backgroundColor: "var(--bg-tertiary)", padding: "8px 12px", borderRadius: "6px" }}>
                  <span>
                    Rata-rata Akhir: <strong>{avgCurrent}</strong>
                    {isParamReady ? (
                      <> ➔ <strong style={{ color: "var(--primary)" }}>{avgPredictedFinal}</strong></>
                    ) : (
                      <span style={{ color: "var(--text-muted)", marginLeft: "6px" }}>(Masukkan target untuk simulasi)</span>
                    )}
                  </span>
                  <span>
                    {effectiveBonusMode === "include" && hasAnyBonusStars ? "Rentang Dasar (Murni+⭐)" : "Rentang Murni"}:{" "}
                    <strong>{minBase} – {maxBase}</strong>
                  </span>
                </div>

                {clippedCount > 0 && (
                  <div style={{ fontSize: "0.73rem", color: "#f59e0b", backgroundColor: "rgba(245,158,11,0.08)", border: "1px solid rgba(245,158,11,0.28)", borderRadius: "6px", padding: "6px 10px" }}>
                    ⚠️ Terdapat <strong>{clippedCount} siswa</strong> yang total akhirnya melampaui MaxCap ({maxCap}), sehingga otomatis dipotong menjadi <strong>{maxCap}</strong>.
                  </div>
                )}

                {katrolStudentsCount > 0 && (
                  <div style={{ fontSize: "0.73rem", color: resetExistingKatrol ? "var(--text-secondary)" : "#34d399", backgroundColor: resetExistingKatrol ? "var(--bg-secondary)" : "rgba(16,185,129,0.08)", border: resetExistingKatrol ? "1px solid var(--border-color)" : "1px solid rgba(16,185,129,0.22)", borderRadius: "6px", padding: "8px 10px", display: "flex", flexDirection: "column", gap: "6px" }}>
                    <div>
                      🔒 Terdapat <strong>{katrolStudentsCount} siswa</strong> dengan <strong>Katrol Rahasia</strong> aktif. Normalisasi (<code>📐</code>) disimpan terpisah sehingga katrol lama {resetExistingKatrol ? "akan ikut direset ke 0" : "tetap ikut dijumlahkan di atas hasil normalisasi (dibatasi MaxCap)"}.
                    </div>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: "7px", cursor: "pointer", fontWeight: "700", color: "var(--text-primary)", fontSize: "0.74rem" }}>
                      <input
                        type="checkbox"
                        checked={resetExistingKatrol}
                        onChange={(e) => setResetExistingKatrol(e.target.checked)}
                        style={{ accentColor: "var(--primary)", width: "14px", height: "14px", cursor: "pointer" }}
                      />
                      <span>Reset Katrol Rahasia lama agar tidak menumpuk di atas hasil normalisasi</span>
                    </label>
                  </div>
                )}

                <div style={{ maxHeight: "220px", overflowY: "auto", border: "1px solid var(--border-color)", borderRadius: "8px" }}>
                  <table style={{ width: "100%", fontSize: "0.78rem", borderCollapse: "collapse" }}>
                    <thead>
                      <tr style={{ backgroundColor: "var(--bg-tertiary)", borderBottom: "1px solid var(--border-color)", textAlign: "left" }}>
                        <th style={{ padding: "8px 10px" }}>Siswa</th>
                        <th style={{ padding: "8px 8px", textAlign: "center" }}>
                          {hasAnyBonusStars ? "Murni (+⭐)" : "Murni"}
                        </th>
                        <th style={{ padding: "8px 8px", textAlign: "center" }}>Saat Ini</th>
                        <th style={{ padding: "8px 8px", textAlign: "center" }}>Kurva</th>
                        <th style={{ padding: "8px 8px", textAlign: "center" }}>Prediksi Akhir</th>
                        <th style={{ padding: "8px 8px", textAlign: "center" }}>Δ Norm</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...computedPreview]
                        .sort((a, b) => (a.nama || "").localeCompare(b.nama || ""))
                        .map(s => (
                          <tr key={s.nisn} style={{ borderBottom: "1px solid var(--border-color)" }}>
                            <td style={{ padding: "6px 10px", fontWeight: "600" }}>{s.nama}</td>
                            <td style={{ padding: "6px 8px", textAlign: "center", color: "var(--text-muted)" }}>
                              <span>{s.totalMurni}</span>
                              {s.totalPoinBonus > 0 && (
                                <span style={{ display: "block", fontSize: "0.66rem", color: "#d97706", fontWeight: "700" }}>
                                  +{s.totalPoinBonus} ⭐
                                </span>
                              )}
                            </td>
                            <td style={{ padding: "6px 8px", textAlign: "center" }}>{s.finalCurrent}</td>
                            <td style={{ padding: "6px 8px", textAlign: "center", fontWeight: "700", color: isParamReady ? "var(--text-secondary)" : "var(--text-muted)" }}>
                              {isParamReady ? s.normalizedScore : "-"}
                            </td>
                            <td style={{ padding: "6px 8px", textAlign: "center", fontWeight: "800", color: isParamReady ? "var(--primary)" : "var(--text-muted)" }}>
                              {isParamReady ? (
                                <div style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", gap: "1px" }}>
                                  <span>{s.predictedFinal}</span>
                                  {(s.effectiveKatrolAfter !== 0 || s.isClippedByCap) && (
                                    <span style={{ fontSize: "0.6rem", fontWeight: "700", color: s.isClippedByCap ? "#f59e0b" : "#34d399" }}>
                                      {s.effectiveKatrolAfter !== 0 ? `🔒${s.effectiveKatrolAfter > 0 ? `+${s.effectiveKatrolAfter}` : s.effectiveKatrolAfter}` : ""}
                                      {s.effectiveKatrolAfter !== 0 && s.isClippedByCap ? " • " : ""}
                                      {s.isClippedByCap ? "Cap" : ""}
                                    </span>
                                  )}
                                </div>
                              ) : "-"}
                            </td>
                            <td style={{ padding: "6px 8px", textAlign: "center", fontWeight: "700", color: !isParamReady ? "var(--text-muted)" : s.newDelta >= 0 ? "#10b981" : "#ef4444" }}>
                              {isParamReady ? (s.newDelta >= 0 ? `+${s.newDelta}` : s.newDelta) : "-"}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>

                {/* Action buttons */}
                <div style={{ display: "flex", gap: "8px", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid var(--border-color)", paddingTop: "12px", marginTop: "6px" }}>
                  <button
                    onClick={async () => {
                      if (handleLockedAction()) return;
                      triggerConfirm("⚠️ Apakah Anda yakin ingin MERESET semua penyesuaian Normalisasi kelas ini? (Nilai Katrol Rahasia individual 🔒 tetap dipertahankan)", async () => {
                        setIsSavingNorm(true);
                        try {
                          const res = await fetch(`/api/kelas/${classId}/siswa/bulk-nilai`, {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              updates: kelas.siswa.map(s => ({ nisn: s.nisn, nilai: { _norm: null } }))
                            }),
                          });
                          if (!res.ok) throw new Error("Gagal mereset normalisasi");
                          onClose();
                          fetchClassDetail();
                        } catch {
                          triggerAlert("Gagal mereset normalisasi.", null, { title: "Gagal", isDanger: true });
                        } finally {
                          setIsSavingNorm(false);
                        }
                      }, { confirmText: "Ya, Reset Normalisasi", isDanger: true });
                    }}
                    className="btn btn-secondary"
                    style={{ padding: "6px 12px", fontSize: "0.78rem", color: "var(--danger)", borderColor: "rgba(239, 68, 68, 0.2)" }}
                    disabled={isSavingNorm}
                  >
                    🗑️ Reset Normalisasi
                  </button>

                  <div style={{ display: "flex", gap: "8px" }}>
                    <button
                      onClick={onClose}
                      className="btn btn-secondary"
                      style={{ padding: "6px 14px", fontSize: "0.82rem" }}
                      disabled={isSavingNorm}
                    >
                      Batal
                    </button>
                    <button
                      onClick={async () => {
                        if (!isParamReady || handleLockedAction()) return;

                        const incompleteCount = (kelas.siswa || []).filter(student => {
                          let count = 0;
                          kelas.kolomNilai.forEach(col => {
                            const { isAllFilled } = getColScore(student, col, null);
                            if (isAllFilled) count++;
                          });
                          return count < (kelas.kolomNilai?.length || 0);
                        }).length;

                        const applyAction = async () => {
                          setIsSavingNorm(true);
                          try {
                            const res = await fetch(`/api/kelas/${classId}/siswa/bulk-nilai`, {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                updates: computedPreview.map(s => {
                                  const nilaiPatch = {
                                    _norm: s.newDelta === 0 ? null : s.newDelta
                                  };
                                  if (resetExistingKatrol) {
                                    nilaiPatch._katrol = null;
                                  }
                                  return {
                                    nisn: s.nisn,
                                    nilai: nilaiPatch
                                  };
                                })
                              }),
                            });
                            if (!res.ok) {
                              await alertAsync("Gagal menerapkan normalisasi.");
                            }
                            onClose();
                            fetchClassDetail();
                          } catch {
                            await alertAsync("Gagal menerapkan normalisasi.");
                          } finally {
                            setIsSavingNorm(false);
                          }
                        };

                        if (incompleteCount > 0) {
                          triggerConfirm(
                            `⚠️ Ada ${incompleteCount} siswa yang nilai komponennya belum lengkap. Jika Anda melanjutkan, pengisian nilai baru nantinya akan bertambah di atas nilai katrol/normalisasi ini. Tetap terapkan?`,
                            applyAction,
                            { confirmText: "Tetap Terapkan", isDanger: true }
                          );
                        } else {
                          applyAction();
                        }
                      }}
                      className="btn btn-primary"
                      style={{
                        padding: "6px 16px",
                        fontSize: "0.82rem",
                        fontWeight: "700",
                        opacity: isParamReady ? 1 : 0.65,
                        cursor: isParamReady ? "pointer" : "not-allowed"
                      }}
                      disabled={isSavingNorm || !isParamReady}
                    >
                      {isSavingNorm ? "Terapkan..." : isParamReady ? `Terapkan Normalisasi (${computedPreview.length} Siswa)` : "Isi Parameter di Atas"}
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
}
