import type { AlertSeverity, AnomalyResult, AnomalyRow, StandardRow } from './types';
import { pickRowPrice } from './unitPriceEngine';

function median(vals: number[]): number {
  const s = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[mid - 1] + s[mid]) / 2 : s[mid];
}

function stdDev(vals: number[]): number {
  if (vals.length < 2) return 0;
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  return Math.sqrt(vals.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (vals.length - 1));
}

// Deterministic seeded PRNG for Isolation Forest
function createRng(seed = 42) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

interface ITreeNode {
  splitFeature?: number;
  splitValue?: number;
  left?: ITreeNode;
  right?: ITreeNode;
  size?: number;
}

function harmonicApprox(n: number): number {
  if (n <= 1) return 0;
  if (n === 2) return 1;
  return 2 * (Math.log(n - 1) + 0.5772156649) - (2 * (n - 1)) / n;
}

function buildITree(
  X: number[][],
  height: number,
  maxHeight: number,
  rng: () => number,
): ITreeNode {
  if (height >= maxHeight || X.length <= 1) {
    return { size: X.length };
  }
  const nFeatures = X[0].length;
  const featureOrder = Array.from({ length: nFeatures }, (_, i) => i);
  for (let i = featureOrder.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [featureOrder[i], featureOrder[j]] = [featureOrder[j], featureOrder[i]];
  }

  for (const f of featureOrder) {
    let min = Infinity;
    let max = -Infinity;
    for (const row of X) {
      if (row[f] < min) min = row[f];
      if (row[f] > max) max = row[f];
    }
    if (max > min) {
      const split = min + rng() * (max - min);
      const left: number[][] = [];
      const right: number[][] = [];
      for (const row of X) {
        if (row[f] < split) left.push(row);
        else right.push(row);
      }
      return {
        splitFeature: f,
        splitValue: split,
        left: buildITree(left, height + 1, maxHeight, rng),
        right: buildITree(right, height + 1, maxHeight, rng),
      };
    }
  }
  return { size: X.length };
}

function pathLength(x: number[], node: ITreeNode, depth: number): number {
  if (node.size !== undefined || node.splitFeature === undefined || node.splitValue === undefined) {
    return depth + harmonicApprox(node.size ?? 0);
  }
  if (x[node.splitFeature] < node.splitValue) {
    return pathLength(x, node.left!, depth + 1);
  }
  return pathLength(x, node.right!, depth + 1);
}

function makeAnomalyRow(
  row: StandardRow,
  method: AnomalyRow['detection_method'],
  feature: string,
  score: number,
  observed: number,
  reference: number,
  unit: string,
  reason: string,
): AnomalyRow {
  const pctDev = reference !== 0 ? Number((((observed - reference) / Math.abs(reference)) * 100).toFixed(2)) : null;
  return {
    product_name: row.product_name ?? 'Unknown',
    brand_name: row.brand_name ?? '',
    category: row.category ?? '',
    store_name: row.store_name ?? '',
    observation_date: row.observation_date ?? '',
    quantity_unit: unit,
    detection_method: method,
    anomaly_feature: feature,
    anomaly_score: Number(score.toFixed(4)),
    observed_value: Number(observed.toFixed(4)),
    reference_value: Number(reference.toFixed(4)),
    pct_deviation: pctDev,
    severity: 'INFORMATIONAL',
    anomaly_reason: reason,
    is_shrinkflation: false, // Critical: anomaly != shrinkflation
  };
}

export function runAnomalyDetection(rows: StandardRow[]): AnomalyResult {
  if (!rows.length) {
    return {
      anomalies: [],
      modelMetadata: {},
      warnings: ['Empty dataset — no anomaly detection performed.'],
      success: true,
    };
  }

  const warnings: string[] = [];
  const allAnomalies: AnomalyRow[] = [];

  // Group by quantity_unit so incompatible measurement units are never mixed
  const unitGroups = new Map<string, StandardRow[]>();
  for (const r of rows) {
    const unit = r.quantity_unit ?? 'unknown';
    const arr = unitGroups.get(unit) ?? [];
    arr.push(r);
    unitGroups.set(unit, arr);
  }

  // 1. Robust Z-score (MAD-based) per unit group
  const zThreshold = 3.0;
  for (const [unit, grp] of unitGroups.entries()) {
    const features: Array<{ getter: (r: StandardRow) => number | null; key: string; label: string }> = [
      { getter: (r) => r.unit_price_inr ?? null, key: 'unit_price_inr', label: 'unit_price' },
      { getter: (r) => r.selling_price_inr ?? null, key: 'selling_price_inr', label: 'selling_price' },
      { getter: (r) => r.displayed_price_change_pct ?? null, key: 'displayed_price_change_pct', label: 'price_change_pct' },
      { getter: (r) => r.unit_price_change_pct ?? null, key: 'unit_price_change_pct', label: 'unit_price_change_pct' },
    ];

    for (const feat of features) {
      const pts: Array<{ row: StandardRow; val: number }> = [];
      for (const r of grp) {
        const v = feat.getter(r);
        if (typeof v === 'number' && Number.isFinite(v)) pts.push({ row: r, val: v });
      }
      if (pts.length < 3) continue;

      const vals = pts.map((p) => p.val);
      const med = median(vals);
      const absDevs = vals.map((v) => Math.abs(v - med));
      const mad = median(absDevs);
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      const sd = stdDev(vals);

      for (const p of pts) {
        let z = 0;
        if (mad > 0) {
          z = (0.6745 * (p.val - med)) / mad;
        } else if (sd > 0) {
          z = (p.val - mean) / sd;
        } else {
          continue;
        }

        if (Math.abs(z) >= zThreshold) {
          allAnomalies.push(
            makeAnomalyRow(
              p.row,
              'Z_SCORE',
              feat.key,
              Math.abs(z),
              p.val,
              med,
              unit,
              `${feat.label} value ${p.val.toFixed(4)} deviates ${z.toFixed(2)}σ from median ${med.toFixed(4)} (unit: ${unit}).`,
            ),
          );
        }
      }
    }
  }

  // 2. Isolation Forest per unit group (>= 10 rows)
  const rng = createRng(42);
  let ifGroups = 0;
  for (const [unit, grp] of unitGroups.entries()) {
    if (grp.length < 10) continue;
    // Features: [unit_price_inr, net_quantity, unit_price_change_pct (or 0), displayed_price_change_pct (or 0)]
    const validRows: Array<{ row: StandardRow; vec: number[] }> = [];
    for (const r of grp) {
      const up = r.unit_price_inr;
      const qty = r.net_quantity;
      if (typeof up !== 'number' || typeof qty !== 'number') continue;
      validRows.push({
        row: r,
        vec: [
          up,
          qty,
          typeof r.unit_price_change_pct === 'number' ? r.unit_price_change_pct : 0,
          typeof r.displayed_price_change_pct === 'number' ? r.displayed_price_change_pct : 0,
        ],
      });
    }
    if (validRows.length < 10) continue;
    ifGroups++;

    // Robust scale (median / IQR)
    const scaled: number[][] = validRows.map((v) => [...v.vec]);
    for (let f = 0; f < 4; f++) {
      const col = validRows.map((v) => v.vec[f]).sort((a, b) => a - b);
      const med = col[Math.floor(col.length / 2)];
      const q25 = col[Math.floor(col.length * 0.25)];
      const q75 = col[Math.floor(col.length * 0.75)];
      const iqr = q75 - q25 || stdDev(col) || 1;
      for (let i = 0; i < scaled.length; i++) {
        scaled[i][f] = (validRows[i].vec[f] - med) / iqr;
      }
    }

    const nTrees = 40;
    const subSize = Math.min(128, scaled.length);
    const maxHeight = Math.ceil(Math.log2(subSize));
    const trees: ITreeNode[] = [];

    for (let t = 0; t < nTrees; t++) {
      const sample: number[][] = [];
      for (let k = 0; k < subSize; k++) {
        sample.push(scaled[Math.floor(rng() * scaled.length)]);
      }
      trees.push(buildITree(sample, 0, maxHeight, rng));
    }

    const cNorm = harmonicApprox(subSize) || 1;
    const scores = scaled.map((x) => {
      const avgDepth = trees.reduce((acc, tree) => acc + pathLength(x, tree, 0), 0) / nTrees;
      return Math.pow(2, -avgDepth / cNorm);
    });

    // Top 5% contamination threshold (minimum score >= 0.60)
    const sortedScores = [...scores].sort((a, b) => b - a);
    const cutoffIdx = Math.max(0, Math.floor(sortedScores.length * 0.05) - 1);
    const threshold = Math.max(0.60, sortedScores[cutoffIdx]);

    const medUp = median(validRows.map((v) => v.vec[0]));
    for (let i = 0; i < validRows.length; i++) {
      if (scores[i] >= threshold) {
        const upVal = validRows[i].vec[0];
        // Scale Isolation Forest score onto ~2.5-5.0 range for unified severity
        const normScore = 2.0 + (scores[i] - 0.5) * 6.0;
        allAnomalies.push(
          makeAnomalyRow(
            validRows[i].row,
            'ISOLATION_FOREST',
            'multi_feature',
            normScore,
            upVal,
            medUp,
            unit,
            `Multi-feature Isolation Forest outlier (IF score ${scores[i].toFixed(3)}, unit price ₹${upVal.toFixed(2)} vs group median ₹${medUp.toFixed(2)}).`,
          ),
        );
      }
    }
  }

  // 3. Store Divergence (>= 30% from product-month-unit median across stores)
  const storeGroups = new Map<string, StandardRow[]>();
  for (const r of rows) {
    if (!r.product_name || !r.store_name || !r.observation_date) continue;
    const key = `${r.product_name}|||${r.quantity_unit ?? 'unknown'}|||${r.observation_date.slice(0, 7)}`;
    const arr = storeGroups.get(key) ?? [];
    arr.push(r);
    storeGroups.set(key, arr);
  }
  for (const grp of storeGroups.values()) {
    const valid = grp
      .map((r) => ({ row: r, price: r.unit_price_inr ?? pickRowPrice(r) }))
      .filter((x): x is { row: StandardRow; price: number } => x.price !== null && x.price > 0);
    if (new Set(valid.map((v) => v.row.store_name)).size < 2) continue;

    const med = median(valid.map((v) => v.price));
    if (med <= 0) continue;

    for (const item of valid) {
      const divPct = Math.abs((item.price - med) / med) * 100;
      if (divPct >= 30.0) {
        allAnomalies.push(
          makeAnomalyRow(
            item.row,
            'STORE_DIVERGENCE',
            'store_price',
            divPct / 10.0,
            item.price,
            med,
            item.row.quantity_unit ?? 'unknown',
            `Store '${item.row.store_name}' price (${item.price.toFixed(2)}) diverges ${divPct.toFixed(1)}% from cross-store median (${med.toFixed(2)}).`,
          ),
        );
      }
    }
  }

  // Deduplicate by (product_name, observation_date, store_name, detection_method, anomaly_feature)
  const dedupMap = new Map<string, AnomalyRow>();
  for (const a of allAnomalies) {
    const key = `${a.product_name}|${a.observation_date}|${a.store_name}|${a.detection_method}|${a.anomaly_feature}`;
    const existing = dedupMap.get(key);
    if (!existing || a.anomaly_score > existing.anomaly_score) {
      dedupMap.set(key, a);
    }
  }

  // Assign severity
  const anomalies = Array.from(dedupMap.values()).map((a) => {
    let severity: AlertSeverity = 'INFORMATIONAL';
    if (a.anomaly_feature.includes('change_pct')) {
      severity = 'REQUIRES_VERIFICATION';
    } else if (a.anomaly_score >= 4.0 || Math.abs(a.pct_deviation ?? 0) >= 50) {
      severity = 'HIGH_RISK';
    } else if (a.anomaly_score >= 2.5 || Math.abs(a.pct_deviation ?? 0) >= 25) {
      severity = 'WARNING';
    }
    return { ...a, severity };
  });

  anomalies.sort((a, b) => b.anomaly_score - a.anomaly_score);

  return {
    anomalies,
    modelMetadata: {
      methods: ['Z_SCORE', 'ISOLATION_FOREST', 'STORE_DIVERGENCE'],
      n_unit_groups: unitGroups.size,
      n_if_groups: ifGroups,
    },
    warnings,
    success: true,
  };
}
