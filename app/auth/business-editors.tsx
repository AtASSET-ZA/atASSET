import { useState, type FormEvent } from 'react';
import { adminRetainers, businessOffers, ownerHosting, rand } from '../../lib/hosting-pricing';
import { estimateCode, uploadRates, type Admin, type PackageEstimate, type Setup } from '../../lib/subscription-estimate';
import { validInvoiceEmail } from '../../lib/billing-shared';
import PricingModal from '../pricing/pricing-modal';
import styles from './business-signup.module.css';

type Dialog = { close: () => void };
type Invoice = { name: string; email: string };

function Actions({ close }: Dialog) {
  return <footer className={styles.actions}>
    <button type="button" onClick={close}>Cancel</button>
    <button type="submit">Save changes</button>
  </footer>;
}

export function InvoiceEditor({ value, accountEmail, close, save }: Dialog & {
  value: Invoice; accountEmail: string; save: (next: Invoice) => void;
}) {
  const [error, setError] = useState('');
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get('billingName')).trim();
    const email = String(form.get('billingEmail')).trim();
    if (!name) return setError('Enter the name for your invoices.');
    if (!validInvoiceEmail(email)) return setError('Enter a valid billing email address.');
    save({ name, email });
  }
  return <PricingModal open title="Invoice details" closeLabel="Close invoice details" onClose={close}>
    <form data-signup-edit="invoice" className={styles.invoice} onSubmit={submit}>
      <label>Name on invoices<input name="billingName" maxLength={180} autoComplete="billing organization" required defaultValue={value.name}/></label>
      <label>Billing email<input name="billingEmail" type="email" maxLength={254} autoComplete="billing email" required defaultValue={value.email}/></label>
      <p>{accountEmail ? <>Your sign-in email will stay <strong>{accountEmail}</strong>.</> : 'This won’t change your sign-in email.'}</p>
      {error && <p role="alert">{error}</p>}
      <Actions close={close}/>
    </form>
  </PricingModal>;
}

export function PackageEditor({ offers, value, close, save }: Dialog & {
  offers: ReturnType<typeof businessOffers>; value: PackageEstimate; save: (next: string) => void;
}) {
  const [interval, setPeriod] = useState(value.yearly ? 'annual' as const : 'monthly' as const);
  const [setup, setSetup] = useState(value.setup);
  const [admin, setAdmin] = useState(value.admin);
  const [host, setHost] = useState(value.host ? String(value.hostRange ?? 'quote') : '');
  const plan = offers[interval];
  const retainer = adminRetainers.find(item => String(item.hours) === admin);
  return <PricingModal open title="Edit your package" closeLabel="Close package editor" onClose={close}>
    <form data-signup-edit="package" className={styles.editor} onSubmit={event => {
      event.preventDefault();
      if (plan?.key) save(estimateCode(plan.key, setup, admin, Boolean(host), host && host !== 'quote' ? Number(host) : undefined));
    }}>
      <label>Software
        <select name="interval" aria-label="Software billing" value={interval} onChange={e => setPeriod(e.target.value === 'annual' ? 'annual' : 'monthly')}>
          {offers.monthly && <option value="monthly">Monthly</option>}
          {offers.annual && <option value="annual">Yearly</option>}
        </select>
        <span>{plan && rand(plan.amountCents)} / {interval === 'annual' ? 'year' : 'month'}</span>
      </label>
      <label>Setup assistance
        <select aria-label="Setup assistance" value={setup} onChange={e => setSetup(e.target.value as Setup)}>
          <option value="self">I’ll set it up myself</option>
          <option value="assisted">Send records via WhatsApp</option>
          <option value="custom">Request a quote</option>
        </select>
        <span>{setup === 'self' ? 'No extra cost' : setup === 'assisted' ? <>{uploadRates.remote} / hour<small>One-off setup</small></> : 'Separate quote'}</span>
      </label>
      <label>Monthly admin
        <select aria-label="Monthly admin" value={admin} onChange={e => setAdmin(e.target.value as Admin)}>
          <option value="self">I’ll manage it myself</option>
          {adminRetainers.map(item => <option key={item.hours} value={item.hours}>Up to {item.hours} hours</option>)}
          <option value="custom">More than 10 hours</option>
        </select>
        <span>{retainer ? rand(retainer.cents) + ' / month' : admin === 'self' ? 'No extra cost' : 'Custom quote'}</span>
      </label>
      <label>Client hosting
        <select aria-label="Client hosting" value={host} onChange={e => setHost(e.target.value)}>
          <option value="">No hosting needed</option>
          {value.host && !value.hostRange && <option value="quote">Host client registers</option>}
          {ownerHosting.map((item, i) => <option key={item.range} value={i + 1}>{item.range} assets</option>)}
          <option value="4">301+ assets</option>
        </select>
        <span>{host ? 'Separate quote' : 'No extra cost'}</span>
      </label>
      <Actions close={close}/>
    </form>
  </PricingModal>;
}
