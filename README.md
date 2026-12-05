# PackTruth – Hidden Inflation Detector

A client-side retail price and pack-size intelligence web app that uncovers **shrinkflation**, **skimpflation**, and **hidden unit-price inflation** from grocery and FMCG datasets. Upload any CSV, Excel (`.xlsx`/`.xls`), or JSON price history file—or explore the built-in sample datasets—to see what actually got smaller or pricier per 100g, 100ml, or unit.

Repository: [`Preetham-ng/PackTruth-Hidden-Inflation-Detector`](https://github.com/Preetham-ng/PackTruth-Hidden-Inflation-Detector)

---

## Key Features

### 1. Guided, Friendly Analytics Dashboard
Organized around 5 clear decision pillars so non-technical users can go straight to answers:
- **Overview** – Executive summary cards, top shrinkflation before-vs-after highlights (e.g., `500g -> 425g` at the same price = `+17.6%` per 100g), key insights, and data quality profiling (`0–100` score).
- **Products** – Product-level pack timelines, volatility (CV), evidence explorer, and price/size event breakdowns (`Pack Shrink & Price Up`, `Shrinkflation`, `Direct Price Hike`, `Price Drop`).
- **Brands & Stores** – Brand inflation scorecards, category inflation rankings, and fair same-product/same-unit/same-month store price benchmarking.
- **Impact & Forecasts** – Estimated consumer wallet impact in INR, monthly & quarterly inflation trends, multi-method anomaly detection (MAD Z-score, Isolation Forest, Store Divergence), and 3-month time-series forecasts with 95% confidence intervals.
- **Alerts & Exports** – Early warning triggers, plain-English AI insights, walk-forward forecast accuracy evaluation, transformation audit logs, and one-click CSV exports.

### 2. Zero-Friction Data Ingestion & Cleaning
- Supports **CSV / TSV**, **Excel (`.xlsx` / `.xls`)**, and **JSON** uploads directly in the browser.
- **Automatic Column Mapping**: Fuzzy, keyword, and content-based inference automatically matches columns like product, brand, category, store, price, size, unit, and date.
- **Unit Standardization**: Converts `kg` to `g` and `L` to `ml` automatically to compute comparable unit prices (`INR per 100g`, `INR per 100ml`, or `INR per unit`).
- **One-Click Sensitivity Presets**: Switch between `Relaxed`, `Balanced`, and `Strict` shrinkflation thresholds or fine-tune custom sliders, date filters, and session run history.

---

## Built-in Sample Datasets (`public/data/`)

| File | Description |
| --- | --- |
| `packtruth_test_dataset.csv` | Clean standard retail test dataset (720 rows) |
| `packtruth_test_messy.csv` | Messy real-world sample with formatting/unit variations (293 rows) |
| `dataset.csv` | Compact retail price & size sample (240 rows) |
| `packtruth_master_analytics-v3.csv` | Large multi-store, multi-category analytics dataset (7,680 rows) |

---

## Tech Stack

- **Framework**: React 19 + TypeScript + Vite 8
- **Styling**: Tailwind CSS v4 (`@tailwindcss/vite`)
- **Charts & Icons**: Chart.js 4 + Lucide React
- **File Parsing**: PapaParse (CSV/TSV) + SheetJS / `xlsx` (Excel `.xlsx`/`.xls`)

---

## Project Structure

```text
├── index.html                  # App entry & typography setup
├── metadata.json               # App metadata
├── package.json                # Dependencies and npm scripts
├── public/
│   └── data/                   # Bundled sample CSV datasets
└── src/
    ├── App.tsx                 # Main layout, navigation pillars, and welcome flow
    ├── index.css               # Tailwind CSS v4 theme tokens
    ├── assets/images/          # Studio grocery visual asset
    ├── components/
    │   ├── ChartCanvas.tsx     # Reusable Chart.js canvas wrapper
    │   ├── DataTable.tsx       # Interactive sortable/searchable data table
    │   ├── Part1Tabs.tsx       # Overview, Shrinkflation, Data Quality, Products & Stores
    │   ├── Part3Tabs.tsx       # Brand/Category Intelligence, Impact, Trends & Exports
    │   ├── Part4Tabs.tsx       # Anomaly Detection, Forecasting, Warnings & Model Eval
    │   ├── Sidebar.tsx         # Presets, threshold sliders, date filter & run history
    │   └── helpers.tsx         # Plain-English labels, metric cards, and CSV badges
    └── engine/
        ├── types.ts            # Shared pipeline and analytics types
        ├── fileParser.ts       # CSV, Excel, and JSON browser parser
        ├── columnMapper.ts     # Automatic schema mapping
        ├── dataProfiler.ts     # Dataset quality scoring (0–100)
        ├── dataCleaner.ts      # Normalization, unit conversion & audit log
        ├── unitPriceEngine.ts  # Chronological unit-price change detection
        ├── shrinkflationDetector.ts
        ├── analytics.ts        # Core dashboard & store/brand aggregations
        ├── part3Analytics.ts   # Product timelines, fair store benchmarks & wallet impact
        ├── part4Anomaly.ts     # MAD Z-score, Isolation Forest & store divergence
        ├── part4Forecast.ts    # Holt ETS, AR trend & SMA forecasting with 95% CI
        ├── part4AlertsAndInsights.ts
        └── pipeline.ts         # End-to-end browser analytics orchestrator & CSV exporters
```

---

## Getting Started

### Prerequisites
- Node.js 18+ and npm

### Run Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

### Build & Type-Check

```bash
npm run lint
npm run build
npm run preview
```

---

## Pushing to GitHub

After downloading or exporting the project locally, push it to `Preetham-ng/PackTruth-Hidden-Inflation-Detector`:

```bash
git init
git branch -M main
git remote add origin https://github.com/Preetham-ng/PackTruth-Hidden-Inflation-Detector.git
git add .
git commit -m "feat: PackTruth Hidden Inflation Detector web app"
git push -u origin main
```
