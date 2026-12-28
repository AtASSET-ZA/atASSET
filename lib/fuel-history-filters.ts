import type {FuelLedgerEvent} from './fuel-ledger';
import {formatFuelSlipDate} from './fuel-recording';

export const names = {asset_issue:'Fuel issued',stock_in:'Fuel received',adjustment:'Stock adjustment',dip:'Physical reading',opening_balance:'Opening balance'};
export const allMovements={asset:'all',kind:'all',year:'all',month:'all',from:'',to:''};

export function matchesMovement(row:FuelLedgerEvent, filters:typeof allMovements, term = '', assetNames?:ReadonlyMap<string,string>) {
  const {asset,kind,year,month,from,to}=filters;
  return (asset==='all' || row.assetId===asset)
    && (kind==='all' || (kind==='stock_readings'
      ? ['adjustment','dip','opening_balance'].includes(row.eventType)
      : row.eventType===kind))
    && (year==='all' || row.issueDate.slice(0,4)===year)
    && (month==='all' || Number(row.issueDate.slice(5,7))===Number(month))
    && (!from || row.issueDate>=from) && (!to || row.issueDate<=to)
    && (!term || [names[row.eventType],row.storageName,row.assetTitle,assetNames?.get(row.assetId),row.assetSerialNumber,row.operatorName,
      row.evidenceReference || row.id.slice(0,8).toUpperCase(),row.id,row.fuelSlipSupplierName,row.activityText,row.workAreaText,row.issueDate,
      formatFuelSlipDate(row.issueDate),row.issueDate.split('-').reverse().join('/'),row.note,row.litres]
      .join(' ').toLowerCase().includes(term));
}
