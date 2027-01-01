/* Local UI fixtures and intercepted APIs. No real email, signup or production data. */
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {randomBytes}=require('node:crypto');
const puppeteer=require('puppeteer-core');
const root=path.resolve(__dirname,'..'),fixture=path.join(root,'app/business/phase1-validation');
const output=path.join(root,'.next/free-business-validation');
const origin='http://localhost:3034';
const enquiry='/asset-share/'+'a'.repeat(43);
const estimate='business-standard-annual.assisted.5.host-2';
const editedEstimate='business-standard-annual.assisted.5.host-3';
const portrait={width:390,height:844,isMobile:true,hasTouch:true};
const landscape={...portrait,width:844,height:390,isLandscape:true};
const pricing={
 plans:['monthly','annual'].map(interval=>({key:'business-standard-'+interval,interval,accountType:'business',
    enabled:true,amountCents:interval==='annual'?199900:19900,version:15,dueDays:7})),
 terms:{version:7,monthly_credits:500,trial_days:30},billingHeld:true
};

async function checkLayout(page,label){
 const layout=await page.evaluate(()=>{
  const canvas=document.querySelector('[data-website-canvas]');
  const left=document.querySelector('#business-heading').parentElement;
  const right=document.querySelector('[data-business-signup-summary]');
  const a=left.getBoundingClientRect(),b=right.getBoundingClientRect();
  return {canvas:canvas.style.width,columns:a.width>0 && b.width>0 && a.right<=b.left+1,
   fits:a.left>=-1 && b.right<=innerWidth+1 && document.documentElement.scrollWidth<=innerWidth+1 &&
    [left,right].every(node=>node.scrollWidth<=node.clientWidth+1)};
 });
 assert.deepEqual(layout,{canvas:'1440px',columns:true,fits:true},label);
 await page.screenshot({path:path.join(output,label+'.png'),fullPage:true});
}

async function rotate(page,to){
 await page.setViewport(to);
 const orientation=to.isLandscape?'landscape':'portrait';
 await page.waitForSelector('[data-phone-orientation="'+orientation+'"]');
 await page.waitForSelector('[data-mobile-landscape-entry]',{hidden:true});
}

async function checkKeyboard(page,field){
 // Simulate the viewport losing height while the mobile keyboard covers the bottom of the screen.
 await page.waitForSelector('html[data-phone-editing]');
 const width=await page.$eval(field,e=>e.getBoundingClientRect().width);
 await page.setViewport({...landscape,height:180});
 await page.waitForFunction((selector,width)=>{
  const field=document.querySelector(selector),r=field.getBoundingClientRect();
  return visualViewport.height<=181 && field===document.activeElement && Math.abs(width-r.width)<1 &&
   r.top>=visualViewport.offsetTop-1 && r.bottom<=visualViewport.offsetTop+visualViewport.height+1;
 },{},field,width);
 await page.setViewport(landscape);
 await page.$eval(field,e=>e.blur());
 await page.waitForSelector('html[data-phone-editing]',{hidden:true});
}

async function checkPhoneHistory(page,paid,industry){
 if(paid){
  await page.tap('[data-business-signup-summary] button[aria-haspopup=dialog]');
  await page.waitForSelector('[data-signup-edit=package]',{visible:true});
  await page.select('select[aria-label="Client hosting"]','3');
  await page.tap('[data-signup-edit=package] button[type=submit]');
  await page.waitForSelector('[data-signup-edit=package]',{hidden:true});
  assert.equal(new URL(page.url()).searchParams.get('estimate'),editedEstimate);
 }
 // A browser gesture must work even when the user never taps the in-page Back button.
 await page.goBack();
 await page.waitForSelector('input[name=businessName]',{visible:true});
 const value=name=>page.$eval('input[name="'+name+'"]',e=>e.value);
 assert.equal(await value('businessName'),'Example Workshop');
 assert.equal(await value('name'),'Example User');
 assert.equal(await value('phone'),'0123456789');
 assert.equal(await value('accountSubtype'),industry);
 if(paid)assert.match(await page.$eval('[aria-label="Back to my package"]',e=>e.href),/annual\.assisted\.5\.host-3/);
 await rotate(page,portrait);
 await page.goForward();
 await page.waitForSelector('input[name=email]',{visible:true});
 assert.equal(await value('email'),'Example@Test.invalid');
 if(paid){
  assert.equal(await value('billingAddress'),'1 Example Road');
  assert.equal(new URL(page.url()).searchParams.get('estimate'),editedEstimate);
  assert.match(await page.$eval('[data-business-signup-summary]',e=>e.innerText),/101–300 assets/);
 }
 assert.equal(await page.$('[data-mobile-landscape-entry]'),null);
 assert.doesNotMatch(await page.evaluate(()=>location.href+JSON.stringify(history.state)),
  /Example|0123456789|local-fixture-password/i,'Form data must stay out of URL and browser history state');
}

async function checkAccess(page,requests){
 const open=mode=>page.evaluate(mode=>document.querySelector('nav[data-ready] button[value="'+mode+'"]').click(),mode);
 await open('request-access');
 await page.waitForFunction(()=>document.body.innerText.includes('Request access from the sender'));
 await page.evaluate(()=>[...document.querySelectorAll('button')].find(e=>e.textContent==='Request access').click());
 await page.waitForFunction(()=>document.body.innerText.includes('Access requested.'));
 assert.ok(requests.some(r=>r.path===enquiry.replace('/asset-share/','/api/asset-share-links/')+'/access'));
 await open('reset');
 await page.waitForSelector('input[autocomplete="new-password"]');
 const resetLinks=await page.$$eval('a',els=>els.map(e=>e.getAttribute('href')));
 assert.ok(resetLinks.includes('/auth?returnTo='+encodeURIComponent(enquiry)+'#login'));
 assert.ok(resetLinks.includes('/auth?returnTo='+encodeURIComponent(enquiry)+'#forgot'));
}

async function mockAPIs(page,requests=[]){
 const user={id:'fixture-user',email:'example@test.invalid',emailVerified:false};
 let created=false;
 await page.setRequestInterception(true);
 page.on('request',r=>{
  const url=new URL(r.url()),route=url.pathname;
  if(url.origin!==origin)return r.abort();
  if(route===enquiry||route==='/pending-payment')return r.respond({status:200,contentType:'text/html',body:'<h1>Fixture destination</h1>'});
  if(!route.startsWith('/api/'))return r.continue();
  requests.push({path:route,body:r.postData()});
  let data={ok:true,signedIn:false};
  if(route==='/api/billing/plans')data=pricing;
  if(route==='/api/auth/sign-up/email'){created=true;data={user};}
  if(route==='/api/auth/get-session')data=created?{user}:null;
  return r.respond({status:200,contentType:'application/json',body:JSON.stringify(data)});
 });
 return user;
}

async function checkAuthEntry(browser){
 for(const route of ['/business/join','/auth?accountType=business&offer=free','/auth?accountType=business&offer=free#login']){
  const page=await browser.newPage();
  await mockAPIs(page);
  await page.setViewport(portrait);
  await page.goto(origin+route,{waitUntil:'networkidle2',timeout:120000});
  if(route.endsWith('#login')){
   await page.waitForSelector('input[autocomplete=current-password]');
   assert.equal(await page.$('[data-mobile-landscape-entry]'),null,'Login stays quiet');
   await page.tap('[aria-label="Authentication mode"] button[aria-pressed=false]');
  }
  await page.waitForSelector('[data-mobile-landscape-entry]');
  await page.waitForSelector('[data-business-signup-form]');
  assert.ok(await page.$('[data-website-canvas][inert]'));
  await page.close();
 }
}

async function checkSignup(browser,mobile,paid){
 const page=await browser.newPage(),requests=[],errors=[];
 const label=(paid?'paid':'free')+(mobile?'-mobile':'-desktop');
 const activate=selector=>mobile?page.tap(selector):page.click(selector);
 page.on('pageerror',e=>errors.push(e.message));
 const user=await mockAPIs(page,requests);
 try{
  await page.setViewport(mobile?portrait:{width:1440,height:1000});
  const search=paid?'accountType=business&offer=business-standard-annual&estimate='+estimate+'#signup':'returnTo='+encodeURIComponent(enquiry);
  await page.goto(origin+(paid?'/auth?':'/business/phase1-validation?')+search,{waitUntil:'networkidle2',timeout:120000});
  await page.waitForSelector('[data-business-signup-form] button[type=submit]:enabled');
  await page.waitForSelector('[data-business-signup-summary] h2');
  if(mobile){
   await page.waitForSelector('[data-mobile-landscape-entry]');
   assert.ok(await page.$('[data-website-canvas][inert]'),'Turn-phone prompt blocks interaction');
   await page.screenshot({path:path.join(output,label+'-prompt.png')});
   if(paid){
    await activate('[data-mobile-landscape-entry] button:last-child');
    await page.waitForSelector('[data-mobile-landscape-entry]',{hidden:true});
    await checkLayout(page,label+'-portrait');
   }
   await rotate(page,landscape);
  }
  assert.equal(await page.$eval('#business-heading',e=>e.textContent),'Your business');
  assert.equal(await page.$eval('[data-business-signup-summary] h2',e=>e.textContent),paid?'Paid Business':'Free Business');
  assert.match(await page.$eval('[data-business-signup-summary]',e=>e.innerText),paid?/R1\s999 \/ year/:/500 action credits per month/);
  assert.equal(await page.$('input[name=password]'),null);
  await checkLayout(page,label+'-business');

  await page.type('input[name=businessName]','Example Workshop');
  await activate('#accountSubtype-dropdown-button');
  const option='#accountSubtype-dropdown-listbox [role=option]';
  await page.waitForSelector(option,{visible:true});
  await activate(option);
  await page.waitForFunction(()=>document.querySelector('input[name=accountSubtype]').value);
  const industry=await page.$eval('input[name=accountSubtype]',e=>e.value);
  await page.type('input[name=name]','Example User');
  await page.type('input[name=phone]','0123456789');
  const submit='[data-business-signup-form] button[type=submit]';
  await activate(submit);
  await page.waitForSelector('input[name=password]');
  assert.equal(await page.$eval('#business-heading',e=>e.textContent),'Create your account');
  assert.equal(await page.$eval('input[name=password]',e=>e.autocomplete),'new-password');
  assert.equal(await page.$eval('input[name=email]',e=>e.autocomplete),'username');
  assert.equal(Boolean(await page.$('input[name=billingAddress]')),paid);
  await checkLayout(page,label+'-account');

  await page.type('input[name=email]','Example@Test.invalid');
  await page.type('input[name=password]','local-fixture-password');
  if(paid)await page.type('input[name=billingAddress]','1 Example Road');
  if(mobile)await checkKeyboard(page,paid?'input[name=billingAddress]':'input[name=password]');
  if(paid)await activate('input[name=billingAccepted]');
  await activate('input[name=terms]');
  if(mobile){
   await checkPhoneHistory(page,paid,industry);
   assert.ok(!requests.some(r=>r.path==='/api/auth/sign-up/email'),'History must not submit the form');
   await checkLayout(page,label+'-rotated');
   await rotate(page,landscape);
   assert.equal(await page.$eval('input[name=email]',e=>e.value),'Example@Test.invalid');
   assert.equal(await page.$eval('input[name=password]',e=>e.value),'local-fixture-password');
   assert.ok(await page.$('input[name=terms]:checked'));
   if(paid)assert.ok(await page.$('input[name=billingAccepted]:checked'));
  }
  await activate(submit);
  if(!paid){
   await page.waitForFunction(()=>document.querySelector('#business-heading')?.textContent==='Check your email');
   await page.waitForSelector('button[aria-label="Resend verification email"]:enabled');
   await checkLayout(page,label+'-verify');
   if(mobile){
    await activate('button[aria-label="Resend verification email"]');
    await page.waitForFunction(()=>document.body.innerText.includes('A new verification link has been sent.'));
    user.emailVerified=true;
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
   }else await checkAccess(page,requests);
  }
  const destination=paid?'/pending-payment':enquiry;
  if(mobile||paid){
   await page.waitForFunction(()=>document.querySelector('h1')?.textContent==='Fixture destination');
   assert.equal(page.url(),origin+destination);
  }
  const posts=route=>requests.filter(r=>r.path==='/api/auth/'+route).map(r=>JSON.parse(r.body));
  const signups=posts('sign-up/email');
  assert.equal(signups.length,1);
  const signup=signups[0];
  assert.equal(signup.accountType,'business');
  assert.equal(signup.accountSubtype,industry);
  assert.equal(signup.accountAccess,paid?'desktop':'free');
  assert.equal(signup.email,user.email);
  assert.equal(signup.phone,'0123456789');
  assert.equal(signup.callbackURL,destination);
  assert.equal(signup.acceptedTerms,true);
  assert.equal(signup.termsVersion,pricing.terms.version);
  assert.equal(signup.billingAccepted,paid?true:undefined);
  assert.equal(signup.businessEstimate,paid?(mobile?editedEstimate:estimate):undefined);
  assert.equal(signup.billingAddress,paid?'1 Example Road':undefined);
  assert.deepEqual(posts('send-verification-email'),Array(!paid&&mobile?2:1).fill({email:user.email,callbackURL:destination}));
  assert.deepEqual(errors,[]);
  console.log('PASS '+label);
 }catch(error){
  console.error(label,errors,await page.evaluate(()=>document.body.innerText.slice(-800)));
  await page.screenshot({path:path.join(output,label+'-failed.png')});
  throw error;
 }finally{await page.close();}
}

async function main(){
 let server,browser;
 await fs.mkdir(fixture);
 try{
  await fs.writeFile(path.join(fixture,'page.tsx'),`'use client';
import {useState} from 'react';
import Signup from '../join/business-signup';
import Gate from '../../../components/SharedEnquiryAccess';
import Reset from '../../reset-password/reset-password-client';
export default function Fixture(){
 const [mode,setMode]=useState('signup');
 return <><nav hidden data-ready={!!mode}>{['request-access','reset'].map(x=><button key={x} value={x} onClick={()=>setMode(x)}>{x}</button>)}</nav>
 {mode==='signup'?<Signup returnTo="${enquiry}"/>:mode==='reset'?<Reset token="fixture" error="" returnTo="${enquiry}"/>:mode==='request-access'?<Gate returnTo="${enquiry}" access="request-access"/>:null}</>
}
`);
  server=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','-H','127.0.0.1','-p','3034'],{cwd:root,detached:true,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',PGHOST:'127.0.0.1',PGPORT:'5432',PGUSER:'validation',PGPASSWORD:'local-only',PGDATABASE:'validation',BETTER_AUTH_SECRET:randomBytes(32).toString('hex')},stdio:['ignore','pipe','pipe']});
  server.stderr.pipe(process.stderr);
  await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('Next startup timeout')),60000);server.stdout.on('data',d=>{if(d.toString().includes('Ready')){clearTimeout(timeout);resolve();}});server.on('exit',code=>{clearTimeout(timeout);reject(Error('Next exited '+code));});});
  browser=await puppeteer.launch({executablePath:process.env.CANVAS_BROWSER_PATH||await require('@sparticuz/chromium').executablePath(),args:['--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage','--disable-gpu'],headless:true,pipe:true});
  await fs.mkdir(output,{recursive:true});
  for(const mobile of [false,true])for(const paid of [false,true])await checkSignup(browser,mobile,paid);
  await checkAuthEntry(browser);
  console.log('PASS signup, verification handover, access request, reset links, desktop, turn prompt, rotation, keyboard and browser history');
 }finally{if(server&&server.exitCode===null){await new Promise(resolve=>{server.once('exit',resolve);server.kill('SIGTERM');});}await fs.rm(fixture,{recursive:true,force:true});await fs.rm(path.join(root,'.next/types/app/business/phase1-validation'),{recursive:true,force:true});if(browser)await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
