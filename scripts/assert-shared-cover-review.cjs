const assert = require('node:assert/strict');
const setVat = require('../tests/helpers/vat-switch.cjs');

// Exercise the recipient's actual card, including its permission filters and editor hand-off.
module.exports = async function checkCoverReview(page) {
  const viewport = page.viewport();
  const warning = '#asset-hilux [aria-label="Insurance items to review"] button';
  const dialog = '[role="dialog"][aria-label="Cover review"]';
  const text = () => page.$eval(dialog, el => el.innerText.replace(/[\s,]/g, ''));
  const open = async () => {
    await page.click(warning);
    await page.waitForSelector(dialog, {visible: true});
  };
  async function checkBars(insured, replacement) {
    const [first, second] = await page.$$eval(dialog+' [data-cover-bar]', bars =>
      bars.map(bar => bar.getBoundingClientRect().width / bar.parentElement.getBoundingClientRect().width));
    const maximum = Math.max(insured, replacement);
    assert.ok(Math.abs(first - insured/maximum) < .01 && Math.abs(second - replacement/maximum) < .01,
      'Bars show both amounts on the same scale');
  }
  await page.evaluate(() => {
    window.beforeReview = window.fetch;
    window.reviewRequests = [];
  });
  async function render(options = {}) {
    await page.evaluate(({replacement = 450000, readOnly = false, update = ['insured'],
      documents = true, photos = true, vat = 'Excluding VAT'}) => {
      const endpoint = '/api/asset-share-links/review/assets/hilux/';
      const scheduledAmount = vat === 'Including VAT' ? '460000' : '400000';
      window.fetch = async (url, opts) => {
        window.reviewRequests.push([opts?.method || 'GET',url]);
        if (url === endpoint+'documents') return Response.json({documents: [
          {id:'other',title:'Invoice.pdf',documentType:'purchase-invoice',downloadable:true},
          {id:'private',title:'Private schedule.pdf',documentType:'insurance-schedule',downloadable:false},
          {id:'schedule',title:'Policy schedule.pdf',documentType:'insurance-schedule',downloadable:true},
        ]});
        if (url === endpoint+'role-paperwork?action=cover') return Response.json({version:'1',answers:{
          insuranceStatus:'Insured',listing:'Individually',cover:'Comprehensive',scheduledAmount,vatBasis:vat,
        }});
        return new Response(null,{status:204});
      };
      const row = {Asset:'2023 Toyota Hilux Single Cab',Status:'Insured',Insurer:'Demo Insurance',Policy:'MOT-10458',
        'How is it listed?':'Individually',Renewal:'2027-09-01','Confirmed cover type':'Comprehensive',
        'Sum insured as recorded':scheduledAmount,'Individual sum insured excl. VAT':400000,
        'Scheduled amount VAT basis':vat,'Valuation basis':'Replacement value','Replacement value excl. VAT':replacement};
      const view = ['insured','policy','valuation',...(photos ? ['photos'] : []),...(documents ? ['documents'] : [])];
      ReactDOM.flushSync(() => window.fixtureRoot.render(null));
      ReactDOM.flushSync(() => window.fixtureRoot.render(React.createElement(require('components/SharedAudienceRegister').default,{
        ids:['hilux'],token:'review',readOnly,actions:['cover'],permissionSelection:{view,update},
        photos:[['data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==']],
        includesPhotos:true,showFiles:documents,canDownload:documents,report:{audience:'Insurer',date:'2026-12-31',rows:[row]},
      })));
    }, options);
    await page.click('#asset-hilux button[data-details-for]');
    await page.waitForSelector('#asset-hilux [aria-label="Insurance details"]');
  }
  try {
    await render({replacement:400000});
    assert.equal(await page.$(warning), null, 'Equal values do not trigger a review');
    await render({vat:'Including VAT'});
    await open();
    assert.match(await text(), /2023ToyotaHiluxSingleCab/);
    assert.match(await text(), /MOT-10458/);
    await page.waitForSelector(dialog+' img[alt="2023 Toyota Hilux Single Cab"]', {visible:true});
    assert.match(await text(), /R400000.*R450000.*R50000below/i);
    await page.waitForSelector(dialog+' a[href$="/documents?id=schedule"]');
    assert.equal((await page.$$(dialog+' a')).length, 1, 'Only downloadable policy schedules are linked');
    await checkBars(400000,450000);
    for (const [width,height] of [[1440,900],[390,650],[844,390]]) {
      await page.setViewport({width,height});
      const fits = await page.$eval(dialog, el => {
        const r = el.getBoundingClientRect();
        return r.left>=-1 && r.top>=-1 && r.right<=innerWidth+1 && r.bottom<=innerHeight+1 &&
          el.scrollWidth<=el.clientWidth+1;
      });
      assert.ok(fits,'The cover review fits '+width+' x '+height);
    }
    await page.setViewport(viewport);
    await setVat(page, 'Include VAT in cover review', true, dialog);
    assert.match(await text(), /R460000.*R517500.*R57500below/i);
    await page.keyboard.press('Escape');
    await page.waitForSelector(warning+':focus');

    await open();
    await page.$$eval(dialog+' button', buttons => buttons.find(b => b.textContent.trim()==='Edit sum insured').click());
    await page.waitForSelector('[data-question="scheduledAmount"] + * input',{visible:true});
    assert.equal(await page.$(dialog), null);
    await page.keyboard.press('Escape');
    await page.waitForSelector('[role="dialog"]',{hidden:true});

    await render({readOnly:true,photos:false,documents:false,replacement:350000});
    await open();
    assert.match(await text(), /R400000.*R350000.*R50000above/i);
    await checkBars(400000,350000);
    assert.doesNotMatch(await text(), /Editsuminsured|Viewpolicyschedule/i);
    assert.equal(await page.$(dialog+' img[src^="data:image/gif"]'), null);
    await page.click('[aria-label="Close cover review"]');
    await page.waitForSelector(dialog,{hidden:true});
    await render({update:['policy'],vat:'No VAT'});
    await open();
    assert.doesNotMatch(await text(), /Editsuminsured/i);
    assert.equal(await page.$(dialog+' [role=switch]'), null);
    assert.match(await text(), /NoVAT/);
    assert.deepEqual(await page.evaluate(() => window.reviewRequests.filter(([method])=>!['GET','HEAD'].includes(method))), []);
  } finally {
    await page.evaluate(() => {
      ReactDOM.flushSync(() => window.fixtureRoot.render(null));
      window.fetch=window.beforeReview;
      delete window.beforeReview;
      delete window.reviewRequests;
    });
    await page.setViewport(viewport);
  }
};
