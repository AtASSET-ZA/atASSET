'use client';

import AtAssetSelect from './AdminSelect';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import ShareModalCloseButton from './asset-register/ShareModalCloseButton';
import parts from '../app/dealer/parts/parts.module.css';
import css from './EntrySheetTools.module.css';

export type SheetTool = 'columns' | 'bulk' | number;
type Props<K extends string> = {
  tool: SheetTool;
  closeWithXOnly?: boolean;
  columns: K[];
  hidden: K[];
  labels: Partial<Record<K, string>>;
  formatValue?: (key: K, value: string, typing: boolean) => string;
  options: Partial<Record<K, string[]>>;
  limit: number;
  rowCount: number;
  count: number;
  scope: string;
  locked: K[];
  defaultKey: K;
  onClose: () => void;
  onVisibility: (hidden: K[]) => void;
  onApply: (key: K, value: string) => void;
  onDuplicate: (i: number) => void;
  onRemove: (i: number) => void;
  onFocus: (i: number) => void;
};

export default function EntrySheetTools<K extends string>({
  tool,
  closeWithXOnly = false,
  columns,
  hidden,
  labels,
  options,
  formatValue,
  rowCount,
  limit,
  count,
  scope,
  locked,
  defaultKey,
  onClose,
  onVisibility,
  onApply,
  onDuplicate,
  onRemove,
  onFocus,
}: Props<K>) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const [draft, setDraft] = useState(hidden);
  const [key, setKey] = useState<K>(hidden.includes(defaultKey) ? columns[0] : defaultKey);
  const [value, setValue] = useState('');
  const title =
    typeof tool === 'number' ? 'Row ' + (tool + 1) : tool === 'bulk' ? 'Bulk edit' : 'Manage columns';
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
              Replace one field in {scope} {count} {count === 1 ? 'row' : 'rows'}.
            </p>
          )}
          {tool === 'columns' && <p>Hidden fields keep their values.</p>}
        </div>
        <ShareModalCloseButton aria-label="Close sheet tools" onClick={onClose} />
      </header>
      <div className={parts.sheetToolBody}>
        {typeof tool === 'number' ? (
          <div className={css.actions}>
            <button onClick={() => onFocus(tool)}>Edit row</button>
            <button disabled={rowCount >= limit} onClick={() => onDuplicate(tool)}>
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
              <AtAssetSelect
                aria-label="Column"
                value={key}
                onChange={(e) => {
                  setKey(e.target.value as K);
                  setValue('');
                }}
              >
                {visible.map((k) => (
                  <option key={k} value={k}>
                    {labels[k]}
                  </option>
                ))}
              </AtAssetSelect>
            </label>
            <label>
              New value
              {options[key] ? (
                <AtAssetSelect aria-label="New value" value={value} onChange={(e) => setValue(e.target.value)}>
                  <option value="">Choose</option>
                  {options[key]?.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </AtAssetSelect>
              ) : (
                <input
                  aria-label="New value"
                  value={value}
                  placeholder={key === 'date' || key === 'invoiceDate' ? 'DD/MM/YYYY' : undefined}
                  onChange={(e) => setValue(formatValue ? formatValue(key, e.target.value, true) : e.target.value)}
                />
              )}
            </label>
          </>
        ) : (
          <div className={css.choices}>
            {columns.map((k) => (
              <label key={k}>
                <input
                  type="checkbox"
                  disabled={locked.includes(k)}
                  checked={!draft.includes(k)}
                  onChange={(e) => setDraft(e.target.checked ? draft.filter((c) => c !== k) : [...draft, k])}
                />
                {labels[k]}
              </label>
            ))}
          </div>
        )}
      </div>
      {(!closeWithXOnly || typeof tool !== 'number') && <footer className={parts.entryFooter}>
        {!closeWithXOnly && <button onClick={onClose}>Cancel</button>}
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
      </footer>}
    </dialog>,
    document.body,
  );
}
