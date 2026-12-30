"use client";
import { entryLabel, listError, useStockList } from './ListTypeContext';
import SuggestionInput from './SuggestionInput';
import ListPagination from './ListPagination';
import {useSheetDraft,useSheetHistory} from './SheetSession';
import {PartStockPhoto} from './PartStockPhoto';
import {displayPartPrice,partAlias,partKey,sheetTotals,type StockAction,type StockItem} from '../lib/parts-editor';
import PricingVatToggle from './PricingVatToggle';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  type PartDetailField,
  PART_DETAIL_PRESETS,
  readPartsCsv,
  partsTableCsv,
  parsePartNumericValue,
} from "../lib/parts-network-csv";
import { columnLetter, inspectPartsTable, mappedPartColumns } from "../lib/parts-import-mapping";
import { readPartsExcel } from "../lib/parts-network-excel";
import {
  PART_LABELS,
  PART_FIELDS,
  EDITOR_COLUMNS,
  pastePartsCells,
  partCellErrors,
} from "../lib/parts-editor";
import { AddPartField, PartDetailInputs, PartInput, DetailIcon } from "./PartsDetailFields";
import VatPriceInput from "./VatPriceInput";
import PartsChoice from "./PartsChoice";
import ModalSelect from "./AssetModalSelect";
import SheetColumnHeader, { RowActionsIcon, useSheetColumns } from "./SheetColumnHeader";
import SpreadsheetUpload from "./SpreadsheetUpload";
import importStyles from "./PartsImportForm.module.css";
import PartsSheetTools, { type SheetTool } from "./PartsSheetTools";
import priceStyles from "./asset-register/AssetDisposal.module.css";
import styles from "../app/dealer/parts/parts.module.css";
const defaultColumnWidths = [198, 260, 128, 160, 164];

type Details = {
  businessName: string;
  town: string;
  phone: string;
  email: string;
  vatIncluded: boolean;
};
type Preview = {
  revision: number;
  summary: { added: number; updated: number; removed: number; total: number };
};
export default function PartsImportForm({
  initialFields = [],
  listId,
  listName,
  initialDetails,
  draftScope, editSnapshot,stock,loadStock,
  onBack,
  request,
  onComplete,
  onBusyChange,
  onStageChange,
}: {
  onStageChange?: (stage: string) => void;
  initialFields?: PartDetailField[];
  listId?: string;
  listName?: string;
  initialDetails: Details;
  stock?:{rows:StockItem[];revision:number};
  loadStock:()=>Promise<unknown>;
  draftScope?: string;
  editSnapshot?: {rows: string[][]; revision: number};
  onBack: () => void;
  request: (body: Record<string, unknown>) => Promise<any>;
  onComplete: (addAnother?: boolean) => Promise<void>;
  onBusyChange: (busy: boolean) => void;
}) {
  const isStock = useStockList();
  const [source, setSource] = useState<"manual" | "sheet" | "file" | null>(
    editSnapshot ? "sheet" : null,
  );
  const [hiddenInputs,setHiddenInputs]=useState<number[]>([]);
  const [hiddenDetails,setHiddenDetails]=useState<string[]>([]);
  const [priceIncluded,setPriceIncluded]=useState(initialDetails.vatIncluded);
  const [extraFields,setExtraFields] = useState<PartDetailField[]>(initialFields);
  const [importedDetailIds,setImportedDetailIds] = useState<string[]>([]);
  const baseLabels = isStock ? ["Stock code", ...PART_LABELS.slice(1)] : PART_LABELS;
  const labels = [...baseLabels,...extraFields.map(f=>f.label)];
  const emptyRow = () => Array(5 + extraFields.length).fill("") as string[];
  function addField(field:PartDetailField) {if(extraFields.some(f=>f.id===field.id)){setHiddenDetails(hiddenDetails.filter(id=>id!==field.id));return;}snapshot();revealColumn.current = "detail:" + field.id;setExtraFields([...extraFields,field]);setRows(rows.map(r=>[...r,""]));setPreview(null);}
  const [details, setDetails] = useState(initialDetails);
  const [fileName, setFileName] = useState("");
  const [pasteMode, setPasteMode] = useState(false);
  const [pastedTable, setPastedTable] = useState("");
  const [raw, setRaw] = useState<string[][]>([]);
  const [sheets, setSheets] = useState<{ name: string; rows: string[][] }[]>(
    [],
  );
  const [sheetIndex, setSheetIndex] = useState(0);
  const [hasHeader, setHasHeader] = useState(true);
  const [mapping, setMapping] = useState<string[]>([]);
  const columns = useMemo(() => mappedPartColumns(mapping), [mapping]);
  const mappedSignature = useRef("");
  const [issuesOnly, setIssuesOnly] = useState(false);
  const importHeading = useRef<HTMLHeadingElement>(null);
  const [rows, setRows] = useState<string[][]>(() => editSnapshot?.rows.length ? editSnapshot.rows : [emptyRow()]);
  const [stage, setStage] = useState<
    "choose" | "file" | "mapping" | "entry" | "settings" | "review"
  >(editSnapshot ? "entry" : "choose");
  useLayoutEffect(() => { importHeading.current?.focus(); }, [stage]);
  useEffect(() => { onStageChange?.(source === "file" && stage !== "choose" ? `import-${stage}` : source === "sheet" && stage === "entry" ? "sheet-entry" : stage); }, [stage, source, onStageChange]);
  const [attempted, setAttempted] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [saved, setSaved] = useState("");
  const [tool, setTool] = useState<SheetTool | null>(null);
  const preference = 'aim4price:parts-sheet:hidden:' + (listId ?? 'draft');
  function savedVisibility() {
    try {
      const ids = JSON.parse(localStorage.getItem(preference) || '[]');
      return Array.isArray(ids) ? [...PART_FIELDS,...extraFields.map(f=>'detail:'+f.id)]
        .flatMap((id,i)=>i!==0 && i!==2 && ids.includes(id) ? [i] : []) : [];
    } catch { return []; }
  }
  const [hiddenColumns, setHiddenColumns] = useState<number[]>(savedVisibility);
  function rememberVisibility(indices: number[]) {
    setHiddenColumns(indices);
    if (source !== 'file') {
      try { localStorage.setItem(preference,JSON.stringify(indices.map(i=>columnIds[i]))); }
      catch { /* Storage may be disabled. */ }
    }
  }
  const addRowFocus = useRef<number | null>(null);
  const [page, setPage] = useState(0);
  const sheetRef = useRef<HTMLDivElement>(null);
  const horizontalRef = useRef<HTMLDivElement>(null);
  const revealColumn = useRef<string | null>(null);
  const horizontalPosition = useRef(0);
  const [horizontalSize, setHorizontalSize] = useState({width: 0, content: 0});
  const layout = useSheetColumns('aim4price:parts-sheet:' + (listId ?? 'draft'));
  const columnIds = [...PART_FIELDS, ...extraFields.map(field => 'detail:' + field.id)];
  const orderedColumns = [0, ...layout.ordered(columnIds.slice(1)).map(id => columnIds.indexOf(id))];
  const visibleColumns = orderedColumns.filter(index => !hiddenColumns.includes(index));
  const visibleIds = visibleColumns.map(i => columnIds[i]);
  const widthOf = (i: number) => layout.widths[columnIds[i]] ?? defaultColumnWidths[i] ?? 180;
  const sheetGeometry = (layout.widths.photo ?? 244) + ':' + visibleColumns.map(i => columnIds[i] + ':' + widthOf(i)).join('|');
  function panSheet(left: number) {
    horizontalPosition.current = left;
    sheetRef.current?.querySelectorAll("tr").forEach(row => {
      if (Math.abs(row.scrollLeft - left) > 1) row.scrollLeft = left;
    });
    if (horizontalRef.current && Math.abs(horizontalRef.current.scrollLeft - left) > 1) horizontalRef.current.scrollLeft = left;
  }
  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    const measure = () => {
      const header = sheet.querySelector("thead tr");
      if (!header) return;
      setHorizontalSize({width: header.clientWidth, content: header.scrollWidth});
      const maxLeft = header.scrollWidth - header.clientWidth;
      const added = Array.from(header.querySelectorAll<HTMLElement>("th[data-field]")).find(cell => cell.dataset.field === revealColumn.current);
      if (added) {
        // Measure the new field in the committed layout, including a saved width or custom order.
        const cell = added.getBoundingClientRect(), view = header.getBoundingClientRect();
        const scale = view.width / header.clientWidth || 1;
        const left = header.scrollLeft + (cell.left - view.left) / scale;
        const stickyWidth = header.firstElementChild?.getBoundingClientRect().width ?? 0;
        const target = Math.min(left - stickyWidth / scale, Math.max(header.scrollLeft, left + added.offsetWidth - header.clientWidth));
        panSheet(Math.max(0, Math.min(target, maxLeft)));
        revealColumn.current = null;
      } else {
        panSheet(Math.min(horizontalPosition.current, maxLeft));
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(sheet);
    return () => observer.disconnect();
  }, [stage, source, sheetGeometry, rows.length, page]);
  useLayoutEffect(() => {
    if (horizontalRef.current) horizontalRef.current.scrollLeft = horizontalPosition.current;
  }, [horizontalSize]);
  useLayoutEffect(() => {
    if (addRowFocus.current === null) return;
    const input = sheetRef.current?.querySelector<HTMLInputElement>(`[aria-label="${baseLabels[0]} ${addRowFocus.current + 1}"]`);
    if (input) { input.focus(); input.scrollIntoView({block: "nearest"}); addRowFocus.current = null; }
  });
  const sheetEntry = stage === "entry" && source !== "manual";
  const [choices,setChoices]=useState(new Map<string,StockAction>());
  const [photos,setPhotos]=useState(new Map<string,string|null>());
  const [focused,setFocused]=useState('');
  const photoWidth=layout.widths.photo ?? 244;
  const savedParts=useMemo(()=>new Map((stock?.rows??[]).map(item=>[partKey(item.part_number),item])),[stock]);
  const existing=useMemo(()=>editSnapshot||source==='manual'?new Map<string,StockItem>():savedParts,[editSnapshot,source,savedParts]);
  const bins=useMemo(()=>[...new Set(stock?.rows.map(r=>r.details?.location).filter(Boolean))].sort(),[stock]);
  const normalise=(row:string[])=>row.map((v,j)=>{
    const field=j===4?'brand':extraFields[j-5]?.id;
    if(!field||source==='manual')return v;
    if(editSnapshot){
      const old=savedParts.get(partKey(row[0]));
      if(old && (j===4 ? old.brand : old.details?.[field])===v)return v;
    }
    return partAlias(field,v);
  });
  const [selected, setSelected] = useState<number[]>([]);

  const mode = editSnapshot ? "replace" : "add";
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [modified,setModified]=useState(false);
  const state={rows,fields:extraFields,hidden:hiddenColumns,photos,choices,mapping,page,selected,modified};
  function restore(data:typeof state) {
    setRows(data.rows);setPhotos(data.photos);setChoices(data.choices);setExtraFields(data.fields);
    setHiddenColumns(data.hidden);setMapping(data.mapping);setPage(data.page);setSelected([]);
    setModified(data.modified);setError('');setPreview(null);
  }
  const {remember,controls}=useSheetHistory(state,restore,sheetEntry && !tool && !busy && !preview);
  function snapshot(){
    if(source==='manual')return;
    remember(state);
    setModified(true);
  }
  const revision=editSnapshot?.revision;
  const draftState=useMemo(()=>({rows,fields:extraFields,hidden:hiddenColumns,photos,choices,mapping,page,
    selected,modified,revision,details,importedDetailIds,source,raw,sheets,sheetIndex,hasHeader,fileName,originalFields:initialFields}),
    [rows,extraFields,hiddenColumns,photos,choices,mapping,page,selected,modified,revision,details,importedDetailIds,source,raw,sheets,sheetIndex,hasHeader,fileName,initialFields]);
  const draft=useSheetDraft(draftScope && listId && JSON.stringify([draftScope,'parts',listId,mode]),draftState,
    source!=='manual' && ['entry','settings','review'].includes(stage),
    editSnapshot?modified:rows.some(r=>r.some(v=>v.trim())), data=>{
      restore(data);setDetails(data.details);setImportedDetailIds(data.importedDetailIds);
      setRaw(data.raw);setSheets(data.sheets);setSheetIndex(data.sheetIndex);setHasHeader(data.hasHeader);setFileName(data.fileName);
      setSource(data.source);setStage('entry');setAttempted(false);remember(null);
    },data=>data.revision!==revision || JSON.stringify(initialFields)!==JSON.stringify(data.originalFields));
  const cellErrors = useMemo(() => partCellErrors(rows), [rows]);
  const errors = Object.fromEntries(
    Object.entries(cellErrors).map(([i, cells]) => [
      i,
      Object.values(cells)[0],
    ]),
  );
  const invalid = Object.keys(errors).length;
  const populated = rows.filter((r) => r.some((v) => v.trim()));
  const totals=sheetTotals(rows,cellErrors,existing,choices);
  const keys=populated.map(row=>partKey(row[0]));
  const matches=keys.filter(k=>existing.has(k));
  function decide(codes:string[],action:StockAction){
    const next=new Map(choices);
    codes.forEach(code=>next.set(code,action));
    snapshot();
    setChoices(next);setPreview(null);setError('');
  }
  const actions:StockAction[]=['add','replace','skip'];
  const showError = (i: number, j: number) =>
    (attempted || (source === "manual" ? touched[`${i}:${j}`] : rows[i]?.[j]?.trim())) ? cellErrors[i]?.[j] : undefined;
  function choose(next: "manual" | "sheet" | "file") {
    if (source !== next) {
      setPhotos(new Map());setChoices(new Map());
      setRows(
        next === "sheet" ? Array.from({ length: 8 }, emptyRow) : [emptyRow()],
      );
      setRaw([]);
      setSheets([]);
      setSelected([]);
      remember(null);
      setPage(0);
    }
    setHiddenColumns(next === "sheet" ? savedVisibility() : []);
    setIssuesOnly(false);
    setPreview(null);
    setSource(next);
    setStage(next === "file" ? "file" : "entry");
    setError("");
    setSaved("");
    setAttempted(false);
    setTouched({});
  }
  function continueEntry() {
    setAttempted(true);
    if (!populated.length && !editSnapshot) {
      setError((isStock ? "Add at least one item to continue." : "Add at least one part to continue."));
      return;
    }
    if (invalid) {
      setHiddenColumns(current => source === "file" ? current.filter(j => !Object.values(cellErrors).some(cells => cells[j])) : []);
      setError("Check the highlighted cells.");
      setPage(issuesOnly ? 0 : Math.floor(Number(Object.keys(errors)[0]) / 50));
      return;
    }
    setError("");
    if (totals.pending) {
      setIssuesOnly(false);
      setPage(Math.floor(rows.findIndex(r=>existing.has(partKey(r[0]))&&!choices.has(partKey(r[0])))/50));
      setError((isStock ? "Choose Add, Replace or Skip for each existing item." : "Choose Add, Replace or Skip for each existing part."));return;
    }
    if(totals.skipped && totals.skipped===populated.length){setError((isStock ? "Include at least one item." : "Include at least one part."));return;}
    if (editSnapshot || source === "file") void review();
    else setStage("settings");
  }
  async function review() {
    await run(async () => {
      setPreview(await request({action: "preview", ...payload()}));
      if (source !== "file") setStage("review");
    });
  }
  async function save(addAnother = false) {
    if (!preview) return;
    await request({
      action: "import",
      ...payload(),
      revision: preview.revision,
    });
    if(source!=='manual') draft.clear();
    await onComplete(addAnother);
    if (addAnother) {
      setRows([emptyRow()]);
      setPreview(null);
      setStage("entry");
      setAttempted(false);
      setTouched({});
      setSaved((isStock ? "Item saved. Add the next one." : "Part saved. Add the next one."));
    }
  }
  async function run(work: () => Promise<void>) {
    setError("");
    setBusy(true);
    onBusyChange(true);
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : (isStock ? "Could not read these items." : "Could not read these parts."));
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  }
  function change(next: string[][], removing = false) {
    if (editSnapshot && !removing && rows.some((row, i) => row.some(v => v.trim()) && !next[i]?.some(v => v.trim()))) {
      setError((isStock ? "Use the row actions to delete items. Clearing cells does not remove a saved item." : "Use the row actions to delete parts. Clearing cells does not remove a saved part."));
      return;
    }
    snapshot();
    // Keep stock decisions scoped to identifiers still in the sheet.
    if (choices.size || photos.size) {
      const remaining = new Set(next.flatMap((row,i) => {
        const key = partKey(row[0]);
        // Bulk renaming must never move a photo or stock decision to a different row.
        return removing || next.length !== rows.length || partKey(rows[i][0]) === key ? [key] : [];
      }));
      setChoices(new Map([...choices].filter(([key]) => remaining.has(key))));
      const kept = new Map([...photos].filter(([key]) => remaining.has(key)));
      if (!removing && kept.size < photos.size) {
        setError((isStock ? "Stock code changed. Attach the photo again for the new number." : "Part number changed. Attach the photo again for the new number."));
      }
      setPhotos(kept);
    }
    setRows(next);
    setPreview(null);

  }
  function loadTable(table: string[][]) {
    table = table.filter(row => row.some(cell => cell.trim()));
    const result = inspectPartsTable(table, extraFields);
    setRaw(table);
    setHasHeader(result.hasHeader);
    setMapping(result.mapping);
    setExtraFields([...extraFields, ...result.addedFields]);
    mappedSignature.current = "";
    setStage("mapping");
    setPreview(null);
  }
  function changeHeader(checked: boolean) {
    setHasHeader(checked);
    // Re-detect headings only when requested; existing manual choices stay in place.
    if (checked) {
      const result = inspectPartsTable(raw, extraFields, true);
      const next = [...mapping];
      result.mapping.forEach((key, i) => { if (!next[i] && key && !next.includes(key)) next[i] = key; });
      setMapping(next);
      setExtraFields([...extraFields, ...result.addedFields]);
    }
  }
  async function loadFile(file: File) {
    await run(async () => {
      if (file.name.toLowerCase().endsWith(".xlsx")) {
        if (file.size > 5000000) throw new Error("Use an Excel file smaller than 5 MB.");
        const result = await readPartsExcel(await file.arrayBuffer());
        if (!result.length) throw new Error("No populated worksheets found.");
        loadTable(result[0].rows);
        setSheets(result);
        setSheetIndex(0);
      } else {
        if (!file.name.toLowerCase().endsWith(".csv")) throw new Error("Choose a CSV or .xlsx file.");
        if (file.size > 2000000) throw new Error("Use a CSV file smaller than 2 MB.");
        loadTable(readPartsCsv(await file.text()));
        setSheets([]);
      }
      setFileName(file.name);
    });
  }
  function mapTable() {
    if (mappingIssue) throw new Error(mappingIssue);
    const data = raw.slice(hasHeader ? 1 : 0).filter(row => row.some(cell => cell.trim()));
    if (!data.length || data.length > 20000) throw new Error((isStock ? "Include between 1 and 20,000 items." : "Include between 1 and 20,000 parts."));
    const signature = JSON.stringify([hasHeader, mapping]);
    // Going back to check the mapping must not erase edits in an unchanged preview.
    if (signature !== mappedSignature.current) {
      setPhotos(new Map());setChoices(new Map());
      setRows(data.map(r => [...PART_FIELDS.map(k => r[columns[k] ?? -1] ?? ""), ...extraFields.map(f => r[columns.details?.[f.id] ?? -1] ?? "")]));
      setImportedDetailIds(extraFields.filter(f => (columns.details?.[f.id] ?? -1) >= 0).map(f => f.id));
      setHiddenColumns([...PART_FIELDS.map((k, i) => (columns[k] ?? -1) < 0 ? i : -1), ...extraFields.map((f, i) => (columns.details?.[f.id] ?? -1) < 0 ? 5 + i : -1)].filter(i => i >= 0));
      setPreview(null);
      remember(null);
      mappedSignature.current = signature;
    }
    setAttempted(false);
    setTouched({});
    setIssuesOnly(false);
    setStage("entry");
    setPage(0);
    setSelected([]);
  }
  const columnCount = mapping.length;
  const availableFields = [...extraFields, ...PART_DETAIL_PRESETS.filter(p => extraFields.length < 12 && !extraFields.some(f => f.id === p.id || f.label.toLowerCase() === p.label.toLowerCase()))];
  const fieldOptions = [...PART_FIELDS.map((key, i) => ({value: key, label: baseLabels[i]})), ...availableFields.map(f => ({value: `detail:${f.id}`, label: `${f.label}${f.private ? " (private)" : ""}`}))];
  const missingRequired = [columns.partNumber < 0 ? (isStock ? "stock code" : "part number") : "", columns.quantity < 0 ? "quantity" : ""].filter(Boolean);
  const unmatched = mapping.filter(value => !value).length;
  const mappingIssue = missingRequired.length ? `Choose a column for ${missingRequired.join(" and ")}.` : unmatched ? `Choose a field or Skip for ${unmatched} ${unmatched === 1 ? "column" : "columns"}.` : "";
  const skipped = mapping.filter(value => value === "skip").length;
  const sourceRows = raw.slice(hasHeader ? 1 : 0).filter(row => row.some(cell => cell.trim()));
  const payload = () => ({
    csv: partsTableCsv(populated.map(normalise)),
    ...(matches.length?{stockRevision:stock?.revision, stockChoices:matches.map(code=>({code,action:choices.get(code)}))}:{}),
    ...(photos.size?{photos:keys.filter(code=>photos.has(code)&&choices.get(code)!=='skip').map(code=>({code,image:photos.get(code)}))}:{}),
    columns: {...EDITOR_COLUMNS, details:Object.fromEntries(extraFields.flatMap((f,i)=>(source !== "manual" || !hiddenDetails.includes(f.id)) && (source !== "file" || importedDetailIds.includes(f.id) || populated.some(r=>r[5+i]?.trim())) ? [[f.id,5+i]] : []))},
    extraFields:source==="manual" ? extraFields.filter(f=>!hiddenDetails.includes(f.id) || initialFields.some(old=>old.id===f.id)) : extraFields,
    removedFieldIds: initialFields.filter(f=>!extraFields.some(next=>next.id===f.id)).map(f=>f.id),
    options: { hasHeader: false },
    mode,
    ...(editSnapshot ? {baseRevision: editSnapshot.revision} : {}),
    ...details,
  });
  const visibleIndexes = rows.map((_, i) => i).filter(i => !issuesOnly || Boolean(cellErrors[i]));
  const visible = visibleIndexes.slice(page * 50, page * 50 + 50);
  useEffect(() => { setPage(current => Math.min(current, Math.max(0, Math.ceil(visibleIndexes.length / 50) - 1))); }, [visibleIndexes.length]);
  const fileFlow = source === "file" && stage !== "choose";
  const addRowButton = <button disabled={busy || rows.length >= 20000} onClick={() => {
    addRowFocus.current = rows.length;
    change([...rows, emptyRow()]);
    setPage(Math.floor(rows.length / 50));
  }}>+ Add row</button>;
  const selectedSet=new Set(selected);
  const selectedTotals=selected.length ? sheetTotals(rows.map((r,i)=>selectedSet.has(i)?r:['']),cellErrors,existing,choices):null;
  if(draft.prompt && source && source!=='manual')return draft.prompt;
  const stockTotals=<span className={importStyles.stockTotals}>
    {selectedTotals && <>{selected.length} selected · <b>{selectedTotals.units.toLocaleString('en-ZA')} units</b> · <b>{selectedTotals.value}</b> {details.vatIncluded?'incl.':'excl.'} VAT<br/>Sheet total · </>}{populated.length+' '+(entryLabel(isStock, populated.length))} · <b>{totals.units.toLocaleString('en-ZA')} units</b> · <b>{totals.value}</b> {details.vatIncluded?'incl.':'excl.'} VAT
    {totals.unpriced>0 && ' · '+totals.unpriced+' unpriced'}{invalid>0 && ' · '+invalid+' incomplete'}
  </span>;
  const sheetTools = <div className={styles.sheetToolbar} role="group" aria-label="Sheet tools">
        {stockTotals}
        {source !== "file" && addRowButton}
        <button disabled={busy} onClick={() => setTool({kind: "columns"})}><DetailIcon kind="columns"/>Columns</button>
        <button disabled={busy || !populated.length} onClick={() => setTool({kind: "bulk"})}><DetailIcon kind="edit"/>Bulk edit</button>
        {controls}
        {draft.status}
      </div>;
  return (
    <div data-keyboard-flow data-parts-import={fileFlow || undefined} className={`${styles.importForm} ${sheetEntry ? styles.stockSheet : ""}`}>
      {error && (
        <p role="alert" className={styles.error}>
          {listError(error, isStock)}
        </p>
      )}
      {saved && (
        <p role="status" className={styles.notice}>
          {saved}
        </p>
      )}
      {tool && <PartsSheetTools addColumn={<AddPartField column fields={extraFields} onAdd={field=>{setTool(null);addField(field);}}/>} removableFieldIds={extraFields.filter(f=>editSnapshot || !initialFields.some(old=>old.id===f.id)).map(f=>f.id)} listName={listName} extraFields={extraFields} tool={tool} vatIncluded={details.vatIncluded} rows={rows} selected={selected} hidden={hiddenColumns} resetLayout={layout.reset} onVisibility={indices=>{remember(state);rememberVisibility(indices);}} onHidden={setHiddenColumns} labels={labels} onClose={() => setTool(null)} onApply={(next, removing, fields) => {setError("");change(next, removing);if(fields) {setExtraFields(fields);setMapping(mapping.map(value => value.startsWith("detail:") && !fields.some(f => `detail:${f.id}` === value) ? "" : value));setHiddenColumns(hiddenColumns.flatMap(i=>i<5 ? [i] : fields.some(f=>f.id===extraFields[i-5]?.id) ? [5+fields.findIndex(f=>f.id===extraFields[i-5]?.id)] : []));}if (removing) {setSelected([]);setPage(Math.min(page, Math.max(0, Math.ceil(next.length / 50) - 1)));}}} />}
      {sheetEntry && source !== "file" && sheetTools}
      <fieldset disabled={busy} className={styles.importFields}>
        <div key={stage} className={styles.stageBody}>
          {stage === "choose" && (
            <>
              <div className={`${styles.shareChoices} ${styles.entryMethods}`}>
                {(
                  [
                    ["manual", (isStock ? "Add one item" : "Add one part"), (isStock ? "A simple form for one item" : "A simple form for one part")],
                    ["sheet", "Add in a sheet", "Type or paste multiple rows"],
                    ["file", "Import file", "Upload CSV or Excel"],
                  ] as const
                ).map(([value, title, hint]) => (
                  <button
                    key={value}
                    data-tone={value === "manual" ? "blue" : value === "file" ? "amber" : "green"}
                    type="button"
                    disabled={busy}
                    onClick={() => value==="manual" || stock ? choose(value) : void run(async()=>{await loadStock();choose(value)})}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      aria-hidden="true"
                    >
                      {value === "manual" ? (
                        <path d="M12 5v14M5 12h14" />
                      ) : value === "sheet" ? (
                        <>
                          <rect x="3" y="3" width="18" height="18" rx="2" />
                          <path d="M3 9h18M3 15h18M9 3v18" />
                        </>
                      ) : (
                        <path d="M12 16V3m-5 5 5-5 5 5M4 14v7h16v-7" />
                      )}
                    </svg>
                    <span><strong>{title}</strong><small>{hint}</small></span>
                  </button>
                ))}
              </div>
            </>
          )}
          {stage === "file" && <SpreadsheetUpload title="Upload your stocklist" fileLabel={isStock ? "Upload stock file" : "Upload parts file"} headingRef={importHeading}
            busy={busy} pasteMode={pasteMode} onModeChange={setPasteMode} pasted={pastedTable} onPasteChange={setPastedTable} onFile={loadFile} />}
          {stage === "mapping" && <section className={importStyles.mapping}>
            <div className={importStyles.heading}><h3 ref={importHeading} tabIndex={-1}>Check your columns</h3></div>
            <div className={importStyles.fileSummary}><div><strong>{fileName}</strong><span>{sourceRows.length.toLocaleString()} {entryLabel(isStock, sourceRows.length)} · {columnCount} columns</span></div>{sheets.length > 1 && <ModalSelect className={importStyles.worksheet} label="Worksheet" buttonLabel="Worksheet" value={String(sheetIndex)} options={sheets.map((sheet, i) => ({value: String(i), label: sheet.name}))} onChange={value => {const i = Number(value); setSheetIndex(i); loadTable(sheets[i].rows);}}/>}<button onClick={() => setStage("file")}>Change file</button></div>

            <label className={importStyles.headerChoice}><input aria-label="First row is headings" type="checkbox" checked={hasHeader} onChange={e => changeHeader(e.target.checked)}/><span>First row is headings<small>{raw[0]?.join(" · ")}</small></span></label>
            <div className={importStyles.columnList} role="group" aria-label="File columns">
              <div className={importStyles.columnHead} aria-hidden="true"><span>Your file</span><span>Sample values</span><span>Use as</span></div>
              {mapping.map((value, i) => <div key={i} className={importStyles.columnRow} data-skipped={value === "skip" || undefined}>
                <div className={importStyles.columnName}><span className={importStyles.letter}>{columnLetter(i)}</span><strong>{hasHeader && raw[0]?.[i] ? raw[0][i] : `Column ${columnLetter(i)}`}</strong></div>
                <div className={importStyles.samples}>{sourceRows.slice(0, 2).map((row, n) => <span key={n}>{row[i]?.trim() || "—"}</span>)}</div>
                <ModalSelect className={importStyles.columnSelect} label={`Use column ${columnLetter(i)} as`} buttonLabel={`Use column ${columnLetter(i)} as`} value={value} placeholder="Choose a field" showDescriptions={false} options={[{value: "", label: "Choose a field"}, ...fieldOptions.filter(option => option.value === value || !mapping.includes(option.value)), {value: "skip", label: "Skip this column"}]} onChange={key => {
                  const field = availableFields.find(f => `detail:${f.id}` === key);
                  if (field && !extraFields.some(f => f.id === field.id)) setExtraFields([...extraFields, field]);
                  setMapping(mapping.map((old, index) => index === i ? key : old));
                }}/>
              </div>)}
            </div>
            <div className={importStyles.mappingExtras}><span>Need another field?</span><AddPartField fields={extraFields} onAdd={addField}/></div>
          </section>}
          {stage === "entry" && source === "file" && <>
            <div className={importStyles.reviewHeading}><div className={importStyles.heading}><h3 ref={importHeading} tabIndex={-1}>{isStock ? "Review items" : "Review parts"}</h3><p>{invalid ? `${invalid} ${invalid === 1 ? (isStock ? "item needs" : "part needs") : (isStock ? "items need" : "parts need")} attention` : `${populated.length.toLocaleString()} ${entryLabel(isStock, populated.length)} ready`} · Edit any cell below.</p></div>{invalid > 0 || issuesOnly ? <button aria-pressed={issuesOnly} onClick={() => {setIssuesOnly(!issuesOnly); setPage(0); setHiddenColumns(current => current.filter(j => !Object.values(cellErrors).some(cells => cells[j])));}}>{issuesOnly ? (isStock ? "Show all items" : "Show all parts") : "Show issues"}</button> : null}</div>
            <details className={importStyles.importSettings}><summary>Contact &amp; prices <span>{details.businessName} · {details.vatIncluded ? "Incl." : "Excl."} VAT</span></summary><div className={styles.grid}>
              {(["businessName", "town", "phone", "email"] as const).map((key, i) => <label key={key}>{["Business", "Town", "Phone", "Email"][i]}<input value={details[key]} onChange={e => {setDetails({...details, [key]: e.target.value}); setPreview(null);}}/></label>)}
              <PartsChoice label="Prices in this file" value={String(details.vatIncluded)} onChange={value => {setDetails({...details, vatIncluded: value === "true"}); setPreview(null);}} options={[{value: "false", label: "Exclude VAT"}, {value: "true", label: "Include VAT"}]}/>
            </div></details>
            {stockTotals}
            <details className={importStyles.importSettings}><summary>Editing tools</summary>{sheetTools}</details>
            {initialFields.some(f => !extraFields.some(next => next.id === f.id)) && <p className={styles.error}>Columns to delete: {initialFields.filter(f => !extraFields.some(next => next.id === f.id)).map(f => f.label).join(", ")}{isStock ? ". Their values will be removed from every item." : ". Their values will be removed from every part."}</p>}
            {preview && <div role="status" className={importStyles.importSummary}><strong>Ready to import</strong><span>{preview.summary.added} new · {preview.summary.updated} updated · {preview.summary.removed} removed</span><small>{isStock ? "Items not in this file stay unchanged." : "Parts not in this file stay unchanged."}</small></div>}
          </>}
          {stage === "entry" && source === "manual" && (
            <div className={`${styles.partEditFields} ${styles.singlePartForm}`}>
              {[0, 4, 1, 2, 3].filter(j=>!hiddenInputs.includes(j)).map(j => {
                const label = baseLabels[j];
                const required = j === 0 || j === 2;
                const error = showError(0, j);
                const hint = j === 3 ? "Leave blank for price on request." : undefined;
                const input = <input
                  id={`add-part-field-${j}`}
                  aria-label={`${label} 1`}
                  required={required}
                  placeholder={required ? undefined : "Optional"}
                  value={rows[0]?.[j] || ""}
                  inputMode={j === 2 ? "numeric" : j === 3 ? "decimal" : undefined}
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? `single-error-${j}` : hint ? "add-part-price-hint" : undefined}
                  onBlur={() => setTouched(t => ({...t, [`0:${j}`]: true}))}
                  onChange={e => change([(rows[0] || emptyRow()).map((v, k) => k === j ? e.target.value : v)])}
                />;
                return <div key={label} className={`${styles.partEditPrice} ${j === 1 ? styles.partEditDescription : ""}`}>
                  <label htmlFor={`add-part-field-${j}`}>
                    {label}{j === 3 && <small>{priceIncluded ? "Incl." : "Excl."} VAT</small>}
                  </label>
                  <PartInput label={label} required={required} onRemove={()=>{setHiddenInputs([...hiddenInputs,j]);change([(rows[0] || emptyRow()).map((v,k)=>k===j ? "" : v)]);}}>{j === 3 ? <div className={`${priceStyles.amountControl} ${styles.partEditPriceControl}`}>
                    <VatPriceInput id={`add-part-field-${j}`} aria-label={`${label} 1`} placeholder="Optional" aria-invalid={Boolean(error)} aria-describedby={error ? `single-error-${j}` : "add-part-price-hint"} onBlur={() => setTouched(t => ({...t, [`0:${j}`]: true}))} included={priceIncluded} vatRate={.15} valueExVat={rows[0]?.[3]?.trim() ? String(Number(rows[0][3])/(details.vatIncluded ? 1.15 : 1)) : ""} onValueChange={price=>change([(rows[0] || emptyRow()).map((v,k)=>k===3 ? (price.trim() && Number.isFinite(Number(price)) ? String(Number(price)*(details.vatIncluded ? 1.15 : 1)) : price) : v)])}/>
                    <PricingVatToggle label="Unit price VAT basis" included={priceIncluded} onChange={setPriceIncluded}/>
                  </div> : input}</PartInput>
                  {hint && <small id="add-part-price-hint">{hint}</small>}
                  {error && <small className={styles.cellError} id={`single-error-${j}`}>{error}</small>}
                </div>;
              })}
              <PartDetailInputs fields={extraFields.filter(f=>!hiddenDetails.includes(f.id))} onRemove={id=>{setHiddenDetails([...hiddenDetails,id]);change([[...rows[0].slice(0,5),...extraFields.map((f,i)=>f.id===id ? "" : rows[0]?.[5+i] || "")]]);}} values={Object.fromEntries(extraFields.map((f,i)=>[f.id,rows[0]?.[5+i] || ""]))} onChange={values=>change([[...rows[0].slice(0,5),...extraFields.map(f=>values[f.id] || "")]])}/>

            </div>
          )}
          {stage === "entry" && source !== "manual" && (
            <>
              {totals.matched>0 && <div className={importStyles.reconcile}>
                <span>{totals.added} new · {totals.matched} existing · {totals.pending} to decide · {totals.skipped} skipped</span>
                {actions.map(a=><button key={a} type="button" onClick={()=>decide(matches,a)}>{a==='add'?'Add to all':a==='replace'?'Replace all':'Skip all'}</button>)}
                <small>{isStock ? "Apply to existing items only. Blank fields keep saved details. Totals cover this sheet." : "Apply to existing parts only. Blank fields keep saved details. Totals cover this sheet."}</small>
              </div>}
              <div ref={sheetRef} className={styles.editorWrap} role="region" aria-label={isStock ? "Stock spreadsheet" : "Parts spreadsheet"} tabIndex={0}>
                <table data-entry-grid="" className={`${styles.editorTable} ${styles.independentRows}`}>
                  <thead>
                    <tr data-sheet-scroll onScroll={e => panSheet(e.currentTarget.scrollLeft)}>
                      <th scope="col">
                        {<input
                          type="checkbox"
                          aria-label={issuesOnly ? "Select all rows with issues" : "Select all rows"}
                          checked={visibleIndexes.length > 0 && visibleIndexes.every(i => selected.includes(i))}
                          onChange={e => setSelected(e.target.checked
                            ? [...new Set([...selected, ...visibleIndexes])]
                            : selected.filter(i => !visibleIndexes.includes(i)))}
                        />}
                      </th>
                      {orderedColumns.map(i => (
                        <th scope="col" key={columnIds[i]} data-field={columnIds[i]} data-column={i} hidden={hiddenColumns.includes(i)} style={{ flex: '0 0 ' + widthOf(i) + 'px' }}>
                          <SheetColumnHeader label={labels[i]} hint={i === 0 || i === 2 ? undefined : 'Optional'}
                            index={visibleColumns.indexOf(i)-1} count={visibleColumns.length-1} width={widthOf(i)} getValues={() => rows.map(row => row[i] ?? "")}
                            onMove={i === 0 ? undefined : direction => layout.move(columnIds, visibleIds.slice(1), columnIds[i], direction)}
                            onResize={(width, persist) => layout.resize(columnIds[i], width, persist)} />
                        </th>
                      ))}
                      <th scope="col" style={{flex:'0 0 '+photoWidth+'px'}}><SheetColumnHeader label="Product photo" hint="Optional" index={0} count={1} width={photoWidth} getValues={()=>[]} onResize={(w,p)=>layout.resize('photo',w,p)}/></th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map(i => {
                      const row = rows[i];
                      const code=partKey(row[0]),old=existing.get(code),choice=choices.get(code);
                      const display=normalise(row);
                      return (
                        <tr key={i} tabIndex={0} aria-label={`${isStock ? "Item row" : "Part row"} ${i + 1}`} data-extra-details={row.some((v,j)=>j>=5 && !hiddenColumns.includes(j) && v.trim()) || undefined} data-selected={selected.includes(i) || undefined} onScroll={e=>panSheet(e.currentTarget.scrollLeft)}>
                          <td>
                            <div className={styles.sheetRowControls}>
                            {<input
                              type="checkbox"
                              aria-label={`Select row ${i + 1}`}
                              checked={selected.includes(i)}
                              onChange={(e) =>
                                setSelected(
                                  e.target.checked
                                    ? [...selected, i]
                                    : selected.filter((n) => n !== i),
                                )
                              }
                            />}
                            <span className={styles.sheetRowNumber}>{i + 1}</span>
                            {<button type="button" className={styles.sheetRowAction} title={`Row ${i + 1} options`} aria-haspopup="dialog" aria-label={`Actions for row ${i + 1}`} onClick={() => setTool({kind: "row", index: i})}><RowActionsIcon/></button>}
                            </div>
                          </td>
                          {orderedColumns.map(j => (
                            <td key={columnIds[j]} data-column={j} hidden={hiddenColumns.includes(j)} style={{ flex: '0 0 ' + widthOf(j) + 'px' }}>
                              <SuggestionInput
                                aria-label={`${labels[j]} ${i + 1}`}
                                aria-invalid={Boolean(showError(i, j))}
                                aria-describedby={
                                  showError(i, j)
                                    ? `part-error-${i}-${j}`
                                    : undefined
                                }
                                suggestions={extraFields[j-5]?.id==='location' ? bins : undefined}
                                onFocus={()=>setFocused(i+':'+j)}
                                onBlur={()=>setFocused('')}
                                value={focused===i+':'+j ? row[j]??'' : j===3?displayPartPrice(row[j]??''):display[j]??''}
                                inputMode={
                                  j === 2
                                    ? "numeric"
                                    : j === 3
                                      ? "decimal"
                                      : undefined
                                }
                                onChange={(e) =>
                                  change(
                                    rows.map((r, n) =>
                                      n === i
                                        ? columnIds.map((_, k) => k === j ? e.target.value : r[k] ?? "")
                                        : r,
                                    ),
                                  )
                                }
                                onPaste={(e) => {
                                  e.preventDefault();
                                  try {
                                    setError("");
                                    change(
                                      pastePartsCells(
                                        rows,
                                        e.clipboardData.getData("text/plain"),
                                        i,
                                        j, labels.length, visibleColumns,
                                      ),
                                    );
                                  } catch (err) {
                                    setError((err as Error).message);
                                  }
                                }}
                              />
                              {j===0 && old && !cellErrors[i]?.[0] && <div className={importStyles.match}>
                                <small>In stock · {old.quantity} · {old.price==null?'Unpriced':displayPartPrice(old.price)}</small>
                                <div>{actions.map(action=><button type="button" key={action} aria-label={action+' stock for '+row[0]} aria-pressed={choice===action} onClick={()=>decide([code],action)}>{action==='add'?'Add':action==='replace'?'Replace':'Skip'}</button>)}</div>
                                {choice && !cellErrors[i]?.[2] && <small>{choice==='skip'?'Unchanged': 'After import · '+((choice==='add'?old.quantity:0)+parsePartNumericValue(row[2],i+1,'quantity'))+' units'}</small>}
                              </div>}
                              {showError(i, j) && (
                                <small
                                  id={`part-error-${i}-${j}`}
                                  className={styles.cellError}
                                >
                                  {showError(i, j)}
                                </small>
                              )}
                            </td>
                          ))}
                          <td style={{flex:'0 0 '+photoWidth+'px'}}>
                            <PartStockPhoto index={i+1} code={code} image={photos.get(code)} stored={!!savedParts.get(code)?.has_photo} run={run} update={image=>{
                              snapshot();
                              setPhotos(new Map(photos).set(code,image));setPreview(null);
                            }}/>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className={styles.actions}>
                {source === "file" && addRowButton}
                <span>
                  {rows.length.toLocaleString()} {rows.length === 1 ? "row" : "rows"}
                  {attempted && invalid ? ` · ${invalid} need attention` : ""}
                </span>
                {attempted && invalid > 0 && source !== "file" && (
                  <button
                    onClick={() =>
                      setPage(Math.floor(Number(Object.keys(errors)[0]) / 50))
                    }
                  >
                    Show first issue
                  </button>
                )}
                {visibleIndexes.length > 50 && (
                  <ListPagination compact label={isStock ? "Item entry pages" : "Part entry pages"} itemLabel="row" itemCount={visibleIndexes.length}
                    pageSize={50} page={page+1} pageCount={Math.ceil(visibleIndexes.length/50)} onPageChange={next => setPage(next-1)} />
                )}
              </div>
            </>
          )}
          {stage === "settings" && (
            <>
              <section className={styles.partContactStep} aria-label="Contact details">
                <h3>Contact details</h3>
                <div className={styles.grid}>
                  {(["businessName", "town", "phone", "email"] as const).map(
                    (key, i) => (
                      <label key={key}>
                        {
                          [
                            "Business name",
                            "Town",
                            "Contact phone",
                            "Contact email",
                          ][i]
                        }
                        <input
                          value={details[key]}
                          onChange={(e) =>
                            setDetails({ ...details, [key]: e.target.value })
                          }
                        />
                      </label>
                    ),
                  )}
                  {source!=="manual" && <PricingVatToggle label="Imported prices include VAT" included={details.vatIncluded} onChange={vatIncluded=>setDetails({...details,vatIncluded})}/>}
                </div>
              </section>
            </>
          )}
          {stage === "review" && preview && (
            <>
              {initialFields.some(f=>!extraFields.some(next=>next.id===f.id)) && <p className={styles.error}>Columns to delete: {initialFields.filter(f=>!extraFields.some(next=>next.id===f.id)).map(f=>f.label).join(", ")}{isStock ? ". Their values will be removed from every item." : ". Their values will be removed from every part."}</p>}
              {source!=='manual' && stockTotals}
              {totals.matched>0 && <p>{matches.filter(k=>choices.get(k)==='add').length} increased · {matches.filter(k=>choices.get(k)==='replace').length} replaced · {totals.skipped} skipped</p>}
              <div className={styles.summary}>
                {Object.entries(preview.summary).map(([k, v]) => (
                  <div key={k}>
                    <strong>{v.toLocaleString()}</strong>
                    <span>{k}</span>
                  </div>
                ))}
              </div>
              <p>
                {mode === "add"
                  ? (isStock ? "Unlisted items stay unchanged." : "Unlisted parts stay unchanged.")
                  : (isStock ? "Removed rows will leave the shared list. A changed stock code is counted as one removal and one addition." : "Removed rows will leave the shared list. A changed part number is counted as one removal and one addition.")}{" "}
                Your master stock records and cost ledger are unaffected.
              </p>
              <p>
                {populated.length.toLocaleString()} reviewed rows.{" "}
                {preview.summary.removed > 0
                  ? `${preview.summary.removed} ${isStock ? "existing items will be removed." : "existing parts will be removed."}`
                  : (isStock ? "No existing items will be removed." : "No existing parts will be removed.")}
              </p>
            </>
          )}
        </div>
        {sheetEntry && horizontalSize.content > horizontalSize.width + 1 && <div ref={horizontalRef} className={styles.sheetHorizontalScroll} style={{width: horizontalSize.width}} role="region" aria-label="Scroll sheet columns" tabIndex={0} onScroll={e=>panSheet(e.currentTarget.scrollLeft)}><div style={{width: horizontalSize.content, height: 1}} /></div>}
        {stage === "choose" && <div className={styles.entryFooter}><button disabled={busy} onClick={onBack}>Back</button></div>}
        {stage !== "choose" && (
          <div className={`${styles.entryFooter} ${stage === "entry" && source === "manual" ? styles.partEditFooter : ""}`}>
            {stage === "entry" && source === "manual" && <div className={styles.detailFooterAction}><AddPartField restoreInputs={hiddenInputs.map(i=>({id:String(i),label:baseLabels[i]}))} onRestoreInput={id=>setHiddenInputs(hiddenInputs.filter(i=>i!==Number(id)))} restorableFields={extraFields.filter(f=>hiddenDetails.includes(f.id))} fields={extraFields.filter(f=>!hiddenDetails.includes(f.id))} onAdd={addField}/></div>}
            <button
              onClick={() => {
                setError("");
                if (stage === "review") {
                  setPreview(null);
                  setStage(editSnapshot ? "entry" : "settings");
                } else if (stage === "settings") setStage("entry");
                else if (stage === "mapping") setStage("file");
                else if (stage === "entry" && source === "file") setStage("mapping");
                else if (editSnapshot) onBack();
                else setStage("choose");
              }}
            >
              Back
            </button>
            {stage === "mapping" && <p className={importStyles.footerStatus} role="status">{mappingIssue || `${sourceRows.length.toLocaleString()} ${entryLabel(isStock, sourceRows.length)}${skipped ? ` · ${skipped} ${skipped === 1 ? "column" : "columns"} skipped` : " · Columns matched"}`}</p>}
            <div className={styles.actions}>
              {stage === "file" && pasteMode && <button data-keyboard-action className={styles.primary} disabled={!pastedTable.trim()} onClick={() => void run(async () => {loadTable(readPartsCsv(pastedTable, {delimiter: "\t", preserveEmptyRows: true})); setSheets([]); setFileName("Pasted cells");})}>Check columns</button>}
              {stage === "entry" && source === "file" && preview ? <button data-keyboard-action className={styles.primary} onClick={() => void run(() => save())}>{busy ? "Importing…" : `Import ${(populated.length-totals.skipped).toLocaleString()} ${entryLabel(isStock, populated.length-totals.skipped)}`}</button> : stage === "entry" && (
                <button data-keyboard-action className={styles.primary} onClick={continueEntry}>
                  {busy ? "Checking…" : editSnapshot ? "Review changes" : source === "file" ? "Check import" : "Continue"}
                </button>
              )}
              {stage === "mapping" && raw.length > 0 && (
                <button
                  data-keyboard-action className={styles.primary}
                  disabled={!!mappingIssue}
                  onClick={() => void run(async () => mapTable())}
                >
                  {isStock ? "Review items" : "Review parts"}
                </button>
              )}
              {stage === "settings" && (
                <button
                  data-keyboard-action className={styles.primary}
                  onClick={() => void review()}
                >
                  {isStock ? "Review items" : "Review parts"}
                </button>
              )}
              {stage === "review" && preview && (
                <>
                  {source === "manual" && (
                    <button onClick={() => void run(() => save(true))}>
                      Save &amp; add another
                    </button>
                  )}
                  <button
                    data-keyboard-action className={styles.primary}
                    onClick={() => void run(() => save())}
                  >
                    {mode === "add"
                      ? (isStock ? "Save items" : "Save parts")
                      : `Save changes${preview.summary.removed ? ` (${preview.summary.removed} removed)` : ""}`}
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </fieldset>
    </div>
  );
}
