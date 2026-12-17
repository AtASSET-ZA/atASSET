'use client';

import {useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type MouseEvent} from 'react';
import register from '../../app/asset-register/page.module.css';
import AssetDetailIcon from './AssetDetailIcon';
import card from './AssetCardDetails.module.css';
import styles from './OwnerDetailRow.module.css';

type OwnerDetailRowProps = {
  label: string;
  icon: string;
  value: string;
  assetTitle: string;
  returnAction?: string;
  buttonClassName?: string;
  children?: ReactNode;
  ariaLabel?: string;
  onOpen: (trigger: HTMLButtonElement) => void;
  inline?: {
    value: string;
    maxLength?: number;
    save: (next: string, original: string) => Promise<void>;
  };
};

const doubleClickMs = 320;

export function OwnerDetailRow({
  label, icon, value, assetTitle, returnAction, buttonClassName, children, ariaLabel, onOpen, inline,
}: OwnerDetailRowProps) {
  const button = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const restoreFocus = useRef(false);
  const cancelOpen = useRef<(() => void) | null>(null);
  const [draft, setDraft] = useState<{original: string; text: string} | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const errorId = useId();
  const canEdit = Boolean(inline);
  const editing = Boolean(draft && canEdit);
  const field = label.toLowerCase();
  const caption = <span className={card.detailLabel}><AssetDetailIcon kind={icon}/>{label}</span>;

  useEffect(() => () => cancelOpen.current?.(), [returnAction, inline?.value]);
  useEffect(() => {
    // A refresh can move this field into a shared policy that requires the full form.
    if (!canEdit) {
      setDraft(null);
      setSaving(false);
    }
  }, [canEdit]);

  useLayoutEffect(() => {
    if (editing && input.current) {
      const end = input.current.value.length;
      input.current.focus({preventScroll: true});
      input.current.setSelectionRange(end, end);
    } else if (restoreFocus.current) {
      restoreFocus.current = false;
      button.current?.focus({preventScroll: true});
    }
  }, [editing]);

  function startEditing() {
    cancelOpen.current?.();
    if (!inline) return;
    setError('');
    setDraft({original: inline.value, text: inline.value});
  }

  function activate(event: MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    const trigger = event.currentTarget;
    // Native keyboard and assistive technology clicks have no pointer click count.
    if (!inline || event.detail === 0) {
      cancelOpen.current?.();
      onOpen(trigger);
      return;
    }
    // A second tap can still have a click count of one on touch screens.
    if (cancelOpen.current || event.detail > 1) {
      startEditing();
      return;
    }
    const timer = window.setTimeout(() => {
      cancel();
      if (trigger.isConnected) onOpen(trigger);
    }, doubleClickMs);
    function outside(e: PointerEvent) {
      if (!(e.target instanceof Node) || !trigger.contains(e.target)) cancel();
    }
    function cancel() {
      window.clearTimeout(timer);
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('blur', cancel);
      cancelOpen.current = null;
    }
    cancelOpen.current = cancel;
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('blur', cancel);
  }

  function close() {
    restoreFocus.current = Boolean(input.current?.parentElement?.contains(document.activeElement));
    setDraft(null);
  }

  async function save() {
    const control = input.current;
    if (!inline || !draft || !control || saving) return;
    control.focus({preventScroll: true});
    if (draft.text === draft.original) return close();
    if (inline.value !== draft.original) {
      setError('This value changed. Cancel and reopen the field to see the latest value.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await inline.save(draft.text, draft.original);
      if (input.current === control) close();
    } catch (reason) {
      if (input.current !== control) return;
      setError(reason instanceof Error && reason.message ? reason.message : 'Could not save this change. Try again.');
    } finally {
      if (input.current === control) setSaving(false);
    }
  }

  if (draft && inline) {
    return (
      <div className={`${register.assetDetailRow} ${styles.editor}`} role="group" aria-label={`Edit ${field} for ${assetTitle}`}
        aria-busy={saving} onClick={event => event.stopPropagation()}
        onKeyDown={event => {
          if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
          event.preventDefault();
          event.stopPropagation();
          if (!saving) close();
        }}>
        {caption}
        <div className={styles.controls}>
          <input ref={input} aria-label={label} type="text" value={draft.text} autoComplete="off"
            spellCheck={false} autoCapitalize="none" autoCorrect="off"
            readOnly={saving} maxLength={inline.maxLength} aria-invalid={!!error}
            aria-describedby={error ? errorId : undefined}
            onChange={event => { setDraft({...draft, text: event.target.value}); setError(''); }}
            onKeyDown={event => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
              event.preventDefault();
              event.stopPropagation();
              void save();
            }}/>
          <div className={styles.actions}>
            <button type="button" disabled={saving} aria-label={`Save ${field}`} data-tooltip="Save"
              className={styles.save} onClick={() => void save()}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4 10-10"/></svg>
            </button>
            <button type="button" disabled={saving} aria-label={`Cancel ${field} edit`} data-tooltip="Cancel" onClick={close}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
            </button>
          </div>
          {saving && <small role="status">Saving…</small>}
          {error && <small role="alert" id={errorId}>{error}</small>}
        </div>
      </div>
    );
  }

  return (
    <button type="button" ref={button} className={`${register.assetDetailRow} ${register.assetDetailRowButton} ${styles.row} ${buttonClassName ?? ''}`}
      data-asset-return-action={returnAction} aria-haspopup="dialog"
      data-tooltip={inline ? 'Double-click to edit' : 'Click to update'}
      aria-label={ariaLabel ?? `Edit ${field} for ${assetTitle}. Current value: ${value}`}
      aria-keyshortcuts={inline ? 'F2' : undefined} onClick={activate}
      onBlur={() => cancelOpen.current?.()}
      onKeyDown={event => {
        if (event.key === 'F2' && inline) {
          event.preventDefault();
          event.stopPropagation();
          startEditing();
        } else if (event.key === 'Escape' && cancelOpen.current) {
          event.stopPropagation();
          cancelOpen.current();
        }
      }}>
      {children ?? <>{caption}<strong>{value}</strong></>}
    </button>
  );
}
