import {targetRow,rowTarget} from './summary-target';
import {canView, type PermissionSelection} from './asset-permissions';
import { licenceDiscExpired, licenceCanRenew, licenceLabels, parseLicenceStatus, type LicenceStatus } from './licence-share-readiness';
import { paperworkDate as licenceDisplayDate, reportDay } from './paperwork-date';
import type { ReportRow } from './register-audience-report';

export { licenceDisplayDate, reportDay };

export const licenceSections = ['Overview', 'Renewals', 'Asset list'] as const;
export type LicenceSection = typeof licenceSections[number];

export const licenceColumns: Record<LicenceSection, string[]> = {
  Overview: ['Licence status', 'Assets'],
  Renewals: ['Asset', 'Registration', 'Expiry date'],
  'Asset list': ['Asset', 'Registration', 'Required licence type', 'Licence status', 'Expiry date'],
};

const windows = ['Expired', 'Due in 0–30 days', 'Due in 31–60 days', 'Due in 61–90 days',
  'Expiry date missing'] as const;
const missing = 'Not available';

export function licenceExpiryNotice(status: LicenceStatus, expiry: string) {
  return licenceCanRenew(status) && licenceDiscExpired(expiry) ? 'Disc expired '+licenceDisplayDate(expiry) : '';
}

export function licenceCardNotice(status: LicenceStatus, expiry: unknown,
  date = new Date().toLocaleDateString('en-CA', {timeZone:'Africa/Johannesburg'})) {
  if (!licenceCanRenew(status)) return null;
  const end = reportDay(expiry);
  const today = reportDay(date);
  const days = end === null || today === null ? null : (end - today) / 86_400_000;
  if (days !== null && days < 0) {
    return {tone:'danger', label:`Licence expired ${-days} ${days === -1 ? 'day' : 'days'} ago`};
  }
  if (status === 'expired') return {tone:'danger', label:'Licence expired'};
  if (days === null) return {tone:'muted', label:'Expiry date to confirm'};
  if (days <= 60) return {tone:'warning', label:days === 0 ? 'Renewal due today' : `Renewal due in ${days} ${days === 1 ? 'day' : 'days'}`};
  return {tone:'success', label:'Licence up to date'};
}

function renewalWindow(expired: boolean, days: number | null) {
  if (expired) return windows[0];
  if (days === null) return windows[4];
  if (days <= 30) return windows[1];
  if (days <= 60) return windows[2];
  if (days <= 90) return windows[3];
  return null;
}

/** Project only the licence fields needed by both the summary dialog and its export. */
export function licenceSummaryRows(rows: ReportRow[], date: string, selection?:PermissionSelection,
    scopes?:Array<PermissionSelection|undefined>): ReportRow[] {
  // A withheld status must not inflate the Unknown or missing-expiry totals.
  let statusCount=0;
  const today = reportDay(date);
  if (today === null) throw Error('Invalid licence reporting date.');
  const counts = new Map<string, number>();
  const assets: ReportRow[] = [];
  const renewals: ReportRow[] = [];
  for (const [index,row] of rows.entries()) {
    const grant=scopes ? scopes[index] : selection;
    const showRegistration=canView(grant,'registration');
    const showStatus=canView(grant,'licence');
    const savedStatus = (showStatus && parseLicenceStatus(row.Status)) || 'unknown';
    const identity = {Asset: row.Asset, ...(showRegistration ?
      {Registration: row.Registration ?? (savedStatus === 'unknown' ? missing : '—')} : {})};
    if (!showStatus) {
      assets.push(targetRow({Section:'Asset list',...identity},{index}));
      continue;
    }
    statusCount++;
    const renewable = licenceCanRenew(savedStatus);
    const expiry = renewable ? reportDay(row.Expiry) : null;
    const days = expiry === null ? null : (expiry - today) / 86_400_000;
    const expired = savedStatus === 'expired' || (days !== null && days < 0);
    const status = expired ? licenceLabels.expired : licenceLabels[savedStatus];
    counts.set(status, (counts.get(status) ?? 0) + 1);
    const expiryLabel = renewable ? licenceDisplayDate(row.Expiry) : '—';
    assets.push(targetRow({Section:'Asset list', ...identity, 'Required licence type':row['Required licence type'] ?? row['Licence type'] ?? (renewable ? missing : '—'),
      'Licence status':status, 'Expiry date':expiryLabel},{index,metric:status}));
    if (!renewable) continue;
    const window = renewalWindow(expired, days);
    if (window) {
      renewals.push(targetRow({Section:'Renewals', Window:window, ...identity, 'Expiry date':expiryLabel,
        SortDate:expiry === null ? '9999-12-31' : String(row.Expiry)}, {index,field:'Expiry',metric:window===windows[1]?'Due within 30 days':window}));
    }
  }
  const byName = (a:ReportRow, b:ReportRow) => String(a.Asset).localeCompare(String(b.Asset), 'en-ZA', {numeric:true});
  assets.sort(byName);
  renewals.sort((a,b) => String(a.SortDate).localeCompare(String(b.SortDate)) || byName(a,b));
  const overview: ReportRow[] = [{Section:'Overview', 'Licence status':'Total assets', Assets:rows.length}];
  if (statusCount && statusCount<rows.length) {
    overview.push({Section:'Overview','Licence status':'Status shared',Assets:statusCount});
  }
  for (const label of statusCount ? Object.values(licenceLabels) : []) {
    if (label===licenceLabels.deregistration_pending && !counts.has(label)) continue;
    overview.push({Section:'Overview', 'Licence status':label, Assets:counts.get(label) ?? 0});
  }
  return [...overview, ...renewals.map(entry => {
    const {SortDate,...row}=entry;
    return targetRow(row,rowTarget(entry));
  }), ...assets];
}

export function licenceTables(rows:ReportRow[], section:LicenceSection) {
  const selected = rows.filter(row => row.Section === section);
  if (section === 'Renewals') {
    return windows.map(title => ({title, rows:selected.filter(row => row.Window === title)}))
      .filter(group => group.rows.length);
  }
  return [{title:section === 'Overview' ? 'Status breakdown' : 'Assets', rows:selected}];
}

export function licenceHighlights(rows:ReportRow[]) {
  const renewals = rows.filter(row => row.Section === 'Renewals');
  return [
    {label:'Expired', count:renewals.filter(row => row.Window === windows[0]).length},
    {label:'Due within 30 days', count:renewals.filter(row => row.Window === windows[1]).length},
    {label:windows[2], count:renewals.filter(row => row.Window === windows[2]).length},
    {label:windows[4], count:renewals.filter(row => row.Window === windows[4]).length},
  ];
}
