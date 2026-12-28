import type { CardKey } from '../../lib/workspace-navigation';

const ledger = <path d="M12 6Q10 3 7 3H3a1.5 1.5 0 0 0-1.5 1.5V19H7q3 0 5 2 2-2 5-2h5.5V4.5A1.5 1.5 0 0 0 21 3h-4q-3 0-5 3v15M5 7h3.5M5 11h3.5M5 15h3.5M15.5 7H19m-3.5 4H19m-3.5 4H19"/>;
const shop = <path d="M3 10v10a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1V10M9 21v-5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v5M4 3h16l3 6a2.75 2.75 0 0 1-5.5 0A2.75 2.75 0 0 1 12 9a2.75 2.75 0 0 1-5.5 0A2.75 2.75 0 0 1 1 9L4 3Zm4 0L6.5 9M12 3v6m4-6 1.5 6"/>;

const icons = {
  registers: <path d="M1 11a2 2 0 0 1 2-2h5l2 2h6a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2ZM4 9V7q0-1.5 1.5-1.5H11l2 2h6q1.5 0 1.5 1.5v8H18M7 5.5V4q0-2 2-2h5l2 2h5q2 0 2 2v8h-2.5"/>,
  value: <><path d="M13 2h6l3 3v6L11 22a2 2 0 0 1-3 0l-6-6a2 2 0 0 1 0-3Z"/><circle cx="16.8" cy="7.2" r="1.7"/></>,
  map: <><path d="m11 6-3-1-7 2v15l7-2 7 2 8-2V5l-3 1M8 5v15m7-5v7M20 6c0 3-5 8-5 8s-5-5-5-8a5 5 0 0 1 10 0Z"/><circle cx="15" cy="6" r="1.6"/></>,
  maintenance: <path d="M21.6 5.7 17 10.3 13.7 7l4.6-4.6A6.8 6.8 0 0 0 9.1 11L2 18.1a2.75 2.75 0 0 0 3.9 3.9l7.1-7.1a6.8 6.8 0 0 0 8.6-9.2Z"/>,
  fuel: <path d="M3.5 3.5 5.6 2l2.2 1.5L10 2l2 1.5L14 2l2.2 1.5L18.4 2l2.1 1.5v17L18.4 22l-2.2-1.5L14 22l-2-1.5-2 1.5-2.2-1.5L5.6 22l-2.1-1.5ZM7 8h10M7 12h6m3 0h1M7 16h6"/>,
  storage: <><ellipse cx="12" cy="5" rx="11" ry="3.5"/><path d="M1 5v14a11 3.5 0 0 0 22 0V5M4 7.5v14M7 8v14M4 11l3 1m-3 2 3 1m-3 2 3 1m11-2a2.75 2.75 0 1 1-5.5 0c0-1.5 2.75-5 2.75-5S18 14.5 18 16Z"/></>,
  costs: ledger,
  budgets: <path d="M11 2a10 10 0 1 0 10 10H11ZM14 1v8h8a9 9 0 0 0-8-8Z"/>,
  documents: <path d="M4 5h9l5 5v11q0 1-1 1H4q-2 0-2-2V7q0-2 2-2Zm9 0v5h5M6 11h4m-4 4h8m-8 3h8M7 5V2h10l5 5v11h-4M17 2v5h5"/>,
  marketplace: shop,
  discovery: <><circle cx="12" cy="12" r="10.5"/><path d="m17.5 6.5-3.4 7.6-7.6 3.4 3.4-7.6Z"/></>,
  account: <><circle cx="12" cy="7" r="5.25"/><path d="M2.5 22a9.5 9.5 0 0 1 19 0Z"/></>,
  businessCosts: ledger,
  showroom: shop,
  shared: <><circle cx="5" cy="12" r="3"/><circle cx="19" cy="5" r="3"/><circle cx="19" cy="19" r="3"/><path d="m8 11 8-5m-8 7 8 5"/></>,
  parts: <path d="m12 1 10 5.5v11L12 23 2 17.5v-11Zm0 22V12L2 6.5M12 12l10-5.5M7 4l10 5.5v4"/>,
  tracking: <><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></>,
  template: <><rect x="2" y="3" width="20" height="18" rx="2"/><path d="M2 9h20M9 9v12"/></>,
  advert: <path d="M2 9h5l14-6v18L7 15H2ZM7 9v6m-3 0 2 6h4l-2-5"/>,
  customise: <path d="M2 5h10m6 0h4M2 12h4m6 0h10M2 19h11m6 0h3M18 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm-6 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm7 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z"/>,
} satisfies Record<CardKey | 'customise', React.ReactNode>;

export default function WorkspaceIcon({ name }: { name: keyof typeof icons }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth={name === 'customise' ? 2 : 1.35} strokeLinecap="round" strokeLinejoin="round">
    {icons[name]}
  </svg>;
}
