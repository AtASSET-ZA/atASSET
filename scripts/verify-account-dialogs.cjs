/* Render real account components against isolated fixture APIs. Never signs into production. */
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {spawn}=require('node:child_process');
const puppeteer=require('puppeteer-core');
const chromium=require('@sparticuz/chromium');
const data=require('../tests/fixtures/account-dialog-data.json');
// Exercise history with a real completion and an unresolved problem.
data.asset.completedMaintenanceRecords=[{...data.asset.nextMaintenance,id:'history-completed',title:'Completed service fixture',status:'done',computedStatusLabel:'Done',completedAtIso:'2026-10-23T10:00:00Z',completedNotes:'Mechanic: Gerald',completedBy:'Gerald'}];
data.asset.loggedProblems=[{id:'history-problem',summary:'Oil leak fixture',note:'Inspect the seal',createdAtIso:'2026-10-24T10:00:00Z',notedAtIso:null,operatorName:'Owner'}];
const root=path.resolve(__dirname,'..');
async function main(){
  const routes=['app/account-dialog-validation'];
  const output=path.join(root,'.next/account-dialog-validation');
  let server,browser;
  try {
    const source=await fs.readFile(path.join(root,'tests/fixtures/account-dialog-page.tsx'),'utf8');
    for(const route of routes){await fs.mkdir(path.join(root,route));await fs.writeFile(path.join(root,route,'page.tsx'),source);}
    server=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','-p','3036'],{cwd:root,env:{...process.env,PGHOST:'127.0.0.1',PGPORT:'5432',PGUSER:'fixture',PGPASSWORD:'local-fixture-only',PGDATABASE:'fixture',BETTER_AUTH_SECRET:'local-account-dialog-fixture-secret'},stdio:['ignore','pipe','pipe']});
    await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('Next startup timed out')),90000);server.stdout.on('data',d=>{if(d.toString().includes('Ready')){clearTimeout(t);resolve();}});server.stderr.on('data',d=>process.stderr.write(d));server.once('exit',code=>{clearTimeout(t);reject(Error('Next exited '+code));});});
    await fs.mkdir(output,{recursive:true});
    browser=await puppeteer.launch({executablePath:await chromium.executablePath(),args:chromium.args,headless:true,pipe:true});
    const page=await browser.newPage(),errors=[],mutations=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.setRequestInterception(true);
    const jobPath='/maintenance-reminder/job-10000000-0000-4000-8000-000000000001';
    const advertEvents = [];
    let groupOpens = 0;
    let expectShowroomSave = false;
    page.on('request',r=>{
      const u=new URL(r.url());
      if(!u.pathname.startsWith('/api/'))return r.continue();
      // The native shell renews its session on mount. Stub that lifecycle call
      // separately; every business-data mutation must still fail this check.
      if(u.pathname==='/api/owner-app/session')return r.respond({status:200,contentType:'application/json',body:JSON.stringify({ok:true})});
      if(u.pathname==='/api/asset-leads/member-0' && r.method()==='PATCH' && r.postData()==='{"groupOpened":true}'){
        groupOpens++;
        return r.respond({status:200,contentType:'application/json',body:'{"ok":true}'});
      }
      if(u.pathname==='/api/access-pins' && u.searchParams.get('kind')==='job' && ['dealer','self'].includes(u.searchParams.get('id'))
        && r.method()==='POST' && r.postData()==='{"action":"share"}'){
        return r.respond({status:200,contentType:'application/json',body:JSON.stringify({active:true,path:jobPath})});
      }
      if(u.pathname==='/api/marketplace/advert-analytics'){
        if(r.method()==='POST'){
          advertEvents.push(JSON.parse(r.postData()));
          return r.respond({status:202});
        }
        if(r.method()==='GET'){
          const counts={views:12,shares:3,whatsapp:1};
          const empty={views:0,shares:0,whatsapp:0};
          return r.respond({status:200,contentType:'application/json',body:JSON.stringify(
            u.searchParams.get('period')==='30' ? {'fixture-listing':{total:counts,marketplace:counts,showroom:empty,previous:empty}} : {}
          )});
        }
      }
      if(expectShowroomSave && u.pathname==='/api/middleman-showroom' && r.method()==='PUT'){
        expectShowroomSave = false;
        const payload = JSON.parse(r.postData());
        if (payload.slug==='example' && payload.bio==='Farm' && payload.isPublic===true && payload.logoUrl==='') {
          return r.respond({status:200,contentType:'application/json',body:JSON.stringify({ok:true,showroom:{
            userId:'fixture',slug:'example',bio:'Farm',isPublic:true,name:'Example showroom',websiteUrl:'',
            phone:'',email:'',location:'Example town',showroomLogoUrl:'',inheritedLogoUrl:'/brand/atasset-icon.png'
          }})});
        }
      }
      if(!['GET','HEAD'].includes(r.method()))mutations.push({path:u.pathname,method:r.method()});
      // Leads mounts the private Parts inbox alongside asset leads. Keep its
      // response shape realistic so this read-only dialog fixture can render.
      if(u.pathname==='/api/parts-network' && r.method()==='GET')return r.respond({status:200,contentType:'application/json',body:JSON.stringify({invitations:[],enquiries:[],shared:[]})});
      const fixture=body=>r.respond({status:200,contentType:'application/json',body:JSON.stringify({ok:true,...body})});
      if(u.pathname==='/api/ad-studio/assets' && r.method()==='GET'){
        const scope=u.searchParams.get('scope');
        if(scope==='registers')return fixture({registers:[
          {id:'shop',name:'My shop',kind:'business',count:1},
          {id:'farm',name:'Client Farm',kind:'client',count:1},
          {id:'other',name:'Other client',kind:'client',count:0},
        ]});
        const own=scope==='business';
        const registerId=own?'shop':'farm';
        if(!own && u.searchParams.get('registerId')!=='farm')return fixture({choices:[]});
        const title=own?'Shop loader':'Farm tractor';
        if(u.searchParams.get('assetId')===registerId+'-asset' && u.searchParams.get('registerId')===registerId){
          return fixture({asset:{id:registerId+'-asset',details:{title,year:'2021',askingPrice:'250000'},photos:[],province:'',area:'',estimate:null}});
        }
        return fixture({choices:[{id:registerId+'-asset',registerId,title,serialNumber:'SN123',client:own?'My shop':'Client Farm'}]});
      }
      if(u.pathname==='/api/ad-studio/brand-kits' && r.method()==='GET')return fixture({kits:[],profileDefaults:{},canManage:true});
      if(u.pathname==='/api/maintenance') {
        const schedule={...data.asset.nextMaintenance,status:'upcoming',assetId:'tractor',assetTitle:'2018 Massey Ferguson 4708',assetMeta:'Usage: 3 200 hours',
          assetUsageMetric:'hours',usageMetric:'hours',currentUsage:3200,dueUsage:3450,remainingUsage:250};
        const records=r.frame()?.url().includes('owner-cards') ? [
          {...schedule,id:'self',maintenanceType:'checkup',assetTitle:'2022 John Deere 6135B'},
          {...schedule,id:'dealer',scheduledByBusiness:'Test dealer',assignedName:'Test technician',
            routing:{manager:'dealer',dealerId:'dealer',email:'off',address:''}}
        ] : [];
        return fixture({records,fieldManagers:[{id:'test-tech',displayName:'Test technician',username:'tech',isActive:true,assetIds:['tractor']}],
          assets:[{id:'tractor',title:'2018 Massey Ferguson 4708',kind:'tractor',categoryLabel:'Tractor',usageMetric:'hours',usageReading:3200,meta:''}]});
      }
      if(u.pathname==='/api/partners')return fixture({partners:[{userId:'dealer',businessName:'Test dealer',email:'dealer@example.test'}]});
      if(u.pathname==='/api/dealer-maintenance-access')return fixture({trackingAccess:[{dealerUserId:'dealer',permissions:{canViewMaintenanceReports:true}}]});
      const body=u.pathname.startsWith('/api/dealer-cost-proposals/')?{ok:true,action:'store',invoice:data.invoice}:{ok:true,asset:data.asset,assets:[data.asset],staff:[{value:'tech',label:'Test technician'}],items:[],notifications:[],permissions:data.asset.permissions};
      return r.respond({status:200,contentType:'application/json',body:JSON.stringify(body)});
    });
    await page.evaluateOnNewDocument(()=>{
      // Match the canonical canvas test: CDP changes innerWidth but not outerWidth.
      Object.defineProperty(window,'outerWidth',{configurable:true,get:()=>innerWidth});
      localStorage.setItem('aim4price.website-canvas.v2.intro','seen');
    });
    async function clickText(text){await page.waitForFunction(t=>[...document.querySelectorAll('button')].some(b=>b.textContent.trim()===t||b.querySelector('strong')?.textContent===t),{},text);await page.evaluate(t=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===t||b.querySelector('strong')?.textContent===t).click(),text);}
    async function capture(name,closeSelector){
      await page.waitForSelector(closeSelector);
      await page.evaluate(()=>document.fonts.ready);
      const geometry=await page.$eval(closeSelector,button=>{
        const r=button.getBoundingClientRect(),s=getComputedStyle(button);
        const dialog=button.closest('dialog,[role="dialog"],[role="alertdialog"]');
        const surface=dialog?.matches('[data-website-overlay]')?dialog.firstElementChild:dialog;
        return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,vw:innerWidth,vh:innerHeight,radius:parseFloat(s.borderRadius),size:parseFloat(s.width),overflow:surface?surface.scrollWidth-surface.clientWidth:0};
      });
      await page.screenshot({path:path.join(output,name+'.png'),fullPage:false});
      assert.ok(geometry.x>=-1&&geometry.y>=-1&&geometry.right<=geometry.vw+1&&geometry.bottom<=geometry.vh+1,`${name}: close button reachable ${JSON.stringify(geometry)}`);
      assert.ok(geometry.radius<geometry.size/2,`${name}: owner-style square close button`);
      assert.ok(geometry.overflow<=2,`${name}: horizontal dialog overflow ${geometry.overflow}`);
    }
    for(const [route,width,height] of [['/account-dialog-validation',1440,900],['/account-dialog-validation',430,740],['/account-dialog-validation',768,700]]){
      await page.setViewport({width,height});
      async function checkReview(work) {
        await page.waitForSelector('[data-review] details summary');
        const layout=await page.$eval('[data-review]',dialog=>{
          const body=dialog.querySelector('[aria-label="Schedule summary"]').parentElement.parentElement;
          return {title:dialog.querySelector('h2').textContent, extra:body.scrollHeight-body.clientHeight,
            fields:[...dialog.querySelectorAll('textarea')].map(e=>e.checkVisibility()),
            outside:getComputedStyle(dialog.parentElement).overflowY};
        });
        assert.equal(layout.title,'Review '+work+' schedule');
        assert.deepEqual(layout.fields,[false,false]);
        if(width===1440){
          assert.ok(layout.extra<=1,'Collapsed review should fit '+JSON.stringify(layout));
          assert.equal(layout.outside,'hidden');
        }
        await capture('review-'+work+'-'+width,'[aria-label="Close maintenance form"]');
        const notes='[data-review] details:not([data-workshop]) summary';
        await page.click(notes);
        await page.type('textarea[aria-label="Notes"]','Test note');
        await page.click(notes);
        const checklist='[data-workshop] input[type=checkbox]';
        if(await page.$(checklist)){
          assert.equal(await page.$eval(checklist,e=>e.checkVisibility()),false);
          assert.match(await page.$eval('[data-workshop] summary',e=>e.innerText),/Workshop options/);
        }
        await page.click('[data-workshop] summary');
        if(await page.$(checklist)){
          const original=await page.$eval(checklist,e=>e.checked);
          await page.click(checklist);
          assert.equal(await page.$eval(checklist,e=>e.checked),!original);
          await page.click(checklist);
          assert.ok(await page.$('[data-workshop] details summary'));
        }
        assert.ok(await page.$eval('[data-workshop] textarea',e=>e.checkVisibility()));
        await page.click('[data-workshop] summary');
        assert.equal(await page.$eval('textarea[aria-label="Notes"]',e=>e.value),'Test note');
      }
      async function visit(view){await page.goto('http://127.0.0.1:3036'+route+'?view='+view,{waitUntil:'networkidle0',timeout:120000});}
      await visit('owner-cards');
      const dealerCard='article[data-scheduler="dealer"]';
      await page.waitForSelector(dealerCard);
      const cards=await page.$$eval('article[data-scheduler]',els=>els.map(el=>[el.innerText,getComputedStyle(el).backgroundColor]));
      assert.equal(cards.length,2);
      assert.ok(cards.every(([label])=>label.includes('View details') && !label.includes('Usage:') && !label.includes('Scheduled by')));
      assert.equal(cards[0][1],cards[1][1],'Keep the same neutral card surface for both schedulers');
      await page.screenshot({path:path.join(output,'owner-cards-'+width+'.png')});
      for(const [scheduler,name] of [['owner','You'],['dealer','Test dealer']]){
        const card='article[data-scheduler="'+scheduler+'"]';
        const toggle=card+' button[aria-controls][aria-expanded]';
        await page.click(toggle);
        await page.waitForSelector(card+' [aria-label="Maintenance details"]',{visible:true});
        const details=await page.$eval(card+' [aria-label="Maintenance details"]',el=>({
          text:el.innerText,source:[...el.querySelectorAll('dt')].find(dt=>dt.textContent.trim()==='Scheduled by')?.nextElementSibling?.textContent
        }));
        assert.ok(details.text.includes('Usage:') && details.text.indexOf('Usage:')<details.text.indexOf('Scheduled by'));
        assert.equal(details.source,name);
        await page.click(toggle);
        await page.waitForSelector(card+' [aria-label="Maintenance details"]',{hidden:true});
      }
      const manageDealer=()=>page.click(dealerCard+' button[aria-haspopup="dialog"]');
      for (const kind of ['service','checkup']) {
        if(kind==='service')await manageDealer();
        else await page.click('article[data-scheduler="owner"] button[aria-haspopup="dialog"]');
        await clickText('Share');
        const whatsapp='a[href^="https://wa.me/"]';
        await page.waitForSelector(whatsapp);
        const url='http://127.0.0.1:3036'+jobPath;
        const text=await page.$eval(whatsapp,a=>new URL(a.href).searchParams.get('text'));
        assert.ok(text.endsWith(url) && text.includes('Open this '+kind) && !/pin/i.test(text));
        assert.equal(await page.$eval('[role="dialog"] h2',el=>el.textContent),'Share '+kind);
        await page.waitForSelector('svg[aria-label="'+kind+' QR code"]');
        await capture('share-'+kind+'-'+width,'[aria-label="Close sharing"]');
        await page.evaluate(()=>{
          window.testCopy=null;
          Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>window.testCopy=value}});
          HTMLAnchorElement.prototype.click=function(){window.testDownload=this.href};
        });
        await clickText('Copy link');
        await page.waitForFunction(()=>window.testCopy);
        assert.equal(await page.evaluate(()=>window.testCopy),url);
        await page.waitForFunction(()=>document.querySelector('[role="dialog"] [aria-live="polite"]')?.textContent==='Link copied');
        await page.waitForSelector('svg[aria-label="'+kind+' QR code"]');
        await capture('qr-'+kind+'-'+width,'[aria-label="Close sharing"]');
        await page.evaluate(()=>window.testDownload=null);
        await clickText('Download QR code');
        await page.waitForFunction(()=>window.testDownload);
        const png=require('pngjs').PNG.sync.read(Buffer.from((await page.evaluate(()=>window.testDownload)).split(',')[1],'base64'));
        assert.equal(require('jsqr')(new Uint8ClampedArray(png.data),png.width,png.height)?.data,url);
        await page.click('[aria-label="Close sharing"]');
        await page.waitForSelector(whatsapp,{hidden:true});
      }
      await manageDealer();await clickText('Edit');await page.waitForSelector('#maintenance-form-title');
      await page.click('[aria-label="Close maintenance form"]');await manageDealer();await clickText('Cancel schedule');
      await page.waitForSelector('#maintenance-delete-title');
      assert.ok(await page.evaluate(()=>document.body.textContent.includes('schedule created by Test dealer')));
      await page.click('[aria-label="Close delete confirmation"]');
      await visit('owner-schedule');await clickText('Service');await clickText('By usage');
      await page.waitForSelector('input[aria-label="Due usage"]');
      await clickText('Next');
      await page.waitForSelector('input[aria-label="Reminder amount"]');
      assert.ok(await page.$eval('#schedule-unit',el=>getComputedStyle(el).whiteSpace==='nowrap' && el.scrollWidth<=el.clientWidth+1 && el.getBoundingClientRect().right<=el.parentElement.getBoundingClientRect().right+1));
      await clickText('Next');
      const repeat='input[aria-label="Repeat service"]';
      await page.waitForSelector(repeat);
      assert.notEqual(await page.$eval(repeat,el=>getComputedStyle(el).animationName),'none');
      await page.click(repeat);
      assert.equal(await page.$eval(repeat,el=>getComputedStyle(el).animationName),'none');
      await page.click(repeat);
      await clickText('Next');
      async function checkChoices(question, count=2) {
        await page.waitForSelector('#schedule-choice-question');
        assert.equal(await page.$eval('#schedule-choice-question',el=>el.textContent),question);
        const choices = await page.$$eval('[aria-labelledby="schedule-choice-question"] button',buttons=>buttons.map(button=>{
          const icon=button.querySelector('svg').parentElement;
          return Boolean(button.querySelector('small')?.textContent && parseFloat(getComputedStyle(icon).borderTopWidth)>0);
        }));
        assert.deepEqual(choices,Array(count).fill(true));
        assert.equal(await page.$('[aria-labelledby="maintenance-form-title"] [data-primary-action]'),null);
      }
      await checkChoices('Who will complete the work?',3);
      await capture('owner-manager-'+width,'[aria-label="Close maintenance form"]');
      const pinSwitch='input[role="switch"][aria-label="Allow completion with a temporary PIN"]';
      await clickText('Myself');
      await page.waitForSelector('button[aria-label="Email reminder"]');
      assert.equal(await page.$(pinSwitch),null);
      assert.equal(await page.$('button[aria-label="Assign to"]'),null);
      await clickText('Next');
      await page.waitForSelector('[data-review] [aria-label="Schedule summary"]');
      assert.ok(await page.$eval('[aria-label="Schedule summary"]',el=>el.textContent.includes('Assigned to me')));
      assert.equal(await page.$('[data-workshop]'),null);
      await clickText('Back');await clickText('Back');
      await clickText('A team member');
      await page.waitForSelector('button[aria-label="Assign to"]');
      await page.click('button[aria-label="Assign to"]');
      await clickText('Test technician');
      await clickText('Next');await page.waitForSelector('button[aria-label="Email reminder"]');
      assert.equal(await page.$eval('button[aria-label="Email reminder"]',el=>el.textContent.trim()),'Off');
      await clickText('Back');await clickText('Back');await clickText('Dealer or supplier');
      await checkChoices('How should we contact them?');
      await capture('owner-contact-'+width,'[aria-label="Close maintenance form"]');
      await clickText('Email only');await page.waitForSelector('input[type=email]');
      await page.type('input[type=email]','service@example.test');
      assert.equal(await page.$eval(pinSwitch,el=>el.checked),false);
      await clickText('Next');await checkReview('service');
      assert.ok(await page.evaluate(()=>document.body.textContent.includes('Reminder only. This email grants no access.')));
      await clickText('Back');await clickText('Back');await clickText('Inside atASSET');
      await clickText('Select');await clickText('Continue');
      await page.waitForSelector(pinSwitch);
      assert.ok(await page.evaluate(()=>document.body.textContent.includes('Reminders will go to Test dealer.')));
      assert.equal(await page.$('button[aria-label="Email reminder"]'),null);
      assert.equal(await page.$eval(pinSwitch,el=>el.checked),false);
      await capture('pin-choice-'+width,'[aria-label="Close maintenance form"]');
      await clickText('Change reminder');
      assert.equal(await page.$eval('button[aria-label="Email reminder"]',el=>el.textContent.trim()),'Dealer account email');
      await page.click(pinSwitch);await clickText('Next');
      const generatedPin=await page.waitForSelector("[aria-labelledby=maintenance-form-title] output");
      assert.match(await generatedPin.evaluate(el=>el.textContent),/^\d{6}$/);
      await clickText('Next');await page.waitForSelector('textarea[aria-label="Notes"]');
      await clickText('Back');
      await capture('pin-generated-'+width,'[aria-label="Close maintenance form"]');
      const pinSelector='output[aria-label="Temporary PIN"]';
      const first=await page.$eval(pinSelector,el=>el.textContent);
      await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>window.testCopy=value}}));
      await clickText('Copy PIN');
      await page.waitForFunction(()=>document.body.textContent.includes('Copied'));
      assert.equal(await page.evaluate(()=>window.testCopy),first);
      await clickText('Generate new PIN');
      assert.notEqual(await page.$eval(pinSelector,el=>el.textContent),first);
      await clickText('Back');
      assert.equal(await page.$eval(pinSwitch,el=>el.checked),true);
      await page.click(pinSwitch);await clickText('Next');
      await page.waitForSelector('textarea[aria-label="Notes"]');
      assert.equal(await page.$(pinSelector),null);
      await clickText('Back');
      assert.equal(await page.$eval(pinSwitch,el=>el.checked),false);
      await visit('owner-schedule');await clickText('Checkup');await clickText('By usage');
      await clickText('Next');await clickText('Next');await clickText('Next');
      await checkChoices('Who will complete the work?',3);
      await clickText('Dealer or supplier');
      await checkChoices('How should we contact them?');
      await clickText('Email only');await page.waitForSelector('input[type=email]');
      await page.type('input[type=email]','checkup@example.test');
      await page.click(pinSwitch);
      assert.equal(await page.$eval(pinSwitch,el=>el.checked),true);
      await page.type('input[type=email]','s');
      assert.equal(await page.$eval(pinSwitch,el=>el.checked),false,'Changing the recipient requires fresh PIN consent');
      await page.click(pinSwitch);await clickText('Next');
      await page.waitForSelector(pinSelector);
      assert.ok(await page.evaluate(()=>document.body.textContent.includes('only for this checkup')));
      await clickText('Next');await checkReview('checkup');
      assert.ok(await page.evaluate(()=>document.body.textContent.includes('The workshop can complete this job using the temporary PIN.')));
      console.log('PASS owner maintenance slides at '+width);
      await visit('cost');await page.waitForFunction(()=>document.body.textContent.includes('Example maintenance supplier'));
      await capture(`cost-${width}`,'[role="dialog"] button[aria-label="Close dealer or supplier cost decision"]');
      await page.click('[role="dialog"] button[aria-label="Close dealer or supplier cost decision"]');await page.waitForFunction(()=>document.body.textContent.includes('Dialog closed'));
      await visit('correction');await clickText('Update serial number');await capture(`correction-${width}`,'[aria-label="Close correction form"]');
      await visit('schedule');await clickText('Service');await capture(`schedule-trigger-${width}`,'[aria-label="Close maintenance trigger selection"]');
      await clickText('By date');await capture(`schedule-form-${width}`,'[aria-label="Close maintenance form"]');
      await clickText('Next');
      await page.waitForSelector('input[aria-label="Reminder amount"]');
      await capture(`schedule-reminder-${width}`,'[aria-label="Close maintenance form"]');
      await page.click('button[aria-label="Reminder unit"]');
      await page.waitForSelector('[role="option"]');
      await page.click('[role="option"]:nth-child(2)');
      assert.equal(await page.$eval('button[aria-label="Reminder unit"]',el=>el.textContent.trim()),'weeks');
      await page.$eval('input[aria-label="Reminder amount"]',el=>{const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;setter.call(el,'-1');el.dispatchEvent(new Event('input',{bubbles:true}));});
      await clickText('Next');
      assert.ok(await page.$('input[aria-label="Reminder amount"]'),'Invalid reminder cannot advance');
      await page.$eval('input[aria-label="Reminder amount"]',el=>{const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;setter.call(el,'7');el.dispatchEvent(new Event('input',{bubbles:true}));});
      await clickText('Next');await page.click('input[aria-label="Repeat service"]');
      await page.waitForSelector('input[aria-label="Repeat interval"]');
      await capture(`schedule-repeat-${width}`,'[aria-label="Close maintenance form"]');
      await clickText('Next');
      await clickText('My business');
      await page.waitForSelector('button[aria-label="Email reminders"]');
      assert.equal(await page.$('button[aria-label="Assign to"]'),null);
      await clickText('Back');await clickText('A team member');
      await page.waitForSelector('button[aria-label="Assign to"]');
      await page.click('button[aria-label="Assign to"]');
      await clickText('Test technician');
      assert.equal(await page.$('button[aria-label="Email reminders"]'),null);
      await clickText('Next');await page.waitForSelector('button[aria-label="Email reminders"]');
      assert.equal(await page.$eval('button[aria-label="Email reminders"]',el=>el.textContent.trim()),'Off');
      await page.click('button[aria-label="Email reminders"]');
      await clickText('Enter email address');
      await page.type('input[type="email"]','tech@example.test');
      await capture(`schedule-recipient-${width}`,'[aria-label="Close maintenance form"]');
      await clickText('Next');await checkReview('service');
      await capture(`schedule-notes-${width}`,'[aria-label="Close maintenance form"]');
      await clickText('Back');
      await page.waitForSelector('input[type="email"]');
      assert.equal(await page.$eval('input[type="email"]',el=>el.value),'tech@example.test');
      await clickText('Back');await page.waitForSelector('button[aria-label="Assign to"]');
      assert.equal(await page.$eval('button[aria-label="Assign to"]',el=>el.textContent.trim()),'Test technician');
      await clickText('Back');
      assert.ok(await page.evaluate(()=>document.body.innerText.includes('My business')));
      await clickText('Back');assert.ok(await page.$('input[aria-label="Repeat interval"]'),'Back preserves repeat settings');
      await page.click('[aria-label="Close maintenance form"]');await clickText('Keep editing');
      assert.ok(await page.$('input[aria-label="Repeat interval"]'));
      await page.click('[aria-label="Close maintenance form"]');await clickText('Discard changes');
      await page.waitForFunction(()=>document.body.textContent.includes('Dialog closed'));
      await visit('schedule');await clickText('Checkup');await clickText('By usage');
      await page.waitForSelector('input[aria-label="Due usage"]');
      await capture(`schedule-usage-${width}`,'[aria-label="Close maintenance form"]');
      await page.keyboard.press('Escape');await page.waitForFunction(()=>document.body.textContent.includes('Dialog closed'));

      await visit('tracker-app');await page.waitForSelector('button[aria-label^="Manage 2023"]');await page.click('button[aria-label^="Manage 2023"]');
      await capture(`tracker-manage-${width}`,'[aria-label="Close tracking management"]');
      assert.equal(await page.$('[data-manage-action="whatsapp"]'),null);
      assert.equal(await page.$('[data-manage-action="maintenanceReports"]'),null);
      const backToManage=async()=>{
        await clickText('Back');
        await page.waitForSelector('[data-manage-action="stopTracking"]',{visible:true});
      };
      if(await page.$('[data-manage-action="contactOwner"]')){
        await page.click('[data-manage-action="contactOwner"]');
        for(const action of ['whatsapp','phone','email'])await page.waitForSelector('[data-manage-action="'+action+'"]',{visible:true});
        await backToManage();
      }
      await page.click('[data-manage-action="reports"]');
      await page.waitForSelector('[data-manage-action="maintenanceReports"]',{visible:true});
      await backToManage();
      await page.click('[aria-label="Close tracking management"]');
      await page.click('[aria-label="View maintenance history"]');
      await capture(`tracker-history-${width}`,'[aria-label="Close maintenance history"]');
      assert.equal(await page.$eval('#maintenance-history-title',n=>n.textContent),'Asset history');
      assert.ok(await page.evaluate(()=>document.body.textContent.includes('Completed service fixture')),'History records appear immediately');
      await page.evaluate(()=>[...document.querySelectorAll('summary')].find(n=>n.textContent.includes('Completed service fixture')).click());
      assert.ok(await page.evaluate(()=>document.body.textContent.includes('Mechanic: Gerald')));
      assert.ok(await page.evaluate(()=>!document.body.textContent.includes('Completed by Gerald')),'Do not repeat mechanic attribution');
      await page.type('[aria-label^="Search maintenance history"]','no-such-record');
      await page.waitForFunction(()=>document.body.textContent.includes('No matching records'));
      await clickText('Reset filters');
      assert.ok(await page.evaluate(()=>document.body.textContent.includes('Completed service fixture')));
      await clickText('Problems & notes');
      assert.ok(await page.evaluate(()=>document.body.textContent.includes('Oil leak fixture')));
      assert.ok(await page.evaluate(()=>!document.body.textContent.includes('Completed service fixture')));
      await clickText('All');
      await page.select('[aria-label="History date range"]','custom');
      await page.waitForSelector('[aria-label^="Maintenance history from date"]');
      await page.select('[aria-label="History date range"]','all');
      await page.click('[aria-label="Close maintenance history"]');
      await page.waitForSelector('[class*="openProblemsButton"]');
      await page.click('[class*="openProblemsButton"]');
      await page.waitForSelector('#maintenance-history-title');
      assert.ok(await page.evaluate(()=>document.body.textContent.includes('Open problems')));
      assert.ok(await page.evaluate(()=>!document.body.textContent.includes('Completed service fixture')));
      await page.click('[aria-label="Close maintenance history"]');
      const savedProblems=data.asset.loggedProblems;
      data.asset.loggedProblems=[];
      await page.click('[aria-label="View maintenance history"]');
      await page.waitForSelector('#maintenance-history-title');
      await clickText('Problems & notes');
      assert.ok(await page.evaluate(()=>document.body.textContent.includes('No problems or notes yet')));
      assert.ok(await page.evaluate(()=>!document.body.textContent.includes('No matching records')));
      await capture(`tracker-history-empty-${width}`,'[aria-label="Close maintenance history"]');
      data.asset.loggedProblems=savedProblems;
      const share = 'dialog[open]:has(input[aria-label="Showroom link"])';
      async function verifyShowroomSharing(side) {
        await page.waitForSelector(share);
        const info = await page.$eval(share, dialog => {
          const actions = [...dialog.querySelectorAll('strong')];
          const address = dialog.querySelector('input');
          return {
            title:dialog.querySelector('h2').textContent,
            actions:actions.map(node=>node.textContent),
            hrefs:[...dialog.querySelectorAll('a')].map(a=>decodeURIComponent(a.href)),
            url:address.value, readOnly:address.readOnly,
            overflow:dialog.scrollWidth-dialog.clientWidth,
          };
        });
        assert.equal(info.title,'Share showroom');
        assert.deepEqual(info.actions,['WhatsApp','Email','Copy link']);
        assert.ok(info.readOnly && info.url.endsWith('/showroom/example') && info.overflow<=2,JSON.stringify(info));
        assert.ok(info.hrefs.length===2 && info.hrefs.every(href=>href.includes(info.url)));
        assert.ok(info.hrefs[0].startsWith('https://wa.me/') && info.hrefs[1].startsWith('mailto:'));
        await page.screenshot({path:path.join(output,'showroom-share-'+side+'-'+width+'.png')});
      }
      await visit('public-showroom');
      await page.waitForSelector('[aria-label="Showroom listings"] article');
      assert.equal(await page.$('#showroom-inventory-title'), null);
      assert.ok(await page.$('h1'));
      assert.ok(await page.$('a[href^="https://wa.me/27123456789"]'));
      await page.evaluate(()=>document.fonts.ready);
      assert.ok(await page.$('h1 a[href="https://example.com/"]'));
      assert.ok(await page.$('footer a[href="/valuation"]'));
      assert.ok(await page.$('button[aria-label="Share showroom"]'));
      assert.equal(await page.$('[aria-controls="showroom-introduction"]'),null);
      const contactPanel = '[aria-label="Seller contact details"]';
      assert.deepEqual(await page.$$eval(contactPanel+' a', links => links.map(link =>
        [link.querySelector('small').textContent, link.getAttribute('href')])), [
        ['Location','https://www.google.com/maps/search/?api=1&query=Example%20town'],
        ['Phone','tel:0123456789'],
        ['Email','mailto:seller@example.com'],
      ]);
      const controls = '[data-website-zoom-host="showroom"] [data-site-workspace-zoom-controls]';
      await page.waitForSelector(controls);
      assert.equal(await page.$$eval(controls+' button',buttons=>buttons.length),3);
      await page.screenshot({path:path.join(output,'showroom-public-'+width+'.png'),fullPage:true});
      await page.evaluate(() => Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
        writeText: async url => {window.copiedPublicAddress = url;}
      }}));
      advertEvents.length = 0;
      await page.$eval('article button[aria-label="Share listing"]', b=>b.click());
      const marketShare = 'dialog[open][aria-labelledby="advert-share-title"]';
      await capture('showroom-marketplace-share-'+width, marketShare+' [data-modal-close]');
      assert.deepEqual(await page.$$eval(marketShare+' button', buttons=>buttons.slice(1,5).map(b=>b.textContent.trim())), ['WhatsApp','Facebook','Copy link','Create Ad']);
      await page.click(marketShare+' button[aria-controls="advert-direct-link"]');
      const direct = marketShare+' input[aria-label="Direct link"]';
      await page.waitForSelector(direct,{visible:true});
      await clickText('Copy link');
      await page.waitForFunction(sel=>window.copiedPublicAddress===document.querySelector(sel).value,{},direct);
      await page.keyboard.press('Escape');
      await page.waitForSelector(marketShare,{hidden:true});
      assert.equal(advertEvents.length,1);
      assert.equal(advertEvents[0].metric,'shares');
      assert.equal(advertEvents[0].source,'showroom');
      if (width === 1440) {
        const layout = await page.evaluate(() => {
          const rail = document.querySelector('[aria-label="Showroom filters"]');
          const search = rail.querySelector('input').closest('label').getBoundingClientRect();
          const chat = document.querySelector('a[href^="https://wa.me/"]').getBoundingClientRect();
          const name = document.querySelector('h1').getBoundingClientRect();
          const seller = document.querySelector('h1').closest('section').getBoundingClientRect();
          const cards = [...document.querySelectorAll('[aria-label="Showroom listings"] article')];
          const results = cards[0].closest('section').getBoundingClientRect();
          return { left:rail.getBoundingClientRect().left, sellerLeft:seller.left,
            rightGap:results.right-seller.right,
            aligned:Math.abs(search.top-cards[0].getBoundingClientRect().top),
            chatBesideName:chat.left >= name.right-1 && chat.bottom <= seller.bottom,
            widths:cards.map(card => card.getBoundingClientRect().width / results.width)};
        });
        assert.ok(Math.abs(layout.left) <= 2 && layout.aligned <= 2, JSON.stringify(layout));
        assert.ok(Math.abs(layout.sellerLeft) <= 2 && Math.abs(layout.rightGap) <= 2 && layout.chatBesideName, JSON.stringify(layout));
        // Simulate the extra canvas space available at reduced browser zoom.
        const columnCounts = await page.$eval('[aria-label="Showroom listings"] article', card => {
          const grid = card.parentElement;
          const results = card.closest('section');
          const before = results.style.cssText;
          try {
            // The fixture viewport is fixed at 1440px. Allow the test panel
            // to exceed its parent track, as it would on a wider canvas.
            results.style.maxWidth = 'none';
            results.style.boxSizing = 'content-box';
            return [1579,1580,2089,2090].map(width => {
              results.style.width = width + 'px';
              return [Math.round(parseFloat(getComputedStyle(results).width)),
                getComputedStyle(grid).gridTemplateColumns.split(' ').length];
            });
          } finally {
            results.style.cssText = before;
          }
        });
        assert.deepEqual(columnCounts, [[1579,3],[1580,4],[2089,4],[2090,5]]);
        assert.ok(layout.widths.length === 2 && layout.widths.every(w => w > 0 && w < .35), JSON.stringify(layout));
        assert.ok(await page.$eval('footer', footer => footer.textContent.includes('What’s your machinery worth?') && footer.scrollWidth <= footer.clientWidth + 2));
        assert.ok(await page.$eval('[aria-label="Showroom filters"]', el => !['auto','scroll'].includes(getComputedStyle(el).overflowY)));
        assert.equal(await page.$('[aria-label="Marketplace distance radius"]'),null);
        const rating = 'button[aria-label="Filter by deal rating"]';
        await page.click(rating);
        await page.waitForSelector('[role="listbox"][aria-label="Filter by deal rating"] [role="option"]');
        await page.$$eval('[role="listbox"][aria-label="Filter by deal rating"] [role="option"]', options => options.find(item => item.textContent.trim()==='Good value').click());
        await page.waitForFunction(sel => document.querySelector(sel)?.textContent.includes('Good value'), {}, rating);
        await page.click('button[aria-label="Share showroom"]');
        await verifyShowroomSharing('public');
        await clickText('Copy link');
        await page.waitForFunction(()=>window.copiedPublicAddress?.endsWith('/showroom/example'));
        await page.keyboard.press('Escape');
        await page.waitForSelector(share,{hidden:true});
        await page.$eval(controls, bar=>bar.querySelectorAll('button')[1].click());
        const slider = 'dialog[open] #website-zoom-slider';
        await page.waitForSelector(slider);
        const scale = await page.$eval(slider, input=>input.valueAsNumber);
        await page.click('dialog[open] [aria-label="Increase page size"]');
        await page.waitForFunction((sel,n)=>document.querySelector(sel).valueAsNumber>n,{},slider,scale);
        await clickText('Fit to screen');
        await page.waitForFunction(sel=>document.querySelector(sel).dataset.zoomPreference==='auto',{},controls);
        await page.click('dialog[open] [aria-label="Close page size"]');
        await page.waitForSelector(slider,{hidden:true});
        await visit('public-showroom-long');
        const more = '[aria-controls="showroom-introduction"]';
        await page.waitForSelector(more);
        const collapsedHeight = await page.$eval('#showroom-introduction', el=>el.clientHeight);
        await page.click(more);
        await page.waitForFunction(height=>document.querySelector('#showroom-introduction').clientHeight > height,{},collapsedHeight);
        await page.click(more);
        await page.waitForFunction(height=>document.querySelector('#showroom-introduction').clientHeight === height,{},collapsedHeight);
        await visit('public-showroom-minimal');
        assert.equal(await page.$(contactPanel), null);
        await page.waitForSelector('button[aria-label="Share showroom"]');
        assert.equal(await page.$('#showroom-introduction, h1 a, a[href^="https://wa.me/"]'),null);
        assert.ok(await page.$('footer a[href="/valuation"]'));
      }
      for (const role of ['dealer','middleman']) {
        await visit('creator-'+role);
        const manual = '[data-source="manual"]';
        await page.waitForSelector(manual,{visible:true});
        const cards = await page.$$eval('[data-source="manual"],[data-source="asset"],[data-source="estimate"]',items=>items.map(el=>({
          heading:el.querySelector('strong').textContent,
          radio:getComputedStyle(el,'::after').content,
          width:el.getBoundingClientRect().width,
          href:el.getAttribute('href'),
        })));
        assert.deepEqual(cards.map(card=>card.heading),role==='dealer' ? ['Manual entry','Asset Register','Value Asset'] : ['Manual entry','Value Asset']);
        assert.ok(cards.every(card=>card.radio==='none' && Math.abs(card.width-cards[0].width)<1));
        assert.ok(cards.at(-1).href);
        if(role==='dealer')assert.equal(cards[1].href,null);
        await page.screenshot({path:path.join(output,'creator-'+role+'-'+width+'.png')});
        await page.click('button[aria-label="Switch to Advert Template"]');
        const backToCreator = 'button[aria-label="Switch to Create Advert"]';
        await page.waitForSelector(backToCreator,{visible:true});
        await page.click(backToCreator);
        await page.waitForSelector(manual,{visible:true});
        // Changing source retains the current draft until the user explicitly replaces it.
        const replaceFixtureDraft = async expectedTitle => {
          const prompt='dialog[open][aria-labelledby="unfinished-title"]';
          await page.waitForSelector(prompt,{visible:true});
          assert.equal(await page.$eval(prompt+' #unfinished-draft strong',node=>node.textContent),expectedTitle);
          await clickText('Start new advert');
          await page.waitForSelector(prompt,{hidden:true});
        };
        if(role==='dealer'){
          const entry=page.url();
          const pick=async selector=>{
            await page.waitForSelector(selector,{visible:true});
            await page.click(selector);
          };
          const assetSearch='input[aria-label="Search assets"]';
          const clientSearch='input[aria-label="Search clients or businesses"]';
          for(const kind of ['business','client']){
            await pick('[data-source="asset"]');
            await pick('[data-manage-kind="'+kind+'"]:enabled');
            if(kind==='client'){
              await page.waitForSelector(clientSearch);
              await page.type(clientSearch,'Farm');
              await pick('button[data-asset-choice-row]');
              await page.waitForSelector(assetSearch);
              await clickText('Back');
              await page.waitForSelector(clientSearch);
              assert.equal(await page.$eval(clientSearch,el=>el.value),'Farm');
              await pick('button[data-asset-choice-row]');
            }
            await page.waitForSelector(assetSearch);
            await page.type(assetSearch,'SN123');
            await pick('label[data-asset-choice-row]');
            await pick('[data-asset-choice-action="primary"]:enabled');
            if (kind==='client') await replaceFixtureDraft('Shop loader');
            await page.waitForSelector('input[aria-label="Listing title"]',{visible:true});
            assert.equal(page.url(),entry);
            assert.equal(await page.$eval('input[aria-label="Listing title"]',el=>el.value),kind==='business'?'Shop loader':'Farm tractor');
            await clickText('Change source');
          }
        }
        await page.click(manual);
        if (role==='dealer') await replaceFixtureDraft('Farm tractor');
        await page.waitForFunction(()=>Array.from(document.querySelectorAll('h2')).some(h=>h.textContent==='Advert details'));
      }
      await visit('showroom');
      const toolbar = '[aria-label="Showroom actions"]';
      await page.waitForSelector(toolbar);
      assert.deepEqual(await page.$$eval(toolbar+' button', buttons=>buttons.map(b=>b.textContent.trim())), ['+ Create advert','Manage showroom','Open showroom']);
      assert.equal(await page.$('[aria-label="Showroom summary"]'), null);
      await page.evaluate(()=>document.fonts.ready);
      const ratingLabel = await page.$eval('[aria-label="Your live adverts"] article span[title]', label => ({
        text: label.textContent, background: getComputedStyle(label).backgroundColor,
      }));
      assert.match(ratingLabel.text, /Good value/);
      assert.equal(ratingLabel.background, 'rgba(0, 0, 0, 0)');
      const analytics = '[aria-label="Your live adverts"] button[title="View advert analytics"]';
      await page.waitForSelector(analytics);
      assert.ok(await page.$eval('button[aria-label^="Analytics period"]', button => {
        const icon = button.parentElement.parentElement.querySelector('svg');
        const copy = button.querySelector('span span');
        return icon.getBoundingClientRect().right < copy.getBoundingClientRect().left;
      }), 'The calendar must clear the date label');
      assert.match(await page.$eval(analytics,b=>b.innerText), /12\s*views/);
      await page.screenshot({path:path.join(output,'showroom-manager-'+width+'.png'),fullPage:true});
      await page.$eval(analytics,b=>b.click());
      await capture('advert-analytics-'+width,'[aria-label="Close advert analytics"]');
      assert.deepEqual(await page.$$eval('dialog[open] tbody tr:first-child td',cells=>cells.map(c=>c.innerText)),['12','3','1']);
      await page.keyboard.press('Escape');
      await page.waitForSelector('[aria-label="Close advert analytics"]',{hidden:true});
      await page.$eval('button[aria-label^="Analytics period"]',b=>b.click());
      await clickText('Last 7 days');
      await page.waitForFunction(sel=>/0\s*views/.test(document.querySelector(sel)?.innerText ?? ''),{},analytics);
      await clickText('Open showroom');
      const introClose = '[aria-label="Close showroom introduction"]';
      await capture('showroom-intro-'+width, introClose);
      await page.$eval(introClose, close => {
        Object.defineProperty(navigator, 'clipboard', {configurable:true,value:{
          writeText: async url => { window.copiedShowroom = url; }
        }});
        const dialog = close.closest('[role="dialog"]');
        [...dialog.querySelectorAll('button')].find(b=>b.textContent.trim()==='Copy link').click();
      });
      await page.waitForFunction(()=>window.copiedShowroom?.endsWith('/showroom/example'));
      await clickText('Keep managing');
      await page.waitForSelector(introClose, {hidden:true});
      async function verifyManagementTiles(labels) {
        const tiles = await page.$eval('[data-management-tiles]', grid =>
          [...grid.children].map(el => ({
            label: el.querySelector('strong').textContent,
            top: el.offsetTop,
            width: el.offsetWidth,
            overflow: el.scrollWidth - el.clientWidth,
            stacked: el.querySelector('svg').getBoundingClientRect().bottom <= el.querySelector('strong').getBoundingClientRect().top,
          })));
        assert.deepEqual(tiles.map(t => t.label), labels);
        assert.ok(tiles.every(t => t.overflow <= 2), JSON.stringify(tiles));
        if (width === 1440) {
          assert.ok(tiles.every(t => t.stacked && t.top === tiles[0].top && Math.abs(t.width - tiles[0].width) <= 1), JSON.stringify(tiles));
        }
      }
      const showroomActions = ['Showroom details', 'Public link', 'Visibility', 'Share showroom'];
      await clickText('Manage showroom');
      await capture(`showroom-overview-${width}`, 'dialog[open] [aria-label="Close manage showroom"]');
      await verifyManagementTiles(showroomActions);
      const overview = await page.$eval('dialog[open] [data-editor="overview"]', section => {
        const actions = [...section.querySelectorAll('button')];
        const remove = actions.pop();
        return {
          count: section.textContent.match(/\d+ live adverts?/)?.[0],
          heights: actions.map(button => button.offsetHeight),
          arrows: actions.map(button => getComputedStyle(button, '::after').content),
          locked: remove.disabled && getComputedStyle(remove).opacity === '1',
          overflow: section.scrollWidth - section.clientWidth,
        };
      });
      assert.ok(overview.count && overview.locked && overview.overflow <= 2, JSON.stringify(overview));
      assert.equal(overview.heights.length, 4);
      await clickText('Share showroom');
      await verifyShowroomSharing('manager');
      if(width===1440){
        await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
          writeText:async()=>{throw new Error('Clipboard unavailable');}
        }}));
        await clickText('Copy link');
        await page.waitForFunction(sel=>{
          const input=document.querySelector(sel+' input');
          return document.activeElement===input && input.selectionStart===0 && input.selectionEnd===input.value.length;
        },{},share);
      }
      await page.keyboard.press('Escape');
      await page.waitForSelector(share,{hidden:true});
      assert.ok(await page.$('dialog[open] [data-editor="overview"]'));
      assert.equal(await page.$('dialog[open] a[href*="ad-studio"]'), null);
      assert.ok(Math.max(...overview.heights) - Math.min(...overview.heights) <= 1);
      assert.ok(overview.arrows.every(value => value === 'none' || value === 'normal'));
      await clickText('Showroom details');
      await capture(`showroom-details-${width}`, 'dialog[open] [aria-label="Close showroom details"]');
      const detailsSelector = 'dialog[open] [data-editor="details"]';
      const detailsLayout = await page.$eval(detailsSelector, el => {
        const input = el.querySelector('textarea');
        return [el.scrollWidth - el.clientWidth, input.maxLength, input.placeholder, input.offsetWidth / el.querySelector('footer').offsetWidth, el.querySelector('footer [data-keyboard-action]').disabled];
      });
      assert.ok(detailsLayout[0] <= 2 && detailsLayout[3] > .97, JSON.stringify(detailsLayout));
      assert.equal(detailsLayout[1], 500);
      assert.match(detailsLayout[2], /Tell buyers/);
      assert.ok(detailsLayout[4]);
      const introField = detailsSelector + ' textarea';
      await page.click(introField);
      await page.waitForSelector(introField + ':focus');
      await page.$eval(introField, field => {
        const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
        setter.call(field, 'Farm');
        field.dispatchEvent(new InputEvent('input', { bubbles: true, data: 'Farm', inputType: 'insertText' }));
      });
      await page.waitForFunction(selector => {
        const editor = document.querySelector(selector);
        return editor?.querySelector('textarea')?.value === 'Farm'
          && editor.textContent.includes('4 / 500')
          && editor.querySelector('footer [data-keyboard-action]')?.disabled === false;
      }, {timeout: 5000}, detailsSelector).catch(async err => {
        console.log('Introduction editor state', await page.$eval(detailsSelector, el => ({
          value: el.querySelector('textarea').value, text: el.textContent, footer: el.querySelector('footer').innerHTML,
        })));
        throw err;
      });
      if(width===1440){
        expectShowroomSave = true;
        await clickText('Save changes');
        const confirmation = 'dialog[open] [data-saved="true"]';
        await page.waitForSelector(confirmation);
        assert.equal(expectShowroomSave,false);
        assert.ok(await page.$eval(confirmation, el=>el.textContent.includes('Saved') && el.closest('button').textContent.includes('Showroom details')));
        assert.ok(await page.evaluate(()=>!document.body.textContent.includes('Changes saved.')));
        await page.waitForSelector(confirmation,{hidden:true,timeout:6000});
      } else {
        await clickText('Back');
      }
      await clickText('Public link');
      await capture(`showroom-link-${width}`, 'dialog[open] [aria-label="Close public showroom link"]');
      assert.ok(await page.$('dialog[open] #showroom-public-link'));
      await clickText('Back');
      await clickText('Visibility');
      await capture(`showroom-visibility-${width}`, 'dialog[open] [aria-label="Close showroom visibility"]');
      const visibility = 'dialog[open] input[name="showroom-visibility"]';
      const saveVisibility = 'dialog[open] footer [data-keyboard-action]';
      assert.equal(await page.$eval(visibility + ':checked', el => el.value), 'public');
      assert.ok(await page.$eval(saveVisibility, el => el.disabled));
      await page.$eval(visibility + '[value="private"]', el => el.closest('label').click());
      await page.waitForFunction(sel => document.querySelector(sel)?.disabled === false, {}, saveVisibility);
      assert.equal(await page.$eval(visibility + ':checked', el => el.value), 'private');
      await page.$eval(visibility + '[value="public"]', el => el.closest('label').click());
      await page.waitForFunction(sel => document.querySelector(sel)?.disabled, {}, saveVisibility);
      await clickText('Back');
      await page.click('dialog[open] [aria-label="Close manage showroom"]');
      await clickText('Manage advert');
      await capture(`showroom-${width}`,'[aria-label="Close advert manager"]');
      await verifyManagementTiles(['Edit advert', 'Preview & download', 'Open Marketplace', 'Share advert']);
      await clickText('Preview & download');
      const preview = 'dialog[open][aria-label="Advert preview"]';
      await page.waitForSelector(preview + ' img[src^="blob:"]');
      await capture('advert-preview-' + width, preview + ' [data-modal-close]');
      assert.deepEqual(await page.$$eval(preview + ' footer button', buttons => buttons.map(b => b.textContent.trim())), ['Back', 'Download PNG']);
      await page.click(preview + ' footer button');
      await page.waitForSelector(preview, {hidden:true});
      await clickText('Share advert');
      const advertShare = 'dialog[open][aria-labelledby="advert-share-title"]';
      await capture('advert-share-' + width, advertShare + ' [data-modal-close]');
      const directLink = advertShare + ' #advert-direct-link';
      assert.ok(await page.$eval(directLink, input => input.hidden && input.readOnly && input.value.includes('fixture-listing')));
      await clickText('Show link');
      await page.waitForSelector(directLink, {visible:true});
      await clickText('Hide link');
      await page.waitForSelector(directLink, {hidden:true});
      if (width === 1440) {
        await clickText('Copy link');
        await page.waitForFunction(sel => {
          const input = document.querySelector(sel);
          return !input.hidden && input.selectionEnd === input.value.length;
        }, {}, directLink);
      }
      await page.click(advertShare + ' [data-modal-close]');
      await page.waitForSelector(advertShare, {hidden:true});
      if (width === 1440) {
        for (const role of ['dealer','middleman','restricted']) {
          await visit('showroom-' + role);
          await clickText('Manage showroom');
          await page.waitForSelector('dialog[open] [data-editor="overview"]');
          await verifyManagementTiles(role === 'restricted' ? showroomActions : [...showroomActions, 'Advert template']);
          await page.screenshot({path:path.join(output,'showroom-overview-'+role+'.png')});
          const links = await page.$$eval('dialog[open] a', nodes => nodes.map(el => el.getAttribute('href')));
          assert.deepEqual(links, role === 'restricted' ? [] : ['/' + role + '/ad-studio?mode=template']);
        }
      }
      console.log(`PASS real account dialogs at ${width}x${height}`);
    }
    // Cover the shared tracking card from phone to desktop. The three primary actions,
    // long asset title and recurring schedule reproduce the reported layout pressure.
    for (const width of [1920,1440,1024,768,430]) {
      await page.setViewport({width,height:1080});
      await page.goto('http://127.0.0.1:3036/account-dialog-validation?view=tracker',{waitUntil:'networkidle0',timeout:120000});
      await page.waitForSelector('button[aria-label^="Manage 2023"]');
      await page.evaluate(()=>document.fonts.ready);
      const result=await page.evaluate(()=>{
        const card=document.querySelector('article[data-tracker-card="open"]');
        const header=card.querySelector('[class*="invoiceHeader"]');
        const bounds=card.getBoundingClientRect();
        const targets=[header,...header.querySelectorAll('button,a,[class*="invoiceValueBlock"]'),...card.querySelectorAll('dl div')];
        const clipped=targets.filter(el=>{const r=el.getBoundingClientRect();return r.left<bounds.left-2||r.right>bounds.right+2||el.scrollWidth>el.clientWidth+2;}).map(el=>el.textContent.trim());
        const cutValues=[...card.querySelectorAll('dl dd')].filter(el=>el.scrollHeight>el.clientHeight+2).map(el=>el.textContent);
        if(!card.querySelector('[aria-label="View maintenance history"]')) throw Error('Missing maintenance history');
        const actionRects=[...header.querySelectorAll('[data-tracker-actions] :is(button,a)')].map(el=>el.getBoundingClientRect());
        const overlaps=actionRects.some((r,i)=>actionRects.slice(i+1).some(s=>r.left<s.right&&r.right>s.left&&r.top<s.bottom&&r.bottom>s.top));
        card.scrollIntoView({block:'start'});
        const labels=[...header.querySelectorAll('[data-tracker-actions] button')].map(b=>b.textContent.trim());
        const [primary,details,manage]=actionRects;
        const equal=actionRects.every(r=>Math.abs(r.height-primary.height)<1 && Math.abs(r.width-primary.width)<1);
        const stacked=details && manage && primary.bottom<=details.top && Math.abs(primary.left-details.left)<1 &&
          Math.abs(primary.right-manage.right)<1 && Math.abs(details.width-manage.width)<1 &&
          actionRects.every(r=>Math.abs(r.height-primary.height)<1);
        return {clipped,cutValues,overlaps,labels,actions:actionRects.length,aligned:equal||stacked,
          compactActions:actionRects.every(r=>r.height<=96),viewportFits:bounds.left>=-2&&bounds.right<=innerWidth+2};

      });
      await page.screenshot({path:path.join(output,`tracking-card-website-${width}.png`),fullPage:false});
      assert.equal(result.viewportFits,true,`Tracking card must fit viewport at ${width}`);
      assert.deepEqual(result.clipped,[],`Tracking card overflow at ${width}`);
      assert.deepEqual(result.cutValues,[],`Tracking detail values clipped at ${width}`);
      assert.equal(result.overlaps,false,`Tracking actions overlap at ${width}`);
      assert.equal(result.aligned,true,`Tracking actions must be equal or span the two secondary buttons at ${width}`);
      assert.equal(result.compactActions,true,`Tracking actions must remain compact at ${width}`);
      assert.equal(result.actions,3);
      assert.deepEqual(result.labels,['Complete service','Hide details','Manage']);
      await page.click('article[data-tracker-card="open"] button[aria-label^="Manage 2023"]');
      await page.waitForSelector('[data-manage-action="details"]',{visible:true});
      assert.equal(await page.$eval('[data-manage-action="details"] strong',el=>el.textContent),'View asset');
      await page.click('[aria-label="Close tracking management"]');
      console.log(`PASS expanded website tracking card at ${width}px`);
    }
    // Regression for desktop Leads nested inside a narrower outer card.
    for (const width of [1920,1440,1024,768,430]) {
      await page.setViewport({width,height:1080});
      await page.goto('http://127.0.0.1:3036/account-dialog-validation?view=leads',{waitUntil:'networkidle0',timeout:120000});
      const summary = await page.$eval('[aria-label="Shared asset summary"]', section =>
        [...section.querySelectorAll('button')].map(button => ({
          title: button.querySelector('[class*="heroSummaryTitle"]').textContent,
          count: Number(button.querySelector('strong').textContent),
        })));
      assert.deepEqual(summary.map(item => item.title), ['New', 'Viewed', 'All shared']);
      assert.deepEqual(summary.map(item => item.count), [0, 2, 2]);
      assert.equal(await page.$('[class*="leadResultSummary"]'), null, 'Shared Assets should list cards directly below the toolbar');
      assert.equal(await page.evaluate(() => [...document.querySelectorAll('button')].some(button => button.textContent.trim() === 'Mark handled')), false);
      await page.$eval('[aria-label="Shared asset summary"] button:nth-child(2)', button => button.click());
      await page.waitForFunction(() => document.querySelector('[aria-label="Shared asset summary"] button:nth-child(2)')?.getAttribute('aria-pressed') === 'true');
      assert.equal(await page.$$eval('[class*="leadStack"] a[href^="/leads?"]', cards => cards.length), summary[1].count);
      await page.$eval('[aria-label="Shared asset summary"] button:nth-child(3)', button => button.click());
      const openLink = 'a[href="/leads?asset=fixture-lead"]';
      assert.equal(await page.$eval(openLink, link => link.textContent.trim()), 'Open');
      // Direct the verified destination to the isolated detail fixture in the new tab.
      const inboxUrl = page.url();
      const detailUrl = inboxUrl.replace('view=leads', 'view=lead-detail');
      await page.$eval(openLink, (link, url) => { link.href = url; }, detailUrl);
      const [target] = await Promise.all([
        browser.waitForTarget(target => target.url() === detailUrl && target.opener() === page.target()),
        page.click('a[href="' + detailUrl + '"]'),
      ]);
      const detailTab = await target.page();
      assert.equal(await detailTab.evaluate(() => window.opener === null), true);
      assert.equal(page.url(), inboxUrl);
      await detailTab.close();
      await page.goto(detailUrl, {waitUntil:'networkidle0'});
      await page.waitForSelector('[data-shared-register-card]');
      const extraActions = await page.$$eval('main a, main button', controls => controls
        .map(control => control.textContent.trim())
        .filter(label => label === 'Back to Shared Assets' || label === 'Remove'));
      assert.deepEqual(extraActions, [], 'Standalone asset details start with the asset card');
      assert.equal(await page.$eval('[aria-controls^="lead-details-"]',button=>button.getAttribute('aria-expanded')),'false','Lead details start collapsed');
      assert.equal(await page.$eval('[id^="lead-details-"]',panel=>panel.hidden),true);
      await clickText('View details');
      await page.waitForFunction(()=>document.querySelector('[aria-controls^="lead-details-"]')?.getAttribute('aria-expanded')==='true');
      assert.equal(await page.$eval('[id^="lead-details-"]',panel=>panel.hidden),false);
      await page.evaluate(()=>document.fonts.ready);
      const result=await page.evaluate(()=>{
        const card=document.querySelector('[data-shared-register-card]');
        const outer=card.closest('article').getBoundingClientRect();
        const bounds=card.getBoundingClientRect();
        const targets=[card.querySelector('[class*="assetTitleBlock"]'),...card.querySelectorAll('[class*="registerActions"] > button, dl div')];
        const clipped=targets.filter(el=>{const r=el.getBoundingClientRect();return r.left<bounds.left-2||r.right>bounds.right+2||el.scrollWidth>el.clientWidth+2||el.scrollHeight>el.clientHeight+2;}).map(el=>el.textContent.trim());
        // Register prices use a tight line height. Measure the rendered text
        // against the card and any clipping ancestors, including in canvas zoom.
        const amount=card.querySelector('[class*="leadValueBlock"] strong');
        const range=document.createRange();
        range.selectNodeContents(amount);
        const textBounds=range.getBoundingClientRect();
        for(let node=amount;node;node=node.parentElement){
          const box=node.getBoundingClientRect(), style=getComputedStyle(node);
          const checkX=node===card || style.overflowX!=='visible';
          const checkY=node===card || style.overflowY!=='visible';
          if((checkX && (textBounds.left<box.left-2 || textBounds.right>box.right+2)) ||
             (checkY && (textBounds.top<box.top-2 || textBounds.bottom>box.bottom+2))){
            clipped.push(amount.textContent.trim());
            break;
          }
          if(node===card) break;
        }
        const buttons=[...card.querySelectorAll('[class*="registerActions"] > button')];
        const rects=buttons.map(el=>el.getBoundingClientRect());
        const overlaps=rects.some((r,i)=>rects.slice(i+1).some(s=>r.left<s.right&&r.right>s.left&&r.top<s.bottom&&r.bottom>s.top));
        card.scrollIntoView({block:'start'});
        return {clipped,overlaps,actions:buttons.map(button=>button.textContent.trim()),contained:bounds.left>=outer.left-2&&bounds.right<=outer.right+2};
      });
      await page.screenshot({path:path.join(output,`lead-card-website-${width}.png`),fullPage:false});
      assert.deepEqual(result.clipped,[],`Lead content clipped at ${width}`);
      assert.equal(result.overlaps,false,`Lead actions overlap at ${width}`);
      assert.equal(result.contained,true,`Lead card exceeds its outer card at ${width}`);
      assert.deepEqual(result.actions,['Share','Hide details','Manage'],'Share, Hide details and Manage must all fit');
      await clickText('Hide details');
      await page.waitForFunction(()=>document.querySelector('[aria-controls^="lead-details-"]')?.getAttribute('aria-expanded')==='false');
      await page.click('[data-shared-register-card] [aria-label="Manage lead"]');
      await page.waitForSelector('[data-manage-action="sendNote"]');
      await page.click('[data-manage-action="sendNote"]');
      await page.waitForSelector('#lead-note-title');
      assert.equal(await page.$eval('#lead-note-title',node=>node.textContent.trim()),'Send note');
      await page.keyboard.press('Escape');
      const previousOpens = groupOpens;
      await page.goto(inboxUrl.replace('view=leads','view=lead-group'), {waitUntil:'networkidle0'});
      assert.equal(groupOpens, previousOpens + 1, 'Opening the group records one share receipt');
      await page.waitForSelector('[data-shared-register-group]');
      assert.equal(await page.$('[data-shared-register-card]'),null);
      await page.click('[data-shared-register-group] button[aria-expanded="false"]');
      await page.waitForSelector('[data-shared-register-card]');
      assert.equal(await page.$$eval('[data-shared-register-card]', cards=>cards.length),9);
      assert.equal(await page.$$eval('[data-shared-register-card] a[target="_blank"]',links=>links.filter(a=>a.textContent.trim()==='Open').length),0);
      await page.$eval('[aria-controls="lead-details-member-4"]',button=>button.click());
      assert.equal(await page.$eval('#lead-details-member-4',panel=>panel.hidden),false);
      assert.equal(await page.$eval('#lead-details-member-0',panel=>panel.hidden),true);
      console.log(`PASS dealer details toggle and Manage Send note at ${width}px`);
    }
    assert.deepEqual(errors,[],'Browser runtime errors');
    assert.deepEqual(mutations,[],'Read-only fixture review must not submit mutations');
  } finally {
    if(browser)await browser.close();
    for(const route of routes){await fs.rm(path.join(root,route),{recursive:true,force:true});await fs.rm(path.join(root,'.next/types',route),{recursive:true,force:true});}
    if(server)server.kill();
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
