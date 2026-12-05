import type { ColumnMappingResult, RawRow } from './types';

export interface SchemaFieldDef {
  required: boolean;
  description: string;
  keywords: string[];
}

export const SCHEMA_FIELDS: Record<string, SchemaFieldDef> = {
  product_id: {
    required: false,
    description: 'Unique product identifier',
    keywords: ['product_id', 'prod_id', 'pid', 'item_id', 'sku', 'sku_id', 'product_code', 'id'],
  },
  product_name: {
    required: true,
    description: 'Product name / description',
    keywords: ['product_name', 'product name', 'productname', 'product', 'item', 'item_name', 'name', 'product_desc', 'description', 'prod_name'],
  },
  brand_name: {
    required: true,
    description: 'Brand / manufacturer name',
    keywords: ['brand_name', 'brand', 'manufacturer', 'company', 'maker', 'mfr'],
  },
  category: {
    required: false,
    description: 'Product category',
    keywords: ['category', 'cat', 'product_category', 'dept', 'department', 'section'],
  },
  subcategory: {
    required: false,
    description: 'Product sub-category',
    keywords: ['subcategory', 'sub_category', 'subcat', 'sub_cat', 'product_type', 'type'],
  },
  store_id: {
    required: false,
    description: 'Unique store identifier',
    keywords: ['store_id', 'store_code', 'outlet_id', 'shop_id'],
  },
  store_name: {
    required: false,
    description: 'Store / outlet name',
    keywords: ['store_name', 'store', 'outlet', 'shop', 'retailer', 'supermarket', 'mall'],
  },
  store_type: {
    required: false,
    description: 'Store format',
    keywords: ['store_type', 'outlet_type', 'format', 'channel'],
  },
  city: {
    required: false,
    description: 'City / location',
    keywords: ['city', 'location', 'area', 'region', 'locality', 'place', 'town'],
  },
  observation_date: {
    required: true,
    description: 'Date of price/quantity capture',
    keywords: ['observation_date', 'date', 'recorded_date', 'capture_date', 'survey_date', 'month', 'year_month', 'period'],
  },
  net_quantity: {
    required: true,
    description: 'Package net quantity (number)',
    keywords: ['net_quantity', 'current_qty', 'quantity', 'pack_size', 'size', 'weight', 'volume', 'net_weight', 'content', 'net_volume', 'qty'],
  },
  quantity_unit: {
    required: false,
    description: 'Unit of net_quantity',
    keywords: ['quantity_unit', 'unit', 'uom', 'measure', 'measurement_unit', 'unit_of_measure'],
  },
  mrp_inr: {
    required: false,
    description: 'Maximum Retail Price (INR)',
    keywords: ['mrp_inr', 'current_mrp', 'mrp', 'max_price', 'maximum_price', 'list_price', 'maximum_retail_price'],
  },
  displayed_price_inr: {
    required: true,
    description: 'Displayed / shelf price (INR)',
    keywords: ['displayed_price_inr', 'displayed_price', 'shelf_price', 'tag_price', 'price_tag'],
  },
  selling_price_inr: {
    required: true,
    description: 'Actual selling / transaction price (INR)',
    keywords: ['selling_price_inr', 'selling_price', 'price', 'sale_price', 'actual_price', 'transaction_price', 'cost', 'amount', 'value', 'mrp'],
  },
  promotion_flag: {
    required: false,
    description: 'Whether a promotion was active',
    keywords: ['promotion_flag', 'promotion', 'promo', 'discount_flag', 'on_sale', 'offer', 'is_promo'],
  },
};

export const REQUIRED_FIELDS = Object.entries(SCHEMA_FIELDS)
  .filter(([, def]) => def.required)
  .map(([k]) => k);

function normalizeCol(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function similarity(a: string, b: string): number {
  const na = normalizeCol(a);
  const nb = normalizeCol(b);
  if (na === nb) return 1.0;
  if (!na || !nb) return 0;
  if (na.includes(nb) || nb.includes(na)) {
    return Math.min(0.95, 0.72 + Math.min(na.length, nb.length) / Math.max(na.length, nb.length) * 0.23);
  }
  // Bigram Dice coefficient
  const bigrams = (str: string) => {
    const res = new Map<string, number>();
    for (let i = 0; i < str.length - 1; i++) {
      const bg = str.slice(i, i + 2);
      res.set(bg, (res.get(bg) ?? 0) + 1);
    }
    return res;
  };
  if (na.length < 2 || nb.length < 2) return 0;
  const ba = bigrams(na);
  const bb = bigrams(nb);
  let intersect = 0;
  for (const [bg, countA] of ba.entries()) {
    const countB = bb.get(bg) ?? 0;
    intersect += Math.min(countA, countB);
  }
  return (2 * intersect) / (na.length - 1 + (nb.length - 1));
}

function findBestMatch(
  schemaField: string,
  keywords: string[],
  inputCols: string[],
  alreadyAssigned: Set<string>,
): [string | null, number] {
  const candidates = inputCols.filter((c) => !alreadyAssigned.has(c));
  const normCandidates = candidates.map((c) => [c, normalizeCol(c)] as const);

  // 1. Exact normalized match
  for (const kw of [schemaField, ...keywords]) {
    const nkw = normalizeCol(kw);
    for (const [col, ncol] of normCandidates) {
      if (ncol === nkw) return [col, 1.0];
    }
  }

  // 2. Fuzzy similarity
  let bestCol: string | null = null;
  let bestScore = 0;
  for (const [col] of normCandidates) {
    for (const kw of [schemaField, ...keywords]) {
      const score = similarity(col, kw);
      if (score > bestScore) {
        bestScore = score;
        bestCol = col;
      }
    }
  }
  return [bestCol, Number(bestScore.toFixed(3))];
}

function inferByContent(
  schemaField: string,
  rows: RawRow[],
  columns: string[],
  alreadyAssigned: Set<string>,
): string | null {
  const unassigned = columns.filter((c) => !alreadyAssigned.has(c));
  const sample = rows.slice(0, 100);
  if (sample.length === 0) return null;

  if (schemaField === 'selling_price_inr' || schemaField === 'displayed_price_inr' || schemaField === 'mrp_inr') {
    for (const col of unassigned) {
      const nums = sample
        .map((r) => Number(String(r[col] ?? '').replace(/[₹$€£,\s]/g, '')))
        .filter((n) => !Number.isNaN(n) && Number.isFinite(n));
      if (nums.length / sample.length >= 0.7) {
        nums.sort((a, b) => a - b);
        const med = nums[Math.floor(nums.length / 2)];
        if (med > 0) return col;
      }
    }
  }

  if (schemaField === 'net_quantity') {
    for (const col of unassigned) {
      const nums = sample
        .map((r) => Number(String(r[col] ?? '').replace(/[^\d.]/g, '')))
        .filter((n) => !Number.isNaN(n) && Number.isFinite(n));
      if (nums.length / sample.length >= 0.7) {
        nums.sort((a, b) => a - b);
        const med = nums[Math.floor(nums.length / 2)];
        if (med > 0 && med < 100_000) return col;
      }
    }
  }

  if (schemaField === 'observation_date') {
    for (const col of unassigned) {
      let valid = 0;
      for (const r of sample) {
        const s = String(r[col] ?? '').trim();
        if (s && !Number.isNaN(Date.parse(s))) valid++;
      }
      if (valid / sample.length >= 0.6) return col;
    }
  }

  if (schemaField === 'product_name' || schemaField === 'brand_name') {
    for (const col of unassigned) {
      const vals = new Set(sample.map((r) => String(r[col] ?? '').trim()).filter(Boolean));
      if (vals.size > 1) return col;
    }
  }

  return null;
}

export function mapColumns(
  rows: RawRow[],
  columns: string[],
  manualOverrides?: Record<string, string>,
): ColumnMappingResult {
  const mapping: Record<string, string> = {};
  const confidence: Record<string, number> = {};
  const warnings: string[] = [];

  if (manualOverrides) {
    for (const [sf, oc] of Object.entries(manualOverrides)) {
      if (sf in SCHEMA_FIELDS && columns.includes(oc)) {
        mapping[sf] = oc;
        confidence[sf] = 1.0;
      }
    }
  }

  const alreadyAssigned = new Set(Object.values(mapping));

  // Required fields first
  const sortedFields = Object.entries(SCHEMA_FIELDS).sort(([, a], [, b]) => {
    if (a.required === b.required) return 0;
    return a.required ? -1 : 1;
  });

  for (const [schemaField, def] of sortedFields) {
    if (schemaField in mapping) continue;
    const [bestCol, bestScore] = findBestMatch(schemaField, def.keywords, columns, alreadyAssigned);
    if (bestCol && bestScore >= 0.55) {
      mapping[schemaField] = bestCol;
      confidence[schemaField] = bestScore;
      alreadyAssigned.add(bestCol);
    } else if (def.required) {
      const inferred = inferByContent(schemaField, rows, columns, alreadyAssigned);
      if (inferred) {
        mapping[schemaField] = inferred;
        confidence[schemaField] = 0.5;
        alreadyAssigned.add(inferred);
        warnings.push(`'${schemaField}' was inferred from column content ('${inferred}') — please verify.`);
      }
    }
  }

  // Price fallbacks
  const fallbacks: Array<[string, string]> = [
    ['selling_price_inr', 'displayed_price_inr'],
    ['selling_price_inr', 'mrp_inr'],
    ['displayed_price_inr', 'selling_price_inr'],
  ];
  for (const [target, source] of fallbacks) {
    if (!(target in mapping) && source in mapping) {
      mapping[target] = mapping[source];
      confidence[target] = 0.6;
      warnings.push(`'${target}' was not found; using '${mapping[source]}' column as fallback.`);
    }
  }

  const unmappedSchema = Object.keys(SCHEMA_FIELDS).filter((f) => !(f in mapping));
  const usedCols = new Set(Object.values(mapping));
  const unmappedInput = columns.filter((c) => !usedCols.has(c));
  const missingRequired = REQUIRED_FIELDS.filter((f) => !(f in mapping));

  return {
    mapping,
    unmappedSchema,
    unmappedInput,
    confidence,
    warnings,
    missingRequired,
  };
}

export function applyMapping(rows: RawRow[], mappingResult: ColumnMappingResult): Record<string, unknown>[] {
  const schemaOrder = Object.keys(SCHEMA_FIELDS);
  return rows.map((raw) => {
    const out: Record<string, unknown> = {};
    for (const sf of schemaOrder) {
      const srcCol = mappingResult.mapping[sf];
      out[sf] = srcCol ? (raw[srcCol] ?? null) : null;
    }
    return out;
  });
}
