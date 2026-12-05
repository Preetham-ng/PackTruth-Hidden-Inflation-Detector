import { COUNT_UNITS, VOLUME_UNITS, WEIGHT_UNITS } from './dataCleaner';
import type { StandardRow } from './types';

export function getDimension(unit: string | null | undefined): 'weight' | 'volume' | 'count' | null {
  if (!unit) return null;
  const u = unit.trim().toLowerCase();
  if (WEIGHT_UNITS.has(u)) return 'weight';
  if (VOLUME_UNITS.has(u)) return 'volume';
  if (COUNT_UNITS.has(u)) return 'count';
  return null;
}

const DISPLAY_BASIS: Record<'weight' | 'volume' | 'count', [number, string]> = {
  weight: [100.0, 'INR per 100g'],
  volume: [100.0, 'INR per 100ml'],
  count: [1.0, 'INR per unit'],
};

export function pickRowPrice(row: StandardRow): number | null {
  for (const col of ['selling_price_inr', 'displayed_price_inr', 'mrp_inr'] as const) {
    const val = row[col];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) return val;
  }
  return null;
}

export function calculateUnitPrices(rows: StandardRow[]): StandardRow[] {
  return rows.map((row) => {
    const copy: StandardRow = { ...row };
    const dim = getDimension(copy.quantity_unit);
    copy.dimension = dim;

    const qty = typeof copy.net_quantity === 'number' && Number.isFinite(copy.net_quantity) ? copy.net_quantity : null;
    const price = pickRowPrice(copy);

    if (dim && qty !== null && qty > 0 && price !== null && price > 0) {
      const [refQty, basis] = DISPLAY_BASIS[dim];
      copy.unit_price_inr = Number(((price / qty) * refQty).toFixed(4));
      copy.unit_price_basis = basis;
    } else {
      copy.unit_price_inr = null;
      copy.unit_price_basis = null;
    }
    return copy;
  });
}

export function detectChanges(rows: StandardRow[]): StandardRow[] {
  const work = rows.map((r) => ({ ...r }));

  // Group key: (product_name, brand_name, quantity_unit, store_name)
  const groupKeys = (['product_name', 'brand_name', 'quantity_unit', 'store_name'] as const).filter((k) =>
    work.some((r) => r[k] !== null && r[k] !== undefined && r[k] !== ''),
  );

  const groups = new Map<string, StandardRow[]>();
  for (const r of work) {
    const key = groupKeys.map((k) => String(r[k] ?? '')).join('\u0001');
    const arr = groups.get(key);
    if (arr) arr.push(r);
    else groups.set(key, [r]);
  }

  const result: StandardRow[] = [];

  for (const grp of groups.values()) {
    grp.sort((a, b) => {
      const da = a.observation_date ?? '9999-99-99';
      const db = b.observation_date ?? '9999-99-99';
      return da < db ? -1 : da > db ? 1 : 0;
    });

    for (let i = 0; i < grp.length; i++) {
      const cur = grp[i];
      if (i === 0) {
        cur.prev_net_quantity = null;
        cur.prev_unit_price_inr = null;
        cur.prev_price_inr = null;
        cur.quantity_change_pct = null;
        cur.displayed_price_change_pct = null;
        cur.unit_price_change_pct = null;
      } else {
        const prev = grp[i - 1];
        const prevQty = typeof prev.net_quantity === 'number' ? prev.net_quantity : null;
        const curQty = typeof cur.net_quantity === 'number' ? cur.net_quantity : null;

        const prevUp = typeof prev.unit_price_inr === 'number' ? prev.unit_price_inr : null;
        const curUp = typeof cur.unit_price_inr === 'number' ? cur.unit_price_inr : null;

        const prevPr = pickRowPrice(prev);
        const curPr = pickRowPrice(cur);

        cur.prev_net_quantity = prevQty;
        cur.prev_unit_price_inr = prevUp;
        cur.prev_price_inr = prevPr;

        cur.quantity_change_pct =
          prevQty !== null && prevQty !== 0 && curQty !== null
            ? Number((((curQty - prevQty) / prevQty) * 100).toFixed(2))
            : null;

        cur.displayed_price_change_pct =
          prevPr !== null && prevPr !== 0 && curPr !== null
            ? Number((((curPr - prevPr) / prevPr) * 100).toFixed(2))
            : null;

        cur.unit_price_change_pct =
          prevUp !== null && prevUp !== 0 && curUp !== null
            ? Number((((curUp - prevUp) / prevUp) * 100).toFixed(2))
            : null;
      }
      result.push(cur);
    }
  }

  return result;
}
