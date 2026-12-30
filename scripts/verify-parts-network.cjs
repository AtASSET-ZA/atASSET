const setVat = require('../tests/helpers/vat-switch.cjs');
/* Real Parts client, synthetic read-only APIs; no deployment credentials needed. */
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const ts = require("typescript"),
  postcss = require("postcss"),
  puppeteer = require("puppeteer-core"),
  chromium = require("@sparticuz/chromium");
const parser = {};
new Function('exports', ts.transpileModule(fs.readFileSync('lib/parts-network-csv.ts', 'utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(parser);
const root = path.resolve(__dirname, ".."),
  modules = {},
  sheets = [];
let cssIndex = 0;
const stubs = {
  "components/useWebsiteStyles":
    "exports.useWebsiteStyles=(native,website)=>window.compact?native:website;",
  "components/WebsitePortal":
    'exports.createPortal=(children,target)=>ReactDOM.createPortal(children,target?.matches?.("dialog")?target:document.getElementById("aim4price-website-overlays"));',
  "components/DropdownOverlay": "exports.default=()=>null;",
  "app/asset-discovery/recently-advertised-client": "exports.default=()=>null;",
};
function cssModule(file) {
  const prefix = "c" + cssIndex++ + "_",
    map = {},
    sheet = postcss.parse(fs.readFileSync(path.join(root, file), "utf8"));
  sheet.walkRules((rule) => {
    const globals = [];
    let selector = rule.selector;
    while (selector.includes(":global(")) {
      const start = selector.indexOf(":global(");
      let end = start + 8,
        depth = 1;
      for (; depth && end < selector.length; end++) {
        if (selector[end] === "(") depth++;
        else if (selector[end] === ")") depth--;
      }
      const token = "GLOBALTOKEN" + globals.length;
      globals.push(selector.slice(start + 8, end - 1));
      selector = selector.slice(0, start) + token + selector.slice(end);
    }
    selector = selector.replace(/\.([a-zA-Z_][\w-]*)/g, (_, name) => {
      map[name] = prefix + name;
      return "." + prefix + name;
    });
    globals.forEach((value, index) => {
      selector = selector.replace("GLOBALTOKEN" + index, value);
    });
    rule.selector = selector;
  });
  sheets.push(sheet.toString());
  modules[file] = "module.exports=" + JSON.stringify(map);
}
function add(file) {
  if (Object.hasOwn(modules, file)) return;
  if (file.endsWith(".css")) {
    cssModule(file);
    return;
  }
  if (stubs[file]) {
    modules[file] = stubs[file];
    return;
  }
  const filename = [".tsx", ".ts", ""]
    .map((ext) => path.join(root, file + ext))
    .find(fs.existsSync);
  if (!filename) throw Error("Missing module " + file);
  modules[file] = "";
  const code = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
  modules[file] = code.replace(
    /require\(["']([^"']+)["']\)/g,
    (match, name) => {
      if (!name.startsWith(".")) return match;
      const resolved = path.posix.normalize(
        path.posix.join(path.posix.dirname(file), name),
      );
      add(resolved);
      return "require(" + JSON.stringify(resolved) + ")";
    },
  );
}
const entry = "app/dealer/parts/parts-client";
add(entry);
add("app/parts/join/join-client");
add("components/SharedParts");
const react = fs.readFileSync(
  path.join(
    path.dirname(require.resolve("react/package.json")),
    "umd/react.production.min.js",
  ),
  "utf8",
);
const reactDOM = fs.readFileSync(
  path.join(
    path.dirname(require.resolve("react-dom/package.json")),
    "umd/react-dom.production.min.js",
  ),
  "utf8",
);
const excelScript = fs.readFileSync(require.resolve('exceljs/dist/exceljs.min.js'), 'utf8');
const fontCss = `@font-face{font-family:PartsPreview;src:url(data:font/woff;base64,${fs.readFileSync(path.join(root,"public/fonts/montserrat-latin.woff")).toString("base64")})}:root{--font-body:PartsPreview;--font-heading:PartsPreview}body{font-family:PartsPreview,Arial,sans-serif}`;
const appCode =
  "const sources=" +
  JSON.stringify(modules) +
  ",cache={};" +
  'function require(name){if(name==="next/link")return {__esModule:true,default:({children,...props})=>React.createElement("a",props,children)};if(name==="exceljs")return ExcelJS;if(name==="react")return React;if(name==="react-dom")return ReactDOM;if(name==="react/jsx-runtime")return {jsx:(type,props,key)=>React.createElement(type,{...props,key}),jsxs:(type,props,key)=>React.createElement(type,{...props,key}),Fragment:React.Fragment};if(cache[name])return cache[name].exports;const module={exports:{}};cache[name]=module;new Function("require","module","exports",sources[name])(require,module,module.exports);return module.exports;}' +
  "const Component=require(location.pathname.startsWith('/parts-share/') ? 'components/SharedParts' : location.pathname === '/parts/join' ? 'app/parts/join/join-client' : " +
  JSON.stringify(entry) +
  ').default;ReactDOM.createRoot(document.getElementById("app")).render(React.createElement(Component,{website:true,token:location.pathname.split("/")[2],listId:location.pathname.split("/")[2]||""}));';
(async () => {
  const browser = await puppeteer.launch({
    executablePath: await chromium.executablePath(),
    args: chromium.args,
    ignoreDefaultArgs: ["--hide-scrollbars"],
    headless: true,
    pipe: true,
  });
  try {
    const page = await browser.newPage(),
      errors = [],
      actions = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setViewport({ width: 1440, height: 1000 });
    let paginationFixture = false;
    let emptyFixture = false;
    let longPickerFixture = false;
    let holdEditorLoad;
    let viewerFixture = false;
    let tableReadability = false;
    let accessInvites = [];
    const network = {
      list_type: 'parts',
      id: "11111111-1111-4111-8111-111111111111",
      name: "Landini parts",
      owned: true,
      list_mode: true,
      part_count: 1,
      business_count: 2,
      link_count: 1,
      last_updated: new Date().toISOString(),
      status: "active",
      role: "admin",
      visible: true,
      revision: 1,
      owner_business_name: "Example Agricultural",
      owner_town: "George",
      owner_vat_included: false,
      owner_uploaded_at: new Date().toISOString(),
      business_name: "Example Agricultural",
      town: "George",
      phone: "0821234567",
      email: "dealers@aim4price.com",
      vat_included: false,
    };
    const row = {
      dealer_id: "a",
      part_number: "001-ABC",
      description: "Diff washer domed",
      brand: "Landini",
      quantity: 3,
      price: "850.00",
      business_name: "Example Agricultural",
      town: "George",
      phone: "0821234567",
      email: "dealers@aim4price.com",
      vat_included: false,
      uploaded_at: new Date().toISOString(),
    };
    await page.setRequestInterception(true);
    let pdfRequest;
    let shareLocked=false;
    let shareAccess='sign-in';
    let shareContactAllowed=true,shareContactDetails=true;
    const sharedActions=[];
    let shareLinks=[{id:"share-1",url:"https://example.test/parts-share/"+"a".repeat(64),created_at:"2026-11-16",protected:true,allow_download:true,allow_enquiry:true,recipient_name:"",revoked_at:null}];
    page.on("request", async (r) => {
      if (/\/brand\/(pdf|sheet)\.png$/.test(r.url())) return r.respond({contentType:"image/png",body:fs.readFileSync(path.join(root,"public",new URL(r.url()).pathname))});
      if (r.url().includes('/api/parts-share/')) {
        const input=JSON.parse(r.postData()||'{}');
        sharedActions.push(input);
        if(input.action==='download')return r.respond({contentType:'application/pdf',body:'%PDF-1.7 fixture'});
        if(input.action==='enquire')return r.respond({contentType:'application/json',body:JSON.stringify({ok:true})});
        if(input.action==='landing')return r.respond({contentType:'application/json',body:JSON.stringify({list_type:network.list_type,name:'Landini Parts List',owner:'Example Agricultural',total:1})});
        if(input.action==='unlock'){if(input.password!=='example-password')return r.respond({status:403,contentType:'application/json',body:JSON.stringify({error:'The password is incorrect.'})});shareLocked=false;return r.respond({contentType:'application/json',body:JSON.stringify({list_type:network.list_type,name:'Landini Parts List',owner:'Example Agricultural',total:1,page:0,signedIn:shareAccess==='active',access:shareAccess,allowDownload:true,allowEnquiry:true,vatIncluded:false,rows:[{...row,details:{}}]})});}
        if(shareLocked)return r.respond({status:423,contentType:'application/json',body:JSON.stringify({error:'Enter the password from the list owner.'})});
        if(input.action==='contact'){
          if(shareAccess!=='active')return r.respond({status:401,contentType:'application/json',body:JSON.stringify({error:'Sign in to continue.',access:shareAccess})});
          if(!shareContactAllowed)return r.respond({status:403,contentType:'application/json',body:JSON.stringify({error:'The owner has not allowed this action.'})});
          return r.respond({contentType:'application/json',body:JSON.stringify({contact:{business_name:row.business_name,town:row.town,uploaded_at:row.uploaded_at,phone:shareContactDetails?row.phone:'',email:shareContactDetails?row.email:'',owned:false}})});
        }
        const sharedRows=input.search==='not-found'||input.search==='slow' ? [] : [{...row,details:{Condition:'New',Notes:'Compatible asset models'}}];
        const response={contentType:'application/json',body:JSON.stringify({list_type:network.list_type,name:'Landini Parts List',owner:'Example Agricultural',town:'George',updatedAt:row.uploaded_at,total:sharedRows.length,page:0,signedIn:shareAccess==='active',access:shareAccess,allowDownload:true,allowEnquiry:true,vatIncluded:false,rows:sharedRows})};
        if(input.search==='slow'){setTimeout(()=>r.respond(response).catch(()=>{}),900);return;}
        return r.respond(response);
      }
      if (r.url().includes("/api/parts-network") && new URL(r.url()).searchParams.get("format") === "xlsx") {
        const {buildPartsWorkbook}=require('../tests/helpers/load-ts.cjs')('lib/parts-network-report.ts');
        const workbook=await buildPartsWorkbook([{part:row.part_number,description:row.description,brand:row.brand,quantity:row.quantity,price:Number(row.price),vat:'Excl. VAT',dealer:row.business_name,town:row.town}]);
        return r.respond({status:200,contentType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',body:Buffer.from(await workbook.xlsx.writeBuffer())});
      }
      if (r.url().includes("/api/parts-network") && new URL(r.url()).searchParams.get("format") === "pdf") {
        pdfRequest = Object.fromEntries(new URL(r.url()).searchParams);
        return r.respond({status:200,contentType:"application/pdf",body:"%PDF-1.7\nfixture"});
      }
      if (r.url().includes("/api/parts-network")) {
        const url = new URL(r.url());
        let data;
        if (url.searchParams.has("token")) return r.respond({status:401,contentType:"application/json",body:JSON.stringify({error:"Sign in required"})});
        if (r.method() === "POST") {
          const b = JSON.parse(r.postData());
          actions.push(b);
          if (b.action === "revoke-share") shareLinks=shareLinks.map(link=>link.id===b.id?{...link,revoked_at:new Date().toISOString()}:link);
          if (b.action === "delete-share") shareLinks=shareLinks.filter(link=>link.id!==b.id);
          if (b.action === "edit-part") row.quantity = Number(b.quantity);
          data =
            b.action === "share-history" ? {links:shareLinks} : b.action === "preview"
              ? {
                  revision: 1,
                  summary: { added: 1, updated: 1, removed: b.mode === "replace" ? 1 : 0, total: 2 },
                  sample: parser.parsePartsSnapshot(b.csv, b.columns, b.options).slice(0,5),
                }
              : b.action === "invite" || b.action === "create-share"
                ? { url: "https://example.test/parts-share/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }
                : { ok: true };
        } else if (!url.search)
          data = {
            networks: [
              network,
              {
                ...network,
                id: "22222222-2222-4222-8222-222222222222",
                name: "John Deere parts", part_count: 42, business_count: 0,
              },
              {
                ...network,
                id: "33333333-3333-4333-8333-333333333333",
                name: "Second-hand parts", stock_visible: false,
              },
              {
                ...network,
                id: "44444444-4444-4444-8444-444444444444",
                name: "Shared dealer parts",
                business_count: null, link_count: null,
                owned: false,
                role: "viewer",
              },
            ],
            staff: false,
            canContribute: !viewerFixture,
          };
        else if (url.searchParams.get("view") === "lookup") {
          const matches = url.searchParams.get('search') === '001ABC'
            ? [{...row,network_id:network.id,list_name:network.name,public_fields:[{id:'notes',label:'Notes',value:'Sold in pairs'}]}] : [];
          data={rows:matches,total:matches.length,brands:['Landini'],conditions:['New']};
        }
        else if (url.searchParams.get("view") === "recipients") data={recipients:[{email:'buyer@example.test',business_name:'Buyer Dealer',town_city:'George'}]};
        else if (url.searchParams.get("view") === "inbox")
          data = { invitations: [], enquiries: [], shared: [] };
        else if (url.searchParams.get("view") === "members")
          data = {
            members: [
              { ...network, dealer_id: "a" },
              {
                ...network,
                dealer_id: "b",
                role: "viewer",
                email: "buyer@example.test",
              },
            ],
            invites: accessInvites,
          };
        else if (longPickerFixture && url.searchParams.get("view") === "mine" && url.searchParams.get("download") === "true") {
          if (holdEditorLoad) await holdEditorLoad;
          const rows = [row, ...Array.from({length: 41}, (_, i) => ({...row, part_number: "TEST-" + i}))];
          data = {rows:rows.map(row=>({...row,details:{condition:'New',notes:''}})), fields:[{id:'condition',label:'Condition',private:false},{id:'notes',label:'Notes',private:false}], total: rows.length, member: {...network, revision: 0}};
        }
        else if (paginationFixture) {
          const all = Array.from({length:65}, (_, i) => ({...row, part_number:`PAGE-${String(i).padStart(3, "0")}`}));
          const filtered = all.filter(r => r.part_number.includes(url.searchParams.get("search") || ""));
          const size = url.searchParams.get("pageSize") === "all" ? filtered.length : Number(url.searchParams.get("pageSize") || 50);
          const start = Number(url.searchParams.get("page") || 0) * size;
          data = {rows: filtered.slice(start, start + size), total:filtered.length, member:{...network,revision:0}};
        }
        else data = emptyFixture || url.searchParams.get("search") === "not-found" ? { rows: [], total: 0 } : url.searchParams.get("network") === "44444444-4444-4444-8444-444444444444" ? {rows:[row,{...row,part_number:"002-XYZ"},{...row,part_number:"003-PAGE"}],total:3} : { rows: [row], total: 1, member:{...network,revision:0} };
        if(tableReadability && data.rows){data.brands=['Landini','Other'];data.detailChoices=[{label:'Material',values:['Rubber','Steel']}];data.conditions=['New','Used'];data.rows=Array.from({length:12},(_,i)=>({...row,part_number:`01.14235${79+i}`,description:'Hydraulic filter assembly',details:{condition:i%2?'Used':'New',notes:i===1?'   ':'Fits Landini 100 series. Check the model before ordering.'}}));data.rows=data.rows.filter(r=>!url.searchParams.get('condition')||r.details.condition===url.searchParams.get('condition'));data.total=data.rows.length;data.fields=[{id:'condition',label:'Condition',private:false},{id:'notes',label:'Notes',private:false}];}
        if (paginationFixture && data.networks) data.networks.push(...Array.from({length:15}, (_,i)=>({...network,id:`extra-${i}`,name:`Extra stocklist ${i}`})));
        return r.respond({
          contentType: "application/json",
          body: JSON.stringify(data),
        });
      }
      return r.respond({
        contentType: "text/html",
        body: '<html><head><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;background:#eef4f0}' + fontCss + sheets.join("\n") + '</style></head><body><div id="app"></div><div id="aim4price-website-overlays"></div><script>' + excelScript + '</script><script>' + react + '</script><script>' + reactDOM + '</script><script>' + appCode.replace(/<\/script/gi, '<\\/script') + '</script></body></html>',
      });
    });
    await page.goto("https://example.test/parts");
    await page.waitForSelector("article");
    assert.ok(
      await page.$eval("h1", (e) =>
        e.textContent.trim() === "PARTS & STOCKLISTS",
      ),
    );
    const cards = await page.$$eval("article", (nodes) =>
      nodes.map((n) => ({
        x: n.getBoundingClientRect().x,
        width: n.getBoundingClientRect().width,
      })),
    );
    assert.ok(
      cards.length >= 3 &&
        cards.every((c) => c.width > 1000 && c.x === cards[0].x),
      "Parts lists use full-width Leads-style cards",
    );
    await page.type('input[aria-label="Search lists"]', "John Deere");
    await page.waitForFunction(
      () => document.querySelectorAll("article").length === 1,
    );
    assert.ok(
      await page.$eval("article", (e) => e.textContent.includes("John Deere")),
    );
    await page.click('input[aria-label="Search lists"]', {
      clickCount: 3,
    });
    await page.keyboard.press("Backspace");
    await page.waitForFunction(
      () => document.querySelectorAll("article").length === 4,
    );

    paginationFixture = true;
    await page.reload({waitUntil:"domcontentloaded"});
    await page.waitForFunction(() => document.querySelectorAll("article").length === 6);
    await page.click('[aria-label="Lists pagination"] [aria-label="Next page"]');
    await page.waitForFunction(() => document.querySelector('[aria-label="Lists pagination"]').textContent.includes("7–12 of 19 lists"));
    await page.type('input[aria-label="Search lists"]', "John Deere");
    await page.waitForFunction(() => document.querySelectorAll("article").length === 1);
    assert.match(await page.$eval('[aria-label="Lists pagination"]', e=>e.textContent), /1 list/);
    await page.click('input[aria-label="Search lists"]', {clickCount:3});
    await page.keyboard.press("Backspace");
    await page.select('[aria-label="Lists pagination"] select', 'all');
    await page.waitForFunction(() => document.querySelectorAll("article").length === 19);
    paginationFixture = false;
    await page.reload({waitUntil:"domcontentloaded"});
    await page.waitForSelector("article");

    const click = async (text) => {
      await page.waitForFunction(t => [...([...document.querySelectorAll("dialog[open]")].at(-1) || document).querySelectorAll("button")].some(b => (b.textContent.trim() === t || b.getAttribute("aria-label") === t || b.querySelector("strong")?.textContent.trim() === t) && !b.matches(":disabled")), {}, text);
      const navigation = text === "Open" && !page.url().includes("/parts-share/") ? page.waitForNavigation({waitUntil:"domcontentloaded"}) : null;
      assert.ok(
        await page.evaluate((t) => {
          const b = [...([...document.querySelectorAll("dialog[open]")].at(-1) || document).querySelectorAll("button")].find(
            (b) =>
              (b.textContent.trim() === t || b.getAttribute("aria-label") === t ||
                b.querySelector("strong")?.textContent.trim() === t) &&
              !b.matches(":disabled"),
          );
          if (!b || b.matches(":disabled")) return false;
          b.click();
          return true;
        }, text),
        text,
      );
      if (navigation) await navigation;
    };
    const output = path.join(root, ".next/parts-network-validation");
    fs.mkdirSync(output, { recursive: true });
    await page.screenshot({ path: path.join(output, "lists-desktop.png") });
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Stocklist cards fit without horizontal scrolling');
    assert.ok(await page.$eval("article",el=>el.innerText.includes('2 businesses with access')&&el.innerText.includes('1 active link')));
    const stockCards = await page.$$eval('article', elements => elements.map(card => ({
      summary:card.firstElementChild.textContent,
      access:card.lastElementChild.textContent,
      actions:Array.from(card.querySelectorAll('button'), button=>button.textContent.trim()),
    })));
    assert.match(stockCards[0].summary,/Your parts listUpdated .*1 part$/);
    assert.match(stockCards[1].summary,/42 parts$/);
    assert.ok(stockCards[1].access.includes('0 businesses with access'));
    assert.ok(stockCards[2].access.includes('Hidden') && stockCards[2].access.includes('1 paused link'));
    assert.deepEqual(stockCards[0].actions,['Share','Open','Manage']);
    assert.deepEqual(stockCards[3].actions,['Open']);
    assert.ok(stockCards[3].access.includes('Example Agricultural') && !stockCards[3].access.includes('with access'));
    const desktopSize = page.viewport();
    for (const width of [1024,390,320]) {
      await page.setViewport({width,height:840});
      assert.ok(await page.$$eval('article', cards=>cards.every(card=>card.scrollWidth<=card.clientWidth+1 &&
        [...card.querySelectorAll('button')].every(btn=>{
          // Measure the label and icon independently of the hover tooltip.
          const range = document.createRange();
          range.selectNodeContents(btn);
          const content = range.getBoundingClientRect(), box = btn.getBoundingClientRect();
          return content.left >= box.left-1 && content.right <= box.right+1 && content.top >= box.top-1 && content.bottom <= box.bottom+1;
        }))), 'Card controls fit '+width);
      if (width===390) await page.screenshot({path:path.join(output,'lists-phone.png')});
    }
    await page.setViewport(desktopSize);
    await page.type('input[aria-label="Search lists"]','001ABC');
    await page.waitForSelector('[aria-label="Items across lists"] tbody tr');
    assert.equal(await page.$$eval('article',els=>els.length),0);
    assert.ok(await page.$eval('tbody',el=>el.innerText.includes('001-ABC')&&el.innerText.includes('Example Agricultural')));
    async function verifyInlineDetails(text) {
      const toggle = 'tbody tr:first-child [aria-expanded]';
      assert.equal(await page.$eval(toggle,b=>b.textContent.trim()),'+Details');
      assert.ok(await page.$eval(toggle,b=>document.getElementById(b.getAttribute('aria-controls')).hidden));
      await page.click(toggle);
      assert.equal(await page.$eval(toggle,b=>b.textContent.trim()),'−Details');
      assert.equal(await page.$eval(toggle,b=>document.getElementById(b.getAttribute('aria-controls')).innerText),text);
      await page.click(toggle);
      assert.equal(await page.$eval(toggle,b=>b.getAttribute('aria-expanded')),'false');
    }
    await verifyInlineDetails('Sold in pairs');
    await page.screenshot({path:path.join(output,'across-lists.png')});
    await page.click('[aria-label="Display prices with or without VAT"][role=switch]');
    await Promise.all([page.waitForNavigation(),page.click('tbody button[aria-label^="Open "]')]);
    await page.waitForSelector('tbody tr');
    assert.equal(await page.$eval('input[aria-label="Search part number"]',el=>el.value),'001-ABC');
    assert.equal(await page.$eval('[aria-label="Display prices with or without VAT"]',el=>el.getAttribute('aria-checked')),'true');
    assert.equal(await page.$eval('thead',el=>el.textContent.includes('VAT')),false);
    await click('Download');
    await page.waitForSelector('[data-download-body]');
    assert.match(await page.$eval('[data-download-body]',el=>el.innerText), /1 part matching “001-ABC”[\s\S]*Prices include VAT/);
    await click('Cancel');
    await Promise.all([page.waitForNavigation(),page.click('[aria-label="Back to Parts & Stocklists"]')]);
    await page.waitForSelector('[aria-label="Items across lists"] tbody tr');
    assert.equal(await page.$eval('input[aria-label="Search lists"]',el=>el.value),'001ABC');
    await page.goto('https://example.test/parts');await page.waitForSelector('article');
    assert.ok(
      !(await page.evaluate(() => document.body.innerText.includes("network"))),
    );
    await click("Add list");
    await page.waitForSelector('[role="dialog"]');
    assert.equal(await page.$('[role="dialog"] input'),null);
    await page.screenshot({path:path.join(output,'choose-list-type.png')});
    await click("Parts list");
    await page.waitForSelector('[role="dialog"][aria-label="Name your parts list"] input');
    await click("Back");
    await click("Stocklist");
    const createDialog = '[role="dialog"][aria-label="Name your stocklist"]';
    await page.waitForSelector(createDialog+' input');
    assert.ok(await page.$eval(createDialog, dialog =>
      dialog.textContent.includes('Workshop Stock or Clearance Stock') &&
      dialog.querySelector('input').labels[0].textContent.trim() === 'List name' &&
      dialog.querySelector('button:last-child:disabled')?.textContent.trim() === 'Create list'
    ));
    await page.screenshot({path:path.join(output,'add-stocklist.png')});
    await page.type(createDialog+' input','Workshop Stock');
    assert.ok(await page.$eval(createDialog, dialog =>
      [...dialog.querySelectorAll('button')].some(b=>b.textContent.trim()==='Create list' && !b.disabled)
    ));
    await page.setViewport({width:390,height:844});
    assert.ok(await page.$eval(createDialog,d=>d.scrollWidth<=d.clientWidth+1));
    await page.screenshot({path:path.join(output,'add-stocklist-mobile.png')});
    await page.setViewport(desktopSize);
    await page.keyboard.press("Escape");
    network.list_type = 'stock';
    await page.goto('https://example.test/parts');
    await page.waitForSelector('article');
    assert.match(await page.$eval('article', el => el.innerText), /Your stocklist/);
    await page.goto('https://example.test/parts/' + network.id);
    await page.waitForSelector('tbody tr');
    assert.match(await page.$eval('thead', el => el.innerText), /Stock code/);
    assert.match(await page.evaluate(() => document.body.innerText), /Add or manage stock/);
    await click("Add or manage stock");
    await click("Manage stock");
    const editDialog = '[role="dialog"][aria-label="Manage stock"]';
    await page.waitForSelector(editDialog);
    await page.waitForFunction(selector => !document.querySelector(selector+' [role=status] i'), {}, editDialog);
    assert.ok(await page.$eval(editDialog, dialog => {
      const cards = [...dialog.querySelectorAll('button[data-tone]')];
      const indicator = dialog.querySelector('header [role=progressbar]');
      const bar = indicator.getBoundingClientRect();
      const close = dialog.querySelector('[class*=closeWrap] button').getBoundingClientRect();
      const back = [...dialog.querySelectorAll('button')].find(button => button.textContent === 'Back');
      return cards.length === 2 && cards[0].innerText.includes('Manage a specific item') &&
        cards[1].innerText.includes('Manage multiple items') &&
        bar.right < close.left && bar.top < close.bottom && bar.bottom > close.top &&
        indicator.querySelectorAll('[data-filled]').length === 3 &&
        indicator.querySelectorAll('[data-filled=true]').length === 2 &&
        Math.abs(back.getBoundingClientRect().right - cards[1].getBoundingClientRect().right) < 2;
    }), 'Stock edit choices, progress and Back align');
    await page.screenshot({path:path.join(output,'stock-edit-choices.png')});
    await click('Back');
    await page.waitForSelector('[role="dialog"][aria-label="Add or manage stock"]');
    await click('Manage stock');
    longPickerFixture = true;
    let releaseEditor;
    holdEditorLoad = new Promise(resolve => { releaseEditor = resolve; });
    await click('Manage a specific item');
    await page.waitForFunction(() => [...document.querySelectorAll('[role=status]')].some(el =>
      el.textContent === 'Loading items…' && el.querySelector('i')));
    assert.equal(await page.$(editDialog+' button[data-tone]:enabled'), null);
    await page.screenshot({path:path.join(output,'stock-editor-loading.png')});
    releaseEditor();
    holdEditorLoad = null;
    await page.waitForSelector('[aria-label="Search items to edit"]');
    await page.waitForFunction(() => !document.querySelector('[role="dialog"] [role=status] i'));
    assert.equal(await page.$eval('[aria-label="Choose an item"] th', th => th.textContent), 'Stock code');
    await page.focus('[aria-label="Edit item 001-ABC"]');
    await page.keyboard.press('Enter');
    await page.waitForSelector('dialog[aria-label="Edit item"]');
    assert.equal(await page.$eval('dialog [aria-label="Condition"]',e=>e.value),'New');
    await click('Continue');
    await page.waitForSelector('dialog [aria-label="Notes"]');
    await click('Back');
    await click('Back');
    await click('Back');
    await click('Back');
    await click('Add stock');
    await click('Add one item');
    await page.waitForSelector('[aria-label="Add item"] [aria-label="Stock code 1"]');
    await page.type('[aria-label="Stock code 1"]','SKU-01');
    await page.type('[aria-label="Quantity 1"]','0');
    await click('Continue');
    await page.waitForSelector('[aria-label="Notes"]');
    await click('Back');
    assert.equal(await page.$eval('[aria-label="Stock code 1"]',el=>el.value),'SKU-01');
    await page.screenshot({path:path.join(output,'add-stock-item.png')});
    await click('Continue');
    await click('Continue');
    await page.waitForSelector('[role=dialog][aria-label="Contact details"]');
    assert.ok(await page.$('[role=dialog] [role=progressbar][aria-valuetext="Step 1 of 2"]'));
    await click('Review item');
    await page.waitForSelector('[aria-label="Entry summary"]');
    assert.ok(await page.$eval('[aria-label="Entry summary"]',e=>e.innerText.includes('SKU-01') && e.innerText.includes('Price on request')));
    assert.ok(await page.$eval('[role=dialog]',d=>d.innerText.includes('Save item') && !d.innerText.includes('Save items')));
    await click('Back');await click('Back');
    assert.ok(await page.$('[aria-label="Notes"]'));
    longPickerFixture = false;
    network.list_type = 'parts';
    await page.goto('https://example.test/parts');
    await page.waitForSelector('article');
    await click("Share");
    await page.waitForSelector('[role="dialog"]');
    assert.ok(
      await page.evaluate(
        () =>
          document.body.innerText.includes("Inside atASSET") &&
          document.body.innerText.includes("Share link"),
      ),
    );
    await page.screenshot({
      path: path.join(output, "share-destinations.png"),
    });
    await page.keyboard.press("Escape");
    await click("Open");
    await page.waitForSelector("tbody tr");
    const returnSwitch = await page.$('a[aria-label="Back to Parts & Stocklists"]');
    assert.ok(returnSwitch, "Open stocklists have a header switch");
    assert.equal(await returnSwitch.evaluate(el => el.getAttribute("href")), "/parts");
    await Promise.all([page.waitForNavigation(), returnSwitch.click()]);
    await page.waitForSelector("article");
    assert.equal(await page.$eval("h1", el => el.textContent.trim()), "PARTS & STOCKLISTS");
    await click("Open");
    await page.waitForSelector("tbody tr");

    assert.ok(page.url().endsWith("/parts/11111111-1111-4111-8111-111111111111"));
    await page.reload({waitUntil:"domcontentloaded"});
    await page.waitForSelector("tbody tr");
    assert.equal(await page.$$eval("table", (e) => e.length), 1);
    assert.ok(await page.evaluate(() => {
      const buttons = [...document.querySelectorAll("button")];
      return !buttons.some(b => b.textContent.trim() === "Back to Parts") &&
        ["Share", "Add or manage parts", "Manage", "Download"].every(label =>
          buttons.find(b => b.textContent.trim() === label)?.closest('[aria-label="Stocklist actions"]'));
    }), "List actions have a dedicated register-style row");
    await page.addStyleTag({content: `@font-face{font-family:PartsPreview;src:url(data:font/woff;base64,${fs.readFileSync(path.join(root,'public/fonts/montserrat-latin.woff')).toString('base64')})} :root{--font-body:PartsPreview;--font-heading:PartsPreview}`});
    await page.evaluate(()=>document.fonts.ready);
    const priceText = () => page.$eval('tbody tr:first-child td:nth-child(5)', e => e.textContent.replace(/\s/g, ''));
    assert.match(await priceText(), /850[.,]00/);
    await page.click('[aria-label="Display prices with or without VAT"][role=switch]');
    assert.match(await priceText(), /977[.,]50/);
    assert.equal(await page.$eval('[aria-label="Display prices with or without VAT"][role=switch]',e=>e.getAttribute('aria-checked')),'true');
    await page.click('[aria-label="Display prices with or without VAT"][role=switch]');
    assert.match(await priceText(), /850[.,]00/);
    paginationFixture = true;
    await page.reload({waitUntil:"domcontentloaded"});
    await page.waitForFunction(() => document.querySelectorAll("tbody tr").length === 20);
    await page.click('[aria-label="Parts pagination"] [aria-label="Next page"]');
    await page.waitForFunction(() => document.querySelector("tbody")?.textContent.includes("PAGE-020"));
    for (const size of [40,60,"all"]) {
      await page.select('[aria-label="Parts pagination"] select', String(size));
      await page.waitForFunction(n => document.querySelectorAll("tbody tr").length === n, {}, size === "all" ? 65 : size);
    }
    await page.screenshot({path:path.join(output,"parts-pagination.png")});
    paginationFixture = false;
    await page.reload({waitUntil:"domcontentloaded"});
    await page.waitForSelector("tbody tr");
    await page.screenshot({ path: path.join(output, "table-desktop.png") });
    tableReadability=true;
    await page.reload({waitUntil:'domcontentloaded'});await page.waitForSelector('[class*=partDetailRow]');
    assert.deepEqual(await page.$$eval('tbody tr:first-child [class*=partDetailRow]',rows=>rows.map(row=>[row.querySelector('dt').textContent,row.querySelector('dd').textContent])),[['Condition:','New']]);
    assert.deepEqual(await page.$$eval('thead th',els=>els.map(e=>getComputedStyle(e).textAlign)),['left','left','left','center','right','center']);
    assert.ok(await page.$eval('[aria-label="Parts results"]',el=>el.scrollWidth<=el.clientWidth+1),'Desktop table fits its existing width');
    assert.ok(await page.$eval('[class*=partExtraDetails]',el=>parseFloat(getComputedStyle(el).fontSize)>=15),'Condition and notes remain readable');
    assert.ok(await page.$eval('td[data-label="Quantity"]',el=>Number(getComputedStyle(el).fontWeight)>=700),'Quantity stands out at a glance');
    await page.screenshot({path:path.join(output,'parts-readable-desktop.png')});
    assert.ok(await page.$eval('tbody tr',el=>el.offsetHeight<=82 && !el.innerText.includes('Fits Landini')), 'Notes start collapsed and rows stay compact');
    assert.equal(await page.$('tbody tr:nth-child(2) [aria-expanded]'),null);
    await verifyInlineDetails('Fits Landini 100 series. Check the model before ordering.');
    await page.click('tbody tr:first-child [aria-expanded="false"]');
    await page.screenshot({path:path.join(output,'parts-inline-details.png')});
    assert.ok(await page.$eval('tbody tr:first-child',el=>el.innerText.includes('Fits Landini')));
    assert.ok(await page.$eval('tbody tr:nth-child(3)',el=>!el.innerText.includes('Fits Landini')));
    await page.click('tbody tr:first-child [aria-expanded="true"]');
    assert.equal(await page.$('thead :is(button,svg)'),null);
    const assertNoFilters = async () => assert.equal(await page.evaluate(() =>
      [...document.querySelectorAll('button')].some(el => el.textContent.trim().startsWith('Filters'))), false);
    await assertNoFilters();
    assert.ok(await page.$eval('input[aria-label="Search part number"]', el =>
      el.parentElement.offsetWidth >= el.parentElement.parentElement.clientWidth - 55));
    await page.waitForFunction(()=>document.querySelectorAll('tbody tr').length===12 && document.querySelector('tbody tr:first-child td')?.innerText.includes('01.1423579'));
    await page.click('tbody tr:first-child td:first-child',{clickCount:2});
    await page.waitForSelector('[role=dialog] form');
    assert.equal(await page.$eval('[role=dialog] input',el=>el.value),'01.1423579');
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));
    await page.waitForSelector('tbody tr');
    await page.setViewport({width:390,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Condition and long notes fit without horizontal scrolling');
    await page.screenshot({path:path.join(output,'parts-details-phone.png')});
    await page.setViewport({width:1440,height:1000});
    // Editing a row leaves the pointer above it. Check the idle surface, not the hover colour.
    await page.mouse.move(0,0);
    await page.evaluate(()=>document.activeElement?.blur());
    const tableDetailsDark = await page.addStyleTag({content:':root{--app-text:#e1eee6;--app-text-muted:#a9bcb0;--app-surface:#15251d;--app-surface-soft:#1d3025;--app-border:#375345;--app-background:#0d1912}'});
    await page.evaluate(()=>Promise.all(document.getAnimations().map(animation=>animation.finished.catch(()=>{}))));
    assert.equal(await page.$eval('tbody tr:first-child',el=>getComputedStyle(el).backgroundColor),'rgb(21, 37, 29)','Rows use the dark surface after the theme transition');
    await page.screenshot({path:path.join(output,'parts-details-dark.png')});
    await tableDetailsDark.evaluate(style=>style.remove());
    await tableDetailsDark.dispose();
    await page.evaluate(()=>{const body=document.querySelector('tbody');for(let i=0;i<5;i++)body.append(...[...body.children].slice(0,4).map(el=>el.cloneNode(true)));window.scrollTo(0,document.querySelector('table').getBoundingClientRect().top+scrollY+200);});
    assert.ok(await page.$eval('thead th',el=>Math.abs(el.getBoundingClientRect().top)<2),'Column headings stick while scrolling');
    await page.screenshot({path:path.join(output,'parts-readable-sticky.png')});
    tableReadability=false;await page.reload({waitUntil:'domcontentloaded'});await page.waitForSelector('tbody tr');
    await page.evaluate(()=>{URL.createObjectURL=blob=>{window.exportBlob=blob;return 'blob:fixture';};HTMLAnchorElement.prototype.click=function(){};});
    await click('Download');
    assert.equal(await page.$$eval('[data-export-formats] button', els=>els.length),2);
    assert.equal(await page.$eval('[data-download-body] label', el=>el.innerText.trim()), 'Report name');
    assert.match(await page.$eval('[data-download-body]', el=>el.innerText),/Complete parts list[\s\S]*Prices exclude VAT/);
    assert.ok(!await page.$eval('[role=dialog]',el=>el.textContent.includes('CSV')));
    assert.deepEqual(await page.$$eval('[data-export-formats] button', buttons => buttons.map(b => [b.dataset.tone, !!b.querySelector('svg')])), [['red',true],['green',true]]);
    await page.screenshot({path:path.join(output,'download-parts-desktop.png')});
    await page.setViewport({width:390,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth + 2));
    await page.screenshot({path:path.join(output,'download-parts-phone.png')});
    await page.setViewport({width:1440,height:1000});
    await page.click('[data-export-formats] [aria-label="Excel workbook"]');
    await page.waitForFunction(()=>document.body.innerText.includes('Parts download ready.'));
    const bytes=await page.evaluate(async()=>Array.from(new Uint8Array(await window.exportBlob.arrayBuffer())));
    const exported=new (require('exceljs').Workbook)();await exported.xlsx.load(Buffer.from(bytes));
    assert.equal(exported.worksheets[0].getCell('A2').value,'001-ABC');
    assert.equal(exported.worksheets[0].getCell('D2').value,3);
    assert.equal(exported.worksheets[0].getCell('F2').value,'Excl. VAT');
    assert.equal(exported.worksheets[0].getCell('E2').value,850);
    assert.equal(exported.worksheets[0].getCell('A2').numFmt,'@');
    await page.click('[aria-label="Display prices with or without VAT"][role=switch]');
    await click('Download');await page.click('[data-export-formats] [aria-label="PDF report"]');
    await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));
    assert.equal(pdfRequest.vat,'incl');
    assert.equal(pdfRequest.network,'11111111-1111-4111-8111-111111111111');
    assert.equal(pdfRequest.view,'mine');
    assert.equal(pdfRequest.title,'Landini parts');
    assert.equal(await page.evaluate(()=>window.exportBlob.type),'application/pdf');
    await page.click('[aria-label="Display prices with or without VAT"][role=switch]');

    assert.deepEqual(await page.$$eval("thead th", cells => cells.map(c => c.textContent.trim())), ["Part number", "Description", "Brand", "Quantity", "Unit price", "Edit"]);
    assert.deepEqual(await page.$$eval("tbody tr:first-child td", cells => cells.slice(0, 3).map(c => c.textContent.trim())), ["001-ABC", "Diff washer domed", "Landini"]);
    await page.setViewport({ width: 390, height: 844 });
    assert.ok(await page.$eval('[aria-label="Parts results"]',el=>el.scrollWidth<=el.clientWidth+1),'Narrow rows reflow without horizontal scrolling');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'The page fits the phone');
    assert.equal(await page.$eval('[aria-label="Stocklist actions"]',e=>getComputedStyle(e).gridTemplateColumns.split(' ').length),2,"Phone actions use two columns");
    await page.screenshot({ path: path.join(output, "table-columns-phone.png") });
    await page.setViewport({ width: 1440, height: 1000 });
    assert.ok(!(await page.evaluate(() => [...document.querySelectorAll("button")].some(b => b.textContent.trim() === "Next"))));
    await page.type('input[aria-label="Search part number"]', "not-found");
    await page.waitForFunction(() => document.body.innerText.includes("No matching parts"));
    assert.doesNotMatch(await page.evaluate(()=>document.body.innerText), /No parts added yet/);
    await click("Clear search");
    await page.waitForSelector("tbody tr");
    const pencil='tbody button[aria-label="Edit 001-ABC"]';
    assert.ok(await page.$eval(pencil,b=>!b.textContent.trim() && b.querySelector('svg') && b.offsetWidth===b.offsetHeight));
    await page.click(pencil);
    await page.waitForSelector('[role=dialog] form');
    assert.equal(await page.$eval('[role=dialog] input',e=>e.value),'001-ABC');
    assert.equal(await page.$eval('[aria-label^="Unit price,"]',e=>e.value),'850');
    await setVat(page,'Unit price VAT basis',true);
    assert.equal(await page.$eval('[aria-label^="Unit price,"]',e=>e.value),'977.5');
    await page.$eval('[aria-label^="Unit price,"]',e=>e.select());
    await page.type('[aria-label^="Unit price,"]','115');
    await setVat(page,'Unit price VAT basis',false);
    assert.equal(await page.$eval('[aria-label^="Unit price,"]',e=>e.value),'100');
    await setVat(page,'Unit price VAT basis',true);
    assert.equal(await page.$eval('[aria-label^="Unit price,"]',e=>e.value),'115');
    assert.ok(await page.$eval('[aria-label^="Unit price,"]',e=>e.parentElement.textContent.includes('R')));
    assert.ok(await page.$eval('dialog footer', e=>e.innerText.includes('Manage fields') && e.innerText.includes('Continue')));
    assert.ok(await page.$('dialog [aria-label="Condition"]'));
    await page.screenshot({path:path.join(output,'edit-part-basic.png')});
    await click('Continue');
    assert.match(await page.$eval('dialog header',e=>e.textContent),/Step 2 of 2/);
    assert.ok(await page.$('dialog [aria-label="Notes"]'));
    await click('+ Add field');
    await click('Bin / shelf location');
    assert.equal(await page.$eval('dialog button[aria-pressed=true] strong',e=>e.textContent),'Private');
    await click('Add field');
    await page.type('[aria-label="Bin / shelf location"]','Shelf A4');
    await click('Manage fields');
    await page.click('dialog[aria-label="Manage fields"] input[type=checkbox]');
    await page.click('dialog[aria-label="Manage fields"] header button');
    assert.equal(await page.$eval('[aria-label="Bin / shelf location"]',e=>e.value),'Shelf A4');
    for (const name of ['Dimensions','Weight','Material','Warranty','Colour','Size']) {
      await click('+ Add field');
      await page.click('dialog [data-detail="custom"]');
      await page.type('[aria-label="Custom field name"]',name);
      await click('Add field');
    }
    assert.match(await page.$eval('dialog header',e=>e.textContent),/Step 2 of 2/);
    await page.type('[aria-label="Size"]','Large');
    await click('Back');
    assert.equal(await page.$$eval('dialog form input:not([type=checkbox])',inputs=>inputs.length),6);
    await click('Continue');
    assert.equal(await page.$eval('[aria-label="Bin / shelf location"]',e=>e.value),'Shelf A4');
    assert.equal(await page.$eval('[aria-label="Size"]',e=>e.value),'Large');
    await page.screenshot({path:path.join(output,'edit-part.png')});
    await page.setViewport({width:390,height:844});
    assert.ok(await page.$eval('[role=dialog]',e=>e.scrollWidth<=e.clientWidth+1),'Edit controls fit phone width');
    assert.ok(await page.evaluate(()=>{const button=[...document.querySelectorAll('button')].find(b=>b.textContent==='Save changes');const r=button.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;}),'Edit Save changes remains visible on phone');
    await page.screenshot({path:path.join(output,'edit-part-phone.png')});
    await page.setViewport({width:1440,height:1000});
    await click('Back');
    await page.$eval('[role=dialog] input[type=number]',e=>e.select());
    await page.type('[role=dialog] input[type=number]',"8");
    await click('Continue');
    await click("Save changes");
    await page.waitForFunction(()=>document.body.innerText.includes('Part updated successfully.'));
    assert.equal(actions.find(a=>a.action==='edit-part').originalPartNumber,'001-ABC');
    assert.equal(actions.find(a=>a.action==='edit-part').revision,0);
    assert.equal(actions.find(a=>a.action==='edit-part').price,'100.00');
    assert.equal(actions.find(a=>a.action==='edit-part').quantity,'8');
    assert.equal(actions.find(a=>a.action==='edit-part').details.location,'Shelf A4');
    assert.equal(actions.find(a=>a.action==='edit-part').extraFields[0].private,true);
    await page.waitForFunction(()=>[...document.querySelectorAll('tbody td')].some(e=>e.textContent.trim()==='8'));
    await page.goto('https://example.test/parts/44444444-4444-4444-8444-444444444444');
    await page.waitForSelector('tbody tr');
    assert.equal(await page.$$eval('button',els=>els.filter(e=>e.textContent.trim()==='Edit').length),0);
    await page.click('tbody button[aria-label^="Open "]');
    await page.waitForSelector("[role=dialog]");
    assert.equal(
      await page.$eval('a[href^="tel:"]', (e) => e.getAttribute("href")),
      "tel:0821234567",
    );
    assert.equal(await page.$eval('[role=dialog] h2',e=>e.textContent),'Parts enquiry');
    assert.equal(await page.$('[class*=enquiryHeader] svg'),null,'Enquiry heading has no decorative icon');
    await page.addStyleTag({content: `@font-face{font-family:PartsPreview;src:url(data:font/woff;base64,${fs.readFileSync(path.join(root,'public/fonts/montserrat-latin.woff')).toString('base64')})} :root{--font-body:PartsPreview;--font-heading:PartsPreview}`});
    await page.evaluate(()=>document.fonts.ready);
    await page.setViewport({width:1440,height:700});
    await page.evaluate(() => document.documentElement.style.setProperty('--website-visible-height', '600px'));
    assert.ok(await page.$eval('[class*="enquiryBody"]', e => e.scrollHeight <= e.clientHeight + 1), 'Single-part contact body has no nested scrollbar at a scaled desktop height');
    assert.ok(await page.$eval('[role=dialog]', e => e.scrollHeight <= e.clientHeight + 1), 'Entire enquiry fits a 600px effective viewport without clipping or scrolling');
    assert.ok(await page.$$eval('[class*=enquiryContact] small', els=>els.every(e=>e.closest('[class*=enquiryContact]').scrollWidth<=e.closest('[class*=enquiryContact]').clientWidth+1 && e.scrollWidth<=e.clientWidth+1 && e.getBoundingClientRect().height<=parseFloat(getComputedStyle(e).lineHeight)+1)), 'Contact details stay on one complete line in the actual site font');
    assert.ok(await page.evaluate(()=>{
      const request=document.querySelector('[class*=enquiryRequestCard]').getBoundingClientRect();
      const contacts=document.querySelector('[class*=enquiryContactGrid]').getBoundingClientRect();
      return Math.abs(request.top-contacts.top)<=1;
    }), 'Request card and contact choices start on the same baseline');
    await page.screenshot({path:path.join(output,'enquiry-desktop.png')});
    await page.evaluate(() => document.documentElement.style.removeProperty('--website-visible-height'));
    await page.setViewport({width:390,height:844});
    await page.screenshot({path:path.join(output,'enquiry-phone.png')});
    assert.ok(await page.$eval('[role=dialog]',e=>e.scrollWidth<=e.clientWidth+1),'Enquiry modal fits phone width');
    assert.ok(await page.$eval('[aria-label="Requested quantity for 001-ABC"]',e=>e.getBoundingClientRect().width<=110),'Quantity field stays compact');
    await page.setViewport({width:1440,height:1000});

    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector("[role=dialog]"));
    await page.goto('https://example.test/parts/11111111-1111-4111-8111-111111111111');
    await page.waitForSelector('tbody tr');
    await click("Add or manage parts");
    // Match the normal website: a 1440px canvas with the portal inside the same zoom.
    await page.setViewport({width: 740, height: 285});
    await page.evaluate(() => {
      const canvas = document.createElement("div");
      const scale = innerWidth / 1440;
      canvas.dataset.websiteCanvas = "";
      canvas.id = "parts-test-canvas";
      canvas.style.width = "1440px";
      canvas.style.zoom = String(scale);
      canvas.style.setProperty("--website-design-vw", "14.4px");
      canvas.style.setProperty("--website-visible-height", `${innerHeight / scale}px`);
      document.body.append(canvas);
      canvas.append(document.getElementById("app"), document.getElementById("aim4price-website-overlays"));
    });
    const chooser = '[role="dialog"][aria-label="Add or manage parts"]';
    assert.ok(await page.$eval(chooser, dialog => {
      const bounds = dialog.getBoundingClientRect();
      const edit = [...dialog.querySelectorAll("button")].find(button => button.innerText.includes("Manage parts"));
      return bounds.height > 180 && bounds.top >= 0 && bounds.bottom <= innerHeight + 1
        && edit.getBoundingClientRect().bottom <= bounds.bottom;
    }), "Canonical landscape chooser fits the viewport and shows both choices");
    await page.screenshot({path:path.join(output, "entry-chooser-landscape.png")});
    await page.setViewport({width: 740, height: 165});
    await page.$eval("#parts-test-canvas", canvas =>
      canvas.style.setProperty("--website-visible-height", `${innerHeight / (innerWidth / 1440)}px`));
    assert.ok(await page.$eval(chooser, dialog => {
      if (getComputedStyle(dialog).overflowY !== "auto" || dialog.scrollHeight <= dialog.clientHeight) return false;
      dialog.scrollTop = dialog.scrollHeight;
      const edit = [...dialog.querySelectorAll("button")].find(button => button.innerText.includes("Manage parts"));
      return dialog.scrollTop > 0 && edit.getBoundingClientRect().bottom <= dialog.getBoundingClientRect().bottom;
    }), "The chooser scrolls to its last action on a very short screen");
    await page.$eval("#parts-test-canvas", canvas => canvas.replaceWith(...canvas.childNodes));
    await page.setViewport({width: 1440, height: 1000});
    await click("Add parts");
    await page.hover('[data-tone="green"]');
    await page.$eval('[data-tone="green"]',e=>e.focus());
    await page.screenshot({path:path.join(output,'entry-choices-desktop.png')});
    assert.equal(await page.evaluate(() => document.body.innerText.includes('See an example')), false);

    await page.setViewport({width:390,height:844});
    await page.screenshot({path:path.join(output,'entry-choices-phone.png')});
    await page.setViewport({width:1440,height:1000});
    await click("Import file");
    await page.waitForSelector("input[type=file]");
    const file = path.join(output, "fixture.csv");
    fs.writeFileSync(file,"Part number,Quantity,Price\n001-ABC,2,850\n002-XYZ,1,100");
    await (await page.$("input[type=file]")).uploadFile(file);
    await page.waitForSelector('[aria-label="Use column B as"]');
    await page.waitForSelector('[role=progressbar][aria-valuetext="Step 2 of 3"]');
    await click('Review parts');
    await page.waitForSelector('[role=progressbar][aria-valuetext="Step 3 of 3"]');
    await page.waitForSelector('[aria-label="Part number 1"]');
    await page.waitForSelector('[aria-label="add stock for 001-ABC"]');
    await page.click('[aria-label="add stock for 001-ABC"]');
    assert.ok(await page.evaluate(qty=>document.body.innerText.includes('After import · '+(qty+2)+' units'),row.quantity));
    await page.$eval('[aria-label="Upload part photo 1"]', async input=>{
      const canvas=document.createElement('canvas');canvas.width=10;canvas.height=10;
      const blob=await new Promise(resolve=>canvas.toBlob(resolve));
      const data=new DataTransfer();data.items.add(new File([blob],'test.png',{type:'image/png'}));
      input.nextElementSibling.dispatchEvent(new DragEvent('drop',{dataTransfer:data,bubbles:true,cancelable:true}));
    });
    await page.waitForSelector('[aria-label="Remove photo 1"]');
    await click("Check import");
    await page.waitForFunction(() => document.body.innerText.includes("Ready to import"));
    await page.screenshot({ path: path.join(output, "upload-review.png") });
    await click("Import 2 parts");
    await page.waitForFunction(() => document.body.innerText.includes("Parts list updated successfully."));
    assert.equal(actions.find((a) => a.action === "import").revision, 1);
    assert.ok(actions.find(a=>a.action==='import').photos[0].image.startsWith('data:image/jpeg;base64,'));
    assert.deepEqual(actions.find(a=>a.action==='import').stockChoices,[{code:'001-ABC',action:'add'}]);
    await click("Add or manage parts"); await click("Add parts");
    await click("Add one part");
    await page.waitForSelector('[aria-label="Part number 1"]');
    await page.setViewport({width:1440,height:720});
    const single = '[role=dialog][aria-label="Add part"]';
    await page.waitForSelector(single);
    assert.ok(await page.$eval(single, el=>el.textContent.includes('Step 1 of 2')));
    assert.ok(await page.$eval('[class*=partEditorBody]', body=>body.scrollHeight <= body.clientHeight + 1), 'Core fields fit without vertical scrolling');
    assert.equal(await page.$('[aria-label="Notes"]'),null);
    assert.ok(await page.$('[aria-label="Part number 1"][required][data-register-pulse]'));
    await page.screenshot({path:path.join(output,'manual-core-fields.png')});
    await click("Continue");
    assert.ok(await page.$('[aria-label="Part number 1"]'));
    await page.type('[aria-label="Part number 1"]','000123');
    assert.ok(await page.$('[aria-label="Quantity 1"][data-register-pulse]'));
    await page.type('[aria-label="Quantity 1"]','1');
    await page.type('[aria-label="Condition"]','New');
    await click("Continue");
    await page.type('[aria-label="Notes"]','Check fit');
    await click('+ Add field');
    const detailChoices=await page.$$eval('dialog[open] [data-detail]',cards=>cards.map(card=>({id:card.dataset.detail,text:card.querySelector('small').textContent,oneLine:card.querySelector('small').getBoundingClientRect().height<=parseFloat(getComputedStyle(card.querySelector('small')).lineHeight)+1})));
    assert.equal(detailChoices.length,7,'Every picker keeps all seven choices visible');
    assert.ok(detailChoices.every(c=>c.oneLine),'Card descriptions stay on one line');
    assert.ok(detailChoices.some(c=>c.id==='custom'));
    assert.ok(detailChoices.some(c=>c.text==='Compatible asset models'));
    await page.screenshot({path:path.join(output,'detail-picker-choices.png')});
    await page.click('[aria-label="Close add field"]');
    await page.setViewport({width:1440,height:1000});
    await click('Back');
    await page.type('[aria-label="Brand 1"]', 'Landini');
    await page.type('[aria-label="Description 1"]', 'Dowel');
    assert.equal(await page.$eval('[aria-label="Condition"]',e=>e.value),'New');
    await page.type('[aria-label="Unit price 1"]','100');
    await setVat(page,'Unit price VAT basis',true);
    assert.equal(await page.$eval('[aria-label="Unit price 1"]',e=>e.value),'115');
    await setVat(page,'Unit price VAT basis',false);
    assert.equal(await page.$eval('[aria-label="Unit price 1"]',e=>e.value),'100');
    async function toggleBrand(){
      await click('Manage fields');
      await page.$eval('dialog[aria-label="Manage fields"]',dialog=>[...dialog.querySelectorAll('label')].find(l=>l.textContent==='Brand').querySelector('input').click());
      await click('Apply');
    }
    await toggleBrand();
    assert.equal(await page.$('[aria-label="Brand 1"]'),null);
    await toggleBrand();
    assert.equal(await page.$eval('[aria-label="Brand 1"]',e=>e.value),'Landini');
    await click('Continue');
    assert.equal(await page.$eval('[aria-label="Notes"]',e=>e.value),'Check fit');
    await click('Manage fields');
    await click('+ Add field');
    assert.equal(await page.$$eval('dialog[open]',dialogs=>dialogs.length),1);
    await click('Compatible models'); await click('Add field');
    await click('Apply');
    await page.type('[aria-label="Compatible models"]','Landini 100');
    await page.screenshot({path:path.join(output,'manual-editor.png')});
    await click("Continue");
    assert.ok(!await page.evaluate(()=>document.body.innerText.includes('Blank prices show as')));
    assert.ok(!await page.evaluate(()=>document.body.innerText.includes('Price VAT basis')));
    await page.setViewport({width:1440,height:720});
    assert.ok(await page.$eval('[class*=stageBody]',e=>e.scrollHeight<=e.clientHeight+1),'Contact step fits without scrolling');
    await page.waitForFunction(()=>!document.querySelector('[role=dialog] [role=status] i'));
    await page.screenshot({path:path.join(output,'manual-contact.png')});
    await page.setViewport({width:1440,height:1000});
    await click("Review part");
    await page.waitForSelector('[aria-label="Entry summary"]');
    assert.ok(await page.$eval('[aria-label="Entry summary"]',e=>['000123','Landini 100','Check fit','Dowel'].every(t=>e.innerText.includes(t))));
    await page.screenshot({path:path.join(output,'manual-review.png')});
    await click("Save & add another");
    await page.waitForSelector('[aria-label="Part number 1"]');
    const added=actions.filter(a=>a.action==='import').at(-1);
    assert.deepEqual(added.extraFields.map(f=>f.id),['condition','notes','compatibility']);
    assert.equal(parser.parsePartsSnapshot(added.csv,added.columns,added.options)[0].details.compatibility,'Landini 100');
    await page.waitForSelector('[aria-label="Part number 1"]');
    assert.equal(await page.$eval('[aria-label="Part number 1"]',e=>e.value),'');
    assert.equal(await page.$$eval('[aria-invalid=true]',els=>els.length),0);
    await page.type('[aria-label="Part number 1"]','000123');
    await page.type('[aria-label="Quantity 1"]','2');
    await click('Continue');await click('Continue');await click('Review part');await click('Save part');
    await page.waitForFunction(() => !document.querySelector('[role=dialog]'));
    assert.equal(actions.filter(a => a.action === 'import').at(-1).mode, 'add');
    assert.equal(parser.parsePartsSnapshot(actions.filter(a => a.action === 'import').at(-1).csv, {partNumber:0,description:1,quantity:2,price:3,brand:4}, {hasHeader:false})[0].partNumber, '000123');
    await click("Add or manage parts"); await click("Manage parts"); longPickerFixture = true; await click("Manage a specific part");
    await page.waitForSelector('[aria-label="Search parts to edit"]');
    longPickerFixture = false;
    assert.equal(await page.$$eval('[aria-label="Parts to edit"] button', buttons => buttons.length), 42);
    assert.ok(await page.$eval('[aria-label="Parts to edit"]', list => list.scrollHeight > list.clientHeight));
    assert.ok(await page.$eval('[aria-label="Choose a part"]', dialog => !/Page 1 of|Previous|Next/.test(dialog.textContent)));
    const picker = '[aria-label="Choose a part"]';
    assert.deepEqual(await page.$$eval(picker+' th', cells => cells.map(c => c.textContent)),
      ['Part number', 'Description', 'Brand', 'Quantity', '']);
    assert.equal(await page.$eval(picker, dialog => [...dialog.querySelectorAll('button')].some(b => /^(Clear|Cancel)$/.test(b.textContent))), false);
    assert.ok(await page.$eval(picker+' [role="region"]', list =>
      getComputedStyle(list.querySelector('th')).position === 'sticky' && list.scrollWidth <= list.clientWidth + 1));
    await page.screenshot({path:path.join(output,'choose-part-refined.png')});
    const pickerViewport = page.viewport();
    await page.setViewport({width:390,height:844});
    assert.ok(await page.$eval(picker, dialog => dialog.scrollWidth <= dialog.clientWidth + 1));
    await page.screenshot({path:path.join(output,'choose-part-phone.png')});
    await page.setViewport(pickerViewport);
    await page.type('[aria-label="Search parts to edit"]', '001-ABC');
    await page.waitForFunction(() => document.querySelectorAll('[aria-label="Parts to edit"] tbody tr').length === 1);
    await page.click('[aria-label="Parts to edit"] tbody td:nth-child(2)');
    await page.waitForSelector('[aria-label="Edit part"]');
    await click("Back");
    assert.equal(await page.$eval('[aria-label="Search parts to edit"]', e=>e.value), '001-ABC');
    await click("Back");
    longPickerFixture = true;
    await click("Manage multiple parts");
    await page.waitForSelector('[aria-label="Part number 1"]');
    assert.equal(await page.$eval('[aria-label="Part number 1"]', e=>e.value), '001-ABC');
    longPickerFixture = false;
    // Sheet tools only update the draft; columns, bulk scope, row actions and undo round-trip.
    const importsBeforeTools = actions.filter(a => a.action === "import").length;
    await click('Columns');
    await page.waitForSelector('dialog[open][aria-label="Manage columns"]');
    await page.evaluate(() => [...document.querySelectorAll('dialog label')].find(e => e.querySelector('strong')?.textContent === 'Brand').querySelector('input').click());
    await click("Apply");
    assert.equal(await page.$eval('[aria-label="Brand 1"]', e => e.getClientRects().length), 0);
    await click('Columns');
    await page.evaluate(() => [...document.querySelectorAll('dialog label')].find(e => e.querySelector('strong')?.textContent === 'Brand').querySelector('input').click());
    await click("Apply");
    await page.click('[aria-label="Select row 1"]');
    async function assertInlineActions() {
      assert.ok(await page.$eval('[data-columns-body] [aria-expanded=true]',trigger=>{
        const row=trigger.closest('[class*="manageColumnRow"]');
        const bounds=row.getBoundingClientRect();
        const buttons=[...row.querySelectorAll('[role=group] button')];
        const label=row.querySelector('label').getBoundingClientRect();
        return buttons.length===2 && buttons.every(b=>{
          const r=b.getBoundingClientRect();
          return b.querySelector('svg') && b.title && r.width>=40 && r.left>=label.right &&
            r.right<=bounds.right+1 && r.top>=bounds.top-1 && r.bottom<=bounds.bottom+1;
        });
      }),'Both icon buttons fit beside the column label');
    }
    // Optional core columns can be removed without shifting the CSV schema; Undo restores them.
    for (const label of ['Description','Unit price','Brand']) {
      const before = await page.$eval(`[aria-label="${label} 1"]`,e=>e.value);
      await click('Columns');
      assert.equal(await page.$('[aria-label="Delete Part number column"]'),null);
      assert.equal(await page.$('[aria-label="Delete Quantity column"]'),null);
      assert.equal(await page.$('[aria-label="Options for Part number"]'),null);
      assert.equal(await page.$('[aria-label="Options for Quantity"]'),null);
      const options = `[aria-label="Options for ${label}"]`;
      await page.click(options);
      await assertInlineActions();
      if(label==='Unit price') await page.screenshot({path:path.join(output,'inline-actions.png')});
      await page.keyboard.press('Escape');
      assert.equal(await page.$eval(options,b=>b.getAttribute('aria-expanded')),'false');
      await page.click(options);
      await page.click(`[aria-label="Delete ${label} column"]`);
      await click('Delete column from sheet');
      assert.equal(await page.$eval(`[aria-label="${label} 1"]`,e=>e.getClientRects().length),0);
      assert.equal(await page.$eval(`[aria-label="${label} 1"]`,e=>e.value),'');
      assert.equal(await page.$eval('[aria-label="Part number 1"]',e=>e.value),'001-ABC');
      await click('Undo');
      assert.equal(await page.$eval(`[aria-label="${label} 1"]`,e=>e.value),before);
      assert.ok(await page.$eval(`[aria-label="${label} 1"]`,e=>e.getClientRects().length));
    }
    await page.click('[aria-label="Select row 1"]');
    const originalBrand = await page.$eval('[aria-label="Brand 1"]', e => e.value);
    await click("Bulk edit");
    await page.waitForSelector('dialog[open][aria-label="Bulk edit parts"]');
    await page.setViewport({width:1440,height:720});

    const chooseField = i => page.click('dialog button[data-field="'+i+'"]');
    const mode = op => page.click('dialog input[type=radio][value="'+op+'"]');
    const fits = async()=>assert.ok(await page.$eval('dialog[open]',e=>
      e.scrollWidth<=e.clientWidth+1 && e.querySelector('footer').getBoundingClientRect().bottom<=innerHeight &&
      e.querySelector('section').scrollWidth<=e.querySelector('section').clientWidth+1));
    assert.deepEqual(await page.$$eval('dialog [data-field]',els=>els.map(e=>e.textContent)),
      ['Part number','Description','Brand','Quantity','Unit price','Condition','Notes']);
    assert.equal(await page.$('dialog [data-field] svg'),null);
    await fits();
    await page.setViewport({width:390,height:844});
    await fits();
    await page.screenshot({path:path.join(output,'bulk-fields-phone.png')});
    await page.setViewport({width:1440,height:720});
    await chooseField(4);
    assert.ok(await page.$('dialog input[value=fill]:checked'));
    await mode('replace');
    await page.type('dialog [data-value]','Test brand');
    await click('Back');await chooseField(6);
    assert.equal(await page.$eval('dialog [data-value]',e=>e.value),'');
    await page.type('dialog [data-value]','Keep this note');
    await click('Back');await chooseField(4);
    assert.equal(await page.$eval('dialog [data-value]',e=>e.value),'Test brand');
    assert.ok(await page.$('dialog input[value=replace]:checked'));
    await click('Back');await chooseField(6);
    assert.equal(await page.$eval('dialog [data-value]',e=>e.value),'Keep this note');
    assert.ok(await page.$('dialog input[value=fill]:checked'));
    await click('Back');await chooseField(4);
    assert.equal(await page.$eval('dialog footer',el=>el.textContent.includes('Apply changes')),false);
    await click('Review changes');
    assert.deepEqual(await page.$$eval('dialog table thead th',els=>els.map(e=>e.textContent)),['Part number','Current value','New value']);
    await page.screenshot({path:path.join(output,'sheet-bulk-preview.png')});
    await page.setViewport({width:390,height:844});
    assert.ok(await page.$eval('dialog[open]', e => e.getBoundingClientRect().right <= innerWidth && e.getBoundingClientRect().left >= 0));
    await page.screenshot({path:path.join(output,'sheet-bulk-phone.png')});
    await page.setViewport({width:1440,height:1000});
    await click('Apply changes');
    assert.equal(await page.$eval('[aria-label="Brand 2"]', e => e.value), originalBrand);
    assert.equal(await page.$eval('[aria-label="Brand 1"]', e => e.value), 'Test brand');
    await click("Undo");
    assert.equal(await page.$eval('[aria-label="Brand 1"]', e => e.value), originalBrand);

    await click('Bulk edit');await chooseField(4);await mode('replace');
    await page.type('dialog [data-value]','Replacement brand');
    await fits();
    await click('Review changes');
    assert.equal(await page.$$eval('dialog table tbody tr',els=>els.length),3);
    await page.screenshot({path:path.join(output,'bulk-review-all-parts.png')});
    await click('Next');
    assert.equal(await page.$eval('dialog table tbody th',e=>e.textContent),'TEST-2');
    await click('Previous');
    assert.equal(await page.$eval('dialog table tbody th',e=>e.textContent),'001-ABC');
    const bulkDark=await page.addStyleTag({content:':root{--app-text:#e1eee6;--app-text-muted:#b4c8bc;--app-surface:#15251d;--app-surface-soft:#1d3025;--app-success-soft:#234535;--app-primary:#74cba2;--app-border:#42644f}'});
    await page.screenshot({path:path.join(output,'bulk-review-dark.png')});
    await bulkDark.evaluate(el=>el.remove());
    await click('Back');
    await click('Back');await click('Cancel');
    assert.equal(await page.$eval('[aria-label="Brand 1"]',e=>e.value),originalBrand,'Cancelling review leaves the sheet unchanged');
    await page.setViewport({width:1440,height:1000});
    await page.click('[aria-label="Select row 1"]');
    await click("Bulk edit");

    await chooseField(2);await mode('replace');
    await page.type('dialog [data-value]', '-1');
    assert.ok(await page.$('dialog [role=alert]'));
    assert.ok(await page.$('dialog footer button:disabled'));
    await page.click('[aria-label="Close sheet tool"]');
    await click('Bulk edit');await chooseField(3);await mode('upPercent');
    await page.type('dialog [data-value]', '10');
    await click('Review changes');
    assert.ok(await page.$('dialog [aria-label="Stock preview"]'));
    await page.screenshot({path:path.join(output,'stock-impact.png')});
    const readPrice = () => page.$eval('[aria-label="Unit price 1"]', e=>Number(e.value.replace(/[^0-9,.]/g,'').replace(',','.')));
    const oldPrice = await readPrice();
    await click('Apply changes');
    assert.equal(await readPrice(),Number((oldPrice*1.1).toFixed(2)));
    await click('Undo');
    assert.equal(await readPrice(),oldPrice);
    await page.click('[aria-label="Select row 1"]');
    await openNumberTools();
    await page.type('dialog input[placeholder="e.g. 01."]', '001-');
    await click('Review changes');
    assert.ok(await page.$eval('dialog', e => e.textContent.includes('001-ABC') && e.textContent.includes('ABC')));
    await click('Apply changes');
    assert.equal(await page.$eval('[aria-label="Part number 1"]', e => e.value), 'ABC');
    await click("Undo");
    const readSheetNumbers=()=>page.$$eval('[aria-label="Parts spreadsheet"] input[aria-label^="Part number "]',inputs=>inputs.map(input=>input.value));
    const numbersBeforeAffixes=await readSheetNumbers();
    async function openNumberTools() {await click('Bulk edit');await chooseField(0);}
    await page.click('[aria-label="Select row 1"]');
    await openNumberTools();await page.click('dialog input[type=radio][value="add"]');
    await page.type('dialog [aria-label="Add prefix"]','LAN-');await page.type('dialog [aria-label="Add suffix"]','-A');
    await page.click('dialog input[type=radio][value="remove"]');
    assert.equal(await page.$eval('[aria-label="Remove prefix"]',e=>e.value),'','Add and remove keep separate drafts');
    await page.type('[aria-label="Remove prefix"]','001-');
    await page.click('dialog input[type=radio][value="add"]');
    assert.equal(await page.$eval('[aria-label="Add prefix"]',e=>e.value),'LAN-');
    await click('Back');await chooseField(4);
    await click('Back');await chooseField(0);
    assert.equal(await page.$eval('[aria-label="Add suffix"]',e=>e.value),'-A','Switching fields preserves the part number draft');
    await page.setViewport({width:1440,height:720});
    await fits();
    await page.screenshot({path:path.join(output,'bulk-add-affixes.png')});
    await page.setViewport({width:390,height:844});
    assert.ok(await page.$eval('dialog[open]',e=>e.scrollWidth<=e.clientWidth+1 && e.querySelector('footer').getBoundingClientRect().bottom<=innerHeight),'Affix controls fit the phone and keep actions visible');
    await page.screenshot({path:path.join(output,'bulk-add-affixes-phone.png')});
    await page.setViewport({width:1440,height:1000});
    await click('Review changes');
    assert.equal(await page.$eval('dialog tbody td:last-child',e=>e.textContent),'LAN-001-ABC-A');
    await click('Back');
    await click('Back');await chooseField(0);assert.equal(await page.$eval('[aria-label="Add prefix"]',e=>e.value),'LAN-');
    await click('Back');
    await click('Cancel');assert.deepEqual(await readSheetNumbers(),numbersBeforeAffixes,'Cancel keeps every identifier unchanged');
    await openNumberTools();await page.click('dialog input[type=radio][value="add"]');
    await page.type('[aria-label="Add prefix"]','LAN-');await page.type('[aria-label="Add suffix"]','-A');
    await click('Review changes');
    await click('Apply changes');
    assert.deepEqual(await readSheetNumbers(),numbersBeforeAffixes.map((number,i)=>i ? number : `LAN-${number}-A`),'Only the selected part receives both affixes');
    await click('Undo');assert.deepEqual(await readSheetNumbers(),numbersBeforeAffixes);
    await openNumberTools();await page.click('dialog input[type=radio][value="add"]');
    await page.type('[aria-label="Add suffix"]','.1');await click('Review changes');await click('Apply changes');
    assert.deepEqual(await readSheetNumbers(),numbersBeforeAffixes.map(number=>`${number}.1`),'All-parts scope adds the suffix to every identifier');
    await openNumberTools();await page.type('[aria-label="Remove suffix"]','.1');
    await click('Review changes');
    assert.equal(await page.$eval('dialog tbody td:last-child',e=>e.textContent),'001-ABC','Suffix removal previews the original identifier');
    await click('Back');
    await click('Back');
    await click('Cancel');await click('Undo');assert.deepEqual(await readSheetNumbers(),numbersBeforeAffixes);
    const rowPosition = () => page.$eval('[aria-label="Part number 1"]', input => input.getBoundingClientRect().left);
    const beforeActions = await rowPosition();
    await page.click('[aria-label="Actions for row 1"]');
    assert.equal(await rowPosition(), beforeActions);
    for (const label of ['Edit part in row 1', 'Delete row 1']) {
      assert.ok(await page.$eval(`[aria-label="${label}"]`, button => {
        const rect = button.getBoundingClientRect(), cell = button.closest('td').getBoundingClientRect();
        return rect.width >= 36 && rect.height >= 36 && rect.left >= cell.left && rect.right <= cell.right;
      }));
    }
    await page.screenshot({path:path.join(output,"part-action-choices.png")});
    await page.keyboard.press('Escape');
    await page.waitForSelector('[aria-label="Actions for row 1"]:focus', {timeout:3000});
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Actions for row 1');
    await page.click('[aria-label="Actions for row 1"]');
    await page.click('[aria-label="Description 1"]');
    assert.equal(await page.$('[aria-label="Delete row 1"]'), null);
    await page.click('[aria-label="Actions for row 1"]');
    const sheetPriceBefore = await page.$eval('[aria-label="Unit price 1"]',e=>e.value);
    await page.click('[aria-label="Edit part in row 1"]');
    await page.type('dialog[aria-label="Edit part"] [aria-label="Description"]', ' changed');
    assert.ok(await page.$('dialog[aria-label="Edit part"] [aria-label="Unit price VAT basis"]'));
    await page.screenshot({path:path.join(output,'sheet-shared-edit-part.png')});
    await click('Continue');
    await click("Save changes");
    assert.ok((await page.$eval('[aria-label="Description 1"]', e => e.value)).endsWith(' changed'));
    assert.equal(await page.$eval('[aria-label="Unit price 1"]',e=>e.value), sheetPriceBefore, 'Shared editor preserves the sheet price');
    await click("Undo");
    const countBeforeDelete = await page.$$eval('[aria-label="Parts spreadsheet"] tbody tr', els => els.length);
    await page.click('[aria-label="Actions for row 1"]');
    await page.click('[aria-label="Delete row 1"]');
    assert.equal(await page.$$eval('[aria-label="Parts spreadsheet"] tbody tr', els => els.length), countBeforeDelete - 1);
    await click("Undo");
    await click("+ Add row");
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), `Part number ${countBeforeDelete + 1}`);
    await click("Undo");
    assert.equal(actions.filter(a => a.action === "import").length, importsBeforeTools);
    assert.ok(await page.$eval('[aria-label="Actions for row 1"]',button=>{
      const rect=button.getBoundingClientRect();const cell=button.closest('td').getBoundingClientRect();
      return rect.width>=36 && rect.height>=36 && rect.left>=cell.left && rect.right<=cell.right;
    }));
    await page.screenshot({path:path.join(output,'sheet-tools.png')});
    await click("Review changes");
    await click("Save changes (1 removed)");
    await page.waitForFunction(() => !document.querySelector('[role=dialog]'));
    assert.equal(actions.filter(a=>a.action==="import").at(-1).baseRevision,0);
    // Literal column paste preserves all rows and part identifiers.
    async function paste(selector,text) {
      await page.$eval(selector,(input,text)=>{const clipboardData=new DataTransfer();clipboardData.setData('text/plain',text);input.dispatchEvent(new ClipboardEvent('paste',{clipboardData,bubbles:true,cancelable:true}));},text);
    }
    await click("Add or manage parts"); await click("Add parts");
    await click("Add in a sheet");
    await click('Columns'); await click('Add column');
    assert.deepEqual(await page.$$eval('dialog[open] [data-detail]',cards=>cards.map(c=>c.dataset.detail)),detailChoices.map(c=>c.id),'Sheet and individual detail pickers have the same seven cards');
    await page.screenshot({path:path.join(output,'add-column-grid.png')});
    await click('Custom column');
    assert.ok(await page.$eval('dialog fieldset',group=>{
      const offsets=[...group.querySelectorAll('button')].map(b=>b.querySelector('svg').getBoundingClientRect().left-b.getBoundingClientRect().left);
      return offsets.length===2 && Math.abs(offsets[0]-offsets[1])<2;
    }),'Private and shared icons have the same inset');
    await page.type('[aria-label="Custom column name"]','Dimensions');
    await page.screenshot({path:path.join(output,'add-part-column.png')});
    await page.setViewport({width:1366,height:650});
    assert.ok(await page.$eval('dialog[open]', e=>{const r=e.getBoundingClientRect(), f=e.querySelector('footer').getBoundingClientRect();return r.top>=0 && r.bottom<=innerHeight && f.bottom<=innerHeight;}),'Detail picker and footer fit a short laptop viewport');
    await page.screenshot({path:path.join(output,'detail-picker-short.png')});
    await page.setViewport({width:390,height:650});
    assert.ok(await page.$eval('dialog[open]', e=>{const r=e.getBoundingClientRect(), f=e.querySelector('footer').getBoundingClientRect();return r.left>=0 && r.right<=innerWidth && r.top>=0 && f.bottom<=innerHeight;}),'Detail picker fits a phone');
    await page.setViewport({width:1440,height:1000});

    await click('Shared');
    assert.equal(await page.$eval('dialog button[aria-pressed=true] strong',e=>e.textContent),'Shared');
    await click('Add column');
    assert.ok(await page.$('dialog[aria-label="Manage columns"] input[aria-label="Dimensions"]:checked'));
    await click('Apply');
    assert.ok(await page.$eval('[aria-label="Dimensions 1"]',input=>{
      const cell=input.getBoundingClientRect(),sheet=input.closest('[aria-label="Parts spreadsheet"]').getBoundingClientRect();
      return cell.left>=sheet.left && cell.right<=sheet.right+1;
    }),'New column is visible immediately before review');
    await page.type('[aria-label="Dimensions 1"]','001 x 020');
    await click('+ Add row');
    await page.$eval('[aria-label="Scroll sheet columns"]', bar=>{bar.scrollLeft=bar.scrollWidth;bar.dispatchEvent(new Event('scroll'));});
    assert.ok(await page.$eval('[aria-label="Parts spreadsheet"]',sheet=>{
      const rows=[...sheet.querySelectorAll('tr')];
      return rows[0].scrollLeft>0 && rows.every(row=>Math.abs(row.scrollLeft-rows[0].scrollLeft)<=1);
    }),'Footer scrollbar pans every row and header together');
    assert.ok(await page.$$eval('[aria-label="Parts spreadsheet"] tbody tr',rows=>rows.every(row=>getComputedStyle(row).scrollbarWidth==='none')),'No row has an embedded scrollbar');
    assert.equal(await page.$eval('[aria-label="Scroll sheet columns"]',e=>getComputedStyle(e,'::-webkit-scrollbar').height),'10px');
    assert.equal(await page.$eval('[aria-label="Parts spreadsheet"]',e=>getComputedStyle(e.closest('[class*="stageBody"]'),'::-webkit-scrollbar').width),'10px');
    const barTop=await page.$eval('[aria-label="Scroll sheet columns"]',e=>e.getBoundingClientRect().top);
    await page.$eval('[aria-label="Parts spreadsheet"]',sheet=>{sheet.parentElement.scrollTop=sheet.parentElement.scrollHeight;});
    assert.equal(await page.$eval('[aria-label="Scroll sheet columns"]',e=>e.getBoundingClientRect().top),barTop,'Horizontal bar stays fixed while rows scroll vertically');
    assert.ok(await page.$eval('[aria-label="Parts spreadsheet"]',sheet=>{
      const heading=sheet.querySelector('thead [data-column="0"]').getBoundingClientRect();
      const first=sheet.querySelector('tbody [data-column="0"]').getBoundingClientRect();
      const labels=[...sheet.querySelectorAll('thead th:not([hidden]) strong')].map(el=>el.getBoundingClientRect().top);
      return Math.abs(heading.left-first.left)<2 && heading.top>=sheet.parentElement.getBoundingClientRect().top-1
        && Math.max(...labels)-Math.min(...labels)<2;
    }),'Pinned part number stays aligned and column labels share a baseline');
    await page.screenshot({path:path.join(output,'fixed-sheet-scroll.png')});
    await page.click('[aria-label="Actions for row 2"]'); await page.click('[aria-label="Delete row 2"]');

    await click('Columns');
    await page.click('[aria-label="Options for Dimensions"]');
    await page.click('[aria-label="Clear Dimensions values"]');
    await click('Clear values in sheet');
    assert.equal(await page.$eval('[aria-label="Dimensions 1"]',e=>e.value),'');
    await click('Undo');
    assert.equal(await page.$eval('[aria-label="Dimensions 1"]',e=>e.value),'001 x 020');
    await click('Columns');
    await page.setViewport({width:1440,height:720});
    assert.ok(await page.$eval('[data-column-grid]',e=>e.scrollHeight<=e.clientHeight+1),'Column cards fit at laptop height');
    assert.equal(await page.$$eval('[class*="manageColumnRow"]',e=>e.length),6);
    assert.equal(await page.$$eval('[data-columns-body] [aria-expanded]',els=>els.length),4);
    assert.equal(await page.$('[aria-label="Clear Dimensions values"]'),null);
    await page.screenshot({path:path.join(output,'manage-columns.png')});
    assert.ok(await page.$eval('[data-column-grid]',grid=>{
      const dialog=grid.closest('dialog');
      const footer=dialog.querySelector('footer');
      const add=dialog.querySelector('[aria-label="Add column"]');
      const row=grid.querySelector('label').parentElement;
      const copies=Array.from({length:11},()=>row.cloneNode(true));
      grid.lastElementChild.append(...copies);
      const top=add.getBoundingClientRect().top, bottom=footer.getBoundingClientRect().bottom;
      grid.scrollTop=grid.scrollHeight;
      const fits=grid.scrollTop>0 && grid.scrollWidth<=grid.clientWidth+1 &&
        top===add.getBoundingClientRect().top && bottom===footer.getBoundingClientRect().bottom;
      copies.forEach(node=>node.remove());
      return fits;
    }),'Extra columns scroll vertically while controls stay in place');
    await page.setViewport({width:390,height:844});
    await page.click('[aria-label="Options for Dimensions"]');
    await fits();
    await assertInlineActions();
    await page.screenshot({path:path.join(output,'column-menu-phone.png')});
    await page.keyboard.press('Escape');
    await page.setViewport({width:1440,height:720});
    await page.click('[aria-label="Options for Dimensions"]');
    await page.click('[aria-label="Delete Dimensions column"]');
    await page.screenshot({path:path.join(output,'delete-column-confirmation.png')});
    await click('Back');
    assert.equal(await page.$eval('[aria-label="Dimensions 1"]',e=>e.value),'001 x 020','Back preserves column values');
    await page.click('[aria-label="Options for Dimensions"]');
    await page.click('[aria-label="Delete Dimensions column"]');
    await click('Delete column from sheet');
    await page.setViewport({width:1440,height:1000});
    assert.equal(await page.$('[aria-label="Dimensions 1"]'),null);
    await click('Undo');
    assert.equal(await page.$eval('[aria-label="Dimensions 1"]',e=>e.value),'001 x 020');
    await page.click('[aria-label="Actions for row 1"]'); await page.click('[aria-label="Edit part in row 1"]');
    await click('Continue');
    const draftNumber = 'dialog[aria-label="Edit part"] [aria-label="Part number"]';
    assert.ok(await page.$eval(draftNumber, input=>input.validity.valueMissing), 'A blank draft stays on the required part number');
    await page.type(draftNumber, 'TEST-001');
    await page.type('dialog[aria-label="Edit part"] [aria-label="Quantity"]','1');
    await click('Continue');
    assert.equal(await page.$eval('dialog[aria-label="Edit part"] [aria-label="Dimensions"]',e=>e.value),'001 x 020');
    await click('Back'); await click('Back');
    // Clear the temporary value so existing blank-row validation stays unchanged.
    await page.$eval('[aria-label="Dimensions 1"]',e=>e.select());await page.keyboard.press('Backspace');

    await page.waitForSelector('[aria-label="Sheet tools"]');
    assert.ok(await page.$('[aria-label="Actions for row 1"]'));
    const addRowCount = await page.$$eval('[aria-label="Parts spreadsheet"] tbody tr', rows=>rows.length);
    await click('+ Add row');
    assert.equal(await page.$eval('input:focus',input=>input.getAttribute('aria-label')),`Part number ${addRowCount + 1}`);
    await click('Undo');
    assert.equal(await page.$$eval('[aria-label="Parts spreadsheet"] tbody tr',rows=>rows.length),addRowCount);
    assert.equal(await page.$$eval('[aria-invalid=true]',els=>els.length),0);
    assert.equal(await page.$('section[aria-label="Contact details and VAT"]'),null);
    await paste('[aria-label="Part number 1"]','01.3657074\n01.3671641');
    await paste('[aria-label="Quantity 1"]','16\n9');
    await paste('[aria-label="Description 1"]','Dowel\nBush');
    assert.equal(await page.$eval('[aria-label="Quantity 2"]',e=>e.value),'9');
    await click('Bulk edit');await chooseField(2);await mode('increase');
    await page.type('dialog [data-value]','5');
    await click('Review changes');
    await click('Apply changes');
    assert.deepEqual(await page.$$eval('[aria-label="Parts spreadsheet"] input[aria-label^="Quantity "]',els=>els.slice(0,3).map(e=>e.value)),['21','14','']);
    await click('Undo');
    assert.equal(await page.$eval('[aria-label="Quantity 1"]',e=>e.value),'16');
    await click('Redo');
    assert.equal(await page.$eval('[aria-label="Quantity 1"]',e=>e.value),'21');
    await click('Undo');
    await page.click('[aria-label="Select all rows"]');
    await click('Bulk edit');
    await chooseField(0);
    await page.type('dialog input[placeholder="e.g. 01."]','01.');
    await click('Review changes');
    assert.ok(await page.evaluate(()=>document.body.innerText.includes('01.3657074')&&document.body.innerText.includes('3657074')));
    await click('Apply changes');
    assert.equal(await page.$eval('[aria-label="Part number 1"]',e=>e.value),'3657074');
    await click('Undo');
    assert.equal(await page.$eval('[aria-label="Part number 1"]',e=>e.value),'01.3657074');
    await page.screenshot({path:path.join(output,'paste-editor.png')});
    await page.setViewport({width:390,height:844});
    await page.screenshot({path:path.join(output,'paste-editor-phone.png')});
    assert.ok(await page.evaluate(()=>{const b=[...document.querySelectorAll('[role=dialog] button')].find(b=>b.textContent==='Continue').getBoundingClientRect();return b.top>0&&b.bottom<=innerHeight;}), 'Continue stays visible on phone');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
    await page.setViewport({width:1440,height:1000});
    await click('Continue');await click('Review parts');
    await page.waitForFunction(()=>document.body.innerText.includes('reviewed rows'));
    await click('Save parts');
    await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));
    await click('Add or manage parts'); await click('Add parts');await click('Import file');
    await page.waitForSelector('[data-parts-import] input[type=file]');
    await page.setViewport({width:1440,height:720});
    await page.waitForSelector('[role=progressbar][aria-valuetext="Step 1 of 3"]');
    assert.ok(await page.$eval('[class*=stageBody]', el=>el.scrollHeight<=el.clientHeight+1),'Upload fits without scrolling');
    await page.screenshot({path:path.join(output,'parts-import-upload.png')});
    await click('Paste cells');
    assert.ok(await page.$eval('[class*=stageBody]', el=>el.scrollHeight<=el.clientHeight+1),'Paste fits without scrolling');
    assert.ok(await page.evaluate(()=>Boolean([...document.querySelectorAll('button')].find(b=>b.textContent==='Check columns').closest('[class*=entryFooter]'))),'Paste action stays in the footer');
    await page.type('[aria-label="Paste spreadsheet cells"]','Description\tQty\tPart number\nDowel\t16\t000123');
    await click('Check columns');await page.waitForSelector('[aria-label="Use column C as"]');
    assert.ok(await page.$eval('[aria-label="Use column C as"]',e=>e.textContent.includes('Part number')));
    assert.equal(await page.$('input[type=file]'),null,'Mapping is separate from upload');
    assert.ok(await page.$eval('[class*=stageBody]', el=>el.scrollHeight<=el.clientHeight+1),'Three source columns fit without scrolling');
    await page.screenshot({path:path.join(output,'parts-import-columns.png')});
    await click('Review parts');await page.waitForSelector('[aria-label="Part number 1"]');
    assert.equal(await page.$eval('[aria-label="Part number 1"]',e=>e.value),'000123');
    await paste('[aria-label="Part number 1"]','000123\n000123');
    await paste('[aria-label="Quantity 1"]','16\n2');
    await click('Check import'); assert.equal(await page.$$eval('[aria-invalid=true]',els=>els.length),2);
    await click('Show issues');
    assert.equal(await page.$$eval('[aria-label^="Part row"]',rows=>rows.length),2);
    await paste('[aria-label="Part number 2"]','000456');
    await page.waitForFunction(()=>document.querySelectorAll('[aria-label^="Part row"]').length===0);
    await click('Show all parts');
    await click('Back');await click('Review parts');
    assert.equal(await page.$eval('[aria-label="Part number 2"]',e=>e.value),'000456','Returning to unchanged columns keeps preview edits');
    await click('Check import');await page.waitForFunction(()=>document.body.innerText.includes('Ready to import'));await click('Import 2 parts');
    await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));
    const selectImportField = async (column, label) => {
      await page.click(`[aria-label="Use column ${column} as"]`);
      await page.waitForSelector('[role=option]');
      await page.$$eval('[role=option]',(options,text)=>options.find(o=>o.textContent.trim()===text).click(),label);
    };
    const Excel=require('exceljs');const workbook=new Excel.Workbook();
    workbook.addWorksheet('Stock').addRow(['01.3657074','Dowel',16]);
    workbook.addWorksheet('Other').addRow(['01.3671641','Bush',9]);
    const excelFile=path.join(output,'fixture.xlsx');await workbook.xlsx.writeFile(excelFile);
    await click('Add or manage parts'); await click('Add parts');await click('Import file');
    await page.waitForSelector('[data-parts-import] input[type=file]');
    await (await page.$('input[type=file]')).uploadFile(excelFile);
    await page.waitForSelector('[aria-label="Use column C as"]');
    assert.equal(await page.$eval('[aria-label="First row is headings"]',e=>e.checked),false);
    await selectImportField('A','Part number');
    await selectImportField('C','Quantity');
    assert.ok(await page.$$eval('button',buttons=>buttons.find(b=>b.textContent==='Review parts').disabled),'Unmatched data must be assigned or explicitly skipped');
    await page.click('[aria-label="Use column B as"]');
    await page.waitForSelector('[role=option]');
    assert.ok(await page.$$eval('[role=option]',options=>!options.some(o=>o.textContent.trim()==='Part number')),'Already used destinations cannot be selected twice');
    await page.screenshot({path:path.join(output,'import-column-picker.png')});
    await page.$$eval('[role=option]',options=>options.find(o=>o.textContent.trim()==='Description').click());
    assert.ok(await page.$eval('[class*=stageBody]', el=>el.scrollHeight<=el.clientHeight+1),'Worksheet selector and three columns fit without scrolling');
    await page.screenshot({path:path.join(output,'excel-mapping.png')});
    await page.click('[aria-label="Worksheet"]');await page.waitForSelector('[role=option]');
    await page.$$eval('[role=option]',options=>options.find(o=>o.textContent.trim()==='Other').click());
    assert.ok(await page.$eval('[aria-label="File columns"]',e=>e.textContent.includes('01.3671641')),'Worksheet choice changes the sample');
    await selectImportField('A','Part number');await selectImportField('C','Quantity');await selectImportField('B','Skip this column');
    assert.ok(await page.$eval('[class*=entryFooter]',e=>e.textContent.includes('1 column skipped')));
    await page.setViewport({width:390,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Column matching fits phone width');
    assert.ok(await page.$eval('[class*=entryFooter]',e=>e.getBoundingClientRect().bottom<=innerHeight),'Import actions remain visible on phone');
    await page.screenshot({path:path.join(output,'import-columns-phone.png')});
    await page.setViewport({width:1440,height:720});
    const importDark = await page.addStyleTag({content:':root{--app-text:#e1eee6;--app-text-muted:#a9bcb0;--app-surface:#15251d;--app-surface-soft:#1d3025;--app-border:#375345;--app-background:#0d1912}'});
    await new Promise(resolve=>setTimeout(resolve,250));
    await page.screenshot({path:path.join(output,'import-columns-dark.png')});
    await importDark.evaluate(style=>style.remove());
    await importDark.dispose();
    await click('Review parts');
    await page.waitForSelector('[aria-label="Part number 1"]');
    assert.equal(await page.$eval('[aria-label="Quantity 1"]',e=>e.value),'9');
    assert.equal(await page.$eval('[aria-label="Description 1"]',e=>e.value),'');
    await click('Check import');await page.waitForFunction(()=>document.body.innerText.includes('Ready to import'));await click('Import 1 part');
    await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));
    assert.equal(parser.parsePartsSnapshot(actions.filter(a=>a.action==='import').at(-1).csv,{partNumber:0,description:1,quantity:2,price:3,brand:4},{hasHeader:false})[0].partNumber,'01.3671641');
    // Drag/drop and extra fields use the same parser and retain leading zeros and values.
    await click('Add or manage parts');await click('Add parts');await click('Import file');
    await page.waitForSelector('[data-parts-import] input[type=file]');
    await page.$eval('[data-parts-import] input[type=file]', input => {
      const data = new DataTransfer();data.items.add(new File(['bad'], 'stock.txt', {type:'text/plain'}));
      input.parentElement.dispatchEvent(new DragEvent('drop', {bubbles:true,cancelable:true,dataTransfer:data}));
    });
    await page.waitForFunction(()=>document.body.innerText.includes('Choose a CSV or .xlsx file.'));
    await page.$eval('[data-parts-import] input[type=file]', input => {
      const data = new DataTransfer();data.items.add(new File(['Part number,Qty,Notes,Dimension\n000789,4,Keep dry,10 mm'], 'stock.csv', {type:'text/csv'}));
      input.parentElement.dispatchEvent(new DragEvent('drop', {bubbles:true,cancelable:true,dataTransfer:data}));
    });
    await page.waitForSelector('[aria-label="Use column D as"]');
    assert.ok(await page.$eval('[aria-label="Use column C as"]',e=>e.textContent.includes('Notes')),'Recognised extra fields are suggested');
    await click('+ Add field');await page.click('dialog [data-detail="custom"]');await page.type('[aria-label="Custom field name"]','Dimension');await click('Add field');
    await selectImportField('D','Dimension (private)');
    await click('Review parts');await page.waitForSelector('[aria-label="Notes 1"]');
    assert.equal(await page.$eval('[aria-label="Notes 1"]',e=>e.value),'Keep dry');
    assert.equal(await page.$eval('[aria-label="Dimension 1"]',e=>e.value),'10 mm');
    await page.$$eval('summary',summaries=>summaries.find(s=>s.textContent==='Editing tools').click());
    await click('Columns'); await click('Add column');await page.click('dialog [data-detail="custom"]');await page.type('[aria-label="Custom column name"]','Pack size');await click('Add column');await click('Apply');
    await paste('[aria-label="Pack size 1"]','6');
    // Move a custom field past an imported field and paste in the order shown.
    const headerOrder = () => page.$$eval('[aria-label="Parts spreadsheet"] thead th[data-column]:not([hidden]) strong', cells => cells.map(c => c.textContent));
    const fieldOrder = await headerOrder();
    const neighbor = fieldOrder[fieldOrder.indexOf('Pack size') - 1];
    await click('Move Pack size left');
    assert.equal((await headerOrder()).indexOf('Pack size'), fieldOrder.indexOf('Pack size') - 1);
    const neighborValue = await page.$eval(`[aria-label="${neighbor} 1"]`, input => input.value);
    await paste('[aria-label="Pack size 1"]', '6\t' + neighborValue);
    assert.equal(await page.$eval(`[aria-label="${neighbor} 1"]`, input => input.value), neighborValue);
    const grip = '[aria-label="Resize Pack size column"]';
    const widthBefore = await page.$eval(grip, el => el.closest('th').offsetWidth);
    await page.focus(grip);
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.$eval(grip, el => el.closest('th').offsetWidth), widthBefore + 12);
    await click('Back');await click('Review parts');
    assert.equal(await page.$eval('[aria-label="Pack size 1"]',e=>e.value),'6','Review-only fields and edits survive checking an unchanged mapping');
    await click('Check import');await page.waitForFunction(()=>document.body.innerText.includes('Ready to import'));
    // Changes after checking invalidate the pending server preview.
    await paste('[aria-label="Quantity 1"]','5');
    assert.equal(await page.$$eval('button',buttons=>buttons.some(b=>b.textContent==='Import 1 part')),false);
    await click('Check import');await page.waitForFunction(()=>document.body.innerText.includes('Ready to import'));await click('Import 1 part');
    await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));
    const detailImport = actions.filter(a=>a.action==='import').at(-1);
    const importedPart = parser.parsePartsSnapshot(detailImport.csv, detailImport.columns, detailImport.options)[0];
    assert.equal(importedPart.partNumber,'000789');assert.equal(importedPart.quantity,5);
    assert.equal(importedPart.details.notes,'Keep dry');
    assert.equal(importedPart.details[detailImport.extraFields.find(f=>f.label==='Dimension').id],'10 mm');
    await page.setViewport({width:1440,height:1000});
    await click("Manage");
    await page.waitForSelector("[role=dialog]");
    assert.ok(
      await page.evaluate(
        () =>
          document.body.innerText.includes("Edit list") &&
          document.body.innerText.includes("Delete list"),
      ),
    );
    assert.ok(await page.$eval("[role=dialog]", (dialog) =>
      Boolean(dialog.closest("#aim4price-website-overlays")),
    ), "Parts dialogs use the shared website overlay host");
    assert.deepEqual(await page.$$eval('[role=dialog] button strong',els=>els.map(el=>el.textContent)),
      ['Add or manage parts','Edit list','Download','Manage access','Hide list','Delete list']);
    assert.deepEqual(await page.$$eval('[role=dialog] button strong',els=>{
      const rows = new Map();
      for (const el of els) {
        const top = el.closest('button').offsetTop;
        rows.set(top,(rows.get(top)||0)+1);
      }
      return [...rows.values()];
    }),[3,3]);
    assert.ok(await page.$$eval('[role=dialog] button small',els=>els.every(el=>el.getBoundingClientRect().right<=el.closest('button').getBoundingClientRect().right)));
    await page.screenshot({ path: path.join(output, "manage-parts.png") });
    await page.setViewport({ width: 390, height: 844 });
    assert.ok(
      await page.$eval(
        "[role=dialog]",
        (e) => e.getBoundingClientRect().width <= 390,
      ),
    );
    await page.screenshot({ path: path.join(output, "manage-mobile.png") });
    await page.setViewport({ width: 1440, height: 1000 });
    await page.keyboard.press('Escape');
    await click('Share');
    await page.waitForFunction(() => document.querySelector('[role=dialog]')?.textContent.includes('Share link'));
    assert.equal(await page.$$eval('[role=dialog]', dialogs => dialogs.length), 1, 'The list toolbar still opens Share');
    await page.$eval('[role=dialog] button[aria-label^="Close"]', button => button.click());
    await click('Manage');
    await page.$eval('[role=dialog] button[data-tone="green"]', button=>button.click());
    await page.waitForSelector('[aria-label="Parts download format"]');
    assert.equal(await page.$eval('[role=dialog] input',input=>input.value),'Landini parts');
    await click('Cancel');await click('Manage');
    await click("Delete list");
    await page.waitForSelector('[aria-label="Delete this parts list?"]');
    await page.screenshot({path:path.join(output,"delete-parts.png")});
    await click("Cancel");
    assert.ok(!actions.some(a=>a.action==="archive"), "Cancel does not delete the list");
    await click("Edit list");
    await page.waitForFunction(
      () =>
        document
          .querySelector('[role="dialog"]')
          ?.getAttribute("aria-label") === "Edit list",
    );
    const selectedType = '[role="dialog"] input[name="listType"]:checked';
    const originalType = await page.$eval(selectedType, el => el.value);
    const alternateType = originalType === "parts" ? "stock" : "parts";
    await page.click(`input[name="listType"][value="${alternateType}"]`);
    assert.equal(await page.$eval(selectedType, el => el.value), alternateType);
    await page.screenshot({path:path.join(output,"edit-list.png")});
    await click("Back");
    await click("Edit list");
    assert.equal(await page.$eval(selectedType, el => el.value), originalType, "Back discards type changes");
    await click("Back");
    const accessUrl = page.url();
    await click("Manage access");
    await page.waitForFunction(() =>
      [...document.querySelectorAll("button")].some(
        (b) => b.textContent === "Remove access",
      ),
    );
    assert.equal(page.url(), accessUrl, "access opens without navigation");
    assert.equal(await page.$eval("[role=dialog]", e=>e.getAttribute("aria-label")), "Manage access");
    assert.equal(await page.$$eval('[role=dialog] table',tables=>tables.length),0);
    assert.ok(await page.$eval('[role=dialog]',dialog=>dialog.textContent.includes('List owner') && dialog.textContent.includes('No invitations yet')));
    await page.screenshot({path:path.join(output,"sharing-access-modal.png")});
    await page.setViewport({width:390,height:844});
    assert.ok(await page.$eval('[role=dialog]',dialog=>dialog.scrollWidth <= dialog.clientWidth + 2));
    await page.screenshot({path:path.join(output,"sharing-access-phone.png")});
    await page.setViewport({width:1440,height:1000});
    await click("Remove access");
    await page.waitForSelector("[role=dialog]");
    await page.keyboard.press("Escape");
    assert.ok(
      !actions.some((a) => a.action === "member"),
      "cancel does not change membership",
    );
    await page.keyboard.press("Escape");
    accessInvites = [
      {id:'pending-invite',email:'parts@example.test',role:'viewer',expires_at:'2099-01-01'},
      {id:'expired-invite',email:'expired@example.test',role:'viewer',expires_at:'2000-01-01'},
      {id:'accepted-invite',email:'accepted@example.test',role:'viewer',expires_at:'2099-01-01',consumed_at:'2026-11-15'},
    ];
    await click('Manage');await click('Manage access');
    await page.waitForFunction(()=>document.body.innerText.includes('parts@example.test'));
    assert.ok(await page.$eval('[role=dialog]',dialog=>['Pending','Expired','Accepted'].every(status=>dialog.textContent.includes(status))));
    assert.equal(await page.$$eval('[role=dialog] button',buttons=>buttons.filter(button=>button.textContent==='Revoke invitation').length),1);
    await click('Revoke invitation');
    await page.waitForFunction(()=>!document.querySelector('[role=dialog] [aria-busy="true"]'));
    assert.ok(actions.some(action=>action.action==='revoke' && action.id==='pending-invite'));
    await page.keyboard.press('Escape');
    await page.setViewport({ width: 390, height: 844 });
    await page.waitForSelector("tbody tr");
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "only table scrolls on phones",
    );
    await page.screenshot({ path: path.join(output, "table-phone.png") });
    await click("Add or manage parts"); await click("Add parts");
    await page.waitForSelector("[role=dialog]");
    assert.ok(
      await page.$eval(
        "[role=dialog]",
        (e) => e.getBoundingClientRect().right <= innerWidth,
      ),
    );
    await page.screenshot({ path: path.join(output, "upload-phone.png") });
    await page.keyboard.press("Escape");
    await page.addStyleTag({
      content:
        ":root{--app-text:#e1eee6;--app-text-muted:#a9bcb0;--app-surface:#15251d;--app-surface-soft:#1d3025;--app-border:#375345;--app-background:#0d1912}body{background:#0d1912}",
    });
    await page.setViewport({ width: 1440, height: 1000 });
    await page.screenshot({ path: path.join(output, "table-dark.png") });
    await page.goto("https://example.test/parts");
    await page.waitForSelector("article");
    await page.screenshot({ path: path.join(output, "lists-dark.png") });
    const sharedNavigation = page.waitForNavigation({waitUntil:"domcontentloaded"});
    await page.evaluate(() =>
      [...document.querySelectorAll("article")]
        .find((a) => a.textContent.includes("Shared parts list"))
        .querySelector("button")
        .click(),
    );
    await sharedNavigation;
    assert.ok(page.url().endsWith("/parts/44444444-4444-4444-8444-444444444444"));
    await page.waitForSelector("tbody tr");
    assert.ok(
      !(await page.evaluate(() =>
        [...document.querySelectorAll("button")].some(
          (b) => b.textContent.trim() === "Add or manage parts",
        ),
      )),
    );
    await page.click('[aria-label="Select 001-ABC"]');
    await page.click('[aria-label="Select 002-XYZ"]');
    await page.click('[aria-label="Select 003-PAGE"]');
    await click("Enquire about selected");
    await page.$eval('[aria-label="Requested quantity for 002-XYZ"]',e=>{const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;setter.call(e,'3');e.dispatchEvent(new Event('input',{bubbles:true}));});
    assert.equal(await page.$('[role=dialog] a[href^="mailto:"]'),null);
    await click('Continue');
    await page.waitForSelector('[role=dialog] [aria-valuetext="Step 2 of 2"]');
    assert.ok(await page.$eval('a[href^="mailto:"]',e=>decodeURIComponent(e.href).includes('002-XYZ — quantity 3')));
    assert.ok(await page.$eval('a[href^="https://wa.me/"]',e=>decodeURIComponent(e.href).includes('001-ABC — quantity 1')));
    await click('Back');
    await click("Next");
    await page.$eval('[aria-label="Requested quantity for 003-PAGE"]',e=>{const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;setter.call(e,'5');e.dispatchEvent(new Event('input',{bubbles:true}));});
    await click("Previous");
    assert.equal(await page.$eval('[aria-label="Requested quantity for 002-XYZ"]',e=>e.value),'3');
    await click('Continue');
    await click("atASSET");
    await page.waitForSelector("textarea");
    await page.screenshot({path:path.join(output,'multi-enquiry.png')});
    await page.setViewport({width:390,height:844});
    await page.screenshot({path:path.join(output,'multi-enquiry-phone.png')});
    await page.addStyleTag({content:':root{--app-text:#e1eee6;--app-text-muted:#a9bcb0;--app-surface:#15251d;--app-surface-soft:#1d3025;--app-border:#375345;--app-background:#0d1912}'});
    assert.equal(await page.$eval('[role=dialog] [class*=flowStep] small',e=>getComputedStyle(e).color),'rgb(225, 238, 230)');
    await page.screenshot({path:path.join(output,'enquiry-dark-phone.png')});
    assert.ok(await page.evaluate(()=>{const r=[...document.querySelectorAll('[role=dialog] button')].find(e=>e.textContent.includes('Send via atASSET')).getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;}),'Send action remains visible on phone');
    await page.setViewport({width:1440,height:1000});

    await click("Send via atASSET");
    await page.waitForFunction(() =>
      document.body.innerText.includes("Enquiry sent."),
    );
    assert.equal(actions.find(a=>a.action==='enquire').items.length,3);
    assert.equal(actions.find(a=>a.action==='enquire').items[1].quantity,3);
    assert.equal(actions.find(a=>a.action==='enquire').items[2].quantity,5);
    assert.equal(
      actions.find((a) => a.action === "enquire").items[0].partNumber,
      "001-ABC",
    );
    assert.equal(
      actions.find((a) => a.action === "enquire").network,
      "44444444-4444-4444-8444-444444444444",
    );
    await page.goto("https://example.test/parts");
    await click("Share");
    await click("Inside atASSET");
    await page.waitForFunction(()=>document.body.innerText.includes('Buyer Dealer'));
    await click('Details');
    assert.ok(await page.$('dialog[open] dl'),'Directory business details expand inline');
    await click('Hide details');
    await click('Select');
    assert.equal(await page.$eval('dialog[open] button[aria-pressed]',el=>el.getAttribute('aria-pressed')),'true');
    await page.type('[aria-label="Find sharing recipient"]','Another business');
    assert.ok(await page.$eval('dialog[open] footer button:last-child',b=>b.disabled),'Changing the business search clears the previous selection');
    await click('Search');await click('Select');
    await page.screenshot({path:path.join(output,'share-recipient-picker.png')});
    await page.setViewport({width:390,height:740});
    assert.ok(await page.$eval('dialog[open]',d=>d.scrollWidth<=d.clientWidth+2));
    await page.screenshot({path:path.join(output,'share-recipient-phone.png')});
    await page.setViewport({width:1440,height:1000});
    await click('Continue');
    await click('View only');
    assert.equal(await page.$$eval('[data-asset-password="pair"] button[aria-pressed="false"]', els=>els.length),2);
    assert.deepEqual(await page.$$eval('[data-access-actions] button',els=>els.map(b=>b.textContent)),['Back']);
    await click('No password');
    assert.ok(!actions.some(a=>a.action==='create-share'),'Choosing view only does not create a link');
    assert.ok(await page.$eval('dialog[open] footer button:last-child',b=>b.disabled),'Risk consent is required');
    await page.click('dialog[open] input[type=checkbox]');
    await click('Create parts link');
    await page.waitForFunction(()=>document.body.innerText.includes('Copy link'));
    assert.equal(actions.find(a=>a.action==='create-share').channel,'direct');
    assert.equal(actions.find(a=>a.action==='create-share').accepted,true);
    assert.equal(actions.find(a=>a.action==='create-share').password,'','No-password choice creates an unprotected link');
    await page.click('dialog[open] button[aria-label="Close dialog"]');await page.waitForFunction(()=>!document.querySelector('dialog'));
    await click('Share');
    await page.screenshot({path:path.join(output,'share-dark.png')});
    await click('Share link');
    await page.screenshot({path:path.join(output,'share-access-choice.png')});
    assert.equal(await page.$('[role=dialog] input[type=password]'),null,'Permissions and password use separate slides');
    assert.ok(await page.$('[data-asset-access-mode] [data-access-choices]'));
    assert.equal(await page.$('[aria-label="Allow updating"]'), null);
    await click('Choose permissions');
    async function checkChoiceText(selector) {
      for (const width of [390, 1024, 1440]) {
        await page.setViewport({width,height:900});
        const failures=await page.$$eval(selector, nodes=>nodes.filter(node=>{
          const range=document.createRange();
          range.selectNodeContents(node);
          const card=node.closest('button,label') || node.parentElement;
          return range.getClientRects().length!==1 || range.getBoundingClientRect().right>card.getBoundingClientRect().right;
        }).map(node=>node.textContent));
        assert.deepEqual(failures,[],`Choice text should fit at ${width}px`);
      }
    }
    await page.waitForSelector('[data-parts-permissions] table');
    for (const width of [390,1024,1440]) {
      await page.setViewport({width,height:800});
      assert.ok(await page.$eval('[role=dialog]',d=>d.scrollWidth<=d.clientWidth+2),'Permission table fits '+width);
    }
    await page.click('[aria-label="Select all permissions"]');
    assert.equal(await page.$$eval('[data-parts-permissions] tbody input:checked',els=>els.length),2);
    await page.click('[aria-label="Clear all permissions"]');
    await click('Back');
    await click('Choose permissions');
    assert.equal(await page.$$eval('[data-parts-permissions] tbody input:checked',els=>els.length),0);
    await page.click('[aria-label="Download parts"]');
    await page.screenshot({path:path.join(output,'share-permissions-only.png')});
    await click('Continue');
    await page.waitForSelector('[aria-label="Parts link password protection"][data-asset-password="pair"]');
    await page.screenshot({path:path.join(output,'parts-protection.png')});
    await click('Add a password');
    assert.ok(await page.$('[aria-label="Show password"] svg'));
    await page.screenshot({path:path.join(output,'parts-protection-selected.png')});
    assert.ok(await page.$eval('[data-access-actions] button:last-child',b=>b.disabled),'Adding protection requires a valid password');
    await page.type('[role=dialog] input[type=password]','example-password');
    await page.click('[aria-label="Show password"]');
    assert.equal(await page.$eval('[role=dialog] input[autocomplete="new-password"]',el=>el.type),'text');
    await page.click('[aria-label="Hide password"]');
    assert.equal(await page.$eval('[role=dialog] input[autocomplete="new-password"]',el=>el.value),'example-password');
    await click('Back');
    assert.ok(await page.$eval('[aria-label="Download parts"]',el=>el.checked),'Going back preserves permissions');
    await click('Continue');
    assert.equal(await page.$eval('[role=dialog] input[type=password]',el=>el.value),'example-password','Going back preserves password');
    await page.setViewport({width:1440,height:650});
    assert.ok(await page.$eval('[role=dialog]',d=>{const body=d.children[1],r=d.getBoundingClientRect();return body.scrollHeight<=body.clientHeight+2&&r.top>=0&&r.bottom<=innerHeight;}),'Parts link settings fit a short desktop without scrolling');
    await page.screenshot({path:path.join(output,'share-permissions.png')});
    await page.setViewport({width:1440,height:1000});
    await click('Continue');
    await page.click('dialog[open] input[type=checkbox]');
    await click('Create parts link');
    await page.waitForFunction(()=>document.body.innerText.includes('Copy link'));
    assert.equal(actions.filter(a=>a.action==='create-share').at(-1).channel,'link');
    assert.equal(actions.filter(a=>a.action==='create-share').at(-1).allowDownload,true);
    assert.equal(actions.filter(a=>a.action==='create-share').at(-1).password,'example-password');
    await page.screenshot({path:path.join(output,'share-send.png')});
    await page.click('dialog[open] button[aria-label="Close dialog"]');await page.waitForFunction(()=>!document.querySelector('dialog'));  await click('Share');await click('Sharing history');
    await page.waitForFunction(()=>document.body.innerText.includes('Password protected'));
    await page.screenshot({path:path.join(output,'parts-share-history.png')});
    assert.ok(await page.$('[data-share-history]'),'Parts uses the owner sharing history layout');
    await click('Settings');
    await click('Choose permissions');
    await click('Continue');
    await checkChoiceText('[data-asset-password="protected"] :is(strong,button > span:nth-child(3))');
    await click('Change password');
    await page.type('[role=dialog] input[type=password]','replacement-password');
    await page.setViewport({width:1440,height:650});
    assert.ok(await page.$eval('[role=dialog]',d=>{const body=d.children[1];return body.scrollHeight<=body.clientHeight+2;}),'Editing a password fits the short desktop without scrolling');
    await page.screenshot({path:path.join(output,'share-settings-spacing.png')});
    await page.setViewport({width:1440,height:1000});
    shareLinks.push({...shareLinks[0],id:'share-2',recipient_name:'Other shared link',protected:false});
    await click('Save settings');
    await page.waitForFunction(()=>document.body.innerText.includes('Manage your shared links'));
    assert.equal(actions.filter(a=>a.action==='update-share').at(-1).password,'replacement-password');
    for (const choice of ['Keep current password','Remove password']) {
      await click('Settings');await click('View only');await click(choice);await click('Save settings');
      await page.waitForSelector('[data-share-history]');
      const update=actions.filter(a=>a.action==='update-share').at(-1);
      assert.equal(update.allowDownload,false);
      assert.equal(update.allowEnquiry,false);
      if(choice==='Remove password') assert.equal(update.password,'');
      else assert.ok(!Object.hasOwn(update,'password'));
    }
    await click('Revoke access');
    assert.equal(await page.$$eval('[data-share-history] article',rows=>rows.length),1,'Only the selected link remains during confirmation');
    assert.ok(!(await page.$eval('[data-share-history]',el=>el.innerText)).includes('Other shared link'));
    assert.equal(await page.$('[data-share-history] a'),null,'Link actions are hidden during confirmation');
    assert.ok(await page.$eval('[aria-label="Confirm link change"]',confirmation=>confirmation.getBoundingClientRect().top-confirmation.previousElementSibling.getBoundingClientRect().bottom>=16),'Confirmation is separated from the history rows');
    await page.screenshot({path:path.join(output,'share-confirmation-spacing.png')});
    await click('Keep link');
    assert.equal(await page.$$eval('[data-share-history] article',rows=>rows.length),2,'Cancelling restores the full history');
    assert.ok(!actions.some(a=>a.action==='revoke-share'),'Cancelled revocation leaves the link active');
    await click('Revoke access');await click('Confirm revoke');
    await page.waitForFunction(()=>document.body.innerText.includes('Access revoked'));
    assert.equal(actions.filter(a=>a.action==='revoke-share').at(-1).id,'share-1');
    assert.equal(await page.$$eval('[data-share-history] article',rows=>rows.length),2,'Revoking restores the full history');
    await click('Delete');
    assert.equal(await page.$$eval('[data-share-history] article',rows=>rows.length),1,'Deletion only shows its selected link');
    await click('Confirm delete');
    await page.waitForFunction(()=>document.body.innerText.includes('Other shared link')&&!document.body.innerText.includes('Access revoked'));
    assert.equal(actions.filter(a=>a.action==='delete-share').at(-1).id,'share-1');
    viewerFixture=true;
    await page.goto('https://example.test/parts');await page.waitForSelector('article');
    assert.ok(await page.evaluate(()=>![...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='Add list')));
    viewerFixture=false;
    emptyFixture = true;
    network.part_count = 0;
    network.owner_uploaded_at = null;
    network.last_updated = null;
    await page.goto("https://example.test/parts/11111111-1111-4111-8111-111111111111");
    await page.waitForFunction(() => document.body.innerText.includes("No parts added yet"));
    assert.ok(await page.evaluate(() => [...document.querySelectorAll("button")].filter(b => b.textContent.trim() === "Add or manage parts").length === 1));
    assert.equal(await page.$('table, input[type="search"]'), null);
    await page.screenshot({path:path.join(output,"empty-list.png")});
    await click("Add parts");
    await page.waitForSelector('[role="dialog"][aria-label="Add parts"]');
    network.list_type = "stock";
    await page.reload();
    await page.waitForFunction(() => document.body.innerText.includes("No stock added yet"));
    assert.equal(await page.$('table, input[type="search"]'), null);
    await click("Add stock");
    await page.waitForSelector('[role="dialog"][aria-label="Add stock"]');
    network.list_type = "parts";
    await page.goto("https://example.test/parts/join?token=fixture");
    await page.waitForSelector('a[href^="/auth?returnTo="]');
    assert.ok(await page.$eval('a[href^="/auth?returnTo="]', e => decodeURIComponent(e.getAttribute("href")).includes("/parts/join?token=fixture")));
    await page.screenshot({path:path.join(output,"invitation-desktop.png")});
    await page.setViewport({width:390,height:844});
    await page.screenshot({path:path.join(output,"invitation-phone.png")});
    await page.setViewport({width:1440,height:1000});
    network.list_type = 'stock';
    await page.goto('https://example.test/parts-share/'+'a'.repeat(64));
    await page.waitForFunction(()=>document.body.innerText.includes('1 item shared'));
    assert.match(await page.$eval('h1', el => el.innerText), /Stock details/);
    await click('Open');
    await page.waitForSelector('tbody tr');
    assert.match(await page.$eval('thead', el => el.innerText), /Stock code/);
    network.list_type = 'parts';
    await page.goto('https://example.test/parts-share/'+'a'.repeat(64));
    await page.waitForFunction(()=>document.body.innerText.includes('Shared by Example Agricultural'));
    await page.screenshot({path:path.join(output,'shared-parts-landing.png')});
    await click('Open');
    await page.waitForSelector('tbody tr');
    assert.equal(await page.$('[aria-label="Stocklist actions"]'),null,'Shared list has no owner action bar');
    await page.click('tbody tr:first-child td:first-child',{clickCount:2});
    assert.equal(await page.$('[role=dialog] form'),null,'A shared link never opens the editor');
    await assertNoFilters();
    assert.ok(await page.$('[role=search] button[type="button"]'),'Download is beside search');
    assert.ok(await page.$eval('[role=search]',el=>el.getBoundingClientRect().height<120),'Search toolbar stays compact');
    assert.ok(await page.$('button[aria-label^="Open "]'),'Shared rows offer enquiries');
    assert.equal(await page.$eval('thead th:last-child',e=>e.textContent.trim()),'','The action column does not repeat a label');
    assert.ok(await page.$eval('button[aria-label^="Open "]',e=>e.textContent.trim()==='Open'&&!!e.querySelector('svg')),'Rows show an icon and Open');
    assert.equal(await page.$$eval('[role=search] button',els=>els.some(e=>e.textContent.trim()==='Search')),false);
    const setSharedSearch=async value=>page.$eval('[role=search] input',(e,value)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,value);e.dispatchEvent(new Event('input',{bubbles:true}));},value);
    await setSharedSearch('not-found');
    await page.waitForFunction(()=>document.body.innerText.includes('No parts match your search.'));
    assert.ok(sharedActions.some(a=>a.action==='view'&&a.search==='not-found'&&a.page===0),'Typing applies the filter on page one');
    await setSharedSearch('001');await page.waitForSelector('tbody tr');
    // Replace an in-flight request before its slower response returns.
    await setSharedSearch('slow');
    await page.waitForRequest(r=>r.url().includes('/api/parts-share/')&&JSON.parse(r.postData()||'{}').search==='slow');
    await setSharedSearch('Landini');
    await page.waitForResponse(r=>r.url().includes('/api/parts-share/')&&JSON.parse(r.request().postData()||'{}').search==='Landini');
    await page.waitForFunction(()=>!document.body.innerText.includes('Searching…'));
    await new Promise(resolve=>setTimeout(resolve,1000));
    assert.equal(await page.$$eval('tbody tr',els=>els.length),1,'A cancelled slower search cannot replace the latest results');
    await setSharedSearch('');
    await page.waitForResponse(r=>r.url().includes('/api/parts-share/')&&JSON.parse(r.request().postData()||'{}').search==='');
    await page.waitForFunction(()=>!document.body.innerText.includes('Searching…'));
    await page.screenshot({path:path.join(output,'shared-parts-owner-layout.png')});
    assert.equal(await page.$('dialog'),null,'Account gate is hidden until an action is selected');
    await click('Download PDF');
    await page.waitForSelector('dialog a[href^="/business/join?"]');
    assert.ok(await page.$eval('a[href^="/business/join?"]',a=>decodeURIComponent(a.href).includes('/parts-share/')));
    await page.screenshot({path:path.join(output,'shared-parts-account-gate.png')});
    assert.ok(await page.$eval('dialog',d=>d.scrollHeight<=d.clientHeight+2),'Sign-in fits without scrolling on desktop');
    await page.setViewport({width:390,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.ok(await page.$eval('[aria-label="Parts results"]',el=>el.scrollWidth<=el.clientWidth+1),'Shared rows fit the phone without horizontal scrolling');
    await page.screenshot({path:path.join(output,'shared-parts-phone.png')});
    assert.ok(await page.$eval('dialog',d=>d.scrollWidth<=d.clientWidth+2&&d.scrollHeight<=d.clientHeight+2),'Sign-in fits on phone');
    await page.setViewport({width:1440,height:900});
    shareAccess='sign-in';
    await page.goto('https://example.test/parts-share/'+'a'.repeat(64));
    await page.waitForFunction(()=>document.body.innerText.includes('Shared by Example Agricultural'));
    await click('Open');await page.waitForSelector('tbody tr');
    await verifyInlineDetails('Compatible asset models');
    assert.equal(await page.$('dialog'),null,'Signed-out readers can browse without an account prompt');
    assert.ok(!(await page.evaluate(()=>document.body.innerText)).includes('Verify your email'));
    await page.click('button[aria-label^="Open "]');
    await page.waitForSelector('dialog');
    assert.ok(await page.$eval('dialog',el=>el.innerText.includes('Sign in to continue')));
    assert.ok(!(await page.$eval('dialog',el=>el.innerText)).includes('I’ve signed in'),'Account prompt only offers sign-in and registration');
    const viewsBefore=sharedActions.filter(a=>a.action==='view').length;
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await page.waitForFunction(()=>!document.querySelector('button[aria-label^="Open "]')?.disabled);
    assert.ok(sharedActions.filter(a=>a.action==='view').length>viewsBefore,'Returning to the tab rechecks sign-in');
    assert.equal(await page.$('textarea'),null,'Signed-out readers cannot enter an enquiry');
    await page.screenshot({path:path.join(output,'shared-parts-sign-in-modal.png')});
    shareAccess='active';await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await page.waitForSelector('[role="dialog"][aria-label="Parts enquiry"]');
    assert.equal(await page.$eval('[aria-label="Requested quantity for 001-ABC"]',e=>e.value),'1','Sign-in resumes the selected part in the existing contact modal');
    assert.equal(await page.$('textarea'),null,'The channel chooser opens before composing a message');
    assert.equal(await page.$eval('a[href^="tel:"]',e=>e.getAttribute('href')),'tel:0821234567');
    const setSharedQuantity=async(value)=>page.$eval('[aria-label="Requested quantity for 001-ABC"]',(e,value)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,value);e.dispatchEvent(new Event('input',{bubbles:true}));},value);
    await setSharedQuantity('0');
    assert.equal(await page.$eval('a[href^="mailto:"]',e=>e.getAttribute('aria-disabled')),'true');
    await click('atASSET');
    assert.ok(await page.$eval('[role=dialog] footer button:last-child',e=>e.disabled),'Invalid quantities cannot be sent');
    await click('Back');await setSharedQuantity('2');
    assert.ok(await page.$eval('a[href^="mailto:"]',e=>decodeURIComponent(e.href).includes('001-ABC — quantity 2')));
    assert.ok(await page.$eval('a[href^="https://wa.me/"]',e=>decodeURIComponent(e.href).includes('001-ABC — quantity 2')));
    await page.screenshot({path:path.join(output,'shared-parts-contact-modal.png')});
    await page.setViewport({width:390,height:844});
    assert.ok(await page.$eval('[role=dialog]',e=>e.scrollWidth<=e.clientWidth+1),'Shared contact modal fits the phone');
    await page.screenshot({path:path.join(output,'shared-parts-contact-phone.png')});
    await page.setViewport({width:1440,height:900});
    await click('atASSET');await page.waitForSelector('[role=dialog] textarea');
    await click('Back');assert.equal(await page.$eval('[aria-label="Requested quantity for 001-ABC"]',e=>e.value),'2');
    await click('atASSET');await click('Send via atASSET');await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));
    assert.ok(sharedActions.some(a=>a.action==='enquire'&&a.message.includes('001-ABC — quantity 2')));
    shareContactDetails=false;
    await page.click('button[aria-label^="Open "]');await page.waitForSelector('[role=dialog]');
    assert.equal(await page.$('a[href^="tel:"]'),null);assert.equal(await page.$('a[href^="mailto:"]'),null);
    assert.ok(await page.$('[aria-label="Contact dealer or supplier"] button'),'atASSET is available when no phone or email is supplied');
    await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));
    shareContactDetails=true;shareContactAllowed=false;
    await page.click('button[aria-label^="Open "]');
    await page.waitForFunction(()=>document.body.innerText.includes('The owner has not allowed this action.'));
    assert.equal(await page.$('[role=dialog]'),null,'Changed enquiry permissions are checked before contact disclosure');
    shareContactAllowed=true;
    shareAccess='sign-in';
    await page.goto('https://example.test/parts-share/'+'a'.repeat(64));
    await page.waitForFunction(()=>document.body.innerText.includes('Shared by Example Agricultural'));
    await click('Open');await page.waitForSelector('tbody tr');
    const downloadsBefore=sharedActions.filter(a=>a.action==='download').length;
    await click('Download PDF');await page.waitForSelector('dialog');
    assert.equal(sharedActions.filter(a=>a.action==='download').length,downloadsBefore);
    // Closing the gate can render before Chromium dispatches the resumed request.
    shareAccess='active';
    await Promise.all([
      page.waitForResponse(response => response.url().includes('/api/parts-share/') &&
        response.headers()['content-type'] === 'application/pdf' && response.ok()),
      page.evaluate(()=>window.dispatchEvent(new Event('focus'))),
    ]);
    await page.waitForFunction(()=>!document.querySelector('dialog'));
    assert.equal(sharedActions.filter(a=>a.action==='download').length,downloadsBefore+1,'Sign-in resumes download');
    shareAccess='sign-in';
    shareLocked=true;
    await page.goto('https://example.test/parts-share/'+'a'.repeat(64));
    await page.waitForFunction(()=>document.body.innerText.includes('Shared by Example Agricultural'));
    assert.equal(await page.$('input[type=password]'),null,'Welcome screen appears before the password prompt');
    await click('Open');
    await page.screenshot({path:path.join(output,'shared-parts-protected-landing.png')});
    await page.waitForSelector('input[type=password]');
    assert.equal(await page.$('tbody tr'),null,'Locked links do not render parts');
    assert.ok(await page.$eval('dialog',d=>d.scrollHeight<=d.clientHeight+2),'Password modal fits on desktop');
    await page.screenshot({path:path.join(output,'parts-password-desktop.png')});
    await page.setViewport({width:390,height:740});
    assert.ok(await page.$eval('dialog',d=>d.scrollWidth<=d.clientWidth+2&&d.scrollHeight<=d.clientHeight+2),'Password modal fits on phone');
    await page.screenshot({path:path.join(output,'parts-password-phone.png')});
    const accessDark=await page.addStyleTag({content:':root{--app-text:#e1eee6;--app-muted:#b6c9be;--app-surface:#15251d;--app-surface-soft:#1d3025;--app-line:#375345;--app-accent:#23775b}'});
    await page.screenshot({path:path.join(output,'parts-password-dark.png')});
    await accessDark.evaluate(el=>el.remove());
    await page.setViewport({width:1440,height:900});
    await page.type('input[type=password]','wrong-password');
    await page.$eval('dialog form',form=>form.requestSubmit());
    await page.waitForFunction(()=>document.body.innerText.includes('The password is incorrect.'));
    assert.equal(await page.$('tbody tr'),null);
    await page.$eval('input[type=password]',el=>{el.select();});
    await page.type('input[type=password]','stale-form-state');
    await click('Show password');
    assert.equal(await page.$eval('input[autocomplete=current-password]',el=>el.type),'text');
    await click('Hide password');
    await page.setViewport({width:1440,height:900});
    await page.screenshot({path:path.join(output,'parts-link-password-modal.png')});
    // Password managers may fill the DOM without dispatching React change events.
    await page.$eval('input[name=linkPassword]',el=>{el.value='example-password';});
    await page.$eval('dialog form',form=>form.requestSubmit());
    await page.waitForSelector('tbody tr');
    assert.equal(await page.$('dialog'),null,'Successful unlock opens the list directly');
    assert.deepEqual(errors, []);
    console.log(
      "Parts network UI: table, contact, CSV review/import, membership cancellation, phone and dark mode passed.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
