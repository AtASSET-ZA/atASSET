'use client';

import {useEffect, useId, useRef, useState} from 'react';
import {parseScheduleRouting} from '../lib/schedule-routing';
import styles from './MaintenanceFeedback.module.css';

function inputMessage(field: HTMLInputElement) {
  if (field.disabled || !field.willValidate) return '';
  if (field.type === 'email') {
    try { parseScheduleRouting({manager:'workshop',email:'custom',address:field.value}); }
    catch { return 'Enter one valid reminder email address.'; }
  }
  if (field.validity.valid) return '';
  if (field.validity.customError) return field.validationMessage;
  if (field.validity.valueMissing) {
    const label = field.getAttribute('aria-label');
    if (label === 'Due date') return 'Choose a due date.';
    if (label?.startsWith('Completion date')) return 'Choose a completion date.';
    if (label === 'Due usage') return 'Enter a usage target.';
    if (label === 'Repeat interval') return 'Enter a recurring interval.';
    if (label === 'Reminder amount') return 'Enter a reminder amount.';
    return label ? 'Enter a value for ' + label.toLowerCase() + '.' : 'Enter a reading.';
  }
  return field.validationMessage;
}

// Check the controls in the active step, including the calendar's custom validity.
// Recheck after controlled inputs render so calendar selections clear errors too.
export function useMaintenanceFields() {
  const [issue,setIssue] = useState<{field:HTMLInputElement; message:string} | null>(null);
  function validate(scope: HTMLElement | null) {
    const field = Array.from(scope?.querySelectorAll('input') ?? []).find(item=>inputMessage(item));
    setIssue(field ? {field,message:inputMessage(field)} : null);
    return !field;
  }
  useEffect(()=>{
    if (!issue) return;
    const message = issue.field.isConnected ? inputMessage(issue.field) : '';
    if (!message) setIssue(null);
    else if (message !== issue.message) setIssue({...issue,message});
  });
  return {validate, feedback: issue && <MaintenanceFeedback field={issue.field} attempt={issue}>
    {issue.message}
  </MaintenanceFeedback>};
}

export default function MaintenanceFeedback({children,field,selector,attempt}:{
  children:string; field?:HTMLElement; selector?:string; attempt?:object;
}) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const target = field ?? (selector ? ref.current?.parentElement?.querySelector<HTMLElement>(selector) : null);
    if (!target?.isConnected) return;
    const box = target.closest<HTMLElement>('[data-maintenance-box]') ?? target;
    const described = target.getAttribute('aria-describedby');
    const invalid = target.getAttribute('aria-invalid');
    target.setAttribute('aria-invalid','true');
    target.setAttribute('aria-describedby',[described,id].filter(Boolean).join(' '));
    box.classList.add(styles.invalid);
    target.focus({preventScroll:true});
    box.scrollIntoView({block:'nearest',inline:'nearest'});
    return ()=>{
      box.classList.remove(styles.invalid);
      if (described===null) target.removeAttribute('aria-describedby');
      else target.setAttribute('aria-describedby',described);
      if (invalid===null) target.removeAttribute('aria-invalid');
      else target.setAttribute('aria-invalid',invalid);
    };
  },[field,selector,id,attempt]);
  return <div ref={ref} role="alert" id={id} className={styles.message}>{children}</div>;
}
