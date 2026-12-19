'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { maxEntries, type Column, type FuelRow } from '../../lib/fuel-sheet';
import ShareModalCloseButton from '../../components/asset-register/ShareModalCloseButton';
import parts from '../dealer/parts/parts.module.css';
import css from './fuel-sheet.module.css';

export type SheetTool = 'add' | 'columns' | 'bulk' | number;
export function optionalColumn(key: Column, slips: boolean) {
  return (
    key === 'notes' ||
    key === 'time' ||
    (slips &&
      [
        'slipNumber',
        'transactionNumber',
        'paymentMethod',
        'cardType',
        'cardLast4',
        'supplierVatNumber',
        'vatIncluded',
        'vatRate',
        'vatAmount',
        'merchantNumber',
        'terminalNumber',
        'siteNumber',
      ].includes(key))
  );
}

type Props = {
  tool: SheetTool;
  columns: Column[];
  hidden: Column[];
  labels: Partial<Record<Column, string>>;
  options: Partial<Record<Column, string[]>>;
  rows: FuelRow[];
  selected: number[];
  onClose: () => void;
  onVisibility: (hidden: Column[]) => void;
  onApply: (key: Column, value: string) => void;
  onDuplicate: (i: number) => void;
  onRemove: (i: number) => void;
  onFocus: (i: number) => void;
};

export default function FuelSheetTools({
  tool,
  columns,
  hidden,
  labels,
  options,
  rows,
  selected,
  onClose,
  onVisibility,
  onApply,
  onDuplicate,
  onRemove,
  onFocus,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const [draft, setDraft] = useState(hidden);
  const [key, setKey] = useState<Column>(hidden.includes('date') ? 'serial' : 'date');
  const [value, setValue] = useState('');
  const title =
    typeof tool === 'number'
      ? 'Row ' + (tool + 1)
      : tool === 'bulk'
        ? 'Bulk edit'
        : tool === 'add'
          ? 'Add column'
          : 'Manage columns';
  const count = selected.length || rows.length;
  const targets = selected.length ? 'selected' : 'all';
  const visible = columns.filter((k) => !hidden.includes(k));
  return createPortal(
    <dialog
      ref={dialog}
      className={parts.modal + ' ' + parts.sheetToolDialog + ' ' + css.tool}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <header className={parts.sheetToolHeader}>
        <div>
          <h2>{title}</h2>
          {tool === 'bulk' && (
            <p>
              Replace one field in {targets} {count} {count === 1 ? 'row' : 'rows'}.
            </p>
          )}
          {tool === 'columns' && <p>Hidden fields keep their values and appear at review.</p>}
        </div>
        <ShareModalCloseButton aria-label="Close sheet tools" onClick={onClose} />
      </header>
      <div className={parts.sheetToolBody}>
        {typeof tool === 'number' ? (
          <div className={css.actions}>
            <button onClick={() => onFocus(tool)}>Edit row</button>
            <button disabled={rows.length >= maxEntries} onClick={() => onDuplicate(tool)}>
              Duplicate row
            </button>
            <button className={css.remove} onClick={() => onRemove(tool)}>
              Remove row
            </button>
          </div>
        ) : tool === 'bulk' ? (
          <>
            <label>
              Column
              <select aria-label="Column"
                value={key}
                onChange={(e) => {
                  setKey(e.target.value as Column);
                  setValue('');
                }}
              >
                {visible.map((k) => (
                  <option key={k} value={k}>
                    {labels[k]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              New value
              {options[key] ? (
                <select aria-label="New value" value={value} onChange={(e) => setValue(e.target.value)}>
                  <option value="">Choose</option>
                  {options[key]?.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              ) : (
                <input
                  aria-label="New value" value={value}
                  placeholder={key === 'date' ? 'DD/MM/YYYY' : undefined}
                  onChange={(e) => setValue(e.target.value)}
                />
              )}
            </label>
          </>
        ) : (
          <div className={css.choices}>
            {columns.map((k) =>
              tool === 'add' ? (
                hidden.includes(k) && (
                  <button key={k} onClick={() => onVisibility(hidden.filter((c) => c !== k))}>
                    {labels[k]}
                  </button>
                )
              ) : (
                <label key={k}>
                  <input
                    type="checkbox"
                    disabled={k === 'serial' || k === 'tank'}
                    checked={!draft.includes(k)}
                    onChange={(e) =>
                      setDraft(e.target.checked ? draft.filter((c) => c !== k) : [...draft, k])
                    }
                  />
                  {labels[k]}
                </label>
              ),
            )}
          </div>
        )}
      </div>
      <footer className={parts.entryFooter}>
        <button onClick={onClose}>Cancel</button>
        {tool === 'columns' && (
          <button className={parts.primary} onClick={() => onVisibility(draft)}>
            Apply
          </button>
        )}
        {tool === 'bulk' && (
          <button
            className={parts.primary}
            disabled={!value.trim()}
            onClick={() => onApply(key, value.trim())}
          >
            Apply to {count} {count === 1 ? 'row' : 'rows'}
          </button>
        )}
      </footer>
    </dialog>,
    document.body,
  );
}
