"use client";

import React, { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import * as XLSX from "xlsx";
import { useConfirm } from "@/components/ConfirmProvider";
import {
  INCOME_CATEGORIES,
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  computeFinanceLedger,
} from "@/lib/superadminFinance";

const formatRp = (val) => {
  const num = Number(val) || 0;
  return `Rp ${Math.abs(num).toLocaleString("id-ID")}`;
};

const formatMonthLabel = (ym) => {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || "-";
  const [year, month] = ym.split("-");
  const names = [
    "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
    "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
  ];
  return `${names[Number(month) - 1] || month} ${year}`;
};

export default function SuperadminFinancePanel({ financeLogs = [], onRefresh }) {
  const { triggerConfirm, alertAsync, showSuccess } = useConfirm();

  // Filter states
  const [searchQuery, setSearchQuery] = useState("");
  const [filterType, setFilterType] = useState("all");
  const [filterSource, setFilterSource] = useState("all");
  const [filterCategory, setFilterCategory] = useState("all");
  const [filterPeriod, setFilterPeriod] = useState("all");
  const [customStartDate, setCustomStartDate] = useState("");
  const [customEndDate, setCustomEndDate] = useState("");
  const [breakdownTab, setBreakdownTab] = useState("expense"); // 'expense' | 'income'

  // Add / Edit Modal states
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [txType, setTxType] = useState("income");
  const [txCategory, setTxCategory] = useState(INCOME_CATEGORIES[0]);
  const [txCustomCategory, setTxCustomCategory] = useState("");
  const [txDate, setTxDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [txAmount, setTxAmount] = useState("");
  const [txMethod, setTxMethod] = useState(PAYMENT_METHODS[0]);
  const [txParty, setTxParty] = useState("");
  const [txDesc, setTxDesc] = useState("");
  const [savingTx, setSavingTx] = useState(false);

  const ledger = useMemo(
    () =>
      computeFinanceLedger(financeLogs, {
        type: filterType,
        source: filterSource,
        category: filterCategory,
        period: filterPeriod,
        startDate: customStartDate,
        endDate: customEndDate,
        search: searchQuery,
      }),
    [
      financeLogs,
      filterType,
      filterSource,
      filterCategory,
      filterPeriod,
      customStartDate,
      customEndDate,
      searchQuery,
    ]
  );

  const {
    filteredEntries,
    categories,
    overallTotals,
    filteredTotals,
    monthlySummary,
    incomeCategoriesBreakdown,
    expenseCategoriesBreakdown,
  } = ledger;

  const hasActiveFilter =
    searchQuery.trim() !== "" ||
    filterType !== "all" ||
    filterSource !== "all" ||
    filterCategory !== "all" ||
    filterPeriod !== "all";

  const resetFilters = () => {
    setSearchQuery("");
    setFilterType("all");
    setFilterSource("all");
    setFilterCategory("all");
    setFilterPeriod("all");
    setCustomStartDate("");
    setCustomEndDate("");
  };

  const openCreateModal = (initialType) => {
    const presetList = initialType === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    setEditingId(null);
    setTxType(initialType);
    setTxCategory(presetList[0]);
    setTxCustomCategory("");
    setTxDate(new Date().toISOString().slice(0, 10));
    setTxAmount("");
    setTxMethod(PAYMENT_METHODS[0]);
    setTxParty("");
    setTxDesc("");
    setTxModalOpen(true);
  };

  const openEditModal = (entry) => {
    const presetList = entry.type === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    const isPreset = presetList.includes(entry.category);
    setEditingId(entry.id);
    setTxType(entry.type);
    setTxCategory(isPreset ? entry.category : "__custom__");
    setTxCustomCategory(isPreset ? "" : entry.category);
    setTxDate(entry.date || new Date().toISOString().slice(0, 10));
    setTxAmount(String(entry.amount || ""));
    setTxMethod(PAYMENT_METHODS.includes(entry.method) ? entry.method : "Lainnya");
    setTxParty(entry.party === "-" ? "" : entry.party || "");
    setTxDesc(entry.description === "-" ? "" : entry.description || "");
    setTxModalOpen(true);
  };

  const handleTypeSwitch = (nextType) => {
    setTxType(nextType);
    const presetList = nextType === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    setTxCategory(presetList[0]);
    setTxCustomCategory("");
  };

  const handleSubmitTx = async (e) => {
    e.preventDefault();
    const effectiveCategory =
      txCategory === "__custom__" ? txCustomCategory.trim() : txCategory;
    const numericAmount = Number(txAmount);

    if (!effectiveCategory) {
      await alertAsync("Kategori transaksi wajib diisi.");
      return;
    }
    if (!txDate) {
      await alertAsync("Tanggal transaksi wajib diisi.");
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      await alertAsync("Nominal harus lebih dari 0.");
      return;
    }
    if (!txDesc.trim()) {
      await alertAsync("Keterangan transaksi wajib diisi.");
      return;
    }

    setSavingTx(true);
    try {
      const isEdit = Boolean(editingId);
      const res = await fetch("/api/superadmin/finance/transaksi", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(isEdit ? { id: editingId } : {}),
          type: txType,
          category: effectiveCategory,
          date: txDate,
          amount: numericAmount,
          method: txMethod,
          party: txParty.trim(),
          description: txDesc.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        await alertAsync(data.error || "Gagal menyimpan transaksi.");
        return;
      }

      setTxModalOpen(false);
      if (onRefresh) await onRefresh();
      showSuccess(
        isEdit
          ? "Catatan transaksi berhasil diperbarui!"
          : txType === "income"
            ? "Pemasukan berhasil dicatat!"
            : "Pengeluaran berhasil dicatat!"
      );
    } catch (err) {
      console.error("Failed saving cashflow tx:", err);
      await alertAsync("Terjadi kesalahan koneksi server.");
    } finally {
      setSavingTx(false);
    }
  };

  const handleDeleteTx = (entry) => {
    triggerConfirm(
      `Apakah Anda yakin ingin menghapus catatan ${entry.type === "income" ? "pemasukan" : "pengeluaran"} "${entry.category}" senilai ${formatRp(entry.amount)}?`,
      async () => {
        try {
          const res = await fetch(
            `/api/superadmin/finance/transaksi?id=${encodeURIComponent(entry.id)}`,
            { method: "DELETE" }
          );
          const data = await res.json();
          if (!res.ok) {
            await alertAsync(data.error || "Gagal menghapus catatan.");
            return false;
          }
          if (onRefresh) await onRefresh();
          return true;
        } catch (err) {
          console.error("Delete tx failed:", err);
          await alertAsync("Terjadi kesalahan koneksi server.");
          return false;
        }
      },
      {
        title: "🗑️ Hapus Catatan Keuangan",
        confirmText: "Ya, Hapus",
        loadingText: "Menghapus catatan...",
        successText: "Catatan transaksi berhasil dihapus.",
        isDanger: true,
      }
    );
  };

  const handleExportExcel = () => {
    if (filteredEntries.length === 0) {
      alertAsync("Tidak ada data transaksi untuk diekspor.");
      return;
    }

    const ledgerRows = filteredEntries.map((e, idx) => ({
      No: idx + 1,
      Tanggal: e.date,
      Tipe: e.type === "income" ? "Pemasukan" : "Pengeluaran",
      Sumber: e.source === "manual" ? "Manual" : "Otomatis Sistem",
      Kategori: e.category,
      Metode: e.method,
      "Pihak / Guru": e.party,
      Keterangan: e.description,
      "Pemasukan (Rp)": e.type === "income" ? e.amount : 0,
      "Pengeluaran (Rp)": e.type === "expense" ? e.amount : 0,
      "Saldo Berjalan (Rp)": e.runningBalance,
    }));

    const summaryRows = [
      { Metrik: "Total Pemasukan (Filter)", Nilai: filteredTotals.totalIncome },
      { Metrik: " - Pemasukan Otomatis Langganan", Nilai: filteredTotals.systemIncome },
      { Metrik: " - Pemasukan Manual", Nilai: filteredTotals.manualIncome },
      { Metrik: "Total Pengeluaran (Filter)", Nilai: filteredTotals.totalExpense },
      { Metrik: " - Pengeluaran Manual / Operasional", Nilai: filteredTotals.manualExpense },
      { Metrik: " - Biaya Mitra (Redeem Tunai)", Nilai: filteredTotals.systemExpense },
      { Metrik: "Saldo / Laba Bersih", Nilai: filteredTotals.netBalance },
      { Metrik: "Margin Bersih (%)", Nilai: `${filteredTotals.profitMargin}%` },
    ];

    const monthlyRows = monthlySummary.map((m) => ({
      Bulan: formatMonthLabel(m.month),
      "Pemasukan (Rp)": m.income,
      "Pengeluaran (Rp)": m.expense,
      "Arus Kas Bersih (Rp)": m.net,
      "Jumlah Transaksi": m.count,
    }));

    const wb = XLSX.utils.book_new();
    const wsLedger = XLSX.utils.json_to_sheet(ledgerRows);
    const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
    const wsMonthly = XLSX.utils.json_to_sheet(monthlyRows);

    XLSX.utils.book_append_sheet(wb, wsLedger, "Buku Kas");
    XLSX.utils.book_append_sheet(wb, wsSummary, "Ringkasan");
    XLSX.utils.book_append_sheet(wb, wsMonthly, "Rekap Bulanan");

    const fileName = `Catatan_Keuangan_CekNilai_${new Date().toISOString().slice(0, 10)}.xlsx`;
    XLSX.writeFile(wb, fileName);
    showSuccess("Laporan Excel berhasil diunduh!");
  };

  const maxMonthlyBar = useMemo(() => {
    let maxVal = 1;
    monthlySummary.slice(0, 6).forEach((m) => {
      if (m.income > maxVal) maxVal = m.income;
      if (m.expense > maxVal) maxVal = m.expense;
    });
    return maxVal;
  }, [monthlySummary]);

  const activeCategoryBreakdown =
    breakdownTab === "income" ? incomeCategoriesBreakdown : expenseCategoriesBreakdown;

  const pointLogs = useMemo(
    () =>
      (financeLogs || []).filter(
        (l) => l.aksi === "REFERRAL_POINTS" || l.aksi === "REDEEM_POINTS"
      ),
    [financeLogs]
  );

  const activeCategoryPresets =
    txType === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      <style>{`
        .fin-kpi-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 14px;
        }
        .fin-two-col {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 16px;
        }
        .fin-filter-grid {
          display: flex;
          flex-wrap: wrap;
          gap: 10px;
          align-items: center;
        }
        .fin-desktop-table {
          display: block;
        }
        .fin-mobile-cards {
          display: none;
        }
        @media (max-width: 900px) {
          .fin-kpi-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .fin-two-col {
            grid-template-columns: 1fr;
          }
        }
        @media (max-width: 767px) {
          .fin-desktop-table {
            display: none;
          }
          .fin-mobile-cards {
            display: flex;
            flex-direction: column;
            gap: 10px;
          }
          .fin-filter-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
          }
          .fin-filter-search {
            grid-column: 1 / -1;
          }
        }
      `}</style>

      {/* Top Action Header */}
      <div
        className="glass-card"
        style={{
          padding: "16px 20px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "12px",
        }}
      >
        <div>
          <h3 style={{ margin: 0, fontSize: "1.15rem", fontWeight: "800" }}>
            📒 Catatan Pemasukan &amp; Pengeluaran
          </h3>
          <p style={{ margin: "3px 0 0 0", fontSize: "0.82rem", color: "var(--text-muted)" }}>
            Kelola buku kas lengkap: transaksi otomatis langganan &amp; mitra serta catatan pemasukan/pengeluaran manual.
          </p>
        </div>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={() => openCreateModal("income")}
            className="btn btn-primary"
            style={{
              padding: "8px 14px",
              fontSize: "0.84rem",
              backgroundColor: "#10b981",
              borderColor: "#10b981",
              fontWeight: "700",
            }}
          >
            ➕ Catat Pemasukan
          </button>
          <button
            type="button"
            onClick={() => openCreateModal("expense")}
            className="btn btn-danger"
            style={{
              padding: "8px 14px",
              fontSize: "0.84rem",
              fontWeight: "700",
            }}
          >
            ➖ Catat Pengeluaran
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="btn btn-secondary"
            style={{
              padding: "8px 14px",
              fontSize: "0.84rem",
              fontWeight: "700",
            }}
            title="Ekspor Buku Kas ke Excel (.xlsx)"
          >
            📥 Ekspor Excel
          </button>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="fin-kpi-grid">
        <div
          className="glass-card"
          style={{ padding: "18px 20px", borderTop: "4px solid #10b981" }}
        >
          <div style={{ fontSize: "0.75rem", fontWeight: "700", color: "var(--text-muted)", textTransform: "uppercase" }}>
            Total Pemasukan {hasActiveFilter ? "(Filter)" : ""}
          </div>
          <div style={{ fontSize: "1.55rem", fontWeight: "900", color: "#10b981", marginTop: "6px", lineHeight: 1.15 }}>
            +{formatRp(filteredTotals.totalIncome)}
          </div>
          <div style={{ fontSize: "0.74rem", color: "var(--text-secondary)", marginTop: "6px" }}>
            Otomatis: {formatRp(filteredTotals.systemIncome)} • Manual: {formatRp(filteredTotals.manualIncome)}
          </div>
        </div>

        <div
          className="glass-card"
          style={{ padding: "18px 20px", borderTop: "4px solid #ef4444" }}
        >
          <div style={{ fontSize: "0.75rem", fontWeight: "700", color: "var(--text-muted)", textTransform: "uppercase" }}>
            Total Pengeluaran {hasActiveFilter ? "(Filter)" : ""}
          </div>
          <div style={{ fontSize: "1.55rem", fontWeight: "900", color: "#ef4444", marginTop: "6px", lineHeight: 1.15 }}>
            -{formatRp(filteredTotals.totalExpense)}
          </div>
          <div style={{ fontSize: "0.74rem", color: "var(--text-secondary)", marginTop: "6px" }}>
            Opex Manual: {formatRp(filteredTotals.manualExpense)} • Mitra: {formatRp(filteredTotals.systemExpense)}
          </div>
        </div>

        <div
          className="glass-card"
          style={{
            padding: "18px 20px",
            borderTop: `4px solid ${filteredTotals.netBalance >= 0 ? "var(--primary)" : "#f59e0b"}`,
          }}
        >
          <div style={{ fontSize: "0.75rem", fontWeight: "700", color: "var(--text-muted)", textTransform: "uppercase" }}>
            Saldo Bersih {hasActiveFilter ? "(Filter)" : ""}
          </div>
          <div
            style={{
              fontSize: "1.55rem",
              fontWeight: "900",
              color: filteredTotals.netBalance >= 0 ? "var(--primary)" : "#ef4444",
              marginTop: "6px",
              lineHeight: 1.15,
            }}
          >
            {filteredTotals.netBalance < 0 ? "-" : ""}
            {formatRp(filteredTotals.netBalance)}
          </div>
          <div style={{ fontSize: "0.74rem", color: "var(--text-secondary)", marginTop: "6px" }}>
            Margin: {filteredTotals.profitMargin}% • Saldo Total: {overallTotals.netBalance < 0 ? "-" : ""}{formatRp(overallTotals.netBalance)}
          </div>
        </div>

        <div
          className="glass-card"
          style={{ padding: "18px 20px", borderTop: "4px solid #8b5cf6" }}
        >
          <div style={{ fontSize: "0.75rem", fontWeight: "700", color: "var(--text-muted)", textTransform: "uppercase" }}>
            Jumlah Transaksi
          </div>
          <div style={{ fontSize: "1.55rem", fontWeight: "900", color: "var(--text-primary)", marginTop: "6px", lineHeight: 1.15 }}>
            {filteredTotals.totalCount}
          </div>
          <div style={{ fontSize: "0.74rem", color: "var(--text-secondary)", marginTop: "6px" }}>
            {filteredTotals.incomeCount} masuk • {filteredTotals.expenseCount} keluar
          </div>
        </div>
      </div>

      {/* Analytics Row: Monthly Cashflow + Category Breakdown */}
      <div className="fin-two-col">
        <div className="glass-card" style={{ padding: "18px 20px", display: "flex", flexDirection: "column", gap: "12px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h4 style={{ margin: 0, fontSize: "0.95rem", fontWeight: "800" }}>
              📊 Rekap Arus Kas Bulanan
            </h4>
            <span style={{ fontSize: "0.74rem", color: "var(--text-muted)" }}>
              Maks. 6 bulan terakhir
            </span>
          </div>

          {monthlySummary.length === 0 ? (
            <div style={{ padding: "20px", textAlign: "center", fontSize: "0.84rem", color: "var(--text-muted)" }}>
              Belum ada data transaksi pada filter yang dipilih.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {monthlySummary.slice(0, 6).map((m) => (
                <div
                  key={m.month}
                  style={{
                    padding: "10px 12px",
                    borderRadius: "10px",
                    backgroundColor: "var(--bg-secondary)",
                    border: "1px solid var(--border-color)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "0.82rem" }}>
                    <strong>{formatMonthLabel(m.month)}</strong>
                    <span style={{ fontWeight: "800", color: m.net >= 0 ? "#10b981" : "#ef4444" }}>
                      {m.net >= 0 ? "+" : "-"}
                      {formatRp(m.net)}
                    </span>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.72rem" }}>
                      <span style={{ width: "54px", color: "#10b981", fontWeight: "700" }}>Masuk</span>
                      <div style={{ flex: 1, height: "6px", borderRadius: "9999px", backgroundColor: "var(--bg-primary)", overflow: "hidden" }}>
                        <div style={{ width: `${Math.round((m.income / maxMonthlyBar) * 100)}%`, height: "100%", backgroundColor: "#10b981" }} />
                      </div>
                      <span style={{ minWidth: "90px", textAlign: "right", fontWeight: "600" }}>{formatRp(m.income)}</span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.72rem" }}>
                      <span style={{ width: "54px", color: "#ef4444", fontWeight: "700" }}>Keluar</span>
                      <div style={{ flex: 1, height: "6px", borderRadius: "9999px", backgroundColor: "var(--bg-primary)", overflow: "hidden" }}>
                        <div style={{ width: `${Math.round((m.expense / maxMonthlyBar) * 100)}%`, height: "100%", backgroundColor: "#ef4444" }} />
                      </div>
                      <span style={{ minWidth: "90px", textAlign: "right", fontWeight: "600" }}>{formatRp(m.expense)}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="glass-card" style={{ padding: "18px 20px", display: "flex", flexDirection: "column", gap: "12px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <h4 style={{ margin: 0, fontSize: "0.95rem", fontWeight: "800" }}>
              🏷️ Komposisi Kategori
            </h4>
            <div style={{ display: "flex", gap: "4px", backgroundColor: "var(--bg-secondary)", padding: "3px", borderRadius: "8px", border: "1px solid var(--border-color)" }}>
              <button
                type="button"
                onClick={() => setBreakdownTab("expense")}
                style={{
                  padding: "4px 10px",
                  fontSize: "0.74rem",
                  fontWeight: "700",
                  borderRadius: "6px",
                  border: "none",
                  cursor: "pointer",
                  backgroundColor: breakdownTab === "expense" ? "#ef4444" : "transparent",
                  color: breakdownTab === "expense" ? "#ffffff" : "var(--text-secondary)",
                }}
              >
                Pengeluaran
              </button>
              <button
                type="button"
                onClick={() => setBreakdownTab("income")}
                style={{
                  padding: "4px 10px",
                  fontSize: "0.74rem",
                  fontWeight: "700",
                  borderRadius: "6px",
                  border: "none",
                  cursor: "pointer",
                  backgroundColor: breakdownTab === "income" ? "#10b981" : "transparent",
                  color: breakdownTab === "income" ? "#ffffff" : "var(--text-secondary)",
                }}
              >
                Pemasukan
              </button>
            </div>
          </div>

          {activeCategoryBreakdown.length === 0 ? (
            <div style={{ padding: "20px", textAlign: "center", fontSize: "0.84rem", color: "var(--text-muted)" }}>
              Belum ada data kategori {breakdownTab === "income" ? "pemasukan" : "pengeluaran"}.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "9px", maxHeight: "320px", overflowY: "auto" }}>
              {activeCategoryBreakdown.map((cat) => (
                <div
                  key={cat.name}
                  style={{
                    padding: "9px 11px",
                    borderRadius: "9px",
                    backgroundColor: "var(--bg-secondary)",
                    border: "1px solid var(--border-color)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "5px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "0.8rem" }}>
                    <span style={{ fontWeight: "700", color: "var(--text-primary)" }}>{cat.name}</span>
                    <span style={{ fontWeight: "800", color: breakdownTab === "income" ? "#10b981" : "#ef4444" }}>
                      {formatRp(cat.amount)} ({cat.pct}%)
                    </span>
                  </div>
                  <div style={{ height: "5px", borderRadius: "9999px", backgroundColor: "var(--bg-primary)", overflow: "hidden" }}>
                    <div
                      style={{
                        width: `${cat.pct}%`,
                        height: "100%",
                        backgroundColor: breakdownTab === "income" ? "#10b981" : "#ef4444",
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Filter Bar & Unified Ledger */}
      <div className="glass-card" style={{ padding: "20px", display: "flex", flexDirection: "column", gap: "16px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
          <h4 style={{ margin: 0, fontSize: "1rem", fontWeight: "800" }}>
            📑 Buku Kas Pemasukan &amp; Pengeluaran ({filteredEntries.length})
          </h4>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={resetFilters}
              className="btn btn-secondary"
              style={{ padding: "5px 10px", fontSize: "0.76rem" }}
            >
              ✕ Reset Filter
            </button>
          )}
        </div>

        <div className="fin-filter-grid">
          <input
            type="text"
            className="form-input fin-filter-search"
            placeholder="🔍 Cari keterangan, kategori, pihak, atau metode..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ flex: "1 1 220px", padding: "7px 12px", fontSize: "0.84rem" }}
          />
          <select
            className="form-input"
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            style={{ width: "auto", padding: "7px 10px", fontSize: "0.82rem" }}
          >
            <option value="all">Semua Tipe</option>
            <option value="income">💰 Pemasukan</option>
            <option value="expense">💸 Pengeluaran</option>
          </select>
          <select
            className="form-input"
            value={filterSource}
            onChange={(e) => setFilterSource(e.target.value)}
            style={{ width: "auto", padding: "7px 10px", fontSize: "0.82rem" }}
          >
            <option value="all">Semua Sumber</option>
            <option value="manual">✍️ Catatan Manual</option>
            <option value="system">⚙️ Otomatis Sistem</option>
          </select>
          <select
            className="form-input"
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            style={{ width: "auto", maxWidth: "180px", padding: "7px 10px", fontSize: "0.82rem" }}
          >
            <option value="all">Semua Kategori</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
          <select
            className="form-input"
            value={filterPeriod}
            onChange={(e) => setFilterPeriod(e.target.value)}
            style={{ width: "auto", padding: "7px 10px", fontSize: "0.82rem" }}
          >
            <option value="all">Semua Waktu</option>
            <option value="this_month">Bulan Ini</option>
            <option value="last_month">Bulan Lalu</option>
            <option value="this_year">Tahun Ini</option>
            <option value="custom">Rentang Tanggal</option>
          </select>
        </div>

        {filterPeriod === "custom" && (
          <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center", padding: "10px 12px", borderRadius: "10px", backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border-color)" }}>
            <span style={{ fontSize: "0.8rem", fontWeight: "700", color: "var(--text-secondary)" }}>Dari:</span>
            <input
              type="date"
              className="form-input"
              value={customStartDate}
              onChange={(e) => setCustomStartDate(e.target.value)}
              style={{ width: "auto", padding: "5px 10px", fontSize: "0.8rem" }}
            />
            <span style={{ fontSize: "0.8rem", fontWeight: "700", color: "var(--text-secondary)" }}>Sampai:</span>
            <input
              type="date"
              className="form-input"
              value={customEndDate}
              onChange={(e) => setCustomEndDate(e.target.value)}
              style={{ width: "auto", padding: "5px 10px", fontSize: "0.8rem" }}
            />
          </div>
        )}

        {/* Desktop Ledger Table */}
        <div className="fin-desktop-table" style={{ overflowX: "auto", maxHeight: "480px" }}>
          <table className="premium-table" style={{ width: "100%" }}>
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>Tipe &amp; Sumber</th>
                <th>Kategori &amp; Metode</th>
                <th>Pihak / Keterangan</th>
                <th style={{ textAlign: "right" }}>Nominal</th>
                <th style={{ textAlign: "right" }}>Saldo Kas</th>
                <th style={{ textAlign: "right" }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filteredEntries.map((e) => {
                const isInc = e.type === "income";
                return (
                  <tr key={e.id}>
                    <td style={{ whiteSpace: "nowrap", fontWeight: "600" }}>
                      {e.date || "-"}
                      <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", fontWeight: "500" }}>
                        {e.timestamp ? new Date(e.timestamp).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) : ""}
                      </div>
                    </td>
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: "4px", alignItems: "flex-start" }}>
                        <span
                          style={{
                            padding: "2px 7px",
                            borderRadius: "5px",
                            fontSize: "0.72rem",
                            fontWeight: "800",
                            backgroundColor: isInc ? "rgba(16,185,129,0.14)" : "rgba(239,68,68,0.14)",
                            color: isInc ? "#10b981" : "#ef4444",
                          }}
                        >
                          {isInc ? "+ PEMASUKAN" : "- PENGELUARAN"}
                        </span>
                        <span style={{ fontSize: "0.68rem", color: "var(--text-muted)", fontWeight: "600" }}>
                          {e.source === "manual" ? "✍️ Manual" : "⚙️ Otomatis"}
                        </span>
                      </div>
                    </td>
                    <td>
                      <div style={{ fontWeight: "700", fontSize: "0.84rem" }}>{e.category}</div>
                      <div style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>{e.method}</div>
                    </td>
                    <td style={{ maxWidth: "280px", whiteSpace: "normal" }}>
                      {e.party && e.party !== "-" && (
                        <div style={{ fontSize: "0.75rem", fontWeight: "700", color: "var(--primary)", marginBottom: "2px" }}>
                          {e.party}
                        </div>
                      )}
                      <div style={{ fontSize: "0.82rem", color: "var(--text-secondary)" }}>{e.description}</div>
                    </td>
                    <td style={{ textAlign: "right", fontWeight: "800", whiteSpace: "nowrap", color: isInc ? "#10b981" : "#ef4444" }}>
                      {isInc ? "+" : "-"}{formatRp(e.amount)}
                    </td>
                    <td style={{ textAlign: "right", fontWeight: "700", whiteSpace: "nowrap", fontSize: "0.82rem", color: e.runningBalance >= 0 ? "var(--text-primary)" : "#ef4444" }}>
                      {e.runningBalance < 0 ? "-" : ""}{formatRp(e.runningBalance)}
                    </td>
                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                      {e.editable ? (
                        <div style={{ display: "inline-flex", gap: "6px" }}>
                          <button
                            type="button"
                            onClick={() => openEditModal(e)}
                            className="btn btn-secondary"
                            style={{ padding: "4px 8px", fontSize: "0.74rem" }}
                            title="Edit catatan"
                          >
                            ✏️
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteTx(e)}
                            className="btn btn-danger"
                            style={{ padding: "4px 8px", fontSize: "0.74rem" }}
                            title="Hapus catatan"
                          >
                            🗑️
                          </button>
                        </div>
                      ) : (
                        <span style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>Sistem</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filteredEntries.length === 0 && (
                <tr>
                  <td colSpan="7" style={{ textAlign: "center", padding: "28px", color: "var(--text-muted)" }}>
                    Belum ada catatan pemasukan atau pengeluaran yang sesuai filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Ledger Cards */}
        <div className="fin-mobile-cards">
          {filteredEntries.length === 0 ? (
            <div style={{ textAlign: "center", padding: "24px", color: "var(--text-muted)", fontSize: "0.85rem", backgroundColor: "var(--bg-secondary)", borderRadius: "10px" }}>
              Belum ada catatan pemasukan atau pengeluaran yang sesuai filter.
            </div>
          ) : (
            filteredEntries.map((e) => {
              const isInc = e.type === "income";
              return (
                <div
                  key={e.id}
                  style={{
                    padding: "12px",
                    borderRadius: "12px",
                    backgroundColor: "var(--bg-secondary)",
                    border: "1px solid var(--border-color)",
                    borderLeft: `4px solid ${isInc ? "#10b981" : "#ef4444"}`,
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px" }}>
                    <div>
                      <div style={{ fontWeight: "800", fontSize: "0.9rem" }}>{e.category}</div>
                      <div style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>
                        {e.date} • {e.method} • {e.source === "manual" ? "Manual" : "Sistem"}
                      </div>
                    </div>
                    <div style={{ textAlign: "right", flexShrink: 0 }}>
                      <div style={{ fontWeight: "900", fontSize: "0.95rem", color: isInc ? "#10b981" : "#ef4444" }}>
                        {isInc ? "+" : "-"}{formatRp(e.amount)}
                      </div>
                      <div style={{ fontSize: "0.68rem", color: "var(--text-muted)" }}>
                        Saldo: {e.runningBalance < 0 ? "-" : ""}{formatRp(e.runningBalance)}
                      </div>
                    </div>
                  </div>
                  <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)", lineHeight: 1.4 }}>
                    {e.party && e.party !== "-" ? <strong>{e.party} — </strong> : null}
                    {e.description}
                  </div>
                  {e.editable && (
                    <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px", paddingTop: "4px", borderTop: "1px solid var(--border-color)" }}>
                      <button
                        type="button"
                        onClick={() => openEditModal(e)}
                        className="btn btn-secondary"
                        style={{ padding: "5px 10px", fontSize: "0.75rem" }}
                      >
                        ✏️ Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteTx(e)}
                        className="btn btn-danger"
                        style={{ padding: "5px 10px", fontSize: "0.75rem" }}
                      >
                        🗑️ Hapus
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Preserved Section: Histori Distribusi & Penyesuaian Poin */}
      <div className="glass-card" style={{ padding: "24px" }}>
        <h4 style={{ margin: "0 0 16px 0", fontWeight: "800" }}>
          🪙 Histori Distribusi &amp; Penyesuaian Poin
        </h4>
        <div style={{ overflowX: "auto", maxHeight: "300px" }}>
          <table className="premium-table" style={{ width: "100%" }}>
            <thead>
              <tr>
                <th>Waktu</th>
                <th>Tipe Penyesuaian</th>
                <th>Guru</th>
                <th>Keterangan</th>
                <th style={{ textAlign: "right" }}>Nominal Poin</th>
              </tr>
            </thead>
            <tbody>
              {pointLogs.map((log) => {
                const date = new Date(log.timestamp).toLocaleString("id-ID");
                const matchPts = log.detail.match(/POINTS:([+-]?\d+)/);
                const nominalPoin = matchPts ? parseInt(matchPts[1], 10) : 0;
                const isPositive = nominalPoin > 0;
                const detailDesc = log.detail.replace(/POINTS:[+-]?\d+\s*\|\s*/, "");

                return (
                  <tr key={log.id}>
                    <td>{date}</td>
                    <td>
                      <span
                        style={{
                          padding: "2px 6px",
                          borderRadius: "4px",
                          fontSize: "0.75rem",
                          fontWeight: "bold",
                          backgroundColor: isPositive ? "rgba(16,185,129,0.15)" : "rgba(239,68,68,0.15)",
                          color: isPositive ? "var(--success)" : "var(--danger)",
                        }}
                      >
                        {isPositive ? "INCOME (POIN)" : "EXPENSE (POIN)"}
                      </span>
                    </td>
                    <td>
                      <strong>{log.namaGuru}</strong>
                      <br />
                      <span style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>
                        @{log.username}
                      </span>
                    </td>
                    <td style={{ fontSize: "0.85rem", maxWidth: "300px", whiteSpace: "normal" }}>
                      {detailDesc}
                    </td>
                    <td
                      style={{
                        textAlign: "right",
                        fontWeight: "bold",
                        color: isPositive ? "var(--success)" : "var(--danger)",
                      }}
                    >
                      {isPositive ? "+" : ""}
                      {nominalPoin} Poin
                    </td>
                  </tr>
                );
              })}
              {pointLogs.length === 0 && (
                <tr>
                  <td colSpan="5" style={{ textAlign: "center", color: "var(--text-muted)" }}>
                    Belum ada histori poin yang dicatat
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Transaction Modal */}
      {txModalOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            onClick={() => !savingTx && setTxModalOpen(false)}
            style={{
              position: "fixed",
              inset: 0,
              backgroundColor: "rgba(15, 23, 42, 0.65)",
              backdropFilter: "blur(6px)",
              zIndex: 99995,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "16px",
            }}
          >
            <div
              className="glass-card modal-content-scroll animate-fade-in"
              onClick={(e) => e.stopPropagation()}
              style={{
                width: "100%",
                maxWidth: "460px",
                border: "1px solid var(--border-focus)",
                boxShadow: "0 20px 44px rgba(0,0,0,0.32)",
                background: "var(--bg-primary)",
                padding: "22px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
                <h3 style={{ margin: 0, fontSize: "1.2rem", fontWeight: "800" }}>
                  {editingId ? "✏️ Edit Catatan Keuangan" : "📒 Tambah Catatan Keuangan"}
                </h3>
                <button
                  type="button"
                  onClick={() => !savingTx && setTxModalOpen(false)}
                  style={{ background: "none", border: "none", fontSize: "1.1rem", cursor: "pointer", color: "var(--text-muted)" }}
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSubmitTx} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                {/* Type Switcher */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px", padding: "4px", borderRadius: "10px", backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border-color)" }}>
                  <button
                    type="button"
                    onClick={() => handleTypeSwitch("income")}
                    disabled={savingTx}
                    style={{
                      padding: "8px",
                      borderRadius: "7px",
                      border: "none",
                      fontSize: "0.84rem",
                      fontWeight: "700",
                      cursor: "pointer",
                      backgroundColor: txType === "income" ? "#10b981" : "transparent",
                      color: txType === "income" ? "#ffffff" : "var(--text-secondary)",
                    }}
                  >
                    💰 Pemasukan
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTypeSwitch("expense")}
                    disabled={savingTx}
                    style={{
                      padding: "8px",
                      borderRadius: "7px",
                      border: "none",
                      fontSize: "0.84rem",
                      fontWeight: "700",
                      cursor: "pointer",
                      backgroundColor: txType === "expense" ? "#ef4444" : "transparent",
                      color: txType === "expense" ? "#ffffff" : "var(--text-secondary)",
                    }}
                  >
                    💸 Pengeluaran
                  </button>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Kategori</label>
                  <select
                    className="form-input"
                    value={txCategory}
                    onChange={(e) => setTxCategory(e.target.value)}
                    disabled={savingTx}
                    required
                  >
                    {activeCategoryPresets.map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                    <option value="__custom__">✏️ Kategori Kustom...</option>
                  </select>
                </div>

                {txCategory === "__custom__" && (
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Nama Kategori Kustom</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="Masukkan nama kategori..."
                      value={txCustomCategory}
                      onChange={(e) => setTxCustomCategory(e.target.value)}
                      disabled={savingTx}
                      required
                    />
                  </div>
                )}

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Tanggal</label>
                    <input
                      type="date"
                      className="form-input"
                      value={txDate}
                      onChange={(e) => setTxDate(e.target.value)}
                      disabled={savingTx}
                      required
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Metode Pembayaran</label>
                    <select
                      className="form-input"
                      value={txMethod}
                      onChange={(e) => setTxMethod(e.target.value)}
                      disabled={savingTx}
                    >
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">
                    Nominal (Rp){" "}
                    {Number(txAmount) > 0 && (
                      <span style={{ color: txType === "income" ? "#10b981" : "#ef4444", fontWeight: "700" }}>
                        • {formatRp(txAmount)}
                      </span>
                    )}
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    placeholder="Contoh: 150000"
                    className="form-input"
                    value={txAmount}
                    onChange={(e) => setTxAmount(e.target.value)}
                    disabled={savingTx}
                    required
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">
                    {txType === "income" ? "Sumber / Pihak Pemberi (Opsional)" : "Penerima / Vendor (Opsional)"}
                  </label>
                  <input
                    type="text"
                    placeholder={txType === "income" ? "Contoh: SMA Harapan Bangsa" : "Contoh: Vultr / OpenAI"}
                    className="form-input"
                    value={txParty}
                    onChange={(e) => setTxParty(e.target.value)}
                    disabled={savingTx}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Keterangan</label>
                  <textarea
                    rows={2}
                    placeholder={
                      txType === "income"
                        ? "Contoh: Pembayaran paket kolektif 10 akun guru"
                        : "Contoh: Perpanjangan VPS server bulan Desember"
                    }
                    className="form-input"
                    value={txDesc}
                    onChange={(e) => setTxDesc(e.target.value)}
                    disabled={savingTx}
                    required
                    style={{ resize: "none" }}
                  />
                </div>

                <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end", marginTop: "6px" }}>
                  <button
                    type="button"
                    onClick={() => setTxModalOpen(false)}
                    className="btn btn-secondary"
                    disabled={savingTx}
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className={txType === "income" ? "btn btn-primary" : "btn btn-danger"}
                    disabled={savingTx}
                    style={
                      txType === "income"
                        ? { backgroundColor: "#10b981", borderColor: "#10b981" }
                        : undefined
                    }
                  >
                    {savingTx ? (
                      <>
                        <span className="btn-spinner" />
                        <span>Menyimpan...</span>
                      </>
                    ) : editingId ? (
                      "Simpan Perubahan"
                    ) : txType === "income" ? (
                      "Simpan Pemasukan"
                    ) : (
                      "Simpan Pengeluaran"
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
