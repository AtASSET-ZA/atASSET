'use client';

import SheetColumnHeader, { RowActionsIcon, useSheetColumns } from '../../components/SheetColumnHeader';
import { DetailIcon } from '../../components/PartsDetailFields';
import EntrySheetTools, { type SheetTool } from '../../components/EntrySheetTools';
import { optionalColumn } from './FuelSheetTools';
import view from './fuel-sheet.module.css';
import { refillCapacityError } from '../../lib/fuel-recording';
import { useEffect, useMemo, useState, useRef } from 'react';
import {
  labels as storageLabels,
  example as storageExample,
  type Column,
  slipExample,
  slipLabels,
  slipFuels,
  slipUnits,
  parseSlip,
  fromCells,
  parseEntry,
  maxEntries,
  serialIndex,
  serialKey,
  units,
  balances,
  type FuelRow,
} from '../../lib/fuel-sheet';
import { readPartsCsv, MAX_PARTS_CSV_BYTES } from '../../lib/parts-network-csv';
import { readPartsExcel } from '../../lib/parts-network-excel';
import type { MissingFuelAsset, MissingFuelStorage } from './missing-fuel-entry-modal';
import ShareModalCloseButton from '../../components/asset-register/ShareModalCloseButton';
import register from '../asset-register/page.module.css';
import parts from '../dealer/parts/parts.module.css';
import css from '../../components/asset-register/AssetSheetDialog.module.css';
import styles from '../my-invoices/bulk.module.css';

const titles = {
  choose: 'Record fuel use',
  bulk: 'Bulk entry',
  edit: 'Enter fuel records',
  review: 'Review fuel entries',
};
type Stage = keyof typeof titles;
const gridIcon = 'M3 3h18v18H3z M3 9h18M3 15h18M9 3v18';
const methods = [
  ['single', 'Single entry', 'Choose a specific asset', 'blue', 'M12 4v16M4 12h16'],
  ['bulk', 'Bulk entry', 'Enter or upload multiple fuel records', 'green', gridIcon],
] as const;
const bulkMethods = [
  ['edit', 'Add in a sheet', 'Type or paste fuel entries', 'green', gridIcon],
  ['file', 'Import file', 'Upload CSV or Excel', 'amber', 'M12 16V3m-5 5 5-5 5 5M4 14v7h16v-7'],
] as const;
const pageSize = 50;
const widths: Partial<Record<Column, number>> = {
  serial: 190,
  tank: 132,
  date: 139,
  time: 100,
  litres: 90,
  before: 107,
  after: 103,
  operator: 185,
  activity: 200,
  place: 205,
  notes: 240,
  supplierName: 224,
};

const format = (n: number) => n.toLocaleString('en-ZA', { maximumFractionDigits: 3 }) + ' L';
const message = (e: unknown) => (e instanceof Error ? e.message : 'Check the fuel entries.');
function sheetConfig(slips: boolean) {
  const labels: Partial<Record<Column, string>> = slips ? slipLabels : storageLabels;
  const options: Partial<Record<Column, string[]>> = slips
    ? { unit: slipUnits, fuelType: slipFuels, vatIncluded: ['Yes', 'No'] }
    : { unit: Object.keys(units), balance: Object.keys(balances) };
  return {
    labels,
    options,
    columns: Object.keys(labels) as Column[],
    example: slips ? slipExample : storageExample,
  };
}

async function template(slips: boolean) {
  const { labels, columns, options } = sheetConfig(slips);
  const { Workbook } = await import('exceljs');
  const book = new Workbook();
  const sheet = book.addWorksheet('Fuel', { views: [{ state: 'frozen', ySplit: 1, xSplit: 1 }] });
  sheet.columns = columns.map((key) => ({ key, header: labels[key], width: 23 }));
  sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF145541' } };
  for (const key of columns.filter(
    (k) => ['serial', 'tank', 'date', 'time', 'cardLast4'].includes(k) || k.endsWith('Number'),
  ))
    sheet.getColumn(key).numFmt = '@';
  for (const [key, values] of Object.entries(options)) {
    for (let i = 2; i <= maxEntries + 1; i++)
      sheet.getCell(i, sheet.getColumn(key).number).dataValidation = {
        type: 'list',
        formulae: ['"' + values.join(',') + '"'],
      };
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()]));
  a.download = slips ? 'Fuel-slips.xlsx' : 'Fuel-entries.xlsx';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

type Props = {
  assets: MissingFuelAsset[];
  tanks?: (MissingFuelStorage & { publicFuelStorageCode: string })[];

  onClose: () => void;
  onBack: () => void;
  onSaved: (count: number) => void;
} & (
  | { slips: true; storage?: never; onSingle?: never }
  | { slips?: false; storage: MissingFuelStorage; onSingle: () => void }
);
export default function FuelBatch({
  slips = false,
  tanks,
  assets,
  storage,
  onSingle,
  onClose,
  onBack,
  onSaved,
}: Props) {
  const { labels, columns, options, example } = sheetConfig(slips);
  const [stage, go] = useState<Stage>(slips ? 'bulk' : 'choose');
  const [rows, setRows] = useState<FuelRow[]>([{}]);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [duplicate, setDuplicate] = useState(false);
  const [confirmed, confirm] = useState(false);
  const [expanded, expand] = useState(false);
  const [discard, setDiscard] = useState<'close' | 'back'>();
  const [attachments, setAttachments] = useState<(File | undefined)[]>([]);
  const file = useRef<HTMLInputElement>(null);
  const id = useRef('');
  const review = stage === 'review',
    sheet = stage === 'edit' || review;
  const index = useMemo(() => serialIndex(assets), [assets]);
  const checked = useMemo(() => {
    const additions = new Map<string, number>();
    return rows.map((row) => {
      const asset = index.get(serialKey(row.serial || ''));
      try {
        const entry = slips ? parseSlip(row) : parseEntry(row);
        if ('tank' in entry && entry.tank) {
          const tank = tanks?.find((t) => serialKey(t.publicFuelStorageCode) === entry.tank);
          if (!tank) throw Error('Unknown tank code.');
          if (tank.fuelType.toLowerCase() !== entry.fuelType.toLowerCase())
            throw Error('Fuel type does not match ' + tank.name + '.');
          const previous = additions.get(tank.id) || 0;
          const error = refillCapacityError(
            { ...tank, currentLitres: tank.currentLitres + previous },
            entry.litres,
          );
          if (error) throw Error(error);
          additions.set(tank.id, previous + entry.litres);
          return { tank, entry, error: '' };
        }
        if (!asset)
          throw Error(asset === null ? 'Ambiguous serial number.' : 'No eligible asset with this serial.');
        const metric = entry.usageMetric;
        if (
          metric !== 'none' &&
          !(asset.usageMetric === 'both'
            ? metric === 'hours' || metric === 'km'
            : metric === asset.usageMetric)
        )
          throw Error('Check usage unit for ' + asset.title + ' (' + asset.usageMetric + ').');
        return { asset, entry, error: '' };
      } catch (e) {
        return { asset, error: message(e) };
      }
    });
  }, [rows, index, slips, tanks]);
  const total = checked.reduce((sum, v) => sum + (v.entry?.litres || 0), 0);
  const deducted = checked.reduce(
    (sum, v) =>
      sum +
      (v.entry && 'tankBalanceTreatment' in v.entry && v.entry.tankBalanceTreatment === 'not_yet_reflected'
        ? v.entry.litres
        : 0),
    0,
  );
  const remaining = Math.round(((storage?.currentLitres ?? 0) - deducted) * 1000) / 1000;
  const amount =
    checked.reduce(
      (sum, v) => sum + (v.entry && 'totalAmount' in v.entry ? Math.round(v.entry.totalAmount * 100) : 0),
      0,
    ) / 100;
  const [tool, setTool] = useState<SheetTool | null>(null);
  const [selected, select] = useState<number[]>([]);
  const [hidden, hide] = useState<Column[]>([]);
  const [undo, remember] = useState<{
    rows: FuelRow[];
    attachments: (File | undefined)[];
    hidden: Column[];
    page: number;
  }>();
  const grid = useRef<HTMLDivElement>(null);
  const layout = useSheetColumns('atasset:fuel-sheet:' + (slips ? 'slips' : 'storage'));
  const ordered: Column[] = ['serial', ...layout.ordered(columns).filter((k) => k !== 'serial')];
  const ready = checked.filter((v) => v.entry).length;
  const incomplete = rows.filter((row, i) => !checked[i].entry && (attachments[i] || Object.values(row).some(value => value?.trim()))).length;
  const visible = review ? ordered : ordered.filter((k) => !hidden.includes(k));
  const width = (key: Column) =>
    layout.widths[key] ?? widths[key] ?? Math.max(162, (labels[key]?.length || 0) * 9 + 78);
  const controlsWidth = review ? 62 : 130;
  function focusRow(i: number) {
    setPage(Math.floor(i / pageSize));
    requestAnimationFrame(() =>
      grid.current
        ?.querySelector<HTMLInputElement>(
          'tr[data-row="' +
            i +
            '"] input[type=text],tr[data-row="' +
            i +
            '"] input:not([type]),tr[data-row="' +
            i +
            '"] select',
        )
        ?.focus(),
    );
  }
  function snapshot() {
    remember({ rows, attachments, hidden, page });
  }
  function start(next: FuelRow[]) {
    change(next);
    remember(undefined);
    select([]);
    setPage(0);
    hide(columns.filter((key) => optionalColumn(key, slips) && key !== 'time' && !next.some((r) => r[key])));
    go('edit');
  }
  function change(next: FuelRow[]) {
    if (next.length > maxEntries) throw Error('Use up to ' + maxEntries + ' entries.');
    snapshot();
    id.current = '';
    setDuplicate(false);
    confirm(false);
    setError('');
    setRows(next.length ? next : [{}]);
    setPage((p) => Math.min(p, Math.max(0, Math.ceil(next.length / pageSize) - 1)));
  }
  function leave(action: 'back' | 'close', force = false) {
    if (busy) return;
    if (action === 'back' && review) {
      go('edit');
      setError('');
      return;
    }
    if (
      !force &&
      sheet &&
      (attachments.some(Boolean) || rows.some((row) => Object.values(row).some(Boolean)))
    ) {
      setDiscard(action);
      return;
    }
    setDiscard(undefined);
    setError('');
    if (action === 'close') return onClose();
    if (stage === 'choose' || (slips && stage === 'bulk')) return onBack();
    setAttachments([]);
    select([]);
    hide([]);
    change([{}]);
    go(sheet ? 'bulk' : 'choose');
  }
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape' && tool === null) {
        e.stopPropagation();
        if (discard) setDiscard(undefined);
        else leave('close');
      }
    }
    document.addEventListener('keydown', escape, true);
    return () => document.removeEventListener('keydown', escape, true);
  });
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function upload(input: File) {
    if (input.size > 5000000) throw Error('Use an Excel file up to 5 MB or CSV up to 2 MB.');
    if (/\.xlsx$/i.test(input.name)) {
      const sheets = await readPartsExcel(await input.arrayBuffer(), 'fuel');
      if (sheets.length !== 1) throw Error('Use one populated worksheet or paste the desired cells.');
      start(fromCells(sheets[0].rows, 0, slips));
    } else if (/\.csv$/i.test(input.name) && input.size <= MAX_PARTS_CSV_BYTES)
      start(fromCells(readPartsCsv(await input.text()), 0, slips));
    else throw Error('Use an Excel (.xlsx) file up to 5 MB or CSV up to 2 MB.');
  }
  function proceed() {
    const invalid = checked.findIndex((v) => v.error);
    if (invalid >= 0) {
      hide([]);
      focusRow(invalid);
      setError('Row ' + (invalid + 1) + ': ' + checked[invalid].error);
      return;
    }
    if (remaining < 0) {
      setError('Insufficient stock for these deductions. Check litres and tank balance choices.');
      return;
    }
    setError('');
    setPage(0);
    go('review');
  }
  async function save() {
    id.current ||= crypto.randomUUID();
    const payload = JSON.stringify({ rows, batchId: id.current, confirmDuplicates: confirmed });
    const form = new FormData();
    form.set('payload', payload);
    attachments.forEach((file, i) => {
      if (file) form.set(String(i), file);
    });
    const response =
      slips && attachments.some(Boolean)
        ? await fetch('/api/fuel/slips/batch', { method: 'POST', body: form })
        : await fetch(
            storage
              ? '/api/fuel/storage/' + encodeURIComponent(storage.id) + '/missing-entry'
              : '/api/fuel/slips',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: payload,
            },
          );
    const data = await response.json();
    if (!response.ok || !data.ok) {
      setDuplicate(!!data.duplicate);
      throw Error(data.error || 'Could not save fuel entries.');
    }
    onSaved(rows.length);
  }
  return (
    <div
      className={[register.modalOverlay, register.assetEntryOverlay, css.overlay, styles.overlay].join(' ')}
      data-website-overlay
    >
      <div
        className={register.modalBackdrop}
        data-website-overlay
        onClick={() => !discard && leave('close')}
      />
      <section
        tabIndex={-1}
        data-dialog-initial-focus
        role="dialog"
        aria-modal="true"
        aria-labelledby="fuel-batch-title"
        className={[parts.modal, parts.entryModal, css.dialog, styles.bulk, sheet ? view.sheet : ''].join(
          ' ',
        )}
      >
        <div className={parts.closeWrap}>
          <ShareModalCloseButton
            aria-label="Close fuel entries"
            disabled={busy}
            onClick={() => (discard ? setDiscard(undefined) : leave('close'))}
          />
        </div>
        <header className={parts.dialogHeader}>
          <h2 id="fuel-batch-title">
            {discard
              ? 'Discard unsaved entries?'
              : stage === 'edit'
                ? slips
                  ? 'Add fuel slips'
                  : 'Record fuel use'
                : slips
                  ? review
                    ? 'Review fuel slips'
                    : 'Bulk upload'
                  : titles[stage]}
          </h2>
          <p>
            {storage
              ? storage.name +
                ' · ' +
                storage.fuelType.charAt(0).toUpperCase() +
                storage.fuelType.slice(1) +
                ' · ' +
                format(storage.currentLitres) +
                ' available'
              : sheet
                ? 'Fuel slips · Use a serial number or tank code per row'
                : 'Use an asset serial number or a tank code per slip.'}
          </p>
        </header>
        {discard ? (
          <footer className={parts.entryFooter}>
            <button onClick={() => setDiscard(undefined)}>Keep editing</button>
            <button onClick={() => leave(discard, true)}>Discard</button>
          </footer>
        ) : (
          <>
            {sheet && (
              <div className={parts.sheetToolbar + ' ' + view.tools} role="group" aria-label="Sheet tools">
                {review ? (
                  <span>
                    {rows.length} entries · {new Set(checked.map((v) => v.asset?.id).filter(Boolean)).size}{' '}
                    assets{' '}
                    {slips && <>· {new Set(checked.map((v) => v.tank?.id).filter(Boolean)).size} tanks</>} ·{' '}
                    {slips ? (
                      format(total) +
                      ' · ' +
                      amount.toLocaleString('en-ZA', { style: 'currency', currency: 'ZAR' })
                    ) : (
                      <>
                        {format(total)} issued · {format(deducted)} deducted · {format(remaining)} remaining{' '}
                        {checked.some(
                          (v) =>
                            v.entry &&
                            'tankBalanceTreatment' in v.entry &&
                            v.entry.tankBalanceTreatment === 'not_sure',
                        )
                          ? ' · Balance check required'
                          : ''}
                      </>
                    )}
                  </span>
                ) : (
                  <>
                    <span>
                      {selected.length
                        ? selected.length + ' selected'
                        : ready +
                          (slips ? (ready === 1 ? ' slip' : ' slips') : ready === 1 ? ' entry' : ' entries')}
                      {selected.length ? ' · Sheet total ' : ' · '}
                      <b>{format(total)}</b>
                      {slips ? (
                        <>
                          {' '}
                          · <b>{amount.toLocaleString('en-ZA', { style: 'currency', currency: 'ZAR' })}</b>
                        </>
                      ) : (
                        <>
                          {' '}
                          issued · <b>{format(remaining)}</b> remaining
                        </>
                      )}
                      {incomplete > 0 && <> · {incomplete} incomplete</>}
                    </span>
                    <button
                      disabled={rows.length >= maxEntries}
                      onClick={() => {
                        change([...rows, {}]);
                        focusRow(rows.length);
                      }}
                    >
                      + Add row
                    </button>
                    <button onClick={() => setTool('columns')}>
                      <DetailIcon kind="columns" />
                      Columns
                    </button>
                    <button onClick={() => setTool('bulk')}>
                      <DetailIcon kind="edit" />
                      Bulk edit
                    </button>
                    <button
                      disabled={!undo}
                      onClick={() => {
                        if (!undo) return;
                        change(undo.rows);
                        setAttachments(undo.attachments);
                        hide(undo.hidden);
                        setPage(undo.page);
                        select([]);
                        remember(undefined);
                      }}
                    >
                      <DetailIcon kind="undo" />
                      Undo
                    </button>
                  </>
                )}
                {rows.length > pageSize && (
                  <div className={view.pages}>
                    <button disabled={!page} onClick={() => setPage(page - 1)}>
                      Previous
                    </button>{' '}
                    {page + 1} / {Math.ceil(rows.length / pageSize)}{' '}
                    <button disabled={(page + 1) * pageSize >= rows.length} onClick={() => setPage(page + 1)}>
                      Next page
                    </button>
                  </div>
                )}
              </div>
            )}
            {slips && !review && tanks && tanks.length > 0 && stage === 'bulk' && (
              <details style={{ overflow: 'auto', maxHeight: '8rem', marginBottom: 12 }}>
                <summary>View tank codes</summary>
                {tanks.map((t) => (
                  <p key={t.id}>
                    {t.name} · {t.publicFuelStorageCode} · {t.fuelType}
                  </p>
                ))}
              </details>
            )}
            <div
              key={stage + page}
              ref={grid}
              data-sheet-scroll={sheet || undefined}
              style={{ '--pin-width': controlsWidth + width('serial') + 'px' } as React.CSSProperties}
              role={sheet ? 'region' : undefined}
              aria-label={sheet ? 'Fuel spreadsheet' : undefined}
              tabIndex={sheet ? 0 : undefined}
              className={sheet ? view.scroll : css.choiceScroll}
            >
              <fieldset className={css.body} disabled={busy}>
                {!sheet ? (
                  <>
                    <div
                      className={[parts.shareChoices, parts.entryMethods, parts.partsIntent, css.pair].join(
                        ' ',
                      )}
                    >
                      {(stage === 'choose' ? methods : bulkMethods).map(([next, label, hint, tone, path]) => (
                        <button
                          key={next}
                          data-tone={tone}
                          onClick={() => {
                            setError('');
                            if (next === 'single') onSingle?.();
                            else if (next === 'file') file.current?.click();
                            else if (next === 'edit') start([{}]);
                            else go(next);
                          }}
                        >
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
                            <small>{slips && next === 'edit' ? 'Type or paste fuel slips' : hint}</small>
                          </span>
                        </button>
                      ))}
                    </div>
                    {stage === 'bulk' && (
                      <div className={css.example}>
                        <input
                          hidden
                          type="file"
                          accept=".csv,.xlsx"
                          ref={file}
                          aria-label="Upload fuel entries"
                          onChange={(event) => {
                            const input = event.target.files?.[0];
                            event.target.value = '';
                            if (input) void run(() => upload(input));
                          }}
                        />
                        <button aria-expanded={expanded} onClick={() => expand(!expanded)}>
                          See an example
                        </button>
                        {expanded && (
                          <div className={css.exampleContent}>
                            <p>
                              Use one row per fill, up to {maxEntries}.{' '}
                              {slips
                                ? 'For tank purchases, leave levels, usage and work details blank. Up to 25 MB of attachments per batch.'
                                : 'Match by serial number only.'}{' '}
                              Use template headings or keep the same column order.
                            </p>
                            <div style={{ overflow: 'auto' }}>
                              <table>
                                <thead>
                                  <tr>
                                    {columns.map((k) => (
                                      <th key={k}>{labels[k]}</th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  <tr>
                                    {columns.map((k) => (
                                      <td key={k}>{example[k]}</td>
                                    ))}
                                  </tr>
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <table
                    data-entry-grid=""
                    className={parts.editorTable}
                    data-review={review || undefined}
                    style={
                      {
                        '--pin-left': controlsWidth + 'px',
                        width: controlsWidth + visible.reduce((n, k) => n + width(k), 0) + (slips ? 300 : 0),
                      } as React.CSSProperties
                    }
                  >
                    <colgroup>
                      <col style={{ width: controlsWidth }} />
                      {visible.map((k) => (
                        <col key={k} style={{ width: width(k) }} />
                      ))}
                      {slips && <col style={{ width: 300 }} />}
                    </colgroup>
                    <thead>
                      <tr>
                        <th scope="col">
                          {review ? (
                            'Row'
                          ) : (
                            <input
                              type="checkbox"
                              aria-label="Select all rows"
                              checked={selected.length === rows.length}
                              ref={(el) => {
                                if (el)
                                  el.indeterminate = selected.length > 0 && selected.length < rows.length;
                              }}
                              onChange={(e) => select(e.target.checked ? rows.map((_, i) => i) : [])}
                            />
                          )}
                        </th>
                        {visible.map((key, i) => (
                          <th scope="col" data-key={key} key={key}>
                            <SheetColumnHeader
                              label={labels[key]!}
                              hint={optionalColumn(key, slips) ? 'Optional' : undefined}
                              width={width(key)}
                              index={i - 1}
                              count={visible.length - 1}
                              getValues={() => rows.map((row) => row[key] || '')}
                              onMove={
                                review || key === 'serial'
                                  ? undefined
                                  : (d) => layout.move(columns, visible.slice(1), key, d)
                              }
                              onResize={(w, p) => layout.resize(key, w, p)}
                            />
                          </th>
                        ))}
                        {slips && <th>Photo or PDF</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.slice(page * pageSize, (page + 1) * pageSize).map((row, n) => {
                        const i = page * pageSize + n;
                        return (
                          <tr
                            key={i}
                            data-row={i}
                            data-selected={(!review && selected.includes(i)) || undefined}
                          >
                            <td>
                              {review ? (
                                i + 1
                              ) : (
                                <div className={parts.sheetRowControls}>
                                  <input
                                    type="checkbox"
                                    aria-label={'Select row ' + (i + 1)}
                                    checked={selected.includes(i)}
                                    onChange={(e) =>
                                      select(
                                        e.target.checked ? [...selected, i] : selected.filter((n) => n !== i),
                                      )
                                    }
                                  />
                                  <span className={parts.sheetRowNumber}>{i + 1}</span>
                                  <button
                                    type="button"
                                    className={view.actionsButton}
                                    aria-label={'Actions for row ' + (i + 1)}
                                    aria-haspopup="dialog"
                                    onClick={() => setTool(i)}
                                  >
                                    <RowActionsIcon />
                                  </button>
                                </div>
                              )}
                            </td>
                            {visible.map((key, j) => {
                              const entry = checked[i].entry;
                              const computed =
                                entry && (key === 'pricePerLitre' || key === 'totalAmount') && key in entry
                                  ? (entry as ReturnType<typeof parseSlip>)[key]
                                  : null;
                              const props = {
                                'aria-label': labels[key] + ' row ' + (i + 1),
                                value: row[key] || '',
                                onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
                                  change(rows.map((r, k) => (k === i ? { ...r, [key]: e.target.value } : r))),
                              };
                              const list = options[key];
                              return (
                                <td data-key={key} key={key}>
                                  {review ? (
                                    row[key] || computed || '—'
                                  ) : list ? (
                                    <select {...props}>
                                      <option value="">Choose</option>
                                      {props.value && !list.includes(props.value) && (
                                        <option>{props.value}</option>
                                      )}
                                      {list.map((v) => (
                                        <option key={v}>{v}</option>
                                      ))}
                                    </select>
                                  ) : (
                                    <input
                                      {...props}
                                      placeholder={
                                        key === 'serial'
                                          ? 'Type or paste serial'
                                          : key === 'date'
                                            ? 'DD/MM/YYYY'
                                            : key === 'time'
                                              ? 'HH:MM'
                                              : key === 'operator'
                                                ? 'Name or N/A'
                                                : undefined
                                      }
                                      onPaste={(e) => {
                                        const text = e.clipboardData.getData('text');
                                        if (!/[\t\n\r]/.test(text)) return;
                                        e.preventDefault();
                                        try {
                                          const cells = readPartsCsv(text, {
                                            delimiter: '\t',
                                            preserveEmptyRows: true,
                                          });
                                          const values = fromCells(cells, j, slips, visible);
                                          const revealed = hidden.filter((k) => values.some((r) => r[k]));
                                          if (i + values.length > maxEntries)
                                            throw Error('Use up to ' + maxEntries + ' entries.');
                                          if (revealed.length)
                                            hide(hidden.filter((k) => !revealed.includes(k)));
                                          const next = rows.slice();
                                          values.forEach((r, k) => (next[i + k] = { ...next[i + k], ...r }));
                                          change(next);
                                        } catch (e) {
                                          setError(message(e));
                                        }
                                      }}
                                    />
                                  )}
                                  {key === 'serial' && (
                                    <>
                                      <small data-match="yes">
                                        {checked[i].asset?.title || checked[i].tank?.name}
                                      </small>
                                      {Object.values(row).some(Boolean) && (
                                        <small data-match="no">{checked[i].error}</small>
                                      )}
                                    </>
                                  )}
                                </td>
                              );
                            })}
                            {slips && (
                              <td>
                                {review ? (
                                  attachments[i]?.name || '—'
                                ) : (
                                  <>
                                    <input
                                      type="file"
                                      key={attachments[i]?.name || 'empty'}
                                      aria-label={'Attach slip row ' + (i + 1)}
                                      accept="image/jpeg,image/png,image/webp,application/pdf"
                                      onChange={(e) => {
                                        const files = attachments.slice();
                                        files[i] = e.target.files?.[0];
                                        if (
                                          files.reduce((sum, f) => sum + (f?.size || 0), 0) >
                                          25 * 1024 * 1024
                                        ) {
                                          setError('Use up to 25 MB of attachments per batch.');
                                          e.target.value = '';
                                          return;
                                        }
                                        setAttachments(files);
                                        change(rows);
                                      }}
                                    />
                                    {attachments[i] && (
                                      <button
                                        onClick={() => {
                                          const files = attachments.slice();
                                          files[i] = undefined;
                                          setAttachments(files);
                                          change(rows);
                                        }}
                                      >
                                        Remove {attachments[i]?.name}
                                      </button>
                                    )}
                                  </>
                                )}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </fieldset>
            </div>
            {tool !== null && (
              <EntrySheetTools<Column>
                tool={tool}
                columns={ordered}
                labels={labels}
                options={options}
                hidden={hidden}
                locked={['serial', 'tank']}
                defaultKey="date"
                rowCount={rows.length}
                count={selected.length || rows.length}
                scope={selected.length ? 'selected' : 'all'}
                limit={maxEntries}
                onClose={() => setTool(null)}
                onVisibility={(next) => {
                  snapshot();
                  hide(next);
                  setTool(null);
                  const added = hidden.find((k) => !next.includes(k));
                  if (added)
                    requestAnimationFrame(() =>
                      grid.current
                        ?.querySelector<HTMLElement>('th[data-key="' + added + '"]')
                        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' }),
                    );
                }}
                onApply={(key, value) => {
                  change(
                    rows.map((r, i) =>
                      selected.length && !selected.includes(i) ? r : { ...r, [key]: value },
                    ),
                  );
                  setTool(null);
                }}
                onRemove={(i) => {
                  const files = attachments.slice();
                  files.splice(i, 1);
                  setAttachments(files);
                  change(rows.filter((_, j) => i !== j));
                  select([]);
                  setTool(null);
                }}
                onDuplicate={(i) => {
                  const files = attachments.slice();
                  files.splice(i + 1, 0, undefined);
                  setAttachments(files);
                  const next = rows.slice();
                  next.splice(i + 1, 0, { ...rows[i] });
                  change(next);
                  select([]);
                  setTool(null);
                  focusRow(i + 1);
                }}
                onFocus={(i) => {
                  setTool(null);
                  focusRow(i);
                }}
              />
            )}
            {error && (
              <p role="alert" className={styles.error}>
                {error}
              </p>
            )}
            {review && duplicate && (
              <label className={styles.ack}>
                <input type="checkbox" checked={confirmed} onChange={(e) => confirm(e.target.checked)} /> I
                checked the batch and want to include all matching entries.
              </label>
            )}
            <footer className={parts.entryFooter}>
              <button disabled={busy} onClick={() => leave('back')}>
                {review ? 'Edit sheet' : 'Back'}
              </button>
              {stage === 'bulk' && (
                <button
                  disabled={busy}
                  className={css.template}
                  onClick={() => void run(() => template(slips))}
                >
                  Download Excel template
                </button>
              )}
              {sheet && (
                <button
                  className={parts.primary}
                  disabled={busy || (review && duplicate && !confirmed)}
                  onClick={() => (review ? void run(save) : proceed())}
                >
                  {busy
                    ? 'Saving…'
                    : review
                      ? 'Save ' +
                        rows.length +
                        (slips ? (rows.length === 1 ? ' slip' : ' slips') : ' entries')
                      : slips
                        ? 'Review slips'
                        : 'Review entries'}
                </button>
              )}
            </footer>
          </>
        )}
      </section>
    </div>
  );
}
