import { Calendar, Database, FileSpreadsheet, History, Sliders, Upload } from 'lucide-react';
import type { DetectionConfig } from '../engine/types';

export interface SampleDatasetOption {
  id: string;
  label: string;
  filename: string;
  url: string;
  rowsHint: string;
  description: string;
}

export const SAMPLE_DATASETS: SampleDatasetOption[] = [
  {
    id: 'test_clean',
    label: 'Grocery Basket Sample',
    filename: 'packtruth_test_dataset.csv',
    url: '/data/packtruth_test_dataset.csv',
    rowsHint: '720 price checks',
    description: 'Clean multi-store prices across staples, snacks, and dairy',
  },
  {
    id: 'test_messy',
    label: 'Messy Store Receipt File',
    filename: 'packtruth_test_messy.csv',
    url: '/data/packtruth_test_messy.csv',
    rowsHint: '293 price checks',
    description: 'Raw ₹ symbols, mixed units (gms/ML), and blank cells',
  },
  {
    id: 'mini_dataset',
    label: 'Quick Retail Snapshot',
    filename: 'dataset.csv',
    url: '/data/dataset.csv',
    rowsHint: '240 price checks',
    description: 'Compact snapshot comparing brands across city stores',
  },
  {
    id: 'master_v3',
    label: 'Full 2-Year History',
    filename: 'packtruth_master_analytics-v3.csv',
    url: '/data/packtruth_master_analytics-v3.csv',
    rowsHint: '7,680 price checks',
    description: 'Long-term dataset ideal for price forecasts and trends',
  },
];

export interface SessionHistoryItem {
  sessionId: string;
  filename: string;
  rows: number;
  shrinkflationCases: number;
  qualityScore: number;
  timestamp: string;
}

const PRESETS: Array<{ id: string; label: string; desc: string; config: DetectionConfig }> = [
  {
    id: 'relaxed',
    label: 'Relaxed',
    desc: 'Major changes only (≥3% pack drop)',
    config: { qtyDecreaseThresholdPct: 3.0, priceChangeTolerancePct: 3.0, unitPriceIncreaseMinPct: 3.0 },
  },
  {
    id: 'balanced',
    label: 'Balanced',
    desc: 'Recommended everyday setting',
    config: { qtyDecreaseThresholdPct: 1.0, priceChangeTolerancePct: 2.0, unitPriceIncreaseMinPct: 2.0 },
  },
  {
    id: 'strict',
    label: 'Strict',
    desc: 'Catches even tiny cuts (≥0.5%)',
    config: { qtyDecreaseThresholdPct: 0.5, priceChangeTolerancePct: 1.5, unitPriceIncreaseMinPct: 1.0 },
  },
];

interface SidebarProps {
  activeFilename: string;
  config: DetectionConfig;
  onConfigChange: (cfg: DetectionConfig) => void;
  dateFrom: string;
  dateTo: string;
  onDateFromChange: (val: string) => void;
  onDateToChange: (val: string) => void;
  onUploadFile: (file: File) => void;
  onLoadSample: (sample: SampleDatasetOption) => void;
  isProcessing: boolean;
  history: SessionHistoryItem[];
}

export function Sidebar({
  activeFilename,
  config,
  onConfigChange,
  dateFrom,
  dateTo,
  onDateFromChange,
  onDateToChange,
  onUploadFile,
  onLoadSample,
  isProcessing,
  history,
}: SidebarProps) {
  const invertedDates = Boolean(dateFrom && dateTo && dateFrom > dateTo);

  const activePreset =
    PRESETS.find(
      (p) =>
        p.config.qtyDecreaseThresholdPct === config.qtyDecreaseThresholdPct &&
        p.config.priceChangeTolerancePct === config.priceChangeTolerancePct &&
        p.config.unitPriceIncreaseMinPct === config.unitPriceIncreaseMinPct,
    )?.id ?? 'custom';

  return (
    <aside className="w-full shrink-0 border-b border-slate-200 bg-white p-5 lg:w-72 lg:border-r lg:border-b-0">
      {/* File Upload */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
          <Upload className="h-3.5 w-3.5 text-[#14282E]" />
          Dataset Source
        </div>
        <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-[#F6F7F9] px-3 py-4 text-center transition hover:border-slate-400 hover:bg-slate-100">
          <FileSpreadsheet className="mb-1.5 h-5 w-5 text-slate-500" />
          <span className="text-xs font-semibold text-slate-800">Upload CSV, Excel, or JSON</span>
          <span className="mt-0.5 text-[11px] text-slate-500">Auto-detects columns &amp; units</span>
          <input
            type="file"
            accept=".csv,.tsv,.xlsx,.xls,.json"
            disabled={isProcessing}
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadFile(f);
              e.target.value = '';
            }}
          />
        </label>

        {activeFilename && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-900">
            <div className="text-[11px] text-emerald-700">Currently viewing</div>
            <div className="truncate font-semibold">{activeFilename}</div>
          </div>
        )}
      </div>

      {/* Quick Switch Samples */}
      <div className="mt-5 space-y-2 border-t border-slate-100 pt-4">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
          <Database className="h-3.5 w-3.5 text-slate-500" />
          Sample Datasets
        </div>
        <div className="space-y-1.5">
          {SAMPLE_DATASETS.map((s) => {
            const active = activeFilename === s.filename;
            return (
              <button
                key={s.id}
                type="button"
                disabled={isProcessing}
                onClick={() => onLoadSample(s)}
                className={`w-full rounded-lg border px-3 py-2 text-left text-xs transition ${
                  active
                    ? 'border-[#14282E] bg-[#14282E] text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                } disabled:opacity-50`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold">{s.label}</span>
                  <span className={`shrink-0 text-[10px] ${active ? 'text-slate-300' : 'text-slate-400'}`}>
                    {s.rowsHint.split(' ')[0]}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Simple Sensitivity Presets */}
      <div className="mt-5 space-y-2.5 border-t border-slate-100 pt-4">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
          <Sliders className="h-3.5 w-3.5 text-slate-500" />
          Detection Sensitivity
        </div>
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#F6F7F9] p-1">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onConfigChange(p.config)}
              className={`rounded-md py-1.5 text-xs font-medium transition ${
                activePreset === p.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-slate-500">
          {PRESETS.find((p) => p.id === activePreset)?.desc ?? 'Custom thresholds active'}
        </p>

        <details className="pt-1">
          <summary className="cursor-pointer text-[11px] font-medium text-slate-500 hover:text-slate-800">
            Fine-tune custom thresholds
          </summary>
          <div className="mt-3 space-y-3 rounded-lg bg-[#F6F7F9] p-3">
            <div>
              <div className="mb-1 flex justify-between text-[11px] text-slate-700">
                <span>Min pack drop</span>
                <span className="font-semibold tabular-nums">{config.qtyDecreaseThresholdPct.toFixed(1)}%</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={20}
                step={0.5}
                value={config.qtyDecreaseThresholdPct}
                onChange={(e) =>
                  onConfigChange({ ...config, qtyDecreaseThresholdPct: Number(e.target.value) })
                }
                className="w-full accent-[#DC2626]"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between text-[11px] text-slate-700">
                <span>Price tolerance</span>
                <span className="font-semibold tabular-nums">±{config.priceChangeTolerancePct.toFixed(1)}%</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={15}
                step={0.5}
                value={config.priceChangeTolerancePct}
                onChange={(e) =>
                  onConfigChange({ ...config, priceChangeTolerancePct: Number(e.target.value) })
                }
                className="w-full accent-[#14282E]"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between text-[11px] text-slate-700">
                <span>Min unit-price rise</span>
                <span className="font-semibold tabular-nums">{config.unitPriceIncreaseMinPct.toFixed(1)}%</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={20}
                step={0.5}
                value={config.unitPriceIncreaseMinPct}
                onChange={(e) =>
                  onConfigChange({ ...config, unitPriceIncreaseMinPct: Number(e.target.value) })
                }
                className="w-full accent-[#D97706]"
              />
            </div>
          </div>
        </details>
      </div>

      {/* Date Filter */}
      <div className="mt-5 space-y-2.5 border-t border-slate-100 pt-4">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
            <Calendar className="h-3.5 w-3.5 text-slate-500" />
            Date Range
          </span>
          {(dateFrom || dateTo) && (
            <button
              type="button"
              onClick={() => {
                onDateFromChange('');
                onDateToChange('');
              }}
              className="text-[11px] font-medium text-[#14282E] hover:underline"
            >
              Clear
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-[11px] text-slate-500">From</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => onDateFromChange(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-800"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-slate-500">To</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => onDateToChange(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-800"
            />
          </div>
        </div>
        {invertedDates && (
          <div className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
            &quot;From&quot; date is after &quot;To&quot; date.
          </div>
        )}
      </div>

      {history.length > 0 && (
        <div className="mt-5 border-t border-slate-100 pt-4">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-600">
            <History className="h-3.5 w-3.5" />
            Recent Files
          </div>
          <div className="space-y-1.5">
            {history.slice(0, 3).map((h) => (
              <div
                key={h.sessionId}
                className="rounded-lg bg-[#F6F7F9] px-2.5 py-2 text-[11px]"
              >
                <div className="truncate font-medium text-slate-800">{h.filename}</div>
                <div className="mt-0.5 text-slate-500 tabular-nums">
                  {h.rows.toLocaleString()} rows · {h.shrinkflationCases} shrinkflation
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}
