'use client';

import AtAssetSelect from '../../components/AdminSelect';
import { useEffect, useRef, useId, useState } from 'react';
import { useDesktopControls } from '../../components/DesktopWorkspace';
import AssetAccessSettingsDialog from '../../components/asset-register/AssetAccessSettingsDialog';
import { HistoryDeleteIcon } from '../../components/asset-register/DeleteAllHistoryDialog';
import deleteStyles from '../../components/asset-register/AssetLocationHistoryDialog.module.css';
import type { BudgetRecurringCost } from '../../lib/budget-expected';
import { budgetAmountLabel, type TrackedBudget } from '../../lib/budget-tracking';
import styles from './page.module.css';
import ledger from '../my-invoices/page.module.css';
import { costCategory } from '../../lib/cost-categories';
import RecurringFieldIcon from '../my-invoices/RecurringFieldIcon';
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

function Instalments({cost, busy, update, overdueOnly}: {
  overdueOnly?: boolean;
  cost: BudgetRecurringCost; busy: boolean;
  update: (payment: Payment, state: 'recorded' | 'skipped' | 'reserved' | 'open') => Promise<boolean>;
}) {
  const [selected, select] = useState('');
  // Keep cleared dates available for Undo, without offering future payments in the overdue shortcut.
  const [dates] = useState(() => new Set(cost.payments.filter(p => p.state === 'overdue').map(p => p.date)));
  const payments = overdueOnly ? cost.payments.filter(p => dates.has(p.date) || p.state === 'overdue') : cost.payments;
  if (!payments.length) return <p role="status">No overdue payments left.</p>;
  const review = payments.find(p=>p.match && !p.match.automatic);
  const payment = payments.find(p => p.date === (selected || review?.date || cost.nextDue)) ?? payments[0];
  const closed = payment.state === 'recorded' || payment.state === 'skipped';
  async function apply(state: 'recorded' | 'skipped' | 'reserved' | 'open') {
    if (await update(payment, state)) select(payment.date);
  }
  return <div className={styles.instalment}>
    <strong data-payment-state={payment.state}>{paymentLabels[payment.state]}</strong>
    <label>Payment date
      <AtAssetSelect disabled={busy} value={payment.date} onChange={event => select(event.target.value)}>
        {payments.map(p => <option key={p.date} value={p.date}>{dateLabel(p.date)} {p.date.slice(0,4)} · {paymentLabels[p.state]}</option>)}
      </AtAssetSelect>
    </label>
    {payment.match && <small role="status">
      {payment.match.automatic ? 'Matched automatically' : 'Is this the scheduled payment?'} · {payment.match.count === 1
        ? 'Imported '+dateLabel(payment.match.date) : payment.match.count+' imported lines'} · {budgetAmountLabel(payment.match.total)} incl. VAT
    </small>}
    <div className={styles.costControls}>
      {payment.match ? <>
        {!closed && <button type="button" disabled={busy} onClick={() => void apply('recorded')}>Yes, release reserve</button>}
        <button type="button" disabled={busy} onClick={() => void apply('reserved')}>Keep reserved</button>
      </> : closed ? <button type="button" disabled={busy} onClick={() => void apply('open')}>Undo</button> : <>
        <button type="button" disabled={busy} onClick={() => void apply('recorded')}>Already in Cost Ledger</button>
        <button type="button" disabled={busy} onClick={() => void apply('skipped')}>Skip this payment</button>
      </>}
    </div>
    <small role="status">{payment.match ? (closed ? 'Only this payment was released. Keep it reserved if the match is wrong.' : 'Reserved until you confirm. Check the Cost Ledger if unsure.')
      : closed ? 'This payment is excluded from the reserve. Undo to include it again.'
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

export default function BudgetRecurringCosts({budget, controls, onReview}: {
  onReview?: (costId: string) => void;
  budget: TrackedBudget;
  controls?: {
    activeCost: string;
    setActiveCost: (id: string) => void;
    overdueOnly?: boolean;
    onAdd: () => void;
    busy: boolean;
    save: (url: string, body: object, method?: 'PATCH' | 'DELETE') => Promise<boolean>;
  };
}) {
  const desktop = useDesktopControls();
  const costs = budget.recurringCosts ?? [];
  const scheduledTotal = budgetAmountLabel(budget.expected ?? 0);
  const due = costs.filter(cost => !cost.paused && cost.count > 0);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (controls?.activeCost) heading.current?.focus(); }, [controls?.activeCost]);
  const canEdit = desktop.can('editCosts');
  const canDelete = desktop.can('deleteCosts');

  const allocationNote = due.some(cost => cost.allocationNeeded) &&
    <p className={styles.detailsNote}>Shared costs without an allocation are missing from the reserved total.</p>;

  if (controls) {
    const cost = costs.find(item => item.id === controls.activeCost);
    const shown = controls.overdueOnly ? due.filter(item => item.overdueCount > 0) : costs;
    if (cost && cost.editableAmount !== null && (canEdit || canDelete)) {
      return <section key={cost.id} className={styles.paymentEditor} aria-label={cost.description}>
        <div className={styles.scheduleHeading}>
          <h3 tabIndex={-1} ref={heading}>{cost.description}</h3>
          <strong>{budgetAmountLabel(cost.editableAmount)} · {frequencies[cost.frequency]}{cost.paused ? ' · Paused' : ''}</strong>
        </div>
        {cost.shared && <small>Changes apply to all linked assets.</small>}
        {canEdit && !cost.paused && !!cost.payments?.length && <Instalments cost={cost} overdueOnly={controls.overdueOnly} busy={controls.busy}
              update={(payment, state) => controls.save('/api/recurring-commitments/' + cost.id, {
                previousAmount: cost.editableAmount, previousPaused: cost.paused,
                payment: {date: payment.date, state, previous: payment.match ? 'open' : payment.held ? 'reserved' : payment.state === 'recorded' || payment.state === 'skipped' ? payment.state : 'open'},
              })} />}
        <h4>Schedule settings</h4>
        <CostEditor key={String(cost.editableAmount) + String(cost.paused)} cost={cost} busy={controls.busy}
              canEdit={canEdit} canDelete={canDelete}
              onDelete={deleteSaved => controls.save('/api/recurring-commitments/' + cost.id,{deleteSaved,previousAmount:cost.editableAmount,previousPaused:cost.paused},'DELETE')}
              onSave={(amount, paused) => controls.save('/api/recurring-commitments/' + cost.id,{amount,paused,previousAmount:cost.editableAmount,previousPaused:cost.paused})} />
      </section>;
    }
    return <>
      {!controls.overdueOnly && <div className={styles.recurringBar}>
        <span>{due.some(item => item.overdueCount) ? 'Outstanding including overdue' : budget.period === 'annual' ? 'Due this year' : 'Due this month'}<strong>{scheduledTotal}</strong></span>
        {!desktop.workspace && <button type="button" className={styles.addPayment} disabled={controls.busy} onClick={controls.onAdd}>
          <span aria-hidden="true">+ </span>Add recurring cost
        </button>}
      </div>}
      {shown.length ? <ul className={styles.scheduleList} aria-label="Recurring costs">
        {shown.map(item => {
          const overdue = !item.paused && item.overdueCount > 0;
          const editable = item.editableAmount !== null && (canEdit || canDelete);
          return <li key={item.id} data-overdue={overdue || undefined}>
            <div>
              <strong>{item.description}</strong>
              {item.payments?.some(p=>p.match && !p.match.automatic) && <small>Review imported payment</small>}
              <span>{frequencies[item.frequency]}{item.shared && ' · Shared cost'} · {item.paused ? 'Paused' : item.nextDue
                ? <time dateTime={item.nextDue}>{overdue ? 'Overdue since ' : 'Due '}{dateLabel(item.nextDue)} {item.nextDue.slice(0,4)}</time>
                : item.payments?.length ? 'No outstanding payments' : 'None this period'}</span>
              {!item.paused && item.count > 1 && <span>{item.count} outstanding{overdue && ' · ' + item.overdueCount + ' overdue'}</span>}
            </div>
            <div>
              <strong>{item.allocationNeeded ? 'Allocation needed' : budgetAmountLabel(item.instalment)}</strong>
              {!item.allocationNeeded && <span>Per payment</span>}
            </div>
            {editable && <button type="button" className={`${ledger.secondaryButtonSmall} ${ledger.invoiceManageButton}`}
              aria-label={`Manage ${item.description}`} disabled={controls.busy} onClick={() => controls.setActiveCost(item.id)}>
              <ManageCostIcon className={ledger.buttonIcon} />Manage
            </button>}
          </li>;
        })}
      </ul> : <p role="status" className={styles.detailsNote}>{controls.overdueOnly ? 'No overdue payments left.' : 'No recurring costs saved.'}</p>}
      {allocationNote}
    </>;
  }

  return <div className={styles.recurringContent}>
    {due.length ? <ul className={styles.recurringList}>{due.map(cost => <li key={cost.id}>
      <span className={styles.paymentIcon} aria-hidden="true">
        {cost.category === 'fuel' ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round">
          <path d="M2 21h14M4 21V3h10v18M7 6h4v4H7zM14 12h2a1 1 0 0 1 1 1v4a2 2 0 0 0 4 0V8l-4-4M21 8h-2v2h2"/>
        </svg> : <RecurringFieldIcon kind={costCategory(cost.category)?.icon ?? 'other'} />}
      </span>
      <div className={styles.paymentCopy}>
        <strong>{cost.description}</strong>
        <small>{frequencies[cost.frequency]}
          {cost.nextDue && <> · <time dateTime={cost.nextDue} data-overdue={cost.overdueCount > 0 || undefined}>
            {cost.overdueCount > 0 && <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></svg>}
            {cost.overdueCount ? 'Overdue since ' : 'Due '}{dateLabel(cost.nextDue)}
          </time></>}
          {cost.count > 1 && ` · ${cost.count} × ${budgetAmountLabel(cost.instalment)}`}
          {cost.shared && ' · Shared cost'}
        </small>
      </div>
      <strong>{cost.allocationNeeded ? 'Allocation needed' : budgetAmountLabel(cost.expected)}</strong>
      {onReview && canEdit && cost.editableAmount != null && !!cost.payments?.length &&
        <button type="button" className={styles.reviewPayment} aria-label={`Review payment for ${cost.description}`}
          aria-haspopup="dialog" onClick={() => onReview(cost.id)}>Review payment</button>}
    </li>)}</ul> : <p className={styles.detailsNote}>No payments due this period.</p>}
    {allocationNote}
  </div>;
}
