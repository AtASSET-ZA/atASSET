'use client';

import LeadActionDialog from '../../components/leads/LeadActionDialog';
import DisposalIcon from '../../components/asset-register/DisposalIcon';
import {disposalDayLabel} from '../../lib/disposal-rules';
import {outcomeLabel} from '../../lib/disposal-summary';
import styles from './disposed.module.css';

export type DisposalFollowUp = {
  title: string;
  day: string;
  reason: string;
  insured: boolean;
  financed: boolean;
  sendEventId?: string;
};

function brokerReminder(reason: string) {
  switch (reason) {
    case 'sold': return 'Let your broker know the asset has been sold.';
    case 'traded_in': return 'Let your broker know the asset has been traded in.';
    case 'stolen': return 'Report the theft to your broker.';
    case 'written_off': return 'Follow up with your broker about the write-off.';
    default: return 'Let your broker know about this disposal.';
  }
}

export function DisposalReminders({item}: {item: DisposalFollowUp}) {
  if (!item.insured && !item.financed) return null;
  return <div className={styles.reminders}>
    <h3>A few things to remember</h3>
    {item.insured && <div>
      <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 2 3 6v6q0 6 9 10 9-4 9-10V6Z"/></svg>
      <p><strong>Insurance</strong>{brokerReminder(item.reason)}</p>
    </div>}
    {item.financed && <div>
      <svg className={styles.financeIcon} aria-hidden="true" viewBox="0 0 24 24"><path d="M2 8 12 2l10 6H2Zm3 3v7m5-7v7m4-7v7m5-7v7M2 21h20"/></svg>
      <p><strong>Finance</strong>Confirm settlement with your finance provider.</p>
    </div>}
  </div>;
}

export default function DisposalSuccess({item,onClose,onSend}: {
  item: DisposalFollowUp; onClose: () => void; onSend: (eventId:string) => void;
}) {
  const {sendEventId} = item;
  return <LeadActionDialog className={styles.successDialog} title="Asset disposed successfully"
    titleIcon={<DisposalIcon name="check" className={styles.successCheck}/>}
    assetTitle={item.title+' · '+outcomeLabel(item.reason)+' on '+disposalDayLabel(item.day)}
    closeLabel="Close disposal confirmation" onClose={onClose}
    footer={<div className={styles.successActions}>
      {sendEventId && <button type="button" onClick={()=>onSend(sendEventId)}>
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M22 2 2 10l8 4 4 8ZM10 14 22 2"/></svg>
        {item.reason==='traded_in' ? 'Send to dealer or supplier' : 'Send asset to buyer'}
      </button>}
      <button type="button" onClick={onClose}>Done</button>
    </div>}>
    {item.insured || item.financed ? <DisposalReminders item={item}/> : <p>You can also send this asset later from Disposed assets.</p>}
  </LeadActionDialog>;
}
