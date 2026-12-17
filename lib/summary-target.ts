import type {ReportRow} from './register-audience-report';

// Keep navigation separate from display cells and exports. The server resolves
// the index against the exact ordered set of assets it authorised for this report.
export type SummaryTarget = {index:number;field?:string;metric?:string};
const target=Symbol.for('atasset.summaryTarget');
export function targetRow(row:ReportRow, destination?:SummaryTarget) {
  if(destination) Object.defineProperty(row,target,{value:destination});
  return row;
}
export function rowTarget(row:ReportRow) {
  return (row as ReportRow & {[target]?:SummaryTarget})[target];
}

// A direct facility can span several links. Never use a display name as its key.
const facility=Symbol.for('atasset.summaryFacility');
export function markFacility(row:ReportRow,id:string) {
  Object.defineProperty(row,facility,{value:id});
}
export function facilityId(row:ReportRow) {
  return (row as ReportRow & {[facility]?:string})[facility];
}
