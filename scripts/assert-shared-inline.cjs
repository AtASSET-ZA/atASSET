const assert=require('node:assert/strict');

// Use the actual expanded recipient cards with a synthetic register and no live writes.
module.exports=async function assertSharedInline(page) {
  const cases=[
    ['Insurer','policy','cover','Policy number','insurancePolicyNumber'],
    ['Financier','agreement','agreementDetails','Reference','financeReferenceNumber'],
    ['Accountant','identity','serialNumber','Owner','registeredOwner'],
    ['Licence renewal partner','registration','licence','Registration','licenseRegistrationNumber'],
    ['Dealer','identity','serialNumber','Serial','serialNumber'],
  ];
  await page.evaluate(()=>{
    window.inlineRequests=[];
    window.refreshFixture=()=>{};
    window.fetch=async (url,options)=>{
      if (options?.method!=='POST' || !/\/(inline|corrections)$/.test(url)) return Response.json({ok:true});
      const body=JSON.parse(options.body);
      window.inlineRequests.push({url,body});
      if (body.value==='stale') return Response.json({error:'Value changed.'},{status:409});
      return Response.json({ok:true,correction:{status:'accepted'}});
    };
  });
  for (const [audience,category,action,label,field] of cases) {
    await page.setViewport({width:audience==='Dealer'||audience==='Insurer'?390:1440,height:800});
    for (const readOnly of [true,false]) {
      await page.evaluate(({audience,category,action,readOnly})=>{
        const token='q'.repeat(43),id='10000000-0000-4000-8000-000000000002',title='Example tractor';
        const props={key:audience+readOnly,permissionSelection:{view:[category],update:readOnly?[]:[category]}};
        const element=audience==='Dealer'
          ? React.createElement(require('components/asset-register/SharedAssetCards').default,{
            ...props,shareToken:token,roleAccess:{audience,readOnly,actions:[],canDownload:false,showFiles:false},
            enquiry:{token,permissions:{serialNumber:!readOnly,directUpdates:true},access:readOnly?'read-only':'active',reports:[]},
            share:{createdAt:'2026-12-17',includesPhotos:false,assets:[{assetId:id,title,serialNumber:'ABC',photoUrls:[]}]},
          })
          : React.createElement(require('components/SharedAudienceRegister').default,{
            ...props,token,readOnly,canDownload:false,showFiles:false,photos:[[]],ids:[id],actions:[action],
            report:{audience,date:'2026-12-17',ownership:{[id]:{registeredOwner:'ABC'}},
              rows:[{Asset:title,...(audience==='Insurer'?{Status:'Insured',Policy:'ABC',Insurer:'Example'}:
                audience==='Financier'?{Status:'Financed',Agreement:'ABC',Financier:'Bank'}:
                audience==='Accountant'?{}:{Status:'Licensed',Registration:'ABC'})}]},
          });
        ReactDOM.flushSync(()=>window.fixtureRoot.render(element));
      },{audience,category,action,readOnly});
      await page.click('[data-details-for="Example tractor"]');
      await page.waitForSelector('[data-details-for="Example tractor"][aria-expanded=true]',{timeout:3000});
      const editable='article [data-tooltip="Double-click to edit"]';
      if(readOnly) {
        assert.equal(await page.$(editable),null,audience+' view only');
        continue;
      }
      const row=(await page.$$(editable));
      const trigger=await Promise.all(row.map(e=>e.evaluate(b=>b.innerText)));
      const button=row.find((_,index)=>trigger[index].includes(label));
      assert.ok(button,audience+' '+label+' '+JSON.stringify(trigger));
      await button.click({clickCount:2});
      const input='article [role=group] input[aria-label="'+label+'"]';
      await page.waitForSelector(input,{timeout:2500});
      assert.deepEqual(await page.$eval(input,el=>[el.value,el===document.activeElement,el.selectionStart]),['ABC',true,3]);
      assert.ok(await page.$eval(input,el=>{
        const group=el.closest('[role=group]');
        return el.clientWidth>40 && group.scrollWidth<=group.clientWidth+1 &&
          [...group.querySelectorAll('button')].every(button=>button.getBoundingClientRect().right<=innerWidth+1);
      }),audience+' inline field and actions fit');
      await page.keyboard.press('Escape');
      assert.equal(await page.$(input),null);
      await page.keyboard.press('F2');
      await page.waitForSelector(input,{timeout:2500});
      if (audience==='Insurer') {
        await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control');
        await page.keyboard.type('stale');
        await page.keyboard.press('Enter');
        await page.waitForSelector('article [role=alert]',{timeout:2500});
        assert.equal(await page.$eval(input,e=>e.value),'stale');
        await page.keyboard.press('Escape');
        await page.keyboard.press('F2');
      }
      await page.keyboard.type('D');
      await page.keyboard.press('Enter');
      await page.waitForSelector(input,{hidden:true,timeout:2500});
      const {url,body}=await page.evaluate(()=>window.inlineRequests.at(-1));
      assert.equal(body.value,'ABCD');
      assert.equal(body.field,field);
      if(audience==='Dealer'){
        assert.match(url,/\/corrections$/);
        assert.equal(body.previousSerial,'ABC');
        assert.equal(body.assetId,'10000000-0000-4000-8000-000000000002');
      } else {
        assert.match(url,/\/assets\/10000000-0000-4000-8000-000000000002\/inline$/);
        assert.equal(body.expected,'ABC');
      }
    }
  }
  assert.equal(await page.evaluate(()=>window.inlineRequests.length),6);
  console.log('PASS all five inline shortcuts, view only, Escape, F2, stale conflict and single-field requests');
};
