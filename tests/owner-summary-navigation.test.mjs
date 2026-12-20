import assert from 'node:assert/strict';
import test from 'node:test';
import load from './helpers/load-ts.cjs';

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
