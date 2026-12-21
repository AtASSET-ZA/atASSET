import { useState } from 'react';
import FilterFlow, { FilterQuestion } from './FilterFlow';
import type { ReportSelection } from './ReportDownloadFlow';

type Option = { value: string; label: string };
const months = [{ value: 'all', label: 'All months' }, ...Array.from({ length: 12 }, (_, index) => ({
  value: String(index + 1), label: new Date(2000, index).toLocaleString('en-ZA', { month: 'long' }),
}))];
const slipLabels: Record<string, string> = { manual: 'Manual', automatic: 'Uploaded' };

export default function FuelReportOptions({ slips, options, selection, change, years, returning, back, close, exit, next }: {
  slips: boolean;
  options: Option[];
  selection: ReportSelection;
  change: (selection: ReportSelection) => void;
  years: string[];
  returning: boolean;
  back: () => void;
  close: () => void;
  exit?: () => void;
  next: () => void;
}) {
  const { fields, year, month } = selection;
  const units = slips ? [] : options.filter(o => o.value !== 'all_with_slips' && o.value !== 'all_storage_units');
  const [pickUnit, setPickUnit] = useState(() => units.some(o => o.value === fields.source));
  const sourceChoices = slips
    ? options.map(o => ({ ...o, label: slipLabels[o.value] ?? o.label }))
    : [
        ...options.filter(o => o.value === 'all_with_slips' || o.value === 'all_storage_units'),
        ...(units.length ? [{ value: 'single_unit', label: 'One storage unit' }] : []),
      ];
  const field = slips ? 'capture' : 'source';
  const choose = (value: string) => change({ ...selection, fields: { ...fields, [field]: value } });
  const yearStep = Number(sourceChoices.length > 0) + Number(pickUnit);
  const returnStep = yearStep + Number(year !== 'all');

  return <FilterFlow title={slips ? 'Fuel slip report options' : 'Fuel storage report options'}
    onBack={back} onClose={close} onExit={exit} onClear={() => {}} onApply={next}
    advanceOnLastChoice applyLabel="Next" initialStep={returning ? returnStep : 0}>
    {sourceChoices.length > 0 && <FilterQuestion presentation="cards" label={slips ? 'Which source or status?' : 'Which fuel source?'}
      options={sourceChoices} value={pickUnit ? 'single_unit' : fields[field]}
      onChange={value => {
        setPickUnit(value === 'single_unit');
        if (value !== 'single_unit') choose(value);
      }} />}
    {pickUnit && <FilterQuestion presentation="list" label="Which storage unit?" searchPlaceholder="Search storage units..."
      noMatchesLabel="No matching storage units" options={units} value={fields.source} onChange={choose} />}
    <FilterQuestion presentation="year" label="Which year?" value={year} yearRange={[2000, slips ? 2200 : 2100]}
      options={[{ value: 'all', label: 'All years' }, ...years.map(value => ({ value, label: value }))]}
      onChange={value => {
        change({ ...selection, year: value, month: value === year ? month : 'all' });
        // Both export endpoints require a specific year for a month.
        if (value === 'all') next();
      }} />
    <FilterQuestion presentation="month" label="Which month?" year={year} value={month} options={months}
      onChange={value => change({ ...selection, month: value })} />
  </FilterFlow>;
}
