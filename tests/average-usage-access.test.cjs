const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
function load(file,mocks){const m={exports:{}};new Function('require','module','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(n=>{if(n in mocks)return mocks[n];throw Error('Missing mock '+n);},m,m.exports);return m.exports;}
class Response {constructor(body,status=200){this.body=body;this.status=status;}static json(body,opts){return new Response(body,opts?.status);}}
test('average setup is owner-only even when a dealer has usage or maintenance access',async()=>{
 let session={user:{id:'owner'}},active=true;
 const guard=load('lib/asset-tracking-api.ts',{'next/server':{NextResponse:Response},'./auth-session':{getServerSession:async()=>session},'./asset-register-account-access':{getAssetRegisterAccountAccess:async()=>active},'./asset-register-db':{getAssetRegisterItemById:async user=>user==='owner'?{id:'asset'}:null},'./trusted-request-origin':{isTrustedRequestOrigin:(a,b)=>a===b}});
 const request={method:'POST',headers:new Headers({origin:'https://aim4price.com'}),nextUrl:new URL('https://aim4price.com/api/test')},id='20000000-0000-4000-8000-000000000001';
 assert.equal((await guard.trackingOwner(request,id)).ownerId,'owner');
 for(const actor of ['dealer','business','team']){session={user:{id:actor}};assert.equal((await guard.trackingOwner(request,id)).status,404);}
 session={user:{id:'owner'}};active=false;assert.equal((await guard.trackingOwner(request,id)).status,403);active=true;
 assert.equal((await guard.trackingOwner({...request,headers:new Headers({origin:'https://other.example'})},id)).status,403);
 session=null;assert.equal((await guard.trackingOwner(request,id)).status,403);
});
test('UI exposes setup only in Advanced settings and resolves percentage eligibility canonically',()=>{
 const source=fs.readFileSync('app/asset-register/asset-register-client.tsx','utf8');
 assert.match(source,/!desktopAccess && averageUsageMetric\(editingAsset\)/);
 assert.equal((source.match(/<AssetAverageUsage /g)||[]).length,1);
 assert.match(source,/assetSettingsView === 'average'/);
 const route=fs.readFileSync('app/api/asset-register/[assetId]/average-usage/route.ts','utf8');assert.match(route,/trackingOwner\(request,params.assetId\)/);
});
test('average review is independent of meter estimates and maintenance for both units',()=>{
 const React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
 const math=load('lib/average-usage-math.ts',{});
 const rules=load('lib/usage-forecast.ts',{'./average-usage-math':math});
 const {OwnerForecast}=load('components/asset-register/UsageForecast.tsx',{
   react:React,'react/jsx-runtime':require('react/jsx-runtime'),'../../lib/average-usage-math':math,
   '../../lib/usage-forecast':rules,'./AssetAverageUsage.module.css':{default:{}}
 });
 for(const [metric,daily] of [['km',120],['hours',5]]){
   const rate={metric,daily,days:90,count:18,date:math.usageToday(),monthly:daily*365/12,annual:daily*365};
   const render=props=>renderToStaticMarkup(React.createElement(OwnerForecast,{metric,rate,...props}));
   const html=render({});
   assert.ok(html.includes(daily+' '+metric));
   for(const label of ['Per day','Per month','Per week','High confidence','Keep Asset Register updated','Use for Maintenance','Save','Edit average'])assert.ok(html.includes(label));
   assert.equal((html.match(/role="switch"/g)||[]).length,2);
   assert.doesNotMatch(html,/Next checkup|Next service/i);
   for(const register of [true,false]) for(const maintenance of [true,false]){
     const toggles=render({register,settings:{maintenance,suggestions:[]}}).match(/aria-checked="(true|false)"/g);
     assert.deepEqual(toggles,[register,maintenance].map(x=>'aria-checked="'+x+'"'));
   }
   const empty=render({rate:undefined});
   assert.doesNotMatch(empty,/Record meter reading|Enter expected usage|How would you like/);
   assert.match(empty,new RegExp((metric==='hours'?'Hours':'Kilometres')+' per working day'));
   assert.equal((empty.match(/aria-pressed="true"/g)||[]).length,5);
   assert.doesNotMatch(empty,/Temporary adjustment|Last day of adjustment/);
   assert.match(html,/Seasonal usage/);
   assert.match(empty,/>Continue</);
   assert.match(render({rate:{...rate,date:'2000-01-01'}}),/Working days/);
   assert.match(render({rate:{...rate,unstable:true}}),/Working days/);
   assert.doesNotMatch(render({rate:{...rate,count:2}}),/>Confirm</);
   assert.match(render({settings:{suggestions:[],plan:{daily:8,days:[1,2,3,4,5],metric,until:''}}}),/Per working day/);
 }
});
test('percentage review and annual entry use life remaining instead of working days',()=>{
 const React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
 const math=load('lib/average-usage-math.ts',{});
 const rules=load('lib/usage-forecast.ts',{'./average-usage-math':math});
 const {OwnerForecast}=load('components/asset-register/UsageForecast.tsx',{
   react:React,'react/jsx-runtime':require('react/jsx-runtime'),'../../lib/average-usage-math':math,
   '../../lib/usage-forecast':rules,'./AssetAverageUsage.module.css':{default:{}}
 });
 const metric='percentage';
 const render=(plan,used=51)=>renderToStaticMarkup(React.createElement(OwnerForecast,{metric,used,settings:{suggestions:[],plan}}));
 const review=render({metric,daily:10/365,days:rules.allDays,until:''});
 for(const label of ['51%','10%','4 yrs 11 mo','49% remaining','Edit average'])assert.ok(review.includes(label),label);
 assert.equal((review.match(/role="switch"/g)||[]).length,2);
 const edit=render(undefined,70);
 for(const label of ['70%','30%','How many more years','Annual usage','Estimated life remaining','Apply'])assert.ok(edit.includes(label),label);
 assert.equal((edit.match(/type="number"/g)||[]).length,1);
 assert.doesNotMatch(edit+review,/Seasonal usage|working day|Temporary adjustment|Per week|Per month|Enter usage by|percentage of useful life used per/i);
 assert.match(render(undefined,null),/Enter the percentage used/);
 assert.match(render(undefined,100),/reached 100%/);
 assert.match(render(undefined,0),/type="number"/);
});
