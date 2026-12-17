export type SummaryAudience=keyof typeof names;
export type SharedReportSource={audience:SummaryAudience;token:string;ids:string[];canDownload:boolean;label:string};

const names={
  Insurer:'Insurance',Financier:'Finance',Accountant:'Accounting',
  'Licence renewal partner':'Licence',Dealer:'Dealer or Supplier',
};

export function isSharedSummaryAudience(audience:unknown):audience is SummaryAudience {
  return typeof audience==='string' && Object.hasOwn(names,audience);
}

// Received registers already assign each asset its current source. Mirror that
// assignment in the request and omit links with no matching visible assets.
export function summaryOptions(reports:SharedReportSource[],visible:Set<string>) {
  const audiences=[...new Set(reports.map(r=>r.audience))];
  return audiences.flatMap(audience=>{
    const group=reports.filter(r=>r.audience===audience);
    const links=group.map(source=>({...source,ids:source.ids.filter(id=>visible.has(id))})).filter(s=>s.ids.length);
    function option(key:string,label:string,selected:SharedReportSource[],totalAssets:number) {
      const sources=selected.map(({token,ids})=>({token,ids}));
      return {key,label,audience,totalAssets,token:selected[0]?.token ?? group[0].token,
        ids:selected.flatMap(s=>s.ids),sources:sources.length>1 ? sources : undefined,
        canDownload:audience!=='Financier' && selected.length>0 && selected.every(s=>s.canDownload)};
    }
    const name=names[audience];
    const all=option(audience,group.length>1 ? name+' · All shared links' : name,links,group.reduce((n,s)=>n+s.ids.length,0));
    if (group.length===1) return [all];
    return [all,...links.map(source=>{
      const i=group.findIndex(s=>s.token===source.token);
      const label=source.label.length>50 ? source.label.slice(0,49)+'…' : source.label;
      return option(source.token,name+' · Link '+(i+1)+' · '+label,[source],group[i].ids.length);
    })];
  });
}
