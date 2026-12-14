type ProgressTile = {title:string; state:string; caption:string; review?:string; field?:string};

export function completionPercentage(complete:number,total:number) {
  return total ? Math.round(100*complete/total) : 0;
}

export function paperworkProgress<T extends ProgressTile>(tiles:T[]) {
  const applicable = tiles.filter(tile=>tile.state!=='optional' && tile.title!=='Notes' && tile.title!=='Documents' && tile.title!=='Claims history');
  const pending = applicable.filter(tile=>tile.state==='partial' || tile.state==='ready');
  const waiting = applicable.filter(tile=>tile.state==='deferred');
  const review = applicable.find(tile=>tile.review);
  const next = review ?? pending[0] ?? waiting[0];
  const complete = applicable.filter(tile=>tile.state==='complete').length;
  return {complete,total:applicable.length,percent:completionPercentage(complete,applicable.length),pending,waiting,next,review};
}
