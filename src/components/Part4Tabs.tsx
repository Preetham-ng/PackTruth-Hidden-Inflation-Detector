import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { downloadCsv, rowsToCsv } from '../engine/pipeline';
import type { AlertSeverity, Part4Result } from '../engine/types';
import { ChartCanvas } from './ChartCanvas';
import { DataTable } from './DataTable';
import { COLOURS, FRIENDLY_SEVERITY_LABELS, MetricCard, SectionIntro } from './helpers';

const SEV_OPTIONS: AlertSeverity[] = ['HIGH_RISK', 'WARNING', 'REQUIRES_VERIFICATION', 'INFORMATIONAL'];
const SEV_COLORS: Record<AlertSeverity, string> = {
  HIGH_RISK: '#e63946',
  WARNING: '#f4a261',
  REQUIRES_VERIFICATION: '#9d4edd',
  INFORMATIONAL: '#adb5bd',
};

export function TabP4Anomaly({ p4 }: { p4: Part4Result }) {
  const anomalies = p4.anomaly.anomalies;
  const [selectedSevs, setSelectedSevs] = useState<AlertSeverity[]>(['HIGH_RISK', 'WARNING']);

  const toggleSev = (sev: AlertSeverity) => {
    setSelectedSevs((prev) => (prev.includes(sev) ? prev.filter((s) => s !== sev) : [...prev, sev]));
  };

  const display = useMemo(
    () => (selectedSevs.length ? anomalies.filter((a) => selectedSevs.includes(a.severity)) : anomalies),
    [anomalies, selectedSevs],
  );

  const nHigh = anomalies.filter((a) => a.severity === 'HIGH_RISK').length;
  const nWarn = anomalies.filter((a) => a.severity === 'WARNING').length;
  const nInfo = anomalies.filter((a) => a.severity === 'INFORMATIONAL' || a.severity === 'REQUIRES_VERIFICATION').length;

  const methodCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of display) {
      const label =
        a.detection_method === 'Z_SCORE'
          ? 'Statistical Outlier (Z-Score)'
          : a.detection_method === 'ISOLATION_FOREST'
            ? 'Pattern Outlier (Isolation Forest)'
            : 'Store Price Gap';
      map.set(label, (map.get(label) ?? 0) + 1);
    }
    return Array.from(map.entries());
  }, [display]);

  return (
    <div className="space-y-6">
      <SectionIntro
        title="Unusual Price Spikes & Outliers"
        description="Highlights sudden price jumps or store discrepancies that look statistically unusual. Note: an unusual spike is not automatically shrinkflation."
      />

      {!anomalies.length ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
          No unusual statistical spikes were detected in this dataset.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <MetricCard label="Total Flagged" value={anomalies.length} />
            <MetricCard label="High Priority" value={nHigh} />
            <MetricCard label="Watch Closely" value={nWarn} />
            <MetricCard label="Info / Verify" value={nInfo} />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
              {SEV_OPTIONS.map((sev) => (
                <button
                  key={sev}
                  type="button"
                  onClick={() => toggleSev(sev)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    selectedSevs.includes(sev)
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {FRIENDLY_SEVERITY_LABELS[sev]}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => downloadCsv('packtruth_anomalies.csv', rowsToCsv(display as unknown as Record<string, unknown>[]))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              Download CSV
            </button>
          </div>

          {methodCounts.length > 0 && (
            <ChartCanvas
              config={{
                type: 'bar',
                data: {
                  labels: methodCounts.map(([m]) => m),
                  datasets: [
                    {
                      label: 'Flagged Items',
                      data: methodCounts.map(([, c]) => c),
                      backgroundColor: [COLOURS.accent, COLOURS.shrinkflation, COLOURS.priceIncrease],
                    },
                  ],
                },
                options: {
                  plugins: { title: { display: true, text: 'How Outliers Were Detected' }, legend: { display: false } },
                },
              }}
              height={280}
            />
          )}

          <DataTable
            rows={display.map((a) => ({
              Product: a.product_name,
              Store: a.store_name || '—',
              Date: a.observation_date || '—',
              Priority: FRIENDLY_SEVERITY_LABELS[a.severity],
              'Observed Value': a.observed_value,
              'Typical Value': a.reference_value,
              'Difference (%)': a.pct_deviation,
              Reason: a.anomaly_reason,
            }))}
            searchable
            pageSize={20}
          />
        </>
      )}
    </div>
  );
}

export function TabP4Forecasting({ p4 }: { p4: Part4Result }) {
  const validForecasts = useMemo(
    () => p4.forecast.productForecasts.filter((f) => f.sufficient_data),
    [p4.forecast.productForecasts],
  );
  const [selected, setSelected] = useState(validForecasts[0]?.product_name ?? '');
  const active =
    validForecasts.find((f) => f.product_name === selected) ?? validForecasts[0] ?? null;

  const chartConfig = useMemo(() => {
    if (!active) return null;
    const histLabels = active.history.map((h) => h.date);
    const fcLabels = active.forecast.map((f) => `${f.date} (Est.)`);
    const allLabels = [...histLabels, ...fcLabels];

    const histData = [...active.history.map((h) => h.unit_price_inr), ...Array(fcLabels.length).fill(null)];
    const lastHist = active.history[active.history.length - 1]?.unit_price_inr ?? null;
    const fcData = [
      ...Array(Math.max(0, histLabels.length - 1)).fill(null),
      lastHist,
      ...active.forecast.map((f) => f.unit_price_inr),
    ];
    const upperData = [
      ...Array(Math.max(0, histLabels.length - 1)).fill(null),
      lastHist,
      ...active.forecast.map((f) => f.upper_ci ?? f.unit_price_inr),
    ];
    const lowerData = [
      ...Array(Math.max(0, histLabels.length - 1)).fill(null),
      lastHist,
      ...active.forecast.map((f) => f.lower_ci ?? f.unit_price_inr),
    ];

    return {
      type: 'line' as const,
      data: {
        labels: allLabels,
        datasets: [
          {
            label: 'Actual Past Price',
            data: histData,
            borderColor: COLOURS.accent,
            backgroundColor: COLOURS.accent,
            tension: 0.2,
          },
          {
            label: 'Projected Price (Estimate)',
            data: fcData,
            borderColor: COLOURS.shrinkflation,
            borderDash: [6, 4],
            backgroundColor: COLOURS.shrinkflation,
            tension: 0.2,
          },
          {
            label: 'Likely Upper Range',
            data: upperData,
            borderColor: 'rgba(230,57,70,0.25)',
            borderDash: [2, 2],
            pointRadius: 0,
            fill: false,
          },
          {
            label: 'Likely Lower Range',
            data: lowerData,
            borderColor: 'rgba(230,57,70,0.25)',
            borderDash: [2, 2],
            pointRadius: 0,
            fill: '-1',
            backgroundColor: 'rgba(230,57,70,0.08)',
          },
        ],
      },
      options: {
        plugins: {
          title: {
            display: true,
            text: `${active.product_name} (${active.quantity_unit}) – Past Unit Price & 3-Month Estimate`,
          },
        },
      },
    };
  }, [active]);

  const catRows = Object.entries(p4.forecast.categoryForecasts).map(([key, fs]) => {
    const lastHist = fs.history[fs.history.length - 1]?.unit_price_inr ?? null;
    const nextPred = fs.forecast[fs.forecast.length - 1]?.unit_price_inr ?? null;
    const chgPct =
      lastHist && nextPred ? Number((((nextPred - lastHist) / lastHist) * 100).toFixed(2)) : null;
    return {
      Category: key,
      'Months of History': fs.n_training,
      'Latest Unit Price': lastHist,
      'Estimated Future Price': nextPred,
      'Projected Change (%)': chgPct,
    };
  });

  return (
    <div className="space-y-6">
      <SectionIntro
        title="3-Month Price Forecasts"
        description="Uses at least 6 months of past price history to estimate where unit prices may head next. Shaded bands show the likely 95% range."
      />

      {!validForecasts.length ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
          At least 6 months of price history per product are needed to build reliable forecasts. Try the Full 2-Year
          Sample Dataset in the sidebar to see forecasts in action.
        </div>
      ) : (
        <>
          <div className="max-w-md">
            <label className="mb-1 block text-xs font-semibold text-slate-600">Choose a product to forecast</label>
            <select
              value={active?.product_name ?? ''}
              onChange={(e) => setSelected(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800"
            >
              {validForecasts.map((f) => (
                <option key={`${f.product_name}-${f.quantity_unit}`} value={f.product_name}>
                  {f.product_name} ({f.quantity_unit})
                </option>
              ))}
            </select>
          </div>

          {active && (
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              <MetricCard label="Forecasting Method" value={active.model_used} />
              <MetricCard
                label="Typical Error (RMSE)"
                value={active.model_rmse ?? 'N/A'}
                hint="Closer to 0 is better"
              />
              <MetricCard label="Simple Guess Error" value={active.baseline_rmse ?? 'N/A'} />
              <MetricCard
                label="Beats Simple Guess?"
                value={active.beat_baseline ? 'Yes' : 'No'}
              />
            </div>
          )}

          {chartConfig && <ChartCanvas config={chartConfig} height={350} />}

          {active && (
            <DataTable
              rows={active.forecast.map((f) => ({
                Month: f.date,
                'Estimated Unit Price (INR)': f.unit_price_inr,
                'Low Estimate (INR)': f.lower_ci,
                'High Estimate (INR)': f.upper_ci,
              }))}
              pageSize={10}
            />
          )}
        </>
      )}

      {catRows.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-slate-800">Category-Wide Price Projections</h3>
          <DataTable rows={catRows} pageSize={15} />
        </div>
      )}
    </div>
  );
}

export function TabP4Alerts({ p4 }: { p4: Part4Result }) {
  const { alerts, summary } = p4.alerts;
  const [selectedSevs, setSelectedSevs] = useState<AlertSeverity[]>(['HIGH_RISK', 'WARNING']);

  const toggleSev = (sev: AlertSeverity) => {
    setSelectedSevs((prev) => (prev.includes(sev) ? prev.filter((s) => s !== sev) : [...prev, sev]));
  };

  const filtered = useMemo(
    () => (selectedSevs.length ? alerts.filter((a) => selectedSevs.includes(a.severity)) : alerts),
    [alerts, selectedSevs],
  );

  return (
    <div className="space-y-6">
      <SectionIntro
        title="Early Warnings"
        description="Brings together major shrinkflation jumps, unusual price spikes, and upward price projections in one prioritized list."
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ChartCanvas
          config={{
            type: 'pie',
            data: {
              labels: ['Confirmed History', 'Unusual Spikes', 'Future Forecasts'],
              datasets: [
                {
                  data: [summary.historical, summary.anomaly, summary.forecast],
                  backgroundColor: [COLOURS.accent, COLOURS.purple, COLOURS.priceIncrease],
                },
              ],
            },
            options: { plugins: { title: { display: true, text: 'Where Alerts Come From' } } },
          }}
          height={280}
        />

        <ChartCanvas
          config={{
            type: 'bar',
            data: {
              labels: SEV_OPTIONS.map((s) => FRIENDLY_SEVERITY_LABELS[s]),
              datasets: [
                {
                  label: 'Alerts',
                  data: [
                    summary.high_risk,
                    summary.warning,
                    summary.requires_verification,
                    summary.informational,
                  ],
                  backgroundColor: SEV_OPTIONS.map((s) => SEV_COLORS[s]),
                },
              ],
            },
            options: {
              plugins: { title: { display: true, text: 'Alerts by Priority' }, legend: { display: false } },
            },
          }}
          height={280}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
          {SEV_OPTIONS.map((sev) => (
            <button
              key={sev}
              type="button"
              onClick={() => toggleSev(sev)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                selectedSevs.includes(sev)
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {FRIENDLY_SEVERITY_LABELS[sev]}
            </button>
          ))}
        </div>
        {alerts.length > 0 && (
          <button
            type="button"
            onClick={() => downloadCsv('packtruth_alerts.csv', rowsToCsv(alerts as unknown as Record<string, unknown>[]))}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Download Alerts CSV
          </button>
        )}
      </div>

      <DataTable
        rows={filtered.map((a) => ({
          Priority: FRIENDLY_SEVERITY_LABELS[a.severity],
          Product: a.product_name,
          Date: a.observation_date || '—',
          Source: a.is_prediction ? 'Forecast (Estimate)' : a.source === 'ANOMALY' ? 'Unusual Spike' : 'Past Data',
          'Change (%)': a.pct_change,
          Summary: a.explanation,
          'Suggested Next Step': a.recommended_action,
        }))}
        searchable
        pageSize={20}
      />
    </div>
  );
}

export function TabP4AIInsights({ p4 }: { p4: Part4Result }) {
  const { insights, summary } = p4.aiInsights;
  const cats = Array.from(new Set(insights.map((i) => i.category)));
  const [selCats, setSelCats] = useState<string[]>(cats);

  const filtered = insights.filter((i) => (selCats.length ? selCats.includes(i.category) : true));

  return (
    <div className="space-y-6">
      <SectionIntro
        title="Smart Findings Summary"
        description="Automated plain-English explanations connecting unusual spikes, future estimates, and recurring shrinkflation patterns."
        action={
          insights.length > 0 ? (
            <button
              type="button"
              onClick={() =>
                downloadCsv('packtruth_ai_insights.csv', rowsToCsv(insights as unknown as Record<string, unknown>[]))
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              Download CSV
            </button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-3 gap-4">
        <MetricCard label="Total Findings" value={summary.total} />
        <MetricCard label="High Priority" value={summary.high_risk} />
        <MetricCard label="Forward Estimates" value={summary.predictions} />
      </div>

      {cats.length > 0 && (
        <div className="inline-flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
          {cats.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() =>
                setSelCats((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]))
              }
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                selCats.includes(c) ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      )}

      <div className="space-y-2.5">
        {filtered.map((ins) => (
          <details
            key={ins.insight_id}
            open={ins.severity === 'HIGH_RISK'}
            className="rounded-xl border border-slate-200/90 bg-white p-4"
          >
            <summary className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-slate-900">
              <span
                className="text-xs font-bold"
                style={{ color: SEV_COLORS[ins.severity] }}
              >
                {FRIENDLY_SEVERITY_LABELS[ins.severity]}
              </span>
              <span>{ins.headline}</span>
              {ins.is_prediction && (
                <span className="text-xs font-semibold text-amber-700">(Estimate)</span>
              )}
            </summary>
            <div className="mt-3 space-y-2 text-xs leading-relaxed text-slate-700">
              <p>{ins.explanation}</p>
              {ins.evidence.length > 0 && (
                <div className="rounded-lg bg-slate-50 p-3 font-mono text-[11px] text-slate-700">
                  {Object.entries(ins.evidence[0])
                    .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`)
                    .join(' · ')}
                </div>
              )}
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}

export function TabP4ModelEvaluation({ p4 }: { p4: Part4Result }) {
  const ev = p4.evaluation;
  const fcValid = ev.forecastEvaluations.filter((e) => e.sufficient_data);

  return (
    <div className="space-y-6">
      <SectionIntro
        title="Forecast Accuracy Check"
        description="Shows how well our price forecasts performed when tested on the most recent 25% of past months compared to a simple last-price guess."
      />

      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-slate-800">Outlier Check Summary</h3>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
          {ev.anomalyEvaluation.evaluation_note}
        </div>
        <div className="grid grid-cols-2 gap-4 md:w-1/2">
          <MetricCard label="Outliers Flagged" value={ev.anomalyEvaluation.n_detected} />
          <MetricCard label="Total Rows Checked" value={ev.anomalyEvaluation.n_samples.toLocaleString()} />
        </div>
      </div>

      <div className="space-y-4 border-t border-slate-200 pt-5">
        <h3 className="text-sm font-semibold text-slate-800">Forecast Backtest Results</h3>
        {!fcValid.length ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
            Not enough monthly history to run forecast accuracy checks.
          </div>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-4">
              <MetricCard
                label="Beat Simple Guess"
                value={
                  ev.summary.forecast_beat_baseline_pct !== null
                    ? `${ev.summary.forecast_beat_baseline_pct}% of products`
                    : 'N/A'
                }
              />
              <MetricCard label="Average Error (RMSE)" value={ev.summary.forecast_avg_rmse ?? 'N/A'} />
              <MetricCard
                label="Average % Error (MAPE)"
                value={ev.summary.forecast_avg_mape !== null ? `${ev.summary.forecast_avg_mape}%` : 'N/A'}
              />
            </div>

            <DataTable
              rows={fcValid.map((e) => ({
                Product: e.product_name,
                Unit: e.quantity_unit,
                Method: e.model_name,
                'Train Months': e.n_training,
                'Test Months': e.n_test,
                'Avg Error (MAE)': e.mae,
                'Error (RMSE)': e.rmse,
                'Error (%)': e.mape ?? 'N/A',
                'Simple Guess Error': e.baseline_rmse,
                'More Accurate?': e.beat_baseline ? 'Yes' : 'No',
              }))}
              searchable
              pageSize={20}
            />
          </>
        )}
      </div>
    </div>
  );
}
