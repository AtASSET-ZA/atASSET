import SignupHelpRequests from './owner-help-requests';
import AdminNavigation from '../../../components/AdminNavigation';
import { requireAdminPageAccess } from '../../../lib/account-access';
import { listBillingClients } from '../../../lib/billing-clients';
import BillingClient from './billing-client';
import styles from './page.module.css';
export const runtime='nodejs';export const dynamic='force-dynamic';
export default async function BillingPage({searchParams={}}:{searchParams?:Record<string,string|string[]|undefined>}) {
 await requireAdminPageAccess();const clients=await listBillingClients();
 return <main className={styles.page}><div className={styles.shell}><header className={styles.header}><h1>Billing</h1><AdminNavigation active="billing" /></header><SignupHelpRequests audience="owner" /><SignupHelpRequests audience="business" /><BillingClient key={String(searchParams.account??'')} clients={clients} initialAccount={typeof searchParams.account==='string'?searchParams.account:''}/></div></main>;
}
