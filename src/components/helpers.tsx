import { EventCategory, type AlertSeverity, type StandardRow } from '../engine/types';

export const COLOURS = {
  shrinkflation: '#e63946',
  priceIncrease: '#f4a261',
  noChange: '#2a9d8f',
  accent: '#264653',
  light: '#a8dadc',
  purple: '#9d4edd',
  gray: '#adb5bd',
};

export const EVENT_COLOUR_MAP: Record<string, string> = {
  [EventCategory.SHRINKFLATION_PRICE_UNCHANGED]: '#e63946',
  [EventCategory.SHRINKFLATION_AND_PRICE_INCREASE]: '#c1121f',
  [EventCategory.PRICE_INCREASE_ONLY]: '#f4a261',
  [EventCategory.PACKAGE_REDUCTION_NO_UNIT_INCREASE]: '#ffb703',
  [EventCategory.QUANTITY_INCREASE]: '#2a9d8f',
  [EventCategory.PRICE_DECREASE]: '#52b788',
  [EventCategory.NO_MATERIAL_CHANGE]: '#adb5bd',
  [EventCategory.INSUFFICIENT_DATA]: '#dee2e6',
  [EventCategory.REQUIRES_REVIEW]: '#9d4edd',
};

export const FRIENDLY_EVENT_LABELS: Record<string, string> = {
  [EventCategory.SHRINKFLATION_PRICE_UNCHANGED]: 'Shrinkflation (Smaller Pack, Same Price)',
  [EventCategory.SHRINKFLATION_AND_PRICE_INCREASE]: 'Double Hit (Smaller Pack + Higher Price)',
  [EventCategory.PRICE_INCREASE_ONLY]: 'Price Increase Only',
  [EventCategory.PACKAGE_REDUCTION_NO_UNIT_INCREASE]: 'Smaller Pack (Unit Price Fair)',
  [EventCategory.QUANTITY_INCREASE]: 'Bigger Pack (Bonus Quantity)',
  [EventCategory.PRICE_DECREASE]: 'Price Drop',
  [EventCategory.NO_MATERIAL_CHANGE]: 'No Significant Change',
  [EventCategory.INSUFFICIENT_DATA]: 'First Entry (Baseline)',
  [EventCategory.REQUIRES_REVIEW]: 'Needs Review',
};

export function friendlyEventLabel(code?: string | null): string {
  if (!code) return 'Unknown';
  return FRIENDLY_EVENT_LABELS[code] ?? code.replace(/_/g, ' ');
}

export const FRIENDLY_SEVERITY_LABELS: Record<AlertSeverity, string> = {
  HIGH_RISK: 'High Priority',
  WARNING: 'Watch Closely',
  REQUIRES_VERIFICATION: 'Needs Double-Check',
  INFORMATIONAL: 'Good to Know',
};

export function applyDateFilter<T extends { observation_date?: string | null }>(
  rows: T[],
  dateFrom: string,
  dateTo: string,
): T[] {
  if (!dateFrom && !dateTo) return rows;
  return rows.filter((r) => {
    const d = r.observation_date;
    if (!d) return false;
    if (dateFrom && d < dateFrom) return false;
    if (dateTo && d > dateTo) return false;
    return true;
  });
}

export function MetricCard({
  label,
  value,
  delta,
  hint,
}: {
  label: string;
  value: string | number;
  delta?: string | null;
  hint?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200/90 bg-white p-4">
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className="mt-1.5 flex items-baseline gap-2">
        <div
          className="truncate text-2xl font-bold tracking-tight text-slate-900 tabular-nums"
          title={String(value)}
        >
          {value}
        </div>
        {delta && (
          <span className="text-xs font-semibold text-red-600 tabular-nums">{delta}</span>
        )}
      </div>
      {hint && <p className="mt-1 text-[11px] leading-snug text-slate-400">{hint}</p>}
    </div>
  );
}

export function SectionIntro({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
      <div className="max-w-2xl">
        <h2 className="text-xl font-bold tracking-tight text-slate-900">{title}</h2>
        <p className="mt-1 text-sm leading-relaxed text-slate-600">{description}</p>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function pickDisplayPrice(row: StandardRow): number | null {
  return row.selling_price_inr ?? row.displayed_price_inr ?? row.mrp_inr ?? null;
}
