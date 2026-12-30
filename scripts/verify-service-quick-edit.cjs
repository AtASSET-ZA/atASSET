// Real service modal, isolated APIs: record-only edits, parts, chooser contrast and mobile layout.
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const puppeteer = require('puppeteer-core');
const chromium = require('@sparticuz/chromium');
const root = path.resolve(__dirname, '..');
(async () => {
  const fixture = path.join(root, 'app/service-edit-validation');
  let server, browser;
  try {
    await fs.mkdir(fixture);
    await fs.writeFile(path.join(fixture, 'page.tsx'), `'use client';
import { useState } from 'react';
import DesktopServiceModal from '../../components/DesktopServiceModal';
import MaintenanceEntryChoice from '../../components/MaintenanceEntryChoice';
export default function Page(){const [step,setStep]=useState('timing'),[result,setResult]=useState<unknown>(null),[type,setType]=useState<'service'|'checkup'>('service'); return <><div>Asset workspace</div>{step==='timing'?<MaintenanceEntryChoice step="timing" assetTitle="2023 Toyota Hilux" onClose={()=>{}} onDone={()=>setStep('type')} />:step==='type'?<MaintenanceEntryChoice step="type" timing="done" assetTitle="2023 Toyota Hilux" onClose={()=>{}} onRepair={()=>setStep('repair')} onType={value=>{setType(value);setStep('record')}} />:<DesktopServiceModal standalone uploadFindingPhotos={async files=>files.map(()=>"/test-photo.png")} partsEndpoint="/api/parts-fixture" record={{id:'fixture',assetTitle:'2023 Toyota Hilux',assetKind:'vehicle',maintenanceType:type,problemRepair:step==='repair',title:'Service',currentUsage:null,usageMetric:'km'}} onClose={()=>{}} onSubmit={setResult}/>}<pre id="result">{JSON.stringify(result)}</pre></>}`);
    server = spawn(process.execPath,['node_modules/next/dist/bin/next','dev','-p','3038'],{cwd:root,stdio:['ignore','pipe','pipe']});
    await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Startup timeout')),90000);server.stdout.on('data',d=>{if(d.toString().includes('Ready')){clearTimeout(timer);resolve();}});server.stderr.on('data',d=>process.stderr.write(d));server.once('exit',()=>{clearTimeout(timer);reject(Error('Server exited'));});});
    browser = await puppeteer.launch({executablePath:process.env.CANVAS_BROWSER_PATH || await chromium.executablePath(),args:process.env.CANVAS_BROWSER_PATH?['--no-sandbox','--disable-dev-shm-usage']:chromium.args,headless:true,pipe:true});
    const page=await browser.newPage(), errors=[]; page.on('pageerror',error=>errors.push(error.message));
    await page.setRequestInterception(true);
    const writes = [];
    let savedParts;
    page.on('request',r=>{
      if (!r.url().includes('/api/')) return r.continue();
      let body={items:[]};
      if (r.url().includes('parts-fixture')) {
        if (r.method()==='POST') {
          const part=JSON.parse(r.postData());
          writes.push(part);
          savedParts.push({...part,id:part.requestId});
          body={ok:true};
        } else body={parts:savedParts,canView:true,canAdd:true,suggestions:[]};
      }
      return r.respond({status:200,contentType:'application/json',body:JSON.stringify(body)});
    });
    const click=async text=>{
      // Questions intentionally pause between steps; wait for an actionable option.
      const button=await page.waitForFunction(text=>[...document.querySelectorAll('button')].find(e=>
        (e.textContent.trim()===text||e.querySelector('strong')?.textContent===text)
        && !e.disabled && e.getClientRects().length && getComputedStyle(e).visibility==='visible'
      ),{timeout:10000},text);
      try { await button.asElement().click(); } finally { await button.dispose(); }
    };
    async function checkActions(){
      const buttons=await page.$$eval('[role=dialog] footer button',nodes=>nodes.slice(-2).map(button=>{
        const css=getComputedStyle(button);
        return {label:button.textContent,width:button.offsetWidth,height:button.offsetHeight,
          background:css.backgroundImage,fill:css.backgroundColor};
      }));
      assert.deepEqual(buttons.map(b=>b.label),buttons.length===1?['Next']:['Back','Next']);
      assert.deepEqual([buttons.at(-1).width,buttons.at(-1).height],[140,48]);
      assert.ok(await page.$('[role=dialog] header [data-modal-close]'));
      const back=await page.$$eval('[role=dialog] footer button',nodes=>{
        const button=nodes.find(b=>b.textContent.trim()==='Back');
        return button ? getComputedStyle(button).backgroundColor : null;
      });
      if(back)assert.equal(back,'rgb(229, 238, 247)','Back uses the info palette');
      assert.match(buttons.at(-1).background,/rgb\(26, 90, 69\).*rgb\(18, 66, 51\)/);
    }
    const fill=async (selector,value)=>{await page.$eval(selector,(e,value)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,value);e.dispatchEvent(new Event('input',{bubbles:true}));},value);};
    for(const [width,type] of [[1280,'Service'],[430,'Service'],[390,'Checkup'],[1280,'Checkup']]){
      savedParts=[{id:'saved',name:'Oil filter',partNumber:'OF-42',brand:'Toyota'}];
      writes.length=0;
      await page.setViewport({width,height:900}); await page.goto('http://127.0.0.1:3038/service-edit-validation',{waitUntil:'networkidle0',timeout:120000});
      for(const [heading,choice] of [['Add maintenance','Record completed work'],['Select maintenance type',type]]){
        await page.waitForFunction(expected => document.querySelector('[role=dialog] h2')?.textContent === expected, {}, heading);
        const backdrop=await page.$eval('[role=dialog]',e=>({background:getComputedStyle(e).backgroundColor,blur:getComputedStyle(e).backdropFilter}));
        assert.equal(backdrop.background,'rgba(8, 25, 23, 0.64)');assert.equal(backdrop.blur,'blur(9px)');await click(choice);
      }
      await page.waitForSelector('button[data-action=edit]');
      // Headless Chromium can dispatch mouse events while reporting no pointer.
      await page.evaluate(() => {
        const mouse = '(hover: hover) and (pointer: fine)';
        if (matchMedia(mouse).matches) return;
        for (const sheet of document.styleSheets) {
          if (sheet.href && new URL(sheet.href).origin !== location.origin) continue;
          for (const group of sheet.cssRules) {
            const rules = group.name === 'aim4price-action-hover' ? group.cssRules : [group];
            for (const rule of rules) {
              if (rule.media?.mediaText.includes(mouse) && rule.cssText.includes('--action-hover-shadow')) {
                rule.media.mediaText = rule.media.mediaText.replace(mouse, '(min-width: 0px)');
              }
            }
          }
        }
      });
      const workButton = '[role=dialog] button[data-work-option][aria-pressed]';
      for (const control of [workButton, 'button[data-action=edit]', 'button[aria-label^="Add parts to"]']) {
        await page.hover(control);
        if (control === workButton) await page.screenshot({path: path.join(root,'.next',`work-halo-${width}.png`)});
        const halo = await page.$eval(workButton, button => {
          const row = button.parentElement;
          const css = getComputedStyle(row);
          return {
            shadow: css.boxShadow,
            outline: css.outlineStyle,
            inner: getComputedStyle(row.querySelector('button:hover')).boxShadow,
            coversParts: row.getBoundingClientRect().right >= row.querySelector('button[aria-label^="Add parts to"]').getBoundingClientRect().right,
          };
        });
        assert.notEqual(halo.shadow, 'none', control);
        assert.equal(halo.outline, 'solid');
        assert.equal(halo.inner, 'none');
        assert.ok(halo.coversParts);
      }
      await page.mouse.move(0, 0);
      assert.equal(await page.$eval(workButton, button => getComputedStyle(button.parentElement).boxShadow), 'none');
      async function checkEditor() {
        await page.waitForFunction(()=>document.activeElement?.closest('[data-keyboard-flow]') !== null);
        assert.ok(await page.evaluate(()=>{
          const dialog=document.querySelector('[role=dialog]');
          const editor=dialog.querySelector('[data-keyboard-flow]');
          const blurred = node => node.inert && getComputedStyle(node).filter.includes('blur');
          const scrim = getComputedStyle(dialog, "::after");
          const backdrop = dialog.parentElement.querySelector("button[aria-label='Close service form']");
          if (scrim.backgroundColor !== getComputedStyle(backdrop).backgroundColor || Number(scrim.zIndex) >= Number(getComputedStyle(editor).zIndex)) return false;
          return !editor.closest('[inert]') && getComputedStyle(editor).filter==='none'
            && blurred(dialog.querySelector('header')) && blurred(dialog.querySelector('footer'))
            && blurred(dialog.querySelectorAll('button[data-work-option][aria-pressed]')[1].closest('[inert]'))
            && dialog.querySelector('footer button[type=submit]').disabled;
        }));
      }
      const original=await page.$eval('button[data-action=edit]',e=>e.getAttribute('aria-label').slice(5));
      await page.click('button[data-action=edit]');
      await checkEditor();
      await page.keyboard.press('Escape');
      await page.waitForSelector('[data-keyboard-flow]',{hidden:true});
      assert.ok(await page.$eval('footer button[type=submit]', e=>!e.disabled && !e.closest('[inert]')));
      await page.click('footer button[type=submit]');
      await page.waitForSelector('[data-work-list][aria-invalid=true]:focus');
      assert.equal(await page.$('input[aria-label="Completion date"]'),null);
      await page.click('button[data-action=edit]');await fill('input[aria-label="Work item name"]','Renamed work');await click('Save');
      await page.waitForSelector('button[aria-label="Edit Renamed work"]');
      await page.click('button[aria-label="Add parts to Renamed work"]');
      await checkEditor();
      await page.select('select[aria-label="Choose saved part"]','saved');
      await fill('input[aria-label="Part name"]','Gasket');await fill('input[aria-label="Part number"]','G-123');await fill('input[aria-label="Part brand"]','OEM');const saveBox='[data-keyboard-flow] input[type=checkbox]';
      assert.ok(await page.$eval(saveBox,e=>e.checked));
      await click('+ Add another');
      await page.waitForSelector('button[aria-label="Delete Gasket from this work"]');
      await page.waitForSelector('select[aria-label="Choose saved part"] option:nth-child(3)');
      assert.equal(writes.length,1);
      assert.equal(writes[0].reuseExisting,true);
      assert.equal(await page.$eval('input[aria-label="Part number"]',e=>e.value),'');
      await page.screenshot({path:path.join(root,'.next',`inline-parts-${width}.png`)});
      await fill('input[aria-label="Part name"]','Another gasket');
      await fill('input[aria-label="Part number"]','g- 123');
      await click('Done');
      await page.waitForFunction(()=>document.body.innerText.includes('already added'));
      await fill('input[aria-label="Part name"]','Seal');
      await fill('input[aria-label="Part number"]','S-42');
      if (width !== 430) await page.click(saveBox);
      await click('Done');
      await page.waitForSelector(saveBox,{hidden:true});
      const expectedWrites = width === 430 ? 2 : 1;
      assert.equal(writes.length,expectedWrites);
      if (width === 430) assert.equal(writes[1].partNumber,'S-42');
      await page.click('button[aria-label="Add parts to Renamed work"]');
      await page.waitForSelector('select[aria-label="Choose saved part"] option[value="saved"]');
      await page.click('button[aria-label="Delete Oil filter from this work"]');await page.select('select[aria-label="Choose saved part"]','saved');
      await click('Done');
      assert.equal(writes.length,expectedWrites);
      await fill('input[maxlength="160"]','Manual job');await click('+ Add item');
      await fill('input[type=search]','Manual job');
      assert.equal(await page.$$eval('[data-work-list] button[data-work-option][aria-pressed]',els=>els.length),1);
      if (type==='Checkup') {
        assert.equal(await page.$eval('[aria-label="Result for Manual job"] button',e=>e.getAttribute('aria-pressed')),'false');
        await page.click('[aria-label="Result for Manual job"] button:first-of-type');
        assert.equal(await page.$$eval('[data-work-list] button[aria-pressed="true"]',els=>els.length),2);
      }
      await click('Clear selection');
      await fill('input[type=search]','');
      assert.equal(await page.$$eval('button[aria-pressed="true"]',elements=>elements.length),0);
      await click('Renamed work');await click('Manual job');
      assert.equal(await page.$eval('[role=dialog] [aria-live="polite"]',e=>e.textContent),type==='Checkup'?'2 selected · Choose a result for each check':'2 selected');
      await page.click('button[aria-label="Edit Manual job"]');await fill('input[aria-label="Work item name"]','Manual job edited');await click('Save');
      assert.equal(await page.$('button[aria-label="Edit '+original+'"]'),null);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'No horizontal overflow');
      const output=path.join(root,'.next/maintenance-validation');await fs.mkdir(output,{recursive:true});await page.screenshot({path:path.join(output,`service-quick-edit-${width}.png`)});
      await checkActions();
      assert.equal(await page.$('textarea[aria-label="Additional notes (optional)"]'),null);
      if(type==='Checkup'){
        assert.equal(await page.$$eval('[data-unanswered]',els=>els.length),2);
        await page.click('[aria-label="Result for Manual job edited"] button:first-of-type');
        await page.click('[aria-label="Result for Renamed work"] button:first-of-type');
        assert.equal(await page.$$eval('[aria-label^="Result for"] button:first-child[aria-pressed=true]',els=>els.length),2);
        await page.click('[aria-label="Result for Renamed work"] button:nth-of-type(2)');
        await page.waitForSelector('textarea[data-finding]');
        if(width===1280){
          const height=await page.$eval('[data-work-selection] [aria-label^="Step "]',body=>body.clientHeight);
          assert.ok(height>=400,'Expanded checkup body has room for findings, got '+height);
        }
        await click('Next');
        assert.ok(await page.$('textarea[data-finding]'),'A problem needs a description');
        await page.type('textarea[data-finding]','Visible wear');
        await page.$eval('input[aria-label="Add photos"]',input=>{
          const dataTransfer=new DataTransfer();
          dataTransfer.items.add(new File(['fixture'],'wear.png',{type:'image/png'}));
          input.dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer}));
        });
        await page.waitForFunction(()=>document.body.innerText.includes('1 of 3'));
        await page.screenshot({path:path.join(output,`problem-${width}.png`)});
        await page.click('[aria-label="Result for Renamed work"] button:first-of-type');
        assert.equal(await page.$('textarea[data-finding]'),null);
        assert.equal(await page.$$eval('[data-unanswered]',els=>els.length),0);
      }
      await click('Next');await checkActions();await click('Back');assert.ok(await page.$('button[aria-label="Edit Renamed work"]'));
      await click('Next');
      await page.screenshot({path:path.join(output,`service-date-${width}.png`)});
      await click('Next');
      assert.ok(await page.$eval('[role=dialog]',dialog=>{
        const bounds=dialog.getBoundingClientRect();
        return bounds.left>=-1 && bounds.right<=innerWidth+1 && dialog.scrollWidth<=dialog.clientWidth+1;
      }),'Provider options must fit the viewport');
      await page.screenshot({path:path.join(output,`service-provider-${width}.png`)});
      assert.equal(await page.$$eval('[role=radiogroup] label svg',icons=>icons.length),2);
      if(type==='Checkup'){
        assert.ok(await page.$('input[value="in-house"]:checked'));
        await page.click('input[value="external"]');
        await page.type('input[data-company]','Example workshop');
        await page.click('input[value="in-house"]');
        assert.equal(await page.$('input[data-company]'),null);
      }
      if(type==='Service'){
        assert.ok(await page.$('input[value="external"]:checked'));
        await page.type('input[placeholder="Enter business name"]','Workshop');
        await page.click('input[value="in-house"]');
        assert.equal(await page.$('input[placeholder="Enter business name"]'),null);
        await page.click('input[value="external"]');
        assert.equal(await page.$eval('input[placeholder="Enter business name"]',e=>e.value),'Workshop');
        if(width===1280)await page.click('input[value="in-house"]');
        await page.type('input[placeholder="Enter full name"]','Tester');
      }
      else await page.type('input[placeholder="Name of person who checked the asset"]','Tester');
      await click('Next');
      const review='[aria-label="Completion review"]';
      await page.waitForSelector(review);
      assert.equal(await page.$eval('#result',e=>e.textContent),'null');
      assert.equal(await page.$$eval(review+' details',rows=>rows.length),2);
      await page.click(review+' details:nth-of-type(2) summary');
      assert.match(await page.$eval(review,e=>e.innerText),/OF-42/);
      await click('Back');
      await click('Next');
      await page.screenshot({path:path.join(output,`complete-${type}-${width}.png`)});
      await click('Save to history');await page.waitForFunction(()=>document.querySelector('#result').textContent!=='null');
      const result=JSON.parse(await page.$eval('#result',e=>e.textContent));const item=result.maintenanceWork.flatMap(w=>w.items).find(i=>i.label==='Renamed work');
      if(type==='Checkup'){
        const checks=result.maintenanceWork.flatMap(work=>work.items);
        assert.doesNotMatch(result.completedNotes,/Example workshop/);
        assert.equal(checks.length,2);
        assert.ok(checks.every(check=>check.result==='good'));
      }
      assert.doesNotMatch(result.completedNotes,/Manual job edited.*Manual job edited/);
      if(type==='Service')assert.ok(result.completedNotes.includes(width===1280?'Owner / in-house':'Company: Workshop'));
      assert.ok(result.maintenanceWork.flatMap(w=>w.items).some(i=>i.label==='Manual job edited'));assert.ok(item);assert.deepEqual(item.parts,[{name:'Gasket',partNumber:'G-123',brand:'OEM'},{name:'Seal',partNumber:'S-42',brand:''},{name:'Oil filter',partNumber:'OF-42',brand:'Toyota'}]);assert.match(result.completedNotes,/Renamed work/);assert.match(result.completedNotes,/G-123/);assert.match(result.completedNotes,/OF-42/);
    }
    assert.deepEqual(errors,[]);console.log('PASS chooser backdrop, quick edits, saved/manual parts, removal, service/checkup submission and mobile layout');
  }finally{if(browser)await browser.close();if(server){const stopped=new Promise(resolve=>server.once('exit',resolve));server.kill();await stopped;}await fs.rm(fixture,{recursive:true,force:true});await fs.rm(path.join(root,'.next/types/app/service-edit-validation'),{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
