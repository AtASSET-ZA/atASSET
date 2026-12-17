import assert from 'node:assert/strict';
import test from 'node:test';
import load from './helpers/load-ts.cjs';

const {ownerSummaryDestination,availableOwnerTopic}=load('lib/owner-view-destinations.ts');
const {targetRow}=load('lib/summary-target.ts');

test('an authorised owner summary retains the exact asset id after sorting and de-duplicating the selection', async ()=>{
  const first='10000000-0000-0000-0000-000000000001',second='10000000-0000-0000-0000-000000000002';
  const {POST}=load('app/api/asset-register/audience-report/route.ts',{
    'next/server':{NextResponse:Response},
    '../../../../lib/trusted-request-origin':{isTrustedRequestOrigin:()=>true},
    '../../../../lib/auth-session':{getServerSession:async()=>({user:{id:'owner'}})},
    '../../../../lib/asset-register-account-access':{getAssetRegisterAccountAccess:async()=>({})},
    '../../../../lib/register-paperwork':{audiences:['Insurer']},
    '../../../../lib/register-audience-export':{},
    '../../../../lib/register-audience-data':{
      buildAudienceReport:async(owner,ids)=>{
        assert.equal(owner,'owner');
        assert.deepEqual(ids,[first,second]);
        return {summary:[
          {Metric:'Assets',Result:2},
          targetRow({Asset:'Tractor'},{index:1,field:'Policy',metric:'Missing policy number'}),
          targetRow({Asset:'Tractor'},{index:0,field:'Renewal'}),
          targetRow({Asset:'Missing'},{index:2}),
        ]};
      },
    },
  });
  const result=await POST({nextUrl:{origin:'https://example.test'},headers:new Headers(),json:async()=>({
    ids:[first,first,second],date:'2026-12-17',audience:'Insurer',
  })});
  assert.equal(result.status,200);
  const {summary,targets}=await result.json();
  assert.deepEqual(targets,[null,{assetId:second,field:'Policy',metric:'Missing policy number'},{assetId:first,field:'Renewal'},null]);
  assert.deepEqual(summary[1],{Asset:'Tractor'});
});

test('owner summary actions use the correct paperwork question or live prerequisite',()=>{
  for(const [audience,label,topic,field] of [
    ['Insurer','Policy','Policy details','insurancePolicyNumber'],
    ['Insurer','Renewal','Policy details','insuranceRenewalDate'],
    ['Insurer','Claims history','Claims history','claims'],
    ['Insurer','How is it listed?','Policy schedule','listing'],
    ['Financier','Status','Finance status','financeStatus'],
    ['Financier','Next payment due','Agreement details','agreementPayments'],
    ['Financier','Facility balance','Agreement terms','financeCurrentOutstandingExVat'],
    ['Financier','Balance as at','Agreement terms','balanceDate'],
    ['Financier','Security release date','Security','released'],
    ['Accountant','Acquisition date','Acquisition details','acquisitionDate'],
    ['Accountant','Carrying amount','Value in your accounts','carrying'],
    ['Accountant','Disposal date','Disposal details','disposalDate'],
    ['Licence renewal partner','Expiry','Licence details','licenseRenewalDate'],
  ]) {
    const result=ownerSummaryDestination(audience,label);
    assert.equal(result?.topic,topic,label);
    assert.equal(result?.field,field,label);
  }
  assert.equal(ownerSummaryDestination('Insurer','Balance as at'),undefined);
  assert.equal(ownerSummaryDestination('Financier','Settlement quote expiry'),undefined);
  assert.equal(availableOwnerTopic(ownerSummaryDestination('Insurer','Policy'),['Insurance status']),'Insurance status');
});
