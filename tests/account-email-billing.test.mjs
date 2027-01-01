import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
function load(file,deps){const code=ts.transpileModule(readFileSync(new URL('../'+file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;const module={exports:{}};Function('require','module','exports',code)(id=>{if(!(id in deps))throw Error(id);return deps[id];},module,module.exports);return module.exports;}
test('billing preferences reject unauthenticated, cross-origin and malformed writes and use only the session owner',async()=>{
 let user=null;const writes=[];
 const route=load('app/api/account-profile/billing-preferences/route.ts',{
 '../../../../lib/auth-session':{getServerSession:async()=>user?{user}:null,isAdminSupportSession:()=>false},
 '../../../../lib/trusted-request-origin':load('lib/trusted-request-origin.ts',{}),
 '../../../../lib/billing-preferences':{getBillingEmailPreference:async()=>({businessEmail:"business@example.test"}),saveBillingEmailPreference:async(...args)=>writes.push(args)},
 });
 const req=(body,origin='https://www.aim4price.com')=>new Request('https://internal.railway.test/api/account-profile/billing-preferences',{method:'PUT',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
 assert.equal((await route.PUT(req({useBusinessEmail:false}))).status,401);
 user={id:'signed-in-owner'};
 assert.equal((await route.PUT(req({useBusinessEmail:false},'https://attacker.test'))).status,403);
 assert.equal((await route.PUT(req({useBusinessEmail:'false'}))).status,400);
 assert.equal((await route.PUT(req({useBusinessEmail:false,userId:'victim'}))).status,200);
 assert.deepEqual(writes,[['signed-in-owner',false]]);
});
test('email changes require the exact phrase before reaching the authentication handler',async()=>{
 let forwarded=0;
 const route=load('app/api/auth/[...all]/route.ts',{
    '../../../../lib/legal-version': { LEGAL_VERSION: '2027-01-01' },
    '../../../../lib/signup-contact': load('lib/signup-contact.ts', {}),
    '../../../../lib/account-type-options': {},
 '../../../../lib/middleman-account':load('lib/middleman-account.ts',{}),
 '../../../../lib/retired-workspaces':{},'../../../../lib/billing':{},'../../../../lib/auth':{auth:{}},'../../../../lib/signup-workspace-context':{},
 'better-auth/next-js':{toNextJsHandler:()=>({GET:()=>{},POST:async()=>{forwarded++;return Response.json({status:true});}})},
 });
 const req=confirmation=>new Request('https://www.aim4price.com/api/auth/change-email',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({newEmail:'new@example.test',confirmation})});
 for(const phrase of [undefined,'','change email','CHANGE EMAIL '])assert.equal((await route.POST(req(phrase))).status,400);
 assert.equal(forwarded,0);assert.equal((await route.POST(req('CHANGE EMAIL'))).status,200);assert.equal(forwarded,1);
 const auth=readFileSync(new URL('../lib/auth.ts',import.meta.url),'utf8');
 assert.match(auth,/updateEmailWithoutVerification:\s*false/);
 assert.match(auth,/sendChangeEmailConfirmation/);
});

test('business details and invoice destination commit together or roll back together', async () => {
  const calls = [];
  let fail = false;
  const client = {
    async query(sql, values) {
      if (sql.startsWith('insert into aim4price_billing_preferences')) {
        calls.push(values);
        if (fail) throw new Error('Billing failed');
      } else calls.push(sql);
    },
    release() { calls.push('release'); },
  };
  const billing = load('lib/billing-preferences.ts', {
    './db': { getDb: () => ({ query: async () => {}, connect: async () => client }) },
  });
  const save = async db => {
    assert.equal(db, client);
    await db.query('profile');
    return 'saved';
  };
  assert.equal(await billing.saveProfileWithBilling('user', true, save), 'saved');
  assert.deepEqual(calls, ['BEGIN', 'profile', ['user', true], 'COMMIT', 'release']);
  calls.length = 0;
  fail = true;
  await assert.rejects(billing.saveProfileWithBilling('user', false, save), /Billing failed/);
  assert.deepEqual(calls, ['BEGIN', 'profile', ['user', false], 'ROLLBACK', 'release']);
});

test('business billing requires a destination while sign-in billing accepts an empty business email', () => {
  const { validBillingChoice } = load('lib/billing-preferences.ts', { './db': {} });
  assert.equal(validBillingChoice(true, 'billing@example.test'), true);
  assert.equal(validBillingChoice(true, '  '), false);
  assert.equal(validBillingChoice(true, 'invalid'), false);
  assert.equal(validBillingChoice('false', 'billing@example.test'), false);
  assert.equal(validBillingChoice(false, ''), true);
});

test('support previews the effective owner billing preference without write access', async () => {
  const reads = [];
  const route = load('app/api/account-profile/billing-preferences/route.ts', {
    '../../../../lib/auth-session': {
      getServerSession: async () => ({ user: { id: 'owner' }, adminSupport: { adminUserId: 'admin' } }),
      isAdminSupportSession: session => Boolean(session.adminSupport),
    },
    '../../../../lib/trusted-request-origin': load('lib/trusted-request-origin.ts', {}),
    '../../../../lib/billing-preferences': {
      getBillingEmailPreference: async id => { reads.push(id); return { useBusinessEmail: true }; },
      saveBillingEmailPreference: () => assert.fail('Support cannot write billing preferences'),
    },
  });
  const result = await route.GET();
  assert.deepEqual(await result.json(), { userId: 'owner', useBusinessEmail: true, readOnly: true });
  assert.match(result.headers.get('cache-control'), /no-store/);
  const response = await route.PUT(new Request('https://www.atasset.co.za/api/account-profile/billing-preferences', {
    method: 'PUT', headers: { origin: 'https://www.atasset.co.za' }, body: JSON.stringify({ useBusinessEmail: false }),
  }));
  assert.equal(response.status, 403);
  assert.deepEqual(reads, ['owner']);
});
