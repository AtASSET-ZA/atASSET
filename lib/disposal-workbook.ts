import {Workbook} from 'exceljs';
import {costCategories} from './cost-categories';
import {disposalPerformance, disposalMethod, disposalMetrics, lifetimeTotals, type DisposalRow, type LifetimeData} from './disposal-report';

export function disposalTable(rows: DisposalRow[], lifetime?:LifetimeData[]) {
  const data = new Map(lifetime?.map(d=>[d.eventId,d]));
  const labels = ['Asset','Serial / VIN','Asset type','Disposal method','Disposal date','Proceeds (R excl. VAT)',
    'Included in proceeds total','Transfer status','Disposal documents','Reference','Group'];
  if (lifetime) labels.push('Acquisition date','Purchase (R)','Ledger (R)','Net cost (R)','Usage','Unit','Cost per unit (R)',
    'Opening meter','Closing meter','Review',...costCategories.map(c=>c.label+' (R)'),
    'Last atASSET value (R excl. VAT)', 'Sale price difference (R excl. VAT)', 'Sale price difference (%)', 'Asset documents at disposal');
  const records: (string|number|null)[][] = [];
  for (const row of rows) {
    const cells: (string|number|null)[] = [row.title,row.serial,row.assetType,disposalMethod(row),row.day,
      row.amount,row.counted?'Yes':'No',row.transferStatus || 'None',data.get(row.eventId)?.facts?.disposalDocuments ?? row.documentCount ?? 0,row.note,row.groupName ?? ''];
    if (lifetime) {
      const d=data.get(row.eventId);
      if (!d) throw Error('A disposal has changed. Refresh the register and try again.');
      const t=lifetimeTotals(row,d);
      const comparison = row.counted ? disposalPerformance(row, d) : null;
      const issues = [d.purchase==null && 'Purchase missing',row.amount==null && 'Proceeds missing',
        d.undated>0 && 'Undated costs excluded',!Object.keys(d.costs).length && 'No ledger entries',
        !t.usage && 'No comparable readings'].filter(Boolean);
      cells.push(d.acquired,d.purchase,t.ledger,t.net,t.usage,d.unit,t.rate,d.opening,d.closing,issues.join(' • '),
        ...costCategories.map(c=>d.costs[c.value] ?? null),
        comparison?.value ?? null, comparison?.difference ?? null, comparison?.percent ?? null,d.facts?.documents ?? null);
    }
    records.push(cells);
  }
  return { labels, records };
}

export function disposalWorkbook(rows: DisposalRow[], lifetime?:LifetimeData[]) {
  const book = new Workbook();
  const sheet = book.addWorksheet(lifetime ? 'Lifetime ownership' : 'Disposals', {
    views:[{state:'frozen',xSplit:1,ySplit:1}],
  });
  const {labels, records}=disposalTable(rows,lifetime);
  sheet.addRow(labels);
  sheet.addRows(records);
  sheet.autoFilter={from:{row:1,column:1},to:{row:rows.length+1,column:labels.length}};
  sheet.columns.forEach((col,i)=>{
    col.width=Math.max(labels[i].length+6,i===0 || i===9 || i===20 ? 42 : 18);
    if(labels[i].endsWith('(%)')) col.numFmt='0.00"%"';
    if(labels[i].includes('(R')) col.numFmt='#,##0.00;[Red](#,##0.00);0.00';
  });
  const info=book.addWorksheet('Report notes');
  const metrics=disposalMetrics(rows);
  info.addRows([['atASSET','Disposed assets'],['Records',rows.length],['Recorded proceeds (R excl. VAT)',metrics.total],
    ['Missing amounts',metrics.missing],['Proceeds','Includes only counted group members. Blank amounts are unknown.'],
    ['Scope','All matching records across pages, including seller receipts.']]);
  if(lifetime) info.addRows([
    ['Basis','Rand excluding VAT. Purchase plus recorded Cost Ledger expenses less proceeds.'],
    ['Disposal performance','For sales, proceeds minus the saved atASSET valuation, as rand and a percentage of that valuation. Blank when no comparison is available.'],
    ['Period','Dated ledger entries from acquisition through disposal. Without an acquisition date, all earlier entries are shown.'],
    ['Completeness','Check for missing costs. A blank net cost means purchase, proceeds or invoice dates are missing.'],
    ['Usage','Closing minus opening meter where both saved readings use the same unit. Estimates are excluded.'],
    ['Groups','Lifetime costs are per asset. Check shared group proceeds before adding them together.']]);
  info.getColumn(1).width=38;
  info.getColumn(2).width=115;
  info.getCell('B3').numFmt='#,##0.00';
  for(const page of [sheet,info]){
    page.getRow(1).height=28;
    page.getRow(1).eachCell(cell=>{
      cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF155540'}};
      cell.font={bold:true,color:{argb:'FFFFFFFF'}};
      cell.alignment={vertical:'middle'};
    });
    page.eachRow((r,i)=>{if(i>1 && i%2===0) r.eachCell(cell=>{
      cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFEDF6F1'}};
    });});
  }
  return book;
}
