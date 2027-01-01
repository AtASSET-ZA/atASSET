import OwnerSubscriptionOptions from './owner-subscription-options';
import AppHeader from '../../../components/AppHeader';
import { disposedNavigation } from '../../../lib/workspace-navigation';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getAnyServerSession } from '../../../lib/auth-session';
import { getAccountProfile } from '../../../lib/account-profile';
import { isAccountBillingHeld,ensureBillingSchema,listBillingPlans,subscribeOwnerTrial } from '../../../lib/billing';
import { getBillingEmailPreference } from '../../../lib/billing-preferences';
import { money } from '../../../lib/billing-shared';
import { readTrialRegister } from '../../../lib/trial-register';
import { getDb } from '../../../lib/db';
import styles from '../../admin/billing/page.module.css';

async function trialAccount(){
  const session=await getAnyServerSession();
  if(!session?.user)redirect('/auth#login');
  const profile=await getAccountProfile(session.user);
  if(profile.accountType!=='owner'||profile.accountStatus==='suspended'||!profile.trialEndsAt)redirect('/account');
  return {user:session.user,end:profile.trialEndsAt};
}
export default async function OwnerTrialPage({searchParams}:{searchParams?:Record<string,string>}){
  const {user,end}=await trialAccount();
  const workspace = disposedNavigation('/account/owner-trial', new URLSearchParams(searchParams));
  await ensureBillingSchema();
  const plans=(await listBillingPlans(true)).filter(p=>p.accountType==='owner');
  const held=await isAccountBillingHeld(user.id);
  const {billingEmail}=await getBillingEmailPreference(user.id);
  const ordered=(await getDb().query('select quote from aim4price_billing_signup_jobs where user_id=$1',[user.id])).rows[0];
  const expired=new Date(end).getTime()<=Date.now();
  const assets=expired?await readTrialRegister(user.id):[];
  async function subscribe(form:FormData){
    'use server';
    const {user}=await trialAccount();
    const recipient = await getBillingEmailPreference(user.id);
    const [key,version]=String(form.get('offer')??'').split(':');
    try { await subscribeOwnerTrial(user.id,{reviewedHold:form.get('reviewedHold')==='yes',billingName:user.name,billingEmail:recipient.billingEmail,billingAccepted:form.get('consent')==='on',planKey:key,billingPlanVersion:Number(version)}); } catch { redirect('/account/owner-trial?review=1'); }
    redirect('/account/owner-trial' + (workspace?.accountQuery ?? ''));
  }
  return <><AppHeader active="account" /><main className={styles.page}><section className={styles.panel}><h1>Owner trial</h1>
    <p>Your trial {expired?'ended':'ends'} on {new Date(end).toLocaleDateString('en-ZA',{timeZone:'Africa/Johannesburg'})}.</p>
    {searchParams?.review && <p role="alert">Review the current plan, billing status and invoice email before submitting again.</p>}
    {ordered && !(ordered.quote?.requestedWhileHeld && !held) ? <>
      <p>{ordered.quote?.requestedWhileHeld || held ? 'Your plan selection is saved. No charge was taken.' :
        'Your plan is saved. We’ll email your invoice and activate your subscription once we receive payment.'}</p>
      {expired && !held && <Link href="/billing">View invoices</Link>}
    </> : <form action={subscribe}>
      <OwnerSubscriptionOptions offers={plans} held={held} expired={expired} billingEmail={billingEmail}/>
    </form>}
    {expired?<><h2>Your saved assets</h2><div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>Register</th><th>Asset</th><th>Serial</th><th>Year</th><th>Value</th></tr></thead><tbody>{assets.map((a,i)=><tr key={i}><td>{a.register}</td><td>{a.asset}</td><td>{a.serial}</td><td>{a.year}</td><td>{money(Math.round(a.valueExVat*100))}</td></tr>)}</tbody></table></div><a href="/account/owner-trial/export">Download register records</a></>:<a href="/asset-register">Open asset register</a>}
  </section></main></>;
}
