import {financialPeriod} from './register-financial-period';
import type {DisposalSummary} from './disposal-summary';

export type DisposalFilter = 'missing-amount' | 'missing-evidence' | `method:${string}` |
  `from:${string}` | `to:${string}` | `fy:${string}`;

export function disposalYear(day:string, yearEnd?:string) {
  return financialPeriod(day, yearEnd).end.slice(0,4);
}

export function matchesDisposalFilter(record:DisposalSummary, filter:string, yearEnd?:string) {
  if (filter === 'missing-amount') return record.amount === null;
  if (filter === 'missing-evidence') return !record.documentCount;
  if (filter.startsWith('from:')) return record.day >= filter.slice(5);
  if (filter.startsWith('to:')) return record.day <= filter.slice(3);
  if (filter.startsWith('method:')) return record.reason === filter.slice(7);
  if (filter.startsWith('fy:')) return disposalYear(record.day, yearEnd) === filter.slice(3);
  return false;
}
