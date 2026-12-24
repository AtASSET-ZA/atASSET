const {test}=require('node:test');
const assert=require('node:assert/strict');
const {groupMapPins}=require('./helpers/load-ts.cjs')('app/asset-map/map-groups.ts');

test('groups overlapping pins across cell boundaries and separates them on zoom',()=>{
  const items=[{x:45,y:51},{x:53,y:56},{x:120,y:120}];
  const [a,b,c]=items;
  assert.deepEqual(groupMapPins(items,p=>p),[[a,b],[c]]);
  assert.deepEqual(groupMapPins(items,p=>p,b),[[b,a],[c]]);
  assert.deepEqual(groupMapPins(items,p=>({x:p.x*10,y:p.y*10})),[[a],[b],[c]]);
});
test('every asset at one shed stays selectable with the active asset first',()=>{
  const fleet=Array.from({length:5000},(_,id)=>({id,x:15,y:-12}));
  const groups=groupMapPins(fleet,p=>p,fleet[2000]);
  assert.equal(groups.length,1);
  assert.equal(groups[0][0],fleet[2000]);
  assert.equal(new Set(groups[0]).size,fleet.length);
});
