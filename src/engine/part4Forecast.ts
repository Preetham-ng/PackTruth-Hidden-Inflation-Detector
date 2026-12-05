import type { ForecastPoint, ForecastResult, ForecastSeries, StandardRow } from './types';

const MIN_OBS = 6;
const VAL_FRACTION = 0.25;

function addMonths(ym: string, offset: number): string {
  const [yStr, mStr] = ym.split('-');
  let y = Number(yStr);
  let m = Number(mStr) + offset;
  while (m > 12) {
    m -= 12;
    y += 1;
  }
  return `${y}-${String(m).padStart(2, '0')}-01`;
}

function rmse(actual: number[], pred: number[]): number {
  if (!actual.length) return Infinity;
  const mse = actual.reduce((acc, a, i) => acc + (a - pred[i]) ** 2, 0) / actual.length;
  return Math.sqrt(mse);
}

function mae(actual: number[], pred: number[]): number {
  if (!actual.length) return Infinity;
  return actual.reduce((acc, a, i) => acc + Math.abs(a - pred[i]), 0) / actual.length;
}

// Holt's linear exponential smoothing (ETS)
function fitHolt(train: number[], steps: number): { preds: number[]; residualStd: number } {
  const alpha = 0.4;
  const beta = 0.2;
  let level = train[0];
  let trend = train.length >= 2 ? train[1] - train[0] : 0;
  const fitted: number[] = [level];

  for (let i = 1; i < train.length; i++) {
    const prevLevel = level;
    level = alpha * train[i] + (1 - alpha) * (level + trend);
    trend = beta * (level - prevLevel) + (1 - beta) * trend;
    fitted.push(prevLevel + trend);
  }

  const residuals = train.map((v, i) => v - fitted[i]);
  const resStd = Math.sqrt(residuals.reduce((a, r) => a + r * r, 0) / Math.max(1, residuals.length - 1));

  const preds: number[] = [];
  for (let h = 1; h <= steps; h++) {
    preds.push(Math.max(0.01, level + h * trend));
  }
  return { preds, residualStd: resStd };
}

// Simple damped AR(1) / linear trend model (used when >= 12 observations)
function fitArTrend(train: number[], steps: number): { preds: number[]; residualStd: number } {
  const n = train.length;
  // Linear regression y = a + b * t
  let sumT = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumT += i;
    sumY += train[i];
  }
  const meanT = sumT / n;
  const meanY = sumY / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (i - meanT) * (train[i] - meanY);
    den += (i - meanT) ** 2;
  }
  const slope = den > 0 ? num / den : 0;
  const intercept = meanY - slope * meanT;
  const residuals = train.map((y, i) => y - (intercept + slope * i));
  const resStd = Math.sqrt(residuals.reduce((a, r) => a + r * r, 0) / Math.max(1, n - 2));

  const preds: number[] = [];
  for (let h = 0; h < steps; h++) {
    preds.push(Math.max(0.01, intercept + slope * (n + h)));
  }
  return { preds, residualStd: resStd };
}

function fitSma(train: number[], steps: number): { preds: number[]; residualStd: number } {
  const win = Math.min(3, train.length);
  const avg = train.slice(-win).reduce((a, b) => a + b, 0) / win;
  const meanAll = train.reduce((a, b) => a + b, 0) / train.length;
  const resStd = Math.sqrt(train.reduce((a, v) => a + (v - meanAll) ** 2, 0) / Math.max(1, train.length - 1));
  return { preds: Array(steps).fill(Math.max(0.01, avg)), residualStd: resStd };
}

export function selectBestForecastModel(
  train: number[],
  val: number[],
): { modelName: string; valPreds: number[]; valRmse: number } {
  const h = val.length;
  const sma = fitSma(train, h);
  const smaRmse = rmse(val, sma.preds);

  let bestName = 'SMA';
  let bestPreds = sma.preds;
  let bestRmse = smaRmse;

  const ets = fitHolt(train, h);
  const etsRmse = rmse(val, ets.preds);
  if (etsRmse < bestRmse) {
    bestName = 'ETS';
    bestPreds = ets.preds;
    bestRmse = etsRmse;
  }

  if (train.length >= 12) {
    const ar = fitArTrend(train, h);
    const arRmse = rmse(val, ar.preds);
    if (arRmse < bestRmse) {
      bestName = 'ARIMA_TREND';
      bestPreds = ar.preds;
      bestRmse = arRmse;
    }
  }

  return { modelName: bestName, valPreds: bestPreds, valRmse: bestRmse };
}

function buildMonthlySeries(rows: StandardRow[], agg: 'mean' | 'median'): Array<{ date: string; ym: string; value: number }> {
  const byMonth = new Map<string, number[]>();
  for (const r of rows) {
    if (!r.observation_date || typeof r.unit_price_inr !== 'number' || r.unit_price_inr <= 0) continue;
    const ym = r.observation_date.slice(0, 7);
    const arr = byMonth.get(ym) ?? [];
    arr.push(r.unit_price_inr);
    byMonth.set(ym, arr);
  }

  const months = Array.from(byMonth.keys()).sort();
  return months.map((ym) => {
    const vals = byMonth.get(ym)!;
    let value: number;
    if (agg === 'median') {
      const s = [...vals].sort((a, b) => a - b);
      const mid = Math.floor(s.length / 2);
      value = s.length % 2 === 0 ? (s[mid - 1] + s[mid]) / 2 : s[mid];
    } else {
      value = vals.reduce((a, b) => a + b, 0) / vals.length;
    }
    return { date: `${ym}-01`, ym, value: Number(value.toFixed(4)) };
  });
}

function generateFutureForecast(
  series: Array<{ date: string; ym: string; value: number }>,
  horizon: number,
  modelName: string,
): ForecastPoint[] {
  const vals = series.map((s) => s.value);
  const lastYm = series[series.length - 1].ym;
  const fit =
    modelName === 'ETS'
      ? fitHolt(vals, horizon)
      : modelName === 'ARIMA_TREND'
        ? fitArTrend(vals, horizon)
        : fitSma(vals, horizon);

  return fit.preds.map((p, idx) => {
    const margin = 1.96 * fit.residualStd * Math.sqrt(idx + 1);
    return {
      date: addMonths(lastYm, idx + 1),
      unit_price_inr: Number(p.toFixed(4)),
      lower_ci: Number(Math.max(0, p - margin).toFixed(4)),
      upper_ci: Number((p + margin).toFixed(4)),
      type: 'forecast',
      label: '[PREDICTION]',
    };
  });
}

export function runForecasting(rows: StandardRow[], horizon = 3): ForecastResult {
  if (!rows.length) {
    return {
      productForecasts: [],
      categoryForecasts: {},
      modelMetadata: { horizon, min_observations: MIN_OBS },
      warnings: ['Empty dataset — no forecasts generated.'],
      errors: [],
      success: true,
    };
  }

  const productForecasts: ForecastSeries[] = [];
  const prodGroups = new Map<string, StandardRow[]>();
  for (const r of rows) {
    if (!r.product_name) continue;
    const key = `${r.product_name}|||${r.quantity_unit ?? 'unknown'}`;
    const arr = prodGroups.get(key) ?? [];
    arr.push(r);
    prodGroups.set(key, arr);
  }

  for (const [key, grp] of prodGroups.entries()) {
    const [productName, unit] = key.split('|||');
    const ts = buildMonthlySeries(grp, 'mean');

    if (ts.length < MIN_OBS) {
      productForecasts.push({
        product_name: productName,
        quantity_unit: unit,
        sufficient_data: false,
        message: `Insufficient data: ${ts.length} monthly observations, need ≥ ${MIN_OBS}.`,
        n_training: ts.length,
        n_validation: 0,
        model_used: 'NONE',
        model_rmse: null,
        baseline_rmse: null,
        beat_baseline: false,
        model_mae: null,
        history: [],
        forecast: [],
      });
      continue;
    }

    const nVal = Math.max(1, Math.floor(ts.length * VAL_FRACTION));
    const train = ts.slice(0, ts.length - nVal).map((p) => p.value);
    const val = ts.slice(ts.length - nVal).map((p) => p.value);

    const { modelName, valPreds, valRmse } = selectBestForecastModel(train, val);
    const naivePreds = Array(val.length).fill(train[train.length - 1]);
    const baseRmse = rmse(val, naivePreds);
    const modelMae = mae(val, valPreds);

    productForecasts.push({
      product_name: productName,
      quantity_unit: unit,
      sufficient_data: true,
      message: '',
      n_training: train.length,
      n_validation: val.length,
      model_used: modelName,
      model_rmse: Number(valRmse.toFixed(4)),
      baseline_rmse: Number(baseRmse.toFixed(4)),
      beat_baseline: valRmse < baseRmse,
      model_mae: Number(modelMae.toFixed(4)),
      history: ts.map((p) => ({ date: p.date, unit_price_inr: p.value, type: 'historical' })),
      forecast: generateFutureForecast(ts, horizon, modelName),
    });
  }

  // Category forecasts
  const categoryForecasts: Record<string, ForecastSeries> = {};
  const catGroups = new Map<string, StandardRow[]>();
  for (const r of rows) {
    if (!r.category) continue;
    const key = `${r.category}|||${r.quantity_unit ?? 'unknown'}`;
    const arr = catGroups.get(key) ?? [];
    arr.push(r);
    catGroups.set(key, arr);
  }
  for (const [key, grp] of catGroups.entries()) {
    const [cat, unit] = key.split('|||');
    const ts = buildMonthlySeries(grp, 'median');
    if (ts.length < MIN_OBS) continue;
    const fsKey = `${cat} (${unit})`;
    categoryForecasts[fsKey] = {
      product_name: cat,
      quantity_unit: unit,
      sufficient_data: true,
      message: '',
      n_training: ts.length,
      n_validation: 0,
      model_used: 'ETS_CATEGORY',
      model_rmse: null,
      baseline_rmse: null,
      beat_baseline: false,
      model_mae: null,
      history: ts.map((p) => ({ date: p.date, unit_price_inr: p.value, type: 'historical' })),
      forecast: generateFutureForecast(ts, horizon, 'ETS'),
    };
  }

  return {
    productForecasts,
    categoryForecasts,
    modelMetadata: { horizon, min_observations: MIN_OBS, engine: 'ETS / ARIMA_TREND / SMA' },
    warnings: [],
    errors: [],
    success: true,
  };
}
