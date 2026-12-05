import {
  DEFAULT_DETECTION_CONFIG,
  EventCategory,
  type DetectionConfig,
  type ProductSummaryRow,
  type StandardRow,
} from './types';

function classifyRow(row: StandardRow, config: DetectionConfig): [EventCategory, string] {
  const qtyChg = row.quantity_change_pct ?? null;
  const priceChg = row.displayed_price_change_pct ?? null;
  const upChg = row.unit_price_change_pct ?? null;

  if (qtyChg === null && priceChg === null && upChg === null) {
    return [EventCategory.INSUFFICIENT_DATA, 'First observation or missing comparison baseline.'];
  }

  if (qtyChg === null || upChg === null) {
    return [EventCategory.REQUIRES_REVIEW, 'Missing quantity or unit-price data for full comparison.'];
  }

  const qtyDecreased = qtyChg <= -config.qtyDecreaseThresholdPct;
  const qtyIncreased = qtyChg >= config.qtyDecreaseThresholdPct;
  const priceUp = priceChg !== null && priceChg > config.priceChangeTolerancePct;
  const priceDown = priceChg !== null && priceChg < -config.priceChangeTolerancePct;
  const priceUnchanged = priceChg !== null && Math.abs(priceChg) <= config.priceChangeTolerancePct;
  const upIncreased = upChg >= config.unitPriceIncreaseMinPct;

  if (qtyDecreased && priceUnchanged && upIncreased) {
    return [
      EventCategory.SHRINKFLATION_PRICE_UNCHANGED,
      `Pack size dropped ${Math.abs(qtyChg).toFixed(1)}% with price ~unchanged (${priceChg?.toFixed(1)}%), raising unit price +${upChg.toFixed(1)}%.`,
    ];
  }

  if (qtyDecreased && priceUp && upIncreased) {
    return [
      EventCategory.SHRINKFLATION_AND_PRICE_INCREASE,
      `Pack size dropped ${Math.abs(qtyChg).toFixed(1)}% AND price rose +${priceChg?.toFixed(1)}%, raising unit price +${upChg.toFixed(1)}%.`,
    ];
  }

  if (qtyDecreased && !upIncreased) {
    return [
      EventCategory.PACKAGE_REDUCTION_NO_UNIT_INCREASE,
      `Pack size dropped ${Math.abs(qtyChg).toFixed(1)}%, but unit price did not increase meaningfully (${upChg.toFixed(1)}%).`,
    ];
  }

  if (priceUp && !qtyDecreased && upIncreased) {
    return [
      EventCategory.PRICE_INCREASE_ONLY,
      `Price up ${priceChg?.toFixed(1)}%, quantity unchanged, unit price up ${upChg.toFixed(1)}%.`,
    ];
  }

  if (qtyIncreased) {
    return [EventCategory.QUANTITY_INCREASE, `Package quantity up ${qtyChg.toFixed(1)}%.`];
  }

  if (priceDown) {
    return [EventCategory.PRICE_DECREASE, `Price down ${Math.abs(priceChg ?? 0).toFixed(1)}%.`];
  }

  return [EventCategory.NO_MATERIAL_CHANGE, 'No significant package or price change.'];
}

export function classifyEvents(
  rows: StandardRow[],
  config: DetectionConfig = DEFAULT_DETECTION_CONFIG,
): StandardRow[] {
  return rows.map((row) => {
    const [cat, note] = classifyRow(row, config);
    const isShrinkflation =
      cat === EventCategory.SHRINKFLATION_PRICE_UNCHANGED ||
      cat === EventCategory.SHRINKFLATION_AND_PRICE_INCREASE;
    return {
      ...row,
      event_category: cat,
      is_shrinkflation: isShrinkflation,
      detection_note: note,
    };
  });
}

export function summariseByProduct(rows: StandardRow[]): ProductSummaryRow[] {
  if (!rows.length) return [];

  const groups = new Map<string, StandardRow[]>();
  for (const r of rows) {
    const p = r.product_name ?? 'Unknown';
    const arr = groups.get(p);
    if (arr) arr.push(r);
    else groups.set(p, [r]);
  }

  const summary: ProductSummaryRow[] = [];

  for (const [productName, grp] of groups.entries()) {
    grp.sort((a, b) => {
      const da = a.observation_date ?? '9999-99-99';
      const db = b.observation_date ?? '9999-99-99';
      return da < db ? -1 : da > db ? 1 : 0;
    });

    const first = grp[0];
    const last = grp[grp.length - 1];

    const sfEvents = grp.filter((r) => r.is_shrinkflation).length;
    const piEvents = grp.filter((r) => r.event_category === EventCategory.PRICE_INCREASE_ONLY).length;

    const firstQty = typeof first.net_quantity === 'number' ? first.net_quantity : null;
    const lastQty = typeof last.net_quantity === 'number' ? last.net_quantity : null;
    const qtyOverall =
      firstQty !== null && firstQty > 0 && lastQty !== null
        ? Number((((lastQty - firstQty) / firstQty) * 100).toFixed(2))
        : null;

    const firstUp = typeof first.unit_price_inr === 'number' ? first.unit_price_inr : null;
    const lastUp = typeof last.unit_price_inr === 'number' ? last.unit_price_inr : null;
    const upOverall =
      firstUp !== null && firstUp > 0 && lastUp !== null
        ? Number((((lastUp - firstUp) / firstUp) * 100).toFixed(2))
        : null;

    const upChanges = grp
      .map((r) => r.unit_price_change_pct)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    const avgUp =
      upChanges.length > 0
        ? Number((upChanges.reduce((a, b) => a + b, 0) / upChanges.length).toFixed(2))
        : null;

    summary.push({
      product_name: productName,
      brand_name: grp.find((r) => r.brand_name)?.brand_name ?? null,
      category: grp.find((r) => r.category)?.category ?? null,
      quantity_unit: grp.find((r) => r.quantity_unit)?.quantity_unit ?? null,
      observations: grp.length,
      shrinkflation_events: sfEvents,
      price_increase_events: piEvents,
      has_shrinkflation: sfEvents > 0,
      first_date: first.observation_date ?? null,
      last_date: last.observation_date ?? null,
      first_qty: firstQty,
      last_qty: lastQty,
      qty_change_overall_pct: qtyOverall,
      first_unit_price: firstUp,
      last_unit_price: lastUp,
      unit_price_change_overall_pct: upOverall,
      avg_unit_price_change_pct: avgUp,
    });
  }

  return summary.sort((a, b) => b.shrinkflation_events - a.shrinkflation_events);
}
