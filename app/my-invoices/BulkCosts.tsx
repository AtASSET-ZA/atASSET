'use client';
import {useSheetDraft,useSheetHistory} from '../../components/SheetSession';

import { useState, useEffect, useRef, useMemo, type ClipboardEvent } from 'react';
import { useLeadDialog } from '../../components/leads/useLeadDialog';
import { useFuelGuidance, fuelNext } from '../../components/FuelGuidance';
import SheetColumnHeader, { RowActionsIcon, useSheetColumns } from '../../components/SheetColumnHeader';
import EntrySheetTools, { type SheetTool } from '../../components/EntrySheetTools';
import { DetailIcon } from '../../components/PartsDetailFields';
import SheetAttachment, { fileTypes } from '../../components/SheetAttachment';
import SpreadsheetUpload from '../../components/SpreadsheetUpload';
import ShareModalCloseButton from '../../components/asset-register/ShareModalCloseButton';
import {
  dateInput,
  checkCosts,
  columns,
  heading,
  labels,
  maxCosts,
  required,
  type Key,
  type Row,
  type SheetAsset,
} from '../../lib/cost-sheet';
import CostSheetTools from './CostSheetTools';
import { displayTotal, financial, formatCell, loadVisibility, money, saveVisibility, target, totalCents } from './cost-tools';
import {
  convert,
  downloadTemplate,
  hasHeadings,
  parseRange,
  parseText,
  readFile,
  type Sheet,
} from './cost-workbook';
import register from '../asset-register/page.module.css';
import parts from '../dealer/parts/parts.module.css';
import css from '../../components/asset-register/AssetSheetDialog.module.css';
import styles from './bulk.module.css';
import view from '../fuel/fuel-sheet.module.css';

type Source = {
  canAttachCosts?: boolean;
  assets?: SheetAsset[];
  invoices?: Parameters<typeof checkCosts>[2];
};
type Props = {
  draftScope?:string;
  upload: (assetId: string, file: File) => Promise<string>;
  load: () => Promise<Source>;
  save: (body: unknown) => Promise<void>;
  onBack: () => void;
  onClose: () => void;
};
const titles = {
  choose: 'Add multiple costs',
  file: 'Import costs',
  map: 'Match columns',
  edit: 'Add asset costs',
  review: 'Review costs',
};
type Stage = keyof typeof titles;
const cards = [
  ['edit', 'Add in a sheet', 'Type or paste multiple costs', 'green', 'M3 3h18v18H3z M3 9h18M3 15h18M9 3v18'],
  ['file', 'Import file', 'Upload CSV or Excel', 'amber', 'M12 16V3m-5 5 5-5 5 5M4 14v7h16v-7'],
] as const;
const pageSize = 12;
const fieldName = (key: Key) => labels[key] + (required.includes(key) ? ' *' : '');
export default function BulkCosts({ draftScope, upload, load, save, onBack, onClose }: Props) {
  const [stage, setStage] = useState<Stage>('choose');
  const [source, setSource] = useState<Source>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [paste, setPaste] = useState(false);
  const [text, setText] = useState('');
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [sheetIndex, setSheetIndex] = useState(0);
  const [headers, setHeaders] = useState(true);
  const [mapping, setMapping] = useState<(Key | '')[]>([]);
  const [rows, setRows] = useState<Row[]>([{}]);
  const [page, setPage] = useState(0);
  const [reviewColumns, setReviewColumns] = useState(columns);
  const [confirmed, setConfirmed] = useState(false);
  const [discard, setDiscard] = useState<'exit' | 'back'>();
  const request = useRef('');
  const uploaded = useRef(new WeakMap<File, { assetId: string; id: string }>());
  const [focused, setFocused] = useState('');
  const attachments = source?.canAttachCosts === true;
  const suppliers = useMemo(
    () => [...new Set(source?.invoices?.map((r) => r.supplierName).filter(Boolean))].sort(),
    [source],
  );
  const sending = useRef(false);
  const loader = useRef(load);
  const dialog = useLeadDialog(() => (discard ? setDiscard(undefined) : leave('exit')), busy);
  const sheet = sheets[sheetIndex];
  const editing = stage === 'edit' || stage === 'review';
  const review = stage === 'review';
  const layout = useSheetColumns('atasset:cost-sheet');
  const [hidden, hide] = useState<Key[]>(loadVisibility);
  const [tool, setTool] = useState<SheetTool | null>(null);
  const [selected,select]=useState<number[]>([]);
  const selectedIds=useMemo(()=>new Set(selected),[selected]);
  const {remember,controls}=useSheetHistory({rows,hidden,page,selected},state=>{
    setRows(state.rows);hide(state.hidden);saveVisibility(state.hidden);select(state.selected);
    setPage(state.page);request.current='';setConfirmed(false);setError('');guide.reset();
  },editing && !busy && !discard && tool===null);
  const draftState=useMemo(()=>({rows,hidden}),[rows,hidden]);
  const draft=useSheetDraft(draftScope && JSON.stringify([draftScope,'costs']),draftState,editing,
    rows.some(row=>row.file || columns.some(k=>row[k]?.trim())),state=>{
      setRows(state.rows);hide(state.hidden);go('edit');
    });
  function excludeSelected(excluded:boolean) {
    change(rows.map((row,i)=>selectedIds.has(i)?{...row,excluded}:row));
    select([]);
  }
  const ordered: Key[] = ['asset', ...layout.ordered(columns.slice(1))];
  const visibleColumns = review ? reviewColumns : ordered.filter((k) => !hidden.includes(k));
  const controlsWidth = 130;
  const attachmentWidth = layout.widths.attachment ?? 300;
  const width = (k: Key) =>
    layout.widths[k] ??
    (k === 'asset'
      ? 190
      : k === 'costCategory'
        ? 222
        : k === 'invoiceDate'
          ? 139
          : Math.max(168, labels[k].length * 9 + 42));
  function focusRow(i: number, key?: Key) {
    setTool(null);
    setPage(Math.floor(i / pageSize));
    requestAnimationFrame(() =>
      dialog.current
        ?.querySelector<HTMLInputElement>('[data-cost-row="' + i + '"] ' +
          (key ? '[data-key="'+(key === 'asset' ? 'serial' : key)+'"] ' : '') +
          'input:not([type=checkbox]):enabled')
        ?.focus(),
    );
  }
  const dirty = !!(
    sheets.length ||
    text.trim() ||
    rows.some((row) => row.file || columns.some((k) => row[k]?.trim()))
  );
  useEffect(() => {
    let cancelled = false;
    loader
      .current()
      .then((data) => {
        if (!cancelled) setSource(data);
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Johannesburg' });
  const checked = useMemo(
    () =>
      checkCosts(
        rows,
        source?.assets ?? [],
        source?.invoices ?? [],
        today,
      ),
    [source, rows, today],
  );
  const included = checked.filter((r) => !r.row.excluded);
  const warningPages = Array.from(
    new Set(included.filter((r) => r.warnings.length).map((r) => Math.floor(r.i / pageSize))),
  );
  const issues: Record<string, string> = {};
  for (const r of included) for (const key of columns) if (r.errors[key]) issues[r.i + key] = r.errors[key]!;
  const first = included.find((r) => Object.keys(r.errors).length);
  const warnings = included.filter((r) => r.warnings.length);
  const populated = checked.filter(target);
  const attention = populated.filter((r) => r.warnings.length || Object.keys(r.errors).length).length;
  if (review && warnings.length && !confirmed) issues.confirm = 'Review the warnings before importing.';
  const guide = useFuelGuidance(issues, review);
  const total = (key: 'subtotalExVat' | 'vatAmount' | 'totalIncVat') =>
    displayTotal(totalCents(checked, key));
  function go(next: Stage) {
    setStage(next);
    setError('');
    setPage(0);
    guide.reset();
    requestAnimationFrame(() => dialog.current?.focus({ preventScroll: true }));
  }
  function leave(action: 'exit' | 'back', force = false) {
    if (busy) return;
    if (action === 'back' && review) {
      go('edit');
      return;
    }
    if (action === 'back' && stage === 'map') {
      go('file');
      return;
    }
    if (dirty && !force) {
      setDiscard(action);
      return;
    }
    if(force)draft.clear();
    select([]);
    if (action === 'exit') return onClose();
    if (stage === 'choose') return onBack();
    setRows([{}]);
    hide(loadVisibility());
    remember(undefined);
    setSheets([]);
    setText('');
    setPaste(false);
    setConfirmed(false);
    request.current = '';
    go('choose');
  }
  function change(next: Row[]) {
    remember(editing ? { rows, hidden, page, selected } : undefined);
    setError('');
    setConfirmed(false);
    request.current = '';
    setRows(next.length ? next : [{}]);
    setPage((p) => Math.min(p, Math.max(0, Math.ceil(next.length / pageSize) - 1)));
  }
  function patch(i: number, updates: Row) {
    change(rows.map((r, j) => (i === j ? { ...r, ...updates } : r)));
  }
  function chooseSheet(list: Sheet[], index: number, hasHeaders?: boolean) {
    const cells = list[index]?.rows ?? [];
    const width = cells.reduce((max, r) => Math.max(max, r.length), 0);
    if (!width || width > 100) throw Error('Choose a populated worksheet with up to 100 columns.');
    const header = hasHeaders ?? hasHeadings(cells[0]);
    setHeaders(header);
    setSheets(list);
    setSheetIndex(index);
    setMapping(
      Array.from({ length: width }, (_, i) => (header ? heading(cells[0][i] || '') : (columns[i] ?? ''))),
    );
    go('map');
  }
  async function run(fn: () => Promise<void> | void) {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  }
  function pasteRows(event: ClipboardEvent, i: number, key: Key) {
    const raw = event.clipboardData.getData('text/plain');
    if (!/[\t\r\n]/.test(raw)) return;
    event.preventDefault();
    void run(() => {
      const cells = parseRange(raw);
      const heads = cells[0].map(heading);
      const named = hasHeadings(cells[0]);
      if (named && heads.some((h, j) => !h && cells.some((r) => r[j]?.trim())))
        throw Error('Use Import file → Paste cells to match unknown headings.');
      if (review && named && heads.some((h) => h && !visibleColumns.includes(h)))
        throw Error('Go back to the full sheet to paste additional columns.');
      const start = visibleColumns.indexOf(key);
      const values = convert(
        named ? cells.slice(1) : cells,
        named ? heads : visibleColumns.slice(start, start + Math.max(...cells.map((r) => r.length))),
      );
      if (i + values.length > maxCosts) throw Error('Use up to ' + maxCosts + ' costs per import.');
      const next = rows.slice();
      values.forEach((r, j) => {
        next[i + j] = { ...next[i + j], ...r };
      });
      change(next);
      hide(hidden.filter(k => !values.some(row => row[k]?.trim())));
    });
  }
  function proceed() {
    if (busy || sending.current) return;
    if (!attachments && included.some(({row})=>row.file)) {
      setError('Access to invoice attachments is required to submit these files.');
      return;
    }
    if (!included.length) {
      setError('Include at least one cost.');
      return;
    }
    if (first) {
      setPage(Math.floor(first.i / pageSize));
      if (hidden.some((k) => first.errors[k])) {
        hide(hidden.filter((k) => !first.errors[k]));
        setError('Check the highlighted fields before continuing.');
      }
    }
    if (!guide.validate()) return;
    if (!review) {
      // Keep the layout stable while the owner edits the reviewed values.
      setReviewColumns([
        'asset',
        'totalIncVat',
        ...columns.filter(
          (k) =>
            k !== 'asset' &&
            k !== 'totalIncVat' &&
            (required.includes(k) || financial(k) || rows.some((r) => r[k]?.trim())),
        ),
      ]);
      go('review');
      return;
    }
    sending.current = true;
    void run(async () => {
      try {
        request.current ||= crypto.randomUUID();
        const bulk = [];
        for (const { row, data, i } of included) {
          const { file, ...fields } = row;
          let invoiceDocumentId: string | undefined;
          if (file) {
            const cached = uploaded.current.get(file);
            try {
              invoiceDocumentId =
                cached?.assetId === data.assetId ? cached.id : await upload(data.assetId, file);
              uploaded.current.set(file, { assetId: data.assetId, id: invoiceDocumentId });
            } catch (e) {
              throw Error('Row ' + (i + 1) + ' · ' + (e instanceof Error ? e.message : 'Upload failed.'));
            }
          }
          bulk.push({ ...fields, assetId: data.assetId, usageMetric: data.usageMetric, invoiceDocumentId });
        }
        await save({
          bulk,
          requestId: request.current,
          confirmed,
        });
        draft.clear();
      } catch (e) {
        setConfirmed(false);
        try {
          setSource(await loader.current());
        } catch {}
        throw e;
      } finally {
        sending.current = false;
      }
    });
  }
  const pages = Math.ceil(rows.length / pageSize);
  const activeRows = checked.slice(page * pageSize, (page + 1) * pageSize);
  return (
    <div
      className={
        register.modalOverlay + ' ' + register.assetEntryOverlay + ' ' + css.overlay + ' ' + styles.overlay
      }
      data-website-overlay
    >
      <div
        className={register.modalBackdrop}
        data-website-overlay
        onClick={() => !discard && leave('exit')}
      />
      <section
        ref={dialog}
        tabIndex={-1}
        data-dialog-initial-focus
        role="dialog"
        aria-modal="true"
        aria-labelledby="bulk-title"
        className={[
          parts.modal,
          parts.entryModal,
          css.dialog,
          stage === 'file' || stage === 'map' ? css.importFrame : '',
          styles.bulk,
          editing ? view.sheet : '',
        ].join(' ')}
      >
        <datalist id="ledger-suppliers">
          {suppliers.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <div className={parts.closeWrap}>
          <ShareModalCloseButton
            aria-label="Close bulk upload"
            disabled={busy}
            onClick={() => (discard ? setDiscard(undefined) : leave('exit'))}
          />
        </div>
        <header className={parts.dialogHeader}>
          <h2 id="bulk-title">{discard ? 'Discard unsaved costs?' : titles[stage]}</h2>
          <p>
            {discard
              ? 'Your changes to this sheet will be lost.'
              : stage === 'choose'
                ? 'Add up to ' + maxCosts + ' costs across your saved assets.'
                : stage === 'edit'
                  ? 'Use the asset serial number. Enter a total or supply subtotal and VAT.'
                  : review
                    ? 'Check the assets and amounts before importing.'
                    : stage === 'map'
                      ? 'Choose where each column belongs. Skipped columns will be ignored.'
                      : 'Upload a spreadsheet or paste your costs.'}
          </p>
        </header>
        {draft.prompt ?? (discard ? (
          <footer className={parts.entryFooter}>
            <button onClick={() => setDiscard(undefined)}>Keep editing</button>
            <button
              onClick={() => {
                setDiscard(undefined);
                leave(discard, true);
              }}
            >
              Discard
            </button>
          </footer>
        ) : (
          <>
            {tool === 'columns' || tool === 'bulk' ? (
              <CostSheetTools tool={tool} checked={checked} selected={selectedIds} resetLayout={layout.reset} assets={source?.assets ?? []}
                invoices={source?.invoices ?? []} today={today} hidden={hidden}
                onClose={() => setTool(null)}
                onVisibility={next => {
                  remember({ rows, hidden, page, selected });
                  hide(next);
                  saveVisibility(next);
                  setTool(null);
                }}
                onApply={(next, field, firstChanged) => {
                  change(next);
                  hide(hidden.filter(k => k !== field));
                  focusRow(firstChanged, field);
                }}
              />
            ) : tool !== null && (
              <EntrySheetTools<Key>
                tool={tool}
                columns={ordered}
                hidden={hidden}
                labels={labels}
                options={{}}
                defaultKey="invoiceDate"
                locked={required}
                count={included.length}
                scope="included"
                rowCount={rows.length}
                limit={maxCosts}
                onClose={() => setTool(null)}
                onFocus={focusRow}
                onVisibility={(next) => {
                  remember({ rows, hidden, page, selected });
                  hide(next);
                  setTool(null);
                }}
                onRemove={(i) => {
                  change(rows.filter((_, j) => i !== j));select([]);
                  setTool(null);
                }}
                onDuplicate={(i) => {
                  const next = rows.slice();
                  next.splice(i + 1, 0, { ...rows[i], file: undefined });
                  change(next);select([]);
                  focusRow(i + 1);
                }}
                onApply={(key, value) => {
                  change(rows.map((row) => (row.excluded ? row : { ...row, [key]: value })));
                  setTool(null);
                }}
              />
            )}
            {editing && (
              <div className={parts.sheetToolbar + ' ' + view.tools} role="group" aria-label="Sheet tools">
                <span>
                  {selected.length>0 && !review && selected.length+' selected · Sheet total · '}
                  {populated.length} {populated.length === 1 ? 'cost' : 'costs'} ·{' '}
                  <b>{total('subtotalExVat')}</b> excl. VAT · <b>{total('vatAmount')}</b> VAT ·{' '}
                  <b>{total('totalIncVat')}</b> incl. VAT
                  {attention > 0 && (
                    <>
                      {' '}
                      · {attention} {attention === 1 ? 'needs' : 'need'} attention
                    </>
                  )}
                  {rows.length > included.length && <> · {rows.length - included.length} excluded</>}
                </span>
                {!review && (
                  <>
                    <button
                      disabled={busy || rows.length >= maxCosts}
                      onClick={() => {
                        change([...rows, {}]);
                        focusRow(rows.length);
                      }}
                    >
                      + Add row
                    </button>
                    <button disabled={busy} onClick={() => setTool('columns')}>
                      <DetailIcon kind="columns" />
                      Columns
                    </button>
                    <button disabled={busy || !populated.some(r=>!selected.length || selectedIds.has(r.i))} onClick={() => setTool('bulk')}>
                      <DetailIcon kind="edit" />
                      Bulk edit
                    </button>
                    {selected.some(i=>!rows[i]?.excluded) && <button onClick={()=>excludeSelected(true)}>Exclude selected</button>}
                    {selected.some(i=>rows[i]?.excluded) && <button onClick={()=>excludeSelected(false)}>Include selected</button>}
                    {draft.status}
                  </>
                )}
                {controls}
                {pages > 1 && warningPages.length > 0 && (
                  <button onClick={() => setPage(warningPages.find((p) => p > page) ?? warningPages[0])}>
                    Find warnings
                  </button>
                )}
                {pages > 1 && (
                  <div className={view.pages}>
                    <button disabled={!page} onClick={() => setPage(page - 1)}>
                      Previous
                    </button>{' '}
                    {page + 1} / {pages}{' '}
                    <button disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>
                      Next page
                    </button>
                  </div>
                )}
              </div>
            )}
            <div
              key={stage + page}
              data-sheet-scroll={editing || undefined}
              style={
                editing
                  ? ({ '--pin-width': controlsWidth + width('asset') + 'px' } as React.CSSProperties)
                  : undefined
              }
              className={stage === 'choose' ? css.choiceScroll : editing ? view.scroll : css.importScroll}
            >
              <fieldset
                disabled={busy}
                className={css.body}
                data-parts-import={stage === 'file' || undefined}
              >
                {stage === 'choose' && (
                  <>
                    <div
                      className={[parts.shareChoices, parts.entryMethods, parts.partsIntent, css.pair].join(
                        ' ',
                      )}
                    >
                      {cards.map(([next, label, hint, tone, path]) => (
                        <button key={next} disabled={!source} data-tone={tone} onClick={() => go(next)}>
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.7"
                            aria-hidden="true"
                          >
                            <path d={path} />
                          </svg>
                          <span>
                            <strong>{label}</strong>
                            <small>{hint}</small>
                          </span>
                        </button>
                      ))}
                    </div>
                  </>
                )}
                {stage === 'file' && (
                  <SpreadsheetUpload
                    title="Upload your cost list"
                    fileLabel="Upload cost file"
                    busy={busy}
                    pasteMode={paste}
                    onModeChange={(p) => {
                      setPaste(p);
                      setError('');
                    }}
                    pasted={text}
                    onPasteChange={setText}
                    onFile={(file) => void run(async () => chooseSheet(await readFile(file), 0))}
                  />
                )}
                {stage === 'map' && sheet && (
                  <>
                    <div className={styles.toolbar + ' ' + parts.sheetToolbar}>
                      {sheets.length > 1 && (
                        <select
                          aria-label="Worksheet"
                          value={sheetIndex}
                          onChange={(e) => {
                            const n = Number(e.target.value);
                            void run(() => chooseSheet(sheets, n));
                          }}
                        >
                          {sheets.map((s, i) => (
                            <option key={i} value={i}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      )}
                      <label>
                        <input
                          type="checkbox"
                          checked={headers}
                          onChange={(e) => chooseSheet(sheets, sheetIndex, e.target.checked)}
                        />{' '}
                        First row contains headings
                      </label>
                      <span>{sheet.rows.length - Number(headers)} rows</span>
                    </div>
                    <div className={styles.mapping}>
                      {mapping.map((field, i) => (
                        <label key={i}>
                          <b>{(headers && sheet.rows[0][i]) || 'Column ' + (i + 1)}</b>
                          <small>{sheet.rows[Number(headers)]?.[i] || '—'}</small>
                          <select
                            value={field}
                            aria-label={'Column ' + (i + 1)}
                            onChange={(e) =>
                              setMapping(mapping.map((k, j) => (j === i ? (e.target.value as Key) : k)))
                            }
                          >
                            <option value="">Skip column</option>
                            {columns.map((k) => (
                              <option key={k} value={k}>
                                {fieldName(k)}
                              </option>
                            ))}
                          </select>
                        </label>
                      ))}
                    </div>
                  </>
                )}
                {editing && (
                  <table
                    data-entry-grid=""
                    className={parts.editorTable}
                    data-review={review || undefined}
                    style={
                      {
                        '--pin-left': controlsWidth + 'px',
                        width:
                          controlsWidth +
                          (attachments ? attachmentWidth : 0) +
                          visibleColumns.reduce((n, k) => n + width(k), 0),
                      } as React.CSSProperties
                    }
                  >
                    <colgroup>
                      <col style={{ width: controlsWidth }} />
                      {visibleColumns.map((k) => (
                        <col key={k} style={{ width: width(k) }} />
                      ))}
                      {attachments && <col style={{ width: attachmentWidth }} />}
                    </colgroup>
                    <thead>
                      <tr>
                        <th scope="col">
                          {!review && <input type="checkbox" aria-label="Select all rows" title="Select rows for editing"
                            checked={selected.length===rows.length}
                            ref={el=>{if(el) el.indeterminate=selected.length>0 && selected.length<rows.length;}}
                            onChange={e=>select(e.target.checked?rows.map((_,i)=>i):[])}/>}
                        </th>
                        {visibleColumns.map((k, i) => (
                          <th scope="col" key={k} data-key={k === 'asset' ? 'serial' : k}>
                            <SheetColumnHeader
                              label={labels[k]}
                              hint={required.includes(k) ? undefined : 'Optional'}
                              width={width(k)}
                              getValues={() => rows.map((row) => row[k] || '')}
                              index={i - 1}
                              count={visibleColumns.length - 1}
                              onMove={
                                review || k === 'asset'
                                  ? undefined
                                  : (d) => layout.move(columns, visibleColumns.slice(1), k, d)
                              }
                              onResize={(w, p) => layout.resize(k, w, p)}
                            />
                          </th>
                        ))}
                        {attachments && (
                          <th scope="col">
                            <SheetColumnHeader
                              label="Photo or PDF"
                              hint="Optional"
                              width={attachmentWidth}
                              index={0}
                              count={1}
                              getValues={() => rows.map((row) => row.file?.name || '')}
                              onResize={(w, p) => layout.resize('attachment', w, p)}
                            />
                          </th>
                        )}
                      </tr>
                    </thead>
                    {activeRows.map(({ i, row, asset, errors, data, warnings: notes }) => (
                      <tbody key={i} data-cost-row={i}>
                        <tr data-selected={(!review && selectedIds.has(i)) || undefined}>
                          <td>
                            <div className={parts.sheetRowControls}>
                              {!review && <input type="checkbox" aria-label={'Select row '+(i+1)} title="Select for editing"
                                checked={selectedIds.has(i)} onChange={e=>select(e.target.checked?[...selected,i]:selected.filter(n=>n!==i))}/>}
                              <span className={parts.sheetRowNumber}>{i + 1}</span>
                              {!review && (
                                <button
                                  type="button"
                                  className={view.actionsButton}
                                  aria-haspopup="dialog"
                                  aria-label={'Actions for row ' + (i + 1)}
                                  onClick={() => setTool(i)}
                                >
                                  <RowActionsIcon />
                                </button>
                              )}
                            </div>
                            {row.excluded && <small>Excluded</small>}
                          </td>
                          {visibleColumns.map((k) => {
                            const value = row[k] ?? '';
                            const props = {
                              ...guide.field(i + k, '', { populated: !!value.trim() }),
                              'aria-label': labels[k] + ' row ' + (i + 1),
                              disabled: busy || row.excluded,
                              onPaste: (e: ClipboardEvent) => pasteRows(e, i, k),
                            };
                            return (
                              <td
                                key={k}
                                data-key={k === 'asset' ? 'serial' : k}
                                data-match={
                                  k === 'asset' && errors.asset?.startsWith('Review') && !row.excluded
                                    ? 'many'
                                    : undefined
                                }
                              >
                                <input
                                  {...props}
                                  list={k === 'supplierName' ? 'ledger-suppliers' : undefined}
                                  value={
                                    focused === i + k
                                      ? value
                                      : !value.trim() && financial(k) && data[k] !== null && !errors[k]
                                        ? money.format(data[k])
                                        : formatCell(k, value)
                                  }
                                  placeholder={
                                    k === 'asset'
                                      ? 'Type or paste serial'
                                      : k === 'invoiceDate'
                                        ? 'DD/MM/YYYY'
                                        : k === 'costCategory'
                                          ? 'Category or code'
                                          : k === 'usageReading'
                                            ? asset?.usageMetric
                                            : financial(k) && data[k] !== null && !errors[k]
                                              ? money.format(data[k])
                                              : undefined
                                  }
                                  onFocus={() => setFocused(i + k)}
                                  onBlur={() => setFocused('')}
                                  onChange={(e) =>
                                    patch(i, {
                                      [k]: k === 'invoiceDate' ? dateInput(e.target.value) : e.target.value,
                                    })
                                  }
                                />
                                {k === 'asset' && asset && <small data-match="yes">{asset.title}</small>}
                                {k === 'usageReading' && asset && (
                                  <small>
                                    {asset.usageMetric === 'percentage' ? '%' : asset.usageMetric}
                                  </small>
                                )}
                                {guide.hint(i + k, !!value.trim())}
                              </td>
                            );
                          })}
                          {attachments && (
                            <td>
                              {review || row.excluded ? (
                                row.file?.name || '—'
                              ) : (
                                <SheetAttachment
                                  invoice
                                  index={i}
                                  file={row.file}
                                  onChange={(list) => {
                                    const file = list?.[0];
                                    if (
                                      list &&
                                      (list.length !== 1 ||
                                        !file?.size ||
                                        !fileTypes.includes(file.type) ||
                                        file.size > 12 * 1024 * 1024)
                                    ) {
                                      setError(
                                        'Row ' + (i + 1) + ' · Choose one JPG, PNG, WebP or PDF up to 12 MB.',
                                      );
                                      return;
                                    }
                                    patch(i, { file });
                                  }}
                                />
                              )}
                            </td>
                          )}
                        </tr>
                        {!row.excluded && notes.length > 0 && (
                          <tr>
                            <td colSpan={visibleColumns.length + (attachments ? 2 : 1)}>
                              <div className={styles.warning}>
                                Row {i + 1} · {notes.join(' ')}
                                {notes.some(n=>n.includes('subtotal, VAT')) && <>
                                  <button type="button" onClick={()=>{if(review)go('edit');hide(hidden.filter(k=>!financial(k)));focusRow(i,'vatAmount');}}>Edit amounts</button>
                                  {data.subtotalExVat!==null && data.vatAmount!==null && data.vatAmount>=0 && data.subtotalExVat>=0 &&
                                    <button type="button" onClick={()=>patch(i,{totalIncVat:''})}>Use calculated total {displayTotal(Math.round(data.subtotalExVat*100)+Math.round(data.vatAmount*100))}</button>}
                                </>}
                                {notes.some(n=>n.includes('duplicate')) && <button type="button" onClick={()=>patch(i,{excluded:true})}>Exclude row {i+1}</button>}
                              </div>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    ))}
                  </table>
                )}
              </fieldset>
            </div>
            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}
            {review && warnings.length > 0 && (
              <label className={styles.ack}>
                <input
                  type="checkbox"
                  {...guide.field('confirm')}
                  checked={confirmed}
                  disabled={busy}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />{' '}
                I’ve reviewed the warnings on {warnings.length} {warnings.length === 1 ? 'row' : 'rows'} and
                want to include these costs.
                {guide.hint('confirm')}
              </label>
            )}
            <footer className={parts.entryFooter}>
              <button disabled={busy} onClick={() => leave('back')}>
                {review ? 'Edit full sheet' : 'Back'}
              </button>
              {(stage === 'choose' || stage === 'file') && (
                <button className={css.template} disabled={busy} onClick={() => void run(downloadTemplate)}>
                  Download Excel template
                </button>
              )}
              {stage === 'file' && paste && (
                <button
                  className={parts.primary}
                  disabled={busy || !text.trim()}
                  onClick={() =>
                    void run(() => chooseSheet([{ name: 'Pasted cells', rows: parseText(text) }], 0))
                  }
                >
                  Check columns
                </button>
              )}
              {stage === 'map' && sheet && (
                <button
                  className={parts.primary + ' ' + fuelNext}
                  disabled={busy}
                  onClick={() =>
                    void run(() => {
                      const next = convert(sheet.rows.slice(Number(headers)), mapping);
                      change(next);
                      hide(hidden.filter(k => !next.some(row => row[k]?.trim())));
                      go('edit');
                    })
                  }
                >
                  Edit sheet
                </button>
              )}
              {editing && (
                <button
                  disabled={busy}
                  className={parts.primary + ' ' + (included.length ? guide.action : '')}
                  onClick={proceed}
                >
                  {busy
                    ? 'Saving…'
                    : review
                      ? 'Import ' + included.length + (included.length === 1 ? ' cost' : ' costs')
                      : 'Review costs'}
                </button>
              )}
            </footer>
          </>
        ))}
      </section>
    </div>
  );
}
