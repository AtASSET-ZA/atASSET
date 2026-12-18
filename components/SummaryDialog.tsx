'use client';

import type {ComponentProps,ReactNode} from 'react';
import LeadActionDialog from './leads/LeadActionDialog';
import {SummaryNavigation,SummarySearch,useSummaryNavigation,type SummaryView} from './PartnerSummary';
import styles from './StatusSummary.module.css';

type Props=ComponentProps<typeof LeadActionDialog> & {
  initialView?:SummaryView;
  overviewNote?:ReactNode;
};

export default function SummaryDialog({initialView,overviewNote,footer,children,...props}:Props) {
  const navigation=useSummaryNavigation(initialView);
  const inList=!!navigation.section;
  const back=()=>navigation.open('');
  const note=!inList && overviewNote;
  return <SummaryNavigation.Provider value={navigation}>
    <LeadActionDialog {...props}
      className={inList ? styles.frame+' '+styles.listFrame : props.className}
      onClose={inList ? back : props.onClose}
      closeLabel={inList ? 'Return to summary' : props.closeLabel}
      assetTitle={inList ? '' : props.assetTitle}
      beforeTitle={inList && <button type="button" className={styles.back} disabled={props.busy}
        aria-label="Back to summary" onClick={back}>←</button>}
      headerActions={inList && <SummarySearch/>}
      footer={note || footer ? <>{note}{footer}</> : undefined}>
      {children}
    </LeadActionDialog>
  </SummaryNavigation.Provider>;
}
