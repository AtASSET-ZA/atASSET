'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { BillingPlan } from '../../lib/billing-shared';
import { ATASSET_CONTACT_EMAIL } from '../../lib/email-brand';
import { EmailIcon, WhatsAppIcon, WHATSAPP_URL } from './contact-channels';
import { keepContactClear } from './contact-placement';
import styles from './contact-button.module.css';

function period(interval?: BillingPlan['interval']) {
  return interval === 'annual' ? ', billed yearly' : interval === 'monthly' ? ', billed monthly' : '';
}

export function ownerContactPlan(band?: { name: string; range: string }, interval?: BillingPlan['interval']) {
  return band ? `${band.name} package for ${band.range} assets${period(interval)}` : 'Enterprise package for 301+ assets';
}

export function businessContactPlan(interval?: BillingPlan['interval']) {
  return 'Paid Business subscription' + period(interval);
}

type ContactProps = {
  inline?: boolean;
  topic?: string;
  audience?: string;
  plan?: string;
  label?: string;
};

// Only pass public feature and package labels here. URLs can contain saved
// estimates, referral codes or other details that do not belong in a message.
export default function ContactButton({ topic, audience, inline = false, plan, label = 'Contact us' }: ContactProps) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const iconOnly = label === 'Contact us';
  const product = (plan ? 'the atASSET ' + plan : 'atASSET') + (audience ? ' for ' + audience : '');
  const subject = encodeURIComponent(['atASSET enquiry', audience, plan, topic].filter(Boolean).join(' – '));
  const question = topic ? `Could you tell me more about ${topic}?`
    : label === 'Request a quote' ? 'Could you please send me a quote?' : 'Could you help me get started?';
  const message = encodeURIComponent(`Hi, I'm interested in ${product}. ${question}`);

  useEffect(() => {
    if (!inline && root.current) return keepContactClear(root.current);
  }, [inline]);

  useEffect(() => {
    if (!open) return;
    function dismiss(event: Event) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function outsideClick(event: MouseEvent) {
      // A click on the shade should dismiss only the topmost disclosure.
      if (event.target instanceof Element && event.target.matches('[data-website-overlay]') &&
          root.current?.closest('[role="dialog"]')) {
        event.stopPropagation();
        close();
        return;
      }
      dismiss(event);
    }
    document.addEventListener('click', outsideClick, true);
    document.addEventListener('focusin', dismiss);
    return () => {
      document.removeEventListener('click', outsideClick, true);
      document.removeEventListener('focusin', dismiss);
    };
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  return (
    <div ref={root} className={styles.contact} data-contact-us data-compact-phone-actions
      data-contact-inline={inline || undefined} data-contact-specific={!iconOnly || undefined}
      onKeyDown={event => {
        if (!open || event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation(); // Keep the current subscription dialog open.
        close();
      }}>
      <button ref={trigger} type="button" className={styles.trigger} aria-expanded={open}
        aria-label={iconOnly ? label : undefined} data-tooltip={iconOnly && !open ? label : undefined}
        data-tooltip-align={iconOnly && !inline ? 'right' : undefined}
        aria-controls={open ? id : undefined} onClick={event => {
          event.currentTarget.focus({ preventScroll: true });
          setOpen(!open);
        }}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" aria-hidden="true">
          {open && inline ? <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" /> : <>
            <path d="M21.5 11.3c0 4.8-4.3 8.3-9.5 8.3-1.4 0-2.8-.2-4-.7L2.6 21l1.6-5C3.1 14.7 2.5 13 2.5 11.3c0-4.7 4.3-8.3 9.5-8.3s9.5 3.6 9.5 8.3Z" />
            <path d="M8 11.5h.01M12 11.5h.01M16 11.5h.01" strokeWidth="2.4" strokeLinecap="round" />
          </>}
        </svg>
        {!iconOnly && <span>{label}</span>}
      </button>
      {open && (
        <div id={id} className={styles.options} role="group" aria-label="Contact atASSET">
          <a title="WhatsApp us" href={`${WHATSAPP_URL}?text=${message}`} target="_blank" rel="noopener noreferrer" onClick={close}>
            <WhatsAppIcon /><span>WhatsApp us</span>
          </a>
          <a title="Email us" href={`mailto:${ATASSET_CONTACT_EMAIL}?subject=${subject}&body=${message}`} onClick={close}>
            <EmailIcon /><span>Email us</span>
          </a>
        </div>
      )}
    </div>
  );
}
