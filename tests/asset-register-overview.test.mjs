import { assertNoWebsiteReflow } from './helpers/site-layout-audit.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function read(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
}

const page = read('app/asset-register/page.tsx');
const overview = read('app/asset-register/asset-register-overview.tsx');
const styles = read('app/asset-register/asset-register-overview.module.css');

test('Asset Register mounts the quick overview for owner and dealer register workspaces', () => {
  assert.match(page, /import AssetRegisterOverview from "\.\/asset-register-overview"/);
  assert.ok((page.match(/<AssetRegisterOverview \/>/g) ?? []).length >= 4);
  assert.match(page, /<DealerRegisterGateway/);
});

test('quick overview reuses the existing Asset Register alert payload', () => {
  assert.match(overview, /buildAssetRegisterApiUrl\(registerIdFromLocation\(window.location\)\)/);
  assert.match(overview, /fetch\(registerUrl/);
  assert.match(overview, /latestIssueNoteStatus/);
  assert.match(overview, /maintenanceAlert/);
  assert.match(overview, /licenseRenewalAlert/);
  assert.match(overview, /openPartnerNote/);
  assert.match(overview, /latestMaintenanceStatus/);
  assert.match(overview, /status === 'overdue' \|\| status === 'due'/);
  assert.match(overview, /sectionForAlert\(maintenance\.computedStatus\)/);
  assert.match(overview, /sectionForAlert\(licence\.computedStatus\)/);
});

test('umbrella member alerts stay visible without expanding the umbrella', () => {
  assert.match(overview, /group\.members\.forEach/);
  assert.match(overview, /umbrellaByAssetId\.set\(member\.assetId, group\.name\)/);
  assert.doesNotMatch(overview, /Standalone asset/);
  assert.match(overview, /assetId: asset\.id/);
});

test('Overview and Assets switch sits under summary cards and keeps Assets as the safe default', () => {
  assert.match(overview, /document\.querySelector<HTMLElement>\(`\.\$\{registerStyles\.toolbar\}`\)/);
  assert.match(overview, /parent\.insertBefore\(host, toolbar\)/);
  assert.match(overview, /createPortal\(/);
  assert.match(overview, /useState<RegisterContentView>\('assets'\)/);
  assert.match(overview, /<strong>Overview<\/strong>/);
  assert.match(overview, /<strong>Assets<\/strong>/);
  assert.match(overview, /overviewViewIcon\(\)/);
  assert.match(overview, /assetsViewIcon\(\)/);
  assert.match(overview, /REGISTER_VIEW_STORAGE_KEY/);
  assert.match(overview, /window\.sessionStorage\.setItem/);
  assert.match(styles, /\.viewSwitch/);
  assert.match(styles, /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(styles, /\.viewSwitchButtonActive/);
  assert.match(styles, /\.viewSwitchIcon/);
  assert.match(styles, /\.viewSwitchCopy/);
});

test('switching views updates the existing asset workspace immediately without rewriting it', () => {
  assert.match(overview, /function syncAssetViewSiblings/);
  assert.match(overview, /host\.nextElementSibling/);
  assert.match(overview, /sibling\.hidden = true/);
  assert.match(overview, /assetRegisterOverviewManaged/);
  assert.match(overview, /syncAssetViewSiblings\(portalHost, nextView === 'assets'\)/);
  assert.match(overview, /activeView === 'assets'/);
  assert.match(overview, /activeView === 'overview'/);
  assert.match(overview, /restoreManagedAssetViewSiblings/);
});

test('overview starts directly with asset update cards and avoids extra heading or pill-heavy chrome', () => {
  assert.doesNotMatch(overview, /Needs attention &amp; coming up/);
  assert.doesNotMatch(overview, /Maintenance, licence renewals and notes across standalone assets/);
  assert.doesNotMatch(overview, /overviewHeader/);
  assert.doesNotMatch(overview, /overviewSummary/);
  assert.doesNotMatch(overview, /overviewEyebrow/);
  assert.doesNotMatch(overview, /cardBadges/);
  assert.doesNotMatch(overview, /typeBadge/);
  assert.doesNotMatch(overview, /umbrellaBadge/);
  assert.doesNotMatch(overview, /statusBadge/);
  assert.doesNotMatch(styles, /text-transform:\s*uppercase/);
  assert.doesNotMatch(overview, /className=\{styles\.cardContext\}/);
  assert.match(overview, /<section className=\{styles\.overview\} aria-label="Asset Register overview">/);
});

test('view switch communicates useful counts without bringing the pill strip back', () => {
  assert.match(overview, /overviewSwitchDetail/);
  assert.match(overview, /assetSwitchDetail/);
  assert.match(overview, /attentionCount === 1 \? 's' : ''/);
  assert.match(overview, /Loading register…/);
  assert.doesNotMatch(styles, /\.viewSwitchCount/);
});

test('Overview hides the asset workspace and uses the Assets tab for navigation', () => {
  assert.match(overview, /syncAssetViewSiblings\(portalHost, activeView === 'assets'\)/);
  assert.match(overview, /sibling\.hidden = true/);
  assert.match(overview, /sibling\.style\.setProperty\('display', 'none', 'important'\)/);
  assert.match(overview, /assetRegisterOverviewDisplayPriority/);
  assert.match(overview, /restoreManagedAssetViewElement/);
  assert.match(overview, /style\.removeProperty\('display'\)/);
  assert.doesNotMatch(overview, />Go to assets</);
  assert.match(overview, /onClick=\{\(\) => selectView\('assets'\)\}/);
  assert.doesNotMatch(overview, /INITIAL_VISIBLE_ITEMS/);
  assert.doesNotMatch(overview, /showMoreButton/);
  assert.doesNotMatch(overview, /Show \d+ more/);
});

test('overview uses the Shared Assets card layout and Documents Open control', () => {
  const card = read('components/asset-register/RegisterUpdateCard.tsx');
  assert.match(overview, /<RegisterUpdateCard/);
  assert.match(read('components/asset-register/SharedRegisterMessages.tsx'), /<RegisterUpdateCard/);
  for (const name of ['frame', 'card', 'icon', 'body', 'heading', 'metadata', 'actions']) {
    assert.ok(card.includes(`shared.${name}`), `Both views should use the Shared Assets ${name} style`);
  }
  assert.doesNotMatch(overview, /styles\.inlineStatus|styles\.updateLabel/);
  assert.match(overview, /title=\{item.assetTitle\}/);
  assert.match(card, /<h2>\{title\}<\/h2>/);
  assert.match(card, /className=\{documents.disclosureAction\}/);
  assert.match(overview, /closeLabel="Close overview message"/);
  assert.ok(card.includes('aria-haspopup={navigates ? undefined : "dialog"}'), "Only dialog buttons announce a popup");
  assertNoWebsiteReflow(styles);
  assert.match(overview, /Checking the register/);
  assert.match(overview, /Overview unavailable/);
  assert.match(overview, /No open updates to show/);
});


test('Clear persists acknowledgements through the matching existing endpoint and surfaces failures', async () => {
  const { default: ts } = await import('typescript');
  const parsed = ts.createSourceFile('overview.tsx', overview, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const handler = parsed.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'clearOverviewItem');
  assert.ok(handler);
  const compiled = ts.transpileModule(handler.getText(parsed), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const calls = [];
  let response = { ok: true, json: async () => ({ ok: true }) };
  const clear = new Function('fetch', compiled + '; return clearOverviewItem;')(async (url, init) => {
    calls.push({ url, ...init, body: JSON.parse(init.body) });
    return response;
  });
  for (const [id, category, url] of [
    ['problem:p1', 'problem', '/api/asset-issue-notes/p1'],
    ['note:n1', 'note', '/api/asset-notes/n1'],
    ['maintenance:m1', 'maintenance', '/api/maintenance/m1/alert'],
    ['maintenance-update:u1', 'maintenance', '/api/asset-maintenance-status/u1'],
    ['licence:l1', 'licence', '/api/asset-register/license-alert'],
  ]) {
    await clear({ id, category, assetId: 'asset-1', renewalDate: '2026-10-01' });
    const request = calls.at(-1);
    assert.equal(request.url, url);
    assert.equal(request.method, 'PATCH');
    assert.equal(request.credentials, 'include');
    assert.deepEqual(request.body, category === 'licence'
      ? { status: 'noted', assetId: 'asset-1', renewalDate: '2026-10-01' }
      : { status: 'noted' });
  }
  response = { ok: false, json: async () => ({ ok: false, error: 'Access denied' }) };
  await assert.rejects(clear({ id: 'problem:p1', category: 'problem' }), /Access denied/);
  response = { ok: true, json: async () => ({ ok: false }) };
  await assert.rejects(clear({ id: 'problem:p1', category: 'problem' }), /could not be cleared/);
});

test('all outstanding messages for each asset appear once, newest first, including older register payloads', async () => {
  const {default:ts}=await import('typescript');
  const file=ts.createSourceFile('overview.tsx',overview,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  const fn=file.statements.filter(n=>ts.isFunctionDeclaration(n) && ['buildOverviewItems','text','dateLabel'].includes(n.name?.text));
  const code=ts.transpileModule(fn.map(n=>n.getText(file)).join('\n'),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
  const build=new Function(code+';return buildOverviewItems')();
  const note=(id,day)=>({id,noteText:'Question '+id,partnerBusinessName:'Farm',createdAtIso:'2026-12-0'+day});
  const first=note('one',1),second=note('two',2);
  const asset={id:'a',title:'Tractor',openPartnerNote:second};
  const updates=build([{...asset,openPartnerNotes:[first,second,{...note('read',3),notedAtIso:'2026-12-03'}]}],[]);
  assert.deepEqual(updates.map(n=>[n.id,n.assetTitle,n.headline]),[['note:two','Tractor','Note from Farm'],['note:one','Tractor','Note from Farm']]);
  assert.deepEqual(build([asset],[]).map(n=>n.id),['note:two']);
  assert.deepEqual(build([{...asset,openPartnerNotes:[]}],[]),[]);
});

test('overview ignores old budget alerts, routes other updates and never acknowledges on open', async () => {
  const {default: ts} = await import('typescript');
  const file = ts.createSourceFile('overview.tsx', overview, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const functions = file.statements.filter(node => ts.isFunctionDeclaration(node));
  const code = ts.transpileModule(functions.filter(fn => fn.name?.text !== 'AssetRegisterOverview')
    .map(fn => fn.getText(file)).join('\n'), {compilerOptions: {target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React}}).outputText;
  const links = [], calls = [];
  const [build, direct, clear] = new Function('window', 'maintenanceUnit', code+';return [buildOverviewItems, directAction, clearOverviewItem]')(
    {location: {href:'https://example.org/asset-register?registerId=farm&action=dispose&convertedAssetId=old', assign: url => links.push(url)}}, () => 'hours');
  const asset = {id:'a&1', title:'Tractor', issueNoteStatuses:[{id:'p'}, {id:'p'}, {id:'q'}, {id:'read', notedAtIso:'yesterday'}],
    maintenanceAlerts:['due', 'overdue', 'cancelled', 'done'].map(computedStatus => ({
      id:computedStatus+'#1', computedStatus, currentUsage:0, dueUsage:10, maintenanceType:'service'
    })),
    maintenanceStatuses:[{id:'s'}, {id:'t'}],
    licenseRenewalAlert:{id:'lic', computedStatus:'due_soon'},
    openPartnerNotes:[{id:'n', partnerType:'finance', noteText:'Payment'}, {id:'doc', partnerType:'insurance', noteText:'Policy'}]};
  const actions = {byAsset:new Map([[asset.id, {open:(...args)=>calls.push(args), estimate:'details', suggestion:true}]]),
    owner:true, budgets:[{id:'b&1', assetId:asset.id, status:'over_budget'}, {id:'other',assetId:'out-of-scope'}]};
  const items = build([asset], [{name:'Farm', members:[{assetId:asset.id}]}], actions);
  assert.deepEqual(items.map(i=>i.area).sort(), [
    'Financial',...Array(6).fill('Maintenance'),'Paperwork','Paperwork','Valuations','Valuations'
  ]);
  assert.ok(items.every(i=>i.umbrellaName==='Farm'));
  const find = id => items.find(i=>i.id===id);
  assert.match(find('maintenance:due#1').meta, /Current 0 hours/);
  for(const id of ['problem:q','licence:lic','suggestion:a&1','estimate:a&1','maintenance:due#1']) direct(find(id), actions)();
  assert.deepEqual(calls,[['problem','q'],['licence','lic'],['suggestion',asset.id],['estimate',asset.id]]);
  assert.deepEqual(links,['/maintenance?assetId=a%261&maintenanceId=due%231']);
  assert.equal(direct(find('maintenance:due#1'), {...actions, owner:false}), null);
  assert.equal(direct(find('problem:q'), null), null);
  assert.equal(direct(find('note:n'), actions), null);
  actions.byAsset.get(asset.id).correction = {id:'c', valuation:true, headline:'Review proposed replacement price'};
  const correction = build([asset], [], actions).find(item => item.id === 'correction:c');
  assert.equal(correction.area, 'Valuations');
  direct(correction, actions)();
  assert.equal(links.at(-1), '/asset-register?registerId=farm&assetId=a%261&action=review-update#asset-card-a%261');
  assert.equal(items.some(item => item.id.startsWith('budget:')), false);
  assert.equal(find('note:n').area, 'Financial');
  await assert.rejects(clear(correction), /Review this update/);
  assert.equal(build([{...asset, issueNoteStatuses:[],latestIssueNoteStatus:{id:'old'}}],[]).some(i=>i.category==='problem'),false);
});

test('manual duplicate guidance matches serials in the destination register only', async () => {
  const {default:ts} = await import('typescript');
  const source = read('app/asset-register/asset-register-client.tsx');
  const fn = source.slice(source.indexOf('function matchingSerial('),source.indexOf('function assetNeedsEstimateAttention('));
  const match = new Function(ts.transpile(fn)+'; return matchingSerial;')();
  const rows = [{registerId:'fleet',serialNumber:' abc001 '},{registerId:'farm',serialNumber:'ABC001'}];
  assert.equal(match(rows,'farm',' aBc001 '), rows[1]);
  assert.equal(match(rows,'other','ABC001'), undefined);
  assert.equal(match(rows,'fleet','abc1'), undefined);
  assert.equal(match(rows,'fleet',' '), undefined);
});

test('confirmed removals update the full Assets count and source register without a reload', async () => {
  const {default: ts} = await import('typescript');
  const client = read('app/asset-register/asset-register-client.tsx');
  const handler = client.slice(client.indexOf('  async function handleDeleteAsset('), client.indexOf('  function stageDisposalDocuments('));
  const listener = overview.slice(overview.indexOf('    const removeAsset ='), overview.indexOf("    window.addEventListener('focus'"));
  const compile = source => ts.transpile(source, {target:ts.ScriptTarget.ES2022});
  const window = new EventTarget();
  let rows = [{id:'one', registerId:'A'}, {id:'two', registerId:'A'}, {id:'three', registerId:'B'}];
  let all = [...rows];
  let registers = [{id:'A',assetCount:2},{id:'B',assetCount:1}];
  const overviewRequest = {current:null};
  let reloads = 0;
  new Function('window','setAssets','overviewRequest','loadOverview',compile(listener))(
    window, update => {all = update(all);}, overviewRequest, () => reloads++);
  const noop = () => {};
  const run = async (id, ok, mode) => {
    const scope = {
      window, assets:rows, setAssets:update => {rows = update(rows);},
      setAssetRegisters:update => {registers = update(registers);}, setActiveRegister:noop,
      disposalCandidateAsset:null, editingAssetId:null, activeAsset:null, projectionAsset:null, deleteConfirmation:'DELETE',
      disposalTransferAvailable:()=>false, requiresDisposalFeedback:()=>false, disposalSaveBody:()=>({}),
      ownerFetch:async()=>({ok,json:async()=>({ok,mode})}), setBusyDeleteId:noop,
      setDisposalEditError:noop, setNotice:noop, setDisposalSuccess:noop,
    };
    const remove = new Function(...Object.keys(scope), compile(handler)+';return handleDeleteAsset;')(...Object.values(scope));
    return remove(id,{reason:mode==='deleted'?'mistake_duplicate':'scrapped',documents:[]});
  };
  assert.equal(await run('one',false,'disposed'),false);
  assert.equal(all.length,3);
  assert.equal(await run('one',true,'disposed'),true);
  assert.deepEqual(all.map(asset=>asset.id),['two','three']);
  assert.deepEqual(registers.map(r=>r.assetCount),[1,1]);
  assert.equal(reloads,0);
  overviewRequest.current = {};
  assert.equal(await run('two',true,'deleted'),true);
  assert.deepEqual(all.map(asset=>asset.id),['three']);
  assert.deepEqual(registers.map(r=>r.assetCount),[0,1]);
  assert.equal(reloads,1);
});
