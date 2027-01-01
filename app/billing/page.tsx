import BillingOverview from './billing-overview';
import { redirect } from 'next/navigation';
import { getAnyServerSession } from '../../lib/auth-session';
import { listBillingInvoices, isSignupInvoicePreparing } from '../../lib/billing';
export const runtime='nodejs';export const dynamic='force-dynamic';
export default async function BillingPage({searchParams={}}:{searchParams?:Record<string,string|string[]|undefined>}){
 const session=await getAnyServerSession();if(!session?.user?.id)redirect('/auth#login');
 const page=Math.max(1,Math.min(100000,Number(searchParams.page)||1));
 const {invoices,total}=await listBillingInvoices(session.user.id,false,Math.trunc(page));
 const preparing = await isSignupInvoicePreparing(session.user.id);
 return <BillingOverview invoices={invoices} total={total} page={page} preparing={Boolean(preparing)}/>;
}
