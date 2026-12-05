import type { StandardRow, TransformRecord } from './types';

export const WEIGHT_UNITS = new Set(['g', 'kg']);
export const VOLUME_UNITS = new Set(['ml', 'l']);
export const COUNT_UNITS = new Set(['count']);

export const UNIT_ALIASES: Record<string, string> = {
  g: 'g',
  gm: 'g',
  gms: 'g',
  gram: 'g',
  grams: 'g',
  grm: 'g',
  kg: 'kg',
  kgs: 'kg',
  kilogram: 'kg',
  kilograms: 'kg',
  ml: 'ml',
  mls: 'ml',
  milliliter: 'ml',
  millilitre: 'ml',
  milliliters: 'ml',
  millilitres: 'ml',
  l: 'l',
  liter: 'l',
  litre: 'l',
  liters: 'l',
  litres: 'l',
  count: 'count',
  pcs: 'count',
  pc: 'count',
  piece: 'count',
  pieces: 'count',
  nos: 'count',
  no: 'count',
  unit: 'count',
  units: 'count',
  pack: 'count',
  tab: 'count',
  tabs: 'count',
  tablet: 'count',
  tablets: 'count',
  capsule: 'count',
  capsules: 'count',
};

function isMissing(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  if (typeof val === 'string') {
    const t = val.trim().toLowerCase();
    return t === '' || t === 'nan' || t === 'null' || t === 'none' || t === 'na' || t === 'n/a';
  }
  if (typeof val === 'number') return Number.isNaN(val);
  return false;
}

function toTitleCase(str: string): string {
  return str
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\w\S*/g, (txt) => txt.charAt(0).toUpperCase() + txt.slice(1).toLowerCase());
}

function parseDateValue(val: unknown): string | null {
  if (isMissing(val)) return null;
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const iso = s.slice(0, 10);
    const d = new Date(iso + 'T00:00:00Z');
    return Number.isNaN(d.getTime()) ? null : iso;
  }
  if (/^\d{4}-\d{2}$/.test(s)) {
    const iso = s + '-01';
    const d = new Date(iso + 'T00:00:00Z');
    return Number.isNaN(d.getTime()) ? null : iso;
  }
  const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  const ts = Date.parse(s);
  if (!Number.isNaN(ts)) {
    return new Date(ts).toISOString().slice(0, 10);
  }
  return null;
}

export function cleanDataframe(rawMappedRows: Record<string, unknown>[]): {
  cleanedRows: StandardRow[];
  auditLog: TransformRecord[];
} {
  const auditLog: TransformRecord[] = [];
  let rows: Record<string, unknown>[] = rawMappedRows.map((r) => ({ ...r }));
  const cols = rows.length > 0 ? Object.keys(rows[0]) : [];

  // 1. Strip whitespace
  for (const col of cols) {
    let changed = 0;
    for (const r of rows) {
      if (typeof r[col] === 'string') {
        const trimmed = (r[col] as string).trim();
        if (trimmed !== r[col]) {
          r[col] = trimmed;
          changed++;
        }
      }
    }
    if (changed > 0) {
      auditLog.push({ column: col, operation: 'strip_whitespace', rowsAffected: changed, note: '' });
    }
  }

  // 2. Remove exact duplicates
  const seen = new Set<string>();
  const deduped: Record<string, unknown>[] = [];
  for (const r of rows) {
    const key = cols.map((c) => String(r[c] ?? '')).join('\u0001');
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(r);
    }
  }
  const removedDups = rows.length - deduped.length;
  if (removedDups > 0) {
    auditLog.push({
      column: '*',
      operation: 'remove_duplicates',
      rowsAffected: removedDups,
      note: `Removed ${removedDups} exact duplicate rows`,
    });
  }
  rows = deduped;

  // 3. Parse dates
  if (cols.includes('observation_date')) {
    let nFixed = 0;
    let nFailed = 0;
    for (const r of rows) {
      const before = r.observation_date;
      const parsed = parseDateValue(before);
      if (!parsed) nFailed++;
      if (String(before ?? '') !== String(parsed ?? '')) nFixed++;
      r.observation_date = parsed;
    }
    if (nFixed > 0) {
      auditLog.push({
        column: 'observation_date',
        operation: 'parse_dates',
        rowsAffected: nFixed,
        note: `${nFailed} could not be parsed (null)`,
      });
    }
  }

  // 4. Clean prices
  for (const pcol of ['selling_price_inr', 'displayed_price_inr', 'mrp_inr']) {
    if (!cols.includes(pcol)) continue;
    let nChanged = 0;
    let nNeg = 0;
    let beforeExample: string | null = null;
    for (const r of rows) {
      const raw = r[pcol];
      if (isMissing(raw)) {
        r[pcol] = null;
        continue;
      }
      const cleanedStr = String(raw).replace(/[₹$€£,\s]/g, '').replace(/[^\d.-]/g, '');
      const num = cleanedStr ? Number(cleanedStr) : Number.NaN;
      let finalVal: number | null = Number.isFinite(num) ? num : null;
      if (finalVal !== null && finalVal < 0) {
        nNeg++;
        finalVal = null;
      }
      if (String(raw) !== String(finalVal ?? '')) {
        nChanged++;
        if (beforeExample === null) beforeExample = String(raw);
      }
      r[pcol] = finalVal;
    }
    if (nChanged > 0) {
      auditLog.push({
        column: pcol,
        operation: 'clean_price',
        rowsAffected: nChanged,
        beforeExample,
        note: `${nNeg} negative values set to null`,
      });
    }
  }

  // 5. Clean quantities & extract embedded units
  if (cols.includes('net_quantity')) {
    let nChanged = 0;
    let nNeg = 0;
    let nExtractedUnits = 0;
    const pattern = /^\s*([\d]+(?:[.,][\d]+)?)\s*([a-zA-Z]*)\s*$/;

    for (const r of rows) {
      const raw = r.net_quantity;
      if (isMissing(raw)) {
        r.net_quantity = null;
        continue;
      }
      let qtyVal: number | null = null;
      let extUnit: string | null = null;

      if (typeof raw === 'number') {
        qtyVal = Number.isFinite(raw) ? raw : null;
      } else {
        const s = String(raw).trim();
        const m = s.match(pattern);
        if (m) {
          qtyVal = Number(m[1].replace(',', '.'));
          extUnit = m[2] ? m[2].trim().toLowerCase() : null;
        } else {
          const digits = s.replace(/[^\d.]/g, '');
          qtyVal = digits ? Number(digits) : null;
        }
      }

      if (extUnit && isMissing(r.quantity_unit)) {
        r.quantity_unit = extUnit;
        nExtractedUnits++;
      }

      if (qtyVal !== null && (!Number.isFinite(qtyVal) || qtyVal <= 0)) {
        nNeg++;
        qtyVal = null;
      }

      if (String(raw) !== String(qtyVal ?? '')) nChanged++;
      r.net_quantity = qtyVal;
    }

    if (nExtractedUnits > 0) {
      auditLog.push({
        column: 'quantity_unit',
        operation: 'extract_from_quantity_string',
        rowsAffected: nExtractedUnits,
        note: 'Unit extracted from net_quantity string',
      });
    }
    if (nChanged > 0) {
      auditLog.push({
        column: 'net_quantity',
        operation: 'clean_quantity',
        rowsAffected: nChanged,
        note: `${nNeg} non-positive values set to null`,
      });
    }
  }

  // 6. Standardize units (aliases + kg->g, l->ml)
  if (cols.includes('quantity_unit') && cols.includes('net_quantity')) {
    let aliasChanged = 0;
    let converted = 0;

    for (const r of rows) {
      if (isMissing(r.quantity_unit)) {
        r.quantity_unit = null;
        continue;
      }
      const rawUnit = String(r.quantity_unit).trim();
      const lower = rawUnit.toLowerCase();
      const mapped = UNIT_ALIASES[lower] ?? lower;
      if (mapped !== rawUnit) aliasChanged++;

      let finalUnit = mapped;
      if (mapped === 'kg') {
        if (typeof r.net_quantity === 'number') r.net_quantity = r.net_quantity * 1000;
        finalUnit = 'g';
        converted++;
      } else if (mapped === 'l') {
        if (typeof r.net_quantity === 'number') r.net_quantity = r.net_quantity * 1000;
        finalUnit = 'ml';
        converted++;
      }
      r.quantity_unit = finalUnit;
    }

    if (aliasChanged > 0) {
      auditLog.push({
        column: 'quantity_unit',
        operation: 'normalise_unit_aliases',
        rowsAffected: aliasChanged,
        note: 'Mapped variant spellings to standard unit tokens',
      });
    }
    if (converted > 0) {
      auditLog.push({
        column: 'net_quantity/quantity_unit',
        operation: 'unit_conversion',
        rowsAffected: converted,
        note: 'kg->g and L->ml conversions applied for uniformity',
      });
    }
  }

  // 7. Standardize text fields (Title Case)
  const textFields = ['product_name', 'brand_name', 'category', 'subcategory', 'store_name', 'store_type', 'city'];
  for (const col of textFields) {
    if (!cols.includes(col)) continue;
    let changed = 0;
    for (const r of rows) {
      if (isMissing(r[col])) {
        r[col] = null;
        continue;
      }
      const raw = String(r[col]);
      const titled = toTitleCase(raw);
      if (titled !== raw) changed++;
      r[col] = titled;
    }
    if (changed > 0) {
      auditLog.push({
        column: col,
        operation: 'standardise_text_titlecase',
        rowsAffected: changed,
        note: '',
      });
    }
  }

  // 8. Normalize promotion_flag
  if (cols.includes('promotion_flag')) {
    const trueVals = new Set(['true', 'yes', '1', 'y', 'on', 't']);
    let changed = 0;
    for (const r of rows) {
      const before = r.promotion_flag;
      const b = isMissing(before) ? false : trueVals.has(String(before).trim().toLowerCase());
      if (before !== b) changed++;
      r.promotion_flag = b;
    }
    if (changed > 0) {
      auditLog.push({
        column: 'promotion_flag',
        operation: 'normalise_bool',
        rowsAffected: changed,
        note: 'promotion_flag coerced to true/false',
      });
    }
  }

  // 9. Remove impossible values
  for (const pcol of ['selling_price_inr', 'displayed_price_inr', 'mrp_inr']) {
    if (!cols.includes(pcol)) continue;
    let count = 0;
    for (const r of rows) {
      const v = r[pcol];
      if (typeof v === 'number' && v > 1_000_000) {
        r[pcol] = null;
        count++;
      }
    }
    if (count > 0) {
      auditLog.push({
        column: pcol,
        operation: 'remove_impossible_price',
        rowsAffected: count,
        note: 'Price > 1,000,000 INR → null',
      });
    }
  }

  if (cols.includes('net_quantity') && cols.includes('quantity_unit')) {
    let count = 0;
    for (const r of rows) {
      const q = r.net_quantity;
      const u = r.quantity_unit;
      if (typeof q === 'number' && q > 100_000 && (u === 'g' || u === 'ml')) {
        r.net_quantity = null;
        count++;
      }
    }
    if (count > 0) {
      auditLog.push({
        column: 'net_quantity',
        operation: 'remove_impossible_quantity',
        rowsAffected: count,
        note: 'Quantity > 100,000 g/ml → null',
      });
    }
  }

  return {
    cleanedRows: rows as StandardRow[],
    auditLog,
  };
}
