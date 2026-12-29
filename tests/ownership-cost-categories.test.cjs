const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const ts = require('typescript');
const {PGlite} = require('@electric-sql/pglite');

function load(name, dependencies) {
  const module = {exports:{}};
  const js = ts.transpileModule(readFileSync('lib/' + name + '.ts', 'utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022}}).outputText;
  new Function('require', 'module', 'exports', js)(key => dependencies[key], module, module.exports);
  return module.exports;
}

test('All costs and individual category selections stay in sync', () => {
  const {costCategories, allCostCategoriesSelected, toggleCostCategory, categorySummary} = load('cost-categories', {});
  const ids = costCategories.map(category => category.value);
  const withoutRepairs = ids.filter(id => id !== 'repair');

  for (const all of [['all'], ids]) {
    assert.equal(allCostCategoriesSelected(all), true);
    assert.equal(categorySummary(all), 'All costs');
    assert.deepEqual(toggleCostCategory(all, 'repair'), withoutRepairs);
  }
  assert.equal(allCostCategoriesSelected(withoutRepairs), false);
  assert.deepEqual(toggleCostCategory(withoutRepairs, 'repair'), ['all']);
  assert.deepEqual(toggleCostCategory(['repair'], 'repair'), []);
  assert.equal(allCostCategoriesSelected([]), false);
  assert.deepEqual(toggleCostCategory([], 'repair'), ['repair']);
});

async function withBudgetLedger(run) {
  const db = new PGlite();
  const query = async (sql, params) => {
    const result = params ? await db.query(sql,params) : (await db.exec(sql)).at(-1);
    return {...result,rowCount:result.rows.length};
  };
  const deps = {'./budget-tracking':load('budget-tracking',{}),'./db':{getDb:() => ({query,connect:async()=>({query,release(){}})})},'./my-invoices':{ensureMyInvoiceTables:async()=>{}},
    './asset-history-schema':{installAssetHistoryTriggers:async()=>{}},'./asset-register-db':{getAssetRegisterItemById:async()=>({})}};
  deps['./financial-asset-history'] = load('financial-asset-history',deps);
  deps['./cost-categories'] = load('cost-categories',{});
  deps['./cost-budget-history'] = load('cost-budget-history',deps);
  const api = load('cost-budgets',deps);
  const register = '10000000-0000-4000-8000-000000000001';
  const asset = '20000000-0000-4000-8000-000000000001';
  try {
    await db.exec(`create table asset_registers(id uuid primary key,user_id text,business_name text);
      create table asset_register_items(id uuid primary key,user_id text,title text,register_id uuid);
      create table asset_invoices(user_id text,asset_register_item_id uuid,invoice_date date,cost_category text,total_inc_vat numeric,
        source text,created_by_dealer_user_id text,owner_storage_status text,created_at timestamptz,updated_at timestamptz, subtotal_ex_vat numeric, vat_amount numeric,
        id uuid default gen_random_uuid(), supplier_name text, invoice_number text, historical_asset_id uuid, notes text);`);
    await query('insert into asset_registers values ($1,$2,$3)', [register,'owner','Farm']);
    await query('insert into asset_register_items values ($1,$2,$3,$4)',[asset,'owner','JCB',register]);
    await run({api, register, asset, query, db});
  } finally {await db.close();}
}

test('budget suggestions respect calendar boundaries, VAT, ownership, approval, filters and missing history', async () => {
  await withBudgetLedger(async ({api, register, asset, query}) => {
    // The first day of February in Johannesburg is still January in UTC.
    const now = new Date('2024-01-31T22:01:00Z');
    const truck = '20000000-0000-4000-8000-000000000002';
    await query('insert into asset_register_items values ($1,$2,$3,$4)',[truck,'owner','Truck',register]);
    for (const [id, day, gross, source, dealer, storage] of [
      [asset,'2023-01-31',50000], [asset,'2023-02-01',1150], [asset,'2024-01-31',2300],
      [asset,'2024-01-04',1150,'fuel_slip'], [asset,'2024-02-01',50000],
      [asset,'2023-12-31',50000,'manual','dealer','pending'],
      [truck,'2023-11-01',1150,'manual','dealer','approved'], [truck,'2024-01-01',575],
    ]) {
      await query('insert into asset_invoices(user_id,asset_register_item_id,invoice_date,cost_category,total_inc_vat,source,created_by_dealer_user_id,owner_storage_status,subtotal_ex_vat) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
        ['owner',id,day,'repair',gross,source||'manual',dealer||null,storage||'owner',Math.round(gross/1.15)]);
    }
    const suggest = (ids,shared,params={}) => api.suggestCostBudgets('owner',ids,shared,
      {period:'monthly',includeVat:false,includeFuelSlipCosts:false,...params},now);
    const history = [{assetId:asset,total:3000,months:12}];
    assert.deepEqual(await suggest([asset],false),[{assetId:asset,amount:250,months:12,projected:false,history}]);
    assert.equal((await suggest([asset],false,{includeVat:true}))[0].amount,287.5);
    assert.equal((await suggest([asset],false,{includeFuelSlipCosts:true,categories:['fuel']}))[0].amount,1000);
    assert.deepEqual(await suggest([asset],false,{includeFuelSlipCosts:true,categories:['fuel'],period:'annual'}),[]);
    assert.deepEqual(await suggest([asset,truck],true,{includeFuelSlipCosts:true,categories:['fuel']}),[]);
    const [shared] = await suggest([asset,truck],true,{period:'annual'});
    assert.deepEqual({...shared,history:shared.history.sort((a,b)=>b.months-a.months)},
      {assetId:null,amount:9000,months:3,projected:true,history:[...history,{assetId:truck,total:1500,months:3}]});
    const separate = await suggest([asset,truck],false);
    assert.deepEqual(separate.map(x=>x.amount).sort((a,b)=>a-b),[250,500]);
    assert.deepEqual(await suggest([asset],false,{period:'annual'}),[{assetId:asset,amount:3000,months:12,projected:false,history}]);
    await assert.rejects(suggest([asset,asset],true),/ASSET_INVALID/);
    await assert.rejects(suggest([asset],false,{categories:['bogus']}),/CATEGORY_INVALID/);
    await assert.rejects(api.suggestCostBudgets('stranger',[asset],false,{period:'monthly'},now),/NOT_FOUND/);
    assert.equal((await query('select count(*)::int as count from asset_cost_budgets')).rows[0].count,0);
  });
});

test('register and category budgets count incurred costs once and exclude pending dealer records', async () => {
  await withBudgetLedger(async ({api, register, asset, query, db}) => {
    const date = api.currentCostBudgetPeriodWindow('annual').start;
    for (const [category,amount,dealer] of [['repair',5000,null],['insurance',1000,null],['service',800,'dealer']]) {
      await query('insert into asset_invoices values ($1,$2,$3,$4,$5,$6,$7,$8,now(),now())',['owner',asset,date,category,amount,'manual',dealer,dealer?'pending':'owner']);
    }
    const options={period:'annual',amount:60000};
    const overall = await api.createCostBudget('owner', {...options, assetId: asset}, {});
    const repairs = {...options, assetId: asset, categories: ['service', 'repair']};
    const service = await api.createCostBudget('owner', repairs, {});
    assert.equal(overall.includeVat, true);
    assert.equal(overall.spent, 6000);
    assert.equal(service.spent, 5000);
    assert.equal(service.remaining, 55000);
    await assert.rejects(api.createCostBudget('owner', {...repairs, categories:['repair','service']}, {}), /DUPLICATE/);
    for (const scope of [{}, {registerId: register}]) {
      await assert.rejects(api.createCostBudget('owner', {...options, ...scope}, {}), /ASSET_INVALID/);
      await assert.rejects(api.updateCostBudget('owner', service.id, {...options, ...scope}, {}), /NOT_FOUND/);
    }

    await query("update asset_invoices set vat_amount=150 where cost_category='repair'");
    await query("update asset_invoices set subtotal_ex_vat=950 where cost_category='insurance'");
    const net = await api.updateCostBudget('owner', overall.id, {...options, assetId:asset, includeVat:false, amount:5900}, {});
    assert.equal(net.includeVat, false);
    assert.equal(net.spent, 5800);
    assert.equal(net.remaining, 100);
    assert.equal(net.status, 'approaching');
    const reopened = (await api.listCostBudgetsWithProgress('owner')).find(b => b.id === overall.id);
    assert.equal(reopened.includeVat, false);
    const retained = await api.updateCostBudget('owner', overall.id, {...options, assetId:asset}, {});
    assert.equal(retained.spent, 5800);
    const gross = await api.updateCostBudget('owner', overall.id, {...options, assetId:asset, includeVat:true}, {});
    assert.equal(gross.spent, 6000);
    const netInsurance = await api.createCostBudget('owner', {...options,assetId:asset,categories:['insurance'],includeVat:false}, {});
    assert.equal(netInsurance.spent, 950);

    const truck = '20000000-0000-4000-8000-000000000002';
    await query('insert into asset_register_items values ($1,$2,$3,$4)', [truck,'owner','Truck',null]);
    await query('insert into asset_invoices values ($1,$2,$3,$4,$5,$6,null,$7,now(),now())',
      ['owner',truck,date,'repair',4000,'manual','owner']);
    const fleet = {...options,groupName:'Delivery fleet',groupAssetIds:[asset,truck,asset]};
    const combined = await api.createCostBudget('owner', fleet, {});
    assert.equal(combined.assetTitle, 'Delivery fleet');
    assert.equal(combined.spent, 10000);
    const asOf=new Date(date+'T09:00:00Z');
    assert.equal(await api.membershipEstimate('owner',combined,[asset],asOf),null);
    const lastYear=Number(date.slice(0,4))-1;
    await query('insert into asset_invoices values ($1,$2,$3,$4,$5,$6,null,$7,now(),now())',
      ['owner',truck,lastYear+'-05-12','repair',3650,'manual','owner']);
    const days=(Date.UTC(lastYear+2,0,1)-Date.UTC(lastYear+1,0,1))/86400000;
    assert.equal(await api.membershipEstimate('owner',combined,[asset],asOf),
      Math.round((60000-4000-3650*(days-1)/days)*100)/100);
    assert.equal(await api.membershipEstimate('other',combined,[asset],asOf),null);
    assert.deepEqual(combined.members.map(member => member.spent), [6000,4000]);
    assert.equal((await api.listCostBudgetsWithProgress('owner')).find(b => b.id === overall.id).spent, 6000);
    assert.equal((await api.updateCostBudget('owner',combined.id,{...fleet,categories:['insurance']},{})).spent, 1000);
    await assert.rejects(api.createCostBudget('other', fleet), /ASSET_NOT_FOUND/);
    await assert.rejects(api.createCostBudget('owner', {...fleet,groupAssetIds:[asset,asset]}), /ASSET_INVALID/);

    // A register budget saved before the asset-only flow still counts eligible costs.
    const legacy = await query(`insert into asset_cost_budgets
      (user_id, register_id, period, amount, warning_percent, categories)
      values ('owner', $1, 'annual', 60000, 80, array['repair','service']) returning id`, [register]);
    const legacyId = legacy.rows[0].id;
    const existing = (await api.listCostBudgetsWithProgress('owner')).find(budget => budget.id === legacyId);
    assert.equal(existing.spent, 5000);
    const input = {...options, registerId: register, categories: ['insurance']};
    await assert.rejects(api.updateCostBudget('another', legacyId, input, {}), /NOT_FOUND/);
    const updated = await api.updateCostBudget('owner', legacyId, input, {});
    assert.equal(updated.spent, 1000);

    // Entry pages use the same scoping, net/gross amounts and dates as the group total.
    const individual = (id, ids) => api.listBudgetCostEntries('owner',netInsurance.id,id,1,ids);
    assert.equal(await individual(asset,[truck]),null);
    assert.equal(await individual(truck,[truck]),null);
    assert.deepEqual((await individual(asset,[asset])).entries.map(row=>row.amount),[950]);
    const entries = (ids, page = 1) => api.listBudgetCostEntries('owner', combined.id, asset, page, ids);
    assert.equal(await entries([asset]), null, 'must have access to every group member');
    assert.equal(await api.listBudgetCostEntries('other', combined.id, asset, 1, null), null);
    assert.equal(await api.listBudgetCostEntries('owner', legacyId, asset, 1, null), null);
    assert.deepEqual((await api.listBudgetCostEntries('owner',combined.id,truck,1,null)).entries, []);
    assert.deepEqual((await entries(null)).entries.map(row => row.category), ['Insurance']);
    const period = api.currentCostBudgetPeriodWindow('monthly');
    await query(`insert into asset_invoices(user_id,asset_register_item_id,invoice_date,cost_category,
        total_inc_vat,subtotal_ex_vat,source,created_by_dealer_user_id,owner_storage_status,supplier_name,invoice_number)
      values ('owner',$1,$2,'other',115,100,'fuel_slip',null,null,'Fuel stop','S1'),
             ('owner',$1,$2,'service',23,20,'manual','dealer','approved','Depot','A1'),
             ('owner',$1,$2,'service',-11.50,-10,'manual',null,null,'Depot','C1'),
             ('owner',$1,$2,'service',130,110,'manual','dealer','pending','Hidden','P1'),
             ('owner',$1,$3,'service',140,120,'manual',null,null,'Next month','N1'),
             ('other',$1,$2,'service',150,130,'manual',null,null,'Another owner','X1')`,[asset,period.start,period.end]);
    const scope = {...fleet,period:'monthly',categories:['service','fuel'],includeVat:false};
    const netFleet = await api.updateCostBudget('owner',combined.id,{...scope,includeFuelSlipCosts:true},{});
    assert.deepEqual(netFleet.byCategory.map(c=>[c.id,c.spent]),[['fuel',100],['service',10]]);
    assert.equal(await api.listBudgetCostEntries('owner',combined.id,'all',1,[asset],'service'), null);
    const services = await api.listBudgetCostEntries('owner',combined.id,'all',1,[asset,truck],'service');
    assert.equal(services.total,2);
    assert.equal(services.entries.reduce((sum,c)=>sum+c.amount,0),10);
    const report = (await api.listCostBudgetsWithProgress('owner',{details:true})).find(b=>b.id===combined.id);
    assert.equal(report.entries.length,3);
    assert.equal(report.entries.reduce((sum,c)=>sum+c.amount,0),netFleet.spent);
    const netPage = await entries([asset,truck]);
    assert.equal(netPage.periodKey, period.key);
    assert.equal(netPage.revision, netFleet.revision);
    assert.equal(netPage.hasMore,false);
    assert.deepEqual(netPage.entries.map(row => [row.invoiceNumber,row.category,row.amount]).sort(),
      [['A1','Services',20],['C1','Services',-10],['S1','Fuel slips',100]]);
    assert.equal(netPage.entries.reduce((total,row) => total + row.amount,0),netFleet.spent);
    await api.updateCostBudget('owner',combined.id,{...scope,includeFuelSlipCosts:false,includeVat:true},{});
    assert.deepEqual((await entries(null)).entries.map(row=>row.amount).sort((a,b)=>a-b),[-11.5,23]);
    await query(`insert into asset_invoices(user_id,asset_register_item_id,invoice_date,cost_category,total_inc_vat)
      select 'owner',$1,$2::date+1,'service',1 from generate_series(1,24)`,[asset,period.start]);
    const first = await entries(null);
    const second = await entries(null,2);
    assert.equal(first.entries.length,25);
    assert.equal(first.total,26);
    assert.equal(second.total,26);
    assert.equal(first.pageSize,25);
    assert.equal(first.hasMore,true);
    assert.equal(second.entries.length,1);
    assert.equal(second.hasMore,false);
    assert.ok(first.entries[0].date > second.entries[0].date);
    assert.equal(new Set(first.entries.concat(second.entries).map(entry => entry.id)).size,26);
    assert.deepEqual((await entries(null,3)).entries,[]);
  });
});
