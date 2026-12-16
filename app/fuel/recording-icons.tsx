import type { SVGProps } from 'react';
import styles from './page.module.css';

function IconBase(props: SVGProps<SVGSVGElement>) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props} />;
}

export function StorageFieldIcon({ kind }: { kind: 'name' | 'fuel' | 'capacity' | 'stock' | 'reorder' | 'location' | 'pin' | 'notes' }) {
  const paths = {
    name: <><ellipse cx="12" cy="5" rx="7" ry="3" /><path d="M5 5v14c0 4 14 4 14 0V5M5 12c0 4 14 4 14 0" /></>,
    fuel: <path d="M12 3s-7 8-7 12a7 7 0 0 0 14 0c0-4-7-12-7-12ZM9 15a3 3 0 0 0 3 3" />,
    capacity: <><rect x="6" y="3" width="12" height="18" rx="2" /><path d="M6 7h5M6 12h4M6 17h5" /></>,
    stock: <><path d="M5 3v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V3M5 12c3-3 11 3 14 0" /><path d="M9 16h6" /></>,
    reorder: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></>,
    location: <><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></>,
    pin: <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" /></>,
    notes: <><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h5" /></>,
  };
  return <IconBase className={styles.storageFieldIcon} strokeWidth="1.7">{paths[kind]}</IconBase>;
}

export function FuelSlipDetailIcon({kind}: {kind: 'pump' | 'receipt' | 'attachment' | 'target' | 'card' | 'work' | 'updated' | 'reference' | 'transaction' | 'supplier' | 'calendar' | 'operator' | 'gauge'}) {
  const paths = {
    pump: <path d="M3 21h12M5 21V3h9v18M5 10h9m0 2h2a2 2 0 0 1 2 2v3a2 2 0 0 0 4 0V8l-4-4" />,
    receipt: <path d="M4 22V3h16v19l-4-3-4 3-4-3-4 3ZM8 7h8M8 11h8M8 15h4" />,
    attachment: <path d="m21.44 11.05-9.19 9.19a6.5 6.5 0 0 1-9.19-9.19l9.19-9.19a4.33 4.33 0 0 1 6.13 6.13l-9.2 9.19a2.17 2.17 0 0 1-3.06-3.06l8.48-8.48" />,
    supplier: <><path d="M3 10h18L19 3H5zM5 10v11h14V10M9 21v-7h6v7" /></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4m10-4v4M3 11h18M7 15h3m4 0h3" /></>,
    operator: <><circle cx="12" cy="7" r="4" /><path d="M4 21v-3a8 8 0 0 1 16 0v3Z" /></>,
    gauge: <><path d="M4 19a10 10 0 1 1 16 0ZM12 14l5-6M6 12H4M12 6V4M20 12h-2" /></>,

    target: <><rect x="4" y="6" width="16" height="15" rx="2"/><path d="M9 6V3h6v3M8 11h8M8 15h5"/></>,
    card: <><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/></>,
    work: <><rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V3h8v4M3 12h18M10 12v3h4v-3"/></>,
    updated: <><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></>,
    reference: <><path d="M14 3H5v18h14V8zM14 3v5h5M8 12h8m-8 4h6"/></>,
    transaction: <><path d="M4 7h16m-4-4 4 4-4 4M20 17H4m4-4-4 4 4 4"/></>,
  };
  return <IconBase className={styles.fuelSlipDetailIcon} strokeWidth="1.6" focusable="false">{paths[kind]}</IconBase>;
}

export function ActivityNextIcon() {
  return <IconBase><path d="M4 12h16m-7-7 7 7-7 7" /></IconBase>;
}
