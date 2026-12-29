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
  return <FilterFlow stepFeedback headerProgress={(index, count) => <RecordingProgress index={index} count={count} />} title={back ? 'Budget report options' : 'Filter budgets'}
    onClose={close} onBack={back} onClear={clear} onApply={apply}
    advanceOnLastChoice={Boolean(back)} applyLabel={back ? 'Next' : 'Apply filters'} initialStep={returning ? (annual ? 2 : 3) : 0}>
    {assets && <FilterQuestion label="Which asset?" value={value.asset}
      assetPicker={{title: 'Choose asset for budget filters', assets}}
      options={[{value:'all', label:'All assets'}, ...assets.map(asset => ({value:asset.id, label:asset.title}))]}
      onChange={asset => change({...value, asset})} />}
    <FilterQuestion label="Which budget type?" presentation="cards" value={value.period}
      options={[{value:'all',label:'Monthly and annual'}, {value:'monthly',label:'Monthly'}, {value:'annual',label:'Annual'}]}
      onChange={period => change({...value, period, month:period === 'annual' ? 'all' : value.month})} />
    <FilterQuestion label="Which budget status?" presentation="cards" value={value.status}
      options={[{value:'all',label:'All statuses'}, {value:'on_track',label:'Within budget'}, {value:'attention',label:'All alerts'}, {value:'warning',label:'Approaching limit'}, {value:'over_budget',label:'Limit reached or exceeded'}, {value:'overdue',label:'Overdue payments'}]}
      onChange={status => change({...value, status})} />
    <FilterQuestion label="Which year?" presentation="year" value={value.year ?? 'all'}
      options={[{value:'all',label:'All years'}]} onChange={year => change({...value, year, month:year === value.year ? value.month : 'all'})} />
    {!annual && <FilterQuestion label="Which month?" presentation="month" year={value.year} value={value.month ?? 'all'}
      options={months} onChange={month => change({...value, month})} />}
  </FilterFlow>;
}
