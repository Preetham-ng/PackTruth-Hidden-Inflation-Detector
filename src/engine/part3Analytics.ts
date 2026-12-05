import {
  EventCategory,
  type AdvancedInsight,
  type BrandIntelRow,
  type CategoryIntelRow,
  type ConsumerImpactRow,
  type ImpactSummaryRow,
  type Part3Result,
  type ProductTimelineRow,
  type StandardRow,
  type StoreBenchmarkRow,
  type StoreSummaryRow,
  type TrendRow,
} from './types';
import { pickRowPrice } from './unitPriceEngine';

function mean(arr: number[]): number | null {
  return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null;
}

function quantile(arr: number[], q: number): number | null {
  if (!arr.length) return null;
  const sorted = [...arr].sort((a, b) => a - b);
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

function median(arr: number[]): number | null {
  return quantile(arr, 0.5);
}

function stdDev(arr: number[]): number | null {
  if (arr.length < 2) return null;
  const m = mean(arr)!;
  const variance = arr.reduce((acc, v) => acc + (v - m) ** 2, 0) / (arr.length - 1);
  return Math.sqrt(variance);
}

export function buildProductTimelines(rows: StandardRow[]): ProductTimelineRow[] {
  const groups = new Map<string, StandardRow[]>();
  for (const r of rows) {
    if (!r.product_name) continue;
    const key = `${r.product_name}|||${r.quantity_unit ?? 'unknown'}`;
    const arr = groups.get(key) ?? [];
    arr.push(r);
    groups.set(key, arr);
  }

  const timelines: ProductTimelineRow[] = [];
  for (const grp of groups.values()) {
    grp.sort((a, b) => (a.observation_date ?? '').localeCompare(b.observation_date ?? ''));
    const first = grp[0];
    const last = grp[grp.length - 1];
    const ups = grp.map((r) => r.unit_price_inr).filter((v): v is number => typeof v === 'number' && v > 0);
    const upMean = mean(ups);
    const upStd = stdDev(ups);
    const cv = upMean && upStd !== null ? Number(((upStd / upMean) * 100).toFixed(2)) : null;

    const firstQty = first.net_quantity ?? null;
    const lastQty = last.net_quantity ?? null;
    const netQtyPct =
      firstQty && lastQty && firstQty > 0 ? Number((((lastQty - firstQty) / firstQty) * 100).toFixed(2)) : null;

    const firstPrice = pickRowPrice(first);
    const lastPrice = pickRowPrice(last);
    const netPricePct =
      firstPrice && lastPrice && firstPrice > 0
        ? Number((((lastPrice - firstPrice) / firstPrice) * 100).toFixed(2))
        : null;

    const firstUp = first.unit_price_inr ?? null;
    const lastUp = last.unit_price_inr ?? null;
    const netUpPct =
      firstUp && lastUp && firstUp > 0 ? Number((((lastUp - firstUp) / firstUp) * 100).toFixed(2)) : null;

    const nSf = grp.filter((r) => r.is_shrinkflation).length;
    const nPi = grp.filter((r) => r.event_category === EventCategory.PRICE_INCREASE_ONLY).length;
    const nTransitions = grp.filter(
      (r) => r.event_category && r.event_category !== EventCategory.INSUFFICIENT_DATA,
    ).length;

    timelines.push({
      product_name: first.product_name ?? 'Unknown',
      brand_name: grp.find((r) => r.brand_name)?.brand_name ?? null,
      category: grp.find((r) => r.category)?.category ?? null,
      quantity_unit: first.quantity_unit ?? null,
      n_observations: grp.length,
      n_transitions: nTransitions,
      n_shrinkflation: nSf,
      n_price_increase: nPi,
      first_date: first.observation_date ?? null,
      last_date: last.observation_date ?? null,
      initial_qty: firstQty,
      latest_qty: lastQty,
      net_qty_change_pct: netQtyPct,
      initial_price: firstPrice,
      latest_price: lastPrice,
      net_price_change_pct: netPricePct,
      initial_unit_price: firstUp,
      latest_unit_price: lastUp,
      net_unit_price_change_pct: netUpPct,
      unit_price_cv_pct: cv,
      has_shrinkflation: nSf > 0,
    });
  }

  return timelines.sort((a, b) => (b.net_unit_price_change_pct ?? -999) - (a.net_unit_price_change_pct ?? -999));
}

export function buildBrandIntelligence(rows: StandardRow[]): BrandIntelRow[] {
  const groups = new Map<string, StandardRow[]>();
  for (const r of rows) {
    if (!r.brand_name) continue;
    const arr = groups.get(r.brand_name) ?? [];
    arr.push(r);
    groups.set(r.brand_name, arr);
  }

  const res: BrandIntelRow[] = [];
  for (const [brand, grp] of groups.entries()) {
    const prods = new Set(grp.map((r) => r.product_name).filter(Boolean));
    const comparable = grp.filter(
      (r) => r.event_category && r.event_category !== EventCategory.INSUFFICIENT_DATA,
    );
    const nSf = grp.filter((r) => r.is_shrinkflation).length;
    const nPi = grp.filter((r) => r.event_category === EventCategory.PRICE_INCREASE_ONLY).length;
    const upChg = grp.map((r) => r.unit_price_change_pct).filter((v): v is number => typeof v === 'number');
    const qtyChg = grp.map((r) => r.quantity_change_pct).filter((v): v is number => typeof v === 'number');

    const medUp = median(upChg);
    const meanUp = mean(upChg);
    res.push({
      brand_name: brand,
      n_products: prods.size,
      n_comparable_periods: comparable.length,
      n_shrinkflation_events: nSf,
      n_price_increase_events: nPi,
      shrinkflation_rate_pct: comparable.length ? Number(((nSf / comparable.length) * 100).toFixed(2)) : 0,
      median_up_change_pct: medUp !== null ? Number(medUp.toFixed(2)) : null,
      mean_up_change_pct: meanUp !== null ? Number(meanUp.toFixed(2)) : null,
      max_up_change_pct: upChg.length ? Number(Math.max(...upChg).toFixed(2)) : null,
      min_qty_change_pct: qtyChg.length ? Number(Math.min(...qtyChg).toFixed(2)) : null,
    });
  }
  return res.sort((a, b) => (b.median_up_change_pct ?? -999) - (a.median_up_change_pct ?? -999));
}

export function buildCategoryIntelligence(rows: StandardRow[]): CategoryIntelRow[] {
  const groups = new Map<string, StandardRow[]>();
  for (const r of rows) {
    if (!r.category) continue;
    const arr = groups.get(r.category) ?? [];
    arr.push(r);
    groups.set(r.category, arr);
  }

  const res: CategoryIntelRow[] = [];
  for (const [category, grp] of groups.entries()) {
    const prods = new Set(grp.map((r) => r.product_name).filter(Boolean));
    const brands = new Set(grp.map((r) => r.brand_name).filter(Boolean));
    const comparable = grp.filter(
      (r) => r.event_category && r.event_category !== EventCategory.INSUFFICIENT_DATA,
    );
    const nSf = grp.filter((r) => r.is_shrinkflation).length;
    const upChg = grp.map((r) => r.unit_price_change_pct).filter((v): v is number => typeof v === 'number');

    const med = median(upChg);
    const q25 = quantile(upChg, 0.25);
    const q75 = quantile(upChg, 0.75);

    res.push({
      category,
      n_products: prods.size,
      n_brands: brands.size,
      n_comparable_periods: comparable.length,
      n_shrinkflation_events: nSf,
      shrinkflation_rate_pct: comparable.length ? Number(((nSf / comparable.length) * 100).toFixed(2)) : 0,
      median_up_change_pct: med !== null ? Number(med.toFixed(2)) : null,
      q25_up_change_pct: q25 !== null ? Number(q25.toFixed(2)) : null,
      q75_up_change_pct: q75 !== null ? Number(q75.toFixed(2)) : null,
      max_up_change_pct: upChg.length ? Number(Math.max(...upChg).toFixed(2)) : null,
    });
  }
  return res.sort((a, b) => (b.median_up_change_pct ?? -999) - (a.median_up_change_pct ?? -999));
}

export function buildStoreBenchmark(rows: StandardRow[]): {
  benchmark: StoreBenchmarkRow[];
  summary: StoreSummaryRow[];
} {
  if (!rows.some((r) => r.store_name)) return { benchmark: [], summary: [] };

  const groups = new Map<string, StandardRow[]>();
  for (const r of rows) {
    if (!r.product_name || !r.store_name) continue;
    const month = r.observation_date ? r.observation_date.slice(0, 7) : 'unknown';
    const unit = r.quantity_unit ?? 'unknown';
    const key = `${r.product_name}|||${unit}|||${month}`;
    const arr = groups.get(key) ?? [];
    arr.push(r);
    groups.set(key, arr);
  }

  const benchmark: StoreBenchmarkRow[] = [];
  const cheapestCounts = new Map<string, number>();
  const expensiveCounts = new Map<string, number>();

  for (const [key, grp] of groups.entries()) {
    const [prod, unit, month] = key.split('|||');
    const byStorePrice = new Map<string, number[]>();
    const byStoreUp = new Map<string, number[]>();

    for (const r of grp) {
      const st = r.store_name!;
      const pr = pickRowPrice(r);
      if (pr !== null) {
        const arr = byStorePrice.get(st) ?? [];
        arr.push(pr);
        byStorePrice.set(st, arr);
      }
      if (typeof r.unit_price_inr === 'number' && r.unit_price_inr > 0) {
        const arr = byStoreUp.get(st) ?? [];
        arr.push(r.unit_price_inr);
        byStoreUp.set(st, arr);
      }
    }

    if (byStorePrice.size === 0) continue;
    const storeAvgPrices = Array.from(byStorePrice.entries()).map(([s, vals]) => [s, mean(vals)!] as const);
    storeAvgPrices.sort((a, b) => a[1] - b[1]);

    const cheapestStore = storeAvgPrices[0][0];
    const cheapestPrice = Number(storeAvgPrices[0][1].toFixed(2));
    const expensiveStore = storeAvgPrices[storeAvgPrices.length - 1][0];
    const expensivePrice = Number(storeAvgPrices[storeAvgPrices.length - 1][1].toFixed(2));
    const nStores = storeAvgPrices.length;

    if (nStores >= 2) {
      cheapestCounts.set(cheapestStore, (cheapestCounts.get(cheapestStore) ?? 0) + 1);
      expensiveCounts.set(expensiveStore, (expensiveCounts.get(expensiveStore) ?? 0) + 1);
    }

    const spreadInr = nStores >= 2 ? Number((expensivePrice - cheapestPrice).toFixed(4)) : null;
    const spreadPct =
      nStores >= 2 && cheapestPrice > 0 ? Number((((expensivePrice - cheapestPrice) / cheapestPrice) * 100).toFixed(2)) : null;

    let cheapUpStore: string | null = null;
    let cheapUp: number | null = null;
    let expUpStore: string | null = null;
    let expUp: number | null = null;
    let upSpreadPct: number | null = null;

    if (byStoreUp.size >= 1) {
      const ups = Array.from(byStoreUp.entries()).map(([s, vals]) => [s, mean(vals)!] as const);
      ups.sort((a, b) => a[1] - b[1]);
      cheapUpStore = ups[0][0];
      cheapUp = Number(ups[0][1].toFixed(4));
      expUpStore = ups[ups.length - 1][0];
      expUp = Number(ups[ups.length - 1][1].toFixed(4));
      if (ups.length >= 2 && cheapUp > 0) {
        upSpreadPct = Number((((expUp - cheapUp) / cheapUp) * 100).toFixed(2));
      }
    }

    benchmark.push({
      product_name: prod,
      quantity_unit: unit,
      observation_month: month,
      n_stores_reporting: nStores,
      cheapest_store: cheapestStore,
      cheapest_price: cheapestPrice,
      most_expensive_store: expensiveStore,
      most_expensive_price: expensivePrice,
      price_spread_inr: spreadInr,
      price_spread_pct: spreadPct,
      cheapest_unit_price_store: cheapUpStore,
      cheapest_unit_price: cheapUp,
      most_expensive_unit_price_store: expUpStore,
      most_expensive_unit_price: expUp,
      unit_price_spread_pct: upSpreadPct,
      sufficient_comparison: nStores >= 2,
    });
  }

  // Overall Store Summary
  const storeGroups = new Map<string, StandardRow[]>();
  for (const r of rows) {
    if (!r.store_name) continue;
    const arr = storeGroups.get(r.store_name) ?? [];
    arr.push(r);
    storeGroups.set(r.store_name, arr);
  }
  const summary: StoreSummaryRow[] = [];
  for (const [store, grp] of storeGroups.entries()) {
    const prices = grp.map(pickRowPrice).filter((v): v is number => v !== null);
    const ups = grp.map((r) => r.unit_price_inr).filter((v): v is number => typeof v === 'number');
    summary.push({
      store_name: store,
      n_products: new Set(grp.map((r) => r.product_name).filter(Boolean)).size,
      n_observations: grp.length,
      avg_price: prices.length ? Number(mean(prices)!.toFixed(2)) : null,
      avg_unit_price: ups.length ? Number(mean(ups)!.toFixed(2)) : null,
      times_cheapest: cheapestCounts.get(store) ?? 0,
      times_most_expensive: expensiveCounts.get(store) ?? 0,
    });
  }
  summary.sort((a, b) => b.times_cheapest - a.times_cheapest);

  return { benchmark, summary };
}

export function findCheapestStoreForProduct(
  rows: StandardRow[],
  productName: string,
): Array<{ store_name: string; avg_price: number; avg_unit_price: number | null; n_observations: number }> {
  const sub = rows.filter((r) => r.product_name === productName && r.store_name);
  const byStore = new Map<string, StandardRow[]>();
  for (const r of sub) {
    const arr = byStore.get(r.store_name!) ?? [];
    arr.push(r);
    byStore.set(r.store_name!, arr);
  }
  const out: Array<{ store_name: string; avg_price: number; avg_unit_price: number | null; n_observations: number }> = [];
  for (const [store, grp] of byStore.entries()) {
    const prices = grp.map(pickRowPrice).filter((v): v is number => v !== null);
    if (!prices.length) continue;
    const ups = grp.map((r) => r.unit_price_inr).filter((v): v is number => typeof v === 'number');
    out.push({
      store_name: store,
      avg_price: Number(mean(prices)!.toFixed(2)),
      avg_unit_price: ups.length ? Number(mean(ups)!.toFixed(4)) : null,
      n_observations: grp.length,
    });
  }
  return out.sort((a, b) => a.avg_price - b.avg_price);
}

export function computeConsumerImpact(rows: StandardRow[]): {
  impact: ConsumerImpactRow[];
  summary: ImpactSummaryRow[];
} {
  const impact: ConsumerImpactRow[] = [];

  for (const r of rows) {
    if (
      !r.event_category ||
      r.event_category === EventCategory.INSUFFICIENT_DATA ||
      r.event_category === EventCategory.NO_MATERIAL_CHANGE ||
      r.event_category === EventCategory.QUANTITY_INCREASE ||
      r.event_category === EventCategory.PRICE_DECREASE
    ) {
      continue;
    }

    const oldQty = r.prev_net_quantity ?? null;
    const newQty = r.net_quantity ?? null;
    const oldPrice = r.prev_price_inr ?? null;
    const newPrice = pickRowPrice(r);
    const oldUp = r.prev_unit_price_inr ?? null;
    const newUp = r.unit_price_inr ?? null;

    const sufficient =
      oldQty !== null &&
      newQty !== null &&
      oldQty > 0 &&
      newQty > 0 &&
      oldPrice !== null &&
      newPrice !== null &&
      oldPrice > 0 &&
      newPrice > 0;

    let eqCost: number | null = null;
    let addCost: number | null = null;
    let addPct: number | null = null;

    if (sufficient) {
      // Theoretical cost to buy original quantity at the new unit price
      eqCost = Number(((newPrice / newQty) * oldQty).toFixed(2));
      addCost = Number((eqCost - oldPrice).toFixed(2));
      addPct = Number(((addCost / oldPrice) * 100).toFixed(2));
    }

    impact.push({
      product_name: r.product_name ?? 'Unknown',
      brand_name: r.brand_name ?? null,
      category: r.category ?? null,
      store_name: r.store_name ?? null,
      observation_date: r.observation_date ?? null,
      quantity_unit: r.quantity_unit ?? null,
      old_qty: oldQty,
      new_qty: newQty,
      old_price: oldPrice,
      new_price: newPrice,
      old_unit_price: oldUp,
      new_unit_price: newUp,
      equivalent_old_qty_cost: eqCost,
      additional_cost_inr: addCost,
      additional_cost_pct: addPct,
      impact_type: r.event_category,
      sufficient_data: sufficient,
    });
  }

  const byType = new Map<string, ConsumerImpactRow[]>();
  for (const row of impact) {
    if (!row.sufficient_data) continue;
    const arr = byType.get(row.impact_type) ?? [];
    arr.push(row);
    byType.set(row.impact_type, arr);
  }

  const summary: ImpactSummaryRow[] = [];
  for (const [type, grp] of byType.entries()) {
    const costs = grp.map((g) => g.additional_cost_inr).filter((v): v is number => v !== null);
    const pcts = grp.map((g) => g.additional_cost_pct).filter((v): v is number => v !== null);
    summary.push({
      impact_type: type,
      n_events: grp.length,
      avg_additional_cost_inr: costs.length ? Number(mean(costs)!.toFixed(2)) : null,
      avg_additional_cost_pct: pcts.length ? Number(mean(pcts)!.toFixed(2)) : null,
      total_theoretical_extra_inr: costs.length ? Number(costs.reduce((a, b) => a + b, 0).toFixed(2)) : null,
    });
  }

  return {
    impact: impact.sort((a, b) => (b.additional_cost_pct ?? -999) - (a.additional_cost_pct ?? -999)),
    summary: summary.sort((a, b) => b.n_events - a.n_events),
  };
}

function buildTrends(rows: StandardRow[], freq: 'M' | 'Q'): TrendRow[] {
  const groups = new Map<string, StandardRow[]>();
  for (const r of rows) {
    if (!r.observation_date) continue;
    const y = Number(r.observation_date.slice(0, 4));
    const m = Number(r.observation_date.slice(5, 7));
    if (!y || !m) continue;
    const period = freq === 'M' ? `${y}-${String(m).padStart(2, '0')}` : `${y}Q${Math.ceil(m / 3)}`;
    const arr = groups.get(period) ?? [];
    arr.push(r);
    groups.set(period, arr);
  }

  const periods = Array.from(groups.keys()).sort();
  if (!periods.length) return [];

  const result: TrendRow[] = [];
  for (const period of periods) {
    const grp = groups.get(period)!;
    const upChg = grp.map((r) => r.unit_price_change_pct).filter((v): v is number => typeof v === 'number');
    const pChg = grp.map((r) => r.displayed_price_change_pct).filter((v): v is number => typeof v === 'number');
    const avgUp = mean(upChg);
    const medUp = median(upChg);
    const avgPr = mean(pChg);

    const obsDate =
      freq === 'M'
        ? `${period}-01`
        : `${period.slice(0, 4)}-${String((Number(period.slice(5)) - 1) * 3 + 1).padStart(2, '0')}-01`;

    result.push({
      period,
      observation_date: obsDate,
      n_observations: grp.length,
      n_products: new Set(grp.map((r) => r.product_name).filter(Boolean)).size,
      n_brands: new Set(grp.map((r) => r.brand_name).filter(Boolean)).size,
      n_shrinkflation_events: grp.filter((r) => r.is_shrinkflation).length,
      n_price_increase_events: grp.filter((r) => r.event_category === EventCategory.PRICE_INCREASE_ONLY).length,
      avg_up_change_pct: avgUp !== null ? Number(avgUp.toFixed(2)) : null,
      median_up_change_pct: medUp !== null ? Number(medUp.toFixed(2)) : null,
      avg_price_change_pct: avgPr !== null ? Number(avgPr.toFixed(2)) : null,
      n_promotions: grp.filter((r) => Boolean(r.promotion_flag)).length,
      is_gap: false,
      notes: '',
    });
  }

  // Mark missing calendar months explicitly as gaps (do not invent values)
  if (freq === 'M' && result.length >= 2) {
    const filled: TrendRow[] = [];
    const existing = new Map(result.map((r) => [r.period, r]));
    const [sy, sm] = result[0].period.split('-').map(Number);
    const [ey, em] = result[result.length - 1].period.split('-').map(Number);

    let cy = sy;
    let cm = sm;
    while (cy < ey || (cy === ey && cm <= em)) {
      const p = `${cy}-${String(cm).padStart(2, '0')}`;
      const found = existing.get(p);
      if (found) {
        filled.push(found);
      } else {
        filled.push({
          period: p,
          observation_date: `${p}-01`,
          n_observations: 0,
          n_products: 0,
          n_brands: 0,
          n_shrinkflation_events: 0,
          n_price_increase_events: 0,
          avg_up_change_pct: null,
          median_up_change_pct: null,
          avg_price_change_pct: null,
          n_promotions: 0,
          is_gap: true,
          notes: 'No observations recorded in this calendar month',
        });
      }
      cm++;
      if (cm > 12) {
        cm = 1;
        cy++;
      }
    }
    return filled;
  }

  return result;
}

function generateAdvancedInsights(
  rows: StandardRow[],
  brandIntel: BrandIntelRow[],
  categoryIntel: CategoryIntelRow[],
  storeBenchmark: StoreBenchmarkRow[],
  consumerImpact: ConsumerImpactRow[],
): AdvancedInsight[] {
  const insights: AdvancedInsight[] = [];
  const dates = rows.map((r) => r.observation_date).filter((d): d is string => Boolean(d)).sort();
  const periodStr = dates.length ? `${dates[0]} to ${dates[dates.length - 1]}` : 'Unknown';

  // Top shrinkflation brand
  const topBrand = [...brandIntel].sort((a, b) => b.n_shrinkflation_events - a.n_shrinkflation_events)[0];
  if (topBrand && topBrand.n_shrinkflation_events > 0) {
    insights.push({
      category: 'BRAND',
      severity: topBrand.n_shrinkflation_events >= 3 ? 'ALERT' : 'WARNING',
      title: `Highest Shrinkflation Brand: ${topBrand.brand_name}`,
      text: `${topBrand.brand_name} recorded ${topBrand.n_shrinkflation_events} shrinkflation events across ${topBrand.n_products} product(s) (${topBrand.shrinkflation_rate_pct}% of comparable transitions).`,
      evidence: {
        brand: topBrand.brand_name,
        shrinkflation_events: topBrand.n_shrinkflation_events,
        rate_pct: topBrand.shrinkflation_rate_pct,
        median_unit_price_change_pct: topBrand.median_up_change_pct,
      },
      comparison_period: periodStr,
      n_observations: topBrand.n_comparable_periods,
      sufficient_data: topBrand.n_comparable_periods >= 2,
    });
  }

  // Top inflationary category
  const topCat = categoryIntel[0];
  if (topCat && topCat.median_up_change_pct !== null) {
    insights.push({
      category: 'CATEGORY',
      severity: topCat.median_up_change_pct >= 5 ? 'ALERT' : 'WARNING',
      title: `Highest Category Unit-Price Pressure: ${topCat.category}`,
      text: `${topCat.category} shows a median unit-price change of ${topCat.median_up_change_pct > 0 ? '+' : ''}${topCat.median_up_change_pct}% (IQR: ${topCat.q25_up_change_pct ?? 'N/A'}% to ${topCat.q75_up_change_pct ?? 'N/A'}%), with ${topCat.n_shrinkflation_events} shrinkflation events.`,
      evidence: {
        category: topCat.category,
        median_up_change_pct: topCat.median_up_change_pct,
        shrinkflation_events: topCat.n_shrinkflation_events,
        n_products: topCat.n_products,
      },
      comparison_period: periodStr,
      n_observations: topCat.n_comparable_periods,
      sufficient_data: topCat.n_comparable_periods >= 2,
    });
  }

  // Highest store spread
  const validSpread = storeBenchmark
    .filter((b) => b.sufficient_comparison && b.price_spread_pct !== null)
    .sort((a, b) => (b.price_spread_pct ?? 0) - (a.price_spread_pct ?? 0))[0];
  if (validSpread) {
    insights.push({
      category: 'STORE',
      severity: (validSpread.price_spread_pct ?? 0) >= 20 ? 'WARNING' : 'INFO',
      title: `Widest Store Price Spread: ${validSpread.product_name}`,
      text: `In ${validSpread.observation_month}, '${validSpread.product_name}' varied by ${validSpread.price_spread_pct}% across ${validSpread.n_stores_reporting} stores (₹${validSpread.cheapest_price} at ${validSpread.cheapest_store} vs ₹${validSpread.most_expensive_price} at ${validSpread.most_expensive_store}).`,
      evidence: {
        product: validSpread.product_name,
        month: validSpread.observation_month,
        cheapest_store: validSpread.cheapest_store,
        cheapest_price: validSpread.cheapest_price,
        most_expensive_store: validSpread.most_expensive_store,
        most_expensive_price: validSpread.most_expensive_price,
        spread_pct: validSpread.price_spread_pct,
      },
      comparison_period: validSpread.observation_month,
      n_observations: validSpread.n_stores_reporting,
      sufficient_data: true,
    });
  }

  // Highest consumer financial impact
  const topImpact = consumerImpact.find((c) => c.sufficient_data && (c.additional_cost_pct ?? 0) > 0);
  if (topImpact) {
    insights.push({
      category: 'CONSUMER_IMPACT',
      severity: (topImpact.additional_cost_pct ?? 0) >= 15 ? 'ALERT' : 'WARNING',
      title: `Peak Theoretical Cost Increase: ${topImpact.product_name}`,
      text: `Buying the original pack size (${topImpact.old_qty}${topImpact.quantity_unit ?? ''}) at the new unit price costs an estimated +₹${topImpact.additional_cost_inr} (+${topImpact.additional_cost_pct}%), rising from ₹${topImpact.old_price} to an equivalent ₹${topImpact.equivalent_old_qty_cost}.`,
      evidence: {
        product: topImpact.product_name,
        old_qty: topImpact.old_qty,
        new_qty: topImpact.new_qty,
        old_price: topImpact.old_price,
        new_price: topImpact.new_price,
        equivalent_old_qty_cost: topImpact.equivalent_old_qty_cost,
        additional_cost_pct: topImpact.additional_cost_pct,
      },
      comparison_period: topImpact.observation_date ?? periodStr,
      n_observations: 2,
      sufficient_data: true,
    });
  }

  return insights;
}

export function runPart3(analysisRows: StandardRow[]): Part3Result {
  const warnings: string[] = [];
  if (!analysisRows.length) {
    return {
      productTimelines: [],
      brandIntel: [],
      categoryIntel: [],
      storeBenchmark: [],
      storeSummary: [],
      consumerImpact: [],
      impactSummary: [],
      monthlyTrends: [],
      quarterlyTrends: [],
      advancedInsights: [],
      warnings: ['Part 3 analytics skipped: empty analysis dataset.'],
    };
  }

  const productTimelines = buildProductTimelines(analysisRows);
  const brandIntel = buildBrandIntelligence(analysisRows);
  const categoryIntel = buildCategoryIntelligence(analysisRows);
  const { benchmark: storeBenchmark, summary: storeSummary } = buildStoreBenchmark(analysisRows);
  const { impact: consumerImpact, summary: impactSummary } = computeConsumerImpact(analysisRows);
  const monthlyTrends = buildTrends(analysisRows, 'M');
  const quarterlyTrends = buildTrends(analysisRows, 'Q');
  const advancedInsights = generateAdvancedInsights(
    analysisRows,
    brandIntel,
    categoryIntel,
    storeBenchmark,
    consumerImpact,
  );

  return {
    productTimelines,
    brandIntel,
    categoryIntel,
    storeBenchmark,
    storeSummary,
    consumerImpact,
    impactSummary,
    monthlyTrends,
    quarterlyTrends,
    advancedInsights,
    warnings,
  };
}
