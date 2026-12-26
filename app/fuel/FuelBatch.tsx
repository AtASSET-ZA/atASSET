'use client';

import SheetColumnHeader, { RowActionsIcon, useSheetColumns } from '../../components/SheetColumnHeader';
import { DetailIcon } from '../../components/PartsDetailFields';
import EntrySheetTools, { type SheetTool } from '../../components/EntrySheetTools';
import FuelSheetTools, { type HistoryItem } from './FuelSheetTools';
import { useSheetHistory, useSheetDraft } from "../../components/SheetSession";
import { slipWarnings, bulkTargets, loadVisibility, optionalColumn, unitError } from './batch-tools';
import SheetAttachment, { fileTypes } from '../../components/SheetAttachment';
import view from './fuel-sheet.module.css';
import { useEffect, useMemo, useState, useRef } from 'react';
import {
  labels as storageLabels,
  type Column,
  slipLabels,
  fuelCellValue,
  parseSlip,
  fromCells,
  checkFuelRow,
  maxEntries,
  serialIndex,
  serialKey,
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
    ? { vatIncluded: ['Yes', 'No'] }
    : { balance: Object.keys(balances) };
  return {
    labels,
    options,
    columns: Object.keys(labels) as Column[],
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
    (k) => ['serial', 'date', 'time', 'cardLast4'].includes(k) || k.endsWith('Number'),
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
  draftScope?:string;
  assets: MissingFuelAsset[];
  history?: HistoryItem[];

  onClose: () => void;
  onBack: () => void;
  onSaved: (count: number) => void;
} & (
  | { slips: true; storage?: never; onSingle?: never }
  | { slips?: false; storage: MissingFuelStorage; onSingle: () => void }
);
export default function FuelBatch({
  draftScope,
  slips = false,
  assets,
  history = [],
  storage,
  onSingle,
  onClose,
  onBack,
  onSaved,
}: Props) {
  const { labels, columns, options } = sheetConfig(slips);
  const [stage, go] = useState<Stage>(slips ? 'bulk' : 'choose');
  const [rows, setRows] = useState<FuelRow[]>([{}]);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [error, setError] = useState('');
  const [duplicate, setDuplicate] = useState(false);
  const [confirmed, confirm] = useState(false);
  const [discard, setDiscard] = useState<'close' | 'back'>();
  const [attachments, setAttachments] = useState<(File | undefined)[]>([]);
  const file = useRef<HTMLInputElement>(null);
  const id = useRef('');
  const review = stage === 'review',
    sheet = stage === 'edit' || review;
  const index = useMemo(() => serialIndex(assets), [assets]);
  const checked = useMemo(() => {
    return rows.map((row) => {
      const asset = index.get(serialKey(row.serial || ''));
      const { errors, entry, metric } = checkFuelRow(row, slips);
      if (
        storage &&
        row.fuelType?.trim() &&
        fuelCellValue('fuelType', row.fuelType).toLowerCase() !==
          fuelCellValue('fuelType', storage.fuelType).toLowerCase()
      ) {
        errors.fuelType = 'Use ' + storage.fuelType + ' for this tank or leave blank.';
      }
      if (row.serial?.trim() && !asset) {
        errors.serial = asset === null ? 'Ambiguous serial number.' : 'Serial number not found.';
      }
      const mismatch = asset && metric && unitError(asset, metric);
      if (mismatch) errors.unit = mismatch;
      return { asset, errors, entry: Object.keys(errors).length ? undefined : entry };
    });
  }, [rows, index, slips, storage]);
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
  const targets = useMemo(() => bulkTargets(rows, selected), [rows, selected]);
  const visibilityKey = storage
    ? 'atasset:fuel-sheet:storage:hidden:' + storage.id
    : 'atasset:fuel-sheet:slips:hidden';
  function saveVisibility(next: Column[]) {
    try { localStorage.setItem(visibilityKey, JSON.stringify(next)); } catch { /* Session only */ }
  }
  const [hidden, hide] = useState<Column[]>([]);
  const {remember,controls} = useSheetHistory({rows,attachments,hidden,page,selected}, state=>{
    setRows(state.rows);setAttachments(state.attachments);hide(state.hidden);saveVisibility(state.hidden);
    select(state.selected);setPage(state.page);setError('');confirm(false);setDuplicate(false);id.current='';
  },stage==='edit' && !busy && tool===null && !discard);
  const draftState=useMemo(()=>({rows,attachments,hidden}),[rows,attachments,hidden]);
  const draft=useSheetDraft(draftScope && JSON.stringify([draftScope,'fuel',storage?.id ?? 'slips']),
    draftState,sheet,attachments.some(Boolean)||rows.some(r=>Object.values(r).some(Boolean)),state=>{
      start(state.rows);setAttachments(state.attachments);hide(state.hidden);
    });
  const matches=useMemo(()=>slips?slipWarnings(checked.map(({entry,asset},i)=>({
    ...rows[i],...(entry && 'documentDate' in entry?entry:{}),assetId:asset?.id,
    litres:entry?.litres,totalAmount:entry && 'totalAmount' in entry?entry.totalAmount:undefined,
  })),history,attachments):[],[slips,checked,rows,history,attachments]);
  const slipHints = useMemo(() => {
    if (!slips) return [];
    const counts = new Map<string, number>();
    const add = (key: string) => counts.set(key, (counts.get(key) ?? 0) + 1);
    for (const slip of history) if (slip.assetId && slip.documentDate) add(slip.assetId + ':' + slip.documentDate);
    const days = checked.map(({asset, entry}) => {
      if (!asset || !entry || !('documentDate' in entry)) return '';
      const key = asset.id + ':' + entry.documentDate;
      add(key);
      return key;
    });
    return checked.map(({entry}, i) => {
      if (!entry || !('documentDate' in entry)) return null;
      return {
        sameDay: !entry.documentTime && (counts.get(days[i]) ?? 0) > 1,
        unchanged: Number(entry.assetFuelPercentBefore) === Number(entry.assetFuelPercentAfter),
      };
    });
  }, [slips, history, checked]);
  const missingFile=slips?rows.findIndex((row,i)=>!attachments[i] && Object.values(row).some(Boolean)):-1;
  const fileCount=attachments.filter(Boolean).length;
  const attachmentBytes=attachments.reduce((sum,f)=>sum+(f?.size||0),0);
  const grid = useRef<HTMLDivElement>(null);
  const layout = useSheetColumns('atasset:fuel-sheet:' + (slips ? 'slips' : 'storage'));
  const ordered: Column[] = ['serial', ...layout.ordered(columns).filter((k) => k !== 'serial')];
  const ready = checked.filter((v) => v.entry).length;
  const incomplete = rows.filter(
    (row, i) => !checked[i].entry && (attachments[i] || Object.values(row).some((value) => value?.trim())),
  ).length;
  const visible = review ? ordered : ordered.filter((k) => !hidden.includes(k));
  const width = (key: Column) =>
    layout.widths[key] ?? widths[key] ?? Math.max(162, (labels[key]?.length || 0) * 9 + 78);
  const controlsWidth = review ? 62 : 130;
  function focusRow(i: number, field?: Column) {
    setPage(Math.floor(i / pageSize));
    requestAnimationFrame(() =>
      grid.current
        ?.querySelector<HTMLInputElement>(
          field
            ? `tr[data-row="${i}"] td[data-key="${field}"] :is(input,select)`
            : 'tr[data-row="' +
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
    remember({ rows, attachments, hidden, page, selected });
  }
  function applyVisibility(next: Column[]) {
    snapshot();
    saveVisibility(next);
    hide(next);
    setTool(null);
    const added = hidden.find(k => !next.includes(k));
    if (added) requestAnimationFrame(() =>
      grid.current?.querySelector<HTMLElement>('th[data-key="' + added + '"]')
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' }),
    );
  }
  function start(next: FuelRow[]) {
    setAttempted(false);
    change(next);
    remember(undefined);
    select([]);
    setPage(0);
    const preferred = loadVisibility(visibilityKey, slips);
    hide(preferred.filter(key => !next.some(r => r[key]?.trim())));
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
    if(force)draft.clear();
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
  function attach(i: number, list: FileList | null) {
    const files = attachments.slice();
    if (list && (list.length !== 1 || !list[0].size || !fileTypes.includes(list[0].type))) {
      setError('Row ' + (i + 1) + ': Attach one non-empty JPG, PNG, WebP or PDF.');
      return;
    }
    if (!slips && list && list[0].size > 12 * 1024 * 1024) {
      setError('Row ' + (i + 1) + ': Storage evidence must be 12 MB or smaller.');
      return;
    }
    files[i] = list?.[0];
    if (files.reduce((sum, f) => sum + (f?.size || 0), 0) > 25 * 1024 * 1024) {
      setError('Use up to 25 MB of attachments per batch.');
      return;
    }
    setAttachments(files);
    change(rows);
  }

  function proceed() {
    setAttempted(true);
    const invalid = checked.findIndex((v) => !v.entry);
    if (invalid >= 0) {
      hide(hidden.filter((key) => !checked.some((row) => row.errors[key])));
      focusRow(
        invalid,
        ordered.find((key) => checked[invalid].errors[key]),
      );
      setError('Row ' + (invalid + 1) + ': Check the highlighted cells.');
      return;
    }
    if (remaining < 0) {
      setError('Insufficient stock for these deductions. Check litres and tank balance choices.');
      return;
    }
    setError('');
    setDuplicate(matches.some(Boolean));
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
    const multipart = attachments.some(Boolean);
    const endpoint = storage
      ? '/api/fuel/storage/' + encodeURIComponent(storage.id) + '/missing-entry'
      : multipart
        ? '/api/fuel/slips/batch'
        : '/api/fuel/slips';
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: multipart ? undefined : { 'Content-Type': 'application/json' },
      body: multipart ? form : payload,
    });
    const data = await response.json();
    if (!response.ok || !data.ok) {
      setDuplicate(!!data.duplicate || matches.some(Boolean));
      throw Error(data.error || 'Could not save fuel entries.');
    }
    draft.clear();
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
                ? 'Fuel slips · Use the asset serial number for each slip.'
                : 'Link each slip using the asset serial number.'}
          </p>
        </header>
        {(stage==='choose'?null:draft.prompt) ?? (discard ? (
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
                    assets ·{' '}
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
                    <button disabled={!targets.length} onClick={() => setTool('bulk')}>
                      <DetailIcon kind="edit" />
                      Bulk edit
                    </button>
                    {controls}
                    {draft.status}
                  </>
                )}
                {storage && remaining < 0 && <strong role="alert" className={styles.error}>
                  Insufficient stock · {format(-remaining)} short · {format(deducted)} to deduct
                </strong>}
                {slips && <>
                  <span>{fileCount} attached · {(attachmentBytes/1048576).toFixed(1)} / 25 MB</span>
                  {!review && missingFile>=0 && <button onClick={()=>{
                    setPage(Math.floor(missingFile/pageSize));
                    requestAnimationFrame(()=>grid.current?.querySelector<HTMLElement>('tr[data-row="'+missingFile+'"] td:last-child button')?.focus());
                  }}>Find missing attachment</button>}
                  {matches.some(Boolean) && <button onClick={()=>{
                    const i=matches.findIndex((v,i)=>v && i>=(page+1)*pageSize);
                    const row=i<0?matches.findIndex(Boolean):i;
                    setPage(Math.floor(row/pageSize));
                    requestAnimationFrame(()=>grid.current?.querySelector('[data-row="'+row+'"]')?.scrollIntoView({block:'nearest'}));
                  }}>{matches.filter(Boolean).length} possible {matches.filter(Boolean).length===1?'duplicate':'duplicates'}</button>}
                </>}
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
                        width: controlsWidth + visible.reduce((n, k) => n + width(k), 0) + 300,
                      } as React.CSSProperties
                    }
                  >
                    <colgroup>
                      <col style={{ width: controlsWidth }} />
                      {visible.map((k) => (
                        <col key={k} style={{ width: width(k) }} />
                      ))}
                      <col style={{ width: 300 }} />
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
                        <th scope="col">Photo or PDF</th>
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
                              const issue = (attempted || row[key]?.trim()) && checked[i].errors[key];
                              const issueId = 'fuel-error-' + i + '-' + key;
                              const update = (value: string) => {
                                if (value !== (row[key] || ''))
                                  change(rows.map((r, k) => (k === i ? { ...r, [key]: value } : r)));
                              };
                              const props = {
                                'aria-invalid': Boolean(issue),
                                'aria-describedby': issue ? issueId : undefined,
                                'aria-label': labels[key] + ' row ' + (i + 1),
                                value: row[key] || '',
                                onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
                                  update(fuelCellValue(key, e.target.value, true)),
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
                                      onBlur={
                                        ['date', 'time', 'unit', 'fuelType'].includes(key)
                                          ? (e) => update(fuelCellValue(key, e.target.value))
                                          : undefined
                                      }
                                      inputMode={key === 'date' || key === 'time' ? 'numeric' : undefined}
                                      placeholder={
                                        key === 'fuelType'
                                          ? storage?.fuelType || 'Diesel, Petrol…'
                                          : key === 'unit'
                                            ? slips
                                              ? 'km, Hours, N/A'
                                              : 'km, Hours, %, N/A'
                                            : key === 'serial'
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
                                  {key === 'serial' && slipHints[i]?.sameDay && <small className={styles.warning}>Another fill on this date. Add the time if known.</small>}
                                  {key === 'serial' && slipHints[i]?.unchanged && <small className={styles.warning}>Fuel level unchanged. Check both percentages.</small>}
                                  {key === 'serial' && matches[i] && <small className={styles.warning}>{matches[i]}</small>}
                                  {key === 'serial' && checked[i].asset && (
                                    <small data-match="yes">{checked[i].asset?.title}</small>
                                  )}
                                  {issue && (
                                    <small id={issueId} data-match="no">
                                      {issue}
                                    </small>
                                  )}
                                </td>
                              );
                            })}
                            <td>
                              {review ? (
                                attachments[i]?.name || '—'
                              ) : (
                                <SheetAttachment
                                  slips={slips}
                                  index={i}
                                  file={attachments[i]}
                                  onChange={(list) => attach(i, list)}
                                />
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </fieldset>
            </div>
            {tool === 'columns' || tool === 'bulk' ? (
              <FuelSheetTools tool={tool} tank={storage?.name} slips={slips} rows={rows} index={index}
                history={storage ? history.filter(e => e.storageId === storage.id) : history} hidden={hidden}
                targets={targets} selected={!!selected.length} resetLayout={layout.reset} onVisibility={applyVisibility}
                onClose={() => setTool(null)}
                onChange={(next, field) => {
                  change(next);
                  hide(hidden.filter(k => k !== field));
                  setTool(null);
                  focusRow(next.findIndex((r,i) => r !== rows[i]), field);
                }}
              />
            ) : tool !== null && (
              <EntrySheetTools<Column>
                tool={tool}
                columns={ordered}
                labels={labels}
                options={options}
                formatValue={fuelCellValue}
                hidden={hidden}
                locked={['serial']}
                defaultKey="date"
                rowCount={rows.length}
                count={selected.length || rows.length}
                scope={selected.length ? 'selected' : 'all'}
                limit={maxEntries}
                onClose={() => setTool(null)}
                onVisibility={applyVisibility}
                onApply={(key, value) => {
                  change(
                    rows.map((r, i) =>
                      selected.length && !selected.includes(i)
                        ? r
                        : { ...r, [key]: fuelCellValue(key, value) },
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
            {review && slipHints.some(hint => hint?.unchanged) && (
              <p role="status" className={styles.warning}>Some fuel levels haven’t changed. Edit the sheet or continue with the recorded levels.</p>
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
                  disabled={busy || remaining<0 || (review && duplicate && !confirmed)}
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
        ))}
      </section>
    </div>
  );
}
