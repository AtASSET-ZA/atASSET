import type { CardKey } from '../../lib/workspace-navigation';

const ledger = <path d="M12 6Q10 3 7 3H3a1.5 1.5 0 0 0-1.5 1.5V19H7q3 0 5 2 2-2 5-2h5.5V4.5A1.5 1.5 0 0 0 21 3h-4q-3 0-5 3v15M5 7h3.5M5 11h3.5M5 15h3.5M15.5 7H19m-3.5 4H19m-3.5 4H19"/>;
const shop = <path d="M3 11.65V20a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1V11.65M9 21v-5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v5M4 3h16l3 6a2.75 2.75 0 0 1-5.5 0A2.75 2.75 0 0 1 12 9a2.75 2.75 0 0 1-5.5 0A2.75 2.75 0 0 1 1 9L4 3Zm4 0L6.5 9M12 3v6m4-6 1.5 6"/>;

const icons = {
  registers: <>
    <path d="M1.5 11a2 2 0 0 1 2-2H8l2.5 2.5h5a2 2 0 0 1 2 2v6.25a2 2 0 0 1-2 2h-12a2 2 0 0 1-2-2Z"/>
    <path d="M4 9V7.5a2 2 0 0 1 2-2h4.5L13 8h5a2 2 0 0 1 2 2v6.25a2 2 0 0 1-2 2h-.5"/>
    <path d="M6.5 5.5V4a2 2 0 0 1 2-2H13l2.5 2.5h5a2 2 0 0 1 2 2v6.25a2 2 0 0 1-2 2H20"/>
  </>,
  value: <>
    <path d="M2.6 13.1 13.1 2.6a2 2 0 0 1 1.42-.6H20a2 2 0 0 1 2 2v5.48a2 2 0 0 1-.6 1.42L10.9 21.4a2 2 0 0 1-2.83 0L2.6 15.93a2 2 0 0 1 0-2.83Z"/>
    <circle cx="16.75" cy="7.25" r="1.85"/>
  </>,
  map: <><path d="m11 6-3-1-7 2v15l7-2 7 2 8-2V5l-3 1M8 5v15m7-5v7M20 6c0 3-5 8-5 8s-5-5-5-8a5 5 0 0 1 10 0Z"/><circle cx="15" cy="6" r="1.6"/></>,
  maintenance: <path d="M21.6 5.7 17 10.3 13.7 7l4.6-4.6A6.8 6.8 0 0 0 9.1 11L2 18.1a2.75 2.75 0 0 0 3.9 3.9l7.1-7.1a6.8 6.8 0 0 0 8.6-9.2Z"/>,
  fuel: <>
    <path d="M3 2l3 2 3-2 3 2 3-2 3 2 3-2v20l-3-2-3 2-3-2-3 2-3-2-3 2Z"/>
    <path d="M7 8h10M7 12h5m4 0h1M7 16h5m4 0h1"/>
  </>,
  storage: <>
    <ellipse cx="12" cy="5" rx="10" ry="3.25"/>
    <path d="M2 5v14c0 1.8 4.48 3.25 10 3.25S22 20.8 22 19V5"/>
    <path d="M2 11h3.5M2 14.5h2.25M2 18h3.5"/>
    <path d="M16.75 16.25a3.25 3.25 0 0 1-6.5 0c0-1.65 2.1-4.05 3.25-5.5 1.15 1.45 3.25 3.85 3.25 5.5Z"/>
  </>,
  costs: ledger,
  budgets: <path d="M11 2a10 10 0 1 0 10 10H11ZM14 1v8h8a8 8 0 0 0-8-8Z"/>,
  documents: <>
    <path d="M5 5.5h7l5.5 5.5v9.5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2Z"/>
    <path d="M12 5.5V11h5.5M6.5 14.5H14M6.5 18H12M6.5 5.5V3.75a2 2 0 0 1 2-2H19a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-1.5"/>
  </>,
  marketplace: shop,
  discovery: <><circle cx="12" cy="12" r="10.5"/><path d="m17.5 6.5-3.4 7.6-7.6 3.4 3.4-7.6Z"/></>,
  account: <>
    <circle cx="12" cy="6.75" r="5"/>
    <path d="M3 22v-1a6 6 0 0 1 6-6h6a6 6 0 0 1 6 6v1Z"/>
  </>,
  businessCosts: ledger,
  showroom: <path d="M2 21V8l10-6 10 6v13H2ZM6 21V10h12v11M6 14h12M12 14v7"/>,
  shared: <>
    <path d="m7.7 10.65 8.6-4.3m-8.6 7 8.6 4.3"/>
    <circle cx="5" cy="12" r="3"/><circle cx="19" cy="5" r="3"/><circle cx="19" cy="19" r="3"/>
  </>,
  parts: <path d="m12 1 10 5.5v11L12 23 2 17.5v-11Zm0 22V12L2 6.5M12 12l10-5.5M7 4l10 5.5v4"/>,
  tracking: <>
    <circle cx="12" cy="13.75" r="8.75"/>
    <path d="M9 1.5h6M12 1.5V5m6.25 2.5 2-2M12 9v4.75l3 1.75"/>
  </>,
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
