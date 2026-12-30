'use client';

import type { MaintenanceSource } from '../lib/maintenance-client-picker';
import WholeRowGrid from './WholeRowGrid';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useLeadDialog } from './leads/useLeadDialog';
import tone from './AssetChoiceTone.module.css';
import styles from '../app/maintenance/page.module.css';
import CostDetailIcon from './CostDetailIcon';
import accountStyles from '../app/account/page.module.css';

import {categories, type ChecklistMode} from '../lib/maintenance-selection';

function WorkIcon({mode}:{mode:ChecklistMode}) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={categories[mode].icon}/></svg>;
}

export type ReviewChoice = {
  tone: 'green' | 'blue' | 'red';
  icon: ReactNode;
  label: string;
  description: ReactNode;
  onClick: () => void;
};

type Props = {
  assetTitle: string;
  assetDetails?: string;
  historicalRecord?: boolean;
  onClose: () => void;
  onBack?: () => void;
} & ({
  step: 'review';
  title: string;
  children?: ReactNode;
  choices: ReviewChoice[];
  busy: boolean;
  footer?: ReactNode;
} | {
  step: 'source';
  onSource: (source: MaintenanceSource) => void;
} | {
  step: 'completion';
  work: 'service' | 'checkup' | 'repair';
  onQuick: () => void;
  onDetails: () => void;
} | {
  step: 'timing';
  onDone: () => void;
  onUpcoming?: () => void;
} | {
  step: 'type';
  existing?: (type:'service'|'checkup') => {
    summary: string;
    edit?: () => void;
    complete?: () => void;
    review?: () => void;
  } | undefined;
  scheduledTypes?: readonly ('service' | 'checkup')[];
  timing: 'done' | 'upcoming';
  onRepair: () => void;
  onType: (type: 'service' | 'checkup') => void;
});

/** One entry chooser for owner maintenance, leads and shared links. */
export default function MaintenanceEntryChoice(props: Props) {
  const [viewing,setViewing] = useState<'service'|'checkup'>();
  const titleId = useId();
  const [transitioning, setTransitioning] = useState(false);
  const transitionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const cancelTransition = () => {
    if (transitionTimer.current !== null) clearTimeout(transitionTimer.current);
    transitionTimer.current = null;
  };
  const close = () => {
    cancelTransition();
    setTransitioning(false);
    props.onClose();
  };
  const review = props.step === 'review' ? props : null;
  const dialogRef = useLeadDialog(close, review?.busy);
  useEffect(() => cancelTransition, []);
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, [props.step]);
  const transitionTo = (action?: () => void) => {
    if (!action || transitionTimer.current !== null) return;
    setTransitioning(true);
    transitionTimer.current = setTimeout(() => {
      transitionTimer.current = null;
      setTransitioning(false);
      action();
    }, 700);
  };
  const title = props.step === 'review' ? props.title : props.step === 'completion' ? `Complete ${props.work}`
    : props.step === 'timing' || props.step === 'source' ? 'Add maintenance'
    : props.timing === 'done' && props.historicalRecord ? 'Add old maintenance record' : 'Select maintenance type';
  const scheduled = props.step === 'type' && props.timing === 'upcoming' ? props.scheduledTypes : undefined;
  const serviceOpen = scheduled?.includes('service');
  const checkupOpen = scheduled?.includes('checkup');
  const existing = props.step==='type' ? props.existing : undefined;
  const current = viewing && existing?.(viewing);
  if (current) return <MaintenanceEntryChoice step="review" busy={false} title={'Scheduled '+viewing}
    assetTitle={props.assetTitle} assetDetails={props.assetDetails} onClose={close}
    footer={<button type="button" className={styles.secondaryButton} onClick={()=>{setTransitioning(false);setViewing(undefined)}}>Back</button>}
    choices={[
      ...(current.review ? [{tone:'blue' as const,label:'Review schedule',description:'Review missed intervals before recording work.',icon:<CostDetailIcon kind="calendarPlus"/>,onClick:current.review}] : []),
      ...(current.complete ? [{tone:'green' as const,label:'Record completed work',description:'Complete this scheduled '+viewing+'.',icon:<CostDetailIcon kind="clipboardCheck"/>,onClick:current.complete}] : []),
      ...(current.edit ? [{tone:'blue' as const,label:'Edit schedule',description:'Review dates, reminders and assignment.',icon:<CostDetailIcon kind="calendarPlus"/>,onClick:current.edit}] : [])
    ]}><p style={{textAlign:'center',fontWeight:600}}>{current.summary}</p></MaintenanceEntryChoice>;
  const choices = props.step === 'review' ? props.choices : props.step === 'source' ? [
    { tone: 'green', label: 'My own assets', description: 'Choose from my asset register.', icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d="M2 21V7l10-5 10 5v14h-4V10H6v11H2Zm6-8h8m-8 4h8m-8 4h8"/></svg>, onClick: () => props.onSource('own') },
    { tone: 'blue', label: 'Shared assets', description: 'Assets shared individually.', icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="5" cy="12" r="3"/><circle cx="19" cy="5" r="3"/><circle cx="19" cy="19" r="3"/><path d="m8 11 8-5M8 13l8 5"/></svg>, onClick: () => props.onSource('shared') },
    { tone: 'amber', label: 'Client registers', description: 'Registers managed or shared.', icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d="M3 20a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h6l3 3h7v3M3 20l3-9h16l-3 9Z"/></svg>, onClick: () => props.onSource('registers') },
  ] : props.step === 'completion' ? [
    { tone: 'blue', label: 'Quick completion', description: props.work === 'checkup' ? 'Skips individual check results.' : 'Mark as complete.', icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 4 4L19 6"/></svg>, onClick: props.onQuick },
    { tone: 'amber', label: `Record ${props.work} details`, description: props.work !== 'checkup' ? 'Add work, parts and notes.' : 'Add checkup details and notes.', icon: <CostDetailIcon kind="clipboardCheck" />, onClick: props.onDetails },
  ] : props.step === 'timing' ? [
    { tone: 'green', label: 'Record completed work', description: 'Log a past service, repair or check.', icon: <CostDetailIcon kind="clipboardCheck" />, onClick: props.onDone },
    { tone: 'blue', label: 'Schedule maintenance', description: props.onUpcoming ? 'Plan upcoming work and set reminders.' : 'Scheduling access has not been shared.', icon: <CostDetailIcon kind="calendarPlus" />, onClick: props.onUpcoming },
  ] : [
    { tone: 'blue', label: 'Service', description: serviceOpen ? existing?.('service') ? 'View existing schedule' : 'Already scheduled. Open the service in Maintenance.' : categories.serviced.description, icon: <WorkIcon mode="serviced" />, onClick: serviceOpen ? existing?.('service') ? () => setViewing('service') : undefined : () => props.onType('service') },
    { tone: 'green', label: 'Checkup', description: checkupOpen ? existing?.('checkup') ? 'View existing schedule' : 'Already scheduled. Open the checkup in Maintenance.' : 'Inspect the asset and assess its condition.', icon: <WorkIcon mode="checked" />, onClick: checkupOpen ? existing?.('checkup') ? () => setViewing('checkup') : undefined : () => props.onType('checkup') },
    { tone:'amber', label:'Repair', description:categories.repaired.description, icon:<WorkIcon mode="repaired" />, onClick:props.onRepair },
  ];
  return <div className={`${styles.page} ${styles.modalBackdrop} ${styles.maintenanceChoiceBackdrop}`} data-website-overlay style={{ zIndex: 26000 }} role="dialog" ref={node => { dialogRef.current = node; }} tabIndex={-1} aria-modal="true" aria-labelledby={titleId}>
    <section data-maintenance-dialog data-work-types={props.step==='type' || undefined} data-maintenance-sources={props.step === 'source' || props.step === 'type' || undefined} className={`${styles.formModal} ${styles.maintenanceStepModal} ${styles.schedulingDialog}`}>
      <header className={styles.modalHeader}>
        <div><h2 id={titleId} ref={headingRef} tabIndex={-1}>{title}</h2><p>{props.assetTitle}</p>{props.assetDetails ? <p>{props.assetDetails}</p> : null}</div>
        <button className={`${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`} type="button" onClick={close} disabled={review?.busy} aria-label="Close maintenance" data-modal-close="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="m6.4 5 5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4 6.4 5Z" /></svg></button>
      </header>
      <div className={styles.modalDivider} />
      <div className={`${styles.maintenanceChoiceBody} ${styles.maintenanceTransitionBody}`} aria-busy={transitioning}>
        {transitioning && <div className={styles.maintenanceTransitionStatus} role="status">
          <span className={styles.maintenanceTransitionSpinner} aria-hidden="true" />
          <span>Loading question…</span>
        </div>}
        {review?.children}
        <WholeRowGrid className={`${styles.maintenanceChoiceGrid} ${styles.maintenanceOptions}`} style={transitioning ? { visibility: 'hidden' } : choices.length===1 ? {gridTemplateColumns:'1fr'} : undefined}>
        {choices.map(choice => <button key={choice.label} data-tone={choice.tone} className={`${styles.maintenanceChoiceCard} ${tone.card}`} type="button" disabled={transitioning || !choice.onClick} onClick={review ? choice.onClick : () => transitionTo(choice.onClick)}>
          <span className={`${styles.maintenanceChoiceIcon} ${tone.icon}`} aria-hidden="true">{choice.icon}</span>
          <strong>{choice.label}</strong><small>{choice.description}</small>
        </button>)}
      </WholeRowGrid></div>
      {(review?.footer || props.onBack) && <footer className={styles.modalFooter}>
        {review?.footer ?? <button className={styles.secondaryButton} type="button" disabled={transitioning} onClick={() => transitionTo(props.onBack)}>Back</button>}
      </footer>}
    </section>
  </div>;
}
