<div align="center">

# PackTruth — The Hidden Inflation Detector

**Uncover shrinkflation, hidden price increases, and unit-price inflation across everyday retail and grocery datasets.**

![React](https://img.shields.io/badge/React-19-14282E?style=flat-square&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-7-14282E?style=flat-square&logo=typescript&logoColor=3178C6)
![Vite](https://img.shields.io/badge/Vite-8-14282E?style=flat-square&logo=vite&logoColor=646CFF)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-14282E?style=flat-square&logo=tailwindcss&logoColor=06B6D4)
![Express](https://img.shields.io/badge/Express-Server-14282E?style=flat-square&logo=express&logoColor=white)
![Gemini AI](https://img.shields.io/badge/Gemini_AI-Assistant-0D9488?style=flat-square&logo=googlegemini&logoColor=white)

[Features](#key-features) • [How It Works](#how-it-works) • [Sample Data](#built-in-sample-datasets) • [Tech Stack](#tech-stack) • [Getting Started](#getting-started) • [Push to GitHub](#pushing-to-github)

</div>

---

## Why PackTruth?

Sticker prices do not always tell the full story. When a package shrinks while its displayed price stays the same, shoppers quietly pay more for every gram or millilitre:

| Stage | Pack Size | Sticker Price | True Unit Cost | What Changed |
| --- | --- | --- | --- | --- |
| **Before** | `500g` | `₹100.00` | `₹20.00 / 100g` | Baseline observation |
| **After** | `425g` | `₹100.00` *(unchanged)* | `₹23.53 / 100g` | **+17.6% hidden inflation** (`-15%` less product) |

Upload any CSV, Excel (`.xlsx` / `.xls`), or JSON price sheet—or launch one of the four bundled datasets—and PackTruth automatically normalizes units, detects shrinkflation events, benchmarks stores, estimates consumer wallet impact, and lets you ask questions through the built-in **PackTruth AI Assistant**.

---

## How It Works

```text
  CSV / Excel / JSON ──▶ Smart Column Mapper & Cleaner ──▶ Unit-Price Engine (₹/100g, ₹/100ml)
                                                                       │
         ┌─────────────────────────────┬───────────────────────────────┴──────────────────────────┐
         ▼                             ▼                                                          ▼
  Shrinkflation &              Store Benchmarking &                                       Anomaly Detection &
  Brand Scorecards             Wallet Impact (INR)                                        3-Month Forecasting
         │                             │                                                          │
         └─────────────────────────────┴──────────────┬───────────────────────────────────────────┘
                                                      ▼
                            5-Pillar Interactive Dashboard + Streaming AI Assistant
```

---

## Key Features

### 1. Five-Pillar Analytics Workspace
| Pillar | Included Views & Capabilities |
| --- | --- |
| **Overview** | Executive KPIs, before-vs-after shrinkflation highlights, key plain-English takeaways, shrinkflation timeline, and `0–100` data quality profiling |
| **Products** | Product tracker, pack-size & unit-price timelines, volatility (CV), and a filterable before-and-after evidence log |
| **Brands & Stores** | Brand inflation scorecards, category inflation rankings, store averages, and fair same-product / same-unit / same-month store benchmarking |
| **Impact & Forecasts** | Theoretical extra cost to shoppers in INR, monthly/quarterly inflation trends, and 3-month Holt ETS / AR / SMA price forecasts with 95% confidence intervals |
| **Alerts & Exports** | Early warning triggers, multi-method price anomalies (MAD Z-score, Isolation Forest, Store Divergence), forecast accuracy evaluation, transformation audit logs, and CSV exports |

### 2. Built-in Streaming AI Assistant
- **Ask PackTruth AI** drawer accessible from both the welcome screen and any analytics tab.
- Streams plain-English answers grounded directly in your active dataset's metrics (worst shrinking products, cheapest stores, wallet impact, early warnings, and column tips).
- Powered server-side via `@google/genai` (`POST /api/assistant/chat`) so API keys remain strictly on the server.

### 3. Zero-Friction Ingestion & Sensitivity Controls
- **No manual column renaming**: Fuzzy, keyword, and content-based inference maps product, brand, category, store, price, quantity, unit, and date columns automatically.
- **Automatic unit standardization**: Converts `kg → g` and `L → ml` and cleans currency formatting while keeping a full audit log.
- **One-click sensitivity presets**: Switch between `Relaxed`, `Balanced`, and `Strict` thresholds or fine-tune custom sliders, date filters, and browser run history.

---

## Built-in Sample Datasets

Located in [`public/data/`](public/data/):

| Dataset | Rows | Best For |
| --- | ---: | --- |
| `packtruth_test_dataset.csv` | 720 | Clean retail price & pack-size baseline analysis |
| `packtruth_test_messy.csv` | 293 | Testing automatic cleaning, deduplication, and unit normalization |
| `dataset.csv` | 240 | Quick lightweight product & store walkthrough |
| `packtruth_master_analytics-v3.csv` | 7,680 | Multi-store, multi-category trends, anomalies, and forecasting |

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide React |
| **Charts & Parsing** | Chart.js 4, PapaParse (CSV/TSV), SheetJS / `xlsx` (Excel) |
| **Backend & AI** | Express, `tsx`, `@google/genai` (`gemini-4-hydrogen` SSE streaming) |

---

## Project Structure

```text
├── index.html                        # App entry point & typography setup
├── metadata.json                     # App metadata & capabilities
├── package.json                      # Dependencies & npm scripts
├── server.ts                         # Express server, Vite middleware & /api/assistant/chat
├── .env.example                      # Environment variable template
├── public/
│   └── data/                         # Bundled sample retail CSV datasets
└── src/
    ├── App.tsx                       # Main workspace, 5-pillar navigation & welcome screen
    ├── index.css                     # Tailwind CSS v4 theme configuration
    ├── assets/images/                # Studio visual asset
    ├── components/
    │   ├── AiAssistant.tsx           # Streaming slide-over AI assistant drawer
    │   ├── ChartCanvas.tsx           # Reusable Chart.js wrapper
    │   ├── DataTable.tsx             # Sortable, searchable data table
    │   ├── Part1Tabs.tsx             # Overview, Shrinkflation, Data Health, Products & Stores
    │   ├── Part3Tabs.tsx             # Brands, Categories, Store Finder, Impact & Exports
    │   ├── Part4Tabs.tsx             # Anomalies, Forecasts, Early Warnings & Evaluation
    │   ├── Sidebar.tsx               # Presets, threshold controls, date filters & run history
    │   └── helpers.tsx               # Plain-English labels, metric cards & formatting helpers
    └── engine/
        ├── types.ts                  # Shared pipeline & analytics TypeScript interfaces
        ├── assistantContext.ts       # Compact dataset summary builder for AI Q&A
        ├── fileParser.ts             # Browser CSV, Excel & JSON parser
        ├── columnMapper.ts           # Automatic schema & column detection
        ├── dataProfiler.ts           # Dataset quality scoring (0–100) & deductions
        ├── dataCleaner.ts            # Unit conversion, cleanup & audit trail
        ├── unitPriceEngine.ts        # Chronological unit-price change calculations
        ├── shrinkflationDetector.ts  # Event classification & shrinkflation tagging
        ├── analytics.ts              # Core summary, brand & store aggregations
        ├── part3Analytics.ts         # Timelines, fair store benchmarks & wallet impact
        ├── part4Anomaly.ts           # MAD Z-score, Isolation Forest & store divergence
        ├── part4Forecast.ts          # Holt ETS, AR trend & SMA forecasting (95% CI)
        ├── part4AlertsAndInsights.ts # Early warnings, insights & walk-forward evaluation
        └── pipeline.ts               # End-to-end analytics orchestrator & CSV exporters
```

---

## Getting Started

### Prerequisites
- **Node.js 18+** (Node 22+ recommended) and **npm**
- A **Gemini API key** (optional for browsing charts/analytics; required for the **Ask PackTruth AI** assistant)

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and set your key:
```bash
cp .env.example .env
```
```env
GEMINI_API_KEY="your_gemini_api_key"
```

### 3. Run in Development
```bash
npm run dev
```
Open `http://localhost:3000` in your browser.

### 4. Type-Check, Build & Run Production Server
```bash
npm run lint
npm run build
npm start
```

---

## Pushing to GitHub

To push this project to [`Preetham-ng/PackTruth-Hidden-Inflation-Detector`](https://github.com/Preetham-ng/PackTruth-Hidden-Inflation-Detector):

```bash
git init
git branch -M main
git remote add origin https://github.com/Preetham-ng/PackTruth-Hidden-Inflation-Detector.git
git add .
git commit -m "feat: PackTruth Hidden Inflation Detector with AI assistant"
git push -u origin main
```

---

<div align="center">
Built for transparent retail pricing and shrinkflation analysis.
</div>
