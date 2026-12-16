'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import DropdownOverlay from '../../components/DropdownOverlay';
import type { FuelGuide } from '../../components/FuelGuidance';
import { FuelSlipDetailIcon } from './recording-icons';
import styles from './page.module.css';

const digits = (value: number) => String(value).padStart(2, '0');

export default function FuelTimePicker({ label, value, onChange, guide, field = 'documentTime' }: {
  label: string; value: string; onChange: (time: string) => void;
  guide: FuelGuide; field?: 'issueTime' | 'documentTime';
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const anchor = useRef<HTMLSpanElement>(null);
  const [draft, setDraft] = useState<[number, number] | null>(null);
  const open = draft !== null;
  useLayoutEffect(() => {
    document.getElementById(id)?.querySelectorAll<HTMLElement>('[role=listbox]').forEach((node, index) => {
      if (draft) node.scrollTop = node.clientHeight * draft[index] / 3;
    });
  }, [id, draft]);
  function close() {
    setDraft(null);
    trigger.current?.focus({preventScroll: true});
  }
  function start() {
    const [hour, minute] = (value || new Date().toLocaleTimeString('en-GB', {
      timeZone: 'Africa/Johannesburg', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    })).split(':').map(Number);
    setDraft([hour, minute]);
  }
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => document.getElementById(id)?.querySelector<HTMLElement>('[role=listbox]')?.focus({preventScroll: true}));
    function dismiss(event: Event) {
      const target = event.target;
      if (target instanceof Node && !trigger.current?.contains(target) && !document.getElementById(id)?.contains(target)) setDraft(null);
    }
    document.addEventListener('pointerdown', dismiss, true);
    document.addEventListener('focusin', dismiss);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', dismiss, true);
      document.removeEventListener('focusin', dismiss);
    };
  }, [id, open]);

  return <div className={styles.timeField} onKeyDown={event => {
    if (open && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
  }}>
    <span className={styles.fuelEntryLabel}>{label}</span>
    <button type="button" ref={trigger} {...guide.field(field, styles.timeTrigger)} aria-label={label + ', ' + (value || 'Optional')}
      aria-expanded={open} aria-controls={open ? id : undefined} onClick={open ? close : start}>
      <FuelSlipDetailIcon kind="updated" />{value || 'Optional'}
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      <span ref={anchor} className={styles.timeAnchor} />
    </button>
    {guide.hint(field)}
    {draft && <DropdownOverlay id={id} maxHeight={1100} anchorRef={anchor} role="group" aria-label={label} className={styles.timePopup}>
      {(['Hours', 'Minutes'] as const).map((label, index) => {
        const optionId = id + label;
        const count = index === 0 ? 24 : 60;
        const value = draft[index];
        const choose = (n: number) => setDraft(index === 0 ? [n, draft[1]] : [draft[0], n]);
        return <div key={label} className={styles.timeColumn}>
          <strong>{label}</strong>
          <div role="listbox" tabIndex={0} aria-label={label} aria-activedescendant={optionId + value}
            onKeyDown={event => {
              const next = { ArrowDown: value + 1, ArrowUp: value - 1, Home: 0, End: count - 1,
                PageUp: value - 5, PageDown: value + 5 }[event.key];
              if (next === undefined) return;
              event.preventDefault();
              choose(Math.max(0, Math.min(count - 1, next)));
            }}>
            {Array.from({length: count}, (_, n) => <div key={n} role="option" id={optionId + n}
              aria-selected={n === value} onClick={event => { choose(n); event.currentTarget.parentElement?.focus({preventScroll: true}); }}>
              {digits(n)}
            </div>)}
          </div>
        </div>;
      })}
      <div className={styles.timeActions}>
        <button type="button" onClick={() => { onChange(''); close(); }}>Clear</button>
        <button type="button" onClick={() => { onChange(draft.map(digits).join(':')); close(); }}>Done</button>
      </div>
    </DropdownOverlay>}
  </div>;
}
