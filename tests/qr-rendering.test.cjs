const {test}=require('node:test');
const assert=require('node:assert/strict');
const load = require('../scripts/load-qr-fixture.cjs');
const jsQR = require('jsqr');
const { PNG } = require('pngjs');
const { Resvg } = require('@resvg/resvg-js');

function scan({ data, width, height }) {
  return jsQR(new Uint8ClampedArray(data), width, height)?.data;
}

function scanSvg(svg, width) {
  const image = new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render();
  return scan({ data: image.pixels, width, height: width });
}
const {NextRequest}=require('next/server');
const asset={title:'2020 Toyota Hilux',publicAssetCode:'A4P-TEST123',plateLabel:'TEST'};
function routeFixture({signedIn=true,allowed=true,record=asset,profile={logoUrl:''},lead=null,onProfile=()=>{},onLogo=()=>{}}={}){
 return load('app/api/asset-register/qr/route.ts',{
  '../../../../lib/account-profile':{getAccountProfile:async(user)=>{onProfile(user);return profile;}},
  '../../../../lib/report-logo':{
   getFallbackReportLogoUrl:async()=>'/brand/atasset-wordmark-outline.png',
   resolveReportLogoUrlForHtml:async(url)=>{onLogo(url);return url||'/brand/atasset-wordmark-outline.png';},
  },
  '../../../../lib/asset-register-account-access':{getAssetRegisterAccountAccess:async()=>allowed},
  '../../../../lib/auth-session':{getServerSession:async()=>signedIn?{user:{id:'owner'}}:null},
  '../../../../lib/asset-register-db':{getAssetRegisterItemById:async()=>record},
  '../../../../lib/partner-access':{getAssetLeadForPartner:async()=>lead},
 });
}
function request(format){return new NextRequest('https://www.aim4price.com/api/asset-register/qr?assetId=asset&format='+format);}
test('asset QR preview, download and print render locally without network calls',async()=>{
 const originalFetch=global.fetch;global.fetch=async()=>{throw Error('QR generation must be local');};
 try{
  const route=routeFixture();
  const svg=await route.GET(request('svg'));
  assert.equal(svg.status,200);assert.match(svg.headers.get('content-type'),/image\/svg\+xml/);
  const expected = load('lib/public-site-origin.ts').configuredPublicSiteOrigin() + '/scan/A4P-TEST123';
  const artwork = await svg.text();
  assert.match(artwork, /<svg[^>]+viewBox=/);
  assert.equal(scanSvg(artwork, 280), expected);
  const png=await route.GET(request('png'));
  assert.equal(png.status,200);
  const buffer=Buffer.from(await png.arrayBuffer());
  assert.equal(scan(PNG.sync.read(buffer)), expected);
  assert.equal(buffer.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(buffer.readUInt32BE(16),1200);assert.equal(buffer.readUInt32BE(20),1200);
  const print=await route.GET(request('print'));
  assert.equal(print.status,200);
  const encoded = (await print.text()).match(/data:image\/png;base64,([^"]+)/)[1];
  assert.equal(scan(PNG.sync.read(Buffer.from(encoded, 'base64'))), expected);
 }finally{global.fetch=originalFetch;}
});
test('printed asset label uses owner branding and only relevant identifying text',async()=>{
 const route=routeFixture({record:{...asset,serialNumber:' SN-123 '},profile:{logoUrl:'https://example.com/owner.png'}});
 const html=await (await route.GET(request('print'))).text();
 assert.match(html,/src="https:\/\/example.com\/owner.png"/);
 assert.match(html,/Serial number<\/dt><dd>SN-123<\/dd>/);
 assert.doesNotMatch(html,/Plate label|plateBlock|Farm PIN|Scan access|A4P-TEST123/);
 assert.match(html,/Print \/ Save Label/);
 assert.match(html,/width: 186mm/);
 assert.match(html,/@media screen and/);
 assert.match(html,/qr.decode\(\), decodeLogo\(\)/);
});
test('missing logo falls back to atASSET and blank serial leaves no empty row',async()=>{
 for(const serialNumber of [undefined,'','   ']) {
  const html=await (await routeFixture({record:{...asset,serialNumber}}).GET(request('print'))).text();
  assert.match(html,/id="accountLogo" src="\/brand\/atasset-wordmark-outline.png"/);
  assert.doesNotMatch(html,/<div class="detailRow serialBlock">/);
 }
});
test('dealer label resolves the asset owner profile, not dealer branding',async()=>{
 const users=[],logos=[];
 const route=routeFixture({profile:{accountType:'dealer',accountStatus:'active',logoUrl:'owner-logo'},
  lead:{assetRegisterItemId:'asset',ownerUserId:'lead-owner'},onProfile:user=>users.push(user.id),onLogo:url=>logos.push(url)});
 const response=await route.GET(new NextRequest(request('print').url+'&leadId=lead'));
 assert.equal(response.status,200);
 assert.deepEqual(users,['owner','lead-owner']);
 assert.deepEqual(logos,['owner-logo']);
 const denied=routeFixture({profile:{accountType:'dealer',accountStatus:'active'},lead:{assetRegisterItemId:'other',ownerUserId:'lead-owner'}});
 assert.equal((await denied.GET(new NextRequest(request('print').url+'&leadId=lead'))).status,404);
});
test('label displays saved model and year, omits missing details and never prints blank writing lines',async()=>{
 for (const [record,expected] of [
  [{...asset,yearModel:2022,modelName:'TT4.90',serialNumber:'SN-123'},['Year model</dt><dd>2022','Model</dt><dd>TT4.90','Serial number</dt><dd>SN-123']],
  [{...asset,yearModel:null,typedModelName:'Basic model'},['Model</dt><dd>Basic model']],
 ]) {
  const html=await (await routeFixture({record}).GET(request('print'))).text();
  for(const text of expected) assert.ok(html.includes(text));
  if(record.yearModel===null) assert.doesNotMatch(html,/<dt>Year model<\/dt>|<dt>Serial number<\/dt>/);
  assert.doesNotMatch(html,/writingLines|handwritten/);
 }
 const empty=await (await routeFixture().GET(request('print'))).text();
 assert.doesNotMatch(empty,/<dl class="labelDetails"/);
});
test('print label escapes title, serial and image attributes',()=>{
 const {buildAssetQrLabelHtml}=load('lib/asset-qr-label-print.ts');
 const html=buildAssetQrLabelHtml({assetTitle:'<img onerror="attack()">',serialNumber:'<script>attack()</script>',qrImageUrl:'qr',logoUrl:'" onerror="attack()',fallbackLogoUrl:'fallback'});
 assert.match(html,/&lt;img onerror=&quot;attack\(\)&quot;&gt;/);
 assert.match(html,/&lt;script&gt;attack\(\)&lt;\/script&gt;/);
 assert.match(html,/src="&quot; onerror=&quot;attack\(\)"/);
 assert.doesNotMatch(html,/<script>attack|<img onerror/);
});
test('QR rendering retains account access and missing-code checks',async()=>{
 for(const [options,status] of [[{signedIn:false},401],[{allowed:false},403],[{record:null},404],[{record:{...asset,publicAssetCode:''}},409]]){
  assert.equal((await routeFixture(options).GET(request('svg'))).status,status);
 }
});
test('fuel QR preview and print use the same local renderer',async()=>{
 const route=load('app/api/fuel/storage/[storageId]/qr/route.ts',{
  '../../../../../../lib/account-profile':{getAccountProfile:async()=>({businessName:'Tank owner'})},
  '../../../../../../lib/report-logo':{getFallbackReportLogoUrl:async()=>'/brand/atasset-wordmark-outline.png',resolveReportLogoUrlForHtml:async()=>'/brand/atasset-wordmark-outline.png'},
  '../../../../../../lib/fuel-ledger':{getFuelStorageById:async()=>({name:'Diesel tank',publicFuelStorageCode:'FUEL-123',fuelType:'diesel',capacityLitres:1000})},
  '../../../../../../lib/owner-workspace-access':{resolveOwnerWorkspaceContext:async()=>({ok:true,context:{ownerUserId:'owner'}})},
 });
 for(const format of ['svg','png','print']) {
  const response=await route.GET(new NextRequest('https://www.aim4price.com/api/fuel/storage/tank/qr?format='+format),{params:{storageId:'tank'}});
  assert.equal(response.status,200);
  if (format === "png") assert.equal(scan(PNG.sync.read(Buffer.from(await response.arrayBuffer()))), load("lib/public-site-origin.ts").configuredPublicSiteOrigin() + "/fuel-scan/FUEL-123");
  if(format==='print'){const html=await response.text();assert.match(html,/data:image\/png;base64,/);assert.match(html,/Fuel tank label/);assert.match(html,/Tank owner/);assert.match(html,/Fuel PIN required/);assert.match(html,/1[\s,]?000 L/);assert.match(html,/class="printButton"/);}
 }
});
test('QR preview renders inline artwork without an image endpoint',()=>{
 const React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
 const Preview = load('components/QrCodePreview.tsx').default;
 const render=value=>renderToStaticMarkup(React.createElement(Preview,{value,label:'Asset QR', branded:true}));
 for (const url of ['https://www.atasset.co.za/scan/A4P-TEST123', 'https://www.atasset.co.za/fuel-scan/FUEL-123',
   'https://www.atasset.co.za/scan/' + 'a'.repeat(48)]) {
   const svg = render(url);
   assert.equal(scanSvg(svg, 220), url);
   assert.equal(scanSvg(svg, 280), url);
   assert.equal(svg.match(/<path /g).length, 4);
 }
 const markup=render('https://www.aim4price.com/scan/A4P-TEST123');
 assert.match(markup,/<svg/);assert.match(markup,/role="img"/);assert.match(markup,/<path d="M/);
 assert.doesNotMatch(markup,/<img|\/api\/|<image/);
 assert.notEqual(markup,render('https://www.aim4price.com/scan/A4P-OTHER'));
 assert.match(render(null),/QR code is not available yet/);
});
test('QR label opens with explicit website/app context and displays authenticated HTML',async()=>{
 const originalWindow=global.window,originalFetch=global.fetch;
 try {
  for(const [pathname,realm] of [['/asset-register','website'],['/fuel','website'],['/owner-app/assets/1','owner'],['/dealer/assets/1','dealer']]) {
   const events=[];let written='';
   const tab={opener:{},closed:false,document:{title:'',body:{textContent:''},open(){},write(html){written=html;},close(){}},close(){this.closed=true;}};
   global.window={location:{pathname},open:()=>{events.push('open');return tab;}};
   global.fetch=async(url,options)=>{
    events.push('fetch');assert.equal(options.headers['x-aim4price-client-realm'],realm);
    assert.equal(options.credentials,'same-origin');assert.equal(options.cache,'no-store');
    return new Response('<html>QR label<img src="data:image/png;base64,test"></html>',{headers:{'content-type':'text/html'}});
   };
   await load('lib/asset-qr-label.ts').openAssetQrLabel(pathname==='/fuel'?'/api/fuel/storage/tank/qr?format=print':'/api/asset-register/qr?assetId=1&format=print');
   assert.deepEqual(events,['open','fetch']);assert.equal(tab.opener,null);
   assert.match(written,/QR label/);assert.equal(tab.closed,false);
  }
 }finally{global.window=originalWindow;global.fetch=originalFetch;}
});
test('QR label closes failed previews and reports expired sessions or blocked popups',async()=>{
 const originalWindow=global.window,originalFetch=global.fetch;
 try {
  const tab={closed:false,document:{body:{},write(){throw Error('Must not display errors as a label');}},close(){this.closed=true;}};
  global.window={location:{pathname:'/asset-register'},open:()=>tab};
  global.fetch=async()=>new Response('{"error":"You must be signed in."}',{status:401});
  await assert.rejects(load('lib/asset-qr-label.ts').openAssetQrLabel('/label'),/session has expired/);
  assert.equal(tab.closed,true);
  global.window.open=()=>null;
  global.fetch=async()=>{throw Error('Must not fetch without a tab');};
  await assert.rejects(load('lib/asset-qr-label.ts').openAssetQrLabel('/label'),/allow pop-ups/);
 }finally{global.window=originalWindow;global.fetch=originalFetch;}
});

test('label keeps the full title and resolves the saved account name without mockup placeholders',async()=>{
 const record={...asset,title:'Year Unknown Zimmatic 6-Tower + Overhang'};
 for(const [profile,expected] of [
  [{businessName:'Vasbyt & Sons',displayName:'Kuyler'},'Vasbyt &amp; Sons'],
  [{businessName:'   ',displayName:'Kuyler'},'Kuyler'],
  [{name:'Owner name'},'Owner name'],
 ]) {
  const html=await (await routeFixture({record,profile}).GET(request('print'))).text();
  assert.ok(html.includes('<h2 class="assetTitle">'+record.title+'</h2>'));
  assert.ok(html.includes('<p class="accountName">'+expected+'</p>'));
  assert.ok(html.indexOf('<header class="labelTitle">')<html.indexOf('<div class="qrFrame">'));
  assert.doesNotMatch(html,/Your account name|Your logo/);
 }
 const html=await (await routeFixture({record,profile:{}}).GET(request('print'))).text();
 assert.doesNotMatch(html,/<p class="accountName">/);
});
test('account name is escaped and dealer previews use the owner name',async()=>{
 // Give dealer and owner distinct names to guard against branding the wrong account.
 const branded=load('app/api/asset-register/qr/route.ts',{
  '../../../../lib/asset-register-account-access':{getAssetRegisterAccountAccess:async()=>true},
  '../../../../lib/account-profile':{getAccountProfile:async({id})=>id==='owner'
   ?{accountType:'dealer',accountStatus:'active',businessName:'Dealer business'}
   :{businessName:'Owner <farm>',logoUrl:''}},
  '../../../../lib/report-logo':{getFallbackReportLogoUrl:async()=>'/fallback.png',resolveReportLogoUrlForHtml:async()=>'/fallback.png'},
  '../../../../lib/auth-session':{getServerSession:async()=>({user:{id:'owner',name:'Dealer name'}})},
  '../../../../lib/asset-register-db':{getAssetRegisterItemById:async()=>asset},
  '../../../../lib/partner-access':{getAssetLeadForPartner:async()=>({assetRegisterItemId:'asset',ownerUserId:'lead-owner'})},
 });
 const html=await (await branded.GET(new NextRequest(request('print').url+'&leadId=lead'))).text();
 assert.match(html,/<p class="accountName">Owner &lt;farm&gt;<\/p>/);
 assert.doesNotMatch(html,/Dealer business|Dealer name|<farm>/);
});

test('fuel label preserves workspace access checks',async()=>{
 let reads=0;
 const route=load('app/api/fuel/storage/[storageId]/qr/route.ts',{
  '../../../../../../lib/account-profile':{getAccountProfile:async()=>({})},
  '../../../../../../lib/report-logo':{},
  '../../../../../../lib/fuel-ledger':{getFuelStorageById:async()=>{reads++;throw Error('Must not read storage');}},
  '../../../../../../lib/owner-workspace-access':{resolveOwnerWorkspaceContext:async()=>({ok:false,response:new Response('Unauthorized',{status:401})})},
 });
 assert.equal((await route.GET(new NextRequest('https://www.aim4price.com/api/fuel/storage/tank/qr?format=print'),{params:{storageId:'tank'}})).status,401);
 assert.equal(reads,0);
});

test('links copied on either production website preserve the asset, query and fragment on atASSET', () => {
 const {publicSiteUrl} = load('lib/public-site-url.ts');
 const path = '/asset-share/example?asset=abc%2F123#photos';
 for (const origin of ['https://www.aim4price.com', 'https://aim4price.co.za', 'https://www.atasset.co.za']) {
  assert.equal(publicSiteUrl(path, origin), 'https://www.atasset.co.za' + path);
  assert.equal(publicSiteUrl(origin + path), 'https://www.atasset.co.za' + path);
 }
 assert.equal(publicSiteUrl(path, 'null'), 'https://www.atasset.co.za' + path);
 assert.equal(publicSiteUrl(path, 'http://localhost:3000'), 'http://localhost:3000' + path);
 assert.equal(publicSiteUrl(path, 'https://preview.example'), 'https://preview.example' + path);
});

test('server-generated QR codes and email links use the new address with legacy deployment settings', () => {
 const {configuredPublicSiteOrigin} = load('lib/public-site-origin.ts');
 const values = {NEXT_PUBLIC_SITE_URL:'', NEXT_PUBLIC_APP_URL:'', APP_URL:'', BETTER_AUTH_URL:'https://www.aim4price.com'};
 const original = Object.fromEntries(Object.keys(values).map(key => [key, process.env[key]]));
 try {
  Object.assign(process.env, values);
  assert.equal(configuredPublicSiteOrigin(), 'https://www.atasset.co.za');
  process.env.NEXT_PUBLIC_SITE_URL = 'preview.example';
  assert.equal(configuredPublicSiteOrigin(), 'https://preview.example');
 } finally {
  for (const [key, value] of Object.entries(original)) {
   if (value === undefined) delete process.env[key];
   else process.env[key] = value;
  }
 }
});

test('new verification links return recipients to their original shared asset on atASSET', () => {
 const {publicVerificationUrl} = load('lib/public-site-origin.ts');
 const old = 'https://www.aim4price.com';
 const target = '/asset-share/example?asset=abc%2F123#photos';
 const link = new URL('/api/auth/verify-email', old);
 link.searchParams.set('token', 'ex+a/m=ple');
 link.searchParams.set('callbackURL', old + target);
 const result = new URL(publicVerificationUrl(link.href));
 assert.equal(result.origin, 'https://www.atasset.co.za');
 assert.equal(result.pathname, link.pathname);
 assert.equal(result.searchParams.get('token'), 'ex+a/m=ple');
 assert.equal(result.searchParams.get('callbackURL'), 'https://www.atasset.co.za' + target);
});

test('bulk PDFs embed the correct branded code for each selected asset in both layouts', async () => {
  const rows = Array.from({ length: 2 }, (_, i) => ({
    id: String(i), title: 'Tractor ' + i, public_asset_code: 'A4P-TRACTOR-' + i,
  }));
  const route = load('app/api/admin/users/[userId]/qr-labels/route.ts', {
    '../../../../../../lib/auth-session': { getAnyServerSession: async () => ({ user: { id: 'owner' } }) },
    '../../../../../../lib/account-constants': { isAim4priceAdminEmail: () => false },
    '../../../../../../lib/admin-users': { findAdminUserEmail: async () => 'owner@example.com' },
    '../../../../../../lib/asset-registers': { ensureAssetRegisterTables: async () => {} },
    '../../../../../../lib/db': { getDb: () => ({ query: async () => ({ rows }) }) },
    '../../../../../../lib/public-site-origin': { configuredPublicSiteOrigin: () => 'https://www.atasset.co.za' },
  });
  const { PDFDocument, PDFName, PDFRawStream } = require('pdf-lib');
  for (const layout of ['small-qr-25mm', 'full-labels-10-per-page']) {
    const response = await route.POST(new NextRequest('https://www.atasset.co.za/api/admin/users/owner/qr-labels', {
      method: 'POST', body: JSON.stringify({ layout, assetIds: rows.map(row => row.id) }),
    }), { params: { userId: 'owner' } });
    assert.equal(response.status, 200);
    const bytes = await response.arrayBuffer();
    const pdf = await PDFDocument.load(bytes);
    const images = pdf.context.enumerateIndirectObjects().map(([, object]) => object)
      .filter(obj => obj instanceof PDFRawStream && obj.dict.get(PDFName.of('Subtype')) === PDFName.of('Image'));
    assert.equal(images.length, rows.length);
    images.forEach((image, index) => {
      const grey = require('node:zlib').inflateSync(image.contents);
      const width = image.dict.get(PDFName.of('Width')).asNumber();
      const data = new Uint8ClampedArray(grey.length * 4);
      for (let i = 0; i < grey.length; i++) {
        data.fill(grey[i], i * 4, i * 4 + 3);
        data[i * 4 + 3] = 255;
      }
      assert.equal(scan({ data, width, height: width }), 'https://www.atasset.co.za/scan/' + rows[index].public_asset_code);
    });
  }
});
