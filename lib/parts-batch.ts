import { changePartNumber, partCellErrors, partKey } from './parts-editor';
import { parsePartNumericValue } from './parts-network-csv';

export type Operation = 'fill' | 'replace' | 'increase' | 'decrease' | 'upPercent' | 'downPercent' | 'clear';
export type NumberEdit = Parameters<typeof changePartNumber>[1] & { casing: 'keep' | 'upper' | 'lower' };
export const percentage = (op: Operation) => op === 'upPercent' || op === 'downPercent';
const cents = (value: string) => Math.round(parsePartNumericValue(value.trim(),1,'unit price') * 100);
function quantity(value: string) {
  const n = parsePartNumericValue(value.trim(),1,'quantity');
  if (!Number.isInteger(n)) throw Error('Enter a whole quantity.');
  return n;
}
export function convertPrice(value: string, from: boolean, to: boolean) {
  const price = cents(value);
  return from === to ? price : Math.round(from ? price * 100 / 115 : price * 115 / 100);
}
function adjust(cell: string, field: number, op: Operation, input: string, included: boolean, sheetVat: boolean) {
  const relative = op !== 'replace' && op !== 'fill';
  if (relative && !cell.trim()) return cell;
  const previous = relative ? (field === 2 ? quantity(cell) : cents(cell)) : 0;
  const sign = op === 'decrease' || op === 'downPercent' ? -1 : 1;
  let result: number;
  if (percentage(op)) {
    if (/^R/i.test(input)) throw Error('Enter a percentage.');
    const rate = 10000 + sign * cents(input);
    if (rate < 0) throw Error('A price decrease cannot exceed 100%.');
    // Valid results fit within the safe integer range before rounding.
    result = Math.round(previous * rate / 10000);
  } else {
    result = previous + sign * (field === 2 ? quantity(input) : convertPrice(input,included,sheetVat));
  }
  if (result < 0) throw Error('This would make the '+(field === 2 ? 'quantity' : 'price')+' negative.');
  if (result > 999999999 * (field === 2 ? 1 : 100)) throw Error('Result is too large.');
  if (relative && result === previous) return cell;
  return field === 2 ? String(result) : (result / 100).toFixed(2);
}

export function planParts(rows: string[][], targets: number[], field: number, op: Operation,
  input: string, included: boolean, sheetVat: boolean, numberEdit: NumberEdit) {
  const changed: number[] = [];
  const next = rows.slice();
  let error = '';
  let identityChanged = false;
  if (field < 0 || (field !== 0 && op !== 'clear' && !input.trim())) return {next, changed, error, identityChanged};
  const seen = new Map<string,number>();
  for (const i of targets) {
    const row = rows[i], cell = row[field] || '';
    if (!row.some(v => v.trim()) || (field !== 0 && op === 'fill' && cell.trim())) continue;
    let result = input.trim();
    try {
      if (field === 0) {
        result = changePartNumber(cell,numberEdit);
        if (numberEdit.casing === 'upper') result = result.toUpperCase();
        if (numberEdit.casing === 'lower') result = result.toLowerCase();
        if (result !== cell && !result.trim()) throw Error('Part number is required.');
        if (partKey(result) !== partKey(cell)) identityChanged = true;
      } else if (op === 'clear' && field !== 2) result = '';
      else if (field === 2 || field === 3) result = adjust(cell,field,op,result,included,sheetVat);
      if (cell === result) continue;
      next[i] = [...row];
      next[i][field] = result;
      // Validate shared text once. Numeric results are bounded by adjust above.
      if (field !== 2 && field !== 3 && (!changed.length || field === 0)) {
        const issue = partCellErrors([next[i]])[0]?.[field];
        if (issue) throw Error(issue);
      }
      changed.push(i);
    } catch (e) {
      error = 'Row '+(i+1)+' · '+(e as Error).message.replace(/^Row 1: /,'');
      break;
    }
  }
  if (field === 0 && !error) {
    for (const [i,row] of next.entries()) {
      const key = partKey(row[0]);
      if (!key) continue;
      const first = seen.get(key);
      if (first !== undefined && (row !== rows[i] || next[first] !== rows[first])) {
        error = 'Duplicate part number '+row[0]+' in rows '+(first+1)+' and '+(i+1)+'.';
        break;
      }
      seen.set(key,i);
    }
  }
  return {next, changed, error, identityChanged};
}

// Preview draft lines in the same VAT basis as the sheet. Round VAT once on the total.
export function stockImpact(rows: string[][], targets: number[], included: boolean) {
  let units = 0, value = BigInt(0), unpriced = 0, invalid = 0;
  for (const i of targets) {
    const row = rows[i];
    try {
      const count = quantity(row[2]);
      units += count;
      if (!row[3].trim()) unpriced++;
      else value += BigInt(count) * BigInt(cents(row[3]));
    } catch { invalid++; }
  }
  const divisor = BigInt(included ? 115 : 100);
  const vat = (value * BigInt(15) + divisor / BigInt(2)) / divisor;
  return {units,unpriced,invalid,vat,net:included ? value-vat : value,gross:included ? value : value+vat};
}
export function rand(value: bigint) {
  const absolute = value < 0 ? -value : value;
  return 'R '+(absolute / BigInt(100)).toLocaleString('af-ZA')+','+String(absolute % BigInt(100)).padStart(2,'0');
}
