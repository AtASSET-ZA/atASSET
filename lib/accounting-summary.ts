import {bookVatLabel,canDepreciate,hasBookValue} from './accounting-paperwork';
import {reportDay} from './paperwork-date';
import {bookEstimate} from './straight-line-estimate';
import {paperworkFields,type Answers} from './register-paperwork';
import type {ReportRow} from './register-audience-report';

type BookStatus = {
  label:''|'Confirmed'|'Earlier'|'Date to confirm'|'Draft'|'Estimated'|'Missing'|'Not applicable'|'Disposed'|'After reporting date';
  draft:boolean;
  day?:string;
  carrying?:string|number;
  basis?:string;
  accumulated?:string|number;
  accumulatedBasis?:string;
};

// Keep the active-book cutoff through permission filtering without returning
// the hidden disposal status, date or proceeds in a card, response or download.
const inactive=new WeakSet<ReportRow>();
export function markInactiveBooks(row:ReportRow) {inactive.add(row);}
export function disposedAt(row:ReportRow,date:string) {
  return reportDay(row['Disposal date'])!==null ? String(row['Disposal date'])<=date : row['Disposal status']==='Disposed';
}

function available(value:unknown) {
  return value!=null && value!=='Not available' && String(value).trim()!=='';
}
function amount(value:unknown) {
  return available(value) && Number.isFinite(Number(value));
}

function estimate(row:ReportRow,date:string) {
  // Reconstruct only from fields that survived this link's projection.
  const input:Answers={};
  for (const field of paperworkFields.accounting.flat()) {
    const value=row[field.label];
    if (available(value)) input[field.key]=String(value);
  }
  if (input.treatment?.startsWith('Other · ')) input.treatment='Other';
  if (!canDepreciate(input.treatment) || input.depreciates!=='Yes' ||
      !['Straight-line','Diminishing balance'].includes(input.method) ||
      reportDay(input.acquisitionDate)===null || !amount(input.acquisitionCost) ||
      bookVatLabel(input.vatBasis)==='VAT basis unknown') return;
  const result=bookEstimate(input,date);
  if ('carrying' in result) return result;
}

export function accountingSummaryStatus(row:ReportRow,date:string):BookStatus {
  const acquired=row['Acquisition date'];
  const hasPurchaseDate=reportDay(acquired)!==null;
  if (hasPurchaseDate && String(acquired)>date) return {label:'After reporting date',draft:false};
  if (disposedAt(row,date)) return {label:'Disposed',draft:false};
  if (inactive.has(row)) return {label:'',draft:false};
  if (!Object.hasOwn(row,'Carrying amount')) {
    const treatment=String(row['Accounting treatment'] || '').split(' · ')[0];
    return {label:available(treatment) && !hasBookValue(treatment) ? 'Not applicable' : '',draft:false};
  }
  const draftDate=row['Draft reporting date'];
  const draft=(row['Book figure status']==='Draft' || amount(row['Draft carrying amount'])) &&
    (reportDay(draftDate)===null || String(draftDate)<=date);
  const day=String(row['Book figure date'] || '');
  if (amount(row['Carrying amount']) && (reportDay(day)===null || day<=date)) {
    const dated=reportDay(day)!==null && (!hasPurchaseDate || day>=String(acquired));
    return {label: !dated ? 'Date to confirm' : day===date ? 'Confirmed' : 'Earlier',draft,
      day:reportDay(day)!==null ? day : undefined,carrying:row['Carrying amount'],basis:bookVatLabel(row['Carrying amount VAT basis']),
      ...(amount(row['Accumulated depreciation']) ? {accumulated:row['Accumulated depreciation'],
        accumulatedBasis:bookVatLabel(row['Depreciation VAT basis'])} : {})};
  }
  if (draft) return {label:'Draft',draft,day:reportDay(draftDate)!==null ? String(draftDate) : undefined};
  const figures=estimate(row,date);
  return figures ? {label:'Estimated',draft,day:date,...figures,accumulatedBasis:figures.basis} : {label:'Missing',draft};
}
