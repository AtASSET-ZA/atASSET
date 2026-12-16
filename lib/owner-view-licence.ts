import { savedDetail } from './asset-display-details';
import { licenceCanRenew, licenceHasDetails, licenceLabels, licenceShowsRegistration, parseLicenceStatus } from './licence-share-readiness';
import { licenceDisplayDate, reportDay } from './licence-summary';
import type { OwnerViewFact, OwnerViewSummary } from './owner-view-types';
import type { ReportRow } from './register-audience-report';

export function licenceView(row: ReportRow, today: string): OwnerViewSummary {
  const status = parseLicenceStatus(row.Status) ?? 'unknown';
  const renewable = licenceCanRenew(status);
  const registration = licenceShowsRegistration(status) ? savedDetail(row.Registration) : '';
  const expiry = renewable ? reportDay(row.Expiry) : null;
  const day = reportDay(today);
  // Compare calendar days in the report's time zone. The disc is valid through its expiry day.
  const days = expiry !== null && day !== null ? (expiry - day) / 86_400_000 : null;
  const expired = status === 'expired' || (days !== null && days < 0);
  const label = expired ? 'Expired' : status === 'unknown' ? 'Not recorded'
    : days !== null ? 'Valid' : licenceLabels[status];
  const figure = expiry !== null ? licenceDisplayDate(row.Expiry)
    : renewable || status === 'unknown' ? 'Not recorded' : 'Not applicable';

  const facts: OwnerViewSummary['facts'] = [];
  if (licenceShowsRegistration(status)) {
    facts.push({ label: 'Registration', value: registration || 'Not recorded', icon: 'registration',
      destination: 'licenseRegistrationNumber', inlineValue: licenceHasDetails(status) ? registration : undefined });
  }
  facts.push({ label: 'Licence status', value: label, icon: 'license', destination: 'licenseStatus' });
  let timing = '';
  if (renewable) {
    facts.push({ label: 'Disc expiry', value: figure, icon: 'year', destination: 'licenseRenewalDate' });
    // An explicit Expired status takes precedence over an inconsistent future date.
    if (days !== null && (!expired || days < 0)) {
      const count = Math.abs(days);
      timing = days === 0 ? 'Due today' : `${count} ${count === 1 ? 'day' : 'days'} ${days < 0 ? 'overdue' : 'remaining'}`;
      facts.push({ label: 'Renewal', value: timing, icon: 'clock', destination: 'licenseRenewalDate' });
    } else if (expiry === null) {
      timing = 'Expiry date to confirm';
    }
  }
  if (licenceHasDetails(status)) {
    const detail = (label: string, value: unknown, icon: string, destination: OwnerViewFact['destination'], editable = false) => {
      const text = savedDetail(value);
      if (text) facts.push({ label, value: text, icon, destination, inlineValue: editable ? text : undefined });
    };
    detail('Registered owner', row.Owner, 'sharedBy', 'registeredOwner', true);
    detail('Titleholder', row.Titleholder, 'sharedBy', 'titleholder', row.Titleholder !== row.Owner);
    detail('Required type', row['Required licence type'], 'license', 'type');
    detail('Serial / VIN', row['Serial / VIN'], 'serial', 'serial', true);
    if (status === 'deregistered') {
      detail('Deregistered on', licenceDisplayDate(row['Confirmed deregistration date']), 'year', 'deregistrationDate');
      detail('Reason', row['Reason for deregistration'], 'info', 'deregistrationReason');
    }
  }
  return {
    subtitle: [registration, status === 'unknown' ? 'Licence status not recorded' : label, timing].filter(Boolean).join(' • '),
    figure,
    caption: 'Disc expiry',
    facts,
  };
}
