'use client';
import MaintenanceAssetPicker from '../../maintenance/MaintenanceAssetPicker';
import TransferReady from '../../../components/TransferReady';
import ManageTransfer from '../../../components/ManageTransfer';
import { PageHelpHeading } from '../../../components/PageHelp';

import Link from 'next/link';
import AccountLink from '../../../components/AccountLink';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { checkTransferSession, confirmSupportTransfer, supportTransferHeaders, type SupportTarget } from '../../../lib/support-transfer';
import SendDisposedAsset from '../../asset-register/SendDisposedAsset';
import AppHeader from '../../../components/AppHeader';
import AddAssetRegisterPicker from '../../../components/asset-register/AddAssetRegisterPicker';
import type { RegisterDetailsDraft } from '../../../components/asset-register/CreateAssetRegisterModal';
import { summaryValueInclVat } from '../../../lib/register-vat';
import launcherStyles from '../app-access-management.module.css';
import accountStyles from '../dealer-app/page.module.css';
import styles from './page.module.css';

type TransferStatus = 'pending' | 'claimed' | 'cancelled' | 'expired';
type ActiveFlow = 'incoming' | 'outgoing' | null;
type OutgoingTransfer = {
  registerName: string | null;
  id: string;
  assetId: string;
  assetTitle: string;
  assetIdentifier: string;
  assetIdentifierLabel: 'Serial / VIN' | 'Asset ID';
  codeHint: string;
  status: TransferStatus;
  expiresAtIso: string;
  createdAtIso: string;
  claimedAtIso: string | null;
  transferReason: 'sold' | 'traded_in';
  recipientAccountType: 'owner_or_dealer' | 'dealer';
};
type TransferReceipt = {
  id: string;
  assetId: string;
  assetTitle: string;
  assetIdentifier: string;
  assetIdentifierLabel: 'Serial / VIN' | 'Asset ID';
  transferCode: string;
  expiresAtIso: string;
  transferReason: 'sold' | 'traded_in';
  recipientAccountType: 'owner_or_dealer' | 'dealer';
};
type ClaimRegister = {
  id: string;
  businessName: string;
  isPrimary: boolean;
  isSelected: boolean;
  assetCount: number;
  totalValue: number;
};
type ClaimedTransfer = {
  assetId: string;
  assetTitle: string;
  registerId: string;
  registerName: string;
  redirectTo: string;
};
type TransferResponse = {
  ok?: boolean;
  outgoing?: OutgoingTransfer[];
  transfer?: TransferReceipt;
  claimed?: ClaimedTransfer;
  error?: string;
};
type AssetRegistersResponse = {
  ok?: boolean;
  registers?: ClaimRegister[];
  error?: string;
};

const STATUS_LABELS: Record<TransferStatus, string> = {
  pending: 'Waiting for buyer',
  claimed: 'Claimed',
  cancelled: 'Archived',
  expired: 'Code expired',
};

function transferStatusLabel(item: OutgoingTransfer): string {
  if (item.status === 'pending' && item.transferReason === 'traded_in') return 'Waiting for dealer or supplier';
  return STATUS_LABELS[item.status];
}

function manageableOutgoing(items: OutgoingTransfer[] | undefined): OutgoingTransfer[] {
  return Array.isArray(items)
    ? items.filter((item) => item.status === 'pending' || item.status === 'expired')
    : [];
}

function IncomingIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
      <path d="M12 3v11m0 0 4-4m-4 4-4-4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" strokeLinecap="round" />
    </svg>
  );
}

function SendIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
      <path d="M22 2 2 10l8 4 4 8 8-20ZM10 14 22 2" />
    </svg>
  );
}

function TransferHistoryIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 11a9 9 0 1 1 2 7M1 8l2 4 4-2M12 7v5l4 2" />
    </svg>
  );
}

function TransferCodeInput({ value, onChange, disabled }: { value: string; onChange: (code: string) => void; disabled: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);

  async function paste() {
    const field = input.current;
    if (!field) return;
    setReading(true);
    setError('');
    try {
      const text = (await navigator.clipboard.readText()).trim().toUpperCase();
      if (input.current !== field || field.value !== value || field.disabled) return;
      const code = text.match(/(?:^|TRANSFER CODE:\s*)([A-Z0-9]{4}(?:[- ]?[A-Z0-9]{4}){3})$/m)?.[1];
      if (code) onChange(code);
      else setError('Copy the 16-character transfer code and try again.');
    } catch {
      setError('Paste the code directly into the transfer code field.');
    } finally {
      setReading(false);
      field.focus();
    }
  }

  return (
    <div className={styles.codeField}>
      <label htmlFor="transfer-code">Transfer code</label>
      <div className={styles.codeBox}>
        <input ref={input} id="transfer-code" value={value} disabled={disabled}
          onChange={event => { setError(''); onChange(event.target.value.toUpperCase()); }}
          placeholder="XXXX-XXXX-XXXX-XXXX" autoComplete="one-time-code" required />
        <button type="button" onClick={paste} disabled={disabled || reading}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="9" y="2" width="6" height="5" rx="1" />
            <path d="M9 5H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3" />
          </svg>
          Paste
        </button>
      </div>
      {error && <small role="alert">{error}</small>}
    </div>
  );
}

function TransferModal({
  open,
  title,
  description,
  closeDisabled = false,
  onClose,
  children,
  footer,
}: {
  open: boolean;
  title: string;
  description: string;
  closeDisabled?: boolean;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const modalRef = useRef<HTMLElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const onCloseRef = useRef(onClose);
  const closeDisabledRef = useRef(closeDisabled);
  const titleId = 'asset-transfer-modal-title';
  const descriptionId = 'asset-transfer-modal-description';
  onCloseRef.current = onClose;
  closeDisabledRef.current = closeDisabled;

  useEffect(() => {
    if (!open) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusFrame = window.requestAnimationFrame(() => {
      const initialFocus = modalRef.current?.querySelector<HTMLElement>('[data-modal-initial-focus]:not(:disabled)');
      (initialFocus || closeRef.current)?.focus();
    });

    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target;
      const pickerIsHandlingEscape = event.defaultPrevented
        || (target instanceof Element && target.closest('[data-claim-register-picker-menu="true"]'));
      if (event.key === 'Escape' && !pickerIsHandlingEscape && !closeDisabledRef.current) onCloseRef.current();
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className={styles.modalOverlay} data-website-overlay onMouseDown={(event) => { if (event.target === event.currentTarget && !closeDisabled) onClose(); }}>
      <section ref={modalRef} className={styles.modalDialog} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={description ? descriptionId : undefined}>
        <header className={styles.modalHeader}>
          <div className={styles.modalHeaderText}>
            <h2 id={titleId}>{title}</h2>
            {description && <p id={descriptionId}>{description}</p>}
          </div>
          <button ref={closeRef} type="button" className={styles.modalCloseButton} onClick={onClose} disabled={closeDisabled} aria-label="Close dialog" data-modal-close="true">×</button>
        </header>
        <div className={styles.modalBody}>{children}</div>
        {footer ? <footer className={styles.modalFooter}>{footer}</footer> : null}
      </section>
    </div>
  );
}

export default function AssetTransfersClient({
  supportTarget,
  context = 'account',
  isDealerAccount: isDealerAccountProp,
}: {
  supportTarget?: SupportTarget;
  context?: 'account' | 'dealer';
  isDealerAccount?: boolean;
}) {
  const isDealerContext = context === 'dealer';
  const isDealerAccount = isDealerAccountProp ?? isDealerContext;
  const [sending, setSending] = useState(false);
  const [activeFlow, setActiveFlow] = useState<ActiveFlow>(null);
  const [outgoing, setOutgoing] = useState<OutgoingTransfer[]>([]);
  const [assetIdentifier, setAssetIdentifier] = useState('');
  const [transferCode, setTransferCode] = useState('');
  const [claimRegisters, setClaimRegisters] = useState<ClaimRegister[]>([]);
  const [claimRegisterId, setClaimRegisterId] = useState('');
  const [claimRegistersLoading, setClaimRegistersLoading] = useState(false);
  const [creatingRegister, setCreatingRegister] = useState(false);
  const destination = claimRegisters.find(r => r.id === claimRegisterId);
  const [claimRegistersError, setClaimRegistersError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState('');
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);
  const [receipt, setReceipt] = useState<TransferReceipt | null>(null);
  const [claimed, setClaimed] = useState<ClaimedTransfer | null>(null);

  const [outgoingId, setOutgoingId] = useState('');
  const [pickerSearch, setPickerSearch] = useState('');
  const item = outgoingId ? outgoing.find(transfer=>transfer.id===outgoingId) : outgoing.length === 1 ? outgoing[0] : undefined;
  const chooseOutgoing = activeFlow === 'outgoing' && !loading && !receipt && !item && outgoing.length > 1;
  const choices = useMemo(()=>{
    if (!chooseOutgoing) return [];
    const query = pickerSearch.trim().toLowerCase();
    return outgoing.filter(transfer=>[transfer.assetTitle,transfer.assetIdentifier,transfer.assetId,
      transfer.assetId.replaceAll('-',''),transferStatusLabel(transfer)].some(value=>value.toLowerCase().includes(query)))
      .map(transfer=>({
        id:transfer.id, title:transfer.assetTitle, meta:transferStatusLabel(transfer),
        identifier:transfer.assetIdentifierLabel + ': ' + transfer.assetIdentifier,
      }));
  },[chooseOutgoing,outgoing,pickerSearch]);


  async function loadOutgoing() {
    setLoading(true);
    try {
      const response = await fetch('/api/asset-transfers', { credentials: 'include', cache: 'no-store' });
      checkTransferSession(response.status, supportTarget);
      const payload = await response.json().catch(() => null) as TransferResponse | null;
      if (response.status === 401) { window.location.assign(isDealerContext ? '/dealer/login' : '/auth#login'); return; }
      if (!response.ok || !payload?.ok) throw new Error(payload?.error || 'Asset transfers could not be loaded.');
      setOutgoing(manageableOutgoing(payload.outgoing));
    } catch (error) {
      setNotice({ tone: 'error', message: error instanceof Error ? error.message : 'Asset transfers could not be loaded.' });
    } finally {
      setLoading(false);
    }
  }

  async function loadClaimRegisters() {
    if (claimRegistersLoading) return;
    setClaimRegisterId('');
    setClaimRegistersLoading(true);
    setClaimRegistersError('');
    try {
      const response = await fetch('/api/asset-registers', { credentials: 'include', cache: 'no-store' });
      checkTransferSession(response.status, supportTarget);
      const payload = await response.json().catch(() => null) as AssetRegistersResponse | null;
      if (response.status === 401) { window.location.assign(isDealerContext ? '/dealer/login' : '/auth#login'); return; }
      if (!response.ok || !payload?.ok) throw new Error(payload?.error || 'Asset Registers could not be loaded.');
      const registers = Array.isArray(payload.registers)
        ? [...payload.registers].sort((left, right) => Number(right.isPrimary) - Number(left.isPrimary))
        : [];
      setClaimRegisters(registers);
      setClaimRegisterId(registers.length === 1 ? registers[0].id : '');
    } catch (error) {
      setClaimRegisters([]);
      setClaimRegisterId('');
      setClaimRegistersError(error instanceof Error ? error.message : 'Asset Registers could not be loaded.');
    } finally {
      setClaimRegistersLoading(false);
    }
  }

  async function createRegister(details: RegisterDetailsDraft) {
    setCreatingRegister(true);
    try {
      const response = await fetch('/api/asset-registers', {
        method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(details),
      });
      checkTransferSession(response.status, supportTarget);
      const result = await response.json();
      if (!response.ok || !result.ok || !result.register?.id || !Array.isArray(result.registers)) {
        throw new Error(result.error || 'Could not create the register.');
      }
      setClaimRegisters(result.registers);
      setClaimRegisterId(result.register.id);
    } finally {
      setCreatingRegister(false);
    }
  }

  useEffect(() => {
    const transferId = new URLSearchParams(window.location.search).get('transferId');
    if (transferId) {
      setOutgoingId(transferId);
      setActiveFlow('outgoing');
    }
    void loadOutgoing();
  }, []);

  async function post(body: Record<string, unknown> & {action: 'claim' | 'regenerate' | 'cancel'}): Promise<TransferResponse> {
    const response = await fetch('/api/asset-transfers', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...supportTransferHeaders(supportTarget, body.action) },
      body: JSON.stringify(body),
    });
    checkTransferSession(response.status, supportTarget);
    const payload = await response.json().catch(() => null) as TransferResponse | null;
    if (response.status === 401) { window.location.assign(isDealerContext ? '/dealer/login' : '/auth#login'); throw new Error('You must be signed in.'); }
    if (!response.ok || !payload?.ok) throw new Error(payload?.error || 'The transfer could not be completed.');
    return payload;
  }

  function openFlow(flow: Exclude<ActiveFlow, null>) {
    setPickerSearch('');
    setOutgoingId('');
    setActiveFlow(flow);
    setReceipt(null);
    setClaimed(null);
    setNotice(null);
    if (flow === 'outgoing' && !loading && !outgoing.length) void loadOutgoing();
    if (flow === 'incoming') void loadClaimRegisters();
  }

  function closeFlow() {
    if (busyAction) return;
    setActiveFlow(null);
    setReceipt(null);
    setClaimed(null);
    setNotice(null);
  }

  async function claim(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!destination || busyAction || claimRegistersLoading) return;
    if (!confirmSupportTransfer(supportTarget, 'claim', assetIdentifier + ' → ' + destination.businessName)) return;
    setBusyAction('claim');
    setNotice(null);
    setClaimed(null);
    try {
      const payload = await post({
        action: 'claim',
        assetIdentifier,
        transferCode,
        targetRegisterId: claimRegisterId,
      });
      if (!payload.claimed) throw new Error('The transfer completed without an asset response.');
      setClaimed(payload.claimed);
      setAssetIdentifier('');
      setTransferCode('');
      setNotice({ tone: 'success', message: `${payload.claimed.assetTitle} is now in ${payload.claimed.registerName}.` });
    } catch (error) {
      setNotice({ tone: 'error', message: error instanceof Error ? error.message : 'The asset could not be claimed.' });
    } finally {
      setBusyAction('');
    }
  }

  async function regenerate(transferId: string) {
    if (!confirmSupportTransfer(supportTarget, 'regenerate', item?.assetTitle || transferId)) return;
    setBusyAction(`regenerate:${transferId}`);
    setNotice(null);
    try {
      const payload = await post({ action: 'regenerate', transferId });
      if (!payload.transfer) throw new Error('A new code could not be created.');
      const replacement = payload.transfer;
      setReceipt(replacement);
      // The receipt already contains the new expiry and code. A second request
      // can fail after a successful replacement and obscure the one-time code.
      setOutgoing(current => current.map(row => row.id === replacement.id ? {
        ...row, status: 'pending', expiresAtIso: replacement.expiresAtIso,
        codeHint: replacement.transferCode.slice(-4),
      } : row));
      setNotice({ tone: 'success', message: 'A fresh one-time transfer code was created.' });
    } catch (error) {
      setNotice({ tone: 'error', message: error instanceof Error ? error.message : 'A new code could not be created.' });
    } finally {
      setBusyAction('');
    }
  }

  async function cancel(transferId: string) {
    if (!confirmSupportTransfer(supportTarget, 'cancel', item?.assetTitle || transferId)) return;
    setBusyAction(`cancel:${transferId}`);
    setNotice(null);
    try {
      const payload = await post({ action: 'cancel', transferId });
      setOutgoing(manageableOutgoing(payload.outgoing).filter((item) => item.id !== transferId));
      setActiveFlow(null);
      setNotice({ tone: 'success', message: 'Transfer cancelled. The asset stays in Disposed assets.' });
    } catch (error) {
      setNotice({ tone: 'error', message: error instanceof Error ? error.message : 'The transfer could not be cancelled.' });
    } finally {
      setBusyAction('');
    }
  }

  function manageTransfer(id:string) {
    setSending(false);
    setActiveFlow('outgoing');
    setOutgoingId(id);
    setPickerSearch('');
    setReceipt(null);
    setNotice(null);
    void loadOutgoing();
  }

  return (
    <main className={styles.page}>
      {!isDealerContext ? <AppHeader active="none" /> : null}
      <section className={accountStyles.shell}>
        <AccountLink className={accountStyles.backButton} href={isDealerContext ? '/dealer/inventory' : '/account'}>{isDealerContext ? '← Back to inventory' : 'Back to account'}</AccountLink>

        <section className={`${launcherStyles.launcher} ${launcherStyles.accountTools}`} aria-labelledby="asset-transfers-title">
          <div className={launcherStyles.launcherIntro}>
            <PageHelpHeading topic="transfers"><h1 id="asset-transfers-title">{isDealerContext ? 'Inventory transfers' : 'Asset transfers'}</h1></PageHelpHeading>
            <p>{isDealerContext ? 'Receive trade-ins or manage transfers.' : 'Receive an asset, send one or manage your outgoing transfers.'}</p>
          </div>

          <div className={launcherStyles.actionGrid} aria-label="Choose a transfer action">
            <button type="button" className={`${launcherStyles.actionButton} ${launcherStyles.actionButtonNew}`} onClick={() => openFlow('incoming')}>
              <span className={launcherStyles.actionIcon}><IncomingIcon /></span>
              <span className={launcherStyles.actionCopy}>
                <strong>Receive an asset</strong>
                <small>{isDealerContext ? 'Claim a trade-in.' : 'Enter the asset ID and transfer code.'}</small>
              </span>
            </button>

            <button type="button" className={`${launcherStyles.actionButton} ${launcherStyles.actionButtonManage}`}
              onClick={()=>{setNotice(null);setSending(true);}}>
              <span className={launcherStyles.actionIcon}><SendIcon /></span>
              <span className={launcherStyles.actionCopy}>
                <strong>Send an asset</strong>
                <small>Select a disposed asset to transfer.</small>
              </span>
            </button>

            <button type="button" className={`${launcherStyles.actionButton} ${styles.manageCard}`} onClick={() => openFlow('outgoing')}>
              <span className={launcherStyles.actionIcon}><TransferHistoryIcon /></span>
              <span className={launcherStyles.actionCopy}>
                <strong>Manage transfers</strong>
                <small>Review outgoing transfers.</small>
              </span>
              <span className={launcherStyles.actionMeta}>
                <span className={launcherStyles.countPill}>{loading ? '…' : outgoing.length}</span>
              </span>
            </button>
          </div>
        </section>

        {notice && !activeFlow ? <div className={notice.tone === 'success' ? styles.successNotice : styles.errorNotice} role={notice.tone === 'error' ? 'alert' : 'status'}>{notice.message}</div> : null}
      </section>

      {activeFlow === 'incoming' && !claimed && !destination && !claimRegistersLoading && !claimRegistersError && (
        <AddAssetRegisterPicker advanceOnSelect description="Which register should receive this asset?"
          busy={creatingRegister} onClose={closeFlow} onCreate={createRegister} onSelect={setClaimRegisterId}
          initialSelectedId={claimRegisters.find(r => r.isSelected)?.id}
          options={claimRegisters.map(r => ({
            value: r.id, label: r.businessName, icon: 'folder',
            description: r.assetCount + (r.assetCount === 1 ? ' asset' : ' assets'),
            currentValueInclVat: summaryValueInclVat(r.totalValue),
            searchText: isDealerAccount ? (r.isPrimary ? 'Business Asset Register' : 'Client Asset Register') : '',
          }))} />
      )}
      <TransferModal open={activeFlow === 'incoming' && (claimRegistersLoading || !!claimRegistersError)}
        title="Choose asset register" description="Which register should receive this asset?" onClose={closeFlow}
        footer={<button type="button" className={styles.modalSecondaryAction} onClick={closeFlow}>Cancel</button>}>
        {claimRegistersLoading ? <p role="status">Loading registers…</p> :
          <div className={styles.registerError} role="alert">{claimRegistersError}
            <button type="button" onClick={() => void loadClaimRegisters()}>Try again</button>
          </div>}
      </TransferModal>
      <TransferModal
        open={activeFlow === 'incoming' && !claimRegistersLoading && Boolean(destination || claimed)}
        title="Receive an asset"
        description={claimed ? '' : 'Enter the details from the sender to add this asset to your register.'}
        closeDisabled={Boolean(busyAction)}
        onClose={closeFlow}
        footer={claimed ? <>
          <button type="button" className={styles.modalSecondaryAction} onClick={() => {
            setClaimed(null);
            setNotice(null);
            void loadClaimRegisters();
          }}>Claim another asset</button>
          <Link className={`${styles.modalPrimaryAction} ${styles.footerLink}`} href={claimed.redirectTo}>Open asset</Link>
        </> : <>
          <button type="button" className={styles.modalSecondaryAction} onClick={closeFlow} disabled={Boolean(busyAction)}>Cancel</button>
          <button
            type="submit"
            form="asset-transfer-claim-form"
            className={styles.modalPrimaryAction}
            disabled={busyAction === 'claim' || !assetIdentifier.trim() || !transferCode.trim() || !destination || claimRegistersLoading}
          >{busyAction === 'claim' ? 'Claiming asset…' : 'Claim asset'}</button>
        </>}
      >
        {notice ? <div className={notice.tone === 'success' ? styles.successNotice : styles.errorNotice} role={notice.tone === 'error' ? 'alert' : 'status'}>{notice.message}</div> : null}
        {claimed ? <section className={styles.modalPanel}>
          <div className={styles.modalPanelHeading}>
            <h3>Asset received</h3>
            <p>The ownership transfer is complete.</p>
          </div>
          <div className={styles.claimResult}>
            <span className={styles.resultIcon}>✓</span>
            <div><h3>{claimed.assetTitle}</h3><p>The asset is ready in {claimed.registerName}.</p></div>
          </div>
        </section> : <section className={styles.modalPanel}>
          <form id="asset-transfer-claim-form" onSubmit={claim} className={styles.claimForm}>
            <div className={styles.destination}>
              <strong>Save asset to {destination?.businessName}</strong>
              {claimRegisters.length > 1 && <button type="button" disabled={Boolean(busyAction)}
                onClick={() => {setClaimRegisterId(''); setNotice(null);}}>Change register</button>}
            </div>
            <label><span>Serial number, VIN or atASSET ID</span><input data-modal-initial-focus disabled={Boolean(busyAction)} value={assetIdentifier} onChange={(event) => setAssetIdentifier(event.target.value)} placeholder="Enter asset identifier" autoComplete="off" required /></label>
            <TransferCodeInput value={transferCode} onChange={setTransferCode} disabled={Boolean(busyAction)} />
          </form>
          <div className={styles.privacyNote}>
            <div>
              <strong>
                <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m7 12 3 3 7-7" /></svg>
                Included
              </strong>
              <p>Asset details, photos, maintenance history and warranty documents only.</p>
            </div>
            <div>
              <strong>
                <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="10" width="18" height="12" rx="2" /><path d="M7 10V7a5 5 0 0 1 10 0v3" /></svg>
                Stays private
              </strong>
              <p>The sender’s invoices, finance, insurance, other documents and account access.</p>
            </div>
          </div>
        </section>}
      </TransferModal>

      {sending && <SendDisposedAsset supportTarget={supportTarget} onClose={()=>setSending(false)} onChanged={()=>void loadOutgoing()} onManage={manageTransfer} />}
      {chooseOutgoing && <MaintenanceAssetPicker title="Choose asset" subtitle="Select an outgoing transfer."
        pickerSearch={pickerSearch} setPickerSearch={setPickerSearch} filteredAssets={choices}
        empty="No matching outgoing assets." closeModal={closeFlow} detail={asset=>asset.identifier}
        selectAsset={asset=>{setOutgoingId(asset.id);setNotice(null);}} />}
      {receipt && <TransferReady receipt={receipt} onClose={closeFlow} onManage={()=>manageTransfer(receipt.id)} />}
      {activeFlow === 'outgoing' && !receipt && !loading && item && (
        <ManageTransfer key={item.id} title={item.assetTitle} status={transferStatusLabel(item)}
          identifier={item.registerName || item.assetIdentifierLabel + ': ' + item.assetIdentifier}
          created={item.createdAtIso} expires={item.expiresAtIso} codeHint={item.codeHint}
          dealer={item.transferReason === 'traded_in'} busy={Boolean(busyAction)}
          error={notice?.tone === 'error' ? notice.message : undefined}
          onClose={outgoing.length > 1 ? () => { setOutgoingId(''); setNotice(null); } : closeFlow}
          onCancel={() => void cancel(item.id)} onReplace={() => void regenerate(item.id)} />
      )}
      <TransferModal
        open={activeFlow === 'outgoing' && !chooseOutgoing && !receipt && (loading || !item)}
        title="Manage transfers" description="" closeDisabled={Boolean(busyAction)} onClose={closeFlow}
        footer={<button type="button" className={styles.modalPrimaryAction} disabled={Boolean(busyAction)} onClick={closeFlow}>Done</button>}
      >
        {notice?.tone === 'error' && <div className={styles.errorNotice} role="alert">{notice.message}</div>}
        <section className={styles.modalPanel}>
          {loading ? <div className={styles.emptyState}>Loading transfers…</div> : notice?.tone === 'error' ? null : (
            <div className={styles.emptyState}>
              <svg viewBox="0 0 48 48" aria-hidden="true">
                <path d="m4 20 15-8 15 8v16l-15 8-15-8zM4 20l15 8 15-8M19 28v16M11.5 24l15-8M34 14 44 4M35 4h9v9" />
              </svg>
              <strong>{outgoingId ? 'This transfer is no longer pending' : 'No pending transfers'}</strong>
              {outgoing.length ? <button type="button" className={styles.modalSecondaryAction} onClick={()=>setOutgoingId('')}>View pending transfers</button> :
                <span>Assets you send will appear here until they’re claimed or cancelled.</span>}
            </div>
          )}
        </section>
      </TransferModal>
    </main>
  );
}
