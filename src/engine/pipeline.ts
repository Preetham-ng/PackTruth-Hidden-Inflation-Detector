import {
  computeBrandAnalytics,
  computeCategoryAnalytics,
  computeDashboardMetrics,
  computeStoreAnalytics,
  generateBasicInsights,
} from './analytics';
import { applyMapping, mapColumns } from './columnMapper';
import { cleanDataframe } from './dataCleaner';
import { profileDataset } from './dataProfiler';
import { parseCsvText, parseDatasetFile } from './fileParser';
import { runPart3 } from './part3Analytics';
import { generateAIInsights, runAlertEngine, runModelEvaluation } from './part4AlertsAndInsights';
import { runAnomalyDetection } from './part4Anomaly';
import { runForecasting } from './part4Forecast';
import { classifyEvents, summariseByProduct } from './shrinkflationDetector';
import {
  DEFAULT_DETECTION_CONFIG,
  type DetectionConfig,
  type PipelineResult,
  type RawRow,
} from './types';
import { calculateUnitPrices, detectChanges } from './unitPriceEngine';

export interface RunPipelineOptions {
  file?: File | Blob;
  csvText?: string;
  filename: string;
  detectionConfig?: DetectionConfig;
  manualOverrides?: Record<string, string>;
  runPart3Analytics?: boolean;
  runPart4Analytics?: boolean;
}

export async function runPipeline(options: RunPipelineOptions): Promise<PipelineResult> {
  const config = options.detectionConfig ?? DEFAULT_DETECTION_CONFIG;
  const sessionId = `SES-${Date.now().toString(36).toUpperCase()}`;
  const warnings: string[] = [];

  try {
    const parsed = options.csvText
      ? parseCsvText(options.csvText)
      : options.file
        ? await parseDatasetFile(options.file, options.filename)
        : null;

    if (!parsed) {
      throw new Error('No file or CSV input provided.');
    }

    warnings.push(...parsed.warnings);
    const rawRows: RawRow[] = parsed.rows;
    const rawColumns: string[] = parsed.columns;

    const mappingResult = mapColumns(rawRows, rawColumns, options.manualOverrides);
    warnings.push(...mappingResult.warnings);

    const standardisedRows = applyMapping(rawRows, mappingResult);
    const profilingResult = profileDataset(standardisedRows);

    if (mappingResult.missingRequired.length > 0) {
      warnings.push(`Missing recommended fields: ${mappingResult.missingRequired.join(', ')}. Analysis may be partial.`);
    }

    const { cleanedRows, auditLog } = cleanDataframe(standardisedRows);
    const withUnitPrices = calculateUnitPrices(cleanedRows);
    const withChanges = detectChanges(withUnitPrices);
    const analysisRows = classifyEvents(withChanges, config);
    const productSummary = summariseByProduct(analysisRows);

    const dashboardMetrics = computeDashboardMetrics(analysisRows);
    const brandAnalytics = computeBrandAnalytics(analysisRows);
    const categoryAnalytics = computeCategoryAnalytics(analysisRows);
    const storeAnalytics = computeStoreAnalytics(analysisRows);
    const insights = generateBasicInsights(analysisRows, dashboardMetrics, categoryAnalytics, storeAnalytics);

    const part3 = options.runPart3Analytics !== false ? runPart3(analysisRows) : null;
    if (part3?.warnings.length) warnings.push(...part3.warnings);

    let part4 = null;
    if (options.runPart4Analytics !== false) {
      const anomaly = runAnomalyDetection(analysisRows);
      const forecast = runForecasting(analysisRows, 3);
      const alerts = runAlertEngine(analysisRows, anomaly, forecast);
      const aiInsights = generateAIInsights(analysisRows, anomaly, forecast, alerts);
      const evaluation = runModelEvaluation(analysisRows, anomaly, forecast);
      part4 = {
        anomaly,
        forecast,
        alerts,
        aiInsights,
        evaluation,
        success: true,
      };
    }

    return {
      success: true,
      sessionId,
      filename: options.filename,
      rawRows,
      rawColumns,
      mappingResult,
      profilingResult,
      cleanedRows,
      auditLog,
      analysisRows,
      productSummary,
      dashboardMetrics,
      brandAnalytics,
      categoryAnalytics,
      storeAnalytics,
      insights,
      part3,
      part4,
      errors: [],
      warnings,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      sessionId,
      filename: options.filename,
      rawRows: [],
      rawColumns: [],
      mappingResult: {
        mapping: {},
        unmappedSchema: [],
        unmappedInput: [],
        confidence: {},
        warnings: [],
        missingRequired: [],
      },
      profilingResult: {
        totalRows: 0,
        totalCols: 0,
        uniqueProducts: 0,
        uniqueBrands: 0,
        uniqueCategories: 0,
        uniqueStores: 0,
        uniqueCities: 0,
        dateRangeStart: null,
        dateRangeEnd: null,
        missingCounts: {},
        missingPct: {},
        duplicateRows: 0,
        invalidPrices: 0,
        invalidQuantities: 0,
        impossibleValues: [],
        detectedDtypes: {},
        currencyDetected: 'INR',
        quantityUnitsFound: [],
        usableColumns: [],
        missingRequiredFields: [],
        qualityScore: 0,
        qualityDeductions: [],
      },
      cleanedRows: [],
      auditLog: [],
      analysisRows: [],
      productSummary: [],
      dashboardMetrics: {
        totalProducts: 0,
        totalBrands: 0,
        totalStores: 0,
        totalObservations: 0,
        shrinkflationCases: 0,
        priceIncreaseCases: 0,
        avgUnitPriceInflationPct: null,
        highestImpactProduct: null,
        highestImpactProductUpChange: null,
        dateRangeStart: null,
        dateRangeEnd: null,
      },
      brandAnalytics: [],
      categoryAnalytics: [],
      storeAnalytics: [],
      insights: [],
      part3: null,
      part4: null,
      errors: [message],
      warnings,
    };
  }
}

export function rowsToCsv(rows: Record<string, unknown>[], columns?: string[]): string {
  if (!rows.length) return '';
  const cols = columns ?? Object.keys(rows[0]);
  const esc = (v: unknown) => {
    if (v === null || v === undefined) return '';
    const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const header = cols.map(esc).join(',');
  const lines = rows.map((r) => cols.map((c) => esc(r[c])).join(','));
  return [header, ...lines].join('\n');
}

export function downloadCsv(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
