"use client";
import { useStockList } from './ListTypeContext';
import PartsBatchTools from "./PartsBatchTools";
import { useEffect, useRef, useState } from "react";
import ShareModalCloseButton from "./asset-register/ShareModalCloseButton";
import { createPortal } from "react-dom";
import { partCellErrors } from "../lib/parts-editor";
import { DetailIcon } from "./PartsDetailFields";
import PartEditDialog, { type PartEditValue } from "./PartEditDialog";
import { parsePartsSnapshot, partsTableCsv, type PartDetailField } from "../lib/parts-network-csv";
import styles from "../app/dealer/parts/parts.module.css";

export type SheetTool = { kind: "columns" | "bulk" } | { kind: "row"; index: number };
export type PartsToolProps = {
  addColumn?: React.ReactNode;
  labels?: string[];
  removableFieldIds?: string[];
  extraFields?: PartDetailField[];
  listName?: string;
  vatIncluded: boolean;
  tool: SheetTool; rows: string[][]; selected: number[]; hidden: number[];
  resetLayout: () => void;
  onVisibility: (columns: number[]) => void;
  onHidden: (columns: number[]) => void;
  onApply: (rows: string[][], removing?: boolean, fields?: PartDetailField[]) => void;
  onClose: () => void;
};
export default function PartsSheetTools(props: PartsToolProps) {
  return props.tool.kind === 'row' ? <RowTools {...props} tool={props.tool}/> : <PartsBatchTools {...props}/>;
}
function RowTools({tool,rows,vatIncluded,extraFields=[],onClose,onApply,listName}:PartsToolProps & {tool:{kind:"row";index:number}}) {
  const isStock = useStockList();
  const dialog = useRef<HTMLDialogElement>(null);
  const [rowMode, setRowMode] = useState<"choose" | "edit" | "delete">("choose");
  const [editor, setEditor] = useState<PartEditValue>(() => {
    const row = rows[tool.index];
    let price = row[3] || "";
    try { const amount = parsePartsSnapshot(partsTableCsv([["part","1",price]]), {partNumber:0,quantity:1,price:2,description:-1,brand:-1}, {hasHeader:false})[0]?.price; price = amount == null ? "" : String(amount / (vatIncluded ? 1.15 : 1)); } catch { /* Keep invalid drafts available for validation. */ }
    return {partNumber:row[0] || "",description:row[1] || "",quantity:row[2] || "",brand:row[4] || "",price,priceIncluded:vatIncluded,extraFields,details:Object.fromEntries(extraFields.map((f,i)=>[f.id,row[5+i] || ""]))};
  });
  const [error, setError] = useState("");
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    if (rowMode !== "edit") dialog.current?.showModal();
    return () => { dialog.current?.close(); if (opener?.isConnected) opener.focus(); };
  }, [rowMode]);
  if (rowMode === "edit") return <PartEditDialog value={editor} onChange={setEditor} subtitle={listName} onClose={onClose} onBack={()=>{setError("");setRowMode("choose");}} backLabel="Back" feedback={error ? <p role="alert" className={styles.error}>{error}</p> : undefined} onSave={()=>{
    const price = editor.price.trim() && Number.isFinite(Number(editor.price)) ? (Number(editor.price) * (vatIncluded ? 1.15 : 1)).toFixed(2) : editor.price;
    const draft = [editor.partNumber,editor.description,editor.quantity.trim() || rows[tool.index][2],price,editor.brand,...editor.extraFields.map(f=>editor.details[f.id] || "")];
    const updated = rows.map((row,i)=>i===tool.index ? draft : [...row,...editor.extraFields.slice(extraFields.length).map(()=>"")]);
    const issues = partCellErrors(updated)[tool.index];
    if (!draft[0].trim() || issues) {setError(issues ? Object.values(issues)[0] : (isStock ? "Stock code is required." : "Part number is required."));return;}
    onApply(updated,false,editor.extraFields);onClose();
  }}/>;
  const title = rowMode === "delete" ? "Delete row?" : (isStock ? "Item actions" : "Part actions");
  return createPortal(<dialog ref={dialog} className={`${styles.modal} ${styles.sheetToolDialog} ${rowMode === "choose" ? styles.marketplaceChoiceModal : ""}`} aria-label={title} onCancel={e => { e.preventDefault(); onClose(); }}>
    <header className={styles.sheetToolHeader}><div><h2>{title}</h2><p>{rows[tool.index][0] || `Row ${tool.index + 1}`}</p></div><ShareModalCloseButton aria-label="Close sheet tool" onClick={onClose} /></header>
    <div className={styles.sheetToolBody}>
      {rowMode === "choose" && <div className={styles.sheetRowChoices}><button type="button" data-detail="edit" onClick={() => setRowMode("edit")}><DetailIcon kind="edit"/><span><strong>{isStock ? "Edit item" : "Edit part"}</strong><small>{isStock ? "Update this item’s details in the sheet." : "Update this part’s details in the sheet."}</small></span></button><button type="button" data-detail="delete" onClick={() => setRowMode("delete")}><DetailIcon kind="delete"/><span><strong>Delete row</strong><small>{isStock ? "Remove this item from the draft sheet." : "Remove this part from the draft sheet."}</small></span></button></div>}

      {rowMode === "delete" && <p>{isStock ? "Remove this row from your draft sheet? The saved stocklist changes only after you review and save. You can undo this removal in the sheet." : "Remove this row from your draft sheet? The saved parts list changes only after you review and save. You can undo this removal in the sheet."}</p>}
      {error && <p role="alert" className={styles.error}>{error}</p>}
    </div>
    <footer className={styles.sheetToolFooter}>
      <button onClick={onClose}>Cancel</button>
      {rowMode === "delete" && <button className={styles.sheetDelete} onClick={() => {onApply(rows.filter((_, i) => i !== tool.index), true);onClose();}}>Delete row from sheet</button>}

    </footer>
  </dialog>, document.body);
}
