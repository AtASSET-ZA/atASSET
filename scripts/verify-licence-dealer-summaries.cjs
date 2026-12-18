const assert=require('node:assert/strict');

// Exercise both the received register and an editable direct link. All records,
// access decisions and editor responses are in memory.
module.exports=async function verifyLicenceDealerSummaries(page,click) {
  for(const audience of ['Licence renewal partner','Dealer']) {
    const licence=audience!=='Dealer';
    for(const single of [false,true]) {
      await page.evaluate(({audience,licence,single})=>{
        crypto.randomUUID ??= ()=> '4baf0575-3fbe-4a6e-80ba-627755923fa1';
        const h=React.createElement;
        const Workspace=require('components/asset-register/SharedRegisterWorkspace').default;
        const Member=require('components/asset-register/ReceivedRegisterMember').default;
        const Register=require('components/SharedAudienceRegister').default;
        const Cards=require('components/asset-register/SharedAssetCards').default;
        const {combineAudienceReports}=require('lib/combine-audience-reports');
        const {rowTarget}=require('lib/summary-target');
        const date=new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Johannesburg'});
        const category=licence?'licence':'identity';
        const selection={view:[category,'maintenance'],update:single?[category]:[]};
        const row=id=>licence ? {Asset:'Tractor',Status:'Licensed',Expiry:id==='second'?date:'2099-01-01'}
          : {Asset:'Tractor','Serial / VIN':id==='second'?'Not available':'SN-1','Maintenance due':id==='second'?1:0,Year:2022};
        const report=ids=>({audience,date,summary:[],rows:ids.map(row)});
        window.requests=[];
        window.fetch=async(url,{method,body}={})=>{
          if(method==='HEAD' && url.includes('/activity?'))return new Response(null,{status:204});
          if(url.endsWith('/problems'))return Response.json({items:[]});
          if(url.endsWith('/details'))return Response.json({asset:{id:'second',title:'Tractor',serialNumber:'',photos:[],usageMetric:'none'},permissions:{serialNumber:true}});
          if(url.endsWith('/role-paperwork?action=licence'))
            return Response.json({answers:{licenseStatus:'Licensed',licenseRenewalDate:date},version:'1',allowedFields:['licenseRenewalDate']});
          if(method!=='POST' || !url.endsWith('/audience-report'))throw Error('Unexpected request '+url);
          const input=JSON.parse(body);
          window.requests.push(input);
          const sources=input.sources ?? [{ids:input.ids}];
          const ids=sources.flatMap(s=>s.ids);
          const {summary}=combineAudienceReports(sources.map(({ids})=>({
            ids,report:report(ids),selection,showIndividualFigures:true,extras:new Map(),
          })));
          const targets=summary.map(r=>{
            const t=rowTarget(r);
            return t?{assetId:ids[t.index],field:t.field,metric:t.metric}:null;
          });
          return Response.json({audience,date,summary,targets});
        };
        const card=(token,id)=>licence?h(Register,{token,ids:[id],report:report([id]),readOnly:!single,
          permissionSelection:selection,photos:[[]],canDownload:false,showFiles:false,actions:single?['licence']:[]})
          :h(Cards,{shareToken:token,permissionSelection:selection,roleAccess:{audience,canDownload:false,readOnly:!single,actions:[]},
            dealerDetails:{[id]:[['Maintenance records','Service due on selected tractor']]},
            enquiry:{token,access:single?'active':'read-only',permissions:{serialNumber:single,maintenanceReports:true},reports:[]},
            share:{createdAt:date,includesPhotos:false,assets:[{assetId:id,title:'Tractor',yearModel:2022,serialNumber:'',photoUrls:[],valueExVat:null}]},
          });
        const reports=['first','second'].map(id=>({token:id,ids:[id],audience,canDownload:false,label:id}));
        const assets=reports.map(({token})=>({id:token,title:'Tractor',card:h(Member,{id:token},card(token,token))}));
        ReactDOM.flushSync(()=>window.fixtureRoot.render(single?card('direct','second'):h(Workspace,{key:audience,assets,reports,businessName:'Farm'})));
      },{audience,licence,single});
      await page.evaluate(()=>window.openFixtureReport());
      await page.waitForSelector('[role="dialog"] tbody tr');
      assert.equal(await page.$eval('[role="dialog"] h2',e=>e.textContent),licence?'Licence summary':'Dealer or Supplier summary');
      assert.deepEqual(await page.evaluate(()=>window.requests.at(-1).ids),single?['second']:['first','second']);
      await click(page,licence?'Licensed':single?'All assets':'Service due');
      await click(page,'Tractor',licence && !single ? 1 : 0);
      if(single) {
        await page.waitForSelector(licence?'[data-question="licenseRenewalDate"] + * input:not([type=hidden])':'[data-asset-detail-edit-target="serial"] input');
        await page.click('[role="dialog"] [data-modal-close]');
      } else {
        await page.waitForSelector('#asset-second button[aria-expanded="true"]');
        if(!licence) await page.waitForSelector('#asset-second [data-dealer-service-alert][data-register-pulse]');
        assert.equal(await page.$('#asset-first button[aria-expanded="true"]'),null);
        assert.equal(await page.$('[role="dialog"]'),null);
        await click(page,'Back to summary');
      }
      await page.waitForSelector('input[aria-label="Search assets"]');
      await page.waitForSelector('[role="dialog"] button[title="Tractor"]');
      await page.click('[role="dialog"] [data-modal-close]');
      await page.waitForSelector('[role="dialog"] tbody tr');
      assert.equal(await page.$('input[aria-label="Search assets"]'),null);
      await page.click('[role="dialog"] [data-modal-close]');
      await page.waitForSelector('[aria-label="Close audience selection"]');
      assert.equal((await page.$$('[role="dialog"] button strong')).length,6);
      await page.click('[aria-label="Close audience selection"]');
      await page.waitForSelector('[role="dialog"]',{hidden:true});
    }
  }
  console.log('PASS combined Licence and Dealer view-only navigation, direct editable field shortcuts and summary return');
};
