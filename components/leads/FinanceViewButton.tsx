'use client';

import {useState} from 'react';
import type {FinanceView} from '../../lib/finance-summary';
import register from '../../app/asset-register/page.module.css';
import leads from '../../app/leads/page.module.css';
import styles from './FinanceViewButton.module.css';

export function ViewSwitcher({title,panelId,specialist,view,onChoose}:{
  specialist:string; title:string; panelId:string; view:FinanceView; onChoose:(view:FinanceView)=>void;
}) {
  const [dismissed, setDismissed] = useState(false);
  const dismiss = () => setDismissed(true);
  return <div className={styles.switcher} role="group" aria-label={`Views for ${title}`}
      data-dismissed={dismissed || undefined} onPointerDown={dismiss} onKeyDown={dismiss} onClick={dismiss}>
      {(['finance','asset'] as const).map(mode=>
        <button key={mode} type="button" aria-pressed={view===mode} aria-controls={panelId} onClick={()=>onChoose(mode)}>
          <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m4 12 5 5L20 6"/></svg>
          {mode==='asset' ? 'Asset' : specialist} view
        </button>)}
    </div>;
}

export default function FinanceViewButton({title,panelId,expanded,onToggle}:{
  title:string; panelId:string; expanded:boolean; onToggle:()=>void;
}) {
  return <button type="button" className={`${register.expandButton} ${register.cardViewDetailsButton} ${leads.leadQuickActionButton}`}
      aria-expanded={expanded} aria-controls={panelId} data-details-for={title} onClick={onToggle}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
        className={`${register.buttonIcon} ${register.assetDetailsChevron}`}>
        <path d={expanded ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'}/>
      </svg>
      <span>{expanded ? 'Hide details' : 'View details'}</span>
    </button>;
}
