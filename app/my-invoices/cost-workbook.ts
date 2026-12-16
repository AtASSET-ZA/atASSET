import { costCategories } from '../../lib/cost-categories';
import { amount, columns, heading, labels, maxCosts, required, type Key, type Row } from '../../lib/cost-sheet';
import { MAX_PARTS_CSV_BYTES, readPartsCsv } from '../../lib/parts-network-csv';
import { readPartsExcel } from '../../lib/parts-network-excel';

export type Sheet = { name: string; rows: string[][] };
export function parseText(text: string) {
  if (!text.trim()) throw Error('Paste at least one cost.');
  return readPartsCsv(text, text.includes('\t') ? { delimiter: '\t' } : {});
}
// A pasted range overlays existing rows. Keep blank cells in place and
// treat a column of decimal-comma amounts as one field per line.
export function parseRange(text: string) {
  const numeric = text.split(/\r?\n/).every((v) => !Number.isNaN(amount(v)));
  return readPartsCsv(text, {
    preserveEmptyRows: true,
    delimiter: text.includes('\t') || numeric ? '\t' : undefined,
  });
}
export function hasHeadings(row: string[]) {
  // A supplier and category can themselves be aliases, e.g. Parts and Repairs.
  const fields = row.map(heading).filter(Boolean);
  return fields.length >= 2 && fields.length > row.filter(Boolean).length / 2;
}
export async function readFile(file: File): Promise<Sheet[]> {
  if (/\.xlsx$/i.test(file.name) && file.size <= 5000000)
    return (await readPartsExcel(await file.arrayBuffer(), 'costs')).filter((sheet) => sheet.rows.length);
  if (/\.csv$/i.test(file.name) && file.size <= MAX_PARTS_CSV_BYTES)
    return [{ name: file.name, rows: parseText(await file.text()) }];
  throw Error('Choose a CSV up to 2 MB or an Excel (.xlsx) file up to 5 MB.');
}
export function convert(cells: string[][], mapping: (Key | '')[]): Row[] {
  const fields = mapping.filter(Boolean);
  if (!fields.length || new Set(fields).size !== fields.length)
    throw Error('Match each cost field once. Skip unused columns.');
  if (!cells.length || cells.length > maxCosts) throw Error('Include 1 to ' + maxCosts + ' costs.');
  return cells.map((row, i) => {
    const output: Row = {};
    if (row.slice(mapping.length).some((v) => v.trim()))
      throw Error('Extra columns in row ' + (i + 1) + '. Check the layout.');
    mapping.forEach((key, j) => {
      if (key) output[key] = row[j] ?? '';
    });
    return output;
  });
}
export async function downloadTemplate() {
  const { Workbook } = await import('exceljs');
  const book = new Workbook();
  const sheet = book.addWorksheet('Costs', { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = columns.map((key) => ({
    header: labels[key] + (required.includes(key) ? ' *' : ''),
    key,
    width: key === 'asset' ? 36 : 26,
  }));
  const header = sheet.getRow(1);
  header.height = 26;
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF145541' } };
  for (const key of ['asset', 'invoiceNumber']) sheet.getColumn(key).numFmt = '@';
  sheet.getColumn('invoiceDate').numFmt = 'dd/mm/yyyy';
  const list = book.addWorksheet('Categories', { state: 'hidden' });
  list.addRows(costCategories.map((c) => [c.label]));
  book.definedNames.add('Categories!$A$1:$A$' + costCategories.length, 'CostCategories');
  for (let n = 2; n <= maxCosts + 1; n++)
    sheet.getRow(n).getCell('costCategory').dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['CostCategories'],
    };
  const url = URL.createObjectURL(
    new Blob([await book.xlsx.writeBuffer()], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
  );
  const link = document.createElement('a');
  link.download = 'atASSET-costs.xlsx';
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
