const assert=require('node:assert/strict');

// Run the single-link flow with a real policy editor and an in-memory record.
module.exports=async function verifySummaryEdit(page,click) {
  await page.evaluate(()=>{
    const Register=require('components/SharedAudienceRegister').default;
    const {combineAudienceReports}=require('lib/combine-audience-reports');
    const {rowTarget}=require('lib/summary-target');
    const date=new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Johannesburg'});
    const ids=['tractor'];
    const selection={view:['policy'],update:['policy']};
    const answers={insuranceStatus:'Insured',insuranceInsurerName:'Example',insurancePolicyNumber:''};
    const report=()=>({audience:'Insurer',date,rows:[{Asset:'Test tractor',Status:'Insured',Insurer:'Example',
      Policy:answers.insurancePolicyNumber || 'Not available',Renewal:'Not available'}]});
    window.writes=[];
    window.fetch=async(url,{method,body}={})=>{
      if(method==='HEAD' && url.includes('/activity?'))return new Response(null,{status:204});
      if(method==='POST' && url.endsWith('/audience-report')){
        const {summary}=combineAudienceReports([{ids,report:report(),selection,showIndividualFigures:true,extras:new Map()}]);
        const targets=summary.map(r=>{
          const t=rowTarget(r);
          return t ? {assetId:ids[t.index],field:t.field,metric:t.metric} : null;
        });
        return Response.json({audience:'Insurer',date,summary,targets});
      }
      if(url==='/api/asset-share-links/one/assets/tractor/role-paperwork?action=cover'){
        if(method==='PUT'){
          const update=JSON.parse(body);
          window.writes.push(update);
          Object.assign(answers,update.answers);
        }
        return Response.json({answers,version:String(window.writes.length),allowedFields:['insuranceInsurerName','insurancePolicyNumber','insuranceRenewalDate']});
      }
      throw Error('Unexpected request '+url);
    };
    ReactDOM.flushSync(()=>window.fixtureRoot.render(React.createElement(Register,{businessName:'Example',ids,
      token:'one',permissionSelection:selection,actions:['cover'],photos:[[]],report:report()})));
  });
  await click(page,'Summary');
  await click(page,'Missing policy number');
  const review=()=>page.waitForFunction(()=>document.querySelector('[role="tabpanel"]')?.textContent.includes('Add policy number'));
  await review();
  const input='[data-question="insurancePolicyNumber"] + label input';
  await click(page,'Test tractor');
  await page.waitForSelector(input);
  await page.click('[role="dialog"] [data-modal-close]');
  await review();
  await click(page,'Test tractor');
  await page.waitForSelector(input);
  await page.type(input,'TEST-123');
  await page.click('[data-paperwork-save]');
  await page.waitForFunction(()=>document.querySelector('[role="tabpanel"]')?.textContent.includes('Add renewal date'));
  assert.doesNotMatch(await page.$eval('[role="tabpanel"]',el=>el.textContent),/Add policy number/);
  assert.deepEqual(await page.evaluate(()=>window.writes),[{version:'0',answers:{insurancePolicyNumber:'TEST-123'}}]);
  console.log('PASS insurance summary opens the right editor and restores current review items after close and save');
};
