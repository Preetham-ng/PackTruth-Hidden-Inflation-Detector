import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';

interface DataTableProps {
  rows: Record<string, unknown>[];
  columns?: string[];
  pageSize?: number;
  searchable?: boolean;
  emptyMessage?: string;
}

export function DataTable({
  rows,
  columns,
  pageSize = 20,
  searchable = false,
  emptyMessage = 'No records to display.',
}: DataTableProps) {
  const [page, setPage] = useState(0);
  const [query, setQuery] = useState('');

  const cols = useMemo(() => {
    if (columns && columns.length > 0) return columns;
    if (!rows.length) return [];
    return Object.keys(rows[0]);
  }, [columns, rows]);

  const filtered = useMemo(() => {
    if (!query.trim()) return rows;
    const q = query.toLowerCase();
    return rows.filter((r) =>
      cols.some((c) => {
        const v = r[c];
        return v !== null && v !== undefined && String(v).toLowerCase().includes(q);
      }),
    );
  }, [rows, cols, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const slice = filtered.slice(safePage * pageSize, (safePage + 1) * pageSize);

  if (!rows.length) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {searchable && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
              placeholder="Search products, brands, stores..."
              className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pr-3 pl-9 text-sm text-slate-800 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
            />
          </div>
          <span className="text-xs text-slate-500 tabular-nums">
            Showing {filtered.length.toLocaleString()} {filtered.length === 1 ? 'row' : 'rows'}
          </span>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200/90 bg-white">
        <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              {cols.map((c) => (
                <th key={c} className="whitespace-nowrap px-3.5 py-2.5 font-semibold">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-slate-800">
            {slice.map((row, idx) => (
              <tr key={idx} className="transition-colors hover:bg-slate-50/80">
                {cols.map((c) => {
                  const val = row[c];
                  const isNum = typeof val === 'number';
                  const str =
                    val === null || val === undefined || val === ''
                      ? '—'
                      : typeof val === 'boolean'
                        ? val
                          ? 'Yes'
                          : 'No'
                        : typeof val === 'object'
                          ? JSON.stringify(val)
                          : String(val);
                  return (
                    <td
                      key={c}
                      className={`max-w-xs truncate whitespace-nowrap px-3.5 py-2.5 ${
                        isNum ? 'font-mono text-[11px] tabular-nums' : ''
                      }`}
                      title={str}
                    >
                      {str}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-500 tabular-nums">
          <span>
            Page {safePage + 1} of {totalPages}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages - 1}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
