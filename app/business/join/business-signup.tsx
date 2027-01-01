'use client';
import { LEGAL_VERSION } from '../../../lib/legal-version';
import { signupDiscovery } from '../../../lib/discovery-client';
import { introducedByFields, introducedByOptions, type SignupIntroducedByOption } from '../../../lib/signup-introducer-options';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import SignupVerification from '../../../components/SignupVerification';
import SignupFlow from '../../../components/SignupFlow';
import styles from '../../../components/SignupFlow.module.css';
import auth from '../../auth/page.module.css';

export default function BusinessSignup({returnTo,initialEmail='',sender}:{sender?:string|null;returnTo:string|null;initialEmail?:string}) {
 const [source,setSource]=useState<SignupIntroducedByOption>(sender?'sender':'direct');
 const [sent,setSent]=useState(false);
 const [showPassword,setShowPassword]=useState(false);
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[createdEmail,setCreatedEmail]=useState('');
 const destination=returnTo||'/business';
 const joiningTeam=returnTo==='/team';
 const joiningParts=Boolean(returnTo?.startsWith('/parts'));
 async function verify(email:string) {
  const response=await fetch('/api/auth/send-verification-email',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,callbackURL:destination})});
  if(!response.ok)throw Error('Your account is ready, but the verification email could not be sent. Please try again.');
  setSent(true);
  setNotice('Check your inbox and verify your email to continue.');
 }
 async function submit(event:FormEvent<HTMLFormElement>) {
  event.preventDefault();if(busy)return;
  const form=new FormData(event.currentTarget),email=String(form.get('email')||'').trim();
  const manualName=String(form.get('introducedByName')||'').trim();
  if(source==='other' && !manualName){setNotice('Enter the person or source who introduced you.');return;}
  setBusy(true);setNotice('');
  try {
   const response=await fetch('/api/auth/sign-up/email',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({discovery:signupDiscovery(),name:String(form.get('name')||'').trim(),businessName:String(form.get('businessName')||(joiningTeam?form.get('name'):'')||'').trim(),email,password:form.get('password'),legalVersion: LEGAL_VERSION, acceptedTerms:form.get('terms')==='on',accountType:'business',accountSubtype:'contributor',...introducedByFields(source,manualName,sender),accountAccess:'free',callbackURL:destination})});
   const data=await response.json().catch(()=>null);
   if(!response.ok)throw Error(data?.message||'Unable to create your account. If you already have one, sign in instead.');
   setCreatedEmail(email);await verify(email);
  }catch(error){setNotice(error instanceof Error?error.message:'Please try again.');}finally{setBusy(false);}
 }
 return <SignupFlow title={createdEmail?'Check your email':joiningTeam?'Join your team':'Create your Business account'} description={createdEmail?'':joiningTeam?'Join your team with your own free login. Use the email address your business owner invited.':joiningParts?'View shared parts and use the permissions the owner has allowed with a free account.':'Create a free Business account to respond to shared assets.'} returnTo={returnTo}>
  {createdEmail?<SignupVerification email={createdEmail} sent={sent} busy={busy} destination={destination} message={notice}
    resend={async()=>{setBusy(true);setNotice('');try{await verify(createdEmail);}catch(error){setNotice((error as Error).message);}finally{setBusy(false);}}}/>:<form data-invite-signup="" className={`${auth.form} ${auth.signupForm}`} onSubmit={submit}>
   <label className={auth.field}><span className={auth.label}>Full name</span><input placeholder="Enter your full name" className={auth.input} name="name" autoComplete="name" required maxLength={150}/></label>
   <label className={auth.field}><span className={auth.label}>{joiningTeam?'Business you work for (optional)':'Business name'}</span><input className={auth.input} name="businessName" autoComplete="organization" required={!joiningTeam} maxLength={200}/></label>
   <label className={auth.field}><span className={auth.label}>Email address</span><input className={auth.input} name="email" type="email" autoComplete="username" required maxLength={254} defaultValue={initialEmail}/></label>
   <div className={auth.field}>
    <label className={auth.label} htmlFor="free-account-password">Password</label>
    <div className={auth.passwordWrap}>
     <input id="free-account-password" className={`${auth.input} ${auth.passwordInput}`} name="password" type={showPassword?'text':'password'} autoComplete="new-password" required minLength={8} maxLength={128}/>
     <button type="button" className={auth.passwordToggle} aria-label={showPassword?'Hide password':'Show password'} onClick={()=>setShowPassword(value=>!value)}>{showPassword?'Hide':'Show'}</button>
    </div>
   </div>
   <fieldset className={auth.introducerChoices}>
     <legend className={auth.label}>How did you hear about atASSET?</legend>
     {introducedByOptions(sender).map(option=><label key={option.value}><input type="radio" name="introducedByOption" value={option.value} checked={source===option.value} onChange={()=>setSource(option.value)}/>{option.label}</label>)}
   </fieldset>
   {source==='other' && <label className={auth.field}><span className={auth.label}>Who referred you?</span><input className={auth.input} name="introducedByName" maxLength={120} required /></label>}
   <label className={auth.checkboxRow}><input className={auth.checkbox} name="terms" type="checkbox" required/><span>I agree to the <Link href="/terms-of-service" target="_blank">Terms of Service</Link> and acknowledge the <Link href="/privacy-policy" target="_blank">Privacy Policy</Link>.</span></label>
   <button type="submit" className={auth.primaryButton} disabled={busy}>{busy?'Creating account…':'Create my account'}</button>
   <p className={styles.muted}>Already registered? <Link href={`/auth${returnTo?'?returnTo='+encodeURIComponent(returnTo):''}#login`}>Sign in</Link>.</p>
  </form>}
  {!createdEmail&&notice&&<p role="status" className={styles.notice}>{notice}</p>}
 </SignupFlow>;
}
