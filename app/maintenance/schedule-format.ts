import { maintenanceUnit } from '../../lib/maintenance-units';

export function numberText(value: number | string | null | undefined): string {
  if (typeof value === 'number' && Number.isFinite(value)) return value.toLocaleString('en-ZA', { maximumFractionDigits: 2 });
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed.toLocaleString('en-ZA', { maximumFractionDigits: 2 });
  }
  return '';
}

export function dateOnly(value: string | null | undefined): string {
  if (!value) return '-';
  const parsed = value.includes('T') ? new Date(value) : new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return '-';
  return new Intl.DateTimeFormat('en-ZA', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: value.includes('T') ? 'Africa/Johannesburg' : 'UTC',
  }).format(parsed);
}

export function titleCase(value: string): string {
  return value
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
}

export function typeLabel(value: string): string {
  return titleCase(value || 'service');
}

export function formatUsage(value: number | null | undefined, metric: string | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '-';
  if (metric === 'percentage') return `${value.toLocaleString('en-ZA', { maximumFractionDigits: 2 })}%`;
  return `${value.toLocaleString('en-ZA', { maximumFractionDigits: 2 })} ${maintenanceUnit(metric, value)}`;
}
