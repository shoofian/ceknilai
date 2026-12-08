export const INCOME_CATEGORIES = [
  "Langganan Sekolah / Kolektif",
  "Langganan Guru",
  "Jasa Setup & Pelatihan",
  "Sponsorship / Hibah",
  "Modal / Tambah Kas",
  "Pemasukan Lainnya",
];

export const EXPENSE_CATEGORIES = [
  "Server & Hosting",
  "Iklan & Marketing",
  "Langganan AI & API",
  "Domain & Infrastruktur",
  "Fee Mitra / Komisi",
  "Operasional Lainnya",
];

export const PAYMENT_METHODS = [
  "Transfer Bank",
  "QRIS / E-Wallet",
  "Tunai / Kas",
  "Virtual Account",
  "Lainnya",
];

export const MANUAL_CASHFLOW_ACTIONS = [
  "PEMASUKAN_MANUAL",
  "PENGELUARAN_MANUAL",
  "BIAYA_OPERASIONAL",
];

function sanitizePipeField(val) {
  return String(val || "")
    .replace(/\|/g, "/")
    .replace(/\r?\n/g, " ")
    .trim();
}

export function buildCashflowDetailString({
  category,
  date,
  amount,
  method = "Transfer Bank",
  party = "",
  description,
}) {
  const parts = [
    `KATEGORI:${sanitizePipeField(category)}`,
    `TANGGAL:${sanitizePipeField(date)}`,
    `NOMINAL:${Math.round(Number(amount) || 0)}`,
    `METODE:${sanitizePipeField(method || "Transfer Bank")}`,
  ];
  if (party && String(party).trim()) {
    parts.push(`PIHAK:${sanitizePipeField(party)}`);
  }
  parts.push(`KETERANGAN:${sanitizePipeField(description)}`);
  return parts.join(" | ");
}

function extractTag(detail, tagName) {
  if (!detail) return "";
  const regex = new RegExp(`${tagName}:([^|]+)`, "i");
  const match = detail.match(regex);
  return match ? match[1].trim() : "";
}

function extractKeterangan(detail) {
  if (!detail) return "";
  const idx = detail.search(/KETERANGAN:/i);
  if (idx !== -1) {
    return detail.slice(idx + "KETERANGAN:".length).trim();
  }
  return detail;
}

export function parseCashflowEntry(log) {
  if (!log || !log.aksi) return null;

  const detail = String(log.detail || "");
  const fallbackDate = log.timestamp
    ? new Date(log.timestamp).toISOString().slice(0, 10)
    : "";

  if (log.aksi === "PAYMENT_APPROVED") {
    const isYearly = detail.toUpperCase().includes("PAKET:TAHUNAN");
    const isMonthly = detail.toUpperCase().includes("PAKET:BULANAN");
    const nominalMatch = detail.match(/NOMINAL:(\d+)/i);
    const amount = nominalMatch
      ? parseInt(nominalMatch[1], 10)
      : isYearly
        ? 159000
        : isMonthly
          ? 19000
          : 0;

    return {
      id: log.id,
      aksi: log.aksi,
      type: "income",
      source: "system",
      editable: false,
      date: fallbackDate,
      timestamp: log.timestamp,
      category: isYearly ? "Langganan Tahunan" : isMonthly ? "Langganan Bulanan" : "Langganan Guru",
      method: "Transfer / Sistem",
      party: `${log.namaGuru || log.username} (@${log.username})`,
      description: detail,
      amount,
    };
  }

  if (
    log.aksi === "REDEEM_POINTS" &&
    detail.includes("PROSES_SELESAI") &&
    detail.toLowerCase().includes("tunai")
  ) {
    const nominalMatch = detail.match(/NOMINAL:(\d+)/i);
    const amount = nominalMatch ? parseInt(nominalMatch[1], 10) : 1000000;
    return {
      id: log.id,
      aksi: log.aksi,
      type: "expense",
      source: "system",
      editable: false,
      date: fallbackDate,
      timestamp: log.timestamp,
      category: "Biaya Mitra (Redeem Guru)",
      method: "Transfer Bank",
      party: `${log.namaGuru || log.username} (@${log.username})`,
      description: detail,
      amount,
    };
  }

  if (MANUAL_CASHFLOW_ACTIONS.includes(log.aksi)) {
    const isIncome = log.aksi === "PEMASUKAN_MANUAL";
    const category = extractTag(detail, "KATEGORI") || (isIncome ? "Pemasukan Lainnya" : "Operasional Lainnya");
    const dateTag = extractTag(detail, "TANGGAL");
    const date = /^\d{4}-\d{2}-\d{2}$/.test(dateTag) ? dateTag : fallbackDate;
    const nominalMatch = detail.match(/NOMINAL:(\d+)/i);
    const amount = nominalMatch ? parseInt(nominalMatch[1], 10) : 0;
    const method = extractTag(detail, "METODE") || "Transfer Bank";
    const party = extractTag(detail, "PIHAK") || (log.namaGuru ? `${log.namaGuru}` : "-");
    const description = extractKeterangan(detail) || "-";

    return {
      id: log.id,
      aksi: log.aksi,
      type: isIncome ? "income" : "expense",
      source: "manual",
      editable: true,
      date,
      timestamp: log.timestamp,
      category,
      method,
      party,
      description,
      amount,
    };
  }

  return null;
}

export function getPeriodDateRange(periodKey, now = new Date()) {
  const year = now.getFullYear();
  const month = now.getMonth(); // 0-11
  const pad = (n) => String(n).padStart(2, "0");

  if (periodKey === "this_month") {
    const lastDay = new Date(year, month + 1, 0).getDate();
    return {
      start: `${year}-${pad(month + 1)}-01`,
      end: `${year}-${pad(month + 1)}-${pad(lastDay)}`,
    };
  }
  if (periodKey === "last_month") {
    const prev = new Date(year, month - 1, 1);
    const pYear = prev.getFullYear();
    const pMonth = prev.getMonth();
    const lastDay = new Date(pYear, pMonth + 1, 0).getDate();
    return {
      start: `${pYear}-${pad(pMonth + 1)}-01`,
      end: `${pYear}-${pad(pMonth + 1)}-${pad(lastDay)}`,
    };
  }
  if (periodKey === "this_year") {
    return {
      start: `${year}-01-01`,
      end: `${year}-12-31`,
    };
  }
  return { start: "", end: "" };
}

export function computeFinanceLedger(financeLogs = [], filters = {}) {
  const {
    type = "all", // 'all' | 'income' | 'expense'
    source = "all", // 'all' | 'manual' | 'system'
    category = "all",
    method = "all",
    period = "all", // 'all' | 'this_month' | 'last_month' | 'this_year' | 'custom'
    startDate = "",
    endDate = "",
    search = "",
  } = filters;

  const allEntries = (financeLogs || [])
    .map(parseCashflowEntry)
    .filter(Boolean)
    .sort((a, b) => {
      const dateCmp = String(b.date || "").localeCompare(String(a.date || ""));
      if (dateCmp !== 0) return dateCmp;
      return new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime();
    });

  // Compute running balance chronologically across ALL entries so each row shows real cash position
  const chronoAll = [...allEntries].reverse();
  let running = 0;
  const balanceMap = new Map();
  chronoAll.forEach((entry) => {
    running += entry.type === "income" ? entry.amount : -entry.amount;
    balanceMap.set(entry.id, running);
  });

  const entriesWithBalance = allEntries.map((e) => ({
    ...e,
    runningBalance: balanceMap.get(e.id) ?? 0,
  }));

  const categories = Array.from(new Set(allEntries.map((e) => e.category).filter(Boolean))).sort();
  const methods = Array.from(new Set(allEntries.map((e) => e.method).filter(Boolean))).sort();

  const resolvedRange =
    period === "custom" ? { start: startDate, end: endDate } : getPeriodDateRange(period);

  const q = String(search || "").trim().toLowerCase();

  const filteredEntries = entriesWithBalance.filter((e) => {
    if (type !== "all" && e.type !== type) return false;
    if (source !== "all" && e.source !== source) return false;
    if (category !== "all" && e.category !== category) return false;
    if (method !== "all" && e.method !== method) return false;
    if (resolvedRange.start && e.date < resolvedRange.start) return false;
    if (resolvedRange.end && e.date > resolvedRange.end) return false;
    if (q) {
      const haystack = `${e.category} ${e.description} ${e.party} ${e.method} ${e.date}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  const sumMetrics = (list) => {
    let totalIncome = 0;
    let systemIncome = 0;
    let manualIncome = 0;
    let totalExpense = 0;
    let systemExpense = 0;
    let manualExpense = 0;
    let incomeCount = 0;
    let expenseCount = 0;

    list.forEach((e) => {
      if (e.type === "income") {
        totalIncome += e.amount;
        incomeCount++;
        if (e.source === "system") systemIncome += e.amount;
        else manualIncome += e.amount;
      } else {
        totalExpense += e.amount;
        expenseCount++;
        if (e.source === "system") systemExpense += e.amount;
        else manualExpense += e.amount;
      }
    });

    const netBalance = totalIncome - totalExpense;
    const profitMargin = totalIncome > 0 ? Math.round((netBalance / totalIncome) * 100) : 0;

    return {
      totalIncome,
      systemIncome,
      manualIncome,
      totalExpense,
      systemExpense,
      manualExpense,
      netBalance,
      profitMargin,
      incomeCount,
      expenseCount,
      totalCount: list.length,
    };
  };

  const overallTotals = sumMetrics(entriesWithBalance);
  const filteredTotals = sumMetrics(filteredEntries);

  // Monthly breakdown (sorted newest month first, up to 6 or 12 months)
  const monthlyMap = new Map();
  filteredEntries.forEach((e) => {
    const ym = e.date && e.date.length >= 7 ? e.date.slice(0, 7) : "Lainnya";
    if (!monthlyMap.has(ym)) {
      monthlyMap.set(ym, { month: ym, income: 0, expense: 0, net: 0, count: 0 });
    }
    const bucket = monthlyMap.get(ym);
    if (e.type === "income") bucket.income += e.amount;
    else bucket.expense += e.amount;
    bucket.net = bucket.income - bucket.expense;
    bucket.count += 1;
  });

  const monthlySummary = Array.from(monthlyMap.values()).sort((a, b) =>
    b.month.localeCompare(a.month)
  );

  // Category breakdown
  const incomeCatMap = new Map();
  const expenseCatMap = new Map();
  filteredEntries.forEach((e) => {
    const target = e.type === "income" ? incomeCatMap : expenseCatMap;
    target.set(e.category, (target.get(e.category) || 0) + e.amount);
  });

  const toCategoryList = (map, total) =>
    Array.from(map.entries())
      .map(([name, amount]) => ({
        name,
        amount,
        pct: total > 0 ? Math.round((amount / total) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount);

  return {
    allEntries: entriesWithBalance,
    filteredEntries,
    categories,
    methods,
    overallTotals,
    filteredTotals,
    monthlySummary,
    incomeCategoriesBreakdown: toCategoryList(incomeCatMap, filteredTotals.totalIncome),
    expenseCategoriesBreakdown: toCategoryList(expenseCatMap, filteredTotals.totalExpense),
  };
}
