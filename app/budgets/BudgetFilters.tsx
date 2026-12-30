import reviewStyles from '../../components/BudgetReview.module.css';
import {useState} from 'react';
import styles from './page.module.css';
import { RecordingProgress } from "../fuel/recording-fields";
import FilterFlow, { FilterQuestion } from '../../components/FilterFlow';
import type { BudgetFilters } from '../../lib/budget-tracking';

const months = [{value:'all', label:'All months'}, ...Array.from({length:12}, (_, index) => ({
  value: String(index + 1), label: new Date(2000, index, 1).toLocaleString('en-ZA', {month:'long'}),
}))];

export default function BudgetFilterSteps({ value, change, assets, close, clear, apply, back, returning }: {
  value: BudgetFilters;
  change: (value: BudgetFilters) => void;
  assets?: Array<{id:string; title:string; serialNumber?:string; meta?:string}>;
  close: () => void;
  clear: () => void;
  apply: () => void;
  back?: () => void;
  returning?: boolean;
}) {
  const annual = value.period === 'annual';
  // Keep unrestricted query defaults separate from choices made in the wizard.
  const [answered,setAnswered] = useState<Partial<Record<keyof BudgetFilters,boolean>>>(
    returning ? {period:true,status:true,year:true,month:!annual} : {}
  );
  function choice(key:keyof BudgetFilters) {
    const current = value[key] ?? 'all';
    return current === 'all' && !answered[key] ? '' : current;
  }
  function choose(key:keyof BudgetFilters,next:string) {
    const resetMonth = (key === 'period' && next === 'annual') || (key === 'year' && next !== value.year);
    setAnswered(previous=>({...previous,[key]:true,...(resetMonth ? {month:false} : {})}));
    change({...value,[key]:next,...(resetMonth ? {month:'all'} : {})});
  }
  return <FilterFlow backClassName={reviewStyles.back} stepFeedback headerProgress={(index, count) => <RecordingProgress index={index} count={count} />} title={back ? 'Budget report options' : 'Filter budgets'}
    onClose={close} onBack={back} onClear={clear} onApply={apply}
    advanceOnLastChoice={Boolean(back)} applyLabel={back ? 'Next' : 'Apply filters'} initialStep={returning ? (annual ? 2 : 3) : 0}>
    {assets && <FilterQuestion label="Which asset?" value={choice('asset')}
      assetPicker={{title: 'Choose asset for budget filters', assets}}
      options={[{value:'all', label:'All assets'}, ...assets.map(asset => ({value:asset.id, label:asset.title}))]}
      onChange={next => choose('asset',next)} />}
    <FilterQuestion label="Which budget period?" presentation="cards" value={choice('period')}
      options={[{value:'all',label:'Monthly and annual'}, {value:'monthly',label:'Monthly'}, {value:'annual',label:'Annual'}]}
      onChange={next => choose('period',next)} />
    <FilterQuestion dialogClassName={styles.statusDialog} label="Which budget status?" presentation="cards" value={choice('status')}
      options={[{value:'all',label:'All statuses'}, {value:'on_track',label:'Within budget'}, {value:'approaching',label:'Approaching limit'}, {value:'reached',label:'Budget reached'}, {value:'over_budget',label:'Over budget'}]}
      onChange={next => choose('status',next)} />
    <FilterQuestion label="Which year?" presentation="year" value={choice('year')}
      options={[{value:'all',label:'All years'}]} onChange={next => choose('year',next)} />
    {!annual && <FilterQuestion label="Which month?" presentation="month" year={value.year} value={choice('month')}
      options={months} onChange={next => choose('month',next)} />}
  </FilterFlow>;
}
