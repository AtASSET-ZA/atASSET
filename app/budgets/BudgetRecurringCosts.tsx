'use client';

import AtAssetSelect from '../../components/AdminSelect';
import { Fragment, useId, useState } from 'react';
import { useDesktopControls } from '../../components/DesktopWorkspace';
import AssetAccessSettingsDialog from '../../components/asset-register/AssetAccessSettingsDialog';
import { HistoryDeleteIcon } from '../../components/asset-register/DeleteAllHistoryDialog';
import deleteStyles from '../../components/asset-register/AssetLocationHistoryDialog.module.css';
import type { BudgetRecurringCost } from '../../lib/budget-expected';
import { budgetAmountLabel, formatBudgetMoney, type TrackedBudget } from '../../lib/budget-tracking';
import styles from './page.module.css';
import ledger from '../my-invoices/page.module.css';
import { ManageCostIcon } from '../my-invoices/LedgerIcons';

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

type Payment = BudgetRecurringCost['payments'][number];
const paymentLabels = {upcoming:'Upcoming', overdue:'Overdue', today:'Due today', recorded:'In Cost Ledger', skipped:'Skipped'};

function Instalments({cost, busy, update}: {
  cost: BudgetRecurringCost; busy: boolean;
  update: (payment: Payment, state: 'recorded' | 'skipped' | 'open') => Promise<boolean>;
}) {
  const [selected, select] = useState('');
  const payments = cost.payments;
  const payment = payments.find(p => p.date === (selected || cost.nextDue)) ?? payments[0];
  const closed = payment.state === 'recorded' || payment.state === 'skipped';
  async function apply(state: 'recorded' | 'skipped' | 'open') {
    if (await update(payment, state)) select(payment.date);
  }
  return <div className={styles.instalment}>
    <strong data-payment-state={payment.state}>{paymentLabels[payment.state]}</strong>
    <label>Payment
      <AtAssetSelect disabled={busy} value={payment.date} onChange={event => select(event.target.value)}>
        {payments.map(p => <option key={p.date} value={p.date}>{dateLabel(p.date)} {p.date.slice(0,4)} · {paymentLabels[p.state]}</option>)}
      </AtAssetSelect>
    </label>
    <div className={styles.costControls}>
      {closed ? <button type="button" disabled={busy} onClick={() => void apply('open')}>Undo</button> : <>
        <button type="button" disabled={busy} onClick={() => void apply('recorded')}>Already in Cost Ledger</button>
        <button type="button" disabled={busy} onClick={() => void apply('skipped')}>Skip this payment</button>
      </>}
    </div>
    <small role="status">{closed ? 'This payment is excluded from the reserve. Undo to include it again.'
      : 'Either action releases this payment from the reserve. It won’t change your Cost Ledger.'}</small>
  </div>;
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

export default function BudgetRecurringCosts({budget, controls}: {
  budget: TrackedBudget;
  controls?: {
    onAdd: () => void;
    busy: boolean;
    save: (url: string, body: object, method?: 'PATCH' | 'DELETE') => Promise<boolean>;
  };
}) {
  const desktop = useDesktopControls();
  const costs = budget.recurringCosts ?? [];
  const scheduledTotal = budgetAmountLabel(budget.expected ?? 0);
  const due = costs.filter(cost => !cost.paused && cost.count > 0);
  const [activeId, setActiveId] = useState<string | null>(null);
  const prefix = useId();
  const canEdit = desktop.can('editCosts');
  const canDelete = desktop.can('deleteCosts');
  const manage = (canEdit || canDelete) && costs.some(cost => cost.editableAmount !== null);
  const allocationNote = due.some(cost => cost.allocationNeeded) &&
    <p className={styles.detailsNote}>Shared costs without an allocation are missing from the reserved total.</p>;

  if (controls) return <>
    <div className={styles.recurringBar}>
      <span>{due.some(cost => cost.overdueCount) ? 'Outstanding including overdue' : budget.period === 'annual' ? 'Due this year' : 'Due this month'}<strong>{scheduledTotal}</strong></span>
      {!desktop.workspace && <button type="button" className={styles.addPayment} disabled={controls.busy} onClick={controls.onAdd}>
        <span aria-hidden="true">+ </span>Add recurring cost
      </button>}
    </div>
    {costs.length ? <table className={styles.paymentTable} aria-label="Recurring costs">
      <thead><tr>
        <th scope="col">Description</th><th scope="col">Frequency</th><th scope="col">Next due</th><th scope="col">Per payment</th>
        {manage && <th scope="col" aria-label="Actions" />}
      </tr></thead>
      <tbody>{costs.map(cost => {
        const editable = manage && cost.editableAmount !== null;
        const open = editable && activeId === cost.id;
        const panel = prefix + cost.id;
        return <Fragment key={cost.id}>
          <tr>
            <th scope="row">{cost.description}{cost.shared && <small>Shared cost</small>}</th>
            <td>{frequencies[cost.frequency]}</td>
            <td>{cost.paused ? 'Paused' : cost.nextDue
              ? <time dateTime={cost.nextDue}>{new Date(cost.nextDue + 'T00:00:00Z').toLocaleDateString('en-GB', {day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})}</time>
              : cost.payments?.length ? 'No outstanding payments' : 'None this period'}
              {!cost.paused && cost.overdueCount > 0 && <small className={styles.negative}>{cost.overdueCount} overdue</small>}
              {!cost.paused && cost.count > 1 && <small>{cost.count} payments</small>}</td>
            <td>{cost.allocationNeeded ? 'Allocation needed' : budgetAmountLabel(cost.instalment)}</td>
            {manage && <td>{editable && <button type="button" className={`${ledger.secondaryButtonSmall} ${ledger.invoiceManageButton}`}
              aria-label={`${open ? "Done managing" : "Manage"} ${cost.description}`} disabled={controls.busy} aria-expanded={open} aria-controls={open ? panel : undefined}
              onClick={() => setActiveId(open ? null : cost.id)}>
              <ManageCostIcon className={ledger.buttonIcon} />{open ? 'Done' : 'Manage'}
            </button>}</td>}
          </tr>
          {open && <tr><td colSpan={5} id={panel} className={styles.paymentEditor}>
            {cost.shared && <small>Changes apply to all linked assets.</small>}
            {canEdit && !cost.paused && !!cost.payments?.length && <Instalments cost={cost} busy={controls.busy}
              update={(payment, state) => controls.save('/api/recurring-commitments/' + cost.id, {
                previousAmount: cost.editableAmount, previousPaused: cost.paused,
                payment: {date: payment.date, state, previous: payment.state === 'recorded' || payment.state === 'skipped' ? payment.state : 'open'},
              })} />}
            <CostEditor key={String(cost.editableAmount) + String(cost.paused)} cost={cost} busy={controls.busy}
              canEdit={canEdit} canDelete={canDelete}
              onDelete={deleteSaved => controls.save('/api/recurring-commitments/' + cost.id,{deleteSaved,previousAmount:cost.editableAmount,previousPaused:cost.paused},'DELETE')}
              onSave={(amount, paused) => controls.save('/api/recurring-commitments/' + cost.id,{amount,paused,previousAmount:cost.editableAmount,previousPaused:cost.paused})} />
          </td></tr>}
        </Fragment>;
      })}</tbody>
    </table> : <p className={styles.detailsNote}>No recurring costs saved.</p>}
    {allocationNote}
  </>;

  return <div className={styles.recurringContent}>
    {due.length ? <ul className={styles.recurringList}>{due.map(cost => <li key={cost.id}>
      <div><strong>{cost.description}</strong><small>{[frequencies[cost.frequency], cost.nextDue && (cost.overdueCount ? 'Overdue since ' : 'Due ') + dateLabel(cost.nextDue),
        cost.count > 1 && cost.count + ' × ' + budgetAmountLabel(cost.instalment), cost.shared && 'Shared cost'].filter(Boolean).join(' · ')}</small></div>
      <strong>{cost.allocationNeeded ? 'Allocation needed' : formatBudgetMoney(cost.expected)}</strong>
    </li>)}</ul> : <p className={styles.detailsNote}>No payments due this period.</p>}
    {allocationNote}
  </div>;
}
