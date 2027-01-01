import { ATASSET_CONTACT_EMAIL } from '../../lib/email-brand';
import ListPagination from '../../components/ListPagination';
import Link from 'next/link';
import AppHeader from '../../components/AppHeader';
import BillingInvoiceCard from '../../components/BillingInvoiceCard';
import type { BillingInvoice } from '../../lib/billing-shared';
import styles from './page.module.css';

export default function BillingOverview({invoices,total,page,preparing}:{invoices:BillingInvoice[];total:number;page:number;preparing:boolean}) {
 return <><AppHeader active="none"/><main className={styles.page}>
  <div className={styles.shell}>
   <header className={styles.header}>
    <div><span className={styles.eyebrow}>atASSET Billing</span><h1>Your invoices</h1><p>Invoices, payment details and recorded payments.</p></div>
    <Link className={styles.button} href="/account">My account</Link>
   </header>
   <section className={styles.panel} aria-label="Your invoices">
    <div className={styles.listHeader}><h2>Invoice history</h2><span>{total} {total===1?'invoice':'invoices'}</span></div>
    {preparing?<p className={styles.notice} role="status">We’re preparing your invoice. We’ll email it to your billing address once it’s issued.</p>:null}
    <div className={styles.list}>{invoices.map(invoice=><BillingInvoiceCard key={invoice.id} invoice={invoice}/>)}</div>
    {!invoices.length&&!preparing?<div className={styles.empty}><h3>No invoices yet</h3><p>Issued invoices and their payment details will appear here.</p></div>:null}
    {total>0?<ListPagination label="Invoice pages" itemCount={total} itemLabel="invoice" pageSize={50} page={page} pageCount={Math.ceil(total / 50)} pageHrefPrefix="/billing?page=" />:null}
   </section>
   <p className={styles.note}>Payments appear once verified by atASSET. Questions? <a href={`mailto:${ATASSET_CONTACT_EMAIL}`}>Email billing support</a>.</p>
  </div>
 </main></>;
}
