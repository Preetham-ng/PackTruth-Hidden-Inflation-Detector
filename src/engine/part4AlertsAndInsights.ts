import { selectBestForecastModel } from './part4Forecast';
import type {
  AIInsight,
  AIInsightResult,
  AlertItem,
  AlertResult,
  AlertSeverity,
  AnomalyResult,
  ForecastEvaluation,
  ForecastResult,
  ModelEvaluationReport,
  StandardRow,
} from './types';

const SEV_ORDER: Record<AlertSeverity, number> = {
  HIGH_RISK: 0,
  WARNING: 1,
  REQUIRES_VERIFICATION: 2,
  INFORMATIONAL: 3,
};

export function runAlertEngine(
  rows: StandardRow[],
  anomalyResult: AnomalyResult,
  forecastResult: ForecastResult,
): AlertResult {
  const alerts: AlertItem[] = [];

  // 1. Historical change-based alerts
  for (const r of rows) {
    const upChg = r.unit_price_change_pct ?? null;
    const qtyChg = r.quantity_change_pct ?? null;

    if (upChg !== null && upChg >= 10.0) {
      const sev: AlertSeverity = upChg >= 25.0 ? 'HIGH_RISK' : 'WARNING';
      alerts.push({
        alert_id: '',
        product_name: r.product_name ?? 'Unknown',
        brand_name: r.brand_name ?? '',
        category: r.category ?? '',
        store_name: r.store_name ?? '',
        observation_date: r.observation_date ?? '',
        alert_type: r.is_shrinkflation ? 'SHRINKFLATION_SPIKE' : 'UNIT_PRICE_SPIKE',
        severity: sev,
        source: 'HISTORICAL',
        is_prediction: false,
        supporting_value: r.unit_price_inr ?? null,
        reference_value: r.prev_unit_price_inr ?? null,
        pct_change: upChg,
        explanation: `Unit price rose +${upChg.toFixed(1)}% (${r.detection_note ?? ''})`,
        recommended_action: 'Verify pack weight/price change and compare alternative brands.',
      });
    } else if (qtyChg !== null && qtyChg <= -5.0) {
      const sev: AlertSeverity = qtyChg <= -15.0 ? 'HIGH_RISK' : 'WARNING';
      alerts.push({
        alert_id: '',
        product_name: r.product_name ?? 'Unknown',
        brand_name: r.brand_name ?? '',
        category: r.category ?? '',
        store_name: r.store_name ?? '',
        observation_date: r.observation_date ?? '',
        alert_type: 'PACKAGE_REDUCTION',
        severity: sev,
        source: 'HISTORICAL',
        is_prediction: false,
        supporting_value: r.net_quantity ?? null,
        reference_value: r.prev_net_quantity ?? null,
        pct_change: qtyChg,
        explanation: `Package size dropped ${Math.abs(qtyChg).toFixed(1)}% (${r.prev_net_quantity ?? '?'} → ${r.net_quantity ?? '?'}${r.quantity_unit ?? ''}).`,
        recommended_action: 'Check shelf label for net quantity change.',
      });
    }
  }

  // 2. Anomaly-based alerts
  for (const a of anomalyResult.anomalies) {
    if (a.anomaly_score < 2.5 && a.severity === 'INFORMATIONAL') continue;
    alerts.push({
      alert_id: '',
      product_name: a.product_name,
      brand_name: a.brand_name,
      category: a.category,
      store_name: a.store_name,
      observation_date: a.observation_date,
      alert_type: `ANOMALY_${a.detection_method}`,
      severity: a.severity,
      source: 'ANOMALY',
      is_prediction: false,
      supporting_value: a.observed_value,
      reference_value: a.reference_value,
      pct_change: a.pct_deviation,
      explanation: a.anomaly_reason,
      recommended_action: 'Inspect observation for data entry error, temporary promo, or pricing anomaly.',
    });
  }

  // 3. Forecast-based alerts (strictly marked as predictions)
  for (const fs of forecastResult.productForecasts) {
    if (!fs.sufficient_data || !fs.history.length || !fs.forecast.length) continue;
    const latest = fs.history[fs.history.length - 1].unit_price_inr;
    const endPred = fs.forecast[fs.forecast.length - 1].unit_price_inr;
    if (latest <= 0) continue;
    const pctPred = ((endPred - latest) / latest) * 100;
    if (pctPred >= 10.0) {
      const sev: AlertSeverity = pctPred >= 20.0 ? 'WARNING' : 'INFORMATIONAL';
      alerts.push({
        alert_id: '',
        product_name: fs.product_name,
        brand_name: '',
        category: '',
        store_name: '',
        observation_date: fs.forecast[fs.forecast.length - 1].date,
        alert_type: 'FORECAST_PRICE_RISE',
        severity: sev,
        source: 'FORECAST',
        is_prediction: true,
        supporting_value: endPred,
        reference_value: latest,
        pct_change: Number(pctPred.toFixed(2)),
        explanation: `[PREDICTION] ${fs.model_used} projects unit price rising +${pctPred.toFixed(1)}% (₹${latest.toFixed(2)} → ₹${endPred.toFixed(2)}) over next ${fs.forecast.length} months.`,
        recommended_action: 'Monitor upcoming price revisions; forecast is statistical projection, not confirmed.',
      });
    }
  }

  // Deduplicate & cap per product
  const dedup = new Map<string, AlertItem>();
  for (const al of alerts) {
    const key = `${al.product_name}|${al.observation_date}|${al.source}|${al.alert_type}`;
    if (!dedup.has(key)) dedup.set(key, al);
  }

  const sorted = Array.from(dedup.values()).sort(
    (a, b) => (SEV_ORDER[a.severity] ?? 9) - (SEV_ORDER[b.severity] ?? 9),
  );

  const perProduct = new Map<string, number>();
  const finalAlerts: AlertItem[] = [];
  for (const al of sorted) {
    const cnt = perProduct.get(al.product_name) ?? 0;
    if (cnt >= 10) continue;
    perProduct.set(al.product_name, cnt + 1);
    finalAlerts.push({ ...al, alert_id: `ALT-${String(finalAlerts.length + 1).padStart(4, '0')}` });
  }

  return {
    alerts: finalAlerts,
    summary: {
      total: finalAlerts.length,
      historical: finalAlerts.filter((a) => a.source === 'HISTORICAL').length,
      anomaly: finalAlerts.filter((a) => a.source === 'ANOMALY').length,
      forecast: finalAlerts.filter((a) => a.source === 'FORECAST').length,
      high_risk: finalAlerts.filter((a) => a.severity === 'HIGH_RISK').length,
      warning: finalAlerts.filter((a) => a.severity === 'WARNING').length,
      requires_verification: finalAlerts.filter((a) => a.severity === 'REQUIRES_VERIFICATION').length,
      informational: finalAlerts.filter((a) => a.severity === 'INFORMATIONAL').length,
    },
    warnings: [],
    success: true,
  };
}

export function generateAIInsights(
  rows: StandardRow[],
  anomalyResult: AnomalyResult,
  forecastResult: ForecastResult,
  alertResult: AlertResult,
): AIInsightResult {
  const insights: AIInsight[] = [];

  // Anomaly insights (top 8 by score)
  for (const a of anomalyResult.anomalies.slice(0, 8)) {
    insights.push({
      insight_id: '',
      category: 'ANOMALY',
      product_name: a.product_name,
      brand_name: a.brand_name,
      severity: a.severity,
      headline: `${a.detection_method} Anomaly in ${a.product_name} (${a.observation_date || 'N/A'})`,
      explanation: `${a.anomaly_reason} Note: an anomaly is a statistical outlier and is NOT automatically classified as shrinkflation.`,
      evidence: [
        {
          feature: a.anomaly_feature,
          observed_value: a.observed_value,
          reference_value: a.reference_value,
          pct_deviation: a.pct_deviation,
          score: a.anomaly_score,
          store: a.store_name,
        },
      ],
      is_prediction: false,
      sufficient_data: true,
      source_module: 'anomaly_detector',
    });
  }

  // Forecast insights
  for (const fs of forecastResult.productForecasts) {
    if (!fs.sufficient_data || !fs.history.length || !fs.forecast.length) continue;
    const latest = fs.history[fs.history.length - 1].unit_price_inr;
    const endPred = fs.forecast[fs.forecast.length - 1].unit_price_inr;
    const chgPct = latest > 0 ? ((endPred - latest) / latest) * 100 : 0;
    if (Math.abs(chgPct) < 5) continue;

    const sev: AlertSeverity = chgPct >= 20 ? 'WARNING' : 'INFORMATIONAL';
    insights.push({
      insight_id: '',
      category: 'FORECAST',
      product_name: fs.product_name,
      brand_name: '',
      severity: sev,
      headline: `Projected Unit-Price ${chgPct >= 0 ? 'Increase' : 'Decrease'} for ${fs.product_name}`,
      explanation: `[PREDICTION] Model ${fs.model_used} forecasts unit price moving from ₹${latest.toFixed(2)} to ₹${endPred.toFixed(2)} (${chgPct >= 0 ? '+' : ''}${chgPct.toFixed(1)}%) over ${fs.forecast.length} months. Validation RMSE: ${fs.model_rmse ?? 'N/A'}.`,
      evidence: [
        {
          model: fs.model_used,
          latest_unit_price: latest,
          projected_unit_price: endPred,
          projected_change_pct: Number(chgPct.toFixed(2)),
          beat_baseline: fs.beat_baseline,
        },
      ],
      is_prediction: true,
      sufficient_data: true,
      source_module: 'forecasting_engine',
    });
  }

  // High-risk alert summaries
  for (const al of alertResult.alerts.filter((a) => a.severity === 'HIGH_RISK').slice(0, 6)) {
    insights.push({
      insight_id: '',
      category: 'ALERT',
      product_name: al.product_name,
      brand_name: al.brand_name,
      severity: al.severity,
      headline: `High-Risk Alert: ${al.alert_type.replace(/_/g, ' ')} — ${al.product_name}`,
      explanation: al.explanation,
      evidence: [
        {
          source: al.source,
          date: al.observation_date,
          supporting_value: al.supporting_value,
          reference_value: al.reference_value,
          pct_change: al.pct_change,
        },
      ],
      is_prediction: al.is_prediction,
      sufficient_data: true,
      source_module: 'alert_engine',
    });
  }

  // Pattern summary
  const sfRows = rows.filter((r) => r.is_shrinkflation);
  if (sfRows.length > 0) {
    const prods = new Set(sfRows.map((r) => r.product_name)).size;
    insights.push({
      insight_id: '',
      category: 'PATTERN',
      product_name: 'Dataset-wide',
      brand_name: '',
      severity: sfRows.length >= 5 ? 'WARNING' : 'INFORMATIONAL',
      headline: `Recurring Shrinkflation Pattern Across ${prods} Product(s)`,
      explanation: `${sfRows.length} shrinkflation transitions were confirmed across ${prods} distinct product(s) out of ${rows.length} total observations.`,
      evidence: [{ total_shrinkflation_events: sfRows.length, affected_products: prods, total_rows: rows.length }],
      is_prediction: false,
      sufficient_data: true,
      source_module: 'pattern_analyzer',
    });
  }

  insights.sort((a, b) => (SEV_ORDER[a.severity] ?? 9) - (SEV_ORDER[b.severity] ?? 9));
  const numbered = insights.map((ins, i) => ({
    ...ins,
    insight_id: `INS-${String(i + 1).padStart(4, '0')}`,
  }));

  return {
    insights: numbered,
    summary: {
      total: numbered.length,
      high_risk: numbered.filter((i) => i.severity === 'HIGH_RISK').length,
      predictions: numbered.filter((i) => i.is_prediction).length,
    },
    warnings: [],
    success: true,
  };
}

export function runModelEvaluation(
  rows: StandardRow[],
  anomalyResult: AnomalyResult,
  forecastResult: ForecastResult,
): ModelEvaluationReport {
  const forecastEvaluations: ForecastEvaluation[] = [];

  for (const fs of forecastResult.productForecasts) {
    if (!fs.sufficient_data || fs.history.length < 4) {
      forecastEvaluations.push({
        product_name: fs.product_name,
        quantity_unit: fs.quantity_unit,
        model_name: fs.model_used,
        sufficient_data: false,
        note: fs.message || 'Insufficient data for evaluation.',
        n_training: fs.history.length,
        n_test: 0,
        evaluation_start: '',
        evaluation_end: '',
        mae: null,
        rmse: null,
        mape: null,
        baseline_mae: null,
        baseline_rmse: null,
        beat_baseline: false,
      });
      continue;
    }

    const nTest = Math.max(1, Math.floor(fs.history.length * 0.25));
    const nTrain = fs.history.length - nTest;
    const train = fs.history.slice(0, nTrain).map((p) => p.unit_price_inr);
    const test = fs.history.slice(nTrain).map((p) => p.unit_price_inr);

    const lastTrain = train[train.length - 1];
    const basePreds = Array(nTest).fill(lastTrain);
    const baseMae = test.reduce((acc, v, i) => acc + Math.abs(v - basePreds[i]), 0) / nTest;
    const baseRmse = Math.sqrt(test.reduce((acc, v, i) => acc + (v - basePreds[i]) ** 2, 0) / nTest);

    const { modelName, valPreds, valRmse } = selectBestForecastModel(train, test);
    const modelMae = test.reduce((acc, v, i) => acc + Math.abs(v - valPreds[i]), 0) / nTest;
    const hasZero = test.some((v) => v === 0);
    const mape = hasZero
      ? null
      : Number(
          ((test.reduce((acc, v, i) => acc + Math.abs((v - valPreds[i]) / v), 0) / nTest) * 100).toFixed(4),
        );

    forecastEvaluations.push({
      product_name: fs.product_name,
      quantity_unit: fs.quantity_unit,
      model_name: modelName,
      sufficient_data: true,
      note: '',
      n_training: nTrain,
      n_test: nTest,
      evaluation_start: fs.history[nTrain].date,
      evaluation_end: fs.history[fs.history.length - 1].date,
      mae: Number(modelMae.toFixed(4)),
      rmse: Number(valRmse.toFixed(4)),
      mape,
      baseline_mae: Number(baseMae.toFixed(4)),
      baseline_rmse: Number(baseRmse.toFixed(4)),
      beat_baseline: valRmse < baseRmse,
    });
  }

  const validEvals = forecastEvaluations.filter((e) => e.sufficient_data);
  const nBeat = validEvals.filter((e) => e.beat_baseline).length;
  const rmses = validEvals.map((e) => e.rmse).filter((v): v is number => v !== null);
  const mapes = validEvals.map((e) => e.mape).filter((v): v is number => v !== null);

  return {
    anomalyEvaluation: {
      sufficient_labels: false,
      n_detected: anomalyResult.anomalies.length,
      n_samples: rows.length,
      evaluation_note: `No benchmark labels provided. Anomaly scores reported without precision/recall. ${anomalyResult.anomalies.length} observations flagged from ${rows.length} total.`,
      precision: null,
      recall: null,
      f1: null,
      false_positive_rate: null,
    },
    forecastEvaluations,
    summary: {
      anomaly_n_flagged: anomalyResult.anomalies.length,
      forecast_n_products: validEvals.length,
      forecast_beat_baseline_pct: validEvals.length ? Number(((nBeat / validEvals.length) * 100).toFixed(1)) : null,
      forecast_avg_rmse: rmses.length ? Number((rmses.reduce((a, b) => a + b, 0) / rmses.length).toFixed(4)) : null,
      forecast_avg_mape: mapes.length ? Number((mapes.reduce((a, b) => a + b, 0) / mapes.length).toFixed(4)) : null,
    },
    warnings: [],
    success: true,
  };
}
