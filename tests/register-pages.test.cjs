const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const ts = require('typescript');
const {PGlite} = require('@electric-sql/pglite');
const {REGISTER_BATCH,loadRegisterPages} = require('./helpers/load-ts.cjs')('lib/register-pages.ts');

test('5000 active records have consistent ordered pages, including tied dates and an edit during loading', async () => {
  const db = new PGlite();
  const id = '00000000-0000-0000-0000-000000000001';
  const other = '00000000-0000-0000-0000-000000000002';
  try {
    await db.exec(`CREATE TABLE asset_register_items(id int PRIMARY KEY, user_id text, register_id uuid,
      lifecycle_state text, created_at timestamptz, updated_at timestamptz, title text);
      INSERT INTO asset_register_items SELECT i,'owner','${id}','active',now(),null,'Vehicle '||i FROM generate_series(1,5000) i;
      INSERT INTO asset_register_items VALUES (5001,'owner','${id}','removed'),(5002,'foreign','${id}','active'),(5003,'owner','${other}','active');`);
    const source = ts.createSourceFile('register.ts',readFileSync('lib/asset-register-db.ts','utf8'),ts.ScriptTarget.Latest,true);
    const fn = source.statements.find(n=>ts.isFunctionDeclaration(n) && n.name?.text==='readRegisterPage');
    const code = ts.transpileModule(fn.getText(source),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
    const mod = {};
    new Function('exports','getDb','getAssetRegisterSchema','resolveColumn','buildSelectList','mapAssetRegisterRow',code)(
      mod,()=>db,async()=>({columnNames:new Set(['lifecycle_state'])}),(_,key)=>key,()=> 'id,title',row=>row);
    const offsets=[];
    const data=await loadRegisterPages(async offset=>{
      offsets.push(offset);
      const {items,total,revision}=await mod.readRegisterPage('owner',[id],REGISTER_BATCH,offset);
      assert.equal(items.length,1000);
      if(offsets.length===1)await db.exec("UPDATE asset_register_items SET title='Edited' WHERE id=5000");
      return {ok:true,items,page:{offset,total,revision}};
    },()=>true);
    assert.deepEqual(offsets,[0,1000,2000,0,1000,2000,3000,4000]);
    assert.equal(data.items[0].title,'Edited');
    assert.deepEqual(data.items.map(row=>row.id),Array.from({length:5000},(_,i)=>5000-i));
    const combined=await mod.readRegisterPage('owner',[id,other],REGISTER_BATCH,5000);
    assert.equal(combined.total,5001);
    assert.equal(combined.items[0].id,5003);
  } finally { await db.close(); }
});

test('refuses duplicates, truncated results, failed pages and stale requests', async () => {
  const batch=offset=>({ok:true,page:{total:1001,revision:'one',offset},
    items:Array.from({length:offset?1:1000},(_,i)=>({id:String(i+offset)}))});
  for (const last of [{...batch(1000),items:[{id:'0'}]}, {...batch(1000),items:[]}, {ok:false,error:'offline'}]) {
    await assert.rejects(loadRegisterPages(async offset=>offset?last:batch(0),()=>true),/changed|offline/);
  }
  await assert.rejects(loadRegisterPages(async offset=>batch(offset),()=>false),/superseded/);
  const small={ok:true,items:[{id:'first'}],groups:[]};
  assert.equal(await loadRegisterPages(async ()=>small,()=>true),small);
});
