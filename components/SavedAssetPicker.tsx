import { useEffect, useRef, type ReactNode } from 'react';
import styles from './AssetPicker.module.css';

type Props = {
  titleId: string;
  title: string;
  description: string;
  searchLabel: string;
  search: string;
  onSearch: (search: string) => void;
  onCancel: () => void;
  onExit?: () => void;
  listClassName?: string;
  className: string;
  children: ReactNode;
  cancelLabel?: string;
  toolbarActions?: ReactNode;
  closeControl?: ReactNode;
  selectionActions?: ReactNode;
  confirmAction?: ReactNode;
};

export function SavedAssetSelectionRow({ selected, included, onToggle, children }: {
  selected: boolean; included: boolean; onToggle: () => void; children: ReactNode;
}) {
  return <label className={styles.paperworkRow} data-asset-choice-row="true" data-asset-choice-selected={selected}>
    <input className={styles.checkbox} type="checkbox" checked={selected} disabled={included} onChange={onToggle} />
    <span data-asset-choice-copy="true">{children}</span>
    <span data-asset-choice-value="true">
      <span className={styles.select + ' ' + styles.multi}>
        <i aria-hidden="true">{selected ? '✓' : ''}</i>
        <strong>{included ? 'Included' : selected ? 'Selected' : 'Select'}</strong>
      </span>
    </span>
  </label>;
}

export default function SavedAssetPicker({
  titleId, title, description, searchLabel, search, onSearch, onCancel, onExit, listClassName,
  className, children, selectionActions, confirmAction, toolbarActions, closeControl, cancelLabel = 'Cancel',
}: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const trigger = document.activeElement;
    heading.current?.focus({ preventScroll: true });
    return () => {
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        event.preventDefault();
        onCancel();
        return;
      }
      if (event.key !== 'Tab' || !dialog.current) return;
      const controls = dialog.current.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)');
      const first = controls[0];
      const last = controls[controls.length - 1];
      const focus = document.activeElement;
      const outside = !dialog.current.contains(focus);
      if (event.shiftKey && (outside || focus === first || focus === heading.current)) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && (outside || focus === last)) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener('keydown', handleKey, true);
    return () => document.removeEventListener('keydown', handleKey, true);
  }, [onCancel]);

  return (
    <div ref={dialog} className={className + ' ' + styles.modal} data-asset-choice-surface="true" data-asset-choice-modal="true"
      role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={titleId + '-help'}>
      <div data-asset-choice-header="true">
        <div>
          <h2 id={titleId} tabIndex={-1} ref={heading}>{title}</h2>
          <p id={titleId + '-help'}>{description}</p>
        </div>
        {closeControl ?? <button type="button" aria-label="Close" data-modal-close="true" onClick={onExit ?? onCancel}>×</button>}
      </div>
      <div data-asset-choice-toolbar="true">
        <input value={search} onChange={event => onSearch(event.target.value)}
          aria-label={searchLabel} placeholder={searchLabel + '...'} />
        {toolbarActions}
        <button type="button" onClick={() => onSearch('')}>Clear</button>
      </div>
      <div data-asset-choice-list="true" className={listClassName}>{children}</div>
      <div data-asset-choice-footer="true">
        {selectionActions}
        <button type="button" onClick={onCancel}>{cancelLabel}</button>
        {confirmAction}
      </div>
    </div>
  );
}
