'use client';
import MaintenanceAssetPicker from '../../maintenance/MaintenanceAssetPicker';
import TransferReady from '../../../components/TransferReady';
import { transferDate } from '../../../lib/transfer-instructions';
import { PageHelpHeading } from '../../../components/PageHelp';

import Link from 'next/link';
import AccountLink from '../../../components/AccountLink';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import SendDisposedAsset from '../../asset-register/SendDisposedAsset';
import AppHeader from '../../../components/AppHeader';
import DropdownOverlay from '../../../components/DropdownOverlay';
import launcherStyles from '../app-access-management.module.css';
import styles from './page.module.css';

type TransferStatus = 'pending' | 'claimed' | 'cancelled' | 'expired';
type ActiveFlow = 'incoming' | 'outgoing' | null;
type OutgoingTransfer = {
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

function primaryClaimRegisterId(registers: ClaimRegister[]): string {
  return registers.find((register) => register.isPrimary)?.id ?? registers[0]?.id ?? '';
}

function claimRegisterTypeLabel(register: ClaimRegister): string {
  return register.isPrimary ? 'Business Asset Register' : 'Client Asset Register';
}

function claimRegisterAssetCountLabel(register: ClaimRegister): string {
  return `${register.assetCount} asset${register.assetCount === 1 ? '' : 's'}`;
}

function claimRegisterOptionLabel(register: ClaimRegister): string {
  return [
    register.businessName,
    claimRegisterTypeLabel(register),
    claimRegisterAssetCountLabel(register),
    register.isPrimary ? 'Primary default register' : '',
  ].filter(Boolean).join(' ');
}

function claimRegisterMatchesSearch(register: ClaimRegister, search: string): boolean {
  const normalizedSearch = search.trim().toLocaleLowerCase('en-ZA');
  if (!normalizedSearch) return true;
  return claimRegisterOptionLabel(register)
    .toLocaleLowerCase('en-ZA')
    .includes(normalizedSearch);
}

function RegisterIcon({ isPrimary }: { isPrimary: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <path d="M5 5.5A2.5 2.5 0 0 1 7.5 3h9A2.5 2.5 0 0 1 19 5.5v13a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 18.5v-13Z" />
      <path d="M8.5 7.5h7M8.5 11.5h7M8.5 15.5h3" strokeLinecap="round" />
      {isPrimary ? <path d="m14 16.5 1.4 1.4 2.6-3" strokeLinecap="round" strokeLinejoin="round" /> : null}
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
      <circle cx="10.8" cy="10.8" r="6.3" />
      <path d="m15.5 15.5 4 4" strokeLinecap="round" />
    </svg>
  );
}

function ChevronIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="m7 10 5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
      <path d="m6.5 12.5 3.4 3.4 7.6-8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ClaimRegisterPicker({
  registers,
  value,
  loading,
  onChange,
}: {
  registers: ClaimRegister[];
  value: string;
  loading: boolean;
  onChange: (registerId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [claimRegisterSearch, setClaimRegisterSearch] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const registerPickerRef = useRef<HTMLDivElement | null>(null);
  const registerPickerButtonRef = useRef<HTMLButtonElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const labelId = useId();
  const valueId = useId();
  const helperId = useId();
  const listboxId = useId();
  const disabled = loading || !registers.length;
  const selected = registers.find((register) => register.id === value) ?? null;
  const visibleRegisters = useMemo(
    () => registers.filter((register) => claimRegisterMatchesSearch(register, claimRegisterSearch)),
    [claimRegisterSearch, registers],
  );
  const safeActiveIndex = visibleRegisters.length
    ? Math.min(activeIndex, visibleRegisters.length - 1)
    : 0;

  function closePicker(restoreFocus = true) {
    setOpen(false);
    setClaimRegisterSearch('');
    if (restoreFocus) {
      window.requestAnimationFrame(() => registerPickerButtonRef.current?.focus());
    }
  }

  function openPicker() {
    if (disabled) return;
    setClaimRegisterSearch('');
    setOpen(true);
  }

  function closeAndMoveFocus(backward: boolean) {
    const trigger = registerPickerButtonRef.current;
    if (!trigger) {
      closePicker();
      return;
    }
    const focusable = Array.from(document.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )).filter((element) => {
      if (element.closest('[data-claim-register-picker-menu="true"]')) return false;
      if (element.getAttribute('aria-hidden') === 'true') return false;
      return element === trigger || element.getClientRects().length > 0;
    });
    const triggerIndex = focusable.indexOf(trigger);
    const next = focusable[triggerIndex + (backward ? -1 : 1)] ?? trigger;
    closePicker(false);
    window.requestAnimationFrame(() => next.focus());
  }

  function chooseRegister(register: ClaimRegister) {
    onChange(register.id);
    closePicker();
  }

  function handleTriggerKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (
      event.key === 'ArrowDown'
      || event.key === 'ArrowUp'
      || event.key === 'Enter'
      || event.key === ' '
    ) {
      event.preventDefault();
      openPicker();
    }
  }

  function handleSearchKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closePicker();
      return;
    }
    if (event.key === 'Tab') {
      if (!event.shiftKey && !visibleRegisters.length) return;
      event.preventDefault();
      closeAndMoveFocus(event.shiftKey);
      return;
    }
    if (!visibleRegisters.length) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((current) => (current + 1) % visibleRegisters.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((current) => (current - 1 + visibleRegisters.length) % visibleRegisters.length);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setActiveIndex(visibleRegisters.length - 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      chooseRegister(visibleRegisters[safeActiveIndex] ?? visibleRegisters[0]);
    }
  }

  useEffect(() => {
    if (!open) return undefined;
    const focusFrame = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus({ preventScroll: true });
    });

    function handlePointerDown(event: PointerEvent) {
      const pickerRoot = registerPickerRef.current;
      if (pickerRoot && event.composedPath().includes(pickerRoot)) return;
      const target = event.target;
      if (target instanceof Element && target.closest('[data-claim-register-picker-menu="true"]')) return;
      closePicker(false);
    }

    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const selectedIndex = visibleRegisters.findIndex((register) => register.id === value);
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
  }, [open, value]);

  useEffect(() => {
    if (disabled && open) closePicker(false);
  }, [disabled, open]);

  useEffect(() => {
    if (!open || !visibleRegisters.length) return;
    document
      .getElementById(`${listboxId}-option-${safeActiveIndex}`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [listboxId, open, safeActiveIndex, visibleRegisters.length]);

  const helper = selected?.isPrimary
    ? 'Your Business Asset Register is the safe default for incoming stock and trade-ins.'
    : selected
      ? `This asset will be allocated to ${selected.businessName}.`
      : 'Choose the exact Asset Register that should receive this asset.';

  return (
    <div ref={registerPickerRef} className={styles.registerPicker}>
      <span id={labelId} className={styles.registerPickerLabel}>Save asset to</span>
      <button
        ref={registerPickerButtonRef}
        type="button"
        className={`${styles.registerPickerTrigger} ${open ? styles.registerPickerTriggerOpen : ''}`}
        data-modal-initial-focus
        data-loading={loading ? 'true' : undefined}
        disabled={disabled}
        onClick={() => (open ? closePicker(false) : openPicker())}
        onKeyDown={handleTriggerKeyDown}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-labelledby={`${labelId} ${valueId}`}
        aria-describedby={helperId}
      >
        <span className={styles.registerPickerTriggerIcon}><RegisterIcon isPrimary={selected?.isPrimary ?? true} /></span>
        <span id={valueId} className={styles.registerPickerTriggerCopy}>
          <strong>{selected?.businessName ?? (loading ? 'Loading Asset Registers…' : 'No Asset Register available')}</strong>
          {selected ? <small>{claimRegisterTypeLabel(selected)} · {claimRegisterAssetCountLabel(selected)}</small> : null}
        </span>
        <span className={styles.registerPickerChevron}><ChevronIcon /></span>
      </button>
      <small id={helperId} className={styles.registerPickerHelper}>{helper}</small>

      {open ? <DropdownOverlay
        anchorRef={registerPickerButtonRef}
        id={listboxId}
        className={styles.registerPickerMenu}
        role="listbox"
        aria-labelledby={labelId}
        data-claim-register-picker-menu="true"
        maxHeight={420}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          event.stopPropagation();
          closePicker();
        }}
      >
        <div className={styles.registerPickerSearchRow}>
          <span><SearchIcon /></span>
          <input
            ref={searchInputRef}
            type="search"
            value={claimRegisterSearch}
            onChange={(event) => {
              setClaimRegisterSearch(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleSearchKeyDown}
            placeholder="Search Asset Registers…"
            autoComplete="off"
            role="combobox"
            aria-label="Search Asset Registers"
            aria-autocomplete="list"
            aria-expanded={open}
            aria-controls={listboxId}
            aria-activedescendant={visibleRegisters.length ? `${listboxId}-option-${safeActiveIndex}` : undefined}
          />
        </div>
        <div className={styles.registerPickerOptions}>
          {visibleRegisters.length ? visibleRegisters.map((register, index) => {
            const isSelected = register.id === value;
            const isActive = index === safeActiveIndex;
            return (
              <button
                key={register.id}
                id={`${listboxId}-option-${index}`}
                type="button"
                tabIndex={-1}
                role="option"
                aria-selected={isSelected}
                className={`${styles.registerPickerOption} ${isSelected ? styles.registerPickerOptionSelected : ''} ${isActive ? styles.registerPickerOptionActive : ''}`}
                onPointerMove={() => setActiveIndex(index)}
                onClick={() => chooseRegister(register)}
              >
                <span className={styles.registerPickerOptionIcon}><RegisterIcon isPrimary={register.isPrimary} /></span>
                <span className={styles.registerPickerOptionCopy}>
                  <strong>{register.businessName}</strong>
                  <small>{claimRegisterTypeLabel(register)} · {claimRegisterAssetCountLabel(register)}</small>
                  {register.isPrimary ? <em>Default for incoming dealer or supplier stock</em> : null}
                </span>
                <span className={styles.registerPickerCheck} aria-hidden="true">{isSelected ? <CheckIcon /> : null}</span>
              </button>
            );
          }) : <div className={styles.registerPickerNoResults}>
            <span><SearchIcon /></span>
            <strong>No Asset Registers found</strong>
            <small>Try a business name, register type or asset count.</small>
            <button type="button" onClick={() => {
              setClaimRegisterSearch('');
              setActiveIndex(0);
              window.requestAnimationFrame(() => searchInputRef.current?.focus({ preventScroll: true }));
            }} onKeyDown={(event) => {
              if (event.key !== 'Tab' || event.shiftKey) return;
              event.preventDefault();
              closeAndMoveFocus(false);
            }}>Clear search</button>
          </div>}
        </div>
        <div className={styles.registerPickerResultStatus} role="status" aria-live="polite">
          {visibleRegisters.length
            ? `${visibleRegisters.length} Asset Register${visibleRegisters.length === 1 ? '' : 's'} found`
            : 'No Asset Registers found. Try a business name, register type or asset count.'}
        </div>
      </DropdownOverlay> : null}
    </div>
  );
}

function IncomingIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
      <path d="M12 3v11m0 0 4-4m-4 4-4-4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" strokeLinecap="round" />
    </svg>
  );
}

function OutgoingIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
      <path d="M12 15V4m0 0 4 4m-4-4L8 8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" strokeLinecap="round" />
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
  context = 'account',
  isDealerAccount: isDealerAccountProp,
}: {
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
  const [claimRegistersLoading, setClaimRegistersLoading] = useState(isDealerAccount);
  const [claimRegistersError, setClaimRegistersError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState('');
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);
  const [receipt, setReceipt] = useState<TransferReceipt | null>(null);
  const [claimed, setClaimed] = useState<ClaimedTransfer | null>(null);
  const [confirmingCancelId, setConfirmingCancelId] = useState('');

  const [outgoingId, setOutgoingId] = useState('');
  const [pickerSearch, setPickerSearch] = useState('');
  const item = outgoing.length === 1 ? outgoing[0] : outgoing.find(transfer=>transfer.id===outgoingId);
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

  const cancelTransfer = useMemo(() => outgoing.find((item) => item.id === confirmingCancelId) || null, [confirmingCancelId, outgoing]);

  async function loadOutgoing() {
    setLoading(true);
    try {
      const response = await fetch('/api/asset-transfers', { credentials: 'include', cache: 'no-store' });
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
    if (!isDealerAccount) return;
    setClaimRegistersLoading(true);
    setClaimRegistersError('');
    try {
      const response = await fetch('/api/asset-registers', { credentials: 'include', cache: 'no-store' });
      const payload = await response.json().catch(() => null) as AssetRegistersResponse | null;
      if (response.status === 401) { window.location.assign(isDealerContext ? '/dealer/login' : '/auth#login'); return; }
      if (!response.ok || !payload?.ok) throw new Error(payload?.error || 'Asset Registers could not be loaded.');
      const registers = Array.isArray(payload.registers)
        ? [...payload.registers].sort((left, right) => Number(right.isPrimary) - Number(left.isPrimary))
        : [];
      if (!registers.length) throw new Error('No Asset Register is available for this Business account.');
      setClaimRegisters(registers);
      setClaimRegisterId((current) => (
        registers.some((register) => register.id === current)
          ? current
          : primaryClaimRegisterId(registers)
      ));
    } catch (error) {
      setClaimRegisters([]);
      setClaimRegisterId('');
      setClaimRegistersError(error instanceof Error ? error.message : 'Asset Registers could not be loaded.');
    } finally {
      setClaimRegistersLoading(false);
    }
  }

  useEffect(() => {
    void loadOutgoing();
    if (isDealerAccount) void loadClaimRegisters();
  }, []);

  async function post(body: Record<string, unknown>): Promise<TransferResponse> {
    const response = await fetch('/api/asset-transfers', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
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
    setConfirmingCancelId('');
    setNotice(null);
    if (flow === 'outgoing' && !loading && !outgoing.length) void loadOutgoing();
    if (flow === 'incoming' && isDealerAccount && claimRegisters.length) {
      setClaimRegisterId(primaryClaimRegisterId(claimRegisters));
    }
    if (flow === 'incoming' && isDealerAccount && !claimRegistersLoading && !claimRegisters.length) {
      void loadClaimRegisters();
    }
  }

  function closeFlow() {
    if (busyAction) return;
    setActiveFlow(null);
    setReceipt(null);
    setClaimed(null);
    setConfirmingCancelId('');
    setNotice(null);
  }

  async function claim(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusyAction('claim');
    setNotice(null);
    setClaimed(null);
    try {
      const payload = await post({
        action: 'claim',
        assetIdentifier,
        transferCode,
        ...(isDealerAccount ? { targetRegisterId: claimRegisterId } : {}),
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
    setBusyAction(`regenerate:${transferId}`);
    setNotice(null);
    try {
      const payload = await post({ action: 'regenerate', transferId });
      if (!payload.transfer) throw new Error('A new code could not be created.');
      setReceipt(payload.transfer);
      setNotice({ tone: 'success', message: 'A fresh one-time transfer code was created.' });
      await loadOutgoing();
    } catch (error) {
      setNotice({ tone: 'error', message: error instanceof Error ? error.message : 'A new code could not be created.' });
    } finally {
      setBusyAction('');
    }
  }

  async function cancel(transferId: string) {
    setBusyAction(`cancel:${transferId}`);
    setNotice(null);
    try {
      const payload = await post({ action: 'cancel', transferId });
      setOutgoing(manageableOutgoing(payload.outgoing).filter((item) => item.id !== transferId));
      setConfirmingCancelId('');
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
      <section className={styles.shell}>
        <AccountLink className={styles.backButton} href={isDealerContext ? '/dealer/inventory' : '/account'}>{isDealerContext ? '← Back to inventory' : 'Back to account'}</AccountLink>

        <section className={`${launcherStyles.launcher} ${styles.transferLauncher}`} aria-labelledby="asset-transfers-title">
          <div className={launcherStyles.launcherIntro}>
            <PageHelpHeading topic="transfers"><h1 id="asset-transfers-title">{isDealerContext ? 'Inventory transfers' : 'Asset transfers'}</h1></PageHelpHeading>
            <p>{isDealerContext ? 'Receive trade-ins or manage transfers.' : 'Send a sold or traded-in asset now or later from Disposed assets.'}</p>
          </div>

          <div className={`${launcherStyles.actionGrid} ${styles.transferGrid}`} aria-label="Choose an asset transfer direction">
            <button type="button" className={`${launcherStyles.actionButton} ${launcherStyles.actionButtonNew} ${styles.actionButtonWithoutMeta}`} onClick={() => openFlow('incoming')}>
              <span className={launcherStyles.actionIcon}><IncomingIcon /></span>
              <span className={launcherStyles.actionCopy}>
                <strong>Receive an asset</strong>
                <small>{isDealerContext ? 'Claim a trade-in.' : 'Enter the asset ID and code.'}</small>
              </span>
            </button>

            <button type="button" className={`${launcherStyles.actionButton} ${launcherStyles.actionButtonManage} ${styles.actionButtonWithoutMeta}`}
              onClick={()=>{setNotice(null);setSending(true);}}>
              <span className={launcherStyles.actionIcon}><OutgoingIcon /></span>
              <span className={launcherStyles.actionCopy}>
                <strong>Send an asset</strong>
                <small>Select a disposed asset.</small>
              </span>
            </button>

            <button type="button" className={`${launcherStyles.actionButton} ${launcherStyles.actionButtonManage}`} onClick={() => openFlow('outgoing')}>
              <span className={launcherStyles.actionIcon}><OutgoingIcon /></span>
              <span className={launcherStyles.actionCopy}>
                <strong>Outgoing assets</strong>
                <small>Manage transfers and codes.</small>
              </span>
              <span className={launcherStyles.actionMeta}>
                <span className={launcherStyles.countPill}>{loading ? '…' : outgoing.length}</span>
              </span>
            </button>
          </div>
        </section>

        {notice && !activeFlow ? <div className={notice.tone === 'success' ? styles.successNotice : styles.errorNotice} role={notice.tone === 'error' ? 'alert' : 'status'}>{notice.message}</div> : null}
      </section>

      <TransferModal
        open={activeFlow === 'incoming'}
        title="Receive an asset"
        description={isDealerAccount ? 'Choose exactly which Asset Register should receive this asset.' : 'Enter the details from the sender to add this asset to your register.'}
        closeDisabled={Boolean(busyAction)}
        onClose={closeFlow}
        footer={claimed ? <>
          <button type="button" className={styles.modalSecondaryAction} onClick={() => {
            setClaimed(null);
            setNotice(null);
            if (isDealerAccount) setClaimRegisterId(primaryClaimRegisterId(claimRegisters));
          }}>Claim another asset</button>
          <Link className={`${styles.modalPrimaryAction} ${styles.footerLink}`} href={claimed.redirectTo}>Open asset</Link>
        </> : <>
          <button type="button" className={styles.modalSecondaryAction} onClick={closeFlow} disabled={Boolean(busyAction)}>Cancel</button>
          <button
            type="submit"
            form="asset-transfer-claim-form"
            className={styles.modalPrimaryAction}
            disabled={busyAction === 'claim' || !assetIdentifier.trim() || !transferCode.trim() || (isDealerAccount && (!claimRegisterId || claimRegistersLoading))}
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
            {isDealerAccount ? <>
              <ClaimRegisterPicker
                registers={claimRegisters}
                value={claimRegisterId}
                loading={claimRegistersLoading}
                onChange={setClaimRegisterId}
              />
              {claimRegistersError ? <div className={styles.registerError} role="alert">
                <span>{claimRegistersError}</span>
                <button className="appRedAction" type="button" onClick={() => void loadClaimRegisters()}>Try again</button>
              </div> : null}
            </> : null}
            <label><span>Serial number, VIN or atASSET ID</span><input data-modal-initial-focus disabled={Boolean(busyAction)} value={assetIdentifier} onChange={(event) => setAssetIdentifier(event.target.value)} placeholder="Enter asset identifier" autoComplete="off" required /></label>
            <TransferCodeInput value={transferCode} onChange={setTransferCode} disabled={Boolean(busyAction)} />
          </form>
          <div className={styles.privacyNote}>
            <div>
              <strong>
                <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m7 12 3 3 7-7" /></svg>
                Included
              </strong>
              <p>Asset details, valuation, maintenance and scan history, photos and documents.</p>
            </div>
            <div>
              <strong>
                <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="10" width="18" height="12" rx="2" /><path d="M7 10V7a5 5 0 0 1 10 0v3" /></svg>
                Stays private
              </strong>
              <p>The sender’s invoices, finance, insurance and account access.</p>
            </div>
          </div>
        </section>}
      </TransferModal>

      {sending && <SendDisposedAsset onClose={()=>setSending(false)} onChanged={()=>void loadOutgoing()} onManage={manageTransfer} />}
      {chooseOutgoing && <MaintenanceAssetPicker title="Choose asset" subtitle="Select an outgoing transfer."
        pickerSearch={pickerSearch} setPickerSearch={setPickerSearch} filteredAssets={choices}
        empty="No matching outgoing assets." closeModal={closeFlow} detail={asset=>asset.identifier}
        selectAsset={asset=>{setOutgoingId(asset.id);setNotice(null);}} />}
      {receipt && <TransferReady receipt={receipt} onClose={closeFlow} onManage={()=>manageTransfer(receipt.id)} />}
      <TransferModal
        key={cancelTransfer ? 'cancel' : item?.id || 'empty'}
        open={activeFlow === 'outgoing' && !chooseOutgoing && !receipt}
        title={cancelTransfer ? 'Cancel outgoing transfer?' : item ? 'Manage transfer' : 'Outgoing assets'}
        description={cancelTransfer ? 'Review the asset before cancelling its one-time transfer code.' : item?.assetTitle || ''}
        closeDisabled={Boolean(busyAction)}
        onClose={closeFlow}
        footer={cancelTransfer ? <>
          <button type="button" className={styles.modalSecondaryAction} onClick={() => { setConfirmingCancelId(''); setNotice(null); }} disabled={Boolean(busyAction)}>Keep transfer</button>
          <button type="button" className={`${styles.modalPrimaryAction} ${styles.footerDangerAction}`} onClick={() => void cancel(cancelTransfer.id)} disabled={Boolean(busyAction)}>{busyAction === `cancel:${cancelTransfer.id}` ? 'Archiving asset…' : 'Cancel & archive'}</button>
        </> : <>
          {item && outgoing.length>1 && <button type="button" className={styles.modalSecondaryAction} disabled={Boolean(busyAction)}
            onClick={()=>{setOutgoingId('');setNotice(null);}}>Back</button>}
          <button type="button" className={styles.modalPrimaryAction} disabled={Boolean(busyAction)} onClick={closeFlow}>Done</button>
        </>}
      >
        {notice && <div className={notice.tone==='error' ? styles.errorNotice : styles.successNotice} role={notice.tone==='error' ? 'alert' : 'status'}>{notice.message}</div>}
        {cancelTransfer ? <section className={`${styles.modalPanel} ${styles.cancelPanel}`}>
          <div className={styles.modalPanelHeading}>
            <h3>{cancelTransfer.assetTitle}</h3>
            <p>The current one-time code will stop working and the asset will remain archived. This does not return it to the active register.</p>
          </div>
          <dl className={styles.cancelDetails}><div><dt>{cancelTransfer.assetIdentifierLabel}</dt><dd>{cancelTransfer.assetIdentifier}</dd></div><div><dt>Current status</dt><dd>{transferStatusLabel(cancelTransfer)}</dd></div></dl>
        </section> : <section className={styles.modalPanel}>
          {loading ? <div className={styles.emptyState}>Loading transfers…</div> : item ? <>
              <dl className={styles.transferFacts}>
                <div><dt>Status</dt><dd data-pending={item.status==='pending'}>{transferStatusLabel(item)}</dd></div>
                <div><dt>Created</dt><dd>{transferDate(item.createdAtIso)}</dd></div>
                <div><dt>{item.status==='expired'?'Code expired':'Code expires'}</dt><dd>{transferDate(item.expiresAtIso)}</dd></div>
                <div><dt>Transfer code</dt><dd>Ends in {item.codeHint}</dd></div>
              </dl>
              <div className={styles.cardActions}>
                <button type="button" className={styles.secondaryButton} onClick={() => void regenerate(item.id)} disabled={Boolean(busyAction)}>{busyAction === `regenerate:${item.id}` ? 'Creating code…' : item.status === 'expired' ? 'Create new code' : 'Replace code'}</button>
                <button type="button" className={styles.archiveButton} onClick={() => { setConfirmingCancelId(item.id); setNotice(null); }} disabled={Boolean(busyAction)}>Cancel transfer</button>
              </div>
          </> : notice?.tone === 'error' ? null : (
            <div className={styles.emptyState}>
              <svg viewBox="0 0 48 48" aria-hidden="true">
                <path d="m4 20 15-8 15 8v16l-15 8-15-8zM4 20l15 8 15-8M19 28v16M11.5 24l15-8M34 14 44 4M35 4h9v9" />
              </svg>
              <strong>No pending transfers</strong>
              <span>Assets you send will appear here until they’re claimed or cancelled.</span>
            </div>
          )}
        </section>}
      </TransferModal>
    </main>
  );
}
