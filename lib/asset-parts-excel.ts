import { Workbook } from 'exceljs';
import type { AssetPart } from './asset-parts';
import { keys, labels, referenceColumns } from './asset-part-sheet';

export async function partsWorkbook(asset: { title: string; serialNumber?: string }, parts: AssetPart[]) {
  const book = new Workbook();
  book.creator = 'atASSET';
  const sheet = book.addWorksheet('Parts', { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = [
    ...keys.map(key => ({ key, header: labels[key], width: key === 'notes' ? 48 : 26 })),
    { key: 'asset', header: referenceColumns[0], width: 36 },
    { key: 'serial', header: referenceColumns[1], width: 26 },
  ];
  sheet.getColumn('partNumber').numFmt = '@';
  sheet.getColumn('serial').numFmt = '@';
  sheet.getColumn('notes').alignment = { wrapText: true, vertical: 'top' };
  for (const part of parts) {
    sheet.addRow({
      name: part.name, partNumber: part.partNumber, brand: part.brand, category: part.itemLabel,
      notes: part.notes, asset: asset.title, serial: asset.serialNumber || '',
    });
  }
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF145541' } };
  header.height = 22;
  sheet.autoFilter = { from: 'A1', to: { row: parts.length + 1, column: sheet.columnCount } };
  return new Uint8Array(await book.xlsx.writeBuffer());
}
