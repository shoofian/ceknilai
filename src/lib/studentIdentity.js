export function isTemporaryNisn(nisn) {
  if (nisn === undefined || nisn === null) return true;
  const trimmed = String(nisn).trim();
  return trimmed === "" || trimmed.toUpperCase().startsWith("TMP");
}

export function generateTempNisn(seedIndex = 0) {
  const ts = Math.floor(Date.now() / 1000).toString(36).toUpperCase();
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `TMP${ts}${rand}${seedIndex}`;
}

export function normalizeStudentName(nama) {
  return String(nama || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function extractNameFromTabbedRow(rawLine) {
  const cells = rawLine
    .split("\t")
    .map((c) => c.trim())
    .filter(Boolean);
  if (cells.length <= 1) return rawLine;

  const isMetadataCell = (cell) => {
    const lower = cell.toLowerCase();
    return (
      /^\d+[\.\)]?$/.test(cell) ||
      ["l", "p", "lk", "pr", "l/p", "laki-laki", "perempuan"].includes(lower)
    );
  };

  const candidates = cells.filter((c) => !isMetadataCell(c));
  return candidates[0] || cells[0];
}

/**
 * Parse a plain multi-line list of student names (e.g. copied from WhatsApp, Word, or Excel).
 * Handles accidental tab-separated multi-column pastes, strips leading bullets/numbering
 * like "1. ", "01) ", "- ", "• ", and ignores blank or duplicate lines.
 */
export function parseBulkStudentNamesText(rawText) {
  const lines = String(rawText || "").split(/\r?\n/);
  const seen = new Set();
  const names = [];
  let skippedDuplicates = 0;

  lines.forEach((rawLine) => {
    const singleCell = rawLine.includes("\t")
      ? extractNameFromTabbedRow(rawLine)
      : rawLine;

    const cleaned = singleCell
      .trim()
      .replace(/^\d+[\.\)\-:\s]+\s*/, "")
      .replace(/^[\-•*]+\s*/, "")
      .replace(/\s+/g, " ")
      .trim();

    if (!cleaned) return;
    const key = normalizeStudentName(cleaned);
    if (seen.has(key)) {
      skippedDuplicates++;
      return;
    }
    seen.add(key);
    names.push(cleaned);
  });

  return { names, skippedDuplicates };
}

function normalizeDobForMatch(dob) {
  if (!dob) return "";
  const clean = String(dob).trim();
  if (!clean || clean === "1900-01-01" || clean === "-") return "";
  return clean;
}

/**
 * Reconciles incoming Excel/import student rows against existing class students.
 * Matches by exact NISN first, then safely reconciles TMP... students to official NISN
 * by exact Name+DOB or unique exact Name (without duplicating batch NISNs).
 */
export function planExcelStudentReconciliation({ existingStudents = [], incomingStudents = [] }) {
  const existingByNisn = new Map();
  const claimedExistingNisns = new Set();
  const seenBatchNisns = new Set();

  (existingStudents || []).forEach((s) => {
    const cleanNisn = String(s?.nisn || "").trim();
    if (cleanNisn) {
      existingByNisn.set(cleanNisn, s);
    }
  });

  const incomingNameCounts = new Map();
  (incomingStudents || []).forEach((s) => {
    const key = normalizeStudentName(s?.nama);
    if (key) {
      incomingNameCounts.set(key, (incomingNameCounts.get(key) || 0) + 1);
    }
  });

  const getUnclaimedTmpStudents = () =>
    (existingStudents || []).filter((s) => {
      const n = String(s?.nisn || "").trim();
      return n && !claimedExistingNisns.has(n) && isTemporaryNisn(n);
    });

  let updateCount = 0;
  let reconcileCount = 0;
  let createCount = 0;
  let skippedDuplicateCount = 0;

  const plan = (incomingStudents || []).map((incoming) => {
    const incomingNisn = String(incoming?.nisn || "").trim();
    const incomingNameNorm = normalizeStudentName(incoming?.nama);
    const incomingDob = normalizeDobForMatch(incoming?.tanggalLahir);

    if (incomingNisn && seenBatchNisns.has(incomingNisn)) {
      skippedDuplicateCount++;
      return {
        incoming,
        action: "skip_duplicate_nisn",
        targetNisn: incomingNisn,
        newNisn: incomingNisn,
        matchedBy: null,
      };
    }

    // Pass 1: Exact NISN match
    if (incomingNisn && existingByNisn.has(incomingNisn)) {
      claimedExistingNisns.add(incomingNisn);
      seenBatchNisns.add(incomingNisn);
      updateCount++;
      return {
        incoming,
        action: "update",
        targetNisn: incomingNisn,
        newNisn: incomingNisn,
        matchedBy: "nisn",
      };
    }

    // Pass 2 & 3: Reconcile existing TMP... student to real official NISN
    if (incomingNisn && !isTemporaryNisn(incomingNisn) && incomingNameNorm) {
      const tmpCandidates = getUnclaimedTmpStudents();

      // Pass 2: Name + DOB exact match
      if (incomingDob) {
        const dobMatches = tmpCandidates.filter(
          (ex) =>
            normalizeStudentName(ex.nama) === incomingNameNorm &&
            normalizeDobForMatch(ex.tanggalLahir) === incomingDob
        );
        if (dobMatches.length === 1) {
          const match = dobMatches[0];
          claimedExistingNisns.add(match.nisn);
          seenBatchNisns.add(incomingNisn);
          reconcileCount++;
          return {
            incoming,
            action: "reconcile_tmp",
            targetNisn: match.nisn,
            oldNama: match.nama,
            newNisn: incomingNisn,
            matchedBy: "name_dob",
          };
        }
      }

      // Pass 3: Unique exact Name on BOTH sides (no duplicate names in TMP pool or incoming list)
      const nameMatches = tmpCandidates.filter(
        (ex) => normalizeStudentName(ex.nama) === incomingNameNorm
      );
      if (nameMatches.length === 1 && incomingNameCounts.get(incomingNameNorm) === 1) {
        const match = nameMatches[0];
        claimedExistingNisns.add(match.nisn);
        seenBatchNisns.add(incomingNisn);
        reconcileCount++;
        return {
          incoming,
          action: "reconcile_tmp",
          targetNisn: match.nisn,
          oldNama: match.nama,
          newNisn: incomingNisn,
          matchedBy: "unique_name",
        };
      }
    }

    if (incomingNisn) seenBatchNisns.add(incomingNisn);
    createCount++;
    return {
      incoming,
      action: "create",
      targetNisn: incomingNisn,
      newNisn: incomingNisn,
      matchedBy: null,
    };
  });

  return {
    plan,
    summary: { updateCount, reconcileCount, createCount, skippedDuplicateCount },
  };
}
