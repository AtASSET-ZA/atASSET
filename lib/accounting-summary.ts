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

// Keep the book checks through permission filtering without returning
// hidden purchase or disposal details in a card, response or download.
const inactive=new WeakSet<ReportRow>();
const invalidBookDates=new WeakSet<ReportRow>();
// This is reporting context, not a new asset field. Keep the opening amount
// off the response and reuse it when links are combined on the server.
const openingDepreciation=new WeakMap<ReportRow,{amount:string;basis:string}>();
export function recordOpeningDepreciation(row:ReportRow,opening:{amount:string;basis:string}) {
  if (amount(row['Accumulated depreciation']) && amount(opening.amount) &&
      bookVatLabel(opening.basis)!=='VAT basis unknown' && opening.basis===row['Depreciation VAT basis']) {
    openingDepreciation.set(row,opening);
  }
}
export function depreciationMovement(row:ReportRow) {
  const opening=openingDepreciation.get(row);
  if (!opening) return;
  return (Math.round(Number(row['Accumulated depreciation'])*100)-Math.round(Number(opening.amount)*100))/100;
}

function acquiredLater(row:ReportRow,date:string) {
  return row['Purchase figure']==='Acquisition after reporting date' ||
    (reportDay(row['Acquisition date'])!==null && String(row['Acquisition date'])>date);
}

export function accountingAssetCounts(rows:ReportRow[],date:string) {
  let active=0,disposed=0,future=0;
  for (const row of rows) {
    // Avoid classifying a mixed selection from a partial set of permissions.
    if (!Object.hasOwn(row,'Acquisition date')) return;
    if (acquiredLater(row,date)) future++;
    else if (!Object.hasOwn(row,'Disposal status')) return;
    else if (disposedAt(row,date)) disposed++;
    else active++;
  }
  return {active,disposed,future};
}
function disposedAt(row:ReportRow,date:string) {
  return reportDay(row['Disposal date'])!==null ? String(row['Disposal date'])<=date : row['Disposal status']==='Disposed';
}
function predatesPurchase(row:ReportRow) {
  const acquired=reportDay(row['Acquisition date']);
  const book=reportDay(row['Book figure date']);
  return acquired!==null && book!==null && book<acquired;
}
export function preserveBookChecks(source:ReportRow,projected:ReportRow) {
  if (!Object.hasOwn(projected,'Disposal date') && disposedAt(source,String(source['Reporting date'] || '9999-12-31'))) {
    inactive.add(projected);
  }
  if (predatesPurchase(source)) invalidBookDates.add(projected);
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
  if (acquiredLater(row,date)) return {label:'After reporting date',draft:false};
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
    const dated=reportDay(day)!==null && !invalidBookDates.has(row) && !predatesPurchase(row);
    return {label: !dated ? 'Date to confirm' : day===date ? 'Confirmed' : 'Earlier',draft,
      day:reportDay(day)!==null ? day : undefined,carrying:row['Carrying amount'],basis:bookVatLabel(row['Carrying amount VAT basis']),
      ...(amount(row['Accumulated depreciation']) ? {accumulated:row['Accumulated depreciation'],
        accumulatedBasis:bookVatLabel(row['Depreciation VAT basis'])} : {})};
  }
  if (draft) return {label:'Draft',draft,day:reportDay(draftDate)!==null ? String(draftDate) : undefined};
  const figures=estimate(row,date);
  return figures ? {label:'Estimated',draft,day:date,...figures,accumulatedBasis:figures.basis} : {label:'Missing',draft};
}
