// Bucket the projected centres, checking adjacent buckets across cell boundaries.
// Keep the active asset at its exact coordinates even inside a large group.
export function groupMapPins<T>(items: T[], project: (item:T)=>{x:number;y:number}, active?:T) {
  const buckets = new Map<string, {x:number;y:number;items:T[]}>();
  const groups:T[][] = [];
  function add(item:T) {
    const {x,y} = project(item);
    const col = Math.floor(x/46), row = Math.floor(y/52);
    for(let i=col-1;i<=col+1;i++) {
      for(let j=row-1;j<=row+1;j++) {
        const near=buckets.get(i+','+j);
        if(near && Math.abs(x-near.x)<46 && Math.abs(y-near.y)<52) {
          near.items.push(item);
          return;
        }
      }
    }
    const group=[item];
    buckets.set(col+','+row,{x,y,items:group});
    groups.push(group);
  }
  if(active) add(active);
  for(const item of items) if(item!==active) add(item);
  return groups;
}
