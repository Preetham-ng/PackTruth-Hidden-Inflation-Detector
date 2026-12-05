# PackTruth – Hidden Inflation Detector

Web application ported from the PackTruth Python/Streamlit repository (`IBM-MiniProject-PackTruth-`) to React, TypeScript, Vite, and Chart.js.

## Features
- **Dataset Ingestion & Cleaning**: Supports CSV, Excel (`.xlsx`/`.xls`), and JSON uploads, plus 4 built-in sample datasets (`packtruth_test_dataset.csv`, `packtruth_test_messy.csv`, `dataset.csv`, `packtruth_master_analytics-v3.csv`).
- **Automatic Column Mapping & Quality Profiling**: Fuzzy + content-based schema mapping, 0–100 data quality score, unit standardization (`kg` → `g`, `L` → `ml`), and a full transformation audit log.
- **Shrinkflation & Unit-Price Engine**: Computes comparable unit prices (`INR per 100g`, `INR per 100ml`, `INR per unit`) and classifies period-over-period transitions using configurable thresholds.
- **Advanced Analytics (Part 3)**: Product timelines and volatility (CV), brand & category inflation intelligence, cross-store benchmarking, theoretical consumer financial impact, monthly/quarterly trends, evidence explorer, and downloadable CSV reports.
- **AI/ML Analytics (Part 4)**: Multi-method anomaly detection (MAD Z-score, Isolation Forest, Store Divergence), chronological time-series forecasting (ETS, trend, SMA with 95% confidence intervals), early warnings, explainable insights, and walk-forward model evaluation.
