'use client';

import { useState, useEffect, useRef, useMemo, type ClipboardEvent } from 'react';
import { useLeadDialog } from '../../components/leads/useLeadDialog';
import { useFuelGuidance, fuelNext } from '../../components/FuelGuidance';
import SheetColumnHeader, { RowActionsIcon, useSheetColumns } from '../../components/SheetColumnHeader';
import EntrySheetTools, { type SheetTool } from '../../components/EntrySheetTools';
import { DetailIcon } from '../../components/PartsDetailFields';
import SpreadsheetUpload from '../../components/SpreadsheetUpload';
import ShareModalCloseButton from '../../components/asset-register/ShareModalCloseButton';
import {
  categoryKey,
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
import { costCategories } from '../../lib/cost-categories';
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

type Source = { assets?: SheetAsset[]; invoices?: Parameters<typeof checkCosts>[2] };
type Props = {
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
const money = new Intl.NumberFormat('en-ZA', { style: 'currency', currency: 'ZAR' });
const pageSize = 12;
const fieldName = (key: Key) => labels[key] + (required.includes(key) ? ' *' : '');
const assetName = (asset: SheetAsset) =>
  [
    asset.title,
    ...new Set([asset.serialNumber, ...(asset.identifiers ?? [])].filter(Boolean)),
    asset.id.slice(-8),
  ].join(' · ');

export default function BulkCosts({ load, save, onBack, onClose }: Props) {
  const [stage, setStage] = useState<Stage>('choose');
  const [source, setSource] = useState<Source>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [example, setExample] = useState(false);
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
  const sending = useRef(false);
  const loader = useRef(load);
  const dialog = useLeadDialog(() => (discard ? setDiscard(undefined) : leave('exit')), busy);
  const sheet = sheets[sheetIndex];
  const editing = stage === 'edit' || stage === 'review';
  const review = stage === 'review';
  const layout = useSheetColumns('atasset:cost-sheet');
  const [hidden, hide] = useState<Key[]>([]);
  const [tool, setTool] = useState<SheetTool | null>(null);
  const [undo, remember] = useState<{ rows: Row[]; hidden: Key[]; page: number }>();
  const ordered: Key[] = ['asset', ...layout.ordered(columns.slice(1))];
  const visibleColumns = review ? reviewColumns : ordered.filter((k) => !hidden.includes(k));
  const width = (k: Key) =>
    layout.widths[k] ??
    (k === 'asset'
      ? 246
      : k === 'costCategory'
        ? 222
        : k === 'invoiceDate'
          ? 147
          : Math.max(168, labels[k].length * 9 + 42));
  function focusRow(i: number) {
    setTool(null);
    setPage(Math.floor(i / pageSize));
    requestAnimationFrame(() =>
      dialog.current
        ?.querySelector<HTMLInputElement>('[data-cost-row="' + i + '"] input:not([type=checkbox]):enabled')
        ?.focus(),
    );
  }
  const dirty = !!(sheets.length || text.trim() || rows.some((row) => columns.some((k) => row[k]?.trim())));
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
  const checked = useMemo(
    () =>
      checkCosts(
        rows,
        source?.assets ?? [],
        source?.invoices ?? [],
        new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Johannesburg' }),
      ),
    [source, rows],
  );
  const included = checked.filter((r) => !r.row.excluded);
  const warningPages = Array.from(
    new Set(included.filter((r) => r.warnings.length).map((r) => Math.floor(r.i / pageSize))),
  );
  const issues: Record<string, string> = {};
  for (const r of included) for (const key of columns) if (r.errors[key]) issues[r.i + key] = r.errors[key]!;
  const first = included.find((r) => Object.keys(r.errors).length);
  const warnings = included.filter((r) => r.warnings.length);
  const attention = included.filter((r) => r.warnings.length || Object.keys(r.errors).length).length;
  if (review && warnings.length && !confirmed) issues.confirm = 'Review the warnings before importing.';
  const guide = useFuelGuidance(issues, review);
  const total = (key: 'subtotalExVat' | 'vatAmount' | 'totalIncVat') => {
    let cents = 0;
    for (const { data } of included) {
      const other = key === 'vatAmount' ? data.subtotalExVat : data.vatAmount;
      const n = data[key] ?? (other === null ? null : Math.max(0, data.totalIncVat - other));
      if (n === null || !Number.isFinite(n)) return '—';
      cents += Math.round(n * 100);
    }
    return money.format(cents / 100);
  };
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
    if (action === 'exit') return onClose();
    if (stage === 'choose') return onBack();
    setRows([{}]);
    hide([]);
    remember(undefined);
    setSheets([]);
    setText('');
    setPaste(false);
    setConfirmed(false);
    request.current = '';
    go('choose');
  }
  function change(next: Row[]) {
    remember(editing ? { rows, hidden, page } : undefined);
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
        next[i + j] = { ...next[i + j], ...r, ...('asset' in r ? { assetId: undefined } : {}) };
      });
      change(next);
    });
  }
  function proceed() {
    if (busy || sending.current) return;
    if (!included.length) {
      setError('Include at least one cost.');
      return;
    }
    if (first) {
      setPage(Math.floor(first.i / pageSize));
      if (hidden.some((k) => first.errors[k])) {
        hide(hidden.filter((k) => !first.errors[k]));
        setError('Check the highlighted fields before continuing.');
        return;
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
            k !== 'asset' && k !== 'totalIncVat' && (required.includes(k) || rows.some((r) => r[k]?.trim())),
        ),
      ]);
      go('review');
      return;
    }
    sending.current = true;
    void run(async () => {
      try {
        request.current ||= crypto.randomUUID();
        await save({
          bulk: included.map(({ row, data }) => ({
            ...row,
            assetId: data.assetId,
            usageMetric: data.usageMetric,
          })),
          requestId: request.current,
          confirmed,
        });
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
        ].join(' ')}
      >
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
                  ? 'Enter one cost per row. Fields marked * are required.'
                  : review
                    ? 'Check the assets and amounts before importing.'
                    : stage === 'map'
                      ? 'Choose where each column belongs. Skipped columns will be ignored.'
                      : 'Upload a spreadsheet or paste your costs.'}
          </p>
        </header>
        {discard ? (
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
            {tool !== null && (
              <EntrySheetTools<Key>
                tool={tool}
                columns={ordered}
                hidden={hidden}
                labels={labels}
                options={{ costCategory: costCategories.map((c) => c.label) }}
                defaultKey="invoiceDate"
                locked={required}
                count={included.length}
                scope="included"
                rowCount={rows.length}
                limit={maxCosts}
                onClose={() => setTool(null)}
                onFocus={focusRow}
                onVisibility={(next) => {
                  remember({ rows, hidden, page });
                  hide(next);
                  setTool(null);
                }}
                onRemove={(i) => {
                  change(rows.filter((_, j) => i !== j));
                  setTool(null);
                }}
                onDuplicate={(i) => {
                  const next = rows.slice();
                  next.splice(i + 1, 0, { ...rows[i] });
                  change(next);
                  focusRow(i + 1);
                }}
                onApply={(key, value) => {
                  change(
                    rows.map((row) =>
                      row.excluded
                        ? row
                        : { ...row, [key]: value, ...(key === 'asset' ? { assetId: undefined } : {}) },
                    ),
                  );
                  setTool(null);
                }}
              />
            )}
            {editing && (
              <div className={styles.toolbar + ' ' + parts.sheetToolbar}>
                <span>
                  {included.length - attention} ready
                  {!review && (
                    <>
                      {' '}
                      · <b>{total('totalIncVat')}</b> incl. VAT
                    </>
                  )}
                  {attention > 0 && <> · {attention} need attention</>}
                  {rows.length > included.length && <> · {rows.length - included.length} excluded</>}
                </span>
                {review ? (
                  <>
                    <span>
                      Excl. VAT <b>{total('subtotalExVat')}</b>
                    </span>
                    <span>
                      VAT <b>{total('vatAmount')}</b>
                    </span>
                    <span>
                      Total incl. VAT <b>{total('totalIncVat')}</b>
                    </span>
                  </>
                ) : (
                  <>
                    {' '}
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
                    <button disabled={busy || !included.length} onClick={() => setTool('bulk')}>
                      <DetailIcon kind="edit" />
                      Bulk edit
                    </button>
                    <button
                      disabled={busy || !undo}
                      onClick={() => {
                        if (undo) {
                          change(undo.rows);
                          hide(undo.hidden);
                          setPage(undo.page);
                          remember(undefined);
                        }
                      }}
                    >
                      <DetailIcon kind="undo" />
                      Undo
                    </button>
                  </>
                )}
                {pages > 1 && warningPages.length > 0 && (
                  <button onClick={() => setPage(warningPages.find((p) => p > page) ?? warningPages[0])}>
                    Find warnings
                  </button>
                )}
                {pages > 1 && (
                  <div>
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
              style={editing ? { scrollPaddingLeft: width('asset') + 116 } : undefined}
              className={stage === 'choose' ? css.choiceScroll : editing ? css.sheetBody : css.importScroll}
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
                    <div className={css.example}>
                      <button
                        aria-expanded={example}
                        aria-controls="cost-example"
                        onClick={() => setExample(!example)}
                      >
                        See an example
                      </button>
                      <div id="cost-example" hidden={!example} className={css.exampleContent}>
                        <p>
                          Use an exact asset name, registration, reference, serial number or VIN. Include the
                          supplier, invoice date, category and total including VAT.
                        </p>
                        <table>
                          <thead>
                            <tr>
                              {columns.slice(0, 9).map((k) => (
                                <th key={k}>{fieldName(k)}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            <tr>
                              {[
                                'TR-014',
                                'Farm Workshop',
                                'INV-42',
                                '13/11/2026',
                                'Repairs',
                                '1 000,00',
                                '150,00',
                                '1 150,00',
                                '1400',
                              ].map((v) => (
                                <td key={v}>{v}</td>
                              ))}
                            </tr>
                          </tbody>
                        </table>
                      </div>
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
                    className={styles.grid}
                    data-review={review || undefined}
                    style={{ width: 116 + visibleColumns.reduce((n, k) => n + width(k), 0) }}
                  >
                    <colgroup>
                      <col style={{ width: 116 }} />
                      {visibleColumns.map((k) => (
                        <col key={k} style={{ width: width(k) }} />
                      ))}
                    </colgroup>
                    <thead>
                      <tr>
                        <th>Include</th>
                        {visibleColumns.map((k, i) => (
                          <th key={k}>
                            <SheetColumnHeader
                              label={review && k === 'asset' ? 'Asset *' : fieldName(k)}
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
                      </tr>
                    </thead>
                    {activeRows.map(({ i, row, asset, errors, warnings: notes }) => (
                      <tbody key={i} data-cost-row={i}>
                        <tr>
                          <td>
                            <label>
                              <input
                                type="checkbox"
                                aria-label={'Include row ' + (i + 1)}
                                checked={!row.excluded}
                                onChange={() => patch(i, { excluded: !row.excluded })}
                              />{' '}
                              {i + 1}
                            </label>
                            {!review && (
                              <button aria-label={'Actions for row ' + (i + 1)} onClick={() => setTool(i)}>
                                <RowActionsIcon />
                              </button>
                            )}
                          </td>
                          {visibleColumns.map((k) => {
                            const value = row[k] ?? '';
                            const props = {
                              ...guide.field(i + k),
                              'aria-label': labels[k] + ' row ' + (i + 1),
                              disabled: busy || row.excluded,
                              onPaste: (e: ClipboardEvent) => pasteRows(e, i, k),
                            };
                            return (
                              <td key={k}>
                                {k === 'costCategory' ? (
                                  <select
                                    {...props}
                                    value={categoryKey(value)}
                                    onChange={(e) => patch(i, { costCategory: e.target.value })}
                                  >
                                    <option value="">{value || 'Choose category'}</option>
                                    {costCategories.map((c) => (
                                      <option key={c.value} value={c.value}>
                                        {c.label}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <input
                                    {...props}
                                    value={value}
                                    placeholder={
                                      k === 'asset'
                                        ? 'Name, registration or VIN'
                                        : k === 'invoiceDate'
                                          ? 'DD/MM/YYYY'
                                          : k === 'usageReading'
                                            ? (asset?.usageMetric ?? 'Usage')
                                            : undefined
                                    }
                                    onChange={(e) =>
                                      patch(i, {
                                        [k]: e.target.value,
                                        ...(k === 'asset' ? { assetId: undefined } : {}),
                                      })
                                    }
                                  />
                                )}
                                {k === 'asset' && (
                                  <>
                                    <select
                                      aria-label={'Select asset row ' + (i + 1)}
                                      value={asset?.id || ''}
                                      disabled={row.excluded}
                                      onChange={(e) => {
                                        const a = source?.assets?.find((item) => item.id === e.target.value);
                                        if (a) patch(i, { asset: a.title, assetId: a.id });
                                      }}
                                    >
                                      <option value="">Choose saved asset</option>
                                      {source?.assets?.map((a) => (
                                        <option key={a.id} value={a.id}>
                                          {assetName(a)}
                                        </option>
                                      ))}
                                    </select>
                                    {asset ? (
                                      <small data-match="yes">✓ Matched · {asset.usageMetric}</small>
                                    ) : value && !props['aria-invalid'] ? (
                                      <small data-match={errors.asset?.startsWith('Review') ? 'many' : 'no'}>
                                        {errors.asset}
                                      </small>
                                    ) : null}
                                  </>
                                )}
                                {k === 'usageReading' && asset && (
                                  <small>
                                    {asset.usageMetric === 'percentage' ? '%' : asset.usageMetric}
                                  </small>
                                )}
                                {guide.hint(i + k)}
                              </td>
                            );
                          })}
                        </tr>
                        {!row.excluded && notes.length > 0 && (
                          <tr>
                            <td colSpan={visibleColumns.length + 1}>
                              <div className={styles.warning}>
                                Row {i + 1} · {notes.join(' ')}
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
                      change(convert(sheet.rows.slice(Number(headers)), mapping));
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
        )}
      </section>
    </div>
  );
}
