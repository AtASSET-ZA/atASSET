const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const ts = require('typescript');
const {PGlite} = require('@electric-sql/pglite');

function load(name, deps) {
  const mod = {exports:{}};
  const source = readFileSync('lib/' + name + '.ts', 'utf8');
  const js = ts.transpileModule(source, {compilerOptions:{target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.CommonJS}}).outputText;
  new Function('require','module','exports',js)(id => deps[id], mod, mod.exports);
  return mod.exports;
}

test('budget dates use Johannesburg windows, revision limits and actual costs without recording alerts', async () => {
  const db = new PGlite();
  try {
    const query = async (sql, params) => params ? db.query(sql,params) : (await db.exec(sql)).at(-1);
    const deps = {'./cost-categories':load('cost-categories',{}),'./budget-tracking':load('budget-tracking',{}),
      './db':{getDb:() => ({query, connect:async () => ({query,release(){}})})},
      './my-invoices':{ensureMyInvoiceTables:async () => {}},
      './asset-history-schema':{installAssetHistoryTriggers:async () => {}},
    };
    deps['./financial-asset-history'] = load('financial-asset-history',deps);
    deps['./cost-budget-history'] = load('cost-budget-history',deps);
    const {ensureCostBudgetTables,listCostBudgetsWithProgress} = load('cost-budgets',deps);
    await db.exec(`
      create table asset_register_items(id uuid primary key,user_id text,title text,register_id uuid);
      create table asset_registers(id uuid primary key,user_id text,business_name text);
      create table asset_invoices(historical_asset_id uuid,user_id text, asset_register_item_id uuid, invoice_date date, total_inc_vat numeric,
        subtotal_ex_vat numeric, vat_amount numeric, source text, cost_category text, created_by_dealer_user_id text,
        owner_storage_status text, updated_at timestamptz, created_at timestamptz);
    `);
    await ensureCostBudgetTables();
    await db.exec(`
      insert into asset_cost_budgets(user_id,period,amount,warning_percent,include_fuel_slip_costs)
        values ('owner','monthly',100,80,false),('owner','annual',500,80,true),('other','monthly',1000,80,true);
      update asset_cost_budget_history set valid_from='2024-02-29 22:00:00+00';
      update asset_cost_budgets set amount=200,revision=2 where user_id='owner' and period='monthly';
      update asset_cost_budget_history set valid_to='2024-03-31 22:00:00+00' where valid_to is not null;
      update asset_cost_budget_history set valid_from='2024-03-31 22:00:00+00' where revision=2;
      insert into asset_invoices(user_id,invoice_date,total_inc_vat,source) values
        ('owner','2024-03-01',70,'manual'),('owner','2024-03-31',50,'manual'),
        ('owner','2024-04-01',160,'manual'),('other','2024-03-01',900,'manual'),('owner','2024-03-04',20,'fuel_slip');
    `);
    const read = (year,month) => listCostBudgetsWithProgress('owner',{dates:{year,month}});
    const march = await read(2024,3);
    assert.deepEqual(march.map(b => [b.periodKey,b.amount,b.spent,b.overBy,b.status,b.closedPeriod]),
      [['2024-03',100,120,20,'over_budget',true]]);
    assert.equal((await read(2024,4))[0].status,'approaching');
    assert.equal((await read(2024,2)).length,0);
    const rows = await read(2024,null);
    assert.equal(rows.length,11);
    assert.equal(rows.find(b => b.period === 'annual').spent,300);
    assert.ok((await read(null,3)).every(b => b.periodKey.endsWith('-03')));
    assert.equal((await db.query("select to_regclass('public.asset_cost_budget_alerts') as retired")).rows[0].retired,null);
    assert.equal((await listCostBudgetsWithProgress('owner')).length,2);
  } finally { await db.close(); }
});
