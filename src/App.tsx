import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Download, PackageCheck, Upload } from 'lucide-react';
import { AiAssistant } from './components/AiAssistant';
import {
  TabAuditLog,
  TabBrandsCategories,
  TabColumnMapping,
  TabDataExplorer,
  TabDataQuality,
  TabInsights,
  TabOverview,
  TabProducts,
  TabShrinkflation,
  TabStores,
} from './components/Part1Tabs';
import {
  TabBrandIntelligence,
  TabCategoryInflation,
  TabConsumerImpact,
  TabDownloadReports,
  TabEvidenceExplorer,
  TabExplainableInsights,
  TabProductIntelligence,
  TabStoreBenchmarking,
  TabTrendAnalysis,
} from './components/Part3Tabs';
import {
  TabP4AIInsights,
  TabP4Alerts,
  TabP4Anomaly,
  TabP4Forecasting,
  TabP4ModelEvaluation,
} from './components/Part4Tabs';
import {
  SAMPLE_DATASETS,
  Sidebar,
  type SampleDatasetOption,
  type SessionHistoryItem,
} from './components/Sidebar';
import { runPipeline } from './engine/pipeline';
import {
  DEFAULT_DETECTION_CONFIG,
  type DetectionConfig,
  type PipelineResult,
} from './engine/types';

interface SourceInput {
  filename: string;
  file?: File;
  csvText?: string;
}

type GroupId = 'overview' | 'products' | 'brands_stores' | 'impact_forecasts' | 'alerts_exports';

interface SubTabDef {
  id: string;
  label: string;
  group: GroupId;
}

const GROUPS: Array<{ id: GroupId; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'products', label: 'Products' },
  { id: 'brands_stores', label: 'Brands & Stores' },
  { id: 'impact_forecasts', label: 'Impact & Forecasts' },
  { id: 'alerts_exports', label: 'Alerts & Exports' },
];

const HISTORY_KEY = 'packtruth_session_history_v1';
const HERO_IMAGE = '/src/assets/images/grocery_pack_studio_1796440518094.jpg';

export default function App() {
  const [config, setConfig] = useState<DetectionConfig>(DEFAULT_DETECTION_CONFIG);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [source, setSource] = useState<SourceInput | null>(null);
  const [result, setResult] = useState<PipelineResult | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [activeGroup, setActiveGroup] = useState<GroupId>('overview');
  const [activeTabId, setActiveTabId] = useState('overview');
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [history, setHistory] = useState<SessionHistoryItem[]>(() => {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      return raw ? (JSON.parse(raw) as SessionHistoryItem[]) : [];
    } catch {
      return [];
    }
  });

  const runSeqRef = useRef(0);
  const headerUploadRef = useRef<HTMLInputElement | null>(null);

  const executePipeline = useCallback(
    async (src: SourceInput, cfg: DetectionConfig, recordHistory: boolean) => {
      const seq = ++runSeqRef.current;
      setIsProcessing(true);
      try {
        await new Promise((r) => setTimeout(r, 16));
        const res = await runPipeline({
          file: src.file,
          csvText: src.csvText,
          filename: src.filename,
          detectionConfig: cfg,
          runPart3Analytics: true,
          runPart4Analytics: true,
        });
        if (seq !== runSeqRef.current) return;
        setResult(res);
        if (res.success && recordHistory) {
          setHistory((prev) => {
            const next: SessionHistoryItem[] = [
              {
                sessionId: res.sessionId,
                filename: res.filename,
                rows: res.analysisRows.length,
                shrinkflationCases: res.dashboardMetrics.shrinkflationCases,
                qualityScore: res.profilingResult.qualityScore,
                timestamp: new Date().toISOString(),
              },
              ...prev.filter((h) => h.filename !== res.filename),
            ].slice(0, 8);
            try {
              localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
            } catch {
              // ignore storage quota errors
            }
            return next;
          });
        }
      } finally {
        if (seq === runSeqRef.current) {
          setIsProcessing(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (!source) return;
    const timer = setTimeout(() => {
      void executePipeline(source, config, false);
    }, 150);
    return () => clearTimeout(timer);
  }, [config, source, executePipeline]);

  const handleUploadFile = useCallback(
    (file: File) => {
      const next: SourceInput = { filename: file.name, file };
      setSource(next);
      setActiveGroup('overview');
      setActiveTabId('overview');
      void executePipeline(next, config, true);
    },
    [config, executePipeline],
  );

  const handleLoadSample = useCallback(
    async (sample: SampleDatasetOption) => {
      setIsProcessing(true);
      try {
        const resp = await fetch(sample.url);
        if (!resp.ok) throw new Error(`Could not load sample file (${resp.status})`);
        const csvText = await resp.text();
        const next: SourceInput = { filename: sample.filename, csvText };
        setSource(next);
        setActiveGroup('overview');
        setActiveTabId('overview');
        await executePipeline(next, config, true);
      } catch (err) {
        setIsProcessing(false);
        setResult({
          success: false,
          sessionId: 'ERR',
          filename: sample.filename,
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
          errors: [err instanceof Error ? err.message : String(err)],
          warnings: [],
        });
      }
    },
    [config, executePipeline],
  );

  const allSubTabs = useMemo<SubTabDef[]>(() => {
    if (!result || !result.success) return [];
    const p3 = result.part3;
    const p4 = result.part4;

    const list: SubTabDef[] = [
      // Overview
      { id: 'overview', label: 'Summary', group: 'overview' },
      { id: 'insights', label: 'Key Takeaways', group: 'overview' },
      { id: 'shrinkflation', label: 'Shrinkflation Timeline', group: 'overview' },
      { id: 'quality', label: 'Data Health', group: 'overview' },
      // Products
      { id: 'products', label: 'Product Tracker', group: 'products' },
    ];

    if (p3?.productTimelines.length) {
      list.push({ id: 'p3_products', label: 'Product Deep-Dive', group: 'products' });
    }
    if (result.analysisRows.length) {
      list.push({ id: 'p3_evidence', label: 'Before & After Log', group: 'products' });
    }

    // Brands & Stores
    list.push({ id: 'brands', label: 'Brands & Categories', group: 'brands_stores' });
    if (p3?.brandIntel.length) {
      list.push({ id: 'p3_brands', label: 'Brand Scorecard', group: 'brands_stores' });
    }
    if (p3?.categoryIntel.length) {
      list.push({ id: 'p3_categories', label: 'Category Inflation', group: 'brands_stores' });
    }
    list.push({ id: 'stores', label: 'Store Averages', group: 'brands_stores' });
    if (p3) {
      list.push({ id: 'p3_stores', label: 'Cheapest Store Finder', group: 'brands_stores' });
    }

    // Impact & Forecasts
    if (p3?.consumerImpact.length) {
      list.push({ id: 'p3_impact', label: 'Wallet Impact', group: 'impact_forecasts' });
    }
    if (p3?.monthlyTrends.length) {
      list.push({ id: 'p3_trends', label: 'Trends Over Time', group: 'impact_forecasts' });
    }
    if (p4?.success && p4.forecast.success) {
      list.push({ id: 'p4_forecast', label: 'Price Forecasts', group: 'impact_forecasts' });
    }
    if (p3?.advancedInsights.length) {
      list.push({ id: 'p3_insights', label: 'Detailed Proof', group: 'impact_forecasts' });
    }

    // Alerts & Exports
    if (p4?.success && p4.alerts.success) {
      list.push({ id: 'p4_alerts', label: 'Early Warnings', group: 'alerts_exports' });
    }
    if (p4?.success && p4.anomaly.success) {
      list.push({ id: 'p4_anomaly', label: 'Unusual Spikes', group: 'alerts_exports' });
    }
    if (p4?.success && p4.aiInsights.success) {
      list.push({ id: 'p4_ai', label: 'Smart Summary', group: 'alerts_exports' });
    }
    if (p4?.success && p4.evaluation.success) {
      list.push({ id: 'p4_eval', label: 'Forecast Accuracy', group: 'alerts_exports' });
    }
    list.push(
      { id: 'reports', label: 'Download Reports', group: 'alerts_exports' },
      { id: 'explorer', label: 'Browse Raw Data', group: 'alerts_exports' },
      { id: 'mapping', label: 'Matched Columns', group: 'alerts_exports' },
      { id: 'audit', label: 'Cleaning Log', group: 'alerts_exports' },
    );

    return list;
  }, [result]);

  const groupTabs = useMemo(
    () => allSubTabs.filter((t) => t.group === activeGroup),
    [allSubTabs, activeGroup],
  );

  const effectiveTabId = groupTabs.some((t) => t.id === activeTabId)
    ? activeTabId
    : groupTabs[0]?.id ?? 'overview';

  const handleSelectGroup = (g: GroupId) => {
    setActiveGroup(g);
    const first = allSubTabs.find((t) => t.group === g);
    if (first) setActiveTabId(first.id);
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-slate-900">
      {/* Clean 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-6 py-3.5">
          {/* Zone 1: Single wordmark */}
          <button
            type="button"
            onClick={() => {
              setSource(null);
              setResult(null);
            }}
            className="shrink-0 whitespace-nowrap text-lg font-extrabold tracking-tight text-[#14282E]"
          >
            PackTruth
          </button>

          {/* Zone 2: Clean single-line navigation links */}
          {result && result.success ? (
            <nav className="hidden items-center gap-6 md:flex">
              {GROUPS.map((g) => {
                const hasTabs = allSubTabs.some((t) => t.group === g.id);
                if (!hasTabs) return null;
                const active = activeGroup === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => handleSelectGroup(g.id)}
                    className={`shrink-0 whitespace-nowrap border-b-2 py-1 text-sm font-medium transition ${
                      active
                        ? 'border-[#14282E] text-[#14282E]'
                        : 'border-transparent text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    {g.label}
                  </button>
                );
              })}
            </nav>
          ) : (
            <nav className="hidden items-center gap-6 md:flex">
              <a
                href="#how-it-works"
                className="shrink-0 whitespace-nowrap text-sm font-medium text-slate-600 hover:text-slate-900"
              >
                How It Works
              </a>
              <a
                href="#sample-datasets"
                className="shrink-0 whitespace-nowrap text-sm font-medium text-slate-600 hover:text-slate-900"
              >
                Sample Data
              </a>
              <a
                href="#supported-files"
                className="shrink-0 whitespace-nowrap text-sm font-medium text-slate-600 hover:text-slate-900"
              >
                Supported Formats
              </a>
            </nav>
          )}

          {/* Zone 3: Single primary action */}
          <div className="shrink-0">
            <input
              ref={headerUploadRef}
              type="file"
              accept=".csv,.tsv,.xlsx,.xls,.json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleUploadFile(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => headerUploadRef.current?.click()}
              className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-[#14282E] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#1e3a42] disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              {result ? 'Upload New File' : 'Upload File'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      {!result && !isProcessing ? (
        <main className="mx-auto max-w-[1200px] space-y-12 px-6 py-10">
          {/* Realistic 2-column Hero */}
          <section className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
            <div className="flex flex-col justify-between space-y-6 lg:col-span-7">
              <div className="space-y-4">
                <h1 className="max-w-xl text-balance text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
                  See when everyday products shrink in size or quietly cost more.
                </h1>
                <p className="max-w-xl text-base leading-relaxed text-slate-600">
                  Drop in any grocery or retail price sheet. PackTruth automatically matches your columns, compares
                  cost per 100g or 100ml, and highlights hidden inflation in plain English.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleLoadSample(SAMPLE_DATASETS[0])}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#14282E] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1e3a42]"
                  >
                    Try Sample Grocery Data
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => headerUploadRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 transition hover:bg-slate-50"
                  >
                    <Upload className="h-4 w-4" />
                    Upload Your Spreadsheet
                  </button>
                </div>
              </div>

              {/* Concrete visual example so anyone immediately understands */}
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="text-xs font-semibold text-slate-500">Example of what PackTruth catches</div>
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3 text-sm">
                    <div>
                      <div className="font-semibold text-slate-900 tabular-nums">500g pack · ₹100</div>
                      <div className="text-xs text-slate-500 tabular-nums">₹20.00 per 100g</div>
                    </div>
                    <ArrowRight className="h-4 w-4 text-slate-400" />
                    <div>
                      <div className="font-semibold text-[#DC2626] tabular-nums">425g pack · ₹100</div>
                      <div className="text-xs text-[#DC2626] tabular-nums">₹23.53 per 100g</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold text-[#DC2626] tabular-nums">+17.6% hidden hike</div>
                    <div className="text-xs text-slate-500">Same sticker price, 15% less product</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Realistic Grocery Packaging Visual */}
            <div className="lg:col-span-5">
              {!heroImgFailed ? (
                <img
                  src={HERO_IMAGE}
                  alt="Everyday packaged groceries including cereal box, flour bag, biscuits, and cooking oil"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="h-full min-h-[280px] w-full rounded-2xl border border-slate-200 object-cover"
                />
              ) : (
                <div className="flex h-full min-h-[280px] flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-6 text-center">
                  <PackageCheck className="mb-3 h-10 w-10 text-[#14282E]" />
                  <div className="text-base font-bold text-slate-900">PackTruth Price &amp; Size Inspector</div>
                  <p className="mt-1 text-xs text-slate-500">Compare true unit prices across weights and volumes</p>
                </div>
              )}
            </div>
          </section>

          {/* How It Works */}
          <section id="how-it-works" className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-8 md:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="text-xs font-semibold text-slate-400">01. Upload or Pick Sample</div>
              <div className="mt-1 text-base font-bold text-slate-900">No Column Renaming</div>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                Upload CSV, Excel, or JSON files as they are. We recognize headers like Price, MRP, Pack Size, and
                Date automatically.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="text-xs font-semibold text-slate-400">02. Automatic Cleanup</div>
              <div className="mt-1 text-base font-bold text-slate-900">Fair Unit Comparison</div>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                Kilograms convert to grams, litres to millilitres, and currency symbols are cleaned without touching your
                original file.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="text-xs font-semibold text-slate-400">03. Clear Answers</div>
              <div className="mt-1 text-base font-bold text-slate-900">Actionable Insights</div>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                Spot shrinking packs, compare stores fairly, measure extra wallet cost, and forecast upcoming price
                trends.
              </p>
            </div>
          </section>

          {/* Sample Datasets */}
          <section id="sample-datasets" className="space-y-4 border-t border-slate-200 pt-8">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Try a Built-In Dataset</h2>
              <p className="text-sm text-slate-600">Click any dataset below to explore the full dashboard right away.</p>
            </div>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {SAMPLE_DATASETS.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 transition hover:border-[#14282E]"
                >
                  <button
                    type="button"
                    onClick={() => void handleLoadSample(s)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="text-sm font-bold text-slate-900">{s.label}</div>
                    <div className="mt-0.5 text-xs text-slate-500">{s.description}</div>
                    <div className="mt-1 text-[11px] font-semibold text-[#14282E] tabular-nums">
                      {s.rowsHint} · {s.filename}
                    </div>
                  </button>
                  <a
                    href={s.url}
                    download={s.filename}
                    title={`Download ${s.filename}`}
                    className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-[#14282E] hover:bg-white hover:text-slate-900"
                  >
                    <Download className="h-3.5 w-3.5" />
                    CSV
                  </a>
                </div>
              ))}
            </div>
          </section>

          {/* Supported Formats */}
          <section id="supported-files" className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-bold text-slate-900">Preparing Your Own Spreadsheet</h2>
            <div className="mt-3 grid grid-cols-1 gap-4 text-xs text-slate-600 md:grid-cols-2">
              <div>
                <div className="mb-1 font-semibold text-slate-800">Accepted File Types</div>
                <p>CSV (UTF-8, semicolon, or tab-separated), Excel (.xlsx / .xls), and JSON record lists.</p>
              </div>
              <div>
                <div className="mb-1 font-semibold text-slate-800">Helpful Columns</div>
                <p>Product name, observation date, pack quantity &amp; unit (e.g. 500g), and selling price or MRP.</p>
              </div>
            </div>
          </section>
        </main>
      ) : (
        <div className="mx-auto flex max-w-[1440px] flex-col lg:flex-row">
          <Sidebar
            activeFilename={source?.filename ?? ''}
            config={config}
            onConfigChange={setConfig}
            dateFrom={dateFrom}
            dateTo={dateTo}
            onDateFromChange={setDateFrom}
            onDateToChange={setDateTo}
            onUploadFile={handleUploadFile}
            onLoadSample={handleLoadSample}
            isProcessing={isProcessing}
            history={history}
          />

          <main className="min-w-0 flex-1 p-6 lg:p-8">
            {isProcessing && (
              <div className="mb-6 flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-800">
                <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-[#14282E] border-t-transparent" />
                Analyzing prices, pack sizes, and trends…
              </div>
            )}

            {result && !result.success && (
              <div className="space-y-3">
                {result.errors.map((err, i) => (
                  <div key={i} className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
                    {err}
                  </div>
                ))}
                <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
                  Please verify your file format (CSV, Excel, or JSON) and try uploading again.
                </div>
              </div>
            )}

            {result && result.success && (
              <div className="space-y-6">
                {result.warnings.length > 0 && (
                  <details className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-900">
                    <summary className="cursor-pointer font-semibold">
                      Helpful notes about your file ({result.warnings.length})
                    </summary>
                    <ul className="mt-2 list-disc space-y-1 pl-5">
                      {result.warnings.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </details>
                )}

                {/* Mobile section switcher */}
                <div className="flex flex-wrap gap-1.5 md:hidden">
                  {GROUPS.map((g) => {
                    const hasTabs = allSubTabs.some((t) => t.group === g.id);
                    if (!hasTabs) return null;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => handleSelectGroup(g.id)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                          activeGroup === g.id
                            ? 'bg-[#14282E] text-white'
                            : 'border border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        {g.label}
                      </button>
                    );
                  })}
                </div>

                {/* Focused Sub-Tabs within active pillar */}
                {groupTabs.length > 1 && (
                  <div className="inline-flex flex-wrap gap-1 rounded-lg bg-slate-200/70 p-1">
                    {groupTabs.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setActiveTabId(t.id)}
                        className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition ${
                          effectiveTabId === t.id
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                )}

                {/* Active Tab Content */}
                <div>
                  {effectiveTabId === 'overview' && (
                    <TabOverview result={result} dateFrom={dateFrom} dateTo={dateTo} />
                  )}
                  {effectiveTabId === 'quality' && <TabDataQuality result={result} />}
                  {effectiveTabId === 'insights' && <TabInsights result={result} />}
                  {effectiveTabId === 'shrinkflation' && (
                    <TabShrinkflation result={result} dateFrom={dateFrom} dateTo={dateTo} />
                  )}
                  {effectiveTabId === 'products' && (
                    <TabProducts result={result} dateFrom={dateFrom} dateTo={dateTo} />
                  )}
                  {effectiveTabId === 'brands' && <TabBrandsCategories result={result} />}
                  {effectiveTabId === 'stores' && <TabStores result={result} />}
                  {effectiveTabId === 'explorer' && <TabDataExplorer result={result} />}
                  {effectiveTabId === 'mapping' && <TabColumnMapping result={result} />}
                  {effectiveTabId === 'audit' && <TabAuditLog result={result} />}

                  {effectiveTabId === 'p3_products' && result.part3 && (
                    <TabProductIntelligence
                      result={result}
                      p3={result.part3}
                      dateFrom={dateFrom}
                      dateTo={dateTo}
                    />
                  )}
                  {effectiveTabId === 'p3_brands' && result.part3 && (
                    <TabBrandIntelligence p3={result.part3} />
                  )}
                  {effectiveTabId === 'p3_categories' && result.part3 && (
                    <TabCategoryInflation p3={result.part3} />
                  )}
                  {effectiveTabId === 'p3_stores' && result.part3 && (
                    <TabStoreBenchmarking p3={result.part3} result={result} />
                  )}
                  {effectiveTabId === 'p3_impact' && result.part3 && (
                    <TabConsumerImpact p3={result.part3} />
                  )}
                  {effectiveTabId === 'p3_trends' && result.part3 && (
                    <TabTrendAnalysis p3={result.part3} dateFrom={dateFrom} dateTo={dateTo} />
                  )}
                  {effectiveTabId === 'p3_evidence' && (
                    <TabEvidenceExplorer result={result} dateFrom={dateFrom} dateTo={dateTo} />
                  )}
                  {effectiveTabId === 'p3_insights' && result.part3 && (
                    <TabExplainableInsights p3={result.part3} />
                  )}
                  {effectiveTabId === 'reports' && (
                    <TabDownloadReports result={result} p3={result.part3} />
                  )}

                  {effectiveTabId === 'p4_anomaly' && result.part4 && (
                    <TabP4Anomaly p4={result.part4} />
                  )}
                  {effectiveTabId === 'p4_forecast' && result.part4 && (
                    <TabP4Forecasting p4={result.part4} />
                  )}
                  {effectiveTabId === 'p4_alerts' && result.part4 && (
                    <TabP4Alerts p4={result.part4} />
                  )}
                  {effectiveTabId === 'p4_ai' && result.part4 && (
                    <TabP4AIInsights p4={result.part4} />
                  )}
                  {effectiveTabId === 'p4_eval' && result.part4 && (
                    <TabP4ModelEvaluation p4={result.part4} />
                  )}
                </div>
              </div>
            )}
          </main>
        </div>
      )}

      <AiAssistant result={result} />
    </div>
  );
}
