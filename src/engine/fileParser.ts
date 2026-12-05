import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import type { RawRow } from './types';

export interface ParsedDataset {
  rows: RawRow[];
  columns: string[];
  fileType: 'csv' | 'excel' | 'json';
  warnings: string[];
}

export async function parseDatasetFile(file: File | Blob, filename: string): Promise<ParsedDataset> {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'csv' || ext === 'tsv' || ext === 'txt') {
    const text = await file.text();
    return parseCsvText(text);
  }
  if (ext === 'xlsx' || ext === 'xls') {
    const buffer = await file.arrayBuffer();
    return parseExcelBuffer(buffer);
  }
  if (ext === 'json') {
    const text = await file.text();
    return parseJsonText(text);
  }
  throw new Error(`Unsupported file type '.${ext}'. Supported formats: CSV, Excel (.xlsx/.xls), JSON.`);
}

export function parseCsvText(text: string): ParsedDataset {
  const warnings: string[] = [];
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error('The CSV file is empty.');
  }

  const parsed = Papa.parse<RawRow>(trimmed, {
    header: true,
    skipEmptyLines: true,
    dynamicTyping: false,
    transformHeader: (h) => h.trim(),
  });

  if (parsed.errors.length > 0 && parsed.data.length === 0) {
    throw new Error(`CSV parsing failed: ${parsed.errors[0].message}`);
  }
  if (parsed.errors.length > 0) {
    warnings.push(`CSV parser noted ${parsed.errors.length} minor formatting issue(s).`);
  }

  const columns = (parsed.meta.fields ?? []).filter((c) => c.length > 0);
  if (columns.length === 0 || parsed.data.length === 0) {
    throw new Error('No valid rows or columns found in the CSV file.');
  }

  return {
    rows: parsed.data,
    columns,
    fileType: 'csv',
    warnings,
  };
}

function parseExcelBuffer(buffer: ArrayBuffer): ParsedDataset {
  const warnings: string[] = [];
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true });
  if (!wb.SheetNames.length) {
    throw new Error('The Excel workbook contains no sheets.');
  }

  // Pick first non-empty sheet
  let chosenRows: RawRow[] = [];
  let chosenSheet = '';
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    const json = XLSX.utils.sheet_to_json<RawRow>(ws, { defval: null, raw: false });
    if (json.length > 0) {
      chosenRows = json;
      chosenSheet = name;
      break;
    }
  }

  if (chosenRows.length === 0) {
    throw new Error('All sheets in the Excel workbook are empty.');
  }

  if (wb.SheetNames.length > 1) {
    warnings.push(`Multiple sheets found; automatically selected '${chosenSheet}'.`);
  }

  const columns = Object.keys(chosenRows[0]).map((c) => c.trim());
  const rows = chosenRows.map((row) => {
    const clean: RawRow = {};
    for (const [k, v] of Object.entries(row)) {
      clean[k.trim()] = v;
    }
    return clean;
  });

  return {
    rows,
    columns,
    fileType: 'excel',
    warnings,
  };
}

function parseJsonText(text: string): ParsedDataset {
  const warnings: string[] = [];
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new Error(`Invalid JSON syntax: ${e instanceof Error ? e.message : String(e)}`);
  }

  let rows: RawRow[] = [];
  if (Array.isArray(data)) {
    rows = data.filter((item): item is RawRow => typeof item === 'object' && item !== null);
  } else if (typeof data === 'object' && data !== null) {
    const obj = data as Record<string, unknown>;
    if (Array.isArray(obj.data) && Array.isArray(obj.columns)) {
      // pandas orient="split"
      const cols = obj.columns.map(String);
      rows = (obj.data as unknown[][]).map((arr) => {
        const row: RawRow = {};
        cols.forEach((c, idx) => {
          row[c] = arr[idx] ?? null;
        });
        return row;
      });
    } else if (Array.isArray(obj.records)) {
      rows = obj.records.filter((r): r is RawRow => typeof r === 'object' && r !== null);
    } else {
      // Possibly orient="columns" or orient="index"
      const keys = Object.keys(obj);
      if (keys.length > 0 && typeof obj[keys[0]] === 'object' && obj[keys[0]] !== null) {
        const firstVal = obj[keys[0]] as Record<string, unknown>;
        if (!Array.isArray(firstVal)) {
          // orient="index" or orient="columns"
          const subKeys = Object.keys(firstVal);
          if (subKeys.every((sk) => /^\d+$/.test(sk))) {
            // orient="columns": { colName: { "0": v, "1": v } }
            const rowIndices = Array.from(new Set(keys.flatMap((k) => Object.keys(obj[k] as object))));
            rows = rowIndices.map((idx) => {
              const r: RawRow = {};
              for (const col of keys) {
                r[col] = (obj[col] as Record<string, unknown>)[idx] ?? null;
              }
              return r;
            });
          } else {
            rows = keys.map((k) => obj[k] as RawRow);
          }
        }
      }
    }
  }

  if (rows.length === 0) {
    throw new Error('JSON must be a non-empty array of record objects.');
  }

  const colSet = new Set<string>();
  for (const r of rows) {
    for (const k of Object.keys(r)) {
      colSet.add(k.trim());
    }
  }
  const columns = Array.from(colSet);

  return {
    rows,
    columns,
    fileType: 'json',
    warnings,
  };
}
