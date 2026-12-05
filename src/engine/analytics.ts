import {
  EventCategory,
  type BrandAnalyticsRow,
  type CategoryAnalyticsRow,
  type DashboardMetrics,
  type StandardRow,
  type StoreAnalyticsRow,
} from './types';
import { pickRowPrice } from './unitPriceEngine';

function mean(nums: number[]): number | null {
  if (!nums.length) return null;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

export function computeDashboardMetrics(rows: StandardRow[]): DashboardMetrics {
  const unique = (getter: (r: StandardRow) => string | null | undefined) => {
    const s = new Set<string>();
    for (const r of rows) {
      const v = getter(r);
      if (v) s.add(v);
    }
    return s.size;
  };

  const sfCases = rows.filter((r) => r.is_shrinkflation).length;
  const piCases = rows.filter((r) => r.event_category === EventCategory.PRICE_INCREASE_ONLY).length;

  const upChanges = rows
    .map((r) => r.unit_price_change_pct)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const avgUp = upChanges.length > 0 ? Number((mean(upChanges)!).toFixed(2)) : null;

  // Highest-impact product by avg unit_price_change_pct
  const prodGroups = new Map<string, number[]>();
  for (const r of rows) {
    if (r.product_name && typeof r.unit_price_change_pct === 'number' && Number.isFinite(r.unit_price_change_pct)) {
      const arr = prodGroups.get(r.product_name) ?? [];
      arr.push(r.unit_price_change_pct);
      prodGroups.set(r.product_name, arr);
    }
  }
  let highestProd: string | null = null;
  let highestVal: number | null = null;
  for (const [prod, vals] of prodGroups.entries()) {
    const avg = mean(vals)!;
    if (highestVal === null || avg > highestVal) {
      highestVal = Number(avg.toFixed(2));
      highestProd = prod;
    }
  }

  const dates = rows.map((r) => r.observation_date).filter((d): d is string => Boolean(d)).sort();

  return {
    totalProducts: unique((r) => r.product_name),
    totalBrands: unique((r) => r.brand_name),
    totalStores: unique((r) => r.store_name),
    totalObservations: rows.length,
    shrinkflationCases: sfCases,
    priceIncreaseCases: piCases,
    avgUnitPriceInflationPct: avgUp,
    highestImpactProduct: highestProd,
    highestImpactProductUpChange: highestVal,
    dateRangeStart: dates[0] ?? null,
    dateRangeEnd: dates[dates.length - 1] ?? null,
  };
}

export function computeBrandAnalytics(rows: StandardRow[]): BrandAnalyticsRow[] {
  const groups = new Map<string, StandardRow[]>();
  for (const r of rows) {
    if (!r.brand_name) continue;
    const arr = groups.get(r.brand_name) ?? [];
    arr.push(r);
    groups.set(r.brand_name, arr);
  }
  const res: BrandAnalyticsRow[] = [];
  for (const [brand, grp] of groups.entries()) {
    const prods = new Set(grp.map((r) => r.product_name).filter(Boolean));
    const upChg = grp.map((r) => r.unit_price_change_pct).filter((v): v is number => typeof v === 'number');
    const qtyChg = grp.map((r) => r.quantity_change_pct).filter((v): v is number => typeof v === 'number');
    res.push({
      brand_name: brand,
      n_products: prods.size,
      n_observations: grp.length,
      shrinkflation_events: grp.filter((r) => r.is_shrinkflation).length,
      price_increase_events: grp.filter((r) => r.event_category === EventCategory.PRICE_INCREASE_ONLY).length,
      avg_unit_price_change_pct: upChg.length ? Number(mean(upChg)!.toFixed(2)) : null,
      avg_qty_change_pct: qtyChg.length ? Number(mean(qtyChg)!.toFixed(2)) : null,
    });
  }
  return res.sort((a, b) => (b.avg_unit_price_change_pct ?? -999) - (a.avg_unit_price_change_pct ?? -999));
}

export function computeCategoryAnalytics(rows: StandardRow[]): CategoryAnalyticsRow[] {
  const groups = new Map<string, StandardRow[]>();
  for (const r of rows) {
    if (!r.category) continue;
    const arr = groups.get(r.category) ?? [];
    arr.push(r);
    groups.set(r.category, arr);
  }
  const res: CategoryAnalyticsRow[] = [];
  for (const [category, grp] of groups.entries()) {
    const prods = new Set(grp.map((r) => r.product_name).filter(Boolean));
    const brands = new Set(grp.map((r) => r.brand_name).filter(Boolean));
    const upChg = grp.map((r) => r.unit_price_change_pct).filter((v): v is number => typeof v === 'number');
    const qtyChg = grp.map((r) => r.quantity_change_pct).filter((v): v is number => typeof v === 'number');
    res.push({
      category,
      n_products: prods.size,
      n_brands: brands.size,
      n_observations: grp.length,
      shrinkflation_events: grp.filter((r) => r.is_shrinkflation).length,
      price_increase_events: grp.filter((r) => r.event_category === EventCategory.PRICE_INCREASE_ONLY).length,
      avg_unit_price_change_pct: upChg.length ? Number(mean(upChg)!.toFixed(2)) : null,
      avg_qty_change_pct: qtyChg.length ? Number(mean(qtyChg)!.toFixed(2)) : null,
    });
  }
  return res.sort((a, b) => (b.avg_unit_price_change_pct ?? -999) - (a.avg_unit_price_change_pct ?? -999));
}

export function computeStoreAnalytics(rows: StandardRow[]): StoreAnalyticsRow[] {
  const groups = new Map<string, StandardRow[]>();
  for (const r of rows) {
    if (!r.store_name) continue;
    const arr = groups.get(r.store_name) ?? [];
    arr.push(r);
    groups.set(r.store_name, arr);
  }
  const res: StoreAnalyticsRow[] = [];
  for (const [store, grp] of groups.entries()) {
    const prods = new Set(grp.map((r) => r.product_name).filter(Boolean));
    const prices = grp.map(pickRowPrice).filter((v): v is number => v !== null);
    const ups = grp.map((r) => r.unit_price_inr).filter((v): v is number => typeof v === 'number');
    res.push({
      store_name: store,
      city: grp.find((r) => r.city)?.city ?? null,
      n_products: prods.size,
      n_observations: grp.length,
      avg_price: prices.length ? Number(mean(prices)!.toFixed(2)) : null,
      avg_unit_price: ups.length ? Number(mean(ups)!.toFixed(2)) : null,
      shrinkflation_events: grp.filter((r) => r.is_shrinkflation).length,
    });
  }
  return res.sort((a, b) => (a.avg_price ?? 999999) - (b.avg_price ?? 999999));
}

export function generateBasicInsights(
  rows: StandardRow[],
  metrics: DashboardMetrics,
  catAnalytics: CategoryAnalyticsRow[],
  storeAnalytics: StoreAnalyticsRow[],
): string[] {
  const insights: string[] = [];

  insights.push(
    `Analysed ${metrics.totalObservations.toLocaleString()} observations across ${metrics.totalProducts} products, ${metrics.totalBrands} brands, and ${metrics.totalStores} stores.`,
  );

  if (metrics.dateRangeStart && metrics.dateRangeEnd) {
    insights.push(`Dataset covers the period from ${metrics.dateRangeStart} to ${metrics.dateRangeEnd}.`);
  }

  const comparable = rows.filter(
    (r) => r.event_category && r.event_category !== EventCategory.INSUFFICIENT_DATA,
  ).length;

  if (comparable > 0) {
    if (metrics.shrinkflationCases > 0) {
      const pct = ((metrics.shrinkflationCases / comparable) * 100).toFixed(1);
      insights.push(
        `${metrics.shrinkflationCases} price transitions show potential shrinkflation (${pct}% of all comparable periods).`,
      );
    } else {
      insights.push('No shrinkflation events detected in the dataset.');
    }
  } else {
    insights.push('Insufficient data available for shrinkflation analysis.');
  }

  if (metrics.priceIncreaseCases > 0) {
    insights.push(
      `${metrics.priceIncreaseCases} transitions show direct price increases without package-size changes.`,
    );
  }

  if (metrics.avgUnitPriceInflationPct !== null) {
    const dir = metrics.avgUnitPriceInflationPct >= 0 ? 'increased' : 'decreased';
    insights.push(
      `The average unit-price ${dir} by ${Math.abs(metrics.avgUnitPriceInflationPct).toFixed(2)}% across all comparable periods.`,
    );
  } else {
    insights.push('Insufficient data available for average unit-price inflation analysis.');
  }

  if (metrics.highestImpactProduct && metrics.highestImpactProductUpChange !== null) {
    insights.push(
      `'${metrics.highestImpactProduct}' had the highest average unit-price increase at ${metrics.highestImpactProductUpChange.toFixed(1)}% per period.`,
    );
  }

  if (catAnalytics.length > 0 && catAnalytics[0].avg_unit_price_change_pct !== null) {
    insights.push(
      `'${catAnalytics[0].category}' has the highest average unit-price increase at ${catAnalytics[0].avg_unit_price_change_pct.toFixed(2)}% per period.`,
    );
  }

  if (storeAnalytics.length >= 2) {
    const cheapest = storeAnalytics[0];
    const expensive = storeAnalytics[storeAnalytics.length - 1];
    insights.push(
      `'${cheapest.store_name}' is the cheapest store on average; '${expensive.store_name}' is the most expensive.`,
    );
  }

  const sfUnch = rows.filter((r) => r.event_category === EventCategory.SHRINKFLATION_PRICE_UNCHANGED).length;
  const sfUp = rows.filter((r) => r.event_category === EventCategory.SHRINKFLATION_AND_PRICE_INCREASE).length;
  if (sfUnch > 0) {
    insights.push(`${sfUnch} transitions: pack size decreased while displayed price remained unchanged.`);
  }
  if (sfUp > 0) {
    insights.push(`${sfUp} transitions: pack size decreased AND price increased simultaneously.`);
  }

  // Single-observation products
  const prodCounts = new Map<string, number>();
  for (const r of rows) {
    if (r.product_name) prodCounts.set(r.product_name, (prodCounts.get(r.product_name) ?? 0) + 1);
  }
  const singleObs = Array.from(prodCounts.values()).filter((c) => c === 1).length;
  if (singleObs > 0) {
    insights.push(
      `${singleObs} product(s) have only one observation — change detection requires at least two observations per product.`,
    );
  }

  return insights;
}
