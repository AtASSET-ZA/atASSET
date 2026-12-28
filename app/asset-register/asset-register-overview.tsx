'use client';
import { maintenanceUnit } from '../../lib/maintenance-units';
import LeadActionDialog from '../../components/leads/LeadActionDialog';
import messageStyles from '../../components/asset-register/AssetMessageReader.module.css';
import { disposedRegisterApiUrl, registerIdFromLocation, buildAssetRegisterApiUrl } from '../../lib/asset-register-location';

import { createPortal } from '../../components/WebsitePortal';
import { Actions, type RegisterActions } from './OverviewActions';
import { useContext, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import registerStyles from './page.module.css';
import RegisterUpdateCard from '../../components/asset-register/RegisterUpdateCard';
import styles from './asset-register-overview.module.css';

type OverviewCategory = 'problem' | 'maintenance' | 'licence' | 'note' | 'budget' | 'estimate' | 'suggestion' | 'correction';
const areas = ['Maintenance', 'Financial', 'Paperwork', 'Valuations'] as const;
type Area = typeof areas[number];
type OverviewSection = 'needs_attention' | 'coming_up' | 'recent';
type RegisterContentView = 'overview' | 'assets';

type IssueNoteStatus = {
  id: string;
  note: string;
  summary: string;
  operatorName: string;
  createdAtIso: string;
  notedAtIso: string | null;
};

type MaintenanceStatus = {
  id: string;
  kind: 'checked' | 'serviced' | 'repaired';
  summary: string;
  note: string;
  operatorName: string;
  createdAtIso: string;
  notedAtIso: string | null;
};

type MaintenanceAlert = {
  id: string;
  maintenanceType: 'service' | 'checkup';
  triggerType: 'date' | 'usage';
  computedStatus: 'upcoming' | 'due_soon' | 'due' | 'overdue' | 'done' | 'cancelled';
  computedStatusLabel: string;
  heading: string;
  body: string;
  dueDate: string | null;
  dueUsage: number | null;
  currentUsage: number | null;
  usageMetric: 'hours' | 'km' | 'percentage' | null;
  createdAtIso: string;
};

type LicenseAlert = {
  id: string;
  renewalDate: string;
  registrationNumber: string;
  computedStatus: 'due_soon' | 'due' | 'overdue';
  computedStatusLabel: string;
  heading: string;
  body: string;
};

type PartnerNote = {
  partnerType?: string;
  id: string;
  noteText: string;
  partnerName: string;
  partnerBusinessName: string;
  createdAtIso: string;
  notedAtIso: string | null;
};

type OverviewAsset = {
  id: string;
  title: string;
  serialNumber?: string;
  registerName?: string;
  issueNoteStatuses?: IssueNoteStatus[];
  maintenanceStatuses?: MaintenanceStatus[];
  maintenanceAlerts?: MaintenanceAlert[];
  latestIssueNoteStatus?: IssueNoteStatus | null;
  latestMaintenanceStatus?: MaintenanceStatus | null;
  maintenanceAlert?: MaintenanceAlert | null;
  licenseRenewalAlert?: LicenseAlert | null;
  openPartnerNote?: PartnerNote | null;
  openPartnerNotes?: PartnerNote[];
};

type OverviewGroup = {
  id: string;
  name: string;
  members: Array<{ assetId: string }>;
};

type AssetRegisterOverviewResponse = {
  ok: boolean;
  items?: OverviewAsset[];
  assets?: OverviewAsset[];
  groups?: OverviewGroup[];
  error?: string;
};

type OverviewItem = {
  id: string;
  assetId: string;
  assetTitle: string;
  assetIdentifier: string;
  registerName: string;
  umbrellaName: string;
  category: OverviewCategory;
  area: Area;
  section: OverviewSection;
  status: string;
  headline: string;
  detail: string;
  meta: string;
  renewalDate?: string;
  sortPriority: number;
  sortTime: number;
};

const REGISTER_VIEW_STORAGE_KEY = 'aim4price:asset-register:content-view';

function text(value: unknown): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function dateLabel(value: string | null | undefined): string {
  if (!value) return '';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return text(value);
  return new Intl.DateTimeFormat('en-ZA', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Africa/Johannesburg',
  }).format(parsed);
}

function usageLabel(value: number | null, metric: MaintenanceAlert['usageMetric']): string {
  if (value === null || !Number.isFinite(value)) return '';
  if (metric === 'percentage') return `${value}%`;
  return `${value.toLocaleString('en-ZA')} ${maintenanceUnit(metric ?? 'hours', value)}`;
}

function maintenanceMeta(alert: MaintenanceAlert): string {
  if (alert.triggerType === 'date') {
    const due = dateLabel(alert.dueDate);
    return due ? `Due ${due}` : '';
  }

  const due = usageLabel(alert.dueUsage, alert.usageMetric);
  const current = usageLabel(alert.currentUsage, alert.usageMetric);
  return [due ? `Due at ${due}` + (alert.dueDate ? ' or '+dateLabel(alert.dueDate) : '') : '', current ? `Current ${current}` : ''].filter(Boolean).join(' • ');
}

function sectionForAlert(status: MaintenanceAlert['computedStatus'] | LicenseAlert['computedStatus']): OverviewSection {
  return status === 'overdue' || status === 'due' ? 'needs_attention' : 'coming_up';
}

function statusLabel(status: MaintenanceAlert['computedStatus']): string {
  return status.charAt(0).toUpperCase() + status.slice(1).replace('_', ' ');
}

function overviewPreview(item: OverviewItem): string {
  if (item.category === 'note') return `${item.headline} · ${item.detail}`;
  const scheduled = item.category === 'licence' || (item.category === 'maintenance' && item.section !== 'recent');
  if (scheduled && !item.detail.toLowerCase().includes(item.status.toLowerCase())) {
    return `${item.status} · ${item.detail}`;
  }
  return item.detail;
}

function priorityForStatus(status: string, fallback: number): number {
  if (status === 'problem') return 0;
  if (status === 'overdue') return 1;
  if (status === 'due') return 2;
  if (status === 'note') return 3;
  if (status === 'due_soon') return 4;
  if (status === 'upcoming') return 5;
  return fallback;
}

function buildOverviewItems(assets: OverviewAsset[], groups: OverviewGroup[], actions?: RegisterActions | null): OverviewItem[] {
  const budgets = new Map<string, RegisterActions['budgets']>();
  for (const budget of actions?.budgets ?? []) {
    const rows = budgets.get(budget.assetId) ?? [];
    rows.push(budget);
    budgets.set(budget.assetId, rows);
  }
  const umbrellaByAssetId = new Map<string, string>();

  groups.forEach((group) => {
    group.members.forEach((member) => {
      umbrellaByAssetId.set(member.assetId, group.name);
    });
  });

  const items: OverviewItem[] = [];

  assets.forEach((asset) => {
    const umbrellaName = umbrellaByAssetId.get(asset.id) ?? '';
    const base = {
      assetId: asset.id,
      assetTitle: text(asset.title) || 'Untitled asset',
      assetIdentifier: text(asset.serialNumber),
      registerName: text(asset.registerName),
      umbrellaName,
    };

    const signals = actions?.byAsset.get(asset.id);
    if (signals?.correction) {
      const {id, valuation, headline} = signals.correction;
      items.push({...base, id: 'correction:' + id, category: 'correction', area: valuation ? 'Valuations' : 'Paperwork',
        section: 'needs_attention', status: 'Review needed', headline, detail: headline,
        meta: '', sortPriority: 2, sortTime: 0});
    }
    if (signals?.estimate) {
      const needsDetails = signals.estimate === 'details';
      items.push({...base, id: 'estimate:' + asset.id, category: 'estimate', area: 'Valuations',
        section: 'needs_attention', status: 'Review needed', headline: 'Review estimate',
        detail: needsDetails ? 'Check the asset details to complete the valuation.' : 'Review and update the asset estimate.',
        meta: '', sortPriority: 4, sortTime: 0});
    }
    if (signals?.suggestion) {
      items.push({...base, id: 'suggestion:' + asset.id, category: 'suggestion', area: 'Valuations',
        section: 'needs_attention', status: 'Review needed', headline: 'Review suggested value',
        detail: 'A suggested value is waiting for your review. The current value has not changed.',
        meta: '', sortPriority: 3, sortTime: 0});
    }
    for (const budget of budgets.get(asset.id) ?? []) {
      const exceeded = budget.status === 'over_budget';
      const status = exceeded ? 'Over budget' : 'Budget warning';
      items.push({...base, id: 'budget:' + budget.id, category: 'budget', area: 'Financial',
        section: 'needs_attention', status, headline: 'Review spending budget',
        detail: [status, budget.periodKey, 'Review spending'].filter(Boolean).join(' · '),
        meta: '', sortPriority: exceeded ? 1 : 3, sortTime: 0});
    }
    for (const problem of asset.issueNoteStatuses ?? (asset.latestIssueNoteStatus ? [asset.latestIssueNoteStatus] : [])) {
      if (problem.notedAtIso) continue;
      const reported = dateLabel(problem.createdAtIso);
      items.push({
        ...base,
        id: `problem:${problem.id}`,
        category: 'problem', area: 'Maintenance',
        section: 'needs_attention',
        status: 'Needs attention',
        headline: 'Problem reported',
        detail: text(problem.note) || text(problem.summary) || 'A problem note was reported for this asset.',
        meta: [
          text(problem.operatorName) ? `Reported by ${text(problem.operatorName)}` : '',
          reported,
        ].filter(Boolean).join(' • '),
        sortPriority: 0,
        sortTime: new Date(problem.createdAtIso || 0).getTime() || 0,
      });
    }

    const notes = asset.openPartnerNotes ?? (asset.openPartnerNote ? [asset.openPartnerNote] : []);
    for (const partnerNote of notes) {
      if (partnerNote.notedAtIso) continue;
      const partner = text(partnerNote.partnerBusinessName) || text(partnerNote.partnerName);
      const received = dateLabel(partnerNote.createdAtIso);
      items.push({
        ...base,
        id: `note:${partnerNote.id}`,
        category: 'note', area: partnerNote.partnerType === 'finance' ? 'Financial' : 'Paperwork',
        section: 'needs_attention',
        status: 'New note',
        headline: partner ? `Note from ${partner}` : 'Partner note',
        detail: partnerNote.noteText.trim() || 'A new note is waiting for review.',
        meta: received ? `Received ${received}` : '',
        sortPriority: 3,
        sortTime: new Date(partnerNote.createdAtIso || 0).getTime() || 0,
      });
    }

    for (const maintenance of asset.maintenanceAlerts ?? (asset.maintenanceAlert ? [asset.maintenanceAlert] : [])) {
      if (maintenance.computedStatus === 'done' || maintenance.computedStatus === 'cancelled') continue;
      const status = text(maintenance.computedStatusLabel) || statusLabel(maintenance.computedStatus);
      const heading = text(maintenance.heading);
      items.push({
        ...base,
        id: `maintenance:${maintenance.id}`,
        category: 'maintenance', area: 'Maintenance',
        section: sectionForAlert(maintenance.computedStatus),
        status,
        headline: heading && heading !== 'Maintenance upcoming'
          ? heading
          : `${maintenance.maintenanceType === 'checkup' ? 'Check-up' : 'Service'} · ${status}`,
        detail: text(maintenance.body)
          || `${maintenance.maintenanceType === 'checkup' ? 'Check-up' : 'Service'} is scheduled for this asset.`,
        meta: maintenanceMeta(maintenance),
        sortPriority: priorityForStatus(maintenance.computedStatus, 6),
        sortTime: new Date(maintenance.dueDate || maintenance.createdAtIso || 0).getTime() || 0,
      });
    }

    const licence = asset.licenseRenewalAlert;
    if (licence) {
      const registration = text(licence.registrationNumber);
      const renewalDate = dateLabel(licence.renewalDate);
      items.push({
        ...base,
        id: `licence:${licence.id}`,
        renewalDate: licence.renewalDate,
        category: 'licence', area: 'Paperwork',
        section: sectionForAlert(licence.computedStatus),
        status: text(licence.computedStatusLabel) || statusLabel(licence.computedStatus),
        headline: text(licence.heading) || 'Licence renewal',
        detail: text(licence.body) || 'Licence renewal needs attention.',
        meta: [
          registration ? `Registration ${registration}` : '',
          renewalDate ? `Renews ${renewalDate}` : '',
        ].filter(Boolean).join(' • '),
        sortPriority: priorityForStatus(licence.computedStatus, 6),
        sortTime: new Date(licence.renewalDate || 0).getTime() || 0,
      });
    }

    for (const maintenanceStatus of asset.maintenanceStatuses ?? (asset.latestMaintenanceStatus ? [asset.latestMaintenanceStatus] : [])) {
      if (maintenanceStatus.notedAtIso) continue;
      const performed = dateLabel(maintenanceStatus.createdAtIso);
      const kindLabel = maintenanceStatus.kind === 'repaired'
        ? 'Repair recorded'
        : maintenanceStatus.kind === 'serviced'
          ? 'Service recorded'
          : 'Check-up recorded';

      items.push({
        ...base,
        id: `maintenance-update:${maintenanceStatus.id}`,
        category: 'maintenance', area: 'Maintenance',
        section: 'recent',
        status: 'Recent update',
        headline: kindLabel,
        detail: text(maintenanceStatus.note)
          || text(maintenanceStatus.summary)
          || 'Maintenance activity was recorded for this asset.',
        meta: [
          text(maintenanceStatus.operatorName) ? `By ${text(maintenanceStatus.operatorName)}` : '',
          performed,
        ].filter(Boolean).join(' • '),
        sortPriority: 7,
        sortTime: new Date(maintenanceStatus.createdAtIso || 0).getTime() || 0,
      });
    }
  });

  const unique = new Map(items.map(item => [JSON.stringify([item.assetId, item.id]), item]));
  return Array.from(unique.values()).sort((left, right) => {
    const sectionPriority: Record<OverviewSection, number> = {
      needs_attention: 0,
      coming_up: 1,
      recent: 2,
    };
    const sectionDifference = sectionPriority[left.section] - sectionPriority[right.section];
    if (sectionDifference) return sectionDifference;

    const priorityDifference = left.sortPriority - right.sortPriority;
    if (priorityDifference) return priorityDifference;

    if (left.section === 'recent' || (left.category === 'note' && right.category === 'note')) return right.sortTime - left.sortTime;
    if (left.sortTime && right.sortTime) return left.sortTime - right.sortTime;
    return left.assetTitle.localeCompare(right.assetTitle);
  });
}

async function clearOverviewItem(item: OverviewItem): Promise<void> {
  if (item.category === 'correction' || item.category === 'estimate' || item.category === 'suggestion' || item.category === 'budget') {
    throw new Error('Review this update in the asset register.');
  }
  const sourceId = encodeURIComponent(item.id.slice(item.id.indexOf(':') + 1));
  const url = item.id.startsWith('maintenance-update:')
    ? `/api/asset-maintenance-status/${sourceId}`
    : item.category === 'maintenance'
      ? `/api/maintenance/${sourceId}/alert`
      : item.category === 'problem'
        ? `/api/asset-issue-notes/${sourceId}`
        : item.category === 'note'
          ? `/api/asset-notes/${sourceId}`
          : '/api/asset-register/license-alert';
  const response = await fetch(url, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(item.category === 'licence'
      ? { status: 'noted', assetId: item.assetId, renewalDate: item.renewalDate }
      : { status: 'noted' }),
  });
  const result = await response.json() as { ok?: boolean; error?: string };
  if (!response.ok || !result.ok) {
    throw new Error(result.error || 'This update could not be cleared. Please try again.');
  }
}

function directAction(item: OverviewItem, actions: RegisterActions | null): (() => void) | null {
  const asset = actions?.byAsset.get(item.assetId);
  if (!asset) return null;
  const id = item.id.slice(item.id.indexOf(':') + 1);
  const category = item.category;
  if (category === 'correction') return () => window.location.assign(buildAssetHref(item.assetId, true));
  if (category === 'budget' && actions?.owner) {
    return () => window.location.assign('/budgets?' + new URLSearchParams({budgetId: id}));
  }
  if (category === 'maintenance' && item.section !== 'recent' && actions?.owner) {
    return () => window.location.assign('/maintenance?' + new URLSearchParams({assetId: item.assetId, maintenanceId: id}));
  }
  if (category === 'problem' || category === 'licence' || category === 'estimate' || category === 'suggestion') {
    return () => asset.open(category, id);
  }
  return null;
}

function categoryLabel(category: OverviewCategory): string {
  if (category === 'maintenance') return 'Maintenance';
  if (category === 'licence') return 'Licensing';
  if (category === 'problem') return 'Problem';
  return 'Note';
}

function overviewViewIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 6h14M5 12h9M5 18h6" />
      <circle cx="18" cy="17" r="2.5" />
    </svg>
  );
}

function assetsViewIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="4" y="4" width="6" height="6" rx="1.5" />
      <rect x="14" y="4" width="6" height="6" rx="1.5" />
      <rect x="4" y="14" width="6" height="6" rx="1.5" />
      <rect x="14" y="14" width="6" height="6" rx="1.5" />
    </svg>
  );
}

function buildAssetHref(assetId: string, review = false): string {
  const url = new URL(window.location.href);
  for (const key of ['convertedAssetId', 'focusAssetId', 'action', 'assetAction', 'valueReview', 'replacementReview']) url.searchParams.delete(key);
  url.searchParams.set('assetId', assetId);
  if (review) url.searchParams.set('action', 'review-update');
  url.hash = `asset-card-${encodeURIComponent(assetId)}`;
  return `${url.pathname}${url.search}${url.hash}`;
}

function assetMeta(item: OverviewItem): string {
  return [
    item.registerName,
    item.umbrellaName,
    item.assetIdentifier ? `Serial / VIN · ${item.assetIdentifier}` : '',
  ].filter(Boolean).join(' • ');
}

function restoreManagedAssetViewElement(element: HTMLElement) {
  if (element.dataset.assetRegisterOverviewManaged !== 'true') return;

  element.hidden = element.dataset.assetRegisterOverviewWasHidden === 'true';

  const previousDisplay = element.dataset.assetRegisterOverviewDisplay ?? '';
  const previousDisplayPriority = element.dataset.assetRegisterOverviewDisplayPriority ?? '';
  if (previousDisplay) {
    element.style.setProperty('display', previousDisplay, previousDisplayPriority);
  } else {
    element.style.removeProperty('display');
  }

  delete element.dataset.assetRegisterOverviewManaged;
  delete element.dataset.assetRegisterOverviewWasHidden;
  delete element.dataset.assetRegisterOverviewDisplay;
  delete element.dataset.assetRegisterOverviewDisplayPriority;
}

function restoreManagedAssetViewSiblings(host: HTMLDivElement | null) {
  if (!host?.parentElement) return;

  let sibling = host.nextElementSibling;
  while (sibling) {
    if (sibling instanceof HTMLElement) {
      restoreManagedAssetViewElement(sibling);
    }
    sibling = sibling.nextElementSibling;
  }
}

function syncAssetViewSiblings(host: HTMLDivElement | null, showAssets: boolean) {
  if (!host?.parentElement) return;

  let sibling = host.nextElementSibling;
  while (sibling) {
    if (sibling instanceof HTMLElement) {
      if (showAssets) {
        restoreManagedAssetViewElement(sibling);
      } else {
        if (sibling.dataset.assetRegisterOverviewManaged !== 'true') {
          sibling.dataset.assetRegisterOverviewManaged = 'true';
          sibling.dataset.assetRegisterOverviewWasHidden = sibling.hidden ? 'true' : 'false';
          sibling.dataset.assetRegisterOverviewDisplay = sibling.style.getPropertyValue('display');
          sibling.dataset.assetRegisterOverviewDisplayPriority = sibling.style.getPropertyPriority('display');
        }

        sibling.hidden = true;
        sibling.style.setProperty('display', 'none', 'important');
      }
    }
    sibling = sibling.nextElementSibling;
  }
}

export default function AssetRegisterOverview() {
  const actions = useContext(Actions);
  const [portalHost, setPortalHost] = useState<HTMLDivElement | null>(null);
  const [activeView, setActiveView] = useState<RegisterContentView>('assets');
  const [assets, setAssets] = useState<OverviewAsset[]>([]);
  const [groups, setGroups] = useState<OverviewGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openItem, setOpenItem] = useState<OverviewItem | null>(null);
  const [clearingId, setClearingId] = useState<string | null>(null);
  const clearingRef = useRef(false);
  const [clearError, setClearError] = useState('');
  const [clearMessage, setClearMessage] = useState('');
  const overviewRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.has('assetId') || params.has('focusAssetId') || params.has('convertedAssetId')) {
        setActiveView('assets');
        window.sessionStorage.setItem(REGISTER_VIEW_STORAGE_KEY, 'assets');
        return;
      }
      const storedView = window.sessionStorage.getItem(REGISTER_VIEW_STORAGE_KEY);
      if (storedView === 'overview' || storedView === 'assets') {
        setActiveView(storedView);
      }
    } catch {
      // Session storage is optional. Defaulting to Assets keeps the register usable.
    }
  }, []);

  useEffect(() => {
    let host: HTMLDivElement | null = null;

    const attachHost = () => {
      const toolbar = document.querySelector<HTMLElement>(`.${registerStyles.toolbar}`);
      if (host?.isConnected) return true;
      if (host && !host.isConnected) host = null;

      const parent = toolbar?.parentElement ?? null;
      if (!toolbar || !parent) return false;

      host = document.createElement('div');
      host.dataset.assetRegisterOverview = 'true';
      parent.insertBefore(host, toolbar);
      setPortalHost(host);
      return true;
    };

    const observer = new MutationObserver(() => {
      void attachHost();
    });

    void attachHost();
    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      restoreManagedAssetViewSiblings(host);
      host?.remove();
    };
  }, []);

  useEffect(() => {
    if (!portalHost?.parentElement) return undefined;

    const parent = portalHost.parentElement;
    const sync = () => syncAssetViewSiblings(portalHost, activeView === 'assets');
    const observer = new MutationObserver(sync);

    sync();
    observer.observe(parent, { childList: true });

    return () => {
      observer.disconnect();
      if (activeView === 'overview') restoreManagedAssetViewSiblings(portalHost);
    };
  }, [activeView, portalHost]);

  const selectView = useCallback((nextView: RegisterContentView) => {
    syncAssetViewSiblings(portalHost, nextView === 'assets');
    setActiveView(nextView);

    try {
      window.sessionStorage.setItem(REGISTER_VIEW_STORAGE_KEY, nextView);
    } catch {
      // Ignore storage failures and keep the in-memory view selection.
    }
  }, [portalHost]);

  const loadOverview = useCallback(async (background = false) => {
    if (background && overviewRequest.current) return;
    overviewRequest.current?.abort();
    const controller = new AbortController();
    overviewRequest.current = controller;
    if (!background) setLoading(true);

    try {
      const registerUrl = window.location.pathname === '/disposed-assets' ? disposedRegisterApiUrl(registerIdFromLocation(window.location)) : buildAssetRegisterApiUrl(registerIdFromLocation(window.location));
      const response = await fetch(registerUrl, {
        signal: controller.signal,
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      const payload = await response.json() as AssetRegisterOverviewResponse;

      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || 'The Asset Register overview could not be loaded.');
      }

      if (controller.signal.aborted) return;
      setError('');
      setAssets(payload.items ?? payload.assets ?? []);
      setGroups(payload.groups ?? []);
    } catch (loadError) {
      if (controller.signal.aborted || background) return;
      setError(loadError instanceof Error ? loadError.message : 'The Asset Register overview could not be loaded.');
    } finally {
      if (overviewRequest.current === controller) {overviewRequest.current = null; setLoading(false);}
    }
  }, []);

  useEffect(() => {
    void loadOverview();
    const refreshOnFocus = () => void loadOverview();
    const removeAsset = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      setAssets(current => current.filter(asset => asset.id !== id));
      // Replace a pending pre-disposal response before it can restore the old count.
      if (overviewRequest.current) void loadOverview();
    };
    window.addEventListener('aim4price:asset-removed', removeAsset);
    window.addEventListener('focus', refreshOnFocus);
    window.addEventListener('aim4price:asset-register-updated', refreshOnFocus);
    window.addEventListener('aim4price:asset-register-refreshed', refreshOnFocus);
    return () => {
      overviewRequest.current?.abort();
      window.removeEventListener('aim4price:asset-removed', removeAsset);
      window.removeEventListener('focus', refreshOnFocus);
      window.removeEventListener('aim4price:asset-register-updated', refreshOnFocus);
      window.removeEventListener('aim4price:asset-register-refreshed', refreshOnFocus);
    };
  }, [loadOverview]);

  useEffect(() => {
    if (activeView !== 'overview') return;
    const refresh = () => { if (document.visibilityState === 'visible') void loadOverview(true); };
    refresh();
    const interval = window.setInterval(refresh, 60000);
    return () => window.clearInterval(interval);
  }, [activeView, loadOverview]);

  async function handleClear(item: OverviewItem) {
    if (clearingRef.current) return;
    clearingRef.current = true;
    setClearingId(item.id);
    setClearError('');
    setClearMessage('');
    try {
      await clearOverviewItem(item);
      // Refresh from the server so older outstanding notes can surface as well.
      overviewRequest.current?.abort();
      setClearMessage(`${item.headline} noted for ${item.assetTitle}.`);
      setOpenItem(null);
      window.dispatchEvent(new Event('aim4price:asset-register-updated'));
    } catch (clearFailure) {
      setClearError(clearFailure instanceof Error ? clearFailure.message : 'This update could not be cleared.');
    } finally {
      clearingRef.current = false;
      setClearingId(null);
    }
  }

  const overviewItems = useMemo(() => buildOverviewItems(assets, groups, actions), [assets, groups, actions]);
  const sections = useMemo(() => areas.map(area => ({
    area, rows: overviewItems.filter(item => item.area === area),
  })), [overviewItems]);
  const attentionCount = useMemo(
    () => overviewItems.filter((item) => item.section === 'needs_attention').length,
    [overviewItems],
  );

  const overviewSwitchDetail = loading
    ? 'Checking updates…'
    : error
      ? 'Updates unavailable'
      : overviewItems.length === 0
        ? 'No open updates'
        : `${overviewItems.length} update${overviewItems.length === 1 ? '' : 's'}${attentionCount ? ` · ${attentionCount} need${attentionCount === 1 ? 's' : ''} attention` : ''}`;

  const assetSwitchDetail = loading
    ? 'Loading register…'
    : error ? 'Assets unavailable' : `${assets.length} asset${assets.length === 1 ? '' : 's'}`;

  if (!portalHost) return null;

  return createPortal(
    <div className={styles.registerViewArea}>
      <div className={styles.viewSwitch} role="group" aria-label="Choose Asset Register view">
        <button
          type="button"
          className={`${styles.viewSwitchButton} ${activeView === 'overview' ? styles.viewSwitchButtonActive : ''}`}
          aria-pressed={activeView === 'overview'}
          data-tooltip="Review maintenance, finances, paperwork and valuations."
          data-tooltip-style="description"
          onClick={() => selectView('overview')}
        >
          <span className={styles.viewSwitchIcon}>{overviewViewIcon()}</span>
          <span className={styles.viewSwitchCopy}>
            <strong>Overview</strong>
            <small>{overviewSwitchDetail}</small>
          </span>
          <span className={styles.viewSwitchChevron} aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" focusable="false"><path d="m9 6 6 6-6 6" /></svg></span>
        </button>

        <button
          type="button"
          className={`${styles.viewSwitchButton} ${activeView === 'assets' ? styles.viewSwitchButtonActive : ''}`}
          aria-pressed={activeView === 'assets'}
          data-tooltip="Browse all assets saved in this register."
          data-tooltip-style="description"
          onClick={() => selectView('assets')}
        >
          <span className={styles.viewSwitchIcon}>{assetsViewIcon()}</span>
          <span className={styles.viewSwitchCopy}>
            <strong>Assets</strong>
            <small>{assetSwitchDetail}</small>
          </span>
          <span className={styles.viewSwitchChevron} aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" focusable="false"><path d="m9 6 6 6-6 6" /></svg></span>
        </button>
      </div>

      {activeView === 'overview' ? (
        <section className={styles.overview} aria-label="Asset Register overview">
          <p className={styles.overviewHint}>Open an item to review it. Acknowledging a reminder keeps the scheduled work open.</p>
          {clearError ? <p className={styles.actionError} role="alert">{clearError}</p> : null}
          <span className={styles.screenReaderStatus} role="status">{clearMessage}</span>
          {actions?.owner && actions.budgetState === 'error' && (
            <div className={styles.stateCard} role="alert">
              <strong>Budget warnings could not be checked.</strong>
              <button type="button" className={styles.retryButton} onClick={() => window.dispatchEvent(new Event('aim4price:cost-ledger-updated'))}>Retry budgets</button>
            </div>
          )}
          {loading ? (
            <div className={`${styles.stateCard} ${styles.loadingCard}`} role="status">
              <span className={styles.loadingDot} aria-hidden="true" />
              <div>
                <strong>Checking the register</strong>
                <p>Checking for updates across your assets.</p>
              </div>
            </div>
          ) : error ? (
            <div className={`${styles.stateCard} ${styles.errorCard}`} role="alert">
              <div>
                <strong>Overview unavailable</strong>
                <p>{error}</p>
              </div>
              <button type="button" className={styles.retryButton} onClick={() => void loadOverview()}>
                Retry
              </button>
            </div>
          ) : overviewItems.length === 0 && actions?.owner && actions.budgetState === 'loading' ? (
            <p role="status">Checking budgets…</p>
          ) : overviewItems.length === 0 ? (
            <div className={`${styles.stateCard} ${styles.clearCard}`}>
              <span className={styles.clearIcon} aria-hidden="true">✓</span>
              <div>
                <strong>No open updates to show</strong>
                <p>Acknowledged updates remain in the asset history. Scheduled work stays open.</p>
              </div>
            </div>
          ) : (
            sections.map(({area, rows}) => rows.length ? (
              <section key={area} className={styles.updateGroup} aria-label={area}>
                <h2 className={styles.areaTitle}>{area} <span>({rows.length})</span></h2>
                <div className={registerStyles.assetList}>
                  {rows.map(item => {
                    const open = directAction(item, actions);
                    const details = () => {setClearError(''); setOpenItem(item);};
                    const reminder = item.category === 'licence' || item.category === 'maintenance';
                    const context = [item.registerName, item.umbrellaName, item.assetIdentifier].filter(Boolean).join(' · ');
                    return <RegisterUpdateCard key={JSON.stringify([item.assetId, item.id])} category={item.category} title={item.assetTitle}
                      preview={[overviewPreview(item), item.meta, context].filter(Boolean).join(' · ')}
                      openLabel={`Open ${item.headline} for ${item.assetTitle}`}
                      navigates={!!open && (item.category === 'correction' || item.category === 'budget' || item.category === 'maintenance')}
                      onOpen={open ?? details}
                      removal={open && reminder ? <button type="button" className={styles.detailsButton}
                        aria-label={`Details for ${item.headline} on ${item.assetTitle}`} onClick={details}>Details</button> : undefined} />;
                  })}
                </div>
              </section>
            ) : null)
          )}
        </section>
      ) : null}
      {openItem && createPortal(
        <LeadActionDialog
          title={openItem.assetTitle}
          assetTitle={openItem.headline}
          assetSubtitle={assetMeta(openItem)}
          className={`${messageStyles.dialog} ${styles.overviewDialog}`}
          busy={clearingId !== null}
          onClose={() => setOpenItem(null)}
          closeLabel="Close overview message"
          footer={<div className={styles.messageActions}>
            <a className={styles.messageAssetLink} href={buildAssetHref(openItem.assetId)}
              aria-disabled={clearingId !== null}
              onClick={event => {
                if (clearingId !== null) { event.preventDefault(); return; }
                setOpenItem(null); selectView('assets');
              }}>Go to asset</a>
            <button type="button" className={styles.messageNotedButton}
              disabled={clearingId !== null} onClick={() => void handleClear(openItem)}>
              {clearingId === openItem.id ? 'Saving…' : 'Noted'}
            </button>
          </div>}
        >
          <div className={styles.messagePanel}>
            <div className={styles.messageContext}>
              <span className={styles.messageCategory}>{categoryLabel(openItem.category)}</span>
              <span className={styles.messageStatus}>{openItem.status}</span>
            </div>
            <p>{openItem.detail}</p>
            {openItem.meta ? <small>{openItem.meta}</small> : null}
          </div>
          <p className={styles.messageHint}>Noted removes this update from Overview and keeps its history. Scheduled work stays open.</p>
          {clearError ? <p className={styles.actionError} role="alert">{clearError}</p> : null}
        </LeadActionDialog>, document.body
      )}
    </div>,
    portalHost,
  );
}

