'use client';

import { useState } from 'react';
import InsideShareDialog from './InsideShareDialog';
import SavedAssetPicker from '../SavedAssetPicker';
import AssetChooseIcon from '../AssetChooseIcon';
import AssetPickerDetail from '../AssetPickerDetail';
import AssetSerialNumber from '../AssetSerialNumber';
import picker from '../AssetPicker.module.css';
import base from './ShareDestinationDialog.module.css';
import styles from './RegisterScope.module.css';

export type RegisterSelection = { kind: 'all' } | { kind: 'filtered' | 'selected'; ids: string[] };

export function selectedRows<T extends { id: string }>(rows: T[], scope: RegisterSelection) {
  if (scope.kind === 'all') return rows;
  const ids = new Set(scope.ids);
  return rows.filter(row => ids.has(row.id));
}

export function scopeLabel(scope: RegisterSelection, count: number) {
  return (scope.kind === 'all' ? 'All assets' : scope.kind === 'filtered' ? 'Filtered assets' : 'Selected assets') + ' (' + count + ')';
}

type Row = { id: string; title: string; serialNumber?: string | null };
export default function RegisterScope<T extends Row>({ rows, filtered, onSelect, onClose, search, detail, category, action, showFiltered = false, initialPicker = false }: {
  rows: T[];
  filtered?: T[];
  onSelect: (selection: RegisterSelection) => void;
  onClose: () => void;
  search: (rows: T[], term: string) => T[];
  detail: (row: T) => string;
  category: (row: T) => string;
  action: 'share' | 'download';
  initialPicker?: boolean;
  showFiltered?: boolean;
}) {
  const [picking, setPicking] = useState(initialPicker);
  const [term, setTerm] = useState('');
  const matching = showFiltered && filtered?.length ? filtered : undefined;
  if (!picking) return <InsideShareDialog titleId="register-scope-title" title="Choose assets"
    subtitle="" closeLabel="Close asset selection" onClose={onClose}
    columns={matching ? 3 : 2}
    options={[
      ...(matching ? [{
        id: 'filtered', title: `Filtered assets (${matching.length})`,
        description: 'Include matching assets across all pages.',
        icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
          <path d="M3 4h18l-7 8v6l-4 2v-8z" />
        </svg>,
        onSelect: () => onSelect({kind:'filtered', ids:matching.map(row => row.id)}),
      }] : []),
      {
        id: 'all', title: 'All Assets',
        description: rows.length === 1 ? 'Include the only asset in this register.' : `Include all ${rows.length} assets in this register.`,
        icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          {[3, 14].flatMap(x => [3, 14].map(y => <rect key={x+'-'+y} x={x} y={y} width="7" height="7" rx="1.5" />))}
        </svg>,
        onSelect: () => onSelect({kind: 'all'}),
      },
      {
        id: 'specific', tone: 'outside', title: 'Specific Asset', description: 'Search for and select one asset.',
        icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="10" cy="10" r="8" /><path d="m16 16 6 6M6 8l4-2 4 2v4l-4 2-4-2zM6 8l4 2 4-2m-4 2v4" />
        </svg>,
        onSelect: () => setPicking(true),
      },
    ]} />;

  const matches = search(rows, term);
  // An exact name or serial should precede incidental matches in dates and readings.
  const query = term.trim().toLowerCase();
  const exact = (row: T) => row.title.toLowerCase() === query || row.serialNumber?.toLowerCase() === query;
  const visible = query ? [...matches].sort((a, b) => Number(exact(b)) - Number(exact(a))) : matches;
  function back() {
    setTerm('');
    setPicking(false);
  }
  return <div className={base.overlay} data-website-overlay>
    <div className={base.backdrop} data-website-overlay onClick={back} />
    <SavedAssetPicker className={styles.picker} titleId="register-specific-title" title="Choose Saved Asset"
      description={action === 'share' ? 'Select an asset to share.' : 'Select an asset to download.'} searchLabel="Search assets" search={term} onSearch={setTerm}
      cancelLabel="Back" onCancel={back} onExit={onClose}
      selectionActions={filtered && filtered.length > 0 && <button type="button"
        onClick={() => onSelect({kind:'filtered', ids:filtered.map(row => row.id)})}>
        Use filtered assets ({filtered.length})
      </button>}>
      {visible.length ? visible.map(row => {
        const meta = detail(row);
        return <button type="button" data-asset-choice-row="true" key={row.id}
          onClick={() => onSelect({kind:'selected', ids:[row.id]})}>
          <span data-asset-choice-copy="true">
            <strong>{row.title}</strong>
            {meta && <small data-asset-choice-meta="true">{meta}</small>}
            <AssetPickerDetail>{category(row)}</AssetPickerDetail>
            <AssetSerialNumber value={row.serialNumber} />
          </span>
          <span data-asset-choice-value="true"><AssetChooseIcon /></span>
        </button>;
      }) : <p className={picker.empty}>No matching assets found.</p>}
    </SavedAssetPicker>
  </div>;
}
