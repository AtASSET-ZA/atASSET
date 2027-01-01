import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
const require=createRequire(import.meta.url);
function load(file,deps){const code=ts.transpileModule(readFileSync(new URL('../'+file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;const module={exports:{}};Function('require','module','exports',code)(id=>id in deps?deps[id]:require(id),module,module.exports);return module.exports;}
const {NextRequest}=require('next/server');
class BillingError extends Error {}
test('Admin API rejects non-admin sessions, cross-origin writes and malformed requests before mutation',async()=>{
 let allowed=false,writes=0;
 const route=load('app/api/admin/billing/route.ts',{
  '../../../../lib/billing-delete':{hardDeleteBillingInvoice:async()=>{writes++;}},
  '../../../../lib/billing-suspension':{suspendBillingAccount:async()=>{writes++;}},
  '../../../../lib/admin-api-access':{requireAdminApiAccess:async()=>allowed?{ok:true,actor:{userId:'admin'}}:{ok:false,response:Response.json({error:'Forbidden'},{status:403})}},
  '../../../../lib/trusted-request-origin':load('lib/trusted-request-origin.ts',{}),
  '../../../../lib/billing':{BillingError,createBillingDraft:async()=>{writes++;return 'draft';},saveBillingAgreement:async()=>{writes++;},pauseBillingAgreement:async()=>{writes++;}},
 });
 const request=(origin,body='{"action":"create_draft"}')=>new NextRequest('https://aim4price.com/api/admin/billing',{method:'POST',headers:{origin,'Content-Type':'application/json'},body});
 for(const action of ['create_draft','save_agreement','pause_agreement','suspend_account','hard_delete'])assert.equal((await route.POST(request('https://aim4price.com',JSON.stringify({action})))).status,403);
 assert.equal((await route.GET(new NextRequest('https://aim4price.com/api/admin/billing'))).status,403);
 allowed=true;
 assert.equal((await route.POST(request('https://untrusted.test'))).status,403);
 assert.equal((await route.POST(request('null'))).status,403);
 assert.equal((await route.POST(request('https://aim4price.com','{'))).status,400);
 assert.equal(writes,0);
 assert.equal((await route.POST(request('https://aim4price.com'))).status,200);assert.equal(writes,1);
 for(const action of ['save_agreement','pause_agreement','suspend_account','hard_delete']){assert.equal((await route.POST(request('https://untrusted.test',JSON.stringify({action})))).status,403);assert.equal((await route.POST(request('https://aim4price.com',JSON.stringify({action})))).status,200);}
 assert.equal(writes,5);
});
test('Invoice downloads require a real session and enforce owner access before rendering',async()=>{
 let session=null,renders=0,lookup=0;
 const route=load('app/api/billing/invoices/[id]/route.ts',{
  '../../../../../lib/auth-session':{getAnyServerSession:async()=>session},
  '../../../../../lib/account-constants':{isAim4priceAdminEmail:email=>email==='admin@example.test'},
  '../../../../../lib/billing':{BillingError,mapInvoice:x=>x,getBillingInvoice:async(id,userId,admin)=>{lookup++;if(!admin&&userId!=='owner')throw new BillingError();return {id,number:'A4P-test',status:'issued'};}},
  '../../../../../lib/billing-report':{buildBillingInvoiceHtml:async()=>'<html></html>'},
  '../../../../../lib/report-pdf':{renderReportHtmlToPdf:async()=>Buffer.from('%PDF-draft')},
  '../../../../../lib/billing-mail':{billingPdf:async()=>{renders++;return Buffer.from('%PDF-fixture');}},
 });
 const request=new NextRequest('https://aim4price.com/api/billing/invoices/test?format=pdf'),params={params:{id:'test'}};
 assert.equal((await route.GET(request,params)).status,401);assert.equal(lookup,0);
 session={user:{id:'another',email:'other@example.test'}};
 assert.equal((await route.GET(request,params)).status,404);assert.equal(renders,0);
 session={user:{id:'owner',email:'owner@example.test'}};
 const response=await route.GET(request,params);assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'private, no-store');assert.equal(response.headers.get('Content-Type'),'application/pdf');assert.equal(renders,1);
});
test('Signup uses the server quote and rejects a changed price before creating the account',async()=>{
 let calls=0,context;const trustedQuote={plan:{amountCents:50000}};
 const route=load('app/api/auth/[...all]/route.ts',{
    '../../../../lib/legal-version': { LEGAL_VERSION: '2027-01-01' },
    '../../../../lib/signup-contact': load('lib/signup-contact.ts', {}),
    '../../../../lib/account-type-options':load('lib/account-type-options.ts',{
      './business-service-options':load('lib/business-service-options.ts',{}),
      './retired-workspaces':{}, './middleman-account':{},
    }),
  '../../../../lib/middleman-account':load('lib/middleman-account.ts',{}),
    '../../../../lib/retired-workspaces':load('lib/retired-workspaces.ts',{}),
  '../../../../lib/billing':{BillingError,validateSignupBilling:async input=>{if(!input.billingAccepted)throw new BillingError('Accept current price');return trustedQuote;}},
  'better-auth/next-js':{toNextJsHandler:()=>({GET:()=>{},POST:async()=>{calls++;return Response.json({ok:true});}})},
  '../../../../lib/auth':{auth:{}},
  '../../../../lib/signup-workspace-context':{withSignupWorkspaceInput:async(input,fn)=>{context=input;return fn();}},
 });
 const req=input=>new Request('https://aim4price.com/api/auth/sign-up/email',{method:'POST',body:JSON.stringify({legalVersion:'2027-01-01',acceptedTerms:true,...input})});
 for (const accountSubtype of [undefined,'','insurance-services']) {
   assert.equal((await route.POST(req({accountType:'owner',accountSubtype,signupPlan:'paid',billingAccepted:true}))).status,400);
 }
 assert.equal((await route.POST(req({billingAccepted:false}))).status,400);assert.equal(calls,0);
 assert.equal((await route.POST(req({billingAccepted:true,billingSignup:{plan:{amountCents:1}}}))).status,200);
 assert.deepEqual(context.billingSignup,trustedQuote);assert.equal(calls,1);
});
test('Business contact validation applies to both plans before signup, except for phone-free team invites', async()=>{
 const {default: loadTs}=await import('./helpers/load-ts.cjs');
 const {LEGAL_VERSION}=loadTs('lib/legal-version.ts');
 const {isSignupContactNumber}=loadTs('lib/signup-contact.ts');
 for(const valid of ['082 123 4567','+27 (82) 123-4567','0044 20 7123 4567','(212) 555-0113']){
   assert.equal(isSignupContactNumber(valid),true,valid);
 }
 let writes=0;
 const {POST}=loadTs('app/api/auth/[...all]/route.ts',{
   '../../../../lib/auth':{},
   '../../../../lib/billing':{BillingError,signupTerms:async()=>({version:1}),validateSignupBilling:async()=>({plan:{key:'business-standard-monthly'}})},
   'better-auth/next-js':{toNextJsHandler:()=>({POST:async()=>{writes++;return Response.json({ok:true});}})},
 });
 const signup=fields=>POST(new Request('https://example.test/api/auth/sign-up/email',{
   method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({accountType:'business',accountSubtype:'contributor',businessName:'Sample Workshop',
     termsVersion:1,acceptedTerms:true,legalVersion:LEGAL_VERSION,...fields}),
 }));
 for(const signupPlan of ['free','paid']){
   for(const phone of [null,[],1234567890,'abc','0000000000','082','+27-AB-456','9876543210123456']){
     const result=await signup({signupPlan,phone});
     assert.equal(result.status,400);
     assert.match((await result.json()).message,/valid contact number/);
   }
 }
 assert.equal(writes,0);
 assert.equal((await signup({signupPlan:'free',callbackURL:'/team',phone:''})).status,200);
 assert.equal((await signup({signupPlan:'paid',callbackURL:'/team',phone:''})).status,400);
 assert.equal((await signup({signupPlan:'free',phone:'082 123 4567'})).status,200);
 assert.equal((await signup({signupPlan:'paid',phone:'+27 82 123 4567'})).status,200);
 assert.equal(writes,3);
});
test('Business signup validates credentials and invoice consent only on the final step',async()=>{
 const source=readFileSync(new URL('../app/business/join/business-signup.tsx',import.meta.url),'utf8');
 const start=source.indexOf('async function submit('),end=source.indexOf('setBusy(true)',start);
 assert.ok(start>=0 && end>start,'Missing signup validation');
 // Exercise the actual submit guard up to the first write, without creating an account.
 const code=ts.transpileModule(source.slice(start,end)+'return "ready";}',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 const validate=Function('state','const {busy,blocked,created,team,details,industry,step,plan,paid,billingName,accepted,termsAccepted,setStep,goToAccount,setError,isEmailLogin,isSignupContactNumber,contactNumberError,phoneInput}=state;'+code+';return submit({preventDefault(){}});');
 const details={businessName:'Example',name:'Example Contact',phone:'0821234567',email:'',password:'',address:''};
 const state={...load('lib/signup-contact.ts',{}),phoneInput:{current:null},goToAccount:()=>{state.step=2;},step:1,industry:'accounting-services',details,plan:{key:'business-standard-monthly'},paid:true,billingName:'Example',
   setStep:step=>{state.step=step;},setError:message=>message,isEmailLogin:load('lib/team-access-policy.ts',{}).isEmailLogin};
 for(const phone of ['abc','0000000000','08312','+27 82 BAD 0123']){
   assert.equal(await validate({...state,details:{...details,phone}}),state.contactNumberError);
   assert.equal(state.step,1);
 }
 assert.equal(await validate(state),undefined);
 assert.equal(state.step,2);
 details.email='invalid';
 assert.equal(await validate(state),'Enter a valid email address.');
 details.email='example@example.test';
 details.password='short';
 assert.equal(await validate(state),'Use at least 8 characters for your password.');
 details.password='long-password';
 assert.equal(await validate(state),'Enter your billing address.');
 details.address='10 Main Road';
 state.termsAccepted=true;
 assert.equal(await validate(state),undefined,'Paid signup needs invoice consent');
 state.accepted=true;
 assert.equal(await validate(state),'ready');
 assert.equal(await validate({...state,termsAccepted:false}),undefined);
 assert.equal(await validate({...state,plan:undefined}),undefined,'Unavailable paid plans cannot be purchased');
 const free={...state,plan:undefined,paid:false,accepted:false,details:{...details,address:''}};
 assert.equal(await validate(free),'ready');
 assert.equal(await validate({...free,termsAccepted:false}),undefined,'Free accounts still require terms');
});

test('Account invoice list requires sign-in, excludes drafts and ignores caller-supplied account scope', async () => {
 let session = null;
 const calls = [];
 const route = load('app/api/billing/invoices/route.ts', {
  '../../../../lib/auth-session': { getAnyServerSession: async () => session },
  '../../../../lib/billing': {
    listBillingInvoices: async (...args) => { calls.push(args); return { invoices: [], total: 0 }; },
    isSignupInvoicePreparing: async userId => { assert.equal(userId, 'owner'); return true; },
  },
 });
 const request = query => new NextRequest(`https://aim4price.com/api/billing/invoices?${query}`);
 assert.equal((await route.GET(request(''))).status, 401);
 assert.equal(calls.length, 0);
 session = { user: { id: 'owner' } };
 for (const page of ['0', '-1', '1.5', 'NaN', '100001']) assert.equal((await route.GET(request(`page=${page}`))).status, 400);
 assert.equal(calls.length, 0);
 const response = await route.GET(request('page=2&userId=another&includeDrafts=true'));
 assert.equal(response.status, 200);
 assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
 assert.deepEqual(calls, [['owner', false, 2]]);
 assert.equal((await response.json()).preparing, true);
});

test('draft PDF is admin-only, rendered fresh and never uses the issued PDF cache',async()=>{
 let session={user:{id:'admin',email:'admin@example.test'}},fresh=0,cached=0;
 const route=load('app/api/billing/invoices/[id]/route.ts',{
  '../../../../../lib/auth-session':{getAnyServerSession:async()=>session},
  '../../../../../lib/account-constants':{isAim4priceAdminEmail:email=>email==='admin@example.test'},
  '../../../../../lib/billing':{BillingError,mapInvoice:x=>x,getBillingInvoice:async(id,userId,admin)=>{if(!admin)throw new BillingError();return {id,status:'draft',issuer:{},number:null};}},
  '../../../../../lib/billing-report':{buildBillingInvoiceHtml:async()=>'<html>DRAFT</html>'},
  '../../../../../lib/report-pdf':{renderReportHtmlToPdf:async html=>{assert.match(html,/DRAFT/);fresh++;return Buffer.from('%PDF-draft');}},
  '../../../../../lib/billing-mail':{billingPdf:async()=>{cached++;return Buffer.from('%PDF-cached');}},
 });
 const request=new NextRequest('https://aim4price.com/api/billing/invoices/test?format=pdf'),params={params:{id:'test'}};
 for(let i=0;i<2;i++){const response=await route.GET(request,params);assert.equal(response.headers.get('Content-Type'),'application/pdf');assert.match(response.headers.get('Content-Disposition'),/Draft-test.pdf/);assert.equal(await response.text(),'%PDF-draft');}
 assert.equal(fresh,2);assert.equal(cached,0);
 session={user:{id:'owner',email:'owner@example.test'}};assert.equal((await route.GET(request,params)).status,404);assert.equal(fresh,2);
});
