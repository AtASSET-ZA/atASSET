'use client';

import SuspendedAccess from "./suspended-access";
import type { BillingInvoice } from "../../lib/billing-shared";
import Link from "next/link";
import AppHeader from "../../components/AppHeader";
import styles from "./suspended-access.module.css";

type PendingAccessClientProps = {
  ownerInvoice?: { pendingHelp: boolean; stage: "issued" | "review" | "preparing" } | null;
  suspension?: {reason:string;invoice:BillingInvoice}|null;
  email: string;
  statusLabel: string;
  isSuspended: boolean;
};

const ownerMessages = {
  review: 'Our team will review your Owner package and confirm the next steps by email.',
  preparing: 'Our team will email your software invoice. Access starts when we confirm payment. There are no automatic deductions.',
  issued: 'Your software invoice is ready. View it below for payment details. Access starts when we confirm payment.',
};

export default function PendingAccessClient({
  ownerInvoice,
  suspension,
  email,
  statusLabel,
  isSuspended,
}: PendingAccessClientProps) {
  if (isSuspended) return <SuspendedAccess suspension={suspension} />;

  return (
    <main className={styles.page} data-account-access-page>
      <AppHeader active="none" />
      <section className={styles.hero} aria-labelledby="pending-access-heading">
        <div className={styles.overlay} />
        <div className={styles.grid}>
          <div className={`${styles.copy} ${styles.pendingCopy}`}>
            <span className={`${styles.status} ${styles.pendingStatus}`}><span aria-hidden="true"><svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5"/><path d="M8 5v3l2 1"/></svg></span>Awaiting approval</span>
            <h1 id="pending-access-heading">Pending approval</h1>
            <p className={styles.intro}>{
              ownerInvoice
                ? ownerMessages[ownerInvoice.stage]
                : 'Your atASSET account is ready for review. Access will unlock once payment and admin approval are complete.'
            }</p>
            <div className={`${styles.reason} ${styles.pendingReason}`}>
              <strong>{statusLabel}</strong>
              <p>{email || 'Your account is awaiting approval.'}</p>
              <span>{
                ownerInvoice?.pendingHelp
                  ? 'Our team will contact you to confirm your requested services before any work begins.'
                  : 'You can view your invoices while we review your account.'
              }</span>
            </div>
          </div>
          <Link href="/billing" className={styles.invoiceCard}>
            <span className={styles.documentIcon}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z"/><path d="M14 3v6h6M8 13h8M8 17h5"/></svg></span>
            <strong className={styles.cardTitle}>Your invoices</strong>
            <span className={styles.cardHint}>Invoices and payment details, in one place.</span>
            <span className={styles.cardAction}>View invoices</span>
          </Link>
        </div>
      </section>
    </main>
  );
}
