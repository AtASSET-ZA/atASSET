import { isMiddlemanAccountSubtype } from './middleman-account';

export type WorkspaceRole = 'owner' | 'business' | 'middleman';

export function isCurrentManagePage(href: string, pathname: string, searchParams: Pick<URLSearchParams, 'get'>) {
  const destination = new URL(href, 'https://atasset.invalid');
  if (destination.pathname.replace(/\/$/, '') !== pathname.replace(/\/$/, '')) return false;
  for (const [key, value] of destination.searchParams) {
    if (searchParams.get(key) !== value) return false;
  }
  return true;
}

export function workspaceRole(accountType?: string | null, subtype?: string | null, plan?: string | null): WorkspaceRole | null {
  if (accountType === 'owner') return 'owner';
  if (accountType === 'dealer' && isMiddlemanAccountSubtype(subtype)) return 'middleman';
  if (plan === 'free' || accountType === 'business') return 'business';
  if (accountType === 'dealer') return 'business';
  return null;
}

export function receivedAssetsHref(accountType?: string | null, plan?: string | null) {
  if (accountType === 'business') return '/business';
  return plan === 'free' ? '/shared-enquiries' : '/leads';
}

export function workspaceHeader(role: WorkspaceRole, receivedHref: string) {
  const primary = {
    owner: {key:'asset-register', href:'/asset-register', label:'Asset Register'},
    business: {key:'leads', href:receivedHref, label:'Shared Assets'},
    middleman: {key:'marketplace', href:'/marketplace', label:'Marketplace'},
  } as const;
  const workspace = {key:'workspace', href:'/workspace', label:'Workspace'} as const;
  return [
    {key:'home', href:'/', label:'Home'},
    ...(role === 'middleman' ? [workspace, primary.middleman] : [primary[role], workspace]),
    {key:'valuation', href:'/valuation', label:'Value Asset'},
  ] as const;
}

const cards = {
  value: ['Value Asset','/valuation'],
  marketplace: ['Marketplace','/marketplace/browse'],
  discovery: ['Discovery','/asset-discovery'],
  registers: ['Manage Asset Registers','/asset-registers'],
  map: ['Asset Map','/asset-map'],
  maintenance: ['Maintenance','/maintenance'],
  costs: ['Cost Ledger','/my-invoices?view=costs'],
  budgets: ['Budgets','/budgets'],
  fuel: ['Fuel Slips','/fuel?view=slips'],
  storage: ['Fuel Storage','/fuel?view=storage'],
  documents: ['Documents','/documents'],
  shared: ['Shared Assets','/leads'],
  parts: ['Parts & Stocklists','/parts'],
  tracking: ['Maintenance Tracking','/tracking'],
  businessCosts: ['Cost Ledger','/dealer-costs'],
  showroom: ['My Showroom','/my-showroom'],
  template: ['Advert Template','/ad-studio?mode=template'],
  advert: ['Create Advert','/ad-studio?mode=create'],
  account: ['My Account','/account'],
} as const;
export type CardKey = keyof typeof cards;
const inventories: Record<WorkspaceRole, CardKey[]> = {
  owner: ['registers','value','map','maintenance','fuel','storage','costs','budgets','documents','marketplace','discovery','account'],
  business: ['shared','value','registers','tracking','parts','businessCosts','documents','marketplace','discovery','showroom','advert','template','account'],
  middleman: ['marketplace','discovery','showroom','value','template','advert','account'],
};
const freeCards = new Set<CardKey>(['shared','value','marketplace','discovery','account']);
// Defaults control presentation only. Entitlements stay with the existing plan and route checks.
function businessDefaults(subtype?: string | null): readonly CardKey[] {
  switch (subtype) {
    case 'machinery-dealer':
    case 'motor-dealer':
      return inventories.business;
    case 'parts-supplier':
      return ['shared','parts','registers','documents','marketplace','discovery','account'];
    case 'equipment-rental':
      return ['shared','registers','value','tracking','businessCosts','documents','discovery','account'];
    case 'transport-logistics':
      return ['shared','registers','tracking','businessCosts','documents','account'];
    case 'valuation-inspection':
      return ['shared','value','documents','registers','account'];
    case 'fuel-supplier':
      return ['shared','registers','businessCosts','documents','account'];
    case 'gps-telematics':
      return ['shared','registers','tracking','documents','account'];
    case 'maintenance-services':
      return ['shared','value','registers','tracking','parts','businessCosts','documents','account'];
    case 'auctioneer':
      return ['shared','value','registers','marketplace','discovery','showroom','template','advert','documents','account'];
    case 'accounting-services':
      return ['shared','value','registers','businessCosts','documents','account'];
    case 'licensing-services':
      return ['shared','documents','registers','value','account'];
    default:
      return ['shared','value','registers','documents','account'];
  }
}

export function workspaceCards(role: WorkspaceRole, free: boolean, receivedHref: string, subtype?: string | null) {
  const defaults = role === 'business' ? businessDefaults(subtype) : inventories[role];
  const keys = [...defaults, ...inventories[role].filter(key => !defaults.includes(key))];
  return keys.map(key => {
    const [label,href] = cards[key];
    return {
      key, label,
      href: key === 'shared' ? receivedHref : href,
      locked: role !== 'business' && free && !freeCards.has(key),
      hiddenByDefault: !defaults.includes(key),
    };
  });
}

export type WorkspaceCard = ReturnType<typeof workspaceCards>[number];

export function visibleWorkspaceCards(cards: readonly WorkspaceCard[], hidden: readonly string[]) {
  return cards.filter(card => !hidden.includes(card.key));
}

// Only carry the register selection between pages. Document filters, edit actions
// and account-specific parameters belong to the page that received them.
export function disposedNavigation(pathname: string, params: Pick<URLSearchParams, 'get'>) {
  const inAccount = pathname === '/account' || pathname.startsWith('/account/');
  if (pathname !== '/disposed-assets' && pathname !== '/disposed-assets/documents'
    && !(inAccount && params.get('workspace') === 'disposed')) return null;

  const selection = new URLSearchParams();
  const id = params.get('registerId');
  const scope = params.get('scope');
  if (id) selection.set('registerId', id);
  else if (scope === 'combined' || scope === 'business') selection.set('scope', scope);

  const query = selection.toString();
  const suffix = query ? '?' + query : '';
  return {
    assets: '/disposed-assets' + suffix,
    documents: '/disposed-assets/documents' + suffix,
    accountQuery: '?workspace=disposed' + (query ? '&' + query : ''),
  };
}
