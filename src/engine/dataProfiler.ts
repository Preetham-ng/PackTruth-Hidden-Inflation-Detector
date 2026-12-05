import type { ProfilingResult } from './types';
import { REQUIRED_FIELDS } from './columnMapper';

function isMissing(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  if (typeof val === 'string') {
    const t = val.trim().toLowerCase();
    return t === '' || t === 'nan' || t === 'null' || t === 'none' || t === 'na' || t === 'n/a';
  }
  if (typeof val === 'number') return Number.isNaN(val);
  return false;
}

function parseFlexibleDate(val: unknown): string | null {
  if (isMissing(val)) return null;
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const d = new Date(s.slice(0, 10) + 'T00:00:00Z');
    return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
  }
  if (/^\d{4}-\d{2}$/.test(s)) {
    const d = new Date(s + '-01T00:00:00Z');
    return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
  }
  // DD-MM-YYYY or DD/MM/YYYY
  const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      return iso;
    }
  }
  const ts = Date.parse(s);
  if (!Number.isNaN(ts)) {
    return new Date(ts).toISOString().slice(0, 10);
  }
  return null;
}

function parsePriceNum(val: unknown): number | null {
  if (isMissing(val)) return null;
  const cleaned = String(val).replace(/[₹$€£,\s]/g, '').replace(/[^\d.-]/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function profileDataset(rows: Record<string, unknown>[]): ProfilingResult {
  const totalRows = rows.length;
  const columns = totalRows > 0 ? Object.keys(rows[0]) : [];
  const totalCols = columns.length;

  const uniqueCount = (col: string) => {
    if (!columns.includes(col)) return 0;
    const set = new Set<string>();
    for (const r of rows) {
      if (!isMissing(r[col])) set.add(String(r[col]).trim());
    }
    return set.size;
  };

  let dateRangeStart: string | null = null;
  let dateRangeEnd: string | null = null;
  if (columns.includes('observation_date')) {
    const dates: string[] = [];
    for (const r of rows) {
      const d = parseFlexibleDate(r.observation_date);
      if (d) dates.push(d);
    }
    if (dates.length > 0) {
      dates.sort();
      dateRangeStart = dates[0];
      dateRangeEnd = dates[dates.length - 1];
    }
  }

  const missingCounts: Record<string, number> = {};
  const missingPct: Record<string, number> = {};
  for (const col of columns) {
    let miss = 0;
    for (const r of rows) {
      if (isMissing(r[col])) miss++;
    }
    missingCounts[col] = miss;
    missingPct[col] = Number(((miss / Math.max(totalRows, 1)) * 100).toFixed(2));
  }

  // Exact duplicate rows
  const seen = new Set<string>();
  let duplicateRows = 0;
  for (const r of rows) {
    const key = columns.map((c) => String(r[c] ?? '')).join('\u0001');
    if (seen.has(key)) duplicateRows++;
    else seen.add(key);
  }

  // Invalid prices & quantities
  let invalidPrices = 0;
  const impossibleValues: string[] = [];
  for (const pcol of ['selling_price_inr', 'displayed_price_inr', 'mrp_inr']) {
    if (!columns.includes(pcol)) continue;
    let inv = 0;
    for (const r of rows) {
      const n = parsePriceNum(r[pcol]);
      if (n !== null && n <= 0) inv++;
    }
    invalidPrices += inv;
    if (inv > 0) impossibleValues.push(`${pcol}: ${inv} non-positive values`);
  }

  let invalidQuantities = 0;
  if (columns.includes('net_quantity')) {
    for (const r of rows) {
      if (isMissing(r.net_quantity)) continue;
      const m = String(r.net_quantity).trim().match(/^([\d]+(?:[.,][\d]+)?)/);
      const n = m ? Number(m[1].replace(',', '.')) : Number(r.net_quantity);
      if (Number.isFinite(n) && n <= 0) invalidQuantities++;
    }
    if (invalidQuantities > 0) impossibleValues.push(`net_quantity: ${invalidQuantities} non-positive values`);
  }

  // Detected dtypes
  const detectedDtypes: Record<string, string> = {};
  for (const col of columns) {
    let numCount = 0;
    let nonMiss = 0;
    for (const r of rows.slice(0, 100)) {
      if (isMissing(r[col])) continue;
      nonMiss++;
      if (!Number.isNaN(Number(r[col]))) numCount++;
    }
    detectedDtypes[col] = nonMiss > 0 && numCount === nonMiss ? 'number' : 'string';
  }

  // Currency detection
  let currencyDetected = 'INR';
  for (const r of rows.slice(0, 50)) {
    for (const col of ['selling_price_inr', 'displayed_price_inr', 'mrp_inr']) {
      const s = String(r[col] ?? '');
      if (s.includes('$')) currencyDetected = 'USD ($)';
      else if (s.includes('€')) currencyDetected = 'EUR (€)';
      else if (s.includes('₹')) currencyDetected = 'INR (₹)';
    }
  }

  const unitSet = new Set<string>();
  if (columns.includes('quantity_unit')) {
    for (const r of rows) {
      if (!isMissing(r.quantity_unit)) unitSet.add(String(r.quantity_unit).trim());
    }
  }

  const usableColumns = columns.filter((c) => (missingPct[c] ?? 0) < 50);
  const missingRequiredFields = REQUIRED_FIELDS.filter(
    (f) => !columns.includes(f) || (missingCounts[f] ?? totalRows) >= totalRows,
  );

  // Quality score calculation (exact PackTruth rules)
  let score = 100.0;
  const deductions: string[] = [];

  if (missingRequiredFields.length > 0) {
    const ded = Math.min(missingRequiredFields.length * 10, 30);
    score -= ded;
    deductions.push(`Missing ${missingRequiredFields.length} required field(s): −${ded} pts`);
  }

  const dupPct = (duplicateRows / Math.max(totalRows, 1)) * 100;
  if (dupPct > 0) {
    const ded = Math.min(dupPct * 0.5, 15);
    score -= ded;
    deductions.push(`${duplicateRows} duplicate rows (${dupPct.toFixed(1)}%): −${ded.toFixed(1)} pts`);
  }

  const keyCols = ['product_name', 'brand_name', 'selling_price_inr', 'net_quantity', 'observation_date'];
  for (const col of keyCols) {
    const pct = missingPct[col] ?? 0;
    if (pct > 5) {
      const ded = Math.min(pct * 0.3, 10);
      score -= ded;
      deductions.push(`'${col}' has ${pct.toFixed(1)}% missing values: −${ded.toFixed(1)} pts`);
    }
  }

  if (invalidPrices > 0) {
    const invPct = (invalidPrices / Math.max(totalRows, 1)) * 100;
    const ded = Math.min(invPct * 0.5, 10);
    score -= ded;
    deductions.push(`${invalidPrices} invalid price values: −${ded.toFixed(1)} pts`);
  }

  if (invalidQuantities > 0) {
    const invPct = (invalidQuantities / Math.max(totalRows, 1)) * 100;
    const ded = Math.min(invPct * 0.5, 10);
    score -= ded;
    deductions.push(`${invalidQuantities} invalid quantity values: −${ded.toFixed(1)} pts`);
  }

  if (totalRows < 10) {
    score -= 20;
    deductions.push(`Only ${totalRows} rows – insufficient for reliable analysis: −20 pts`);
  } else if (totalRows < 50) {
    score -= 10;
    deductions.push(`Only ${totalRows} rows – limited analysis possible: −10 pts`);
  }

  return {
    totalRows,
    totalCols,
    uniqueProducts: uniqueCount('product_name'),
    uniqueBrands: uniqueCount('brand_name'),
    uniqueCategories: uniqueCount('category'),
    uniqueStores: uniqueCount('store_name'),
    uniqueCities: uniqueCount('city'),
    dateRangeStart,
    dateRangeEnd,
    missingCounts,
    missingPct,
    duplicateRows,
    invalidPrices,
    invalidQuantities,
    impossibleValues,
    detectedDtypes,
    currencyDetected,
    quantityUnitsFound: Array.from(unitSet).sort(),
    usableColumns,
    missingRequiredFields,
    qualityScore: Math.max(Number(score.toFixed(1)), 0),
    qualityDeductions: deductions,
  };
}
