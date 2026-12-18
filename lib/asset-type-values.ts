import type {registerOverview} from './register-overview';

export type TypeValues = ReturnType<typeof registerOverview>['typeValues'];

const zar = new Intl.NumberFormat('en-ZA', {style:'currency', currency:'ZAR', maximumFractionDigits:0});
const percent = new Intl.NumberFormat('en-ZA', {style:'percent', maximumFractionDigits:2});

export function typeMoney(amount:number|null, inclusive:boolean) {
  return amount == null ? '—' : zar.format(inclusive ? Math.round(amount * 115 / 100) : amount).replace(/,/g, '\u00a0');
}

// Both the owner table and print preview use the same basis and coverage.
export function typeTable(values:TypeValues, inclusive:boolean) {
  function format(row:TypeValues['total']) {
    function amount(value:number|null, included:number) {
      return {text:typeMoney(value,inclusive), coverage:included < row.count ? included+' of '+row.count+' included' : ''};
    }
    return {
      label:row.label, count:row.count,
      current:amount(row.current,row.currentCount),
      replacement:amount(row.replacement,row.replacementCount),
      share:row.share == null ? '—' : percent.format(row.share),
    };
  }
  return {rows:values.rows.map(format),total:format(values.total)};
}
