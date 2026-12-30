"use client";
import { useStockList } from './ListTypeContext';
import PartsBatchTools from "./PartsBatchTools";
import { useState } from "react";
import { partCellErrors } from "../lib/parts-editor";
import PartEditDialog, { type PartEditValue } from "./PartEditDialog";
import { parsePartsSnapshot, partsTableCsv, type PartDetailField } from "../lib/parts-network-csv";
import styles from "../app/dealer/parts/parts.module.css";

export type SheetTool = { kind: "columns" | "bulk" } | { kind: "row"; index: number };
export type PartsToolProps = {
  labels?: string[];
  removableFieldIds?: string[];
  extraFields?: PartDetailField[];
  listName?: string;
  vatIncluded: boolean;
  tool: SheetTool; rows: string[][]; selected: number[]; hidden: number[];
  resetLayout: () => void;
  onVisibility: (columns: number[], added: PartDetailField[]) => void;
  onHidden: (columns: number[]) => void;
  onApply: (rows: string[][], removing?: boolean, fields?: PartDetailField[]) => void;
  onClose: () => void;
};
export default function PartsSheetTools(props: PartsToolProps) {
  return props.tool.kind === 'row' ? <RowTools {...props} tool={props.tool}/> : <PartsBatchTools {...props}/>;
}
function RowTools({tool,rows,vatIncluded,extraFields=[],onClose,onApply,listName}:PartsToolProps & {tool:{kind:"row";index:number}}) {
  const isStock = useStockList();
  const [editor, setEditor] = useState<PartEditValue>(() => {
    const row = rows[tool.index];
    let price = row[3] || "";
    try { const amount = parsePartsSnapshot(partsTableCsv([["part","1",price]]), {partNumber:0,quantity:1,price:2,description:-1,brand:-1}, {hasHeader:false})[0]?.price; price = amount == null ? "" : String(amount / (vatIncluded ? 1.15 : 1)); } catch { /* Keep invalid drafts available for validation. */ }
    return {partNumber:row[0] || "",description:row[1] || "",quantity:row[2] || "",brand:row[4] || "",price,priceIncluded:vatIncluded,extraFields,details:Object.fromEntries(extraFields.map((f,i)=>[f.id,row[5+i] || ""]))};
  });
  const [error, setError] = useState("");
  return <PartEditDialog value={editor} onChange={setEditor} subtitle={listName} onClose={onClose} onBack={onClose} backLabel="Back" feedback={error ? <p role="alert" className={styles.error}>{error}</p> : undefined} onSave={()=>{
    const price = editor.price.trim() && Number.isFinite(Number(editor.price)) ? (Number(editor.price) * (vatIncluded ? 1.15 : 1)).toFixed(2) : editor.price;
    const draft = [editor.partNumber,editor.description,editor.quantity.trim() || rows[tool.index][2],price,editor.brand,...editor.extraFields.map(f=>editor.details[f.id] || "")];
    const updated = rows.map((row,i)=>i===tool.index ? draft : [...row,...editor.extraFields.slice(extraFields.length).map(()=>"")]);
    const issues = partCellErrors(updated)[tool.index];
    if (!draft[0].trim() || issues) {setError(issues ? Object.values(issues)[0] : (isStock ? "Stock code is required." : "Part number is required."));return;}
    onApply(updated,false,editor.extraFields);onClose();
  }}/>;
}
