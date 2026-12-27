'use client';

import { useId, useRef, useState, type InputHTMLAttributes } from 'react';
import DropdownOverlay from './DropdownOverlay';
import owner from '../app/account/friendly-select.module.css';
import styles from './AdminSelect.module.css';

type Suggestion = string | { value: string; detail: string };
type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'list'> & {
  suggestions?: readonly (Suggestion | undefined)[];
};

// Keep ordinary spreadsheet cells as inputs, including paste, undo and custom values.
export default function SuggestionInput({ suggestions, ...props }: Props) {
  if (!suggestions || props.readOnly || props.disabled) return <input {...props} />;
  return <EditableChoice {...props} suggestions={suggestions} />;
}

function EditableChoice({ suggestions, onKeyDown, onChange, onBlur, onFocus, ...props }: Props & { suggestions: readonly (Suggestion | undefined)[] }) {
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const query = String(props.value ?? '').trim().toLocaleLowerCase();
  const matches = open ? suggestions.filter((s): s is Suggestion => s !== undefined).map(s => typeof s === 'string' ? {value:s, detail:''} : s)
    .filter(s => s.value && (s.value + ' ' + s.detail).toLocaleLowerCase().includes(query)) : [];
  const expanded = matches.length > 0;
  function show() {
    setActive(-1);
    setOpen(true);
  }
  function choose(value: string) {
    const field = input.current;
    if (!field) return;
    // Use the same input event as typing so the existing formatter and validation run.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles:true }));
    setOpen(false);
  }

  return <>
    <input {...props} ref={input} autoComplete="off" role="combobox" aria-autocomplete="list"
      aria-expanded={expanded} aria-controls={expanded ? id : undefined}
      aria-activedescendant={matches[active] ? id + '-' + active : undefined}
      onFocus={e => { onFocus?.(e); show(); }}
      onClick={e => { props.onClick?.(e); show(); }}
      onBlur={e => { setOpen(false); onBlur?.(e); }}
      onChange={e => { show(); onChange?.(e); }}
      onKeyDown={e => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          if (!expanded) { show(); return; }
          const next = e.key === 'ArrowDown' ? (active + 1) % matches.length
            : active <= 0 ? matches.length - 1 : active - 1;
          setActive(next);
          document.getElementById(id + '-' + next)?.scrollIntoView({block:'nearest'});
        } else if (e.key === 'Escape' && expanded) setOpen(false);
        else if (e.key === 'Enter' && matches[active]) choose(matches[active].value);
        else { onKeyDown?.(e); return; }
        e.preventDefault();
        e.stopPropagation();
      }} />
    {expanded && <DropdownOverlay anchorRef={input} id={id} role="listbox" minimumWidth={220}
      aria-label={props['aria-label'] ?? 'Suggestions'} className={owner.menu + ' ' + styles.suggestions}
      onMouseDown={e => e.preventDefault()}>
      {matches.map(({value, detail}, index) => <button type="button" role="option" tabIndex={-1}
        id={id + '-' + index} key={value + index} aria-selected={value === props.value}
        className={[owner.option, styles.option, value === props.value ? owner.optionActive : '', active === index ? styles.active : ''].join(' ')}
        onClick={e => { e.stopPropagation(); choose(value); }}>
        <span>{value}{detail && ' · ' + detail}</span><span className={owner.check} aria-hidden="true">✓</span>
      </button>)}
    </DropdownOverlay>}
  </>;
}
