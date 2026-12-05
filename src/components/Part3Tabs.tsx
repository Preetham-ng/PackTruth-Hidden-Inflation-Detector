import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { findCheapestStoreForProduct } from '../engine/part3Analytics';
import { downloadCsv, rowsToCsv } from '../engine/pipeline';
import type { Part3Result, PipelineResult } from '../engine/types';
import { ChartCanvas } from './ChartCanvas';
import { DataTable } from './DataTable';
import { applyDateFilter, COLOURS, friendlyEventLabel, MetricCard, SectionIntro } from './helpers';

export function TabProductIntelligence({
  result,
  p3,
  dateFrom,
  dateTo,
}: {
  result: PipelineResult;
  p3: Part3Result;
  dateFrom: string;
  dateTo: string;
}) {
  const products = useMemo(() => p3.productTimelines.map((t) => t.product_name).sort(), [p3.productTimelines]);
  const [selected, setSelected] = useState(products[0] ?? '');
  const active = products.includes(selected) ? selected : products[0] ?? '';

  const timeline = p3.productTimelines.find((t) => t.product_name === active);
  const events = useMemo(() => {
    const sub = result.analysisRows
      .filter((r) => r.product_name === active)
      .sort((a, b) => (a.observation_date ?? '').localeCompare(b.observation_date ?? ''));
    return applyDateFilter(sub, dateFrom, dateTo).map((r) => ({
      Date: r.observation_date,
      Store: r.store_name ?? '—',
      'Pack Size': r.net_quantity,
      Unit: r.quantity_unit ?? '—',
      'Price (INR)': r.selling_price_inr,
      'Unit Price (INR)': r.unit_price_inr,
      'Pack Change (%)': r.quantity_change_pct,
      'Unit Price Change (%)': r.unit_price_change_pct,
      Finding: friendlyEventLabel(r.event_category),
      Explanation: r.detection_note,
    }));
  }, [result.analysisRows, active, dateFrom, dateTo]);

  return (
    <div className="space-y-5">
      <SectionIntro
        title="Product Deep-Dive"
        description="Inspect the full timeline of a single product — how many times its pack shrank, its total unit-price change, and how volatile its price has been."
      />

      <div className="max-w-md">
        <label className="mb-1 block text-xs font-semibold text-slate-600">Choose a product</label>
        <select
          value={active}
          onChange={(e) => setSelected(e.target.value)}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800"
        >
          {products.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </div>

      {timeline && (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
          <MetricCard label="Price Checks" value={timeline.n_observations} />
          <MetricCard label="Shrinkflation Events" value={timeline.n_shrinkflation} />
          <MetricCard
            label="Overall Pack Change"
            value={timeline.net_qty_change_pct !== null ? `${timeline.net_qty_change_pct}%` : 'N/A'}
          />
          <MetricCard
            label="Overall Unit-Price Change"
            value={
              timeline.net_unit_price_change_pct !== null
                ? `${timeline.net_unit_price_change_pct >= 0 ? '+' : ''}${timeline.net_unit_price_change_pct}%`
                : 'N/A'
            }
          />
          <MetricCard
            label="Price Stability (CV)"
            value={timeline.unit_price_cv_pct !== null ? `${timeline.unit_price_cv_pct}%` : 'N/A'}
            hint="Lower % means steadier pricing"
          />
        </div>
      )}

      <DataTable rows={events} pageSize={15} searchable />
    </div>
  );
}

export function TabBrandIntelligence({ p3 }: { p3: Part3Result }) {
  const top = p3.brandIntel.filter((b) => b.median_up_change_pct !== null).slice(0, 20);
  const topSf = [...p3.brandIntel].sort((a, b) => b.n_shrinkflation_events - a.n_shrinkflation_events).slice(0, 15);

  return (
    <div className="space-y-6">
      <SectionIntro
        title="Brand Comparison"
        description="Ranks brands by their typical unit-price change and total number of shrinkflation events."
      />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ChartCanvas
          config={{
            type: 'bar',
            data: {
              labels: top.map((b) => b.brand_name),
              datasets: [
                {
                  label: 'Typical Unit-Price Change (%)',
                  data: top.map((b) => b.median_up_change_pct ?? 0),
                  backgroundColor: top.map((b) =>
                    (b.median_up_change_pct ?? 0) > 0 ? COLOURS.shrinkflation : COLOURS.noChange,
                  ),
                },
              ],
            },
            options: {
              plugins: { title: { display: true, text: 'Typical Unit-Price Change by Brand (%)' }, legend: { display: false } },
            },
          }}
          height={340}
        />
        <ChartCanvas
          config={{
            type: 'bar',
            data: {
              labels: topSf.map((b) => b.brand_name),
              datasets: [
                {
                  label: 'Shrinkflation Events',
                  data: topSf.map((b) => b.n_shrinkflation_events),
                  backgroundColor: COLOURS.shrinkflation,
                },
              ],
            },
            options: {
              plugins: { title: { display: true, text: 'Shrinkflation Events by Brand' }, legend: { display: false } },
            },
          }}
          height={340}
        />
      </div>

      <DataTable
        rows={p3.brandIntel.map((b) => ({
          Brand: b.brand_name,
          Products: b.n_products,
          'Comparable Periods': b.n_comparable_periods,
          'Shrinkflation Cases': b.n_shrinkflation_events,
          'Shrinkflation Rate (%)': b.shrinkflation_rate_pct,
          'Typical Unit Change (%)': b.median_up_change_pct,
          'Peak Unit Change (%)': b.max_up_change_pct,
        }))}
        searchable
        pageSize={20}
      />
    </div>
  );
}

export function TabCategoryInflation({ p3 }: { p3: Part3Result }) {
  const cdf = p3.categoryIntel.filter((c) => c.median_up_change_pct !== null);
  return (
    <div className="space-y-6">
      <SectionIntro
        title="Category Inflation"
        description="See which shopping categories (such as dairy, snacks, or pantry staples) experienced the sharpest unit-price increases."
      />
      {cdf.length > 0 && (
        <ChartCanvas
          config={{
            type: 'bar',
            data: {
              labels: cdf.map((c) => c.category),
              datasets: [
                {
                  label: 'Typical Unit-Price Change (%)',
                  data: cdf.map((c) => c.median_up_change_pct ?? 0),
                  backgroundColor: COLOURS.priceIncrease,
                },
                {
                  label: 'Upper Quartile (Top 25%) Change (%)',
                  data: cdf.map((c) => c.q75_up_change_pct ?? 0),
                  backgroundColor: COLOURS.shrinkflation,
                },
              ],
            },
            options: {
              plugins: { title: { display: true, text: 'Unit-Price Change by Category (%)' } },
            },
          }}
          height={340}
        />
      )}
      <DataTable
        rows={p3.categoryIntel.map((c) => ({
          Category: c.category,
          Products: c.n_products,
          Brands: c.n_brands,
          'Shrinkflation Cases': c.n_shrinkflation_events,
          'Shrinkflation Rate (%)': c.shrinkflation_rate_pct,
          'Typical Change (%)': c.median_up_change_pct,
          'Peak Change (%)': c.max_up_change_pct,
        }))}
        pageSize={20}
      />
    </div>
  );
}

export function TabStoreBenchmarking({
  p3,
  result,
}: {
  p3: Part3Result;
  result: PipelineResult;
}) {
  const products = useMemo(
    () => Array.from(new Set(result.analysisRows.map((r) => r.product_name).filter(Boolean) as string[])).sort(),
    [result.analysisRows],
  );
  const [selected, setSelected] = useState(products[0] ?? '');
  const active = products.includes(selected) ? selected : products[0] ?? '';

  const storeRank = useMemo(
    () => (active ? findCheapestStoreForProduct(result.analysisRows, active) : []),
    [result.analysisRows, active],
  );

  const topSpread = useMemo(
    () =>
      p3.storeBenchmark
        .filter((b) => b.price_spread_pct !== null)
        .sort((a, b) => (b.price_spread_pct ?? 0) - (a.price_spread_pct ?? 0))
        .slice(0, 15),
    [p3.storeBenchmark],
  );

  return (
    <div className="space-y-6">
      <SectionIntro
        title="Fair Store Benchmarking"
        description="Compares the exact same product, pack unit, and month across stores to highlight where shoppers pay more or less."
      />

      {products.length > 0 && (
        <div className="space-y-4">
          <div className="max-w-md">
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Compare stores for a product
            </label>
            <select
              value={active}
              onChange={(e) => setSelected(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800"
            >
              {products.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          {storeRank.length > 0 ? (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <ChartCanvas
                config={{
                  type: 'bar',
                  data: {
                    labels: storeRank.map((s) => s.store_name),
                    datasets: [
                      {
                        label: 'Average Price (INR)',
                        data: storeRank.map((s) => s.avg_price),
                        backgroundColor: COLOURS.accent,
                      },
                    ],
                  },
                  options: {
                    plugins: { title: { display: true, text: `${active} – Price by Store` }, legend: { display: false } },
                  },
                }}
                height={300}
              />
              <DataTable
                rows={storeRank.map((s) => ({
                  Store: s.store_name,
                  'Avg Price (INR)': s.avg_price,
                  'Avg Unit Price (INR)': s.avg_unit_price,
                  Observations: s.n_observations,
                }))}
                pageSize={15}
              />
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
              Not enough store records to compare this product across stores.
            </div>
          )}
        </div>
      )}

      {p3.storeSummary.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-slate-800">Overall Store Scorecard</h3>
          <DataTable
            rows={p3.storeSummary.map((s) => ({
              Store: s.store_name,
              Products: s.n_products,
              'Avg Price (INR)': s.avg_price,
              'Times Cheapest': s.times_cheapest,
              'Times Most Expensive': s.times_most_expensive,
            }))}
            pageSize={20}
          />
        </div>
      )}

      {topSpread.length > 0 && (
        <ChartCanvas
          config={{
            type: 'bar',
            data: {
              labels: topSpread.map((t) => `${t.product_name} (${t.observation_month})`),
              datasets: [
                {
                  label: 'Price Gap Across Stores (%)',
                  data: topSpread.map((t) => t.price_spread_pct ?? 0),
                  backgroundColor: COLOURS.priceIncrease,
                },
              ],
            },
            options: {
              plugins: { title: { display: true, text: 'Largest Price Gaps Between Stores (%)' }, legend: { display: false } },
            },
          }}
          height={340}
        />
      )}
    </div>
  );
}

export function TabConsumerImpact({ p3 }: { p3: Part3Result }) {
  const valid = p3.consumerImpact.filter((c) => c.sufficient_data && c.additional_cost_pct !== null).slice(0, 15);

  return (
    <div className="space-y-6">
      <SectionIntro
        title="Consumer Wallet Impact"
        description="Shows what it would theoretically cost to buy the original package amount at today's new unit price."
      />
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
        <strong>How to read this:</strong> &quot;Equivalent-quantity cost&quot; estimates how much extra you pay to get
        the same amount of product as before (e.g., if a 500g pack dropped to 450g at the same ₹50 price, getting the
        full 500g now costs ₹55.56).
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {valid.length > 0 && (
          <ChartCanvas
            config={{
              type: 'bar',
              data: {
                labels: valid.map((v) => v.product_name),
                datasets: [
                  {
                    label: 'Effective Cost Increase (%)',
                    data: valid.map((v) => v.additional_cost_pct ?? 0),
                    backgroundColor: COLOURS.shrinkflation,
                  },
                ],
              },
              options: {
                plugins: {
                  title: { display: true, text: 'Effective Cost Increase for Same Quantity (%)' },
                  legend: { display: false },
                },
              },
            }}
            height={320}
          />
        )}

        {p3.impactSummary.length > 0 && (
          <ChartCanvas
            config={{
              type: 'doughnut',
              data: {
                labels: p3.impactSummary.map((s) => friendlyEventLabel(s.impact_type)),
                datasets: [
                  {
                    data: p3.impactSummary.map((s) => s.n_events),
                    backgroundColor: [COLOURS.shrinkflation, '#c1121f', COLOURS.priceIncrease, '#ffb703'],
                  },
                ],
              },
              options: {
                cutout: '48%',
                plugins: { title: { display: true, text: 'Breakdown of Cost Increases' } },
              },
            }}
            height={320}
          />
        )}
      </div>

      {p3.impactSummary.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-slate-800">Impact Summary by Type</h3>
          <DataTable
            rows={p3.impactSummary.map((s) => ({
              Type: friendlyEventLabel(s.impact_type),
              Events: s.n_events,
              'Avg Extra Cost (INR)': s.avg_additional_cost_inr,
              'Avg Extra Cost (%)': s.avg_additional_cost_pct,
              'Total Theoretical Extra (INR)': s.total_theoretical_extra_inr,
            }))}
            pageSize={10}
          />
        </div>
      )}

      <div className="space-y-2">
        <h3 className="text-sm font-semibold text-slate-800">All Wallet-Impact Events</h3>
        <DataTable
          rows={p3.consumerImpact.map((c) => ({
            Product: c.product_name,
            Brand: c.brand_name ?? '—',
            Date: c.observation_date ?? '—',
            'Old Size': c.old_qty,
            'New Size': c.new_qty,
            'Old Price (INR)': c.old_price,
            'New Price (INR)': c.new_price,
            'Same-Qty Cost (INR)': c.equivalent_old_qty_cost,
            'Extra Cost (%)': c.additional_cost_pct,
            Type: friendlyEventLabel(c.impact_type),
          }))}
          searchable
          pageSize={20}
        />
      </div>
    </div>
  );
}

export function TabTrendAnalysis({
  p3,
  dateFrom,
  dateTo,
}: {
  p3: Part3Result;
  dateFrom: string;
  dateTo: string;
}) {
  const monthly = useMemo(
    () => applyDateFilter(p3.monthlyTrends, dateFrom, dateTo),
    [p3.monthlyTrends, dateFrom, dateTo],
  );
  const obs = monthly.filter((m) => !m.is_gap);

  return (
    <div className="space-y-6">
      <SectionIntro
        title="Trends Over Time"
        description="Track monthly and quarterly price inflation and shrinkflation spikes. Months with no data are explicitly marked rather than guessed."
      />
      {obs.length > 0 && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <ChartCanvas
            config={{
              type: 'line',
              data: {
                labels: obs.map((o) => o.period),
                datasets: [
                  {
                    label: 'Avg Unit-Price Change (%)',
                    data: obs.map((o) => o.avg_up_change_pct ?? 0),
                    borderColor: COLOURS.accent,
                    backgroundColor: COLOURS.accent,
                    tension: 0.2,
                  },
                ],
              },
              options: { plugins: { title: { display: true, text: 'Monthly Average Unit-Price Change (%)' } } },
            }}
            height={300}
          />
          <ChartCanvas
            config={{
              type: 'bar',
              data: {
                labels: obs.map((o) => o.period),
                datasets: [
                  {
                    label: 'Shrinkflation Events',
                    data: obs.map((o) => o.n_shrinkflation_events),
                    backgroundColor: COLOURS.shrinkflation,
                  },
                ],
              },
              options: {
                plugins: { title: { display: true, text: 'Monthly Shrinkflation Cases' }, legend: { display: false } },
              },
            }}
            height={300}
          />
        </div>
      )}

      <div className="space-y-2">
        <h3 className="text-sm font-semibold text-slate-800">Monthly Summary</h3>
        <DataTable
          rows={monthly.map((m) => ({
            Month: m.period,
            Observations: m.n_observations,
            Products: m.n_products,
            Shrinkflation: m.n_shrinkflation_events,
            'Price Hikes': m.n_price_increase_events,
            'Avg Unit Change (%)': m.avg_up_change_pct,
            'Missing Month': m.is_gap ? 'Yes' : 'No',
          }))}
          pageSize={24}
        />
      </div>

      {p3.quarterlyTrends.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-slate-800">Quarterly Summary</h3>
          <DataTable
            rows={p3.quarterlyTrends.map((q) => ({
              Quarter: q.period,
              Observations: q.n_observations,
              Products: q.n_products,
              Shrinkflation: q.n_shrinkflation_events,
              'Price Hikes': q.n_price_increase_events,
              'Avg Unit Change (%)': q.avg_up_change_pct,
            }))}
            pageSize={16}
          />
        </div>
      )}
    </div>
  );
}

export function TabEvidenceExplorer({
  result,
  dateFrom,
  dateTo,
}: {
  result: PipelineResult;
  dateFrom: string;
  dateTo: string;
}) {
  const rows = useMemo(
    () => applyDateFilter(result.analysisRows, dateFrom, dateTo),
    [result.analysisRows, dateFrom, dateTo],
  );
  const cats = ['All', ...Array.from(new Set(rows.map((r) => r.event_category).filter(Boolean) as string[])).sort()];
  const prods = ['All', ...Array.from(new Set(rows.map((r) => r.product_name).filter(Boolean) as string[])).sort()];
  const brands = ['All', ...Array.from(new Set(rows.map((r) => r.brand_name).filter(Boolean) as string[])).sort()];

  const [cat, setCat] = useState('All');
  const [prod, setProd] = useState('All');
  const [brand, setBrand] = useState('All');

  const filtered = useMemo(
    () =>
      rows
        .filter((r) => (cat === 'All' ? true : r.event_category === cat))
        .filter((r) => (prod === 'All' ? true : r.product_name === prod))
        .filter((r) => (brand === 'All' ? true : r.brand_name === brand))
        .map((r) => ({
          Date: r.observation_date,
          Product: r.product_name,
          Brand: r.brand_name ?? '—',
          Store: r.store_name ?? '—',
          'Prev Qty': r.prev_net_quantity,
          'New Qty': r.net_quantity,
          'Qty Change (%)': r.quantity_change_pct,
          'Prev Unit Price': r.prev_unit_price_inr,
          'New Unit Price': r.unit_price_inr,
          'Unit Change (%)': r.unit_price_change_pct,
          Finding: friendlyEventLabel(r.event_category),
          Note: r.detection_note,
        })),
    [rows, cat, prod, brand],
  );

  return (
    <div className="space-y-4">
      <SectionIntro
        title="Evidence Explorer"
        description="Filter individual before-and-after price transitions to verify exactly why PackTruth flagged an item."
        action={
          <button
            type="button"
            onClick={() => downloadCsv('packtruth_evidence.csv', rowsToCsv(filtered))}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Download Filtered CSV
          </button>
        }
      />

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <select
          value={cat}
          onChange={(e) => setCat(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
        >
          {cats.map((c) => (
            <option key={c} value={c}>
              Finding: {c === 'All' ? 'All' : friendlyEventLabel(c)}
            </option>
          ))}
        </select>
        <select
          value={prod}
          onChange={(e) => setProd(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
        >
          {prods.map((p) => (
            <option key={p} value={p}>
              Product: {p}
            </option>
          ))}
        </select>
        <select
          value={brand}
          onChange={(e) => setBrand(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
        >
          {brands.map((b) => (
            <option key={b} value={b}>
              Brand: {b}
            </option>
          ))}
        </select>
      </div>

      <DataTable rows={filtered} pageSize={20} searchable />
    </div>
  );
}

export function TabExplainableInsights({ p3 }: { p3: Part3Result }) {
  return (
    <div className="space-y-4">
      <SectionIntro
        title="Detailed Findings & Proof"
        description="Every finding below comes directly from your uploaded data with the supporting numbers attached."
      />
      <div className="space-y-3">
        {p3.advancedInsights.map((ins, idx) => {
          const badgeCls =
            ins.severity === 'ALERT'
              ? 'text-red-700'
              : ins.severity === 'WARNING'
                ? 'text-amber-700'
                : 'text-blue-700';
          return (
            <details
              key={idx}
              open={ins.severity === 'ALERT'}
              className="rounded-xl border border-slate-200/90 bg-white p-4"
            >
              <summary className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-slate-900">
                <span className={`text-xs font-bold ${badgeCls}`}>
                  {ins.severity === 'ALERT' ? 'High Impact' : ins.severity === 'WARNING' ? 'Notable' : 'Info'}
                </span>
                <span>{ins.title}</span>
              </summary>
              <div className="mt-3 space-y-2 text-xs leading-relaxed text-slate-700">
                <p>{ins.text}</p>
                <div className="rounded-lg bg-slate-50 p-3 font-mono text-[11px] text-slate-700">
                  {Object.entries(ins.evidence)
                    .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`)
                    .join(' · ')}
                </div>
                <div className="text-[11px] text-slate-400">
                  Period: {ins.comparison_period} · Based on {ins.n_observations} observations
                </div>
              </div>
            </details>
          );
        })}
      </div>
    </div>
  );
}

export function TabDownloadReports({ result, p3 }: { result: PipelineResult; p3: Part3Result | null }) {
  const buttons: Array<{ label: string; hint: string; filename: string; data: Record<string, unknown>[]; core: boolean }> = [
    {
      label: 'Raw Input Data (as CSV)',
      hint: 'Original uploaded or sample rows converted to CSV',
      filename: 'raw_input.csv',
      data: result.rawRows as unknown as Record<string, unknown>[],
      core: true,
    },
    {
      label: 'All Price & Shrinkflation Events',
      hint: 'Full analysed table with unit prices and flags',
      filename: 'shrinkflation_events.csv',
      data: result.analysisRows as unknown as Record<string, unknown>[],
      core: true,
    },
    {
      label: 'Cleaned Dataset',
      hint: 'Standardized weights, dates, and currency values',
      filename: 'cleaned_data.csv',
      data: result.cleanedRows as unknown as Record<string, unknown>[],
      core: true,
    },
    {
      label: 'Cleaning Audit Log',
      hint: 'Every automatic cleanup transformation applied',
      filename: 'audit_log.csv',
      data: result.auditLog as unknown as Record<string, unknown>[],
      core: true,
    },
    {
      label: 'Product Summary Report',
      hint: 'Per-product timelines and stability metrics',
      filename: 'product_analysis.csv',
      data: (p3?.productTimelines ?? []) as unknown as Record<string, unknown>[],
      core: false,
    },
    {
      label: 'Brand Intelligence Report',
      hint: 'Shrinkflation rates and median changes per brand',
      filename: 'brand_intelligence.csv',
      data: (p3?.brandIntel ?? []) as unknown as Record<string, unknown>[],
      core: false,
    },
    {
      label: 'Category Inflation Report',
      hint: 'Category-wide unit-price pressure summary',
      filename: 'category_intelligence.csv',
      data: (p3?.categoryIntel ?? []) as unknown as Record<string, unknown>[],
      core: false,
    },
    {
      label: 'Consumer Wallet Impact Report',
      hint: 'Equivalent-quantity theoretical extra cost events',
      filename: 'consumer_impact.csv',
      data: (p3?.consumerImpact ?? []) as unknown as Record<string, unknown>[],
      core: false,
    },
    {
      label: 'Insights Summary Report',
      hint: 'Exportable list of generated findings',
      filename: 'insights.csv',
      data: (p3?.advancedInsights ?? []) as unknown as Record<string, unknown>[],
      core: false,
    },
  ];

  return (
    <div className="space-y-5">
      <SectionIntro
        title="Download Reports"
        description="Export any of the generated tables or analytical summaries as clean CSV files for spreadsheets or presentations."
      />

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="space-y-2.5">
          <h3 className="text-sm font-semibold text-slate-800">Core Data Exports</h3>
          {buttons
            .filter((b) => b.core)
            .map((b) => (
              <button
                key={b.filename}
                type="button"
                disabled={!b.data.length}
                onClick={() => downloadCsv(b.filename, rowsToCsv(b.data))}
                className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-left transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-40"
              >
                <div>
                  <div className="text-xs font-semibold text-slate-800">{b.label}</div>
                  <div className="text-[11px] text-slate-500">{b.hint}</div>
                </div>
                <Download className="h-4 w-4 shrink-0 text-slate-500" />
              </button>
            ))}
        </div>

        <div className="space-y-2.5">
          <h3 className="text-sm font-semibold text-slate-800">Analytical Summaries</h3>
          {buttons
            .filter((b) => !b.core)
            .map((b) => (
              <button
                key={b.filename}
                type="button"
                disabled={!b.data.length}
                onClick={() => downloadCsv(b.filename, rowsToCsv(b.data))}
                className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-left transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-40"
              >
                <div>
                  <div className="text-xs font-semibold text-slate-800">{b.label}</div>
                  <div className="text-[11px] text-slate-500">{b.hint}</div>
                </div>
                <Download className="h-4 w-4 shrink-0 text-slate-500" />
              </button>
            ))}
        </div>
      </div>
    </div>
  );
}
