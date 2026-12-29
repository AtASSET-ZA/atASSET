'use client';

import WholeRowGrid from './WholeRowGrid';
import { useId, useState, type Ref, type ReactNode } from 'react';
import { allCostCategoriesSelected, costCategories, toggleCostCategory } from '../lib/cost-categories';
import RecurringFieldIcon from '../app/my-invoices/RecurringFieldIcon';
import styles from '../app/my-invoices/cost-categories.module.css';

type Props = {
  selected: string[];
  onChange: (categories: string[]) => void;
  searchable?: boolean;
  specificOnly?: boolean;
  categoryColours?: boolean;
  pulseToggles?: boolean;
  question?: string;
  headingRef?: Ref<HTMLHeadingElement>;
  headingAction?: ReactNode;
  fuelSlips?: {
    included: boolean;
    onChange: (included: boolean) => void;
    disabled?: boolean;
    hint?: string;
  };
};

export default function OwnershipReportCategories({
  selected, onChange, fuelSlips, headingRef, headingAction, specificOnly = false, searchable = false, categoryColours = false, pulseToggles = false,
  question = 'Which costs should this report include?',
}: Props) {
  const headingId = useId();
  const all = allCostCategoriesSelected(selected);
  const [dismissed, setDismissed] = useState(false);
  const [query, search] = useState('');
  const term = query.trim().toLowerCase();
  const matches = costCategories.filter(category =>
    [category.label, 'shortLabel' in category ? category.shortLabel : '', category.subtitle].join(' ').toLowerCase().includes(term));
  const pulsing = pulseToggles && !dismissed;
  const dismissPulse = pulsing ? () => setDismissed(true) : undefined;

  return <section data-searchable={searchable || undefined} aria-labelledby={headingId} className={categoryColours ? styles.reportCategories : `${styles.reportCategories} ${styles.plainCards}`}>
    <div className={styles.reportToolbar}>
      <h3 id={headingId} ref={headingRef} tabIndex={headingRef ? -1 : undefined}>{question}</h3>
      {searchable && <label className={styles.search}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
        <input type="search" aria-label="Search cost categories" placeholder="Search cost categories…" value={query} onChange={e => search(e.target.value)} />
      </label>}
      {specificOnly ? <strong role="status">{all ? costCategories.length : selected.length} selected</strong> : <div className={styles.reportToggles} data-pulse={pulsing || undefined}
        onPointerDown={dismissPulse} onKeyDown={dismissPulse} onClick={dismissPulse}>
        <button type="button" aria-pressed={all} onClick={() => onChange(all && !searchable ? [] : ['all'])}>
          {all && <span aria-hidden="true">✓ </span>}All costs
        </button>
        {searchable && <button type="button" aria-pressed={!all} onClick={() => { if (all) onChange([]); search(''); }}>Specific categories</button>}
        {fuelSlips && <button type="button" aria-pressed={fuelSlips.included}
          disabled={fuelSlips.disabled} title={fuelSlips.hint}
          onClick={() => fuelSlips.onChange(!fuelSlips.included)}>
          {fuelSlips.included && <span aria-hidden="true">✓ </span>}Fuel slips
        </button>}
      </div>}
      {headingAction}
    </div>
    {searchable && !matches.length && <p role="status">No matching categories. Try another search.</p>}
    <WholeRowGrid className={styles.cards}>
      {matches.map(category => {
        const chosen = all || selected.includes(category.value);
        return <button type="button" key={category.value} className={styles.card}
          data-category={category.value} aria-pressed={chosen} onClick={() => onChange(toggleCostCategory(selected, category.value))}>
          <span className={chosen && !searchable ? styles.selectionCheck : styles.icon} aria-hidden="true">
            {chosen && !searchable ? '✓' : <RecurringFieldIcon kind={category.icon} />}
          </span>
          <span className={styles.copy}>
            <strong>{'shortLabel' in category ? category.shortLabel : category.label}</strong>
            <small>{category.subtitle}</small>
          </span>
        </button>;
      })}
    </WholeRowGrid>
  </section>;
}
