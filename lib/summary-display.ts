import {bookFieldLabel} from './accounting-paperwork';
import {financeAmount,financeCardMoney} from './finance-summary';
import type {ReportRow} from './register-audience-report';

type DisplayColumn = {label:string;fields:string[]};

// Keep the original fields in spreadsheets. In the dialog and PDF, put
// related facts on separate lines so that a long policy number can wrap.
const assetColumns:Record<string,DisplayColumn[]> = {
  'Insurance summary': [
    {label:'Asset',fields:['Asset','Reference','Status','Usual location']},
    {label:'Policy',fields:['Insurer','Policy','Renewal']},
    {label:'Cover',fields:['Confirmed cover','Cover terms','Outstanding claims']},
    {label:'Insured amount',fields:['Insured amount']},
  ],
  'Dealer or Supplier summary': [
    {label:'Asset',fields:['Asset','Serial / VIN','Year']},
    {label:'Usage',fields:['Usage','Condition']},
    {label:'Service alerts',fields:['Service alerts']},
    {label:'Open problems',fields:['Open problems']},
  ],
  'Accounting summary': [
    {label:'Asset',fields:['Asset','Reference','Holding','Treatment']},
    {label:'Book status',fields:['Book status','Book date','Disposal date']},
    {label:'Net book value',fields:['Carrying amount','VAT basis']},
    {label:'Depreciation',fields:['Depreciation']},
  ],
  'Finance summary': [
    {label:'Asset',fields:['Asset','Reference','Finance status']},
    {label:'Agreement',fields:['Financier','Agreement','Shared facility','Next payment due']},
    {label:'Recorded balance excl. VAT',fields:['Balance excl. VAT','Statement date']},
    {label:'Estimate excl. VAT',fields:['Estimate excl. VAT']},
  ],
};

export function summaryDisplayColumns(title:string,section:string,columns:readonly string[]):DisplayColumn[] {
  const groups=section==='Asset list' && assetColumns[title];
  if (!groups) return columns.map(field=>({label:bookFieldLabel(field),fields:[field]}));
  return groups.flatMap(({label,fields})=>{
    const allowed=fields.filter(field=>columns.includes(field));
    if (!allowed.length) return [];
    if (!allowed.includes(fields[0]) && allowed.length===1) label=bookFieldLabel(allowed[0]);
    return [{label,fields:allowed}];
  });
}

export function summaryDisplayLines(row:ReportRow,fields:string[]):string[] {
  const lines=fields.flatMap(field=>{
    const value=row[field];
    if (value==null || value==='' || value==='—') return [];
    if (field==='Carrying amount') {
      const amount=financeAmount(value);
      if (amount!==null) return [financeCardMoney(amount,'',false).value];
    }
    if (field==='Result' && row.Coverage) return [String(value),String(row.Coverage)];
    if (fields.length===1) return [String(value)];
    switch (field) {
      case 'Renewal': return ['Renewal · '+value];
      case 'Outstanding claims': return ['Open claims · '+value];
      case 'Disposal date': return ['Disposed · '+value];
      case 'Next payment due': return ['Next payment · '+value];
      case 'Shared facility': return ['Facility · '+value];
      case 'Statement date': return ['Statement · '+value];
      default: return [String(value)];
    }
  });
  return lines.length ? lines : ['—'];
}
