import { useMemo, useState } from 'react';
import { ArrowDownRight, ArrowRight, Download } from 'lucide-react';
import { downloadCsv, rowsToCsv } from '../engine/pipeline';
import type { PipelineResult } from '../engine/types';
import { ChartCanvas } from './ChartCanvas';
import { DataTable } from './DataTable';
import {
  applyDateFilter,
  COLOURS,
  EVENT_COLOUR_MAP,
  friendlyEventLabel,
  MetricCard,
  pickDisplayPrice,
  SectionIntro,
} from './helpers';

export function TabOverview({
  result,
  dateFrom,
  dateTo,
}: {
  result: PipelineResult;
  dateFrom: string;
  dateTo: string;
}) {
  const m = result.dashboardMetrics;
  const filtered = useMemo(
    () => applyDateFilter(result.analysisRows, dateFrom, dateTo),
    [result.analysisRows, dateFrom, dateTo],
  );

  // Realistic concrete before-and-after shrinkflation examples from the dataset
  const topOffenders = useMemo(
    () =>
      result.productSummary
        .filter((p) => p.has_shrinkflation)
        .sort((a, b) => (b.unit_price_change_overall_pct ?? -999) - (a.unit_price_change_overall_pct ?? -999))
        .slice(0, 4),
    [result.productSummary],
  );

  const pieConfig = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of filtered) {
      const cat = r.event_category ?? 'UNKNOWN';
      counts.set(cat, (counts.get(cat) ?? 0) + 1);
    }
    const keys = Array.from(counts.keys());
    const labels = keys.map((k) => friendlyEventLabel(k));
    const data = keys.map((k) => counts.get(k) ?? 0);
    const colors = keys.map((k) => EVENT_COLOUR_MAP[k] ?? '#94a3b8');
    return {
      type: 'doughnut' as const,
      data: {
        labels,
        datasets: [{ data, backgroundColor: colors, borderWidth: 1 }],
      },
      options: {
        cutout: '60%',
        plugins: {
          title: { display: true, text: 'Breakdown of All Price & Pack Checks' },
          legend: { position: 'right' as const },
        },
      },
    };
  }, [filtered]);

  return (
    <div className="space-y-7">
      <SectionIntro
        title="Overview"
        description={`Analyzed ${m.totalObservations.toLocaleString()} price checks across ${m.totalProducts} products and ${m.totalStores} stores${m.dateRangeStart && m.dateRangeEnd ? ` (${m.dateRangeStart} to ${m.dateRangeEnd})` : ''}.`}
      />

      {/* Primary 4 KPI cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <MetricCard
          label="Shrinkflation Found"
          value={m.shrinkflationCases.toLocaleString()}
          hint="Times a pack got smaller while unit cost rose"
        />
        <MetricCard
          label="Direct Price Hikes"
          value={m.priceIncreaseCases.toLocaleString()}
          hint="Same pack size, higher sticker price"
        />
        <MetricCard
          label="Avg Unit-Price Change"
          value={
            m.avgUnitPriceInflationPct !== null
              ? `${m.avgUnitPriceInflationPct >= 0 ? '+' : ''}${m.avgUnitPriceInflationPct.toFixed(2)}%`
              : 'N/A'
          }
          hint="Average change per 100g or 100ml"
        />
        <MetricCard
          label="Hardest-Hit Product"
          value={(m.highestImpactProduct ?? 'N/A').slice(0, 24)}
          delta={
            m.highestImpactProductUpChange !== null
              ? `${m.highestImpactProductUpChange >= 0 ? '+' : ''}${m.highestImpactProductUpChange.toFixed(1)}%`
              : null
          }
          hint="Highest average unit-price jump"
        />
      </div>

      {/* Realistic Before-vs-After Cards */}
      {topOffenders.length > 0 && (
        <div className="space-y-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Top Shrinkflation Examples Found</h3>
            <p className="text-xs text-slate-500">
              Real before-and-after pack sizes and true unit-price changes from your file
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {topOffenders.map((p) => (
              <div
                key={p.product_name}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-sm font-bold text-slate-900">{p.product_name}</div>
                    <div className="text-xs text-slate-500">
                      {p.brand_name ?? 'Retail Brand'}
                      {p.category ? ` · ${p.category}` : ''}
                    </div>
                  </div>
                  {p.unit_price_change_overall_pct !== null && (
                    <span className="shrink-0 text-sm font-bold text-[#DC2626] tabular-nums">
                      {p.unit_price_change_overall_pct >= 0 ? '+' : ''}
                      {p.unit_price_change_overall_pct}% unit cost
                    </span>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-slate-100 pt-3 text-xs">
                  <div className="flex items-center gap-1.5 text-slate-700 tabular-nums">
                    <span className="text-slate-400">Pack size:</span>
                    <span className="font-semibold">
                      {p.first_qty ?? '—'}
                      {p.quantity_unit ?? ''}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                    <span className="font-semibold text-[#DC2626]">
                      {p.last_qty ?? '—'}
                      {p.quantity_unit ?? ''}
                    </span>
                    {p.qty_change_overall_pct !== null && (
                      <span className="inline-flex items-center text-[11px] font-medium text-[#DC2626]">
                        <ArrowDownRight className="h-3 w-3" />
                        {Math.abs(p.qty_change_overall_pct)}%
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 text-slate-700 tabular-nums">
                    <span className="text-slate-400">Unit price:</span>
                    <span>₹{p.first_unit_price?.toFixed(2) ?? '—'}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                    <span className="font-semibold">₹{p.last_unit_price?.toFixed(2) ?? '—'}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Visual Breakdown */}
      {filtered.length > 0 ? (
        <ChartCanvas config={pieConfig} height={330} />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
          No records match the selected date range. Adjust or clear the date filter in the sidebar.
        </div>
      )}
    </div>
  );
}

export function TabDataQuality({ result }: { result: PipelineResult }) {
  const pr = result.profilingResult;
  const scoreLabel =
    pr.qualityScore >= 80 ? 'Great shape' : pr.qualityScore >= 60 ? 'Fair — minor gaps' : 'Needs attention';
  const scoreClass =
    pr.qualityScore >= 80
      ? 'text-emerald-700'
      : pr.qualityScore >= 60
        ? 'text-amber-700'
        : 'text-red-700';

  const statsRows = [
    { Metric: 'Total Rows', Value: pr.totalRows.toLocaleString() },
    { Metric: 'Total Columns', Value: pr.totalCols },
    { Metric: 'Unique Products', Value: pr.uniqueProducts },
    { Metric: 'Unique Brands', Value: pr.uniqueBrands },
    { Metric: 'Unique Categories', Value: pr.uniqueCategories },
    { Metric: 'Unique Stores', Value: pr.uniqueStores },
    { Metric: 'Duplicate Rows Removed', Value: pr.duplicateRows },
    { Metric: 'Invalid Prices Cleaned', Value: pr.invalidPrices },
    { Metric: 'Invalid Quantities Cleaned', Value: pr.invalidQuantities },
    { Metric: 'Detected Currency', Value: pr.currencyDetected },
  ];

  const missingBar = useMemo(() => {
    const entries = Object.entries(pr.missingPct)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 15);
    return {
      type: 'bar' as const,
      data: {
        labels: entries.map(([c]) => c),
        datasets: [
          {
            label: 'Missing %',
            data: entries.map(([, p]) => p),
            backgroundColor: '#DC2626',
          },
        ],
      },
      options: {
        plugins: {
          title: { display: true, text: 'Columns with Missing Values (%)' },
          legend: { display: false },
        },
        scales: { y: { beginAtZero: true, max: 100 } },
      },
    };
  }, [pr.missingPct]);

  return (
    <div className="space-y-6">
      <SectionIntro
        title="Data Health Check"
        description="Shows how complete and clean your uploaded file is before analysis. Missing cells, duplicates, and mixed units are handled automatically."
      />

      <div className="flex flex-wrap items-baseline gap-3 rounded-xl border border-slate-200 bg-white p-5">
        <span className="text-sm font-medium text-slate-600">Overall Data Health:</span>
        <span className={`text-3xl font-bold tabular-nums ${scoreClass}`}>{pr.qualityScore.toFixed(0)}/100</span>
        <span className="text-xs text-slate-500">· {scoreLabel}</span>
      </div>

      {pr.qualityDeductions.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
          <div className="mb-1.5 text-sm font-semibold text-amber-900">What lowered the score</div>
          <ul className="list-disc space-y-1 pl-5 text-xs text-amber-800">
            {pr.qualityDeductions.map((d, i) => (
              <li key={i}>{d}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div>
          <h3 className="mb-2.5 text-sm font-semibold text-slate-800">File Summary</h3>
          <DataTable rows={statsRows} pageSize={20} />
        </div>
        <div>
          <ChartCanvas config={missingBar} height={340} />
        </div>
      </div>
    </div>
  );
}

export function TabInsights({ result }: { result: PipelineResult }) {
  return (
    <div className="space-y-5">
      <SectionIntro
        title="Key Takeaways"
        description="Plain-English highlights automatically discovered from your price and package-size records."
      />

      {!result.insights.length ? (
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
          No highlights generated for this dataset.
        </div>
      ) : (
        <div className="space-y-2.5">
          {result.insights.map((ins, i) => {
            const low = ins.toLowerCase();
            const isWarn = low.includes('insufficient') || low.includes('only one observation');
            const isAlert =
              !isWarn && (low.includes('shrinkflation') || low.includes('increase') || low.includes('inflation'));
            const badge = isWarn ? 'Note' : isAlert ? 'Watch' : 'Summary';
            const badgeCls = isWarn
              ? 'text-amber-700'
              : isAlert
                ? 'text-red-700'
                : 'text-emerald-700';
            return (
              <div
                key={i}
                className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-800"
              >
                <span className={`mt-0.5 w-16 shrink-0 text-xs font-semibold ${badgeCls}`}>{badge}</span>
                <span>{ins}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function TabShrinkflation({
  result,
  dateFrom,
  dateTo,
}: {
  result: PipelineResult;
  dateFrom: string;
  dateTo: string;
}) {
  const filtered = useMemo(
    () => applyDateFilter(result.analysisRows, dateFrom, dateTo),
    [result.analysisRows, dateFrom, dateTo],
  );

  const timelineConfig = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of filtered) {
      if (!r.is_shrinkflation || !r.observation_date) continue;
      const m = r.observation_date.slice(0, 7);
      counts.set(m, (counts.get(m) ?? 0) + 1);
    }
    const months = Array.from(counts.keys()).sort();
    return {
      months,
      config: {
        type: 'bar' as const,
        data: {
          labels: months,
          datasets: [
            {
              label: 'Shrinkflation Events',
              data: months.map((m) => counts.get(m) ?? 0),
              backgroundColor: COLOURS.shrinkflation,
            },
          ],
        },
        options: {
          plugins: {
            title: { display: true, text: 'When Shrinkflation Happened (By Month)' },
            legend: { display: false },
          },
          scales: { y: { beginAtZero: true } },
        },
      },
    };
  }, [filtered]);

  const histConfig = useMemo(() => {
    const vals = filtered
      .map((r) => r.unit_price_change_pct)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    if (!vals.length) return null;
    const min = Math.floor(Math.min(...vals));
    const max = Math.ceil(Math.max(...vals));
    const bins = 20;
    const step = Math.max((max - min) / bins, 0.5);
    const counts = Array(bins).fill(0);
    const labels: string[] = [];
    for (let i = 0; i < bins; i++) {
      const lo = min + i * step;
      labels.push(`${lo.toFixed(1)}%`);
    }
    for (const v of vals) {
      const idx = Math.min(bins - 1, Math.max(0, Math.floor((v - min) / step)));
      counts[idx]++;
    }
    return {
      type: 'bar' as const,
      data: {
        labels,
        datasets: [
          {
            label: 'Price Transitions',
            data: counts,
            backgroundColor: COLOURS.accent,
          },
        ],
      },
      options: {
        plugins: {
          title: { display: true, text: 'How Much Unit Prices Changed (%)' },
          legend: { display: false },
        },
      },
    };
  }, [filtered]);

  const sfProducts = useMemo(
    () =>
      result.productSummary
        .filter((p) => p.has_shrinkflation)
        .sort((a, b) => (b.unit_price_change_overall_pct ?? -999) - (a.unit_price_change_overall_pct ?? -999))
        .map((p) => ({
          Product: p.product_name,
          Brand: p.brand_name ?? '—',
          Category: p.category ?? '—',
          'Shrinkflation Times': p.shrinkflation_events,
          'Unit Price Change (%)': p.unit_price_change_overall_pct,
          'Pack Size Change (%)': p.qty_change_overall_pct,
        })),
    [result.productSummary],
  );

  return (
    <div className="space-y-6">
      <SectionIntro
        title="Shrinkflation Breakdown"
        description="Shows when products shrank in weight or volume without a matching price drop, along with the list of affected items."
      />

      {timelineConfig.months.length > 0 ? (
        <ChartCanvas config={timelineConfig.config} height={310} />
      ) : (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
          No shrinkflation events were found in the selected date range.
        </div>
      )}

      {histConfig && <ChartCanvas config={histConfig} height={290} />}

      {sfProducts.length > 0 && (
        <div className="space-y-2.5">
          <h3 className="text-sm font-semibold text-slate-800">Products Affected by Shrinkflation</h3>
          <DataTable rows={sfProducts} searchable pageSize={15} />
        </div>
      )}
    </div>
  );
}

export function TabProducts({
  result,
  dateFrom,
  dateTo,
}: {
  result: PipelineResult;
  dateFrom: string;
  dateTo: string;
}) {
  const products = useMemo(
    () => Array.from(new Set(result.analysisRows.map((r) => r.product_name).filter(Boolean) as string[])).sort(),
    [result.analysisRows],
  );
  const [selected, setSelected] = useState<string>(products[0] ?? '');
  const activeProd = products.includes(selected) ? selected : products[0] ?? '';

  const prodRows = useMemo(() => {
    const sub = result.analysisRows
      .filter((r) => r.product_name === activeProd)
      .sort((a, b) => (a.observation_date ?? '').localeCompare(b.observation_date ?? ''));
    return applyDateFilter(sub, dateFrom, dateTo);
  }, [result.analysisRows, activeProd, dateFrom, dateTo]);

  const summary = result.productSummary.find((p) => p.product_name === activeProd);
  const latestRow = prodRows[prodRows.length - 1];
  const latestPrice = latestRow ? pickDisplayPrice(latestRow) : null;

  const labels = prodRows.map((r) => r.observation_date ?? '');
  const priceSeries = prodRows.map((r) => pickDisplayPrice(r));
  const upSeries = prodRows.map((r) => r.unit_price_inr ?? null);
  const qtySeries = prodRows.map((r) => r.net_quantity ?? null);

  return (
    <div className="space-y-6">
      <SectionIntro
        title="Product Price & Pack Tracker"
        description="Choose any product below to inspect its current price, pack size, cost per 100g/100ml, and full history."
      />

      {products.length === 0 ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          No product data available.
        </div>
      ) : (
        <>
          <div className="max-w-md">
            <label className="mb-1 block text-xs font-semibold text-slate-600">Select a product</label>
            <select
              value={activeProd}
              onChange={(e) => setSelected(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-900"
            >
              {products.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          {/* Realistic Product Snapshot */}
          {summary && (
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <MetricCard
                label="Latest Shelf Price"
                value={latestPrice !== null ? `₹${latestPrice.toFixed(2)}` : 'N/A'}
                hint={summary.brand_name ?? undefined}
              />
              <MetricCard
                label="Latest Pack Size"
                value={
                  summary.last_qty !== null
                    ? `${summary.last_qty}${summary.quantity_unit ?? ''}`
                    : 'N/A'
                }
                hint={
                  summary.first_qty !== null && summary.first_qty !== summary.last_qty
                    ? `Started at ${summary.first_qty}${summary.quantity_unit ?? ''}`
                    : 'Unchanged pack size'
                }
              />
              <MetricCard
                label="True Unit Price"
                value={
                  summary.last_unit_price !== null ? `₹${summary.last_unit_price.toFixed(2)}` : 'N/A'
                }
                hint={latestRow?.unit_price_basis ?? undefined}
              />
              <MetricCard
                label="Shrinkflation Status"
                value={summary.has_shrinkflation ? `Flagged (${summary.shrinkflation_events}x)` : 'Normal'}
                delta={
                  summary.unit_price_change_overall_pct !== null && summary.has_shrinkflation
                    ? `${summary.unit_price_change_overall_pct >= 0 ? '+' : ''}${summary.unit_price_change_overall_pct}%`
                    : null
                }
              />
            </div>
          )}

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <ChartCanvas
              config={{
                type: 'line',
                data: {
                  labels,
                  datasets: [
                    {
                      label: 'Shelf Price (INR)',
                      data: priceSeries,
                      borderColor: COLOURS.accent,
                      backgroundColor: COLOURS.accent,
                      tension: 0.15,
                    },
                  ],
                },
                options: { plugins: { title: { display: true, text: `${activeProd} – Shelf Price` } } },
              }}
              height={290}
            />
            <ChartCanvas
              config={{
                type: 'line',
                data: {
                  labels,
                  datasets: [
                    {
                      label: 'Unit Price (INR)',
                      data: upSeries,
                      borderColor: COLOURS.shrinkflation,
                      backgroundColor: COLOURS.shrinkflation,
                      tension: 0.15,
                    },
                  ],
                },
                options: { plugins: { title: { display: true, text: `${activeProd} – True Unit Cost` } } },
              }}
              height={290}
            />
          </div>

          <ChartCanvas
            config={{
              type: 'line',
              data: {
                labels,
                datasets: [
                  {
                    label: 'Net Pack Quantity',
                    data: qtySeries,
                    borderColor: COLOURS.noChange,
                    backgroundColor: COLOURS.noChange,
                    tension: 0.15,
                  },
                ],
              },
              options: { plugins: { title: { display: true, text: `${activeProd} – Package Size` } } },
            }}
            height={270}
          />
        </>
      )}
    </div>
  );
}

export function TabBrandsCategories({ result }: { result: PipelineResult }) {
  const bdf = result.brandAnalytics.slice(0, 20);
  const cdf = result.categoryAnalytics;

  return (
    <div className="space-y-6">
      <SectionIntro
        title="Brands & Categories Overview"
        description="Compare average unit-price changes across brands and product categories to see where inflation is concentrated."
      />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ChartCanvas
          config={{
            type: 'bar',
            data: {
              labels: bdf.map((b) => b.brand_name),
              datasets: [
                {
                  label: 'Avg Unit-Price Change (%)',
                  data: bdf.map((b) => b.avg_unit_price_change_pct ?? 0),
                  backgroundColor: bdf.map((b) =>
                    (b.avg_unit_price_change_pct ?? 0) > 0 ? COLOURS.shrinkflation : COLOURS.noChange,
                  ),
                },
              ],
            },
            options: {
              plugins: {
                title: { display: true, text: 'Average Unit-Price Change by Brand (%)' },
                legend: { display: false },
              },
            },
          }}
          height={340}
        />

        <ChartCanvas
          config={{
            type: 'bar',
            data: {
              labels: cdf.map((c) => c.category),
              datasets: [
                {
                  label: 'Avg Unit-Price Change (%)',
                  data: cdf.map((c) => c.avg_unit_price_change_pct ?? 0),
                  backgroundColor: cdf.map((c) =>
                    (c.avg_unit_price_change_pct ?? 0) > 0 ? COLOURS.priceIncrease : COLOURS.noChange,
                  ),
                },
              ],
            },
            options: {
              plugins: {
                title: { display: true, text: 'Average Unit-Price Change by Category (%)' },
                legend: { display: false },
              },
            },
          }}
          height={340}
        />
      </div>
    </div>
  );
}

export function TabStores({ result }: { result: PipelineResult }) {
  const sdf = result.storeAnalytics;
  return (
    <div className="space-y-5">
      <SectionIntro
        title="Store Price Comparison"
        description="See average shelf prices and unit prices side by side across all stores in your dataset."
      />
      {!sdf.length ? (
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
          No store column was found in this dataset.
        </div>
      ) : (
        <>
          <ChartCanvas
            config={{
              type: 'bar',
              data: {
                labels: sdf.map((s) => s.store_name),
                datasets: [
                  {
                    label: 'Average Price (INR)',
                    data: sdf.map((s) => s.avg_price ?? 0),
                    backgroundColor: COLOURS.accent,
                  },
                ],
              },
              options: {
                plugins: {
                  title: { display: true, text: 'Average Price by Store' },
                  legend: { display: false },
                },
              },
            }}
            height={320}
          />
          <DataTable
            rows={sdf.map((s) => ({
              Store: s.store_name,
              City: s.city ?? '—',
              Products: s.n_products,
              Observations: s.n_observations,
              'Avg Price (INR)': s.avg_price,
              'Avg Unit Price (INR)': s.avg_unit_price,
              'Shrinkflation Cases': s.shrinkflation_events,
            }))}
            pageSize={20}
          />
        </>
      )}
    </div>
  );
}

export function TabDataExplorer({ result }: { result: PipelineResult }) {
  const [view, setView] = useState<'Processed & Analysed' | 'Cleaned' | 'Original Upload'>('Processed & Analysed');
  const [prodFilter, setProdFilter] = useState('All');

  const rows =
    view === 'Processed & Analysed'
      ? (result.analysisRows as unknown as Record<string, unknown>[])
      : view === 'Cleaned'
        ? (result.cleanedRows as unknown as Record<string, unknown>[])
        : (result.rawRows as Record<string, unknown>[]);

  const products = useMemo(() => {
    const s = new Set<string>();
    for (const r of rows) {
      if (r.product_name) s.add(String(r.product_name));
    }
    return ['All', ...Array.from(s).sort()];
  }, [rows]);

  const filtered = useMemo(
    () => (prodFilter === 'All' ? rows : rows.filter((r) => String(r.product_name ?? '') === prodFilter)),
    [rows, prodFilter],
  );

  const label = view.toLowerCase().replace(/ & /g, '_').replace(/ /g, '_');

  return (
    <div className="space-y-4">
      <SectionIntro
        title="Browse & Export Data"
        description="Inspect the analysed results, the cleaned table, or your original unmodified file, and download any view as CSV."
        action={
          <button
            type="button"
            onClick={() => downloadCsv(`packtruth_${label}.csv`, rowsToCsv(filtered))}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Download CSV
          </button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex rounded-lg bg-slate-100 p-1">
          {(['Processed & Analysed', 'Cleaned', 'Original Upload'] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => {
                setView(v);
                setProdFilter('All');
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                view === v ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {v}
            </button>
          ))}
        </div>

        {products.length > 1 && (
          <select
            value={prodFilter}
            onChange={(e) => setProdFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
          >
            {products.map((p) => (
              <option key={p} value={p}>
                Product: {p}
              </option>
            ))}
          </select>
        )}
      </div>

      <DataTable rows={filtered} searchable pageSize={20} />
    </div>
  );
}

export function TabColumnMapping({ result }: { result: PipelineResult }) {
  const mr = result.mappingResult;
  const rows = Object.entries(mr.mapping).map(([sf, oc]) => {
    const conf = mr.confidence[sf] ?? 1.0;
    return {
      'PackTruth Field': sf,
      'Your Column Name': oc,
      Match: `${Math.round(conf * 100)}%`,
      Status: conf >= 0.75 ? 'Matched' : 'Estimated (please check)',
    };
  });

  return (
    <div className="space-y-4">
      <SectionIntro
        title="How Your Columns Were Matched"
        description="PackTruth automatically matches your file's column headers to its standard fields so you never have to rename columns manually."
      />
      <DataTable rows={rows} pageSize={30} />
      {mr.unmappedSchema.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs text-slate-700">
          Optional fields not present in your file: <code>{mr.unmappedSchema.join(', ')}</code>
        </div>
      )}
    </div>
  );
}

export function TabAuditLog({ result }: { result: PipelineResult }) {
  const rows = result.auditLog.map((r) => ({
    Column: r.column,
    'What Changed': r.operation.replace(/_/g, ' '),
    'Rows Updated': r.rowsAffected,
    'Example Before': r.beforeExample ?? '—',
    Details: r.note || '—',
  }));

  return (
    <div className="space-y-4">
      <SectionIntro
        title="Data Cleaning Log"
        description="A complete record of every automatic cleanup step applied (such as stripping currency symbols or converting kg to grams). Your original upload is untouched."
        action={
          rows.length > 0 ? (
            <button
              type="button"
              onClick={() => downloadCsv('packtruth_audit_log.csv', rowsToCsv(rows))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              Download Log CSV
            </button>
          ) : undefined
        }
      />

      {rows.length === 0 ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
          Your file was already clean — no automatic fixes were needed.
        </div>
      ) : (
        <DataTable rows={rows} pageSize={30} />
      )}
    </div>
  );
}
