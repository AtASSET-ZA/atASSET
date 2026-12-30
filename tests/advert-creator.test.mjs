import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import ts from 'typescript';
async function load(path, dependencies = {}) {
  const source = await fs.readFile(new URL(`../${path}`, import.meta.url), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  new Function('exports','module','require',js)(module.exports,module,(key) => { if (!(key in dependencies)) throw Error(key); return dependencies[key]; });
  return module.exports;
}
const details = { title:'Example machine',year:'2020',usage:'3000',usageUnit:'hours',condition:'good',askingPrice:'500000',vatLabel:'plus-vat',location:'',description:'',contactName:'Seller',phone:'0820000000',email:'',businessName:'Seller' };
const estimate = { id:'1',title:details.title,year:details.year,usage:details.usage,usageUnit:details.usageUnit,condition:details.condition,valueExVat:500000,createdAt:'2026-10-27T00:00:00Z' };
test('direct adverts validate without any estimate or asset register ID',async()=>{
 const {advertDetailsError}=await load('lib/advert-creator.ts');
 assert.equal(advertDetailsError(details),'');
 for (const askingPrice of ['','0','-1','NaN','Infinity']) assert.ok(advertDetailsError({...details,askingPrice}));
 assert.ok(advertDetailsError({...details,usage:'101',usageUnit:'percent'}));
 assert.ok(advertDetailsError({...details,phone:''}));
});
test('ratings only apply to matching positive estimates; pricing and style may change',async()=>{
 const {estimateMatchesAdvert}=await load('lib/advert-creator.ts');
 assert.equal(estimateMatchesAdvert(null,details),false);
 assert.equal(estimateMatchesAdvert(estimate,details),true);
 assert.equal(estimateMatchesAdvert(estimate,{...details,askingPrice:'450000',vatLabel:'vat-included'}),true);
 for(const key of ['title','year','usage','usageUnit','condition']) assert.equal(estimateMatchesAdvert(estimate,{...details,[key]:'changed'}),false);
 for(const valueExVat of [0,-1,NaN,Infinity]) assert.equal(estimateMatchesAdvert({...estimate,valueExVat},details),false);
});
test('estimate endpoint rejects unauthenticated and unauthorized access and scopes results to the seller',async()=>{
 let session=null,profile={accountType:'dealer',accountStatus:'active'},dealer=null,queries=[];
 const {GET}=await load('app/api/ad-studio/estimates/route.ts',{
  'next/server':{NextResponse:{json:(body,options={})=>({body,status:options.status??200})}},
  '../../../../lib/asset-register-db':{listAssetRegisterItems:async userId=>{assert.equal(userId,'seller-123');return [];}},
  '../../../../lib/realistic-selling-assessments':{withRealisticSellingAssessments:async assets=>assets},
  '../../../../lib/auth-session':{getServerSession:async()=>session},
  '../../../../lib/account-profile':{getAccountProfile:async()=>profile},
  '../../../../lib/dealer-app-session':{getDealerAppSession:async()=>dealer},
  '../../../../lib/dealer-app-access':{dealerRoleCan:role=>role==='manager'},
  '../../../../lib/db':{getDb:()=>({query:async(sql,params)=>{queries.push({sql,params});return {rows:[{id:1,brand_name:'Brand',model_name:'Model',year_model:2020,hours:3000,condition:'good',aim4price_value_ex_vat:'500000',created_at:'2026-10-27',valuation_payload:{input:{usage_mode:'percent',life_worked_percent:35}}}]};}})},
 });
 assert.equal((await GET()).status,401);assert.equal(queries.length,0);
 session={user:{id:'seller-123'}};profile.accountStatus='inactive';assert.equal((await GET()).status,403);
 profile.accountStatus='active';dealer={role:'blocked'};assert.equal((await GET()).status,403);assert.equal(queries.length,0);
 dealer={role:'manager'};const response=await GET();assert.equal(response.status,200);assert.deepEqual(queries[0].params,['seller-123']);assert.match(queries[0].sql,/where user_id = \$1/);
 assert.equal(response.body.estimates[0].usageUnit,'percent');assert.equal(response.body.estimates[0].usage,'35');assert.equal(response.body.estimates[0].valueExVat,500000);
});

test('wizard validates only the fields belonging to the current step', async () => {
 const {advertStepErrors}=await load('lib/advert-creator.ts');
 assert.deepEqual(advertStepErrors({...details,contactName:'',phone:'',email:'bad'},1),{});
 assert.deepEqual(advertStepErrors({...details,title:'',askingPrice:''},2,1),{});
 assert.deepEqual(Object.keys(advertStepErrors({...details,title:'',year:'1700',usage:'101',usageUnit:'percent',askingPrice:'0'},1)).sort(),['askingPrice','title','usage','year']);
 assert.deepEqual(Object.keys(advertStepErrors({...details,contactName:'',phone:'',email:'bad'},2,0)).sort(),['contactName','email','phone','photos']);
 assert.deepEqual(advertStepErrors(details,2,1),{});
});

test('asset imports preserve usage and listing price without exposing private fields or inventing ratings', async () => {
 const usage = await load('lib/asset-usage.ts');
 const {assetToAdvertSource} = await load('lib/advert-source.ts', {'./asset-usage': usage});
 const asset = {id:'asset-1',title:'Loader',yearModel:2020,condition:'good',hours:200,photos:['one','two','three','four','five'],
  specsJson:{usageMode:'percent'},lifeWorkedPercent:35,marketplacePriceExVat:250000,aim4priceValueExVat:null,value:400000,
  documents:['private'],financeBalance:123,updatedAtIso:'2026-10-29',marketplaceSellerName:'Seller'};
 const before=JSON.stringify(asset), result=assetToAdvertSource(asset);
 assert.equal(result.details.title,'2020 Loader');
 assert.equal(assetToAdvertSource({...asset,marketplaceTitle:'Custom title'}).details.title,'Custom title');
 assert.equal(result.details.usageUnit,'percent'); assert.equal(result.details.usage,'35');
 assert.equal(result.details.askingPrice,'250000'); assert.equal(result.estimate,null);
 assert.equal(result.photos.length,4); assert.equal(result.details.contactName,'Seller');
 assert.equal(JSON.stringify(asset),before); assert.ok(!JSON.stringify(result).includes('private'));
 const estimated=assetToAdvertSource({...asset,marketplacePriceExVat:null,aim4priceValueExVat:400000,realisticSellingAssessment:{priceExVat:300000,needsReview:true}});
 assert.equal(estimated.details.askingPrice,''); assert.equal(estimated.estimate.valueExVat,400000);
 assert.equal(estimated.estimate.sellingPriceNeedsReview,true);
});

test('asset import requires studio and inventory access and reads only the signed-in seller', async () => {
 let session=null, dealer=null, reads=0, middleman=false;
 const assetId='00000000-0000-4000-8000-000000000001';
 const registers=[
  {id:'main',isPrimary:true,businessName:'Shop',assetCount:1},
  {id:'branch',registerKind:'business',businessName:'Branch',assetCount:0},
  {id:'farm',businessName:'Farm',assetCount:1},
 ];
 const kinds=await load('lib/register-choice.ts');
 const {GET}=await load('app/api/ad-studio/assets/route.ts', {
  'next/server':{NextResponse:{json:(body,options={})=>({body,...options,status:options.status??200})}},
  '../../../../lib/auth-session':{getServerSession:async()=>session},
  '../../../../lib/account-profile':{getAccountProfile:async()=>({accountType:'dealer',accountStatus:'active'})},
  '../../../../lib/dealer-app-session':{getDealerAppSession:async()=>dealer},
  '../../../../lib/dealer-app-access':{dealerRoleCan:(role,permission)=>role==='manager'||permission==='ad_studio'},
  '../../../../lib/register-choice':kinds,
  '../../../../lib/middleman-account':{isMiddlemanAccountSubtype:()=>middleman},
  '../../../../lib/asset-registers':{listAssetRegisters:async id=>{assert.equal(id,'seller-1');return registers;}},
  '../../../../lib/asset-register-db':{
   listAssetRegisterItems:async id=>{assert.equal(id,'seller-1');reads++;return [{id:'asset-1'}];},
   listAssetRegisterItemsForRegisters:async(id,ids)=>{
    assert.equal(id,'seller-1');
    return ids.map(registerId=>({id:assetId,registerId,title:'Tractor',documents:['private'],photos:['private']}));
   },
   getAssetRegisterItemsByRefs:async(refs,active)=>{
    assert.deepEqual(refs,[{userId:'seller-1',assetId}]);assert.equal(active,true);
    return [{id:assetId,registerId:'farm'}];
   },
  },
  '../../../../lib/realistic-selling-assessments':{withRealisticSellingAssessments:async assets=>assets},
  '../../../../lib/advert-source':{assetToAdvertSource:asset=>({id:asset.id})},
 });
 assert.equal((await GET()).status,401); session={user:{id:'seller-1'}};dealer={role:'studio-only'};
 assert.equal((await GET()).status,403); assert.equal(reads,0);
 const read=query=>GET(new Request('https://test.invalid/api/ad-studio/assets?'+query));
 dealer={role:'manager'}; const response=await read('');assert.equal(response.status,200);assert.equal(reads,1);
 assert.deepEqual(response.body.assets,[{id:'asset-1'}]);assert.equal(response.headers['Cache-Control'],'private, no-store');
 const choices=await read('scope=registers');
 assert.deepEqual(choices.body.registers.map(r=>r.kind),['business','business','client']);
 const business=await read('scope=business');
 assert.deepEqual(business.body.choices.map(a=>a.registerId),['main','branch']);
 assert.ok(!JSON.stringify(business.body).includes('private'));
 assert.deepEqual((await read('scope=client&registerId=farm')).body.choices.map(a=>a.registerId),['farm']);
 assert.equal((await read('scope=client&registerId=other')).status,404);
 assert.equal((await read('scope=client&registerId=main')).status,404);
 assert.equal((await read('scope=business&registerId=main&assetId='+assetId)).status,404);
 assert.deepEqual((await read('scope=client&registerId=farm&assetId='+assetId)).body.asset,{id:assetId});
 middleman=true;
 assert.equal((await read('scope=registers')).status,403);
});

test('guidance follows required fields, signposts submit errors and only flags optional inputs after invalid submission', async () => {
 const {advertGuidance} = await load('lib/advert-creator.ts');
 const missing = {title:'title', askingPrice:'price'};
 assert.deepEqual(advertGuidance(missing,{}),{field:'title',colour:'orange',ready:false});
 assert.equal(advertGuidance(missing,missing).colour,'red');
 assert.equal(advertGuidance({askingPrice:'price'},missing).field,'askingPrice');
 for (const key of ['year','usage','email']) {
   const errors = {[key]:'invalid'};
   assert.equal(advertGuidance(errors,{}).field,undefined);
   assert.deepEqual(advertGuidance(errors,errors),{field:key,colour:'red',ready:false});
 }
 const mixed = {year:'year',askingPrice:'price'};
 assert.equal(advertGuidance(mixed,mixed).field,'askingPrice');
 assert.equal(advertGuidance({email:'email'},{}).ready,false);
 assert.equal(advertGuidance({photos:'photos',phone:'phone'},{}).field,'photos');
 assert.equal(advertGuidance({phone:'phone'},{}).field,'phone');
 assert.equal(advertGuidance({},missing).ready,true);
});

test('Create Advert keeps valuation at source selection and only offers ratings for matched estimates', async () => {
 const ui = await fs.readFile('components/AdvertCreator.tsx','utf8');
 assert.doesNotMatch(ui,/Add a valuation|Choose saved estimate|estimatesEndpoint|loadEstimates/);
 assert.match(ui,/href=\{estimateHref\}/);
 assert.match(ui,/hasEstimate && estimate && \([\s\S]*?Show value rating/);
 assert.match(ui,/showDealRating: hasEstimate && showRating/);
});

test('register estimates tolerate minor spelling fixes only for the same asset and specifications',async()=>{
 const {estimateMatchesAdvert}=await load('lib/advert-creator.ts');
 const linked={...estimate,id:'asset:123',title:'Tractor T6050'};
 const matches=(title,source='123',patch={})=>estimateMatchesAdvert(linked,{...details,title,...patch},source);
 for(const title of ['Tractor  T6050','TRACTOR t6050','Trator T6050','Tractro T6050','Tracter T6050','Tractorr T6050']) assert.ok(matches(title),title);
 for(const title of ['Tractor T6051','Tractor T6050 Plus','Loader T6050','']) assert.equal(matches(title),false);
 assert.equal(matches('Trator T6050','456'),false);
 assert.equal(matches('Trator T6050','123',{year:'2021'}),false);
});

test('unfinished advert dialog defers replacement and preserves the selected source', async () => {
 const ui = await fs.readFile('components/AdvertCreator.tsx','utf8');
 assert.doesNotMatch(ui,/window\.confirm\(/);
 assert.match(ui,/if \(hasDraft && !published\) \{\s*setPendingStart\(\{asset\}\);\s*return;/);
 assert.match(ui,/onClose=\{\(\) => setPendingStart\(null\)\}/);
 assert.match(ui,/data-resume-advert[\s\S]*?goTo\(resumeStep\);[\s\S]*?beginAdvert\(pendingStart.asset\);/);
});
