import type { PipelineResult } from './types';

function fmtPct(v: number | null | undefined): string {
  if (v === null || v === undefined || Number.isNaN(v)) return 'N/A';
  const sign = v > 0 ? '+' : '';
  return `${sign}${v.toFixed(1)}%`;
}

function fmtNum(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || Number.isNaN(v)) return 'N/A';
  return v.toFixed(digits);
}

/**
 * Builds a concise, accurate summary of the currently loaded PipelineResult
 * so the server-side Gemini assistant can answer questions grounded strictly
 * in the user's real dataset metrics.
 */
export function buildAssistantContext(result: PipelineResult | null): string | null {
  if (!result || !result.success) return null;

  const lines: string[] = [];
  const dm = result.dashboardMetrics;
  const pr = result.profilingResult;

  lines.push(`File: ${result.filename}`);
  lines.push(
    `Scope: ${dm.totalObservations} cleaned observations, ${dm.totalProducts} products, ${dm.totalBrands} brands, ${dm.totalStores} stores`,
  );
  if (dm.dateRangeStart || dm.dateRangeEnd) {
    lines.push(`Date range: ${dm.dateRangeStart ?? '?'} to ${dm.dateRangeEnd ?? '?'}`);
  }
  lines.push(
    `Data quality score: ${pr.qualityScore}/100` +
      (pr.qualityDeductions.length > 0
        ? ` (Deductions: ${pr.qualityDeductions.slice(0, 4).join('; ')})`
        : ''),
  );
  lines.push(
    `Headline findings: ${dm.shrinkflationCases} shrinkflation events, ${dm.priceIncreaseCases} direct price-increase events, average unit-price change ${fmtPct(dm.avgUnitPriceInflationPct)}`,
  );
  if (dm.highestImpactProduct) {
    lines.push(
      `Highest impact product: ${dm.highestImpactProduct} (${fmtPct(dm.highestImpactProductUpChange)} unit price change)`,
    );
  }

  // Top affected products
  const topProducts = [...result.productSummary]
    .sort((a, b) => {
      if (b.shrinkflation_events !== a.shrinkflation_events) {
        return b.shrinkflation_events - a.shrinkflation_events;
      }
      return (b.unit_price_change_overall_pct ?? -999) - (a.unit_price_change_overall_pct ?? -999);
    })
    .slice(0, 10);

  if (topProducts.length > 0) {
    lines.push('');
    lines.push('Top Products (ranked by shrinkflation events & unit-price change):');
    for (const p of topProducts) {
      lines.push(
        `- ${p.product_name}${p.brand_name ? ` (${p.brand_name})` : ''}: ${p.shrinkflation_events} shrinkflation events, ${p.price_increase_events} price hikes, pack ${fmtNum(p.first_qty, 0)}->${fmtNum(p.last_qty, 0)} ${p.quantity_unit ?? ''} (${fmtPct(p.qty_change_overall_pct)}), unit price ₹${fmtNum(p.first_unit_price)}->₹${fmtNum(p.last_unit_price)} (${fmtPct(p.unit_price_change_overall_pct)})`,
      );
    }
  }

  // Top Brands
  const topBrands = [...result.brandAnalytics]
    .sort((a, b) => b.shrinkflation_events - a.shrinkflation_events)
    .slice(0, 8);
  if (topBrands.length > 0) {
    lines.push('');
    lines.push('Top Brands:');
    for (const b of topBrands) {
      lines.push(
        `- ${b.brand_name}: ${b.n_products} products, ${b.shrinkflation_events} shrinkflation events, ${b.price_increase_events} price hikes, avg unit price change ${fmtPct(b.avg_unit_price_change_pct)}, avg pack change ${fmtPct(b.avg_qty_change_pct)}`,
      );
    }
  }

  // Categories
  const topCats = [...result.categoryAnalytics]
    .sort((a, b) => b.shrinkflation_events - a.shrinkflation_events)
    .slice(0, 8);
  if (topCats.length > 0) {
    lines.push('');
    lines.push('Categories:');
    for (const c of topCats) {
      lines.push(
        `- ${c.category}: ${c.n_products} products, ${c.shrinkflation_events} shrinkflation events, avg unit price change ${fmtPct(c.avg_unit_price_change_pct)}`,
      );
    }
  }

  // Stores
  if (result.part3?.storeSummary.length) {
    const stores = [...result.part3.storeSummary]
      .sort((a, b) => b.times_cheapest - a.times_cheapest)
      .slice(0, 8);
    lines.push('');
    lines.push('Fair Store Benchmarking (same product, unit, month):');
    for (const s of stores) {
      lines.push(
        `- ${s.store_name}: cheapest ${s.times_cheapest} times, most expensive ${s.times_most_expensive} times, avg sticker price ₹${fmtNum(s.avg_price)}, avg unit price ₹${fmtNum(s.avg_unit_price)}`,
      );
    }
  } else if (result.storeAnalytics.length > 0) {
    lines.push('');
    lines.push('Store Averages:');
    for (const s of result.storeAnalytics.slice(0, 8)) {
      lines.push(
        `- ${s.store_name}${s.city ? ` (${s.city})` : ''}: avg price ₹${fmtNum(s.avg_price)}, avg unit price ₹${fmtNum(s.avg_unit_price)}, ${s.shrinkflation_events} shrinkflation events`,
      );
    }
  }

  // Consumer Impact
  if (result.part3?.impactSummary.length) {
    lines.push('');
    lines.push('Consumer Wallet Impact Summary:');
    for (const imp of result.part3.impactSummary) {
      lines.push(
        `- ${imp.impact_type}: ${imp.n_events} events, avg extra ₹${fmtNum(imp.avg_additional_cost_inr)} (${fmtPct(imp.avg_additional_cost_pct)}), total theoretical extra ₹${fmtNum(imp.total_theoretical_extra_inr)}`,
      );
    }
  }

  // Early Warnings & Anomalies
  if (result.part4?.success) {
    const alerts = result.part4.alerts.alerts.slice(0, 6);
    if (alerts.length > 0) {
      lines.push('');
      lines.push(
        `Early Warnings (${result.part4.alerts.summary.total} total, ${result.part4.alerts.summary.high_risk} high-risk):`,
      );
      for (const a of alerts) {
        lines.push(`- [${a.severity}] ${a.product_name} (${a.alert_type}): ${a.explanation}`);
      }
    }

    const anomalies = result.part4.anomaly.anomalies.slice(0, 5);
    if (anomalies.length > 0) {
      lines.push('');
      lines.push(`Statistical Price Anomalies (${result.part4.anomaly.anomalies.length} detected):`);
      for (const an of anomalies) {
        lines.push(
          `- ${an.product_name} (${an.store_name}, ${an.observation_date}): ${an.anomaly_reason}`,
        );
      }
    }

    const forecasts = result.part4.forecast.productForecasts.filter((f) => f.sufficient_data).slice(0, 5);
    if (forecasts.length > 0) {
      lines.push('');
      lines.push('Price Forecasts (next periods):');
      for (const f of forecasts) {
        const nextPt = f.forecast[f.forecast.length - 1];
        const lastHist = f.history[f.history.length - 1];
        if (nextPt && lastHist) {
          lines.push(
            `- ${f.product_name} (${f.model_used}): latest ₹${fmtNum(lastHist.unit_price_inr)} -> projected ₹${fmtNum(nextPt.unit_price_inr)} by ${nextPt.date}`,
          );
        }
      }
    }
  }

  // Existing insights
  if (result.insights.length > 0) {
    lines.push('');
    lines.push('Key Takeaways:');
    for (const ins of result.insights.slice(0, 6)) {
      lines.push(`- ${ins}`);
    }
  }

  return lines.join('\n');
}
