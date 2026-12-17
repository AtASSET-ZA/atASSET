'use client';

import { useId, useState } from 'react';
import { useDesktopControls } from '../../components/DesktopWorkspace';
import AssetAccessSettingsDialog from '../../components/asset-register/AssetAccessSettingsDialog';
import { HistoryDeleteIcon } from '../../components/asset-register/DeleteAllHistoryDialog';
import deleteStyles from '../../components/asset-register/AssetLocationHistoryDialog.module.css';
import type { BudgetRecurringCost } from '../../lib/budget-expected';
import { budgetAmountLabel, formatBudgetMoney, type TrackedBudget } from '../../lib/budget-tracking';
import styles from './page.module.css';
import ledgerStyles from '../my-invoices/page.module.css';

const frequencies = {monthly:'Monthly', quarterly:'Quarterly', six_monthly:'Every six months', annual:'Annual'};
const dateLabel = (date: string) => new Date(date + 'T12:00:00Z').toLocaleDateString('en-ZA',{day:'numeric',month:'short',timeZone:'UTC'});

function RecurringDeleteDialog({cost, busy, onClose, onDelete}: {
  cost: BudgetRecurringCost; busy: boolean; onClose: () => void; onDelete: (deleteSaved: boolean) => Promise<boolean>;
}) {
  const [deleteSaved, setDeleteSaved] = useState(false);
  const group = useId();
  return <AssetAccessSettingsDialog locationLayout title="Delete recurring cost?" assetTitle={cost.description}
    onClose={() => { if (!busy) onClose(); }} focusSelector="input:checked">
    <div className={deleteStyles.deleteConfirm}>
      <span className={deleteStyles.deleteIcon}><HistoryDeleteIcon /></span>
      <strong>What should happen to this recurring cost?</strong>
      <div className={styles.deleteChoices} role="radiogroup" aria-label="Deletion options">
        <label><input type="radio" name={group} checked={!deleteSaved} disabled={busy} onChange={() => setDeleteSaved(false)} />
          <span><strong>Stop schedule</strong><small>End future repeats. Keep the saved cost and its asset links.</small></span></label>
        <label><input type="radio" name={group} checked={deleteSaved} disabled={busy} onChange={() => setDeleteSaved(true)} />
          <span><strong>Delete permanently</strong><small>Remove the schedule, its saved record and its asset allocations.</small></span></label>
      </div>
      {cost.shared && <p>This applies to all assets linked to this schedule.</p>}
      <div className={deleteStyles.confirmActions}>
        <button type="button" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="button" disabled={busy} className={deleteStyles.deleteButton}
          onClick={async () => { await onDelete(deleteSaved); onClose(); }}>
          {deleteSaved ? (busy ? 'Deleting…' : 'Delete permanently') : (busy ? 'Stopping…' : 'Stop schedule')}
        </button>
      </div>
    </div>
  </AssetAccessSettingsDialog>;
}

function CostEditor({ cost, busy, onSave, onDelete, canEdit, canDelete }: {
  canEdit: boolean; canDelete: boolean; onDelete: (deleteSaved: boolean) => Promise<boolean>;
  cost: BudgetRecurringCost; busy: boolean; onSave: (amount: number, paused: boolean) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [draft, setDraft] = useState('');
  const amount = Number(draft.trim().replace(/\s/g,'').replace(',','.'));
  if (cost.editableAmount === null) return null;
  if (!editing) return <div className={styles.costControls}>
    {canEdit && <><button type="button" disabled={busy} onClick={() => {setDraft(String(cost.editableAmount));setEditing(true);}}>Edit amount</button>
    <button type="button" disabled={busy} onClick={() => void onSave(cost.editableAmount!, !cost.paused)}>{cost.paused ? 'Resume' : 'Pause'}</button></>}
    {canDelete && <button type="button" disabled={busy} className={styles.deleteCost} onClick={() => setConfirmDelete(true)}>Delete</button>}
    {confirmDelete && <RecurringDeleteDialog cost={cost} busy={busy} onClose={() => setConfirmDelete(false)} onDelete={onDelete} />}
  </div>;
  return <form className={styles.editCost} onSubmit={async event => {
    event.preventDefault();
    if (await onSave(amount, cost.paused)) setEditing(false);
  }}>
    <label>{cost.shared ? 'Full shared amount' : 'Amount per payment'} (R)
      <input autoFocus inputMode="decimal" required value={draft} disabled={busy} onChange={event => setDraft(event.target.value)} />
    </label>
    <div className={styles.costControls}><button type="button" disabled={busy} onClick={() => setEditing(false)}>Cancel</button>
      <button className={styles.saveCost} disabled={busy || !Number.isFinite(amount) || amount <= 0} type="submit">Save amount</button></div>
  </form>;
}

export default function BudgetRecurringCosts({budget, onAdd, busy, save}: {
  budget: TrackedBudget;
  onAdd: () => void;
  busy: boolean;
  save: (url: string, body: object, method?: 'PATCH' | 'DELETE') => Promise<boolean>;
}) {
  const desktop = useDesktopControls();
  const [manage, setManage] = useState(false);
  const listId = useId();
  const costs = budget.recurringCosts ?? [];
  const scheduledTotal = budgetAmountLabel(budget.expected ?? 0);
  const due = costs.filter(cost => !cost.paused && cost.count > 0);
  const canManage = (desktop.can('editCosts') || desktop.can('deleteCosts')) && costs.some(cost => cost.editableAmount !== null);
  const visible = manage ? costs : due;
  return <div className={styles.recurringContent}>
    <div className={styles.recurringBar}>
      <span>Scheduled payments for {budget.periodLabel} total <strong>{scheduledTotal}</strong>.</span>
      <div className={styles.recurringActions}>
        {canManage && <button className={styles.manageCosts} type="button" aria-expanded={manage} aria-controls={listId} disabled={busy} onClick={() => setManage(!manage)}>{manage ? 'Done' : 'Manage recurring costs'}</button>}
        {!desktop.workspace && <button type="button" className={ledgerStyles.primaryButton} disabled={busy} onClick={onAdd}>Add recurring cost</button>}
      </div>
    </div>
    <div id={listId}>
      {visible.length > 0 && <ul className={styles.recurringList}>{visible.map(cost => <li key={cost.id}>
        <div><strong>{cost.description}</strong><small>{[frequencies[cost.frequency],cost.paused ? 'Paused' : cost.nextDue ? 'Due ' + dateLabel(cost.nextDue) : 'No payment due this period',cost.count > 1 && !cost.paused ? cost.count + ' payments' : '',cost.shared ? 'Shared cost' : ''].filter(Boolean).join(' · ')}</small>
          {manage && cost.shared && cost.editableAmount !== null && <small>Edits apply to all linked assets.</small>}</div>
        <strong>{cost.allocationNeeded ? 'Allocation needed' : formatBudgetMoney(manage ? cost.editableAmount ?? cost.instalment : cost.expected)}</strong>
        {manage && (desktop.can('editCosts') || desktop.can('deleteCosts')) && <CostEditor key={String(cost.editableAmount) + String(cost.paused)} cost={cost} busy={busy}
          canEdit={desktop.can('editCosts')} canDelete={desktop.can('deleteCosts')}
          onDelete={deleteSaved => save('/api/recurring-commitments/' + cost.id,{deleteSaved,previousAmount:cost.editableAmount,previousPaused:cost.paused},'DELETE')}
          onSave={(amount, paused) => save('/api/recurring-commitments/' + cost.id,{amount,paused,previousAmount:cost.editableAmount,previousPaused:cost.paused})} />}
      </li>)}</ul>}
    </div>
    {due.some(cost => cost.allocationNeeded) && <p className={styles.detailsNote}>Available funds exclude unallocated shares.</p>}
    {!visible.length && <p className={styles.detailsNote}>{manage ? 'No recurring costs saved.' : 'No payments due this period.'}</p>}
  </div>;
}
