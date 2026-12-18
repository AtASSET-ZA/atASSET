// Exercise the six owner layouts without touching customer records.
const assert=require('node:assert/strict');
const puppeteer=require('puppeteer-core');
const chromium=require('@sparticuz/chromium');
const fixture=require('./shared-card-fixture.cjs');

async function verify(){
  const browser=await puppeteer.launch({executablePath:await chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
  try {
    const page=await fixture(browser,['components/SummaryDialog','lib/status-summary','lib/asset-type-values']);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    for(const variant of ['Owner','Insurer','Financier','Accountant','Licence renewal partner','Information']){
      await page.setViewport({width:1440,height:800});
      await page.evaluate(variant=>{
        const h=React.createElement;
        const Panel=require('components/PartnerSummary').default;
        const Dialog=require('components/SummaryDialog').default;
        const css=require('components/StatusSummary.module.css');
        const rows=['Tractor','Truck'].map((Asset,i)=>({Section:'Asset list',Asset,
          Status:i?'Insured':'Not insured','Finance status':i?'Financed':'Paid off',
          'Accounting status':i?'Being depreciated':'Unknown','Book date':'—','Licence status':i?'Expired':'Licensed'}));
        const model=require('lib/status-summary').statusSummary(variant,[...rows,
          ...['Individual sums insured excl. VAT','Group limits as recorded','Monthly instalments excl. VAT',
            'Total recorded debt excl. VAT','Acquisition cost excl. VAT','Net book value · Excluding VAT'].map(Metric=>
              ({Section:'Overview',Metric,Result:'R 123 456',Coverage:'1 of 2 assets included'}))]);
        if(variant==='Owner'){
          const total={label:'All assets',count:2,current:200000,replacement:300000,currentCount:2,replacementCount:2,share:1};
          model.groups.push({label:'Equipment',rows},{label:'Assessed assets',rows:rows.slice(1)});
          model.breakdown={...require('lib/asset-type-values').typeTable({rows:[{...total,label:'Equipment'}],total},false),
            sale:'R 90 000',assessed:'1 of 2 assessed'};
        }
        if(variant==='Information') for(const label of ['Mapped','Unmapped','With photos','Without photos',
          'With documents','Without documents','With serial numbers','Without serial numbers','With usage readings',
          'Without usage readings','All paperwork statuses set','Incomplete statuses','Valued by atASSET','Manually valued']){
          model.groups.push({label,rows:rows.slice(0,1)});
        }
        ReactDOM.flushSync(()=>window.fixtureRoot.render(h(Dialog,{key:variant,className:css.frame+' '+css.ownerFrame,
          title:variant+' summary',assetTitle:'',onClose:()=>{},footer:h('button',null,'Download PDF')},
          h(Panel,{...model,ownerLayout:true,variant}))));
      },variant);
      await page.waitForSelector('tfoot');
      assert.equal(await page.$eval('tfoot button',el=>el.getAttribute('aria-label')),'All assets, 2 assets');
      if(variant==='Information')assert.equal(await page.$$eval('tbody tr',rows=>rows.length),6);
      if(variant==='Licence renewal partner')assert.match(await page.$eval('body',el=>el.innerText),/31–60 days/);
      if(['Insurer','Financier','Accountant'].includes(variant))assert.equal(await page.$$eval('dl dt',l=>l.length),2);
      for(const width of [1440,1024,390]){
        await page.setViewport({width,height:780});
        assert.ok(await page.$eval('[role=dialog]',el=>el.scrollWidth<=el.clientWidth+1),variant+' modal overflow');
        if(width>390)assert.ok(await page.$eval('[role=region]',el=>el.scrollWidth<=el.clientWidth+1),variant+' table overflow');
      }
      await page.click(variant==='Owner'?'[aria-label="1 of 2 assessed"]':'tfoot button');
      await page.waitForSelector('input[aria-label="Search assets"]');
      if(variant==='Owner')assert.deepEqual(await page.$$eval('button[title]',items=>items.map(el=>el.title)),['Truck']);
      await page.click('[data-modal-close]');
      await page.waitForSelector('tfoot');
      await page.click('tbody button');
      await page.waitForSelector('footer [aria-label="Back to summary"]');
      await page.click('footer [aria-label="Back to summary"]');
      await page.waitForSelector('tfoot');
      console.log(variant,'passed');
    }
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
}
verify().catch(error=>{console.error(error);process.exitCode=1;});
