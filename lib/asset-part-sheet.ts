import { maxAssetParts, partNumberKey, sameAssetPart, type AssetPart } from './asset-parts';
import { readPartsCsv, MAX_PARTS_CSV_BYTES } from './parts-network-csv';

export const labels = {name:'Part name', partNumber:'Part number', brand:'Brand', category:'Category', notes:'Notes'};
export const referenceColumns = ['Asset name', 'Serial / VIN'];
export type Key = keyof typeof labels;
export const keys = Object.keys(labels) as Key[];
export type Row = Record<Key,string> & {requestId:string};
export const blank = ():Row => ({requestId:crypto.randomUUID(),name:'',partNumber:'',brand:'',category:'',notes:''});
export const populated = (row:Row) => keys.some(key=>row[key].trim());
const headings = new Map<string,Key>([
  ['name','name'],['partname','name'],['description','name'],['partdescription','name'],
  ['partnumber','partNumber'],['partno','partNumber'],['part#','partNumber'],['sku','partNumber'],
  ['brand','brand'],['manufacturer','brand'],['category','category'],['partcategory','category'],['notes','notes'],
]);

// Headed imports map by name. Plain blocks follow the visible grid from the active cell.
export function placeCells(rows: Row[], cells:string[][], columns:Key[], start:number) {
  if (!cells.length) throw Error('The sheet is empty.');
  // A downloaded list is imported into the currently selected asset only.
  if (referenceColumns.every((label,i)=>cells[0][cells[0].length-2+i]===label)) {
    const count=cells[0].length-2;
    cells=cells.map(row=>row.slice(0,count));
  }
  const mapped=cells[0].map(text=>headings.get(text.toLowerCase().replace(/[\s._()-]/g,'').replace(/optional$/,'')));
  const headed=mapped.includes('partNumber') || mapped.includes('name') && mapped.filter(Boolean).length>1;
  const fields=headed ? mapped : columns;
  if (headed && (!mapped.includes('name') || !mapped.includes('partNumber') || mapped.includes(undefined) || new Set(mapped).size!==mapped.length))
    throw Error('Use Part name and Part number once each. Brand and Category are optional.');
  const block=headed ? cells.slice(1) : cells;
  if (!block.length) throw Error('Add parts below the headings.');
  if (start+block.length>maxAssetParts) throw Error('Use up to 1,000 rows per asset.');
  const next=rows.slice();
  block.forEach((values,offset)=>{
    if(values.slice(fields.length).some(Boolean)) throw Error('Too many columns. Start at Part name or check the headings.');
    const row={...(next[start+offset] || blank())};
    values.forEach((value,i)=>{const key=fields[i];if(key) row[key]=value;});
    next[start+offset]=row;
  });
  return next;
}

export async function readFileRows(file: File) {
  if (/\.xlsx$/i.test(file.name)) {
    if(file.size>5_000_000) throw Error('Choose an Excel file under 5 MB.');
    const {readPartsExcel}=await import('./parts-network-excel');
    const sheets=await readPartsExcel(await file.arrayBuffer());
    if(sheets.length!==1) throw Error('Use one populated worksheet, or paste the cells you need.');
    return sheets[0].rows;
  }
  if(!/\.csv$/i.test(file.name) || file.size>MAX_PARTS_CSV_BYTES) throw Error('Choose a CSV under 2 MB or an Excel workbook (.xlsx).');
  return readPartsCsv(await file.text());
}

export function inspect(rows:Row[], saved:AssetPart[]) {
  const valid:Row[]=[];
  const messages=new Map<number,string>();
  let invalid=0,duplicates=0;
  const byNumber=new Map<string,AssetPart[]>();
  for(const part of saved){
    const number=partNumberKey(part.partNumber);
    const parts=byNumber.get(number) || [];
    parts.push(part);
    byNumber.set(number,parts);
  }
  const previous=new Map<string,{row:Row; index:number}[]>();
  rows.forEach((row,i)=>{
    if(!populated(row))return;
    if(row.notes.length>2000){
      invalid++;
      messages.set(i,'Use up to 2,000 characters for notes.');
      return;
    }
    if(!row.name.trim() || !row.partNumber.trim() || row.name.length>160 || row.partNumber.length>120 || row.brand.length>120 || row.category.length>160){
      invalid++;
      messages.set(i,!row.name.trim() || !row.partNumber.trim() ? 'Enter a part name and number.' : 'Use up to 160 characters for name and category, 120 for number and brand.');
      return;
    }
    const key=partNumberKey(row.partNumber);
    const group=previous.get(key) || [];
    const duplicate=group.find(part=>sameAssetPart(row,part.row));
    if(duplicate || byNumber.get(key)?.some(part=>sameAssetPart(row,part))){
      duplicates++;
      messages.set(i,duplicate ? 'Duplicates row '+(duplicate.index+1)+' · Skipped' : 'Already saved · Skipped');
      return;
    }
    group.push({row,index:i});
    previous.set(key,group);
    valid.push(row);
  });
  return {valid,messages,invalid,duplicates};
}
