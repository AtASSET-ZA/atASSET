const checkPhotoRail=require('./assert-shared-photo-rail.cjs');
/* Shared-link/Leads dialog checks with synthetic data; no real writes. */
const assertMenuRows=require('./assert-menu-rows.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const puppeteer=require('puppeteer-core'),chromium=require('@sparticuz/chromium');
const sharedCardFixture=require('./shared-card-fixture.cjs');
const root=path.resolve(__dirname,'..');

(async()=>{
 const browser=await puppeteer.launch({executablePath:await chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage'],headless:true});
 try {
 const page=await sharedCardFixture(browser,[
   'components/leads/SharedAssetExport','components/asset-register/SharedAssetCards','components/SharedAudienceRegister',
   'components/business-network/BusinessListingInvite','app/leads/SharedPaperworkCard','components/SharedEnquiryLanding','app/business/BusinessSharedAssets',
 ]);
 await page.evaluate(()=>{
  window.sent=[];window.renderedText=[];window.receipts=[];window.dismissals=[];
  const fillText=CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText=function(text,...rest){window.renderedText.push(text);return fillText.call(this,text,...rest);};
  window.fetch=async(url,options)=>{if(url==='/api/received-register/messages'){window.dismissals.push({method:options.method,...JSON.parse(options.body)});return new Response(null,{status:204});}if(url==='/api/received-register/read'){window.receipts.push(JSON.parse(options.body));if(window.failNextReceipt){window.failNextReceipt=false;return new Response(null,{status:503});}return new Response(null,{status:204});}if(url.endsWith('/documents'))return Response.json({documents:[{id:'f1',title:'Policy schedule.pdf'}]});if(url.includes('/activity?'))return new Response(null,{status:204});if(url.endsWith('.pdf'))return new Response('%PDF-fixture',{headers:{'Content-Type':'application/pdf'}});const c=document.createElement('canvas');c.width=400;c.height=300;const x=c.getContext('2d');x.fillStyle=url.includes('red')?'red':'blue';x.fillRect(0,0,400,300);const b=await new Promise(r=>c.toBlob(r));return new Response(b,{headers:{'Content-Type':'image/png'}});};
  Object.defineProperty(navigator,'canShare',{value:()=>true,configurable:true});
  Object.defineProperty(navigator,'share',{value:async data=>window.sent.push(data),configurable:true});
  window.assets=[{title:'Landini Super 110',serialNumber:'RED-17',yearModel:2024,usage:'439 hours',condition:'Good',valueExVat:404600,replacementPriceExVat:700000,publicUrl:null,photoUrls:['https://photo.test/red.png']},{title:'New Holland T6',serialNumber:'BLUE-19',yearModel:2022,usage:'850 hours',condition:'Good',valueExVat:500000,replacementPriceExVat:800000,publicUrl:null,photoUrls:['https://photo.test/blue.png']}];
  window.assets.splice(1,0,{...window.assets[0],title:'No photos',photoUrls:[]});window.assets[0].photoUrls.push('https://photo.test/red2.png');
  window.fixtureRoot.render(React.createElement(require('components/asset-register/AssetExternalShare').default,{shareName:'Farm tractors',assets:window.assets,reportFiles:[{id:'group-report',kind:'report',label:'Fleet report',description:'Group report',fileName:'fleet-report.pdf',url:'https://photo.test/fleet.pdf'}],onAddAim4priceReport:()=>{},onRemoveAim4priceReport:()=>{}}));
 });
 const click=async text=>{await page.waitForFunction(text=>[...document.querySelectorAll('button')].some(b=>(b.textContent.trim()===text||b.querySelector('strong')?.textContent===text)&&!b.disabled),{},text);await page.evaluate(text=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===text||b.querySelector('strong')?.textContent===text).click(),text);};
 async function assertShortcut(selector) {
   await page.waitForSelector(selector+':focus[data-register-pulse]',{visible:true,timeout:5000});
   assert.ok(await page.$eval(selector,el=>{
     const rect=el.getBoundingClientRect();
     return el.getAnimations().some(a=>a.effect.getComputedTiming().endTime===6000)
       && rect.bottom>0 && rect.top<innerHeight && document.querySelectorAll('[data-register-pulse]').length===1;
   }),'The clicked detail alone receives the six-second pulse: '+selector);
 }
 await page.waitForSelector('textarea');await page.$eval('textarea',e=>{e.focus();e.setSelectionRange(e.value.length,e.value.length);});await page.keyboard.type('\nPlease quote for these tractors.');
 await page.click('input[type="checkbox"]');await page.waitForFunction(()=>!document.body.textContent.includes('Preparing attachments')&&document.body.textContent.includes('3 photos'));
 assert((await page.$eval('textarea',e=>e.value)).endsWith('Please quote for these tractors.'),'Attachment selection preserves edits');
 await click('WhatsApp');await page.waitForSelector('dialog[open]');await page.click('dialog[open] input[type="checkbox"]');await click('Continue to WhatsApp');
 await page.waitForFunction(()=>window.sent.length===1);
 const result=await page.evaluate(async()=>{
  const data=window.sent[0];const colors=[];const dimensions=[];
  for(const f of data.files.filter(f=>f.type==='image/jpeg')){const b=await createImageBitmap(f);dimensions.push([b.width,b.height]);const c=document.createElement('canvas');c.width=b.width;c.height=b.height;const x=c.getContext('2d');x.drawImage(b,0,0);colors.push([...x.getImageData(320,250,1,1).data]);b.close();}
  return {text:data.text,names:data.files.map(f=>f.name),colors,dimensions,labels:window.renderedText};
 });
 assert.match(result.text,/1\. Landini Super 110/);assert.match(result.text,/2\. No photos/);assert.match(result.text,/3\. New Holland T6/);assert(result.text.endsWith('Please quote for these tractors.'));assert.equal(result.names.length,4);assert.equal(result.names[3],'fleet-report.pdf');
 assert(result.names[0].includes('RED-17')&&result.names[2].includes('BLUE-19'));
 assert(result.colors[0][0]>200&&result.colors[0][2]<30);assert(result.colors[2][2]>200&&result.colors[2][0]<30);
 assert.deepEqual(result.dimensions,[[400,300],[400,300],[400,300]],'Full photos retain their aspect ratio');
 assert.deepEqual(result.labels,['1','1','3'],'Every photo uses its asset number, not its photo position; no details are drawn');
 const card=await page.evaluate(async()=>Array.from(new Uint8Array(await window.sent[0].files[0].arrayBuffer())));fs.writeFileSync('/tmp/asset-share-card.jpg',Buffer.from(card));
 // All five photos from one asset keep the same asset number.
 const pages=await page.evaluate(async()=>{
  window.renderedText=[];const photo=await (await fetch('https://photo.test/red.png')).blob();const files=Array.from({length:5},()=>new File([photo],'original.png',{type:'image/png'}));
  return (await require('lib/asset-share-cards').createAssetShareCards(window.assets[0],files,0)).map(f=>f.name);
 });assert.equal(pages.length,5);assert(pages.every(n=>n.includes('RED-17')));assert.deepEqual(await page.evaluate(()=>window.renderedText),['1','1','1','1','1']);
 await click('Reset message');assert((await page.$eval('textarea',e=>e.value)).includes('Landini Super 110'));
 await page.screenshot({path:'/tmp/editable-outside-share.png'});
 // Both entry points use the same card. Manage starts with the permitted asset actions.
 for (const fromInbox of [true,false]) {
   await page.evaluate(fromInbox=>{
     const item={...window.assets[0],assetId:'test-tractor',serialNumber:'SKB 19',selectedMethod:'aim4price',updatedAtIso:'2026-10-20T12:00:00Z'};
     ReactDOM.flushSync(()=>window.fixtureRoot.render(React.createElement(require('components/asset-register/SharedAssetCards').default,{
       canRemove:fromInbox,initialAssetId:fromInbox ? item.assetId : undefined,
       request:React.createElement('p',null,'Please review this tractor.'),
       roleAccess:{audience:'Owner',canDownload:false,actions:['upload'],showFiles:true},
       guestReturnTo:fromInbox ? undefined : '/asset-share/fixture?open=1',shareToken:'fixture',
       share:{createdAt:'2026-10-01',senderName:'Farm',assets:[item]},
     })));
   },fromInbox);
   const card='#asset-test-tractor [data-shared-register-card]';
   const toggle=card+' button[aria-expanded]';
   await page.waitForSelector(toggle);
   assert.ok(await page.$eval(card,el=>parseFloat(getComputedStyle(el).paddingLeft)<=24),'Shared card starts at its normal content inset');
   assert.equal(await page.$eval(toggle,b=>b.getAttribute('aria-expanded')),'false');
   assert.doesNotMatch(await page.$eval('main',e=>e.innerText),/Enquiry from|Please review|Remove from Shared Assets/);
   const cardText=await page.$eval(card,e=>e.innerText);
   assert.match(cardText,/atASSET value/);
   assert.match(cardText,/Updated 20 Oct 2026/);
   const share=await page.$eval(card,b=>{
     const button=Array.from(b.querySelectorAll('button')).find(b=>b.textContent.trim()==='Share');
     return button ? {disabled:button.disabled} : null;
   });
   assert.deepEqual(share,{disabled:fromInbox});
   if(!fromInbox){
     await click('Share');
     await page.waitForSelector('dialog[open]');
     assert.match(await page.$eval('dialog[open]',e=>e.innerText),/Sign in to share/);
     await page.click('[aria-label="Back to enquiry"]');
   }
   await page.click(toggle);
   await page.waitForFunction(()=>document.querySelector('[data-shared-register-card]').textContent.includes('SKB 19'));
   const addDocument=card+' [data-asset-return-action="add-document"]';
   await page.waitForSelector(addDocument);
   const row=await page.$eval(addDocument,b=>({
     text:b.parentElement.innerText,
     icons:b.parentElement.querySelectorAll('svg').length,
     height:b.getBoundingClientRect().height,
     rounded:parseFloat(getComputedStyle(b).borderRadius)>0,
   }));
   assert.match(row.text,/Documents/);assert.equal(row.icons,2);assert(row.height>=40 && row.rounded);
   if(fromInbox){
     await page.click(card+' [data-tooltip="View documents"]');
     await page.waitForFunction(()=>document.querySelector('[role="dialog"]')?.textContent.includes('Policy schedule.pdf'));
     assert.equal(await page.$('[role="dialog"] :is(a[href],button[aria-label^="Preview"])'),null);
     await page.click('[aria-label="Close Documents"]');
   }else{
     await page.click(addDocument);
     await page.waitForFunction(()=>document.querySelector('[role="dialog"]')?.textContent.includes('Sign in to access asset documents'));
     assert.equal(await page.$('button[aria-label="Preview Policy schedule.pdf"]'),null);
     await page.click('[aria-label="Close action form"]');
   }
   await page.click(toggle);
   await page.click(card+' button[aria-label^="Manage "]');
   await page.waitForSelector('[role="dialog"]');
   const contents=await page.$eval('[role="dialog"]',e=>e.innerText);
   assert.doesNotMatch(contents,/Please review this tractor|Summary|Documents|Add document/);
   assert.doesNotMatch(contents,/Remove from Shared Assets|Back to Shared Assets|Email owner|^Download$/m);
   await page.click('[aria-label="Close lead management"]');
 }
 // The same owner-style workspace surrounds direct links and business inbox members.
 for (const width of [1440,390]) {
   await page.setViewport({width,height:1000});
   const groupName=width===390 ? 'Agricultural machinery and implements for the northern farms' : 'Tractors';
   const primaryTitle=width===390 ? '2024 Landini Super 110 + Front Loader with the full set of front loader accessories fitted' : '2024 Landini Super';
   await page.evaluate(({groupName,primaryTitle}) => {
     const assets = window.assets.slice(0,2).map((a,i) => ({...a,assetId:'machine-'+i,title:i ? 'Loader' : primaryTitle,
       serialNumber:i ? 'CAW 35092' : 'SKB 19',brandName:i ? 'Fiat' : 'Landini',modelName:i ? 'Compact' : 'Super',yearModel:i ? 2020 : 2024}));
     ReactDOM.flushSync(() => window.fixtureRoot.render(React.createElement(require('components/asset-register/SharedAssetCards').default,{
       key:'group-'+innerWidth,readOwner:'farm',shareToken:'group-fixture',share:{senderName:'Example Farm',umbrellaName:groupName,createdAt:'2026-10-01',assets},
       groups:Object.fromEntries(assets.map((a,i)=>[a.assetId,{key:'group',name:groupName,primary:i===0,counted:i===0,combined:true,position:i}])),
       workspaceMessages:[{unread:true,attention:'issue',id:'1',assetId:'machine-0',assetTitle:assets[0].title,title:'Owner message',text:'Inspect the loader',date:'2026-10-01',author:'Farm'},
         {unread:true,id:'second',assetId:'machine-1',assetTitle:'Loader',title:'Next service',text:'Book it in',date:'2026-10-02',author:'Farm'},
         {unread:true,id:'2',assetId:'unshared',assetTitle:'Unshared',title:'Private',text:'Outside the shared register',date:'2026-10-02',author:'Other'}],
     })));
   },{groupName,primaryTitle});
   const workspace='[data-shared-register-workspace]';
   await page.waitForFunction(()=>window.receipts.at(-1)?.ids.length===0);
   assert.equal(await page.$eval(workspace+' h1',el=>el.textContent),'Example Farm');
   assert.deepEqual(await page.$$eval(workspace+' h1',nodes=>nodes.length),1);
   const headerActions = await page.$$eval(workspace+' header button', buttons => buttons.map(button => ({
     label: button.querySelector('span')?.textContent,
     path: button.querySelector('svg path')?.getAttribute('d'),
     iconHidden: button.querySelector('svg')?.getAttribute('aria-hidden'),
   })));
   assert.deepEqual(headerActions, [
     {label:'Filters',path:'M4 5h16M7 12h10M10 19h4',iconHidden:'true'},
   ]);
   assert.equal(await page.$('button[title="Downloads have not been shared"]'),null);
   const group='[data-shared-register-group]';
   await click('Grouped');
   assert.equal(await page.$('[data-shared-register-card]'),null,'Groups start collapsed');
   const groupHeader=await page.$eval(group, el => {
     const card=el.querySelector('section'), summary=card.firstElementChild, header=summary.firstElementChild, identity=header.firstElementChild;
     const actions=[...header.querySelectorAll('button')].map(button=>button.getBoundingClientRect());
     const headingBox=identity.getBoundingClientRect(), cardBox=card.getBoundingClientRect(), footer=summary.lastElementChild;
     return {icon:!!identity.querySelector('svg'), footerIcon:!!footer.firstElementChild.querySelector('svg'), title:identity.querySelector('h2').textContent,
       actionTop:actions[0].top, headingBottom:headingBox.bottom, aligned:actions.every(box=>Math.abs(box.top-actions[0].top)<=1),
       centered:Math.abs(headingBox.top+headingBox.height/2-actions[0].top-actions[0].height/2)<=2,
       fits:card.scrollWidth<=card.clientWidth+1 && cardBox.width>=el.getBoundingClientRect().width-2 && actions.every(box=>box.left>=cardBox.left && box.right<=cardBox.right),
       preview:footer.firstElementChild.innerText.replace(/\s+/g,' '), separate:footer.getBoundingClientRect().top>=header.getBoundingClientRect().bottom-1};
   });
   assert.equal(groupHeader.title,groupName);
   assert.ok(!groupHeader.icon && !groupHeader.footerIcon && groupHeader.aligned && groupHeader.fits && groupHeader.separate,JSON.stringify(groupHeader));
   assert.ok(width===1440 ? groupHeader.centered : groupHeader.actionTop>=groupHeader.headingBottom,JSON.stringify(groupHeader));
   assert.equal(groupHeader.preview,primaryTitle+' +1 more');
   const summary=await page.$eval(group,el=>el.innerText.replace(/\s+/g,' '));
   assert.doesNotMatch(summary,/\b2 (?:grouped )?assets\b|Combined group/);
   assert.match(summary,/Only primary asset counted/);
   assert.match(summary,/1 to check/);
   assert.match(summary,/R 404 600/);
   const layout=await page.$eval(workspace,el=>{
     const view=el.querySelector('[aria-label="Choose Asset Register view"]'), toolbar=el.querySelector('[aria-label="Search shared assets"]').closest('label').parentElement;
     return {beforeSwitch:view.getBoundingClientRect().top-el.querySelector('header').getBoundingClientRect().bottom,
       afterSearch:el.querySelector('[data-shared-register-group]').getBoundingClientRect().top-toolbar.getBoundingClientRect().bottom,
       activeColor:getComputedStyle(view.querySelector('[aria-pressed="true"]')).color};
   });
   assert.ok(layout.beforeSwitch>0 && layout.beforeSwitch<=24 && layout.afterSearch>0 && layout.afterSearch<=24,'Owner spacing at '+width+': '+JSON.stringify(layout));
   assert.notEqual(layout.activeColor,'rgb(255, 255, 255)','Active register view uses the pale owner treatment');
   await page.screenshot({path:'/tmp/aim4price-group-collapsed-'+width+'.png'});
   await page.click(group+' button[aria-label="Include VAT in card value"][aria-pressed="false"]');
   assert.match(await page.$eval(group,e=>e.innerText.replace(/\s+/g,' ')),/R 465 290.*Incl\. VAT/);
   await page.click(group+' button[aria-label="Include VAT in card value"][aria-pressed="true"]');
   await click('Open');
   const panelSelector=group+' section > [id]';
   async function checkGroupFit() {
     const layout=await page.$eval(panelSelector, panel => {
       const frame=panel.parentElement.getBoundingClientRect();
       return [...panel.querySelectorAll('[data-shared-register-card]')].map(card => {
         const box=card.getBoundingClientRect();
         const actions=[...card.querySelectorAll('button')].filter(button=>button.getClientRects().length);
         return {left:box.left-frame.left,right:frame.right-box.right,top:box.top,bottom:box.bottom,
           fits:actions.every(button=>{
             const action=button.getBoundingClientRect();
             return action.left>=frame.left && action.right<=frame.right;
           })};
       });
     });
     assert.equal(layout.length,2);
     for(const member of layout) {
       assert.ok(member.left>=6 && member.left<=20 && Math.abs(member.left-member.right)<=1 && member.fits,
         'Group member must fit with even gutters at '+width+'px: '+JSON.stringify(member));
     }
     assert.ok(layout[1].top-layout[0].bottom>=6 && layout[1].top-layout[0].bottom<=20);
   }
   await checkGroupFit();
   const memberToggle=panelSelector+' [data-shared-register-card] button[aria-expanded]';
   await page.click(memberToggle);
   assert.equal(await page.$eval(memberToggle,button=>button.getAttribute('aria-expanded')),'true');
   await checkGroupFit();
   await page.click(memberToggle);

   await click('Hide details');assert.equal(await page.$('[data-shared-register-card]'),null);
   await click('Manage');await page.waitForSelector('[role="dialog"]');assert.match(await page.$eval('[role="dialog"]',e=>e.innerText),/Loader/);
   await page.click('[data-modal-close]');
   await page.type('[aria-label="Search shared assets"]','caw35092');
   assert.match(await page.$eval(group,el=>el.innerText),/Loader/);
   assert.doesNotMatch(await page.$eval(group,el=>el.innerText),/\+0 more|1 asset\b/);
   await page.$eval('[aria-label="Search shared assets"]',e=>{e.focus();e.select();});await page.keyboard.press('Backspace');
   await click('Individual');assert.equal(await page.$(group),null);
   await page.type('[aria-label="Search shared assets"]','caw35092');
   assert.deepEqual(await page.$$eval('[data-shared-register-card] h2',ns=>ns.map(n=>n.textContent)),['Loader']);
   await page.$eval('[aria-label="Search shared assets"]',e=>{e.focus();e.select();});
   await page.keyboard.type('fiat compact');
   assert.equal(await page.$$eval('[data-shared-register-card]',n=>n.length),1);
   await page.$eval('[aria-label="Search shared assets"]',e=>{e.focus();e.select();});await page.keyboard.press('Backspace');
   await click('Filters');await page.waitForFunction(()=>document.querySelector('[role="dialog"]')?.textContent.includes('Filter assets'));
   await page.keyboard.press('Escape');
   const messageToggle=workspace+' [aria-label="Choose Asset Register view"] button';
   assert.match(await page.$eval(messageToggle,b=>b.innerText),/2 new updates/);
   const isRed=element=>{const [r,g,b]=getComputedStyle(element).backgroundColor.match(/\d+/g).map(Number);return r>g && r>b;};
   assert.ok(await page.$eval(messageToggle,isRed),'Unread toggle is red on the Assets view');
   await click('Messages & Notes');
   assert.deepEqual(await page.evaluate(()=>window.receipts.at(-1).ids),[]);
   assert.equal(await page.$$eval('[data-message-banner][data-unread="true"]',nodes=>nodes.length),2);
   assert.ok(await page.$eval(messageToggle,isRed),'Unread toggle stays red on the messages view');
   assert.ok(await page.$eval('[data-message-banner][data-unread="true"]',isRed),'Unread card is red');
   assert.equal(await page.$('[data-shared-register-card]'),null);
   assert.doesNotMatch(await page.$eval(workspace,e=>e.textContent),/Outside the shared register/);
   await page.click('[aria-label="Open message: Owner message"]');await page.waitForSelector('[role="dialog"]');
   assert.match(await page.$eval('[role="dialog"]',el=>el.innerText),/Inspect the loader/);
   await page.click('[aria-label="Close message"]');
   assert.deepEqual(await page.evaluate(()=>window.receipts.at(-1).ids),['1']);
   assert.match(await page.$eval(messageToggle,b=>b.innerText),/1 new update/);
   assert.equal(await page.$$eval('[data-message-banner][data-unread="true"]',nodes=>nodes.length),1);
   await page.evaluate(()=>{window.failNextReceipt=true;});
   await page.click('[aria-label="Open message: Next service"]');
   await page.waitForSelector('[role="dialog"] [role="alert"]');
   assert.match(await page.$eval(messageToggle,b=>b.innerText),/1 new update/);
   await click('Try again');
   await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('Up to date'),{},messageToggle);
   await page.click('[aria-label="Close message"]');
   assert.deepEqual(await page.evaluate(()=>window.receipts.at(-1).ids),['second']);
   assert.match(await page.$eval(messageToggle,b=>b.innerText),/Up to date/);
   assert.equal(await page.$eval(messageToggle,b=>b.dataset.unread),'false');
   assert.equal(await page.$$eval('[data-message-banner][data-unread="true"]',nodes=>nodes.length),0);
   await page.click('[aria-label="Open message: Next service"]');
   await click('Go to asset');
   assert.match(await page.evaluate(()=>document.activeElement.innerText),/Loader/);
   await click('Grouped');await click('Open');
   assert.equal(await page.$$eval('[data-shared-register-card]',n=>n.length),2);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Workspace fits the viewport at '+width+'px');
   if(width>1000) assert.ok(await page.$eval(workspace+' header',el=>{const controls=[...el.querySelectorAll('button')].map(b=>b.getBoundingClientRect());return controls.length===1 && controls[0].width>el.clientWidth*.95;}),'Filters fills the shared toolbar');
   await page.screenshot({path:'/tmp/aim4price-shared-register-'+width+'.png'});
 }
 await page.setViewport({width:1440,height:1100});
 // Keep a large delivery compact on the card and show every authorised asset in the reader.
 await page.evaluate(()=>{
   const names=['Tractor, with loader',...Array.from({length:22},(_,i)=>'Machine '+(i+2))];
   ReactDOM.flushSync(()=>window.fixtureRoot.render(React.createElement(require('components/asset-register/SharedRegisterWorkspace').default,{
     key:'message-list',businessName:'Example Farm',readOwner:'farm',assets:[],messages:[
       {id:'share:one',kind:'share',title:'Assets shared',assetTitle:'',author:'Example Farm',date:'2026-12-03',text:'23 assets shared',sharedAssets:names},
     ],
   })));
 });
 await click('Messages & Notes');
 const feed='[aria-label="Shared messages and notes"]';
 assert.match(await page.$eval(feed,el=>el.innerText),/23 assets shared/);
 assert.doesNotMatch(await page.$eval(feed,el=>el.innerText),/Machine 23/);
 await page.screenshot({path:'/tmp/aim4-shared-messages-list.png'});
 await page.click(feed+' button[aria-haspopup="dialog"]');
 assert.equal(await page.$$eval('[role="dialog"] li',els=>els.length),23);
 await page.screenshot({path:'/tmp/aim4-shared-messages-detail.png'});
 assert.equal(await page.$eval('[role="dialog"] li',el=>el.textContent),'Tractor, with loader');
 await page.keyboard.press('Escape');
 await page.waitForSelector('[role="dialog"]',{hidden:true});
 assert.ok(await page.$eval(feed+' button',el=>el===document.activeElement));
 const trash=feed+' [data-action="delete"]';
 await page.click(trash);await page.waitForSelector('dialog[open]');
 assert.match(await page.$eval('dialog[open]',el=>el.innerText),/Remove this message/);
 await click('Keep message');
 assert.equal(await page.evaluate(()=>window.dismissals.length),0);
 await page.click(trash);await click('Remove message');
 await page.waitForFunction(()=>document.querySelector('[aria-label="Shared messages and notes"]')?.textContent.includes('No messages'));
 assert.deepEqual(await page.evaluate(()=>window.dismissals),[{method:'DELETE',id:'share:one',owner:'farm'}]);
 assert.match(await page.$eval('[aria-label="Choose Asset Register view"]',el=>el.innerText),/0 updates/);
 // Noted dismisses only the selected delivery, and a failed request remains retryable.
 await page.evaluate(()=>{
   const fetchFixture=window.fetch;
   window.fetch=async(...args)=>{
     if(args[0]!=='/api/received-register/messages')return fetchFixture(...args);
     window.fetch=fetchFixture;
     return new Response(null,{status:503});
   };
   ReactDOM.flushSync(()=>window.fixtureRoot.render(React.createElement(require('components/asset-register/SharedRegisterWorkspace').default,{
     key:'single-delivery',businessName:'Example Farm',readOwner:'farm',
     assets:[{id:'tractor',title:'Tractor',card:React.createElement('article',null,'Shared tractor')}],
     messages:[{id:'share:tractor',assetId:'tractor',kind:'share',title:'Assets shared',assetTitle:'Tractor',author:'Example Farm',date:'2026-12-03',text:'Tractor',sharedAssets:['Tractor'],unread:true}],
   })));
 });
 await click('Messages & Notes');
 await page.click('[aria-label="Open message: Assets shared"]');
 assert.equal(await page.$eval('[role="dialog"] h2',e=>e.innerText),'Tractor');
 assert.match(await page.$eval('[role="dialog"]',e=>e.innerText),/Example Farm shared the Tractor with you/);
 await click('Noted');
 await page.waitForSelector('[role="dialog"] [role="alert"]');
 await click('Noted');
 await page.waitForSelector('[role="dialog"]',{hidden:true});
 assert.deepEqual(await page.evaluate(()=>window.dismissals.at(-1)),{method:'DELETE',id:'share:tractor',owner:'farm'});
 assert.match(await page.$eval(feed,e=>e.innerText),/No messages/);
 await click('Assets');
 assert.match(await page.$eval('[data-shared-register-workspace]',e=>e.innerText),/Shared tractor/);
 // A fresh visit always shows the sender, including visits with an old opened URL.
 for (const [key,width] of [['first-visit',1440],['new-visit',390]]){
   await page.setViewport({width,height:900});
   await page.evaluate(key=>{
     function Opened(){React.useEffect(()=>{window.entryOpens=(window.entryOpens||0)+1;},[]);return React.createElement('section',{'data-opened-fixture':true},'Shared register');}
     ReactDOM.flushSync(()=>window.fixtureRoot.render(React.createElement(require('components/SharedEnquiryLanding').default,{
       key,returnTo:'/asset-share/example?open=1',access:'active',
       summary:{senderName:'Skimmelkrans Boerdery',assetCount:5},
       protectedShares:[{token:'protected-example',date:'16 Nov 2026, 09:15'}],
     },React.createElement(Opened))));
   },key);
   assert.equal(await page.$('[data-opened-fixture]'),null);
   assert.equal(await page.evaluate(()=>window.entryOpens||0),key==='first-visit'?0:1);
   assert.equal(await page.$eval('main',el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
   assert.equal(await page.$eval('h1',el=>el.textContent),'Asset details. Shared with you.');
   assert.equal(await page.$eval('h1 + p',el=>el.textContent),'Shared by Skimmelkrans Boerdery');
   const welcomeColours = await page.evaluate(() => {
     const root = document.documentElement;
     const before = root.getAttribute('data-background');
     const colours = () => ['h1 span', 'h1 span + span', 'h1 + p', 'h1 + p strong', 'h1 + p + p', 'main button strong']
       .map(selector => getComputedStyle(document.querySelector(selector)).color);
     const light = colours();
     root.dataset.background = 'dark';
     const dark = colours();
     if (before === null) root.removeAttribute('data-background');
     else root.dataset.background = before;
     return {light, dark, restored: colours()};
   });
   assert.notEqual(welcomeColours.light[0], 'rgb(255, 255, 255)');
   assert.deepEqual(welcomeColours.dark.slice(0, 4), Array(4).fill('rgb(255, 255, 255)'));
   assert.deepEqual(welcomeColours.dark.slice(4), welcomeColours.light.slice(4));
   assert.deepEqual(welcomeColours.restored, welcomeColours.light);
   assert.equal(await page.$eval('h1 + p + p',el=>el.textContent),'5 assets shared');
   assert.equal(await page.$$eval('h1 + p + p svg rect',nodes=>nodes.length),4);
   assert.equal(await page.$eval('main button',el=>el.textContent),'Open');
   assert.match(await page.$eval('a[href="/asset-share/protected-example"]',el=>el.innerText),/Open protected share[\s\S]*16 Nov/);
   const layout=await page.evaluate(()=>{
     const copy=document.querySelector('main section').getBoundingClientRect();
     const open=document.querySelector('main button').getBoundingClientRect();
     return {width:open.width,height:open.height,verticalGap:open.top-copy.bottom,horizontalGap:open.left-copy.right,
       centerOffset:Math.abs((open.top+open.height/2)-(copy.top+copy.height/2)),overflow:document.documentElement.scrollWidth>innerWidth};
   });
   assert.equal(layout.overflow,false);
   if(width===390) assert.ok(layout.verticalGap>=24 && layout.height<110);
   else {
     assert.ok(layout.horizontalGap>=80 && layout.centerOffset<1);
     assert.ok(Math.abs(layout.height-layout.width*3/4)<1,'Desktop Open tile follows the 4:3 proportions');
   }
   await page.screenshot({path:'/tmp/aim4-welcome-'+width+'.png'});
   await page.click('main button');await page.waitForSelector('[data-opened-fixture]');
 }
 await page.evaluate(()=>ReactDOM.flushSync(()=>window.fixtureRoot.render(React.createElement(require('components/SharedAssetPasswordGate').default,{
   token:'locked-example',senderName:'Example Farm',assetCount:10,
 }))));
 assert.equal(await page.$eval('h1',el=>el.textContent),'Asset details. Shared with you.');
 assert.equal(await page.$eval('h1 + p',el=>el.textContent),'Shared by Example Farm');
 assert.equal(await page.$eval('h1 + p + p',el=>el.textContent),'10 assets shared');
 assert.equal(await page.$eval('main button',el=>el.textContent),'Open');
 await page.click('main button');
 await page.waitForSelector('dialog[open] input[type=password]');
 await page.keyboard.press('Escape');
 await page.setViewport({width:1440,height:1100});
 // Exercise the register's descendant min-width reset after the badge styles, as in the website bundle.
 const registerReset = await page.addStyleTag({content:'[data-website-canvas] * {min-width:0}'});
 // A viewed register can still have unread updates.
 for (const unread of [1,12,1234,0,null]) {
   await page.evaluate(unread => {
     const row = React.createElement(require('components/leads/SharedInboxRow').default,{
       title:'Shared asset register',sender:'Example Farm',date:'02 Dec 2026',href:'/leads?sender=farm',fullRegister:true,assetCount:2,viewed:true,unread,
     });
     ReactDOM.flushSync(() => window.fixtureRoot.render(React.createElement('section', {
       className:require('app/leads/page.module.css').leadsRegisterPanel,
       'data-website-canvas':'',style:{zoom:1.06},
     },row)));
   },unread);
   const badges = await page.$$eval('#app [role="img"][aria-label]', nodes => nodes.map(n => [n.textContent.trim(), n.getAttribute('aria-label')]));
   assert.deepEqual(badges, unread ? [[String(unread), unread+' unread '+(unread===1?'update':'updates')]] : []);
   assert.equal(await page.$eval('#app section[data-new]',row=>getComputedStyle(row).backgroundColor),
     unread ? 'rgb(245, 251, 247)' : 'rgb(255, 255, 255)');
   if (unread) {
     const {width,height,centerOffset,clearance} = await page.$eval('#app [role="img"]', badge => {
       const rect = badge.getBoundingClientRect();
       const range = document.createRange();
       range.selectNodeContents(badge);
       const label = range.getBoundingClientRect();
       return {width:rect.width,height:rect.height,centerOffset:(label.left+label.right-rect.left-rect.right)/2,
         clearance:Math.min(label.left-rect.left,rect.right-label.right)};
     });
     assert.ok(Math.abs(width-height)<1, `Unread badge for ${unread} measures ${width} × ${height} at 106% zoom`);
     assert.ok(Math.abs(centerOffset)<1 && clearance>=3,'Unread count is centered with room on both sides');
   }
   assert.equal(await page.$eval('a',a=>a.getAttribute('href')),'/leads?sender=farm');
 }
 await registerReset.evaluate(node => node.remove());
 // Only a genuinely empty inbox should suggest requesting access from a client.
 const request = '#received-enquiries [aria-labelledby="share-request-title"]';
 await page.evaluate(() => {
   window.requestCopies = [];
   Object.defineProperty(navigator, 'clipboard', {configurable:true, value:{
     writeText: async text => window.requestCopies.push(text),
   }});
   window.mountEmptyInbox = props => ReactDOM.flushSync(()=>window.fixtureRoot.render(
     React.createElement(require('app/business/BusinessSharedAssets').default, {
       key:'empty', shares:[], notice:'', requestFor:{email:'service@example.test',businessName:'Smith & Co'}, ...props,
     }),
   ));
   window.mountEmptyInbox({notice:'Please verify your account.'});
 });
 assert.equal(await page.$(request),null);
 await page.evaluate(()=>window.mountEmptyInbox({remaining:new Promise(()=>{})}));
 assert.equal(await page.$(request),null);
 await page.evaluate(()=>window.mountEmptyInbox({remaining:Promise.reject(Error('Offline'))}));
 await page.waitForFunction(()=>document.body.textContent.includes('Some shared assets could not load'));
 assert.equal(await page.$(request),null);
 await page.evaluate(()=>window.mountEmptyInbox({}));
 assert.equal(await page.$('#received-enquiries input[type="search"]'),null);
 await page.click(request+' button');
 await page.waitForFunction(()=>document.body.textContent.includes('Message copied'));
 assert.deepEqual(await page.evaluate(()=>window.requestCopies),[
   'Hi, could you please share the asset with Smith & Co on atASSET? Use service@example.test and choose what we can view or update. Thanks!',
 ]);
 await page.evaluate(()=>{delete navigator.clipboard;});
 await page.click(request+' button');
 await page.waitForFunction(()=>document.body.textContent.includes('manually'));
 assert.equal(await page.evaluate(()=>getSelection().toString()),(await page.evaluate(()=>window.requestCopies))[0]);
 console.log('PASS shared inbox first request, copy and manual fallback');
 // Ten sender cards per page, including the asynchronously loaded remainder.
 const pager = 'nav[aria-label="Shared assets pagination"]';
 const inboxSearch = '#received-enquiries input[type="search"]';
 await page.evaluate(() => {
   const shares = Array.from({length:23}, (_,i) => ({
     owner:String(i), sender:'Sender '+i, date:'2026-12-02', viewed:i<20, unread:0,
     assets:[{id:String(i),title:'Tractor',serial:'serial-'+i}],
   }));
   const remaining = new Promise(resolve => { window.loadMoreShares = () => resolve(shares.slice(10)); });
   ReactDOM.flushSync(() => window.fixtureRoot.render(React.createElement(require('app/business/BusinessSharedAssets').default,
     {key:'pagination',shares:shares.slice(0,10),remaining,notice:''})));
 });
 assert.equal(await page.$(pager),null);
 await page.evaluate(()=>window.loadMoreShares());
 await page.waitForSelector(pager);
 const checkPage = async (number,first,length,range) => {
   await page.waitForSelector(pager+'[data-page="'+number+'"]');
   assert.equal(await page.$$eval('#received-enquiries article',cards=>cards.length),length);
   assert.equal(await page.$eval('#received-enquiries article h3',h=>h.textContent),'Sender '+first);
   assert.ok((await page.$eval(pager,nav=>nav.textContent)).includes(range+' of 23 shares'));
 };
 await checkPage(1,0,10,'1–10');
 assert.ok(await page.$(pager+' [aria-label="Previous page"]:disabled'));
 await page.click(pager+' [aria-label="Next page"]');
 await checkPage(2,10,10,'11–20');
 await page.click(pager+' [aria-label="Previous page"]');
 await checkPage(1,0,10,'1–10');
 await page.click(pager+' [aria-label*="Jump to page"]');
 await page.keyboard.type('3');
 await page.keyboard.press('Enter');
 await checkPage(3,20,3,'21–23');
 assert.ok(await page.$(pager+' [aria-label="Next page"]:disabled'));
 await page.type(inboxSearch,'serial-0');
 assert.equal(await page.$(pager),null);
 assert.equal(await page.$eval('#received-enquiries article h3',h=>h.textContent),'Sender 0');
 await page.keyboard.press('Escape');
 await checkPage(1,0,10,'1–10');
 await page.click(pager+' [aria-label="Next page"]');
 await page.click('[aria-label="Shared asset summary"] button:first-child');
 assert.equal(await page.$(pager),null);
 assert.equal(await page.$$eval('#received-enquiries article',cards=>cards.length),3);
 await page.click('[aria-label="Shared asset summary"] button:last-child');
 await checkPage(1,0,10,'1–10');
 console.log('PASS shared inbox paging, jump, full-list search and status filters');
 // The New tile counts each register once, including an already-opened one with new activity.
 await page.evaluate(() => {
   const shares = [1,2,9,10,23].map((size,index) => ({
     owner:String(index), sender:'Farm '+index, date:'2026-12-02', viewed:index !== 0, unread:0,
     assets:Array.from({length:size},(_,n) => ({id:String(n),title:'Tractor '+n,serial:''})),
   }));
   const unreadCounts = new Promise(resolve => { window.resolveInboxCounts = resolve; });
   ReactDOM.flushSync(() => window.fixtureRoot.render(React.createElement(require('app/business/BusinessSharedAssets').default,
     {shares,unreadCounts,notice:''})));
 });
 const tiles = '[aria-label="Shared asset summary"] button';
 const counts = () => page.$$eval(tiles, buttons => buttons.map(b => b.querySelector('strong').textContent));
 const rows = '#received-enquiries article';
 assert.deepEqual(await counts(),['…','…','5']);
 const cardColours = () => page.$$eval(rows+' > section', cards => cards.map(card => getComputedStyle(card).backgroundColor));
 const white='rgb(255, 255, 255)', mint='rgb(245, 251, 247)';
 assert.deepEqual(await cardColours(),[mint,white,white,white,white]);
 assert.deepEqual(await page.$$eval(rows, cards => cards.map(card => {
   const svg = card.querySelector('svg');
   if (svg.querySelectorAll('rect').length === 4) return 'group';
   return svg.querySelector('path').getAttribute('d').startsWith('M5 5') ? 'book' : 'cube';
 })),['cube','group','group','book','book']);
 await page.evaluate(() => window.resolveInboxCounts({0:2,1:1,2:0,3:0,4:0}));
 await page.waitForFunction(selector => document.querySelector(selector+' strong')?.textContent === '2',{},tiles);
 assert.deepEqual(await counts(),['2','3','5']);
 assert.deepEqual(await cardColours(),[mint,mint,white,white,white]);
 await page.click(tiles+':nth-child(1)');
 assert.deepEqual(await page.$$eval(rows+' a',links => links.map(a=>a.getAttribute('href'))),['/business?sender=0','/business?sender=1']);
 await page.click(tiles+':nth-child(2)');
 assert.deepEqual(await page.$$eval(rows+' a',links => links.map(a=>a.getAttribute('href'))),['/business?sender=2','/business?sender=3','/business?sender=4']);
 await page.click(tiles+':nth-child(3)');
 assert.equal(await page.$eval(rows+' h3', el=>el.textContent),'Farm 0');
 assert.deepEqual(await page.$$eval(rows+' p', list=>list.slice(0,2).map(p=>p.textContent)),[
   'Shared asset register · 1 asset · Received 02 Dec 2026','Shared asset register · 2 assets · Received 02 Dec 2026',
 ]);
 const inboxFilter = 'button[aria-label="Filter shared assets"]';
 await page.click(inboxFilter);
 await page.click('button[data-choice=""]'); // All years
 await click('December');
 await click('Apply filters');
 await page.waitForSelector('button[aria-label="Filter shared assets, December"]');
 await page.type('#received-enquiries input[type="search"]','Farm 0');
 await page.click('button[aria-label="Clear filters"]');
 assert.equal(await page.$eval(inboxFilter,button=>button===document.activeElement),true);
 assert.equal(await page.$$eval(rows,list=>list.length),1,'Clearing filters preserves the search');
 await page.focus('#received-enquiries input[type="search"]');
 await page.keyboard.press('Escape');
 await page.waitForFunction(selector=>document.querySelectorAll(selector).length===5,{},rows);
 // Observe native link activations after React handlers, without navigating the fixture.
 await page.evaluate(selector=>{
   window.inboxOpens=[];
   window.recordInboxOpen=event=>{
     const link=event.target.closest(selector+' a');
     if (!link || event.defaultPrevented) return;
     window.inboxOpens.push([link.getAttribute('href'),link.target]);
     event.preventDefault();
   };
   document.addEventListener('click',window.recordInboxOpen);
 },rows);
 assert.equal(await page.$eval(rows+' a',link=>link.dataset.tooltip),'Open in a new tab');
 assert.equal(await page.$eval(rows+' [data-action="delete"]',button=>button.dataset.tooltip),'Remove from Shared Assets');
 for (const target of [' h3',' p',' svg',' a']) await page.click(rows+target);
 await page.click(rows,{count:2});
 await page.focus(rows+' a');
 await page.keyboard.down('Enter');
 await page.keyboard.down('Enter');
 await page.keyboard.up('Enter');
 assert.deepEqual(await page.evaluate(()=>window.inboxOpens),Array(6).fill(['/business?sender=0','_blank']));
 for(const width of [1440,390]) {
   await page.setViewport({width,height:900});
   const fits = await page.$eval(rows, card => {
     const open=card.querySelector('a').getBoundingClientRect();
     const remove=card.querySelector('[data-action="delete"]').getBoundingClientRect();
     const bubble=card.querySelector('[role="img"][aria-label]');
     const badge=bubble.getBoundingClientRect();
     const icon=bubble.parentElement.getBoundingClientRect();
     const box=card.getBoundingClientRect();
     return [open,remove,badge].every(r=>r.left>=box.left && r.right<=box.right+1) &&
       Math.abs(badge.width-badge.height)<1 && badge.left<icon.left && badge.top<icon.top && badge.right>icon.left && badge.bottom>icon.top &&
       Math.abs(open.height-remove.height)<1 && remove.width>=44 && badge.height<open.height;
   });
   assert.ok(fits,'Badge and trash button fit the card at '+width+'px');
   assert.ok(await page.$eval('button[aria-label="Refresh shared assets"]',button=>{
     const input=button.parentElement.parentElement.querySelector('input[type="search"]');
     const rect=button.getBoundingClientRect(), field=input.getBoundingClientRect();
     return field.right<=rect.left && rect.right<=innerWidth && rect.width>=44 &&
       Math.abs(rect.height-rect.width)<1 && button.dataset.tooltip==='Refresh shared assets';
   }),'Round Refresh control fits inside the search field at '+width+'px');
 }
 await page.click(rows+' [data-action="delete"]');
 await page.waitForSelector('dialog[open]');
 await click('Keep register');
 assert.equal(await page.evaluate(()=>{
   document.removeEventListener('click',window.recordInboxOpen);
   return window.inboxOpens.length;
 }),6,'Removing or keeping a share must not open it');
 assert.equal(await page.$$eval(rows,cards => cards.length),5);
 await page.setViewport({width:1440,height:1100});
 // Report permissions do not add a generic download control to the shared register.
 await page.evaluate(() => {
   ReactDOM.flushSync(() => window.fixtureRoot.render(React.createElement(require('components/asset-register/SharedRegisterWorkspace').default, {
     key:'allowed-report', businessName:'Example Farm', assets:[],
     report:{audience:'Dealer',token:'allowed-report',canDownload:true},
   })));
 });
 assert.deepEqual(await page.$$eval('[data-shared-register-workspace] header button',buttons=>buttons.map(b=>b.innerText.trim())),['Dealer view','Filters']);
 const registerPicker='[data-shared-register-workspace] header button[role="combobox"]';
 await page.click(registerPicker);
 await page.waitForSelector('[data-admin-select-menu] [role="option"]',{visible:true});
 await page.click('[data-admin-select-menu] [role="option"]:last-child');
 assert.equal(await page.$eval(registerPicker,b=>b.innerText.trim()),'Asset view');
 const checkFoldedLayout=async selector=>{
   const layout=await page.$eval(selector,el=>{
     const header=el.closest('header');
     const footer=header.lastElementChild;
     const box=footer.getBoundingClientRect();
     const note=footer.firstElementChild.getBoundingClientRect();
     const actions=footer.lastElementChild.getBoundingClientRect();
     const title=header.querySelector('h2').getBoundingClientRect();
     const css=getComputedStyle(footer);
     return {border:css.borderTopWidth,spacing:css.marginBlockStart===css.paddingBlockStart,
       inset:Math.abs(box.left-title.left),right:Math.abs(box.right-actions.right),
       offset:Math.abs((note.top+note.bottom-actions.top-actions.bottom)/2)};
   });
   assert.equal(layout.border,'1px');
   assert.ok(layout.spacing && layout.inset<2 && layout.right<2 && layout.offset<2,JSON.stringify(layout));
 };
 const triggerFor=title=>'header button[data-details-for="'+title+'"]';
 const menuFor=title=>'[role=group][aria-label="Views for '+title+'"]';
 const landini='Landini Super 110', view=triggerFor(landini), menu=menuFor(landini);
 const assetPanel='section[aria-label="Asset details"]', financePanel='section[aria-label="Finance details"]';
 const selectView=async (name,title=landini)=>{
   const list=menuFor(title), trigger=triggerFor(title);
   const expanded=await page.$eval(trigger,b=>b.getAttribute('aria-expanded')==='true');
   if(expanded===(name==='Hide details')) await page.click(trigger);
   if(name==='Hide details') return;
   if(name==='Licensing view') {
     assert.equal(await page.$(list),null,'Licensing has no asset view switcher');
     return;
   }
   await page.waitForSelector(list,{visible:true,timeout:4500});
   await page.$$eval(list+' button',(buttons,name)=>buttons.find(b=>b.textContent.trim()===name).click(),name);
 };
 // A licensing register can contain a historical renewal and an asset shared only for dealer work.
 await page.evaluate(()=>{
   const {default:Card,savedPaperwork}=require('app/leads/SharedPaperworkCard');
   const snapshot={id:'tractor',serialNumber:'VIN-456',photos:['/api/asset-register/uploads/first','/api/asset-register/uploads/second'],specsJson:{licenseStatus:'yes',licenseRenewalDate:'2099-12-17'},licenseRegistrationNumber:'CAW 001 001',value:220400};
   ReactDOM.flushSync(()=>window.fixtureRoot.render(React.createElement(React.Fragment,null,
     React.createElement(Card,{id:'tractor',title:'John Deere 6135B',details:savedPaperwork({leadType:'license_renewal',assetRegisterItemId:'tractor',assetSnapshot:snapshot,includedSections:{}},'tractor','')}),
     React.createElement(Card,{id:'hilux',title:'Toyota Hilux',unavailable:'Licence details not shared'}))));
 });
 assert.equal(await page.$eval('#asset-tractor [data-status]',el=>el.textContent),'Licensed');
 assert.match(await page.$eval('#asset-tractor',card=>card.innerText),/Registration\s+CAW 001 001/);
 assert.equal(await page.$eval('#asset-tractor time[datetime="2099-12-17"]',el=>el.textContent),'17 Dec 2099');
 assert.match(await page.$eval('#asset-hilux',card=>card.innerText),/Licence details not shared/);
 assert.doesNotMatch(await page.$eval('#app',el=>el.innerText),/220.?400|Excl\. VAT|Manage/);
 await selectView('Licensing view','John Deere 6135B');
 assert.equal(await page.$eval('#asset-tractor [data-detail-icon="serial"]',svg=>svg.parentElement.nextElementSibling.textContent),'VIN-456');
 assert.equal(await page.$eval('#asset-tractor img',img=>img.getAttribute('src')),'/api/asset-register/uploads/first');
 await page.$eval('#asset-tractor [aria-label="Show next photo"]',button=>button.click());
 assert.equal(await page.$eval('#asset-tractor img',img=>img.getAttribute('src')),'/api/asset-register/uploads/second');
 assert.equal(await page.$eval('#asset-hilux',e=>e.querySelectorAll('img,button').length),0);
 // Historical finance documents use the owner row and retain only the saved links.
 await page.evaluate(()=>{
   const {default:Card,savedPaperwork}=require('app/leads/SharedPaperworkCard');
   const lead={leadType:'finance',assetRegisterItemId:'legacy',includedSections:{},
     assetSnapshot:{isFinanced:true,financeCurrentOutstandingExVat:10000,documents:[{url:'/saved/agreement.pdf',fileName:'Agreement.pdf'}]}};
   ReactDOM.flushSync(()=>window.fixtureRoot.render(React.createElement(Card,{key:'legacy',id:'legacy',title:'Saved tractor',details:savedPaperwork(lead,'legacy','')})));
 });
 const savedHeader='#asset-legacy header';
 assert.equal(await page.$(savedHeader+' [role=combobox]'),null,'A saved finance-only share omits the view menu');
 assert.match(await page.$eval(savedHeader,el=>el.innerText),/11.500[\s›‹]+Outstanding balance · Incl\. VAT/);
 await page.click(savedHeader+' button[aria-pressed="true"]');
 assert.match(await page.$eval(savedHeader,el=>el.innerText),/10.000[\s›‹]+Outstanding balance · Excl\. VAT/);
 await click('View details');
 const savedDocs='button[aria-label="View documents for Saved tractor"]';
 assert.equal(await page.$eval(savedDocs,el=>el.lastElementChild.textContent),'1');
 assert.equal(await page.$('[data-tooltip="Add document"]'),null);
 await page.click(savedDocs);
 await page.waitForFunction(()=>document.querySelector('[role=dialog]')?.textContent.includes('Agreement.pdf'));
 assert.equal(await page.$('[role=dialog] a[href]'),null,'Historical shared documents have the same file access as live ones');
 await page.click('[aria-label="Close Documents"]');

 await page.evaluate(()=>{
   // The browser fixture uses about:blank. Production serves these controls over HTTPS.
   if (!crypto.randomUUID) crypto.randomUUID=()=> '00000000-0000-4000-8000-000000000001';
   const props={ids:['empty','saved'],token:'live-licence',report:{ownership:{saved:{registeredOwner:'Test Farms',engineNumber:'EN009'}},audience:'Licence renewal partner',date:'2026-12-01',rows:[
     {Asset:'Tractor A','Serial / VIN':'Not available',Status:'Not available'},
     {Asset:'Tractor B','Serial / VIN':'VIN-123',Registration:'CAW 123',Status:'Licensed',Expiry:'2027-12-17'}]},
     photos:[[],['/api/asset-register/uploads/photo-a','/api/asset-register/uploads/photo-b']],actions:[],canDownload:false,showFiles:false};
   ReactDOM.flushSync(()=>window.fixtureRoot.render(React.createElement(require('components/SharedAudienceRegister').default,props)));
 });
 const registrationSearch='input[placeholder="Search by asset name or registration"]';
 await page.type(registrationSearch,'CAW-123');
 assert.equal(await page.$('#asset-empty'),null);
 assert.equal(await page.$eval('#asset-saved time',el=>el.textContent),'17 Dec 2027');
 assert.equal(await page.$$eval('[data-shared-register-workspace] header button',buttons=>buttons.some(b=>b.innerText.trim()==='Summary')),false);
 assert.equal(await page.$('[role=dialog]'),null);
 await page.$eval(registrationSearch,e=>{e.focus();e.select();});
 await page.keyboard.press('Backspace');
 await page.waitForSelector('#asset-empty');
 await checkFoldedLayout(triggerFor('Tractor B'));
 await selectView('Licensing view','Tractor A');
 await page.waitForSelector('#asset-empty [data-detail-icon="serial"]');
 assert.match(await page.$eval('#asset-empty [data-photo-notice]',e=>e.textContent),/No photos available.*No photos have been shared/);
 assert.equal(await page.$eval('#asset-empty [data-detail-icon="serial"]',i=>i.parentElement.nextElementSibling.textContent),'Not recorded');
 await selectView('Licensing view','Tractor B');
 await page.waitForSelector('#asset-saved [data-detail-icon="registration"]');
 assert.equal(await page.$eval('#asset-saved [data-detail-icon="serial"]',i=>i.parentElement.nextElementSibling.textContent),'VIN-123');
 await page.$eval('#asset-saved [aria-label="Show next photo"]',button=>button.click());
 await checkPhotoRail(page,'Licensing');
 assert.equal(await page.$eval('#asset-saved img',img=>img.getAttribute('src')),'/api/asset-register/uploads/photo-b');
 assert.match(await page.$eval('#asset-saved',el=>el.innerText),/Test Farms/);
 const licensingPanel='section[aria-label="Licensing details"]';
 await page.waitForSelector('#asset-saved '+licensingPanel);
 assert.match(await page.$eval('#asset-saved',el=>el.innerText),/EN009/);
 assert.match(await page.$eval('#asset-saved',el=>el.innerText),/Test Farms/);
 assert.equal(await page.$('#asset-saved button[aria-label="Edit Owner"]'),null);
 assert.doesNotMatch(await page.$eval('#asset-saved',el=>el.innerText),/VAT|Insured|Financed|Usage|Condition/);
 await selectView('Hide details','Tractor B');
 assert.equal(await page.$('#asset-saved '+licensingPanel),null);
 const other=triggerFor('Tractor A');
 if(await page.$eval(other,b=>b.getAttribute('aria-expanded')==='true')) await page.click(other);
 await page.click(other);
 await page.waitForSelector('#asset-empty '+licensingPanel,{timeout:4000});
 await page.click(other);
 // Licence Manage uses the dealer card layout, with only the actions granted on the share.
 async function openLicenceMenu(actions, readOnly=false, guest=false, openMenu=true, website=false, sharedDisc=false) {
   await page.evaluate(({actions,readOnly,guest,website,sharedDisc})=>{
     const props={ids:['tractor'],token:'licence-menu',report:{audience:'Licence renewal partner',photoCategories:{tractor:'Tractors'},documents:sharedDisc ? [{assetId:'tractor',assetIndex:0,id:'disc',title:'Current disc.pdf'}] : [],rows:[{Asset:'John Deere 5075E','Serial / VIN':'Not available',Make:'John Deere',Model:'5075E',Year:2022,Status:'Licensed','Required licence type':'Code 10',Expiry:'Not available'}],date:'2026-12-01'},
       photos:[[]],actions,canDownload:false,showFiles:false,readOnly,guestReturnTo:guest ? '/asset-share/licence-menu' : undefined};
     const register=React.createElement(require('components/SharedAudienceRegister').default,
       {...props,key:[...actions,readOnly,guest].join('-')});
     const canvas=website && React.createElement(require('components/WebsitePortal').WebsiteCanvasContext.Provider,{value:true},
       React.createElement('div',{className:require('components/SiteWorkspaceZoom.module.css').canvas,'data-website-canvas':'',
         style:{width:1440,zoom:1.06,'--website-dialog-reference-width':'1400px','--website-design-vw':'14.4px'}},
         register,React.createElement('div',{id:'aim4price-website-overlays'})));
     ReactDOM.flushSync(()=>window.fixtureRoot.render(canvas || register));
   },{actions,readOnly,guest,website,sharedDisc});
   if (!openMenu) return;
   await page.click('button[aria-label="Manage John Deere 5075E"]');
   await page.waitForSelector('[role="dialog"] [data-manage-actions]');
 }
 const licenceGrid='[role="dialog"] [data-manage-actions]';
 const licenceActions=['licence','history','upload'];
 await page.evaluate(()=>{
   const original=window.fetch;
   window.fetch=async(url,options)=>{
     const path=new URL(url,'https://fixture.test');
     if(path.pathname.endsWith('/photos') && path.searchParams.has('licence')) {
       window.licencePhotos ??= [];
       if(options?.method==='POST') window.licencePhotos=options.body.getAll('files').map((file,index)=>({id:'saved-'+index,name:file.name,url:URL.createObjectURL(file)}));
       if(options?.method==='DELETE') window.licencePhotos=window.licencePhotos.filter(photo=>photo.id!==path.searchParams.get('id'));
       return Response.json({photos:window.licencePhotos});
     }
     if(path.pathname.endsWith('/role-paperwork') && path.searchParams.get('action')==='licence')
       return Response.json({version:'1',answers:{licenseStatus:'Licensed',licenseRegistrationNumber:'CAW 001'}});
     if(!path.pathname.endsWith('/identity')) return original(url,options);
     const scope=path.searchParams.get('scope');
     if(options?.method==='PATCH') window.savedIdentity=JSON.parse(options.body);
     const fields=scope==='yearModel' ? {yearModel:'2022'} : scope==='serialNumber' ? {serialNumber:'VIN-456'} :
       {title:'John Deere 5075E',brand:'John Deere',model:'5075E',serialNumber:'',...(scope!=='assetIdentity' && {yearModel:'2022',engineNumber:'EN009',registeredOwner:'Test Farms'})};
     return Response.json({kind:'tractor',family:'Tractors',version:'revision-1',fields});
   };
 });
 const font=fs.readFileSync(path.join(root,'public/fonts/montserrat-latin.woff')).toString('base64');
 const applyMontserrat=()=>page.addStyleTag({content:'@font-face{font-family:Montserrat;src:url(data:font/woff;base64,'+font+') format("woff");font-weight:100 900} :root{--font-heading:Montserrat;--font-body:Montserrat;--font-montserrat:Montserrat}body{font-family:Montserrat}'});
 const licenceFont=await applyMontserrat();
 await page.evaluate(()=>document.fonts.load('600 16px Montserrat'));
 const allLicenceActions=['assetIdentity','yearModel',...licenceActions,'serialNumber','addPhotos'];
 for (const [width,website] of [[1536,true],[320,false],[768,false],[1024,false],[390,false]]) {
   await page.setViewport({width,height:860});
   await openLicenceMenu(allLicenceActions,false,false,true,website);
   const captions=await page.$$eval(licenceGrid+' > button', buttons=>buttons.map(button=>{
     const text=document.createRange();
     text.selectNodeContents(button.querySelector('small'));
     return text.getClientRects().length===1 && text.getBoundingClientRect().right<=button.getBoundingClientRect().right;
   }));
   assert.deepEqual(await page.$$eval(licenceGrid+' > button strong',nodes=>nodes.map(n=>n.innerText)),
     ['Update asset','Photos','Licence status','Licence details','Notes','Documents']);
   assert.deepEqual(captions,Array(6).fill(true),'All licence captions fit at '+width);
   await page.click(licenceGrid+' [data-manage-action="updateDetails"]');
   const titleInput='[role="dialog"] input[name="title"]';
   await page.waitForSelector(titleInput,{visible:true});
   if(width===1536) assert.ok(await page.$eval(titleInput,input=>{
     const dialog=input.closest('[role="dialog"]');
     const rows=[...dialog.querySelectorAll('input')].map(el=>el.getBoundingClientRect().top);
     return rows.length===5 && rows[0]===rows[1] && rows[1]===rows[2] && rows[3]===rows[4] &&
       ![dialog,...dialog.querySelectorAll('*')].some(el=>/auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight>el.clientHeight+1);
   }),'Desktop licensing identity fits in two rows without scrolling');
   const geometry=await page.$eval(titleInput,input=>{
     const dialog=input.closest('[role="dialog"]');
     const bounds=dialog.getBoundingClientRect();
     const field=input.getBoundingClientRect();
     return {width:bounds.width,left:bounds.left,right:bounds.right,hit:document.elementFromPoint(field.x+field.width/2,field.y+field.height/2)===input,
       dialogs:[...document.querySelectorAll('[role="dialog"]')].filter(d=>d.getClientRects().length).length};
   });
   assert.ok(geometry.width>Math.min(300,width/2) && geometry.left>=0 && geometry.right<=width+1 && geometry.hit && geometry.dialogs===1,
     'Manage opens one visible and usable identity editor: '+JSON.stringify(geometry));
   const sizes=await page.$$eval('[role="dialog"] footer button',buttons=>buttons.map(b=>b.getBoundingClientRect().width/b.closest('footer').getBoundingClientRect().width));
   assert.ok(sizes.every(r=>r<.49),'Update asset footer uses standard button widths at '+width+': '+sizes);
   await page.click(titleInput);
   await page.keyboard.press('Escape');
   await page.waitForSelector(licenceGrid,{visible:true});
   await page.click(licenceGrid+' [data-manage-action="updateDetails"]');
   await page.waitForSelector(titleInput,{visible:true});
   await page.type(titleInput,' (licence)');
   await click('Next');
   const yearField='[role="dialog"] [data-asset-detail-edit-target="year"] input';
   await page.waitForSelector(yearField,{visible:true});
   assert.deepEqual(await page.$$eval('[role="dialog"] form label',labels=>labels.map(l=>l.textContent)),['Owner','Year model']);
   await page.click(yearField,{clickCount:3});await page.keyboard.type('2023');
   await click('Back');
   assert.equal(await page.$eval(titleInput,input=>input.value),'John Deere 5075E (licence)');
   await click('Next');
   assert.equal(await page.$eval(yearField,input=>input.value),'2023');
   await click('Save changes');
   await page.waitForSelector(licenceGrid,{visible:true});
   assert.deepEqual(await page.evaluate(()=>window.savedIdentity),{version:'revision-1',patch:{title:'John Deere 5075E (licence)',yearModel:'2023'}});
   await page.keyboard.press('Escape');
 }
 await licenceFont.evaluate(node=>node.remove());
 await page.setViewport({width:1440,height:1100});
 await openLicenceMenu(['assetIdentity','yearModel','licence'],false,false,false);
 await selectView('Licensing view','John Deere 5075E');
 await page.click('#asset-tractor details summary');
 const expiryHint='#asset-tractor button[aria-label="Edit Disc expiry: Not recorded"]';
 assert.deepEqual(await page.$$eval('#asset-tractor [data-guidance]',nodes=>nodes.map(n=>n.getAttribute('aria-label'))),['Edit Disc expiry: Not recorded']);
 assert.equal(await page.$eval(expiryHint,el=>getComputedStyle(el).animationDuration),'2s');
 assert.ok(await page.$('#asset-tractor button[aria-label="Edit Required type: Code 10"]'));
 await page.click(expiryHint);
 await assertShortcut('[data-question="licenseRenewalDate"] + * input:not([type=hidden])');
 assert.ok(await page.$$eval('[role=dialog] [data-guidance]',els=>els.every(el=>!el.getAnimations().length)),
   'Pending fields do not compete with the chosen expiry field');
 await page.keyboard.press('Escape');
 await page.waitForSelector('[role=dialog]',{hidden:true});
 const modelShortcut='#asset-tractor button[aria-label="Edit Model: 5075E"]';
 await page.waitForSelector(modelShortcut);
 await page.focus(modelShortcut);
 await page.keyboard.press('Enter');
 await assertShortcut('[role=dialog] input[name=model]');
 assert.equal(await page.$('#asset-tractor [data-guidance]'),null,'Hide expiry guidance while editing');
 assert.equal(await page.$$eval('[role="dialog"]',nodes=>nodes.filter(n=>n.getClientRects().length).length),1);
 assert.deepEqual(await page.$$eval('[role="dialog"] input',nodes=>nodes.map(n=>n.name)),['title','serialNumber','brand','model','engineNumber']);
 await page.type('[role="dialog"] input[name=model]',' Plus');
 await click('Save changes');
 await page.waitForFunction(()=>!document.querySelector('[role="dialog"]'));
 assert.deepEqual(await page.evaluate(()=>window.savedIdentity),{version:'revision-1',patch:{model:'5075E Plus'}});
 assert.ok(await page.$('#asset-tractor button[aria-label^="Edit Licence status"]'));
 await page.click('#asset-tractor button[aria-label^="Edit Year"]');
 const directYear='[role="dialog"] [data-asset-detail-edit-target="year"] input';
 await page.waitForSelector(directYear,{visible:true});
 await assertShortcut(directYear);
 assert.equal(await page.$$eval('[role="dialog"] form input',inputs=>inputs.length),1);
 assert.equal(await page.$eval('[role="dialog"]',d=>/usage|condition|valuation|price|machine hours/i.test(d.innerText)),false);
 await page.click(directYear,{clickCount:3});await page.keyboard.type('1799');
 assert.equal(await page.$eval(directYear,input=>input.validity.rangeUnderflow),true);
 await page.click(directYear,{clickCount:3});await page.keyboard.type('2025');
 await click('Save changes');
 await page.waitForFunction(()=>!document.querySelector('[role="dialog"]'));
 assert.deepEqual(await page.evaluate(()=>window.savedIdentity),{version:'revision-1',patch:{yearModel:'2025'}});
 await openLicenceMenu(['yearModel']);
 assert.deepEqual(await page.$$eval(licenceGrid+' > button strong',nodes=>nodes.map(n=>n.innerText)),['Update year model']);
 await page.click(licenceGrid+' [data-manage-action="yearModel"]');
 await page.waitForSelector(directYear,{visible:true});
 assert.equal(await page.$$eval('[role="dialog"] form input',inputs=>inputs.length),1);
 await page.click(directYear,{clickCount:3});await page.keyboard.type('2021');
 await click('Save changes');
 await page.waitForSelector(licenceGrid,{visible:true});
 assert.deepEqual(await page.evaluate(()=>window.savedIdentity),{version:'revision-1',patch:{yearModel:'2021'}});
 await page.keyboard.press('Escape');
 await openLicenceMenu(['assetIdentity','yearModel','licence'],true,false,false);
 await selectView('Licensing view','John Deere 5075E');
 await page.waitForSelector('#asset-tractor [data-detail-icon="serial"]');
 assert.equal(await page.$('#asset-tractor button[aria-label^="Edit "]'),null);
 assert.equal(await page.$('#asset-tractor [data-guidance]'),null);
 assert.match(await page.$eval('#asset-tractor',el=>el.innerText),/Not recorded/);
 assert.equal(await page.$('#asset-tractor button[class*="previewUploadPill"]'),null);
 await openLicenceMenu(['addPhotos'],false,false,false);
 const sizes=await page.$$eval('#asset-tractor [class*="assetHeaderActions"] button:not([data-admin-select] *, [role=group] *)',buttons=>buttons.map(button=>{
   const box=button.getBoundingClientRect(), rem=parseFloat(getComputedStyle(document.documentElement).fontSize);
   return {width:box.width/rem,height:box.height/rem};
 }));
 assert.equal(sizes.length,3);
 assert.ok(sizes.every(size=>size.width>=9 && size.height>=3.19 && Math.abs(size.width-sizes[0].width)<.05),'Standard full-size card actions: '+JSON.stringify(sizes));
 await selectView('Licensing view','John Deere 5075E');
 await page.waitForSelector('#asset-tractor [data-photo-notice] svg');
 assert.match(await page.$eval('#asset-tractor [data-photo-notice] strong',node=>node.innerText),/No photos available/);
 await page.click('#asset-tractor button[class*="previewUploadPill"]');
 const picker='input[aria-label="Choose asset photos"]';
 await page.waitForSelector(picker);
 await page.$eval(picker,async input=>{
   const files=new DataTransfer();
   const canvas=document.createElement('canvas');
   const jpeg=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg'));
   files.items.add(new File([jpeg],'bonnet.jpg',{type:'image/jpeg'}));
   input.files=files.files;
   input.dispatchEvent(new Event('change',{bubbles:true}));
 });
 await click('Add photos');
 await page.waitForSelector('button[aria-label="Delete bonnet.jpg"]');
 await click('Done');
 await page.click('#asset-tractor button[class*="previewUploadPill"]');
 await click('bonnet.jpg');
 await page.waitForFunction(()=>document.querySelector('img[alt="bonnet.jpg"]')?.naturalWidth>0);
 await page.click('button[aria-label="Delete bonnet.jpg"]');
 await click('Keep photo');
 await page.click('button[aria-label="Delete bonnet.jpg"]');
 await click('Delete photo');
 await page.waitForFunction(()=>document.querySelector('section[aria-label="Your uploaded photos"]')?.textContent.includes('haven’t uploaded'));
 await click('Cancel');
 await openLicenceMenu(['serialNumber','addPhotos']);
 assert.deepEqual(await page.$$eval(licenceGrid+' > button strong',nodes=>nodes.map(n=>n.innerText)),['Update serial / VIN','Photos']);
 await page.click(licenceGrid+' [data-manage-action="addPhotos"]');
 await page.waitForSelector('input[aria-label="Choose asset photos"]');
 await click('Cancel');
 await page.click(licenceGrid+' [data-manage-action="serialNumber"]');
 await page.waitForFunction(()=>document.activeElement?.name==='serialNumber');
 assert.equal(await page.$eval('[role="dialog"] h2',el=>el.textContent),'Update asset');
 assert.deepEqual(await page.$$eval('[role="dialog"] form input',xs=>xs.map(x=>x.name)),['serialNumber']);
 await page.click('input[name="serialNumber"]',{clickCount:3});await page.keyboard.type('VIN-123');
 await click('Save changes');
 await page.waitForSelector(licenceGrid,{visible:true});
 assert.deepEqual(await page.evaluate(()=>window.savedIdentity.patch),{serialNumber:'VIN-123'});
 await page.keyboard.press('Escape');
 await openLicenceMenu(['assetIdentity','serialNumber']);
 assert.equal(await page.$(licenceGrid+' [data-manage-action="serialNumber"]'),null);
 await page.click(licenceGrid+' [data-manage-action="updateDetails"]');
 await page.waitForSelector('[role="dialog"] form input[name=serialNumber]');
 assert.deepEqual(await page.$$eval('[role="dialog"] form input',xs=>xs.map(x=>x.name)),['title','brand','model','serialNumber']);
 await click('Cancel');
 await openLicenceMenu(licenceActions);
 assert.equal(await page.$eval('[role="dialog"] header p',p=>p.innerText),'Licensed');
 assert.deepEqual(await page.$$eval(licenceGrid+' > button strong',nodes=>nodes.map(n=>n.innerText)),
   ['Licence status','Licence details','Notes','Documents']);
 for (const width of [1440,390]) {
   await page.setViewport({width,height:820});
   await page.mouse.move(0,0);
   await page.evaluate(async()=>{await Promise.all(document.getAnimations().filter(a=>a.playState==='running' && a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));});
   const cards=await page.$$eval(licenceGrid+' > button',buttons=>buttons.map(button=>{
     const rect=button.getBoundingClientRect(), caption=button.querySelector('small');
     const text=document.createRange();text.selectNodeContents(caption);
     return {x:rect.x,y:rect.y,width:rect.width,icon:!!button.querySelector('svg'),
       fits:text.getClientRects().length===1 && text.getBoundingClientRect().right<=rect.right};
   }));
   assert.ok(cards.every(c=>c.icon && c.fits),'Icons and single-line descriptions fit at '+width+'px');
   assert.ok(width===1440 ? cards[0].y===cards[1].y && cards[2].y===cards[0].y && cards[3].y>cards[0].y : cards.every((c,i)=>c.x===cards[0].x && (!i || c.y>cards[i-1].y)));
 }
 await page.setViewport({width:1440,height:1100});
 await page.evaluate(()=>{
   const originalFetch=window.fetch;
   const answers={engineNumber:'EN001',registeredOwner:'Example Farm',licenseStatus:'Licensed',licenseRegistrationNumber:'CAW 001',licenseRenewalDate:'2027-12-17'};
   window.licenceAnswers=answers;
   window.fetch=async(url,options)=>{
     if (String(url).endsWith('/licence-menu/assets/tractor/documents')) return Response.json({documents:[{id:'disc',title:'Current disc.pdf',category:'licence',documentType:'licence-disc'}]});
     if (!String(url).includes('/role-paperwork?')) return originalFetch(url,options);
     if (String(url).endsWith('=history')) return Response.json({history:[{id:'1',recorded_at:'2026-12-05T23:45:00Z',name:'Renewal expert',answers:{licenseStatus:'Licensed',licenseRenewalDate:'2027-12-17'},before:{licenseStatus:'Expired'}}]});
     if (options?.method==='PUT') Object.assign(answers,JSON.parse(options.body).answers);
     return Response.json({version:'1',answers});
   };
 });
 const licenceEditor='[role="dialog"][aria-label="Update licence details"]';
 const licenceFields=licenceEditor+' fieldset[aria-label="Licence details"]';
 const licenceTile=icon=>licenceGrid+' [data-manage-action="'+icon+'"]';
 await page.click(licenceTile('status'));
 await page.waitForSelector('[role=group][aria-label="Licence status"]');
 await page.click('[role=group][aria-label="Licence status"] button[title="Expired"]');
 await click('Save status');
 await page.waitForFunction(()=>window.licenceAnswers.licenseStatus==='Expired');
 await page.waitForSelector(licenceTile('serialNumber'),{visible:true});
 await page.click(licenceTile('serialNumber'));
 await page.waitForSelector(licenceFields,{visible:true});
 assert.deepEqual(await page.$$eval(licenceFields+' > :not(legend,template)',els=>els.map(el=>el.dataset.licenceIdentity==='titleholder' ? 'Titleholder' : el.firstElementChild.textContent)),
   ['Registration number','Required licence type','Licence disc expiry date','Engine number','Registered owner','Titleholder']);
 assert.ok(await page.$$eval(licenceFields+' > :not(legend,template)',els=>{
   const boxes=els.map(el=>el.getBoundingClientRect());
   const inputs=els.slice(3,6).map(el=>el.querySelector('input:not([type=checkbox])').getBoundingClientRect());
   return boxes.slice(0,3).every((box,i)=>box.top===boxes[0].top && box.left===boxes[i+3].left) &&
     Math.abs(boxes[3].height-boxes[0].height)<6 && inputs.every(input=>Math.abs(input.top-inputs[0].top)<1) && boxes.length===6;
 }),'Licence details align in two rows of three');
 const holder=licenceFields+' input[aria-label="Titleholder"]';
 await page.type(holder,'Bank');
 await page.click(licenceFields+' input[type=checkbox]');
 assert.equal(await page.$eval(holder,input=>input.readOnly && input.value),'Example Farm');
 await page.type(licenceFields+' input[value="EN001"]','X');
 await page.type(licenceFields+' input[value="Example Farm"]',' Ltd');
 assert.equal(await page.$eval(holder,input=>input.value),'Example Farm Ltd');
 await page.click(licenceFields+' input[type=checkbox]');
 assert.equal(await page.$eval(holder,input=>input.value),'Bank');
 await page.click(licenceFields+' input[type=checkbox]');
 await page.type(licenceFields+' input[value="CAW 001"]',' 002');
 await page.click(licenceEditor+' [data-paperwork-save]');
 await page.waitForSelector(licenceTile('details'),{visible:true});
 await page.click(licenceTile('details'));
 await page.waitForSelector(licenceEditor+' textarea');
 await page.type(licenceEditor+' textarea','Disc renewed');
 await page.click(licenceEditor+' [data-paperwork-save]');
 await page.waitForFunction(()=>window.licenceAnswers.licenseNote==='Disc renewed');
 assert.deepEqual(await page.evaluate(()=>[window.licenceAnswers.engineNumber,window.licenceAnswers.registeredOwner]),['EN001X','Example Farm Ltd']);
 await page.waitForSelector(licenceTile('documents'),{visible:true});
 await page.click(licenceTile('documents'));
 await page.waitForSelector(licenceEditor+' input[type=file]');
 await page.click(licenceEditor+' button[data-modal-close]');
 await page.waitForSelector(licenceGrid,{visible:true});
 await page.click(licenceTile('serialNumber'));
 await page.waitForSelector(licenceFields+' input[value="CAW 001 002"]');
 await page.click(licenceEditor+' button[data-modal-close]');
 await page.waitForSelector(licenceGrid,{visible:true});
 await page.click(licenceTile('details'));
 await page.waitForSelector(licenceEditor+' textarea');
 assert.equal(await page.$eval(licenceEditor+' textarea',el=>el.value),'Disc renewed');
 await page.click(licenceEditor+' button[data-modal-close]');
 await page.waitForSelector(licenceGrid,{visible:true});
 assert.equal(await page.$(licenceGrid+' [data-manage-action="history"]'),null);
 const licenceTheme=await page.addStyleTag({content:fs.readFileSync(path.join(root,'public/app-theme.css'),'utf8')});
 for (const [status,extra,icon] of [['Unlicensed'],['Deregistered','Deregistration details','release'],['Not applicable'],['Unknown'],['Licensed']]) {
   await page.click(licenceTile('status'));
   const choice='[role=group][aria-label="Licence status"] button[title="'+status+'"]';
   await page.waitForSelector(choice,{visible:true});
   await page.click(choice);
   await click('Save status');
   await page.waitForFunction(status=>window.licenceAnswers.licenseStatus===status,{},status);
   await page.waitForSelector(licenceGrid,{visible:true});
   const expected=['Licence status'];
   if (!['Not applicable','Unknown'].includes(status)) {
     if (status!=='Unlicensed') expected.push('Licence details');
     if(extra) expected.push(extra);
     expected.push('Notes');
   }
   expected.push('Documents');
   assert.deepEqual(await page.$$eval(licenceGrid+' > button strong',nodes=>nodes.map(n=>n.innerText)),expected);
   if (status==='Deregistered') {
     await page.click(licenceTile('serialNumber'));
     const licenceForm=licenceFields;
     await page.waitForSelector(licenceForm,{visible:true});
     assert.equal(await page.$(licenceForm+' [data-question="licenseRenewalDate"]'),null);
     assert.equal(await page.$eval(licenceForm+' input[aria-label="Titleholder"]',input=>input.value),'Example Farm Ltd');
     assert.equal(await page.$$eval(licenceForm+' [data-guidance]',nodes=>nodes.length),1);
     await page.waitForSelector(licenceForm+' [data-question="type"] + label input[data-guidance="pending"]');
     assert.ok(await page.$eval(licenceForm,form=>{
       const owner=form.querySelector('[data-licence-identity="registeredOwner"] input');
       const holder=form.querySelector('input[aria-label="Titleholder"]');
       const style=el=>[getComputedStyle(el).fontWeight,getComputedStyle(el).color,getComputedStyle(el).backgroundColor,getComputedStyle(el).opacity].join('|');
       return holder.readOnly && holder.value===owner.value && style(holder)===style(owner);
     }),'Linked titleholder matches the registered owner');
     await page.click(licenceEditor+' button[data-modal-close]');
     await page.waitForSelector(licenceGrid,{visible:true});
   }
   if (extra) {
     await page.click(licenceTile(icon));
     await page.waitForSelector(licenceEditor+' fieldset[aria-label="'+extra+'"]',{visible:true});
     await page.click(licenceEditor+' button[data-modal-close]');
     await page.waitForSelector(licenceGrid,{visible:true});
   }
 }
 await licenceTheme.evaluate(el=>el.remove());
 await openLicenceMenu(['history','showAssetValue'],false,false,false);
 assert.equal(await page.$('button[aria-label="Manage John Deere 5075E"]'),null);
 await openLicenceMenu(['licence'],false,false,true,false,true);
 await page.click(licenceTile('documents'));
 await page.waitForFunction(()=>document.querySelector('fieldset[aria-label="Documents"]')?.innerText.includes('Current disc.pdf'));
 assert.equal(await page.$(licenceEditor+' input[type=file]'),null);
 await page.click(licenceEditor+' button[data-modal-close]');
 await page.waitForSelector(licenceGrid,{visible:true});
 await openLicenceMenu([],false,false,false,false,true);
 assert.equal(await page.$('button[aria-label="Manage John Deere 5075E"]'),null);
 await selectView('Licensing view','John Deere 5075E');
 await page.waitForSelector('#asset-tractor [aria-label*="document" i]');
 assert.doesNotMatch(await page.$eval('#asset-tractor',el=>el.innerText),/Add document/i);
 await openLicenceMenu(licenceActions,true,false,false);
 assert.equal(await page.$('button[aria-label="Manage John Deere 5075E"]'),null);
 await openLicenceMenu(['upload'],false,true);
 assert.equal(await page.$$eval(licenceGrid+' > button',nodes=>nodes.length),1);
 await page.click(licenceGrid+' [data-manage-action="documents"]');
 await page.waitForFunction(()=>document.body.innerText.includes('Sign in to access asset documents'));
 // A recipient can receive a link with no files selected.
 await page.evaluate(()=>{
   const originalFetch=window.fetch;
   window.fetch=async(url,options)=>{
     if (url==='/api/asset-share-links/licence-documents')return Response.json({documents:[{assetId:'tractor',assetTitle:'Tractor',title:'Purchase invoice',preview:'data:text/plain,Preview%20only',fileName:'example.txt',uploadedBy:'Test partner',category:'ownership',id:'12345678-1234-1234-1234-123456789012'},...Array.from({length:20},(_,i)=>({assetTitle:'Tractor',category:'ownership',id:String(i),title:'Other file '+i}))]});
     if (url==='/api/asset-share-links/leads') {
       window.licenceInvite=JSON.parse(options.body.get('details'));
       return Response.json({share:{token:'licence-invite'}});
     }
     return originalFetch(url,options);
   };
   window.fixtureRoot.render(React.createElement(require('components/business-network/BusinessListingInvite').default,{
     sendLink:true,assetIds:['tractor'],internalRecipient:{id:'expert',name:'Renewal expert',audience:'Licence renewal partner'}}));
 });
 await page.waitForSelector('button[aria-label="View only"]');
 await page.click('button[aria-label="View only"]');
 await page.waitForSelector('[data-share-permissions="view-only"]');
 await click('Continue');
 await page.waitForSelector('[data-share-documents]');
 await click('Continue');
 await page.waitForSelector('dialog textarea');
 assert.equal(await page.$('details input[type=checkbox]'),null);
 await click('Continue');
 await page.waitForSelector('form [data-share-consent]',{visible:true});
 await page.click('form [data-share-consent]');
 await click('Share assets');
 await page.waitForFunction(()=>Boolean(window.licenceInvite));
 assert.equal(await page.evaluate(()=>window.licenceInvite.assetLinkAccess),'view-only');
 assert.equal(await page.evaluate(()=>window.licenceInvite.showAssetValue),undefined);
 assert.equal(await page.evaluate(()=>window.licenceInvite.audience),'Licence renewal partner');
 await page.evaluate(()=>{
   window.licenceInvite=null;
   window.fixtureRoot.render(React.createElement(require('components/business-network/BusinessListingInvite').default,{
     key:'insurance-invite',sendLink:true,assetIds:['tractor'],internalRecipient:{id:'broker',name:'Insurance broker',audience:'Insurer'}}));
 });
 await page.waitForSelector('button[aria-label="View only"]');
 await page.click('button[aria-label="View only"]');
 await page.waitForSelector('[data-share-permissions="view-only"]');
 const valuation='[data-permission="valuation"] input';
 assert.equal(await page.$eval(valuation,node=>node.checked),false);
 await page.click(valuation);
 await click('Continue');
 const topic='[data-share-documents] [data-category=rental]';
 await page.waitForSelector(topic);
 await page.click(topic);
 const fileChoice='[data-share-documents] input[type=checkbox]';
 assert.equal(await page.$eval(fileChoice,node=>node.checked),false);
 assert.match(await page.$eval('[data-share-documents]',el=>el.innerText),/Uploaded by Test partner/);
 await page.click('[aria-label="Preview example.txt"]');
 await page.waitForSelector('pre');
 assert.equal(await page.$eval('pre',el=>el.textContent),'Preview only');
 await page.click('[aria-label="Close document preview"]');
 await click('Select all (21)');
 assert.equal(await page.$$eval(fileChoice+':checked',els=>els.length),21);
 await click('Clear all (21)');
 assert.equal(await page.$$eval(fileChoice+':checked',els=>els.length),0);
 await page.click(fileChoice);
 const documentViewport=page.viewport();
 for(const [width,height] of [[390,740],[844,390],[1440,900]]){
   await page.setViewport({width,height});
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
   assert.ok(await page.$eval('[data-share-documents]',content=>{
     const body=content.parentElement,footer=document.querySelector('[data-access-footer]');
     return body.clientHeight>=60 && body.scrollWidth<=body.clientWidth+1 &&
       footer.getBoundingClientRect().bottom<=innerHeight+1 && footer.scrollWidth<=footer.clientWidth+1;
   }),'Document picker fits '+width+'x'+height);
 }
 await page.setViewport(documentViewport);
 assert.ok(await page.$eval('[data-share-documents]',content=>{
   const scroller=content.parentElement;
   scroller.scrollTop=scroller.scrollHeight;
   const footer=document.querySelector('[data-access-footer]').getBoundingClientRect();
   return scroller.scrollTop>0 && scroller.getBoundingClientRect().bottom<=footer.top+1 && footer.bottom<=innerHeight+1;
 }),'Files scroll above the document footer');
 await click('Continue');
 await page.waitForSelector('dialog textarea');
 await page.type('dialog textarea','Please check the invoice.');
 await click('Continue');
 await page.waitForSelector('[data-document-review]');
 assert.match(await page.$eval('[data-document-review]',el=>el.textContent),/1 document selected/);
 await page.click('form [data-share-consent]');
 await page.click('[data-document-review] button');
 await page.waitForSelector(topic);
 await page.click(topic);
 assert.equal(await page.$eval(fileChoice,node=>node.checked),true);
 await page.click(fileChoice);
 await page.click(fileChoice);
 await click('Continue');
 await page.waitForSelector('form [data-share-consent]');
 assert.equal(await page.$eval('form [data-share-consent]',el=>el.checked),false);
 assert.match(await page.$eval('form',el=>el.innerText),/Please check the invoice/);
 await page.click('form [data-share-consent]');
 await click('Share assets');
 await page.waitForFunction(()=>Boolean(window.licenceInvite));
 assert.equal(await page.evaluate(()=>window.licenceInvite.includeInsuranceAssetValue),true);
 assert.equal(await page.evaluate(()=>window.licenceInvite.linkedDocuments),true);
 assert.equal(await page.evaluate(()=>window.licenceInvite.insuranceFileAccess),true);
 assert.deepEqual(await page.evaluate(()=>window.licenceInvite.documentIds),['12345678-1234-1234-1234-123456789012']);
 // Only an authorised identity edit can change the shared owner.
 for (const [audience,action] of [['Accountant','accountingDetails'],['Insurer','cover']]) {
   for (const readOnly of [true,false]) {
     await page.evaluate(({audience,action,readOnly})=>{
       const originalFetch=window.fetch;
       window.ownerPatch=null;
       window.fetch=async(url,options)=>{
         if (!String(url).includes('identity?scope=registeredOwner&grant='+action)) return originalFetch(url,options);
         if (options?.method==='PATCH') window.ownerPatch=JSON.parse(options.body);
         return Response.json({fields:{registeredOwner:'Farm Ltd'},kind:'tractor',family:'Tractors',version:'v1'});
       };
       ReactDOM.flushSync(()=>window.fixtureRoot.render(React.createElement(require('components/SharedAudienceRegister').default,{
         key:audience+readOnly,ids:['owner-test'],token:'owner-test',actions:[action],readOnly,photos:[[]],canDownload:false,showFiles:false,
         report:{audience,date:'2026-12-01',ownership:{'owner-test':{registeredOwner:'Farm Ltd',engineNumber:'E888'}},rows:[{Asset:'Tractor',Status:'Insured'}]},
       })));
     },{audience,action,readOnly});
     await click('View details');
     await page.waitForFunction(()=>document.querySelector('#asset-owner-test')?.innerText.includes('Farm Ltd'),{timeout:5000});
     assert.doesNotMatch(await page.$eval('#asset-owner-test',el=>el.innerText),/E888/);
     await selectView('Asset view','Tractor');
     await page.waitForSelector('#asset-owner-test '+assetPanel,{timeout:4000});
     assert.match(await page.$eval('#asset-owner-test',el=>el.innerText),/E888/);
     assert.doesNotMatch(await page.$eval('#asset-owner-test',el=>el.innerText),/Farm Ltd/);
     await selectView(audience==='Accountant'?'Accounting view':'Insurance view','Tractor');
     const edit='#asset-owner-test button[aria-label^="Edit owner" i]';
     if(readOnly){assert.equal(await page.$(edit),null);continue;}
     await page.click(edit);
     await page.waitForSelector('input[name=registeredOwner]',{visible:true,timeout:5000});
     await page.type('input[name=registeredOwner]',' SA');
     await click('Save changes');
     await page.waitForFunction(()=>window.ownerPatch!==null,{timeout:5000});
     assert.deepEqual(await page.evaluate(()=>window.ownerPatch),{version:'v1',patch:{registeredOwner:'Farm Ltd SA'}});
     await page.waitForSelector('input[name=registeredOwner]',{hidden:true,timeout:4500});
     await page.click('#asset-owner-test button[aria-label="Manage Tractor"]');
     await page.waitForSelector('[role=dialog]',{visible:true,timeout:4500});
     await click('Owner');
     await page.waitForSelector('input[name=registeredOwner]',{visible:true,timeout:4500});
     await click('Cancel');
   }
 }
 await require('./assert-shared-cover-review.cjs')(page);
 // Shared insurance uses the finance header and focused, permission-scoped editors.
 await page.evaluate(()=>{
   const row={Asset:'2022 John Deere 6135B',Status:'Insured',Insurer:'Santam',Policy:'0101','Serial / VIN':'123',
     'How is it listed?':'Individually',Renewal:'2027-12-11','Policy start date':'2026-12-11',
     'Confirmed cover type':'Machinery breakdown · Theft','Sum insured as recorded':'700000',
     'Individual sum insured excl. VAT':700000,'Recorded scheduled amount excl. VAT':700000,
     'Scheduled amount VAT basis':'Excluding VAT','Asset valuation excl. VAT':831600,
     'Replacement value excl. VAT':1400000,'Valuation basis':'Agreed value','Excess for this asset':'R 10 000',
     'Premium for this asset':'300','Asset premium frequency':'Monthly',Use:'Own work'};
   const answers={insuranceStatus:'Insured',insuranceInsurerName:'Santam',insurancePolicyNumber:'0101',
     listing:'Individually',scheduledAmount:'700000',vatBasis:'Excluding VAT',cover:'Theft',coverProfile:'tractor'};
   const original=window.fetch;
   window.fetch=async(url,opts)=>{
     if(url==='/api/asset-share-links/insured/assets/insured/claims')return Response.json({
       canEdit:!window.viewOnlyClaims,revision:0,confirmed:null,claims:window.testClaims??[],
     });
     if(!String(url).endsWith('role-paperwork?action=cover'))return original(url,opts);
     if(opts?.method==='PUT'){
       window.insurancePatch=JSON.parse(opts.body).answers;
       Object.assign(answers,window.insurancePatch);
     }
     return Response.json({version:'1',answers});
   };
   const insuredPermissions = ['policy','insured','premiums','claims','documents','photos','location','identity'];
   ReactDOM.flushSync(()=>window.fixtureRoot.render(React.createElement(require('components/SharedAudienceRegister').default,{
     key:'insurance-card',ids:['insured'],token:'insured',actions:['cover','claims','upload'],photos:[[]],includesPhotos:true,canDownload:false,showFiles:true,
     permissionSelection:{view:insuredPermissions,update:insuredPermissions},
     report:{audience:'Insurer',date:'2026-12-01',ownership:{insured:{registeredOwner:'Vasbyt Pty Ltd'}},rows:[row]},
   })));
 });
 const policyCard='#asset-insured';
 const policyText=()=>page.$eval(policyCard,n=>n.innerText);
 assert.match(await policyText(),/Renews 11 Dec 2027/);
 assert.match(await policyText(),/R 805 000/);
 await click('View details');
 await page.waitForSelector(policyCard+' [aria-label="Insurance details"]');
 await checkPhotoRail(page,'Insurance');
 assert.match(await policyText(),/R 300 \/ month/);
 assert.doesNotMatch(await policyText(),/1400000|Policy start date|2027-12/);
 assert.equal((await policyText()).match(/R 805 000/g)?.length,2);
 await page.click(policyCard+' button[aria-label="Include VAT in card value"]');
 await page.click(policyCard+' summary');
 assert.equal(await page.$$eval(policyCard+' details details',nodes=>nodes.length),3);
 await page.click(policyCard+' details details:nth-child(2) summary');
 assert.match(await policyText(),/R 1 400 000/);
 assert.match(await policyText(),/R 831 600/);
 await page.click(policyCard+' button[aria-label="Edit VAT basis"]');
 await assertShortcut('[data-question="scheduledAmount"] + * button[role=switch]');
 await page.keyboard.press('Escape');
 await page.waitForSelector('[role=dialog]',{hidden:true});
 await page.click(policyCard+' button[aria-label="Edit Policy number"]');
 await assertShortcut('[data-question="insurancePolicyNumber"] + * input');
 await page.keyboard.press('ArrowRight');
 assert.equal(await page.$('[data-register-pulse]'),null,'Interaction stops the shortcut pulse');
 await page.keyboard.press('Escape');
 await page.waitForSelector('[role=dialog]',{hidden:true});
 await page.click(policyCard+' button[aria-label="Manage 2022 John Deere 6135B"]');
 await page.waitForSelector('[data-manage-actions]');
 const menuLabels=await page.$$eval('[data-manage-actions] button strong',nodes=>nodes.map(n=>n.textContent));
 assert.deepEqual(menuLabels,['Insurance status','Policy details','Policy schedule','Sum insured','Valuation, excess & premium','Cover terms','Usual location','Notes','Claims history','Documents','Owner']);
 const insuranceViewport=page.viewport();
 for(const viewOnly of [false,true]) {
   await page.evaluate(value=>{window.viewOnlyClaims=value;window.testClaims=[];},viewOnly);
   await click('Claims history');
   const dialog='[role="dialog"][aria-label="Claims history"]';
   await page.waitForFunction(selector=>document.querySelector(selector)?.innerText.includes('No claims recorded'),{},dialog);
   const text=await page.$eval(dialog,n=>n.innerText);
   assert.equal(text.includes('Confirm no previous claims'),!viewOnly);
   assert.equal(text.includes('Add claim'),!viewOnly);
   if(!viewOnly){
     await click('+ Add claim');
     await page.waitForSelector('[data-claim-overview]');
     await assertMenuRows(page,'[data-claim-overview] [data-fit-grid]',390,650);
     await page.setViewport(insuranceViewport);
     const claimSection=label=>'[data-claim-section="'+label+'"]';
     assert.equal(await page.$$eval('[data-claim-section]',buttons=>buttons.length),7);
     await page.click(claimSection('Incident details'));
     await page.waitForSelector('[aria-label="Open calendar"]');
     await click('Back');
     await page.waitForSelector(claimSection('Financial details'));
     await page.click(claimSection('Financial details'));
     await page.type('input[aria-label="Claim amount"]','125000');
     assert.equal(await page.$eval('input[aria-label="Claim amount"]',field=>field.value),'125 000');
     await click('Apply');
     await page.waitForSelector(claimSection('Financial details')+'[data-state="complete"]');
     await page.click(claimSection('Claim status'));
     await click('Settled');
     await click('Apply status');
     await page.waitForSelector(claimSection('Financial details')+'[data-state="partial"]');
     await click('Back');
     await click('Discard changes');
   }
   await click('Back');
   await page.waitForSelector(dialog,{hidden:true});
   await page.evaluate(()=>{
     window.testClaims=Array.from({length:12},(_,i)=>({id:String(i),loss:'Storm damage',date:'2026-01-01',
       insurer:'Santam',status:'Submitted',amount:'12345',files:[]}));
   });
   await click('Claims history');
   await page.waitForSelector('[data-claim-history]');
   await assertMenuRows(page,'[data-claim-history]',1250,690);
   await assertMenuRows(page,'[data-claim-history]',390,600);
   await page.setViewport(insuranceViewport);
   await click('Back');
   await page.waitForSelector(dialog,{hidden:true});
 }
 await click('Insurance status');
 await page.waitForSelector('[data-paperwork-save]');
 assert.match(await page.evaluate(()=>document.body.innerText),/Is this asset insured/);
 await page.click('[data-paperwork-save]');
 await page.waitForSelector('[data-paperwork-save]',{hidden:true});
 for(const [title,field] of [['Policy schedule','listing'],['Sum insured','scheduledAmount'],
   ['Valuation, excess & premium','basis'],['Usual location','usualLocation'],['Notes','insuranceNote']]){
   await click(title);
   await page.waitForSelector('[data-question="'+field+'"]');
   assert.equal(await page.$('[data-question=insuranceInsurerName]'),null);
   if(title==='Policy schedule') {
     await page.waitForSelector('[aria-label="How is this asset listed on the policy?"] [data-paperwork-save]',{visible:true});
     const rect=await page.$eval('[data-paperwork-save]',button=>{
       const r=button.getBoundingClientRect(),modal=button.closest('[role=dialog]').getBoundingClientRect();
       return {width:r.width,right:modal.right-r.right,modal:modal.width};
     });
     await page.screenshot({path:'/tmp/insurance-schedule.png'});
     await page.click('button[aria-label^="Policy sections and covers"]');
     await assertMenuRows(page,'[role=group][aria-label="Policy sections and covers"]',390,600);
     await page.click('[aria-label="Close Policy sections and covers choices"]');
     await page.setViewport(insuranceViewport);
     assert.ok(rect.right<70 && rect.width<rect.modal*.35,JSON.stringify(rect));
   }
   assert.ok(await page.$$eval('[data-guidance]',els=>els.length<=1));
   await page.click('[data-paperwork-save]');
   await page.waitForSelector('[data-paperwork-save]',{hidden:true});
 }
 await click('Policy details');
 await page.waitForSelector('[data-question=insuranceInsurerName]');
 assert.equal(await page.$('[data-question=scheduledAmount]'),null);
 await page.type('[data-question=insurancePolicyNumber] + * input','X');
 const renewal='[data-question=insuranceRenewalDate] + * input';
 await page.type(renewal,'31/02/2027');
 await page.click('[data-paperwork-save]');
 assert.equal(await page.evaluate(()=>window.insurancePatch),undefined,'An invalid date must not clear renewal details or save other edits');
 assert.equal(await page.$eval(renewal,input=>input.validity.valid),false);
 await page.$eval(renewal,input=>{input.focus();input.select();});
 await page.keyboard.press('Backspace');
 await page.click('[data-paperwork-save]');
 await page.waitForFunction(()=>window.insurancePatch);
 assert.deepEqual(await page.evaluate(()=>window.insurancePatch),{insurancePolicyNumber:'0101X'});
 await page.waitForSelector('[data-paperwork-save]',{hidden:true});
 // The financier views use the owner layout and switch their headline and VAT together.
 await page.evaluate(()=>{
   const row={Asset:'Landini Super 110',Status:'Financed',Financier:'Farm Bank',Agreement:'Not available',Model:'Super 110',Year:2024,Registration:'CAW 001 001',
     'Pledged as security?':'Yes','What does it secure?':'Overdraft','Finance type':'Asset-specific finance','Payment frequency':'Monthly','Next payment due':'2026-12-19','Acquisition method':'Bought outright','Interest rate %':11,'Term in months':48,'Monthly instalment excl. VAT':21745.7,
     'Insurance status':'Group cover','Licence status':'Expired','Insured for incl. VAT':575000,'Estimated balance excl. VAT':1000904.11,'Estimate as at':'2026-12-11',
     'Asset valuation excl. VAT':470000,'Replacement price excl. VAT':650000,'Valuation date':'2026-11-02T16:32:57.262Z',Make:'Landini','Serial / VIN':'SKB 17','Outstanding balance excl. VAT':285000,'Balance as at':'2026-11-30',
     'Settlement quote amount':280000,'Settlement quote expiry':'2026-12-15'};
   window.fixtureRoot.render(React.createElement(require('components/SharedAudienceRegister').default,{
     key:'finance-menu',ids:['a1'],token:'fixture',report:{ownership:{a1:{registeredOwner:'Test Finance Owner',engineNumber:'EN002'}},audience:'Financier',rows:[row],date:'2026-12-01'},
     photos:[['https://photo.test/red.png','https://photo.test/blue.png']],fullFinance:true,actions:['confirmStatus','agreementDetails','agreementTerms','statement','history','serialNumber','viewDocuments','addPhotos','assetIdentity','security','release','editNote','settlement'],canDownload:true,showFiles:true,
   }));
 });
 await page.waitForFunction(()=>document.querySelector('[data-shared-register-card]')?.textContent.includes('Farm Bank'));
 assert.doesNotMatch(await page.$eval('[data-shared-register-card]',el=>el.innerText),/As at/i);
 await checkFoldedLayout(view);
 const collapsedFinance=await page.$eval('[data-shared-register-card]',el=>el.innerText);
 assert.match(collapsedFinance,/Outstanding balance/);assert.match(collapsedFinance,/Incl\. VAT/);assert.match(collapsedFinance,/327\s?750/);
 assert.doesNotMatch(collapsedFinance,/470.000/);assert.doesNotMatch(collapsedFinance,/650.000|Replacement price/);
 assert.match(collapsedFinance,/Farm Bank · Asset-specific finance/);
 assert.doesNotMatch(collapsedFinance,/Pledged/);
 assert.equal(await page.$(menu),null);
 assert.ok(await page.$eval(view,button=>{
   const register=require('app/asset-register/page.module.css');
   return button.classList.contains(register.cardViewDetailsButton) && button.querySelectorAll('svg').length===1
     && button.querySelector('svg').classList.contains(register.assetDetailsChevron);
 }),'Uses the original register button and circled chevron');
 // Expanding still checks access.
 await page.evaluate(()=>{
   const originalFetch=window.fetch;
   window.fetch=async(url,options)=>{
     if (options?.method==='HEAD' && String(url).includes('/activity?asset=a1')) {
       window.fetch=originalFetch;
       window.deniedViewRequest=true;
       return new Response(null,{status:403});
     }
     return originalFetch(url,options);
   };
 });
 await page.click(view);
 await page.waitForFunction(()=>window.deniedViewRequest);
 assert.equal(await page.$(assetPanel),null);
 assert.ok(await page.$('header [aria-label="Outstanding balance"]'));
 // Hold the opening animation so the test can sample it independently of browser speed.
 const pausePulse=await page.addStyleTag({content:menu+' { animation-play-state: paused !important; }'});
 await page.focus(view);
 await page.keyboard.press('Enter');
 await page.waitForSelector(financePanel,{visible:true});
 await page.$eval(menu,el=>{
   const pulse=el.getAnimations().find(a=>a.animationName==='viewPulse');
   if (!pulse) throw new Error('Missing opening pulse');
   if (pulse.effect.getComputedTiming().endTime!==6000) throw new Error('Expected a six-second pulse');
   const colours=['rgb(220, 38, 38)','rgb(234, 115, 12)','rgb(21, 148, 84)'];
   for (let beat=0;beat<6;beat++) {
     pulse.currentTime=500+1000*beat;
     const style=getComputedStyle(el);
     if (style.borderColor!==colours[Math.floor(beat/2)] || style.boxShadow==='none')
       throw new Error('Incorrect switcher pulse at beat '+beat);
   }
 });
 await pausePulse.evaluate(style=>style.remove());
 assert.equal(await page.$eval(menu+' [aria-pressed=true]',el=>el.textContent),'Finance view');
 assert.match(await page.$eval(financePanel,el=>el.innerText),/Test Finance Owner/);
 assert.doesNotMatch(await page.$eval(financePanel,el=>el.innerText),/EN002/);
 assert.ok(await page.$('button[aria-label="Edit Owner"]'));
 await page.focus(menu+' button:last-child');
 await page.keyboard.press('Enter');
 await page.waitForSelector(assetPanel,{visible:true});
 assert.equal(await page.$eval(menu,el=>getComputedStyle(el).animationName),'none','Keyboard selection stops the pulse');
 assert.match(await page.$eval(assetPanel,el=>el.innerText),/EN002/);
 assert.doesNotMatch(await page.$eval(assetPanel,el=>el.innerText),/Test Finance Owner/);
 assert.equal(await page.$('button[aria-label="Edit Owner"]'),null);
 assert.match(await page.$eval('header [aria-label="Asset value"]',el=>el.innerText),/540.500[\s›‹]+Asset value · Incl\. VAT/);
 await selectView('Hide details');
 await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
 await selectView('Asset view');
 await page.waitForSelector(assetPanel,{visible:true});
 assert.equal(await page.$eval(menu,el=>getComputedStyle(el).animationName),'none');
 await selectView('Hide details');
 await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'no-preference'}]);
 await selectView('Finance view');
 await page.waitForSelector(financePanel,{visible:true});
 await page.$eval(menu,el=>el.querySelector('button').dispatchEvent(new PointerEvent('pointerdown',{pointerType:'touch',bubbles:true})));
 assert.equal(await page.$eval(menu,el=>getComputedStyle(el).animationName),'none','Touch stops the pulse before click');
 assert.match(await page.$eval(financePanel,el=>el.innerText),/Test Finance Owner/);
 assert.doesNotMatch(await page.$eval(financePanel,el=>el.innerText),/EN002/);
 await selectView('Hide details');
 await page.click('[data-shared-register-card] header button[aria-pressed="true"]');
 for(const width of [390,1440]) {
   await page.setViewport({width,height:950});
   const price='[data-shared-register-card] [aria-label="Outstanding balance"]';
   for(const basis of ['Excl. VAT','Incl. VAT']) {
     const aligned=await page.$eval(price,(el,basis)=>{
       const amount=el.querySelector('strong');
       const label=[...el.querySelectorAll('span')].find(span=>span.textContent==='Outstanding balance · '+basis);
       const textBox=node=>{const range=document.createRange();range.selectNodeContents(node);return range.getBoundingClientRect();};
       const bounds=el.closest('[data-shared-register-card]').getBoundingClientRect();
       const digits=textBox(amount),vat=textBox(label),arrow=el.querySelector('button').getBoundingClientRect();
       return Math.abs(digits.right-vat.right)<2 && vat.top>=digits.bottom-2 &&
         digits.left>=bounds.left && arrow.left>=digits.right-1 && arrow.right<=bounds.right+1;
     },basis);
     assert.ok(aligned,'VAT caption aligns under the price at '+width+' px ('+basis+')');
     await page.click(price+' button');
   }
 }
 await page.setViewport({width:1440,height:1100});
 await selectView('Finance view');
 await page.waitForSelector('section[aria-label="Finance details"]');

 const positionPanel=financePanel+' details';
 const docsButton='button[aria-label="View documents for Landini Super 110"]';
 const expandedText=()=>page.$eval('[data-shared-register-card]',el=>el.innerText);
 assert.doesNotMatch(await expandedText(),/Valued on|Valuation date|2 Nov 2026|Current value/);
 assert.match(await expandedText(),/285.000[\s›‹]+Outstanding balance · Excl. VAT/);
 assert.match(await expandedText(),/Statement · As at 30 Nov 2026/);
 assert.match(await expandedText(),/Estimate · As at 11 Dec 2026/);
 for(const label of ['Edit next payment due','Edit payment frequency']){
   const selector=financePanel+' button[aria-label="'+label+'"]';
   assert.ok(await page.$eval(selector,el=>el.offsetWidth>0 && !el.closest('details')),'Repayment shortcut is visible on the expanded card');
 }
 assert.match(await expandedText(),/19 Dec 2026/);
 const headingText=()=>page.$eval('[data-shared-register-card] header',el=>el.innerText);
 const headerBefore=await headingText();
 assert.equal(await page.$eval(view,el=>el.textContent),'Hide details');
 await page.focus(view);
 assert.equal(await page.$eval(view,el=>el===document.activeElement),true);
 assert.equal(await page.$(assetPanel),null);
 assert.match(await page.$eval(financePanel,el=>el.innerText),/Reference/);
 await page.waitForFunction(selector=>document.querySelector(selector)?.lastElementChild?.textContent==='1',{},docsButton);
 assert.ok(await page.$eval(docsButton,el=>el.parentElement.classList.contains(require('components/asset-register/AssetCardDetails.module.css').documents)));
 assert.equal(await page.$(financePanel+' [data-tooltip="Add document"]'),null);
 assert.ok(await page.$(financePanel+' button[aria-label="Add reference"]'));
 assert.match(await page.$eval(financePanel,el=>el.innerText),/A bank overdraft/i);
 await page.click('button[aria-label="Show next photo"]');
 await page.waitForSelector('[data-finance-photo] img[alt="Landini Super 110 photo 2"]');
 for (const width of [1440,820,390,320]) {
   await page.setViewport({width,height:950});
   for (const mode of ['asset','finance']) {
     const bar=await page.$eval(menu,(el,selector)=>{
       const a=el.getBoundingClientRect(), b=document.querySelector(selector).getBoundingClientRect();
       return {fits:a.left>=0 && a.right<=innerWidth+1 && el.scrollWidth<=el.clientWidth+2,aligned:a.right<b.left && Math.abs(a.top-b.top)<3};
     },view);
     assert.ok(bar.fits && (width<1440 || bar.aligned),'View switch at '+width+JSON.stringify(bar));
     await selectView(mode==='asset'?'Asset view':'Finance view');
     const panel=mode==='asset' ? assetPanel : financePanel;
     await page.waitForSelector(panel,{visible:true});
     await checkPhotoRail(page,mode+' view');
     const layout=await page.$eval(panel,el=>{
       const photo=document.querySelector('[data-finance-photo]').getBoundingClientRect();
       const body=el.getBoundingClientRect();
       const shortLabels=[...el.querySelectorAll('span')].filter(s=>['Reference','Type'].includes(s.textContent));
       return {fits:el.scrollWidth<=el.clientWidth+2 && body.right<=window.innerWidth+1,
         singleLine:shortLabels.every(s=>getComputedStyle(s).whiteSpace==='nowrap'),side:body.left>=photo.right-1,below:body.top>=photo.bottom-1};
     });
     assert.ok(layout.fits && layout.singleLine,'Rows fit at '+width+'px in '+mode);
     if(width===1440) {
       assert.ok(layout.side);
       assert.ok(await page.$eval(panel,el=>Math.abs(el.getBoundingClientRect().top-document.querySelector('[data-finance-photo]').getBoundingClientRect().top)<2));
     }
     if(width<=390) assert.ok(layout.below);
     if (mode==='finance') assert.equal(await headingText(),headerBefore);
     else assert.match(await headingText(),/470.000[\s›‹]+Asset value/);
     const cardToggle='[data-shared-register-card] header button[aria-label="Include VAT in card value"]';
     await page.click(cardToggle);
     const withVat=await page.$eval(panel,el=>el.innerText);
     assert.match(withVat,/(?:^|\n)Insured(?:$|\n)/);
     assert.doesNotMatch(withVat,/Group cover|Liability only/);
     if (mode==='finance') {
       assert.match(await headingText(),/327.750[\s›‹]+Outstanding balance/);
       assert.match(withVat,/1.151.039.73\s+Incl\. VAT/);
       assert.doesNotMatch(withVat,/Licensed|Insured for/);
     } else {
       assert.match(await headingText(),/540.500[\s›‹]+Asset value/);
       assert.match(withVat,/Replacement price\s+R.747.500\s+Incl\. VAT\s+Insured for\s+R.575.000\s+Incl\. VAT/);
       assert.match(withVat,/Licensed\s+Expired/i);
     }
     await page.click(cardToggle);
     assert.ok(await page.$eval(panel,el=>{
       const body=el.closest('[data-financier-view]');
       const header=body.closest('[data-shared-register-card]').querySelector('header');
       const pill=[...header.querySelectorAll('strong')].find(node=>node.textContent==='Financed');
       return getComputedStyle(body).borderTopWidth==='0px'
         && getComputedStyle(header.lastElementChild).borderBlockStartWidth==='0px'
         && getComputedStyle(pill).borderRadius==='999px' && parseFloat(getComputedStyle(pill,'::before').width)>0;
     }),'Both financier views keep the Financed pill and omit the dividers above the actions and gallery');
     if(mode==='asset') {
       const text=await page.$eval(panel,el=>el.innerText);
       assert.match(text,/SKB 17/);assert.match(text,/Replacement price/);
       assert.doesNotMatch(text,/Reference|Pledged|Mapped|Outstanding balance/);
       assert.match(text,/Insured for\s+R.500.000\s+Excl\. VAT/);
       assert.equal(await page.$(docsButton),null);
     }
   }
 }
 await page.setViewport({width:1440,height:1100});
 await page.click(positionPanel+' summary');
 assert.match(await expandedText(),/Payment frequency/);
 assert.match(await expandedText(),/11%/);
 assert.doesNotMatch(await expandedText(),/Acquisition method|Bought outright/);
 const detailLayout=await page.$eval(positionPanel,detail=>{
   const rows=[...detail.querySelector('summary + div').children];
   const row=rows.find(el=>el.firstElementChild.textContent==='Monthly instalment');
   const [label,value]=row.children;
   const amount=value.querySelector('strong'),vat=value.querySelector('small');
   return {width:label.getBoundingClientRect().width/row.getBoundingClientRect().width,
     right:getComputedStyle(value).alignItems,caption:vat.textContent,
     under:vat.getBoundingClientRect().top>=amount.getBoundingClientRect().bottom-1};
 });
 assert.ok(Math.abs(detailLayout.width-.5)<.01);
 assert.equal(detailLayout.right,'flex-end');
 assert.equal(detailLayout.caption,'Excl. VAT');
 assert.ok(detailLayout.under);
 assert.doesNotMatch(await expandedText(),/Settlement quote expiry/);
 await page.evaluate(()=>{
   const originalFetch=window.fetch;
   window.fetch=async(url,options)=>{
     if (String(url).includes('/assets/a1/identity?scope=assetIdentity&serial=1')) {
       return Response.json({version:'1',kind:'tractor',fields:{title:'Farm tractor',registeredOwner:'Farm Ltd',engineNumber:'EN002',serialNumber:'ABC',brand:'Landini',model:'Super 110'}});
     }
     if (String(url).endsWith('/assets/a1/repayments')) {
       if(options?.method==='PUT') {window.savedRepayment=JSON.parse(options.body);return Response.json({saved:true});}
       return Response.json({version:'partner-v1',shared:false,needsFacility:false,agreed:null,firstDueConfirmed:true,
         statement:{amount:'',day:''},plan:{revolving:false,original:'12000',rate:'0',term:'12',balloon:'',balloonDate:'',
           start:'2026-01-01',end:'2027-01-01',frequency:'Monthly',due:'2026-02-01',instalment:'1000',dated:[],description:''}});
     }
     if (String(url).endsWith('/role-paperwork?action=confirmStatus')) {
       if(options?.method==='PUT') window.savedStatus=JSON.parse(options.body).answers;
       return Response.json({version:'1',answers:{financeStatus:'Financed',sharedFacility:'No'},allowedFields:['financeStatus','financeUseReason']});
     }
     if (String(url).endsWith('/role-paperwork?action=agreementTerms')) {
       const answers={financeStatus:'Financed',sharedFacility:'No',financeOriginalAmountExVat:'12000',financeInterestRatePercent:'0',
         financeTermMonths:'12',agreementStart:'2026-01-01',agreementEnd:'2027-01-01',financeBalloonPaymentExVat:'0',
         paymentFrequency:'Monthly',financeMonthlyPaymentExVat:'1000',nextPayment:'2026-12-19'};
       return Response.json({version:'1',answers,allowedFields:Object.keys(answers),repayments:await (await window.fetch('/assets/a1/repayments')).json()});
     }
     if (String(url).endsWith('/role-paperwork?action=agreementDetails') && options?.method==='PUT') window.savedCover=JSON.parse(options.body);
     if (String(url).endsWith('/role-paperwork?action=agreementDetails')) return Response.json({
       repayments:await (await window.fetch('/assets/a1/repayments')).json(),
       version:'1',answers:{financeStatus:'Financed',sharedFacility:'No',financeType:window.savedCover?.answers.financeType || 'asset_specific',financierName:'Farm Bank'},
       allowedFields:['financeType','financierName','financeReferenceNumber']});
     return originalFetch(url,options);
   };
 });
 for(const [label,selector] of [
   ['next payment due','[data-question="nextPayment"] + * input:not([type=hidden])'],
   ['payment frequency','[data-question="paymentFrequency"] + * button'],
   ['monthly instalment','[data-question="scheduledInstalment"] + * input:not([type=hidden])'],
 ]){
   await page.click(financePanel+' button[aria-label="Edit '+label+'"]');
   await assertShortcut(selector);
   await page.keyboard.press('Escape');
   await page.waitForSelector('[role=dialog]',{hidden:true});
 }
 await click('Manage');
 await page.waitForSelector(licenceGrid);
 assert.deepEqual(await page.$$eval(licenceGrid+' button strong',els=>els.map(e=>e.textContent).sort()),
   ['Agreement details','Agreement terms','Documents','Finance status','Notes','Outstanding balance','Photos','Record settlement','Reports','Security','Update asset']);
 assert.deepEqual(await page.$$eval(licenceGrid+' button strong',els=>els.map(e=>e.textContent)),
   ['Update asset','Photos','Reports','Finance status','Agreement details','Agreement terms','Outstanding balance','Record settlement','Security','Notes','Documents']);
 assert.equal(await page.$$eval(licenceGrid+' button small',els=>els.filter(e=>e.textContent).length),11);
 await click('Update asset');
 await page.waitForSelector('[role=dialog] input[name=serialNumber]');
 assert.equal(await page.$eval('[role=dialog] input[name=engineNumber]',el=>el.value),'EN002');
 await click('Next');
 assert.equal(await page.$eval('[role=dialog] input[name=registeredOwner]',el=>el.value),'Farm Ltd');
 await click('Back');
 await click('Cancel');
 await page.waitForSelector(licenceGrid,{visible:true});
 await click('Reports');
 await page.waitForSelector('[data-download-dialog]');
 assert.deepEqual(await page.$$eval('[data-download-option] strong',els=>els.map(e=>e.textContent)),['Asset valuation','Depreciation log']);
 await page.click('[aria-label="Close PDF reports"]');
 await click('Finance status');
 await page.waitForSelector('button[title="Financed"][aria-pressed=true]');
 await page.click('button[title="Bought outright"]');
 await click('Save status');
 await page.waitForFunction(()=>window.savedStatus?.financeStatus==='Bought outright');
 await page.waitForSelector(licenceGrid,{visible:true});
 await click('Agreement terms');
 await page.waitForSelector('fieldset[aria-label="Agreement terms"] [aria-label="Estimates"]');
 const termsViewport = page.viewport();
 for (const width of [390, 960, termsViewport.width]) {
   await page.setViewport({...termsViewport, width});
   await require('./assert-repayment-layout.cjs')(page);
 }
 await page.waitForSelector('button[aria-label="Balloon payment"]');

 await page.waitForSelector('[role="dialog"] [aria-label="Estimates"]');
 await page.waitForSelector('[role=switch][aria-label="Correct outstanding balance"]:enabled');
 await click('Enter correct balance');
 await page.waitForSelector('button[aria-label="Close statement balance"]',{visible:true});
 assert.match(await page.$eval('button[aria-label="Close statement balance"]',button=>button.closest('[role=dialog]').textContent),/Statement date/);
 await click('Cancel');
 await page.click('[role=switch][aria-label="Correct outstanding balance"]');
 await click('Save');
 await page.waitForFunction(()=>window.savedRepayment?.action.kind==='agree' && window.savedRepayment.version==='partner-v1');
 await page.waitForSelector(licenceGrid,{visible:true});
 await click('Agreement details');
 await page.waitForSelector('fieldset[aria-label="Agreement"]',{visible:true});
 assert.equal(await page.$('fieldset[aria-label="Security"]'),null);
 await click('This asset only');
 await page.waitForSelector('button[title="Several assets"]');
 await page.click('button[title="Several assets"]');
 await click('Save type');
 await click('Save');
 await page.waitForFunction(()=>window.savedCover?.answers.financeType==='bulk_group');
 assert.equal(await page.evaluate(()=>window.savedCover.expected.financeType),'asset_specific');
 // Empty finance galleries keep the landscape frame and honour photo permissions.
 await page.evaluate(()=>{
   const row={Asset:'Settled tractor',Status:'Paid off','Confirmed settlement date':'2026-10-31',Financier:'Farm Bank',Agreement:'Not available',
     Make:'Landini',Model:'Super 110',Year:2024,Registration:'Not available','Replacement price excl. VAT':'Not available'};
   window.renderEmptyFinance=(readOnly,actions)=>window.fixtureRoot.render(React.createElement(require('components/SharedAudienceRegister').default,{
     key:'finance-read-only',ids:['paid'],token:'fixture',report:{audience:'Financier',rows:[row],date:'2026-12-01',photoCategories:{paid:'Tractors'}},
     photos:[[]],actions,readOnly,canDownload:false,showFiles:true,
   }));
   window.renderEmptyFinance(true,['agreementDetails','statement','addPhotos']);
 });
 await page.waitForFunction(()=>document.querySelector('h2')?.textContent==='Settled tractor');
 await selectView('Finance view','Settled tractor');
 await page.waitForSelector(financePanel);
 assert.match(await expandedText(),/Paid off on 31 Oct 2026/);
 assert.doesNotMatch(await expandedText(),/outstanding|Add reference|Add document/i);
 for (const width of [1440,390]) {
   await page.setViewport({width,height:950});
   assert.equal(await page.$('[data-photos-collapsed]'),null,'Withheld photos have no rail');
   assert.equal(await page.$('[data-finance-photo]'),null,'Withheld photos take no space');
 }
 await page.setViewport({width:1440,height:1100});
 assert.equal(await page.$(financePanel+' button[aria-label^="Edit"]'),null);
 assert.equal(await page.$('button[aria-label="Manage Settled tractor"]'),null);
 await page.evaluate(()=>ReactDOM.flushSync(()=>window.renderEmptyFinance(false,['upload'])));
 const canUpload=await page.waitForSelector(financePanel+' [data-tooltip="Add document"]');
 assert.ok(await canUpload.evaluate(el=>el.parentElement.classList.contains(require('components/asset-register/AssetCardDetails.module.css').documents)));
 assert.equal(await page.$('[data-finance-photo] button'),null,'Document upload does not grant photo upload');
 await page.evaluate(()=>ReactDOM.flushSync(()=>window.renderEmptyFinance(false,['addPhotos'])));
 await page.waitForSelector('[data-finance-photo] button');
 assert.ok(await page.$('[data-finance-photo] [data-photo-notice] svg'));
 assert.match(await page.$eval('[data-finance-photo] [data-photo-notice] strong',el=>el.innerText),/No photos available/);
 for (const width of [1440,820,390,320]) {
   await page.setViewport({width,height:950});
   const fits=await page.$eval('[data-finance-photo]',el=>{
     const frame=el.getBoundingClientRect();
     const notice=el.querySelector('[data-photo-notice]');
     const icon=notice.querySelector('svg').getBoundingClientRect();
     const title=notice.querySelector('strong').getBoundingClientRect();
     const upload=el.querySelector('button').getBoundingClientRect();
     return icon.width>0 && icon.top>=frame.top+8 && title.top>=icon.bottom &&
       (icon.left>=upload.right || icon.top>=upload.bottom) &&
       [...notice.querySelectorAll('strong,span')].every(node=>{
         const rect=node.getBoundingClientRect();
         return !rect.height || (rect.bottom<=frame.bottom-8 && rect.left>=frame.left && rect.right<=frame.right);
       });
   });
   assert.ok(fits,'Empty financier photo has room for upload, photo icon and message at '+width+'px');
 }
 await page.setViewport({width:1440,height:1100});
 await page.click('[data-finance-photo] button');
 await page.waitForSelector('input[aria-label="Choose asset photos"]');
 // A scoped facility amount belongs on the main card. Its statement date is omitted from the card.
 await page.evaluate(()=>{
   const render=permitted=>window.fixtureRoot.render(React.createElement(require('components/SharedAudienceRegister').default,{
     key:'group-finance-'+permitted,ids:['group'],token:'fixture',photos:[[]],actions:[],readOnly:true,
     report:{audience:'Financier',date:'2026-12-01',rows:[{Asset:'Facility tractor',Status:'Financed',
       'Finance type':'Shared facility','Pledged as security?':'Yes',Agreement:'001ABSA',Financier:'ABSA'}],
       facilitiesByAsset:permitted ? {group:[{name:'Fleet',balance:500000,date:'2026-11-12'}]} : {}},
   }));
   window.renderFacility=render;
   render(true);
 });
 await page.waitForFunction(()=>document.querySelector('h2')?.textContent==='Facility tractor');
 assert.equal(await page.$('[data-shared-register-card] header [aria-label^="Views for "]'),null,'A finance-only share has a single details button');
 assert.match(await expandedText(),/R.575.000[\s›‹]+Shared facility balance · Incl\. VAT/);
 const facilityHeader=await headingText();
 assert.doesNotMatch(await expandedText(),/12 Nov 2026/);
 await click('View details');
 await page.waitForSelector(financePanel);
 assert.match(await expandedText(),/Secures\s+To confirm/);
 assert.equal((await headingText()).replace('Hide details','View details'),facilityHeader);
 assert.match(await expandedText(),/As at 12 Nov 2026/i);
 assert.match(await page.$eval(financePanel,el=>el.innerText),/575 000/);
 await page.evaluate(()=>ReactDOM.flushSync(()=>window.renderFacility(false)));
 await click('View details');
 await page.waitForSelector(financePanel);
 assert.doesNotMatch(await expandedText(),/(?:500|575) 000|Facility statement date|12 Nov 2026/);
 // Each specialist amount or expiry must retain its visible meaning on the collapsed card.
 for (const [audience,label,value] of [
   ['Insurer','Individual sum insured excl. VAT',0],['Financier','Incl. VAT',400],
   ['Accountant','Carrying amount',700],['Licence renewal partner','Expiry','2027-01-31'],
 ]) {
   await page.evaluate(({audience,label,value})=>{
     const row={Asset:'Fixture asset',[label]:value,...(audience==='Insurer' ? {Status:'Insured','How is it listed?':'Individually'} : {}),...(audience==='Licence renewal partner' ? {Status:'Licensed'} : {}),...(audience==='Financier' ? {Status:'Financed','Outstanding balance excl. VAT':value} : {})};
     window.fixtureRoot.render(React.createElement(require('components/SharedAudienceRegister').default,{
       key:audience,ids:['a1'],token:'fixture',report:{audience,rows:[row],date:'2026-12-01'},
       photos:[[]],actions:[],canDownload:false,showFiles:false,
     }));
   },{audience,label,value});
   await page.waitForFunction(label=>document.querySelector('[data-shared-register-card]')?.innerText.includes(label),{},audience==='Licence renewal partner' ? 'Disc expiry' : audience==='Insurer' ? 'Sum insured' : audience==='Accountant' ? 'Net book value' : label);
   assert.equal(await page.$eval('button[aria-expanded]',b=>b.getAttribute('aria-expanded')),'false');
 }
 await page.evaluate(()=>{
   const rows=[{Asset:'Tractor', 'Carrying amount':500},{Asset:'Loader','Carrying amount':300}];
   window.fixtureRoot.render(React.createElement(require('components/SharedAudienceRegister').default,{
     key:'restricted-group',ids:['a','b'],token:'fixture',report:{audience:'Accountant',rows,date:'2026-12-01'},umbrellaName:'Shared equipment',
     groups:{a:{key:'g',name:'Shared equipment',counted:true},b:{key:'g',name:'Shared equipment',counted:true}},
     photos:[[],[]],actions:[],canDownload:false,showFiles:false,
   }));
 });
 await page.waitForSelector('[data-shared-register-group]');
 assert.doesNotMatch(await page.$eval('[data-shared-register-group]',el=>el.innerText),/Combined value|Share(?:$|\n)|R 800/);
 await click('Open');assert.match(await page.$eval('[data-shared-register-card]',el=>el.innerText),/Net book value/);
 // The finance group keeps the full authorised value when filtered. Its debt is never added to collateral.
 await page.evaluate(()=>{
   const originalFetch=window.fetch;
   const answers={financeStatus:'Financed',sharedFacility:'No',balanceDate:'2026-12-01'};
   window.fetch=async(url,options)=>{
     if (!String(url).endsWith('/role-paperwork?action=statement')) return originalFetch(url,options);
     if (options?.method==='PUT') window.savedFinanceBalance=JSON.parse(options.body).answers;
     return Response.json({version:'1',answers,allowedFields:['financeCurrentOutstandingExVat','balanceDate']});
   };
   const assets=[{Asset:'Tractor',Status:'Financed','Asset valuation excl. VAT':410000,'Outstanding balance excl. VAT':'Not available'},
     {Asset:'Loader',Status:'Paid off','Confirmed settlement date':'2026-10-20','Asset valuation excl. VAT':90000},
     {Asset:'Attachment',Status:'Bought outright','Asset valuation excl. VAT':21000}];
   window.fixtureRoot.render(React.createElement(require('components/SharedAudienceRegister').default,{
     key:'finance-group',ids:['t','l','a'],token:'fixture',report:{audience:'Financier',rows:assets,date:'2026-12-01'},
     groups:Object.fromEntries(['t','l','a'].map((id,i)=>[id,{key:'g',name:'Equipment',counted:i!==2,primary:i===0}])),
     photos:[[],[],[]],actions:['statement'],canDownload:false,showFiles:false,
   }));
 });
 await page.waitForFunction(()=>document.querySelector('[data-shared-register-group]')?.innerText.includes('Combined value'));
 const groupText=()=>page.$eval('[data-shared-register-group]',el=>el.innerText);
 assert.match(await groupText(),/575\s?000/);
 await page.click('[data-shared-register-group] button[aria-pressed="true"]');
 assert.match(await groupText(),/500\s?000/);
 await page.type('input[type=search]','Tractor');assert.match(await groupText(),/500\s?000/);
 await click('Open');
 const gapButton=await page.waitForSelector('button[aria-label="Outstanding balance to confirm. Add outstanding balance"]');
 assert.equal(await gapButton.evaluate(el=>el.textContent),'Outstanding balance to confirm');
 await selectView('Finance view','Tractor');
 const balanceRow=await page.waitForSelector(financePanel+' button[aria-label="Add outstanding balance"]');
 assert.equal(await balanceRow.$eval('span:last-child > strong',el=>el.innerText),'To confirm');
 await balanceRow.click();
 const statement='[role=dialog]:has([aria-label="Close statement balance"])';
 await page.waitForSelector(statement+' input[inputmode=decimal]',{visible:true});
 assert.doesNotMatch(await page.$eval(statement,el=>el.innerText),/Settlement quote/);
 // The member card starts inclusive independently of the group's display choice.
 await page.type(statement+' input[inputmode=decimal]','143750');
 await click('Save balance');
 await page.waitForFunction(()=>Number(window.savedFinanceBalance?.financeCurrentOutstandingExVat)===125000
   && window.savedFinanceBalance.balanceDate==='2026-12-01');
 // Accountant cards share the same report and owner controls in the register and link.
 for (const width of [1440,390]) {
   await page.setViewport({width,height:width===390 ? 844 : 1024});
   await page.evaluate(width=>{
     const fixed={Asset:'John Deere 6135B','Accounting treatment':'Fixed asset','Asset class':'Tractors','Still in use?':'Yes',
       'Book figure status':'Draft','Draft carrying amount':345600,'Draft carrying amount VAT basis':'Including VAT',
       'Depreciation start date':'2023-01-01','Serial / VIN':'JD6135B-024','Acquisition date':'2023-12-01',Supplier:'Example Agri','Accounting reference':'Not available',
       'Acquisition cost excl. VAT':'800000','Purchase VAT basis':'Excluding VAT','Accumulated depreciation':'240000','Depreciation VAT basis':'Excluding VAT',
       'Does depreciation apply?':'Yes','Depreciation method':'Diminishing balance','Annual rate (%)':'10','Useful life in years':10,
       'Carrying amount':'334474.89','Carrying amount VAT basis':'Excluding VAT','Book figure date':'2026-11-30'};
     const rows=[fixed,{...fixed,Asset:'Landini','Carrying amount':0,'Fully depreciated?':'Yes'},
       {Asset:'Parts stock','Accounting treatment':'Inventory','Carrying amount':'Not available'},
       {Asset:'Draft tractor','Accounting treatment':'Fixed asset','Carrying amount':'Not available','Draft carrying amount':1200,'Draft carrying amount VAT basis':'Including VAT'},
       {Asset:'Disposed equipment','Accounting treatment':'Expensed','Disposal status':'Disposed','Disposal date':'2026-11-15','Disposal proceeds':0,'Disposal proceeds VAT basis':'No VAT','Disposal reference':'SALE-09'}];
     const ids=['jd','landini','stock','draft','disposed'];
     const answers={acquisitionDate:fixed['Acquisition date'],start:fixed['Depreciation start date'],treatment:'Fixed asset',supplier:'Example Agri',reference:'',depreciates:'Yes',method:'Diminishing balance',life:'10'};
     const previous=window.fetch;
     const render=(readOnly=false,actions=width===390 ? ['classify','books','dispose','history','upload'] : ['accountingDetails','depreciation','bookFigures','disposal','history','upload'])=>window.fixtureRoot.render(React.createElement(require('components/SharedAudienceRegister').default,{
       key:'accounting-'+width,ids,token:'accounting',report:{audience:'Accountant',date:'2026-12-04',rows,
         cardDetails:{jd:[
           {icon:'cube',label:'Make',value:'John Deere'}, {icon:'market',label:'Model',value:'6135B'},
           {icon:'year',label:'Year model',value:'2022'}, {icon:'usage',label:'Usage',value:'1 400 hours'},
           {icon:'condition',label:'Condition',value:'Good'}, {icon:'serial',label:'Serial / VIN',value:fixed['Serial / VIN']},
         ], stock:[{icon:'condition',label:'Condition',value:''}]}},photos:[['https://photo.test/red.png']],
       actions,readOnly,canDownload:false,showFiles:true,
     }));
     window.fetch=async(url,options)=>{
       if (String(url).includes('/assets/disposed/role-paperwork?action=accountingPaperwork')) return Response.json({version:'1',answers:{disposition:'Disposed',disposalReference:'SALE-09'},allowedFields:['disposition','disposalDate','proceeds','proceedsVat','disposalReference']});
       if (String(url).includes('/assets/stock/role-paperwork?action=accountingPaperwork')) return Response.json({version:'1',answers:{treatment:'Inventory'},allowedFields:['bookDate','carrying','carryingVat']});
       if (String(url).endsWith('/role-paperwork?action=accountingPaperwork')) {
         if (options?.method==='PUT') {
           Object.assign(answers,JSON.parse(options.body).answers);
           fixed['Accounting reference']=answers.reference;
           fixed['Acquisition date']=answers.acquisitionDate;
         }
         return Response.json({version:answers.reference?'2':'1',answers,allowedFields:['start','reference','supplier','assetClass','treatment','acquisitionDate','acquisitionCost','vatBasis','depreciates','life','method','carrying','bookDate','disposition','disposalDate']});
       }
       return previous(url,options);
     };
     window.refreshFixture=()=>render();
     window.readOnlyAccountant=actions=>render(true,actions);
     render();
   },width);
   const card=id=>'#asset-'+id;
   const body=id=>page.$eval(card(id),el=>el.innerText);
   const open=async id=>{
     await page.click(card(id)+' button[aria-expanded=false]');
     await page.waitForSelector(card(id)+' [aria-label="Accounting details"]');
   };
   await page.waitForSelector(card('landini'));
   assert.match(await body('landini'),/Fully depreciated · Still in use/);
   assert.match(await body('landini'),/R 0/);
   assert.match(await body('jd'),/R 334 474\.89/);
   const amountStyle=await page.$eval(card('jd'),el=>{
     const block=document.createElement('div');
     el.append(block);
     const reference=ReactDOM.createRoot(block);
     ReactDOM.flushSync(()=>reference.render(React.createElement(require('components/leads/SharedCardValue').default,
       {finance:true,register:true,label:'Outstanding balance',included:false,value:334474.89,onToggle:()=>{}})));
     const typography=node=>{const s=getComputedStyle(node);return [s.fontSize,s.fontWeight,s.letterSpacing,s.lineHeight];};
     const result=[typography(el.querySelector('[aria-label="Edit net book value"] strong')),typography(block.querySelector('strong'))];
     reference.unmount();
     block.remove();
     return result;
   });
   assert.deepEqual(...amountStyle,'The accounting figure uses the Finance card typography');
   assert.match(await body('jd'),/Excl\. VAT · As at 30 Nov 2026/);
   assert.match(await body('draft'),/Draft net book value/);
   assert.match(await body('draft'),/Incl\. VAT/);
   if(width===1440) await checkFoldedLayout(card('stock')+' header h2');
   await open('jd');
   assert.match(await body('jd'),/Draft available/);
   assert.match(await body('jd'),/R 345 600\s*Incl\. VAT/);
   assert.match(await body('jd'),/Review dates/);
   assert.match(await body('stock'),/Net book value · Optional/);
   assert.doesNotMatch(await body('stock'),/Not recorded|Net book value to confirm|Draft available/);
   const accounting=card('jd')+' [aria-label="Accounting details"]';
   assert.equal(await page.$(card('jd')+' '+assetPanel),null);
   assert.equal(await page.$$eval(accounting+' [aria-label="Yes"]',els=>els.length),2);
   await page.evaluate(()=>document.body.style.zoom='1.2');
   const accountingFont=await applyMontserrat();
   await page.evaluate(()=>document.fonts.load('600 16px Montserrat'));
   const gap=await page.$eval(accounting,el=>{
     const label=[...el.querySelectorAll('span')].find(s=>s.textContent==='Depreciates');
     const range=document.createRange();
     range.selectNodeContents(label.lastChild);
     return label.nextElementSibling.getBoundingClientRect().left-range.getBoundingClientRect().right;
   });
   await page.evaluate(()=>document.body.style.zoom='');
   await accountingFont.evaluate(node=>node.remove());
   assert.ok(gap>=6,'Depreciates needs space before the tick at 120% zoom, got '+gap);
   await selectView('Asset view','John Deere 6135B');
   const identity=card('jd')+' '+assetPanel;
   await page.waitForSelector(identity);
   const identityText=await page.$eval(identity,r=>r.innerText);
   for (const value of ['1 400 hours','John Deere','6135B','2022','Good','JD6135B-024']) assert.ok(identityText.includes(value),value);
   assert.match(await body('jd'),/JD6135B-024/);
   assert.doesNotMatch(await body('jd'),/Acquisition cost|Carrying amount|Net book value/);
   await selectView('Accounting view','John Deere 6135B');
   await page.waitForSelector(accounting);
   assert.equal(await page.$eval(accounting+' summary',s=>s.innerText),'See more accounting details');
   if (width===1440) {
     await checkPhotoRail(page,'Accounting');
     const layout=await page.$eval(card('jd'),el=>{
       const box=selector=>el.querySelector(selector).getBoundingClientRect();
       return {topDifference:Math.abs(box('header h2').top-box('[aria-label="Edit net book value"] strong').top),
         actionTop:box('header button[aria-expanded]').top, captionBottom:box('header [role=group][aria-label^="Net book value"] span').bottom,
         photoRight:box('[data-finance-photo]').right, panelLeft:box('[aria-label="Accounting details"]').left,
         purchaseTop:box('[aria-label="Add reference"]').top, documentsBottom:box('[data-asset-return-action="add-document"]').bottom};
     });
     assert.ok(layout.topDifference<10 && layout.actionTop>layout.captionBottom,'Aligned headline figures above the action row');
     assert.ok(layout.photoRight<layout.panelLeft);
     assert.ok(layout.purchaseTop<layout.documentsBottom);
   } else {
     await page.setViewport({width:320,height:844});
     assert.ok(await page.$eval(card('jd'),el=>el.scrollWidth<=el.clientWidth+1),'Narrow accounting card fits the available width');
     await page.setViewport({width,height:844});
   }
   assert.equal(await page.$eval(accounting+' details',e=>e.open),false);
   const indicator=accounting+' summary > [aria-hidden]';
   const animation=()=>page.$eval(indicator,el=>getComputedStyle(el).animationName);
   assert.notEqual(await animation(),'none');
   await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
   assert.equal(await animation(),'none');
   await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'no-preference'}]);
   await page.click(accounting+' summary');
   assert.equal(await animation(),'none');
   assert.doesNotMatch(await page.$eval(accounting,r=>r.innerText),/JD6135B-024/);
   assert.match(await body('jd'),/10%/);
   await click('Review dates');
   const setup='[role=dialog] fieldset[aria-label="Depreciation setup"]';
   await page.waitForSelector(setup,{visible:true});
   assert.equal(await page.$eval(setup+' input[placeholder="DD/MM/YYYY"]',el=>el.value),'01/12/2023');
   await page.keyboard.press('Escape');
   await page.waitForSelector('[data-accounting-overview]');
   if (width > 1000) {
     const original = page.viewport();
     await require('./assert-menu-rows.cjs')(page, '[data-accounting-overview] > :last-child', width, 545);
     await page.setViewport(original);
   }
   await click('Done');
   await click('Edit acquisition date');
   const purchase='[role=dialog] fieldset[aria-label="Acquisition details"]';
   await page.waitForSelector(purchase+' input');
   await assertShortcut(purchase+' [data-question="acquisitionDate"] + * input:not([type=hidden])');
   const dateInput=purchase+' input[placeholder="DD/MM/YYYY"]';
   await page.click(dateInput,{clickCount:3});
   await page.type(dateInput,'01/01/2023');
   await page.click('[data-paperwork-save]');
   await page.waitForSelector('[data-accounting-overview]');
   await click('Done');
   await page.evaluate(()=>window.refreshFixture());
   await page.waitForFunction(()=>document.querySelector('#asset-jd').innerText.includes('01 Jan 2023'));
   assert.doesNotMatch(await body('jd'),/Review dates/);
   await page.click('button[aria-label="Add reference"]');
   await page.waitForSelector(purchase+' input');
   await assertShortcut(purchase+' [data-question="reference"] + * input');
   await page.type(purchase+' label:last-child input','INV-42');
   await page.waitForSelector('[data-paperwork-save]:enabled');
   await page.click('[data-paperwork-save]');
   await page.waitForSelector('[data-paperwork-save]',{hidden:true});
   await page.waitForSelector('[data-accounting-overview]');
   await click('Done');
   await page.waitForSelector('button[aria-label="Edit accounting reference"]');
   await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Edit accounting reference');
   await page.click('button[aria-label="Edit accounting reference"]');
   await page.waitForSelector(purchase+' input');
   assert.equal(await page.$eval(dateInput,el=>el.value),'01/01/2023');
   assert.equal(await page.$eval(purchase+' label:last-child input',el=>el.value),'INV-42');
   await page.waitForSelector('[data-paperwork-save]:enabled');
   await page.click('[data-paperwork-save]');
   await page.waitForSelector('[data-paperwork-save]',{hidden:true});
   await page.waitForSelector('[data-accounting-overview]');
   await click('Done');
   await page.click(card('jd')+' button[aria-label^="Manage"]');
   const menu='[data-manage-actions]';
   await page.waitForSelector(menu,{visible:true});
   assert.equal(await page.$('[data-accounting-overview]'),null);
   const menuText=await page.$eval(menu,el=>el.innerText);
   for (const name of ['Accounting treatment','Acquisition details','Asset status','Value in your accounts','Depreciation setup','Depreciation terms','Notes','Documents'])
     assert.match(menuText,new RegExp(name));
   assert.doesNotMatch(menuText,/Disposal details/);
   await click('Accounting treatment');
   await page.waitForFunction(()=>document.body.innerText.includes('How is this recorded in your books?'));
   await page.keyboard.press('Escape');
   await page.waitForSelector(menu,{visible:true});
   for (const name of ['Acquisition details','Value in your accounts','Depreciation setup','Depreciation terms','Asset status']) {
     await click(name);
     const heading=name==='Depreciation terms' ? 'Diminishing balance details' : name;
     await page.waitForSelector('fieldset[aria-label="'+heading+'"]',{visible:true});
     await page.waitForSelector('[data-paperwork-save]:enabled');
     await page.click('[data-paperwork-save]');
     await page.waitForSelector(menu,{visible:true});
   }
   await page.keyboard.press('Escape');
   await open('stock');
   assert.doesNotMatch(await body('stock'),/Accumulated depreciation|Useful life/);
   await selectView('Asset view','Parts stock');
   const stockIdentity=await page.$eval(card('stock')+' [aria-label="Asset details"]',s=>s.innerText);
   assert.match(stockIdentity,/Condition[\s\S]*To confirm/);
   assert.doesNotMatch(stockIdentity,/Year model|Serial|hours/);
   await selectView('Accounting view','Parts stock');
   await page.click(card('stock')+' button[aria-label="Add net book value"]');
   await page.waitForSelector('[role=dialog] fieldset[aria-label="Value in your accounts"]');
   await assertShortcut('[data-question="carrying"] + * input:not([type=hidden])');
   assert.match(await page.$eval('[role=dialog]',el=>el.innerText),/Copy the reporting date and net book value/);
   assert.match(await page.$eval('[role=dialog] fieldset',el=>el.innerText),/Reporting date[\s\S]*Net book value[\s\S]*Carrying amount on the reporting date/i);
   await page.waitForSelector('[data-paperwork-save]:enabled');
   await page.click('[data-paperwork-save]');
   await page.waitForSelector('[data-paperwork-save]',{hidden:true});
   await page.waitForSelector('[data-accounting-overview]');
   await click('Done');
   await open('disposed');
   await page.click(card('disposed')+' [aria-label="Accounting details"] summary');
   assert.match(await body('disposed'),/Not applicable/);
   assert.match(await body('disposed'),/SALE-09/);
   assert.doesNotMatch(await body('disposed'),/Add net book value|Depreciation method/);
   await page.click(card('disposed')+' button[aria-label^="Manage"]');
   await click('Disposal details');
   await page.waitForSelector('fieldset[aria-label="Disposal details"]',{visible:true});
   assert.equal(await page.$eval('fieldset[aria-label="Disposal details"] label:last-child input',el=>el.value),'SALE-09');
   await page.click('[data-paperwork-save]:enabled');
   await page.waitForSelector(menu,{visible:true});
   await page.keyboard.press('Escape');
   await page.evaluate(()=>window.readOnlyAccountant());
   await page.waitForFunction(()=>!document.querySelector('[aria-label="Add net book value"]'));
   assert.doesNotMatch(await body('jd'),/Review dates/);
   assert.doesNotMatch(await body('disposed'),/Add reference|Add document|Edit net book value/);
   assert.equal(await page.$(card('disposed')+' [data-finance-photo]'),null);
   assert.equal(await page.$(card('disposed')+' button[aria-label^="Manage"]'),null);
   await page.evaluate(()=>window.readOnlyAccountant([]));
   await page.waitForFunction(()=>!document.querySelector('#asset-disposed button[aria-label^="Manage"]'));
   assert.ok(await page.$(card('disposed')+' [aria-label="Accounting details"]'));
 }
 // A long register message must scroll within its editor while both share actions stay visible.
 await page.setViewport({width: 1440, height: 650});
 await page.evaluate(() => {
   const Share = require('components/leads/SharedAssetExport').default;
   const details = Array.from({length: 23}, (_, i) => `Asset ${i + 1}\nYear: 2022\nCondition: Good`).join('\n\n');
   window.fixtureRoot.render(React.createElement(Share, {title: 'Combined asset register', details, photos: []}));
 });
 await page.waitForSelector('[data-shared-register-card]',{hidden:true});
 await click('Share');
 await page.waitForSelector('textarea');
 const layout = await page.evaluate(() => {
   const message = document.querySelector('textarea');
   const panel = message.closest('section[aria-label="Share outside atASSET"]');
   const body = panel.parentElement;
   const actions = Array.from(panel.querySelectorAll('footer button'));
   const whatsapp = actions.find(button => button.textContent === 'WhatsApp');
   const footer = panel.querySelector('footer').getBoundingClientRect();
   return {
     bodyOverflow: body.scrollHeight - body.clientHeight,
     messageOverflow: message.scrollHeight - message.clientHeight,
     footerBelowAttachments: footer.top >= panel.querySelector('aside').getBoundingClientRect().bottom - 1,
     actionsVisible: actions.length === 2 && actions.every(button => button.getBoundingClientRect().bottom <= innerHeight),
     glyph: getComputedStyle(whatsapp.querySelector('svg')).fill,
     label: getComputedStyle(whatsapp.querySelector('strong')).color,
   };
 });
 assert(layout.bodyOverflow <= 1, 'The share dialog fits the viewport');
 assert(layout.messageOverflow > 0, 'The full message can be read in the editor');
 assert(layout.footerBelowAttachments && layout.actionsVisible, 'Both share actions fit below the attachments');
 assert.equal(layout.glyph, 'rgb(8, 117, 67)');
 assert.notEqual(layout.glyph, layout.label);
 console.log('PASS grouped asset identities, photo-to-asset mapping, multipage identity, editable outbound message, reset and preserved edits');
 await page.setViewport({width:390, height:560});
 await page.evaluate(()=>window.fixtureRoot.render(React.createElement(require('components/business-network/BusinessListingInvite').default,{
   sendLink:true,assetIds:['tractor'],reportAssets:[{id:'tractor',title:'2023 Toyota Hilux'}]})));
 await page.waitForSelector('[role=dialog] [data-scroll-rows]');
 await require('./assert-menu-rows.cjs')(page, '[role=dialog] [data-scroll-rows]', 390, 560);
 await page.click('[data-tone="license_renewal"]');
 await page.waitForSelector('button[aria-label="View only"]');
 console.log('PASS short mobile recipient menu and last action');
 await require('./assert-shared-inline.cjs')(page);
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
