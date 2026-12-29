import type { SVGProps } from 'react';

export function IconBase(props: SVGProps<SVGSVGElement>) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props} />;
}

export function ChevronDownIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="m6 9 6 6 6-6" />
    </IconBase>
  );
}

export function ManageCostIcon(props: SVGProps<SVGSVGElement>) {
  return <IconBase {...props}><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.38a2 2 0 0 0-.73-2.73l-.15-.09a2 2 0 0 1-1-1.74v-.51a2 2 0 0 1 1-1.72l.15-.1a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2Z" /><circle cx="12" cy="12" r="3" /></IconBase>;
}

export function LinkedAssetIcon(props: SVGProps<SVGSVGElement>) {
  return <IconBase {...props}><rect x="4" y="7" width="16" height="13" rx="3" /><path d="M9 7V4h6v3M9 12h6" /></IconBase>;
}

export function ReportFileIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="M6 2.75h8l4 4V21.25H6z" />
      <path d="M14 2.75v4h4" />
      <path d="M9 11h6" />
      <path d="M9 15h6" />
      <path d="M9 19h4" />
    </IconBase>
  );
}

export function BudgetChoiceIcon({ kind }: { kind: 'all' | 'specific' | 'separate' | 'shared' | 'monthly' | 'annual' }) {
  if (kind === 'all') return <IconBase><path d="M5 3h14v18H5zM9 8h6M9 12h6M9 16h4" /></IconBase>;
  if (kind === 'specific') return <IconBase><path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 17l2.5 2.5L22 14" /></IconBase>;
  const cube = <path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10" />;
  if (kind === 'separate') return <IconBase>{cube}</IconBase>;
  if (kind === 'shared') return (
    <IconBase viewBox="0 0 48 48" strokeWidth="2.5">
      <g transform="translate(12)">{cube}</g>
      <g transform="translate(1 23)">{cube}</g>
      <g transform="translate(23 23)">{cube}</g>
    </IconBase>
  );
  return (
    <IconBase strokeWidth="1.7">
      <rect x="3" y="4" width="18" height="18" rx="3" />
      <path d="M7 2v4m10-4v4M3 9h18" />
      {kind === 'monthly'
        ? <path d="M8 13h.2m3.8 0h.2m3.8 0h.2M8 17h.2m3.8 0h.2m3.8 0h.2" strokeWidth="2.3" />
        : <path d="M15.5 14A3.8 3.8 0 1 0 15 18m1-6v3h-3" />}
    </IconBase>
  );
}
