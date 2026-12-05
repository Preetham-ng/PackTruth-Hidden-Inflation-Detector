export enum EventCategory {
  SHRINKFLATION_PRICE_UNCHANGED = 'SHRINKFLATION_PRICE_UNCHANGED',
  SHRINKFLATION_AND_PRICE_INCREASE = 'SHRINKFLATION_AND_PRICE_INCREASE',
  PRICE_INCREASE_ONLY = 'PRICE_INCREASE_ONLY',
  PACKAGE_REDUCTION_NO_UNIT_INCREASE = 'PACKAGE_REDUCTION_NO_UNIT_INCREASE',
  QUANTITY_INCREASE = 'QUANTITY_INCREASE',
  PRICE_DECREASE = 'PRICE_DECREASE',
  NO_MATERIAL_CHANGE = 'NO_MATERIAL_CHANGE',
  INSUFFICIENT_DATA = 'INSUFFICIENT_DATA',
  REQUIRES_REVIEW = 'REQUIRES_REVIEW',
}

export type AlertSeverity = 'HIGH_RISK' | 'WARNING' | 'REQUIRES_VERIFICATION' | 'INFORMATIONAL';

export type RawRow = Record<string, unknown>;

export interface StandardRow {
  product_id?: string | null;
  product_name: string | null;
  brand_name: string | null;
  category?: string | null;
  subcategory?: string | null;
  store_id?: string | null;
  store_name?: string | null;
  store_type?: string | null;
  city?: string | null;
  observation_date: string | null; // ISO YYYY-MM-DD
  net_quantity: number | null;
  quantity_unit?: string | null;
  mrp_inr?: number | null;
  displayed_price_inr?: number | null;
  selling_price_inr?: number | null;
  promotion_flag?: boolean;
  // Unit price & change fields
  dimension?: 'weight' | 'volume' | 'count' | null;
  unit_price_inr?: number | null;
  unit_price_basis?: string | null;
  prev_net_quantity?: number | null;
  prev_unit_price_inr?: number | null;
  prev_price_inr?: number | null;
  quantity_change_pct?: number | null;
  displayed_price_change_pct?: number | null;
  unit_price_change_pct?: number | null;
  // Detection fields
  event_category?: EventCategory;
  is_shrinkflation?: boolean;
  detection_note?: string;
  [key: string]: unknown;
}

export interface DetectionConfig {
  qtyDecreaseThresholdPct: number;
  priceChangeTolerancePct: number;
  unitPriceIncreaseMinPct: number;
}

export const DEFAULT_DETECTION_CONFIG: DetectionConfig = {
  qtyDecreaseThresholdPct: 1.0,
  priceChangeTolerancePct: 2.0,
  unitPriceIncreaseMinPct: 2.0,
};

export interface ColumnMappingResult {
  mapping: Record<string, string>; // schema_field -> original_col
  unmappedSchema: string[];
  unmappedInput: string[];
  confidence: Record<string, number>;
  warnings: string[];
  missingRequired: string[];
}

export interface ProfilingResult {
  totalRows: number;
  totalCols: number;
  uniqueProducts: number;
  uniqueBrands: number;
  uniqueCategories: number;
  uniqueStores: number;
  uniqueCities: number;
  dateRangeStart: string | null;
  dateRangeEnd: string | null;
  missingCounts: Record<string, number>;
  missingPct: Record<string, number>;
  duplicateRows: number;
  invalidPrices: number;
  invalidQuantities: number;
  impossibleValues: string[];
  detectedDtypes: Record<string, string>;
  currencyDetected: string;
  quantityUnitsFound: string[];
  usableColumns: string[];
  missingRequiredFields: string[];
  qualityScore: number;
  qualityDeductions: string[];
}

export interface TransformRecord {
  column: string;
  operation: string;
  rowsAffected: number;
  beforeExample?: string | null;
  afterExample?: string | null;
  note: string;
}

export interface DashboardMetrics {
  totalProducts: number;
  totalBrands: number;
  totalStores: number;
  totalObservations: number;
  shrinkflationCases: number;
  priceIncreaseCases: number;
  avgUnitPriceInflationPct: number | null;
  highestImpactProduct: string | null;
  highestImpactProductUpChange: number | null;
  dateRangeStart: string | null;
  dateRangeEnd: string | null;
}

export interface ProductSummaryRow {
  product_name: string;
  brand_name: string | null;
  category: string | null;
  quantity_unit: string | null;
  observations: number;
  shrinkflation_events: number;
  price_increase_events: number;
  has_shrinkflation: boolean;
  first_date: string | null;
  last_date: string | null;
  first_qty: number | null;
  last_qty: number | null;
  qty_change_overall_pct: number | null;
  first_unit_price: number | null;
  last_unit_price: number | null;
  unit_price_change_overall_pct: number | null;
  avg_unit_price_change_pct: number | null;
}

export interface BrandAnalyticsRow {
  brand_name: string;
  n_products: number;
  n_observations: number;
  shrinkflation_events: number;
  price_increase_events: number;
  avg_unit_price_change_pct: number | null;
  avg_qty_change_pct: number | null;
}

export interface CategoryAnalyticsRow {
  category: string;
  n_products: number;
  n_brands: number;
  n_observations: number;
  shrinkflation_events: number;
  price_increase_events: number;
  avg_unit_price_change_pct: number | null;
  avg_qty_change_pct: number | null;
}

export interface StoreAnalyticsRow {
  store_name: string;
  city: string | null;
  n_products: number;
  n_observations: number;
  avg_price: number | null;
  avg_unit_price: number | null;
  shrinkflation_events: number;
}

// ── Part 3 Types ──────────────────────────────────────────────────────────────

export interface ProductTimelineRow {
  product_name: string;
  brand_name: string | null;
  category: string | null;
  quantity_unit: string | null;
  n_observations: number;
  n_transitions: number;
  n_shrinkflation: number;
  n_price_increase: number;
  first_date: string | null;
  last_date: string | null;
  initial_qty: number | null;
  latest_qty: number | null;
  net_qty_change_pct: number | null;
  initial_price: number | null;
  latest_price: number | null;
  net_price_change_pct: number | null;
  initial_unit_price: number | null;
  latest_unit_price: number | null;
  net_unit_price_change_pct: number | null;
  unit_price_cv_pct: number | null;
  has_shrinkflation: boolean;
}

export interface BrandIntelRow {
  brand_name: string;
  n_products: number;
  n_comparable_periods: number;
  n_shrinkflation_events: number;
  n_price_increase_events: number;
  shrinkflation_rate_pct: number;
  median_up_change_pct: number | null;
  mean_up_change_pct: number | null;
  max_up_change_pct: number | null;
  min_qty_change_pct: number | null;
}

export interface CategoryIntelRow {
  category: string;
  n_products: number;
  n_brands: number;
  n_comparable_periods: number;
  n_shrinkflation_events: number;
  shrinkflation_rate_pct: number;
  median_up_change_pct: number | null;
  q25_up_change_pct: number | null;
  q75_up_change_pct: number | null;
  max_up_change_pct: number | null;
}

export interface StoreBenchmarkRow {
  product_name: string;
  quantity_unit: string;
  observation_month: string;
  n_stores_reporting: number;
  cheapest_store: string;
  cheapest_price: number;
  most_expensive_store: string;
  most_expensive_price: number;
  price_spread_inr: number | null;
  price_spread_pct: number | null;
  cheapest_unit_price_store: string | null;
  cheapest_unit_price: number | null;
  most_expensive_unit_price_store: string | null;
  most_expensive_unit_price: number | null;
  unit_price_spread_pct: number | null;
  sufficient_comparison: boolean;
}

export interface StoreSummaryRow {
  store_name: string;
  n_products: number;
  n_observations: number;
  avg_price: number | null;
  avg_unit_price: number | null;
  times_cheapest: number;
  times_most_expensive: number;
}

export interface ConsumerImpactRow {
  product_name: string;
  brand_name: string | null;
  category: string | null;
  store_name: string | null;
  observation_date: string | null;
  quantity_unit: string | null;
  old_qty: number | null;
  new_qty: number | null;
  old_price: number | null;
  new_price: number | null;
  old_unit_price: number | null;
  new_unit_price: number | null;
  equivalent_old_qty_cost: number | null;
  additional_cost_inr: number | null;
  additional_cost_pct: number | null;
  impact_type: string;
  sufficient_data: boolean;
}

export interface ImpactSummaryRow {
  impact_type: string;
  n_events: number;
  avg_additional_cost_inr: number | null;
  avg_additional_cost_pct: number | null;
  total_theoretical_extra_inr: number | null;
}

export interface TrendRow {
  period: string;
  observation_date: string;
  n_observations: number;
  n_products: number;
  n_brands: number;
  n_shrinkflation_events: number;
  n_price_increase_events: number;
  avg_up_change_pct: number | null;
  median_up_change_pct: number | null;
  avg_price_change_pct: number | null;
  n_promotions: number;
  is_gap: boolean;
  notes: string;
}

export interface AdvancedInsight {
  category: string;
  severity: 'ALERT' | 'WARNING' | 'INFO';
  title: string;
  text: string;
  evidence: Record<string, unknown>;
  comparison_period: string;
  n_observations: number;
  sufficient_data: boolean;
}

export interface Part3Result {
  productTimelines: ProductTimelineRow[];
  brandIntel: BrandIntelRow[];
  categoryIntel: CategoryIntelRow[];
  storeBenchmark: StoreBenchmarkRow[];
  storeSummary: StoreSummaryRow[];
  consumerImpact: ConsumerImpactRow[];
  impactSummary: ImpactSummaryRow[];
  monthlyTrends: TrendRow[];
  quarterlyTrends: TrendRow[];
  advancedInsights: AdvancedInsight[];
  warnings: string[];
}

// ── Part 4 Types ──────────────────────────────────────────────────────────────

export interface AnomalyRow {
  product_name: string;
  brand_name: string;
  category: string;
  store_name: string;
  observation_date: string;
  quantity_unit: string;
  detection_method: 'Z_SCORE' | 'ISOLATION_FOREST' | 'STORE_DIVERGENCE';
  anomaly_feature: string;
  anomaly_score: number;
  observed_value: number;
  reference_value: number;
  pct_deviation: number | null;
  severity: AlertSeverity;
  anomaly_reason: string;
  is_shrinkflation: false; // Critical rule: Anomaly != shrinkflation
}

export interface AnomalyResult {
  anomalies: AnomalyRow[];
  modelMetadata: Record<string, unknown>;
  warnings: string[];
  success: boolean;
}

export interface ForecastPoint {
  date: string;
  unit_price_inr: number;
  lower_ci?: number;
  upper_ci?: number;
  type: 'historical' | 'forecast';
  label?: string;
}

export interface ForecastSeries {
  product_name: string;
  quantity_unit: string;
  sufficient_data: boolean;
  message: string;
  n_training: number;
  n_validation: number;
  model_used: string;
  model_rmse: number | null;
  baseline_rmse: number | null;
  beat_baseline: boolean;
  model_mae: number | null;
  history: ForecastPoint[];
  forecast: ForecastPoint[];
}

export interface ForecastResult {
  productForecasts: ForecastSeries[];
  categoryForecasts: Record<string, ForecastSeries>;
  modelMetadata: Record<string, unknown>;
  warnings: string[];
  errors: string[];
  success: boolean;
}

export interface AlertItem {
  alert_id: string;
  product_name: string;
  brand_name: string;
  category: string;
  store_name: string;
  observation_date: string;
  alert_type: string;
  severity: AlertSeverity;
  source: 'HISTORICAL' | 'ANOMALY' | 'FORECAST';
  is_prediction: boolean;
  supporting_value: number | null;
  reference_value: number | null;
  pct_change: number | null;
  explanation: string;
  recommended_action: string;
}

export interface AlertResult {
  alerts: AlertItem[];
  summary: {
    total: number;
    historical: number;
    anomaly: number;
    forecast: number;
    high_risk: number;
    warning: number;
    requires_verification: number;
    informational: number;
  };
  warnings: string[];
  success: boolean;
}

export interface AIInsight {
  insight_id: string;
  category: 'ANOMALY' | 'FORECAST' | 'ALERT' | 'PATTERN';
  product_name: string;
  brand_name: string;
  severity: AlertSeverity;
  headline: string;
  explanation: string;
  evidence: Record<string, unknown>[];
  is_prediction: boolean;
  sufficient_data: boolean;
  source_module: string;
}

export interface AIInsightResult {
  insights: AIInsight[];
  summary: {
    total: number;
    high_risk: number;
    predictions: number;
  };
  warnings: string[];
  success: boolean;
}

export interface ForecastEvaluation {
  product_name: string;
  quantity_unit: string;
  model_name: string;
  sufficient_data: boolean;
  note: string;
  n_training: number;
  n_test: number;
  evaluation_start: string;
  evaluation_end: string;
  mae: number | null;
  rmse: number | null;
  mape: number | null;
  baseline_mae: number | null;
  baseline_rmse: number | null;
  beat_baseline: boolean;
}

export interface ModelEvaluationReport {
  anomalyEvaluation: {
    sufficient_labels: boolean;
    n_detected: number;
    n_samples: number;
    evaluation_note: string;
    precision: number | null;
    recall: number | null;
    f1: number | null;
    false_positive_rate: number | null;
  };
  forecastEvaluations: ForecastEvaluation[];
  summary: {
    anomaly_n_flagged: number;
    forecast_n_products: number;
    forecast_beat_baseline_pct: number | null;
    forecast_avg_rmse: number | null;
    forecast_avg_mape: number | null;
  };
  warnings: string[];
  success: boolean;
}

export interface Part4Result {
  anomaly: AnomalyResult;
  forecast: ForecastResult;
  alerts: AlertResult;
  aiInsights: AIInsightResult;
  evaluation: ModelEvaluationReport;
  success: boolean;
}

export interface PipelineResult {
  success: boolean;
  sessionId: string;
  filename: string;
  rawRows: RawRow[];
  rawColumns: string[];
  mappingResult: ColumnMappingResult;
  profilingResult: ProfilingResult;
  cleanedRows: StandardRow[];
  auditLog: TransformRecord[];
  analysisRows: StandardRow[];
  productSummary: ProductSummaryRow[];
  dashboardMetrics: DashboardMetrics;
  brandAnalytics: BrandAnalyticsRow[];
  categoryAnalytics: CategoryAnalyticsRow[];
  storeAnalytics: StoreAnalyticsRow[];
  insights: string[];
  part3: Part3Result | null;
  part4: Part4Result | null;
  errors: string[];
  warnings: string[];
}
