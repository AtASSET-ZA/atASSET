import type {AssetMaintenanceRecord} from './asset-maintenance';
import {maintenanceUnit} from './maintenance-units';

type Stage='assigned'|'soon'|'due'|'overdue'|'completed';
const palette={
 assigned:['Assigned','#126246','#ecf8f1','#9ad5b9'],
 soon:['Due soon','#914700','#fff8ea','#ecc073'],
 due:['Due now','#aa3707','#fff1e9','#f4ac87'],
 overdue:['Overdue','#ae2430','#fff1f1','#eaa1a7'],
 completed:['Completed','#086347','#eaf8f1','#8bd3b5']
};
const escape=(value:string)=>value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export function maintenanceMailCard(input:{
 record:AssetMaintenanceRecord; stage:Stage; name:string; actor:string; origin:string; url:string;
 next?:string; photo?:string; identifier?:string; logo:string; preview?:boolean;
 preferences?:{asset:string;account:string;all:string};
}){
 const {record:r,stage,origin,preferences}=input;
 const [badge,accent,tint,line]=palette[stage];
 const done=stage==='completed',assigned=stage==='assigned',date=r.triggerType==='date';
 const work=r.maintenanceType==='checkup'?'checkup':'service';
 const action=done?'View maintenance':'Do '+work;
 const heading=(work==='service'?'Service':'Checkup')+' '+(assigned?'assigned to you':stage==='soon'?'due soon':stage);
 const clean=(s:string)=>s.replace(/[\r\n]+/g,' ').trim();
 const subject=heading+' – '+clean(r.assetTitle);
 const unit=r.usageMetric??r.assetUsageMetric;
 const reading=(n:number|null|undefined,u:string=unit)=>n==null?'—':n.toLocaleString('en-GB').replace(/,/g,' ')+(u==='percentage'?'%':' '+maintenanceUnit(u,n));
 const repeat=r.recurringEnabled&&r.recurringIntervalValue&&r.recurringIntervalUnit;
 const interval=repeat?'Every '+reading(r.recurringIntervalValue,repeat):'One-off';
 const estimate=!done&&!date&&r.estimatedUsage!=null;
 const current=r.estimatedUsage??r.currentUsage;
 const due=date?r.dueDate||'—':reading(r.dueUsage);
 const actual=r.completedAtIso?new Date(r.completedAtIso).toLocaleDateString('en-GB',{timeZone:'Africa/Johannesburg',day:'numeric',month:'short',year:'numeric'}):'—';
 const distance=date?r.daysUntilDue:current!=null&&r.dueUsage!=null?r.dueUsage-current:null;
 const gap=distance==null?'':date?Math.abs(distance)+(Math.abs(distance)===1?' day':' days'):reading(Math.abs(distance));
 const intro=assigned?input.actor+' scheduled a '+work+' for you.':done?input.actor+' completed the '+work+'.':
   (estimate?'Based on estimated usage, this ':'This ')+work+' is ';
 const detail=assigned||done?'':stage==='due'?'due now.':stage==='overdue'?(gap?gap+' ':'')+'overdue.':gap?'due in '+gap+'.':'due soon.';
 const greeting=input.name?'Hi '+input.name.trim().split(/\s+/)[0]+',':'Hello,';
 const fields=done?[[r.completedUsage!=null?'Completed at':'Completed on',r.completedUsage!=null?reading(r.completedUsage):actual],input.next?['Next '+work,input.next]:['Completed by',input.actor]]:
   [assigned||date?[work==='checkup'?'Checkup interval':'Service interval',interval]:[estimate?'Estimated usage':'Current usage',reading(current)],[date?'Due on':'Due at',due]];
 const subtitle=r.assetMeta||'';
 let photo=origin+'/brand/asset-cube.png';
 if(input.photo){
   try{
     const candidate=new URL(input.photo,origin);
     if(candidate.protocol==='https:'||input.preview&&candidate.protocol==='cid:')photo=candidate.href;
   }catch{ /* Keep the standard cube. */ }
 }
 const footer=input.preview?'Test email · Changes won’t affect your assets.':done?'This update is for your maintenance records.':'You received this reminder for a scheduled '+work+'.';
 const links=preferences?[['Stop reminders for this asset',preferences.asset],['Stop reminders for all assets',preferences.account],['Stop all emails for this asset',preferences.all]]:[];
 const text=[heading,greeting,intro+detail,r.assetTitle,subtitle,input.identifier,...fields.map(([k,v])=>k+' — '+v),action+' '+input.url,footer,...links.map(([k,v])=>k+' '+v)].filter(Boolean).join('\n\n');
 const title=escape(heading),assetTitle=escape(r.assetTitle),url=escape(input.url);
  const metric = (label:string,value:string,color:string) => `<td class="stack" width="50%" valign="top" style="padding:12px 0 0;font-size:14px;line-height:21px;color:#42504a">${escape(label)}<br><b style="font-size:17px;line-height:25px;color:${color}">${escape(value)}</b></td>`;
  const html = `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>
  @media only screen and (max-width:560px){.stack{display:block!important;width:100%!important}.pad{padding:18px!important}.edge{padding:8px!important}.name{padding:14px 0 0!important}.photo{width:100%!important;max-width:323px!important}.title{font-size:27px!important;line-height:32px!important}.logo{width:102px!important}}
  </style></head><body style="margin:0;background:#edf5f2;font-family:Arial,Helvetica,sans-serif;color:#103b30">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#edf5f2"><tr><td align="center" class="edge" style="padding:26px 12px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="max-width:660px;border:1px solid #d5dfda;border-radius:18px"><tr><td style="padding:30px;font-family:Arial,Helvetica,sans-serif" class="pad">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td><img class="logo" width="126" src="${escape(input.logo)}" alt="atASSET" style="display:block;border:0"></td>
  <td align="right"><span style="display:inline-block;padding:7px 14px;font-size:14px;font-weight:bold;border-radius:18px;background:${tint};color:${accent};border:1px solid ${line}">${badge}</span></td></tr></table>
  <h1 class="title" style="color:#093b2e;font-size:33px;line-height:39px;letter-spacing:-1px;margin:22px 0 10px;font-weight:800">${title}</h1>
  <p style="font-size:17px;line-height:25px;margin:0 0 20px;color:#192c25"><b>${escape(greeting)}</b><br>${escape(intro)}<strong style="color:${accent}">${escape(detail)}</strong></p>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="${tint}" style="border:1px solid ${line};border-radius:14px"><tr><td style="padding:16px">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td class="stack" width="212"><img class="photo" alt="Asset" width="212" src="${escape(photo)}" style="display:block;border-radius:10px"></td>
  <td class="stack name" style="padding-left:18px;color:#435049;font-size:15px;line-height:24px"><b style="color:#103b30;font-size:21px;line-height:28px">${assetTitle}</b><br>${escape(subtitle)}${input.identifier?'<br>'+escape(input.identifier):''}</td></tr></table>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:16px;border-top:1px solid ${line}"><tr>${metric(fields[0][0],fields[0][1],'#103b30')}${metric(fields[1][0],fields[1][1],accent)}</tr></table></td></tr></table>
  <a href="${url}" style="display:block;text-decoration:none;background:#096247;border-radius:11px;text-align:center;color:#ffffff;font-size:18px;font-weight:bold;line-height:24px;padding:14px 0;margin-top:18px">${action} &nbsp;→</a>
  <p style="margin:16px 0 0;font-size:13px;line-height:20px;color:#52645e;text-align:center">${footer}</p></td></tr></table>
  <div style="font-size:12px;color:#4c655c;line-height:18px;margin-top:12px">${links.map(([k,v])=>`<a style="color:#386258" href="${escape(v)}">${k}</a>`).join(' · ')}</div>
  </td></tr></table></body></html>`;
  return {subject,html,text};
}
