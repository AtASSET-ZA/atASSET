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
// Next schedules can contain either a calendar date or a formatted meter reading.
function formatScheduleValue(value:string){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return value;
 const day=new Date(value+'T00:00:00Z');
 if(!Number.isFinite(day.getTime())||!day.toISOString().startsWith(value))return '—';
 return day.toLocaleDateString('en-GB',{timeZone:'UTC',day:'numeric',month:'long',year:'numeric'});
}
export function maintenanceMailCard(input:{
 record:AssetMaintenanceRecord; stage:Stage; name:string; actor:string; origin:string; url:string;
 reminderOnly?:boolean; instructions?:string; workshop?:boolean; newlyAssigned?:boolean;
 estimate?:{date:string;countdown:string;seasons:NonNullable<AssetMaintenanceRecord['seasonalBasis']>};
 next?:string; photo?:string; identifier?:string; preview?:boolean;
 preferenceUrl?:string; shareUrl?:string; pinSlot?:string;
}){
 const {record:r,origin}=input;
 // Delivery keys keep the seven-day follow-up independent of the visible status.
 const meterGap=r.remainingUsage ?? (r.dueUsage!=null && r.currentUsage!=null ? Math.round((r.dueUsage-r.currentUsage)*100)/100 : null);
 const lateDate=r.daysUntilDue!=null && r.daysUntilDue<0;
 const stage=input.stage==='due' && r.computedStatus==='overdue'?'overdue':input.stage;
 const [defaultBadge,accent,tint,badgeLine]=palette[stage];
 const line='#d4dedb';
 const done=stage==='completed',assigned=stage==='assigned',date=r.triggerType==='date'||(stage==='overdue' && lateDate)||!!r.dateLeads;
 const badge=date&&stage==='due'&&(!r.calendarLimit||r.daysUntilDue===0)?'Due today':defaultBadge;
 const work=r.problemRepair?'repair':r.maintenanceType==='checkup'?'checkup':'service';
 const view=done||assigned||stage==='soon';
 const action=view?'View details':'Record '+work;
 const primary=input.url+(!done&&view?'?view=details':'');
 const shared=input.shareUrl||input.url;
 const actions=done||input.reminderOnly?[]:[
   ['Share via WhatsApp','https://wa.me/?text='+encodeURIComponent('Open this '+work+' in atASSET: '+shared),'mail-whatsapp'],
   ['Show QR code',shared+'?share=qr&work='+work,'maintenance/qr'],
   ['Copy link',shared+'?share=copy&work='+work,'maintenance/copy']
 ];
 const pin=done?'':input.pinSlot;
 const notice=input.reminderOnly?'Reminder only. Contact the scheduler to arrange this work.':pin?'Share this PIN separately. It expires when the '+work+' is complete.':'Share only with the person doing the work. A PIN or login is required.';
 const heading=(work==='repair'?'Repair':work==='service'?'Service':'Checkup')+' '+(assigned?'assigned to you':stage==='soon'?'due soon':badge==='Due today'?'due today':stage);
 const clean=(s:string)=>s.replace(/[\r\n]+/g,' ').trim();
 const subject=heading+' – '+clean(r.assetTitle);
 const unit=r.usageMetric??r.assetUsageMetric;
 const reading=(n:number|null|undefined,u:string=unit)=>n==null?'—':n.toLocaleString('en-GB').replace(/,/g,' ')+(u==='percentage'?'%':' '+maintenanceUnit(u,n));
 const repeat=r.recurringEnabled&&r.recurringIntervalValue&&r.recurringIntervalUnit;
 const interval=repeat?'Every '+reading(r.recurringIntervalValue,r.recurringIntervalValue===1 && ['days','weeks','months','years'].includes(repeat)?repeat.slice(0,-1):repeat)+(r.calendarLimit?.months?' or '+r.calendarLimit.months+(r.calendarLimit.months===1?' month':' months'):''):'One-off';
 const current=r.currentUsage;
 const due=r.calendarLimit?reading(r.dueUsage)+' or '+formatScheduleValue(r.dueDate||'—'):date?formatScheduleValue(r.dueDate||'—'):reading(r.dueUsage);
 const actual=r.completedAtIso?new Date(r.completedAtIso).toLocaleDateString('en-GB',{timeZone:'Africa/Johannesburg',day:'numeric',month:'long',year:'numeric'}):'—';
 const distance=date?r.daysUntilDue:meterGap;
 const gap=distance==null?'':date?Math.abs(distance)+(Math.abs(distance)===1?' day':' days'):reading(Math.abs(distance));
 const recipient=input.workshop?'The '+work+' assigned to you':'Your next '+work;
 const intro=done?'The '+work+' was completed by '+input.actor+(actual==='—'?'':' on '+actual)+'.':
   assigned||input.newlyAssigned?input.actor+' has assigned you a '+work+'. ':recipient+' ';
 const detail=assigned||done?'':(input.newlyAssigned?'It ':'')+(stage==='due'
   ?date?'is due today.':'is due. The asset has reached its scheduled '+work+' interval.'
   :stage==='overdue'?'is '+(gap?gap+' ':'')+'overdue.':gap?'is due in '+gap+'.':'is due soon.');
 const plan=(assigned||stage==='soon') && r.triggerType==='usage' && meterGap!=null && meterGap>0 ? input.estimate : undefined;
 const planning=plan?[
   ...(assigned||date?[reading(meterGap)+' remaining']:[]),
   plan.countdown+' · '+formatScheduleValue(plan.date),
   ...plan.seasons.map(({name,weekly,metric})=>name+(/\bseason$/i.test(name)?'':' season')+' · '+
     weekly.toLocaleString('en-GB',{maximumFractionDigits:4}).replace(/,/g,' ')+(metric==='km'?' km':weekly===1?' hour':' hours')+' per week'),
   unit==='percentage'?'For planning only. Confirm usage before booking.':'For planning only. Confirm the meter reading before booking.'
 ]:[];
 const greeting=input.name?'Hi '+input.name.trim().split(/\s+/)[0]+',':'Hello,';
 const hidden=r.triggerType==='usage' && r.dueUsage==null;
 const fields=hidden&&!done?[[ 'Usage','Not shared' ],['Status',badge]]:done?[[r.completedUsage!=null?'Completed at':'Completed on',r.completedUsage!=null?reading(r.completedUsage):actual],input.next?['Next '+work,formatScheduleValue(input.next)]:r.completedUsage!=null?['Completed on',actual]:['Completed by',input.actor]]:
   [assigned||date?[work==='repair'?'Repair interval':work==='checkup'?'Checkup interval':'Service interval',interval]:['Current usage',reading(current)],[r.calendarLimit?'Whichever comes first':date?'Due on':'Due at',due]];
 const subtitle=[r.assetMeta,!done&&r.readingWarning].filter(Boolean).join(' · ');
 let photo='';
 if(input.photo?.trim()&&!input.preview){
   try{
     const candidate=new URL(input.photo,origin);
     if(candidate.protocol==='https:')photo=candidate.href;
   }catch{ /* Use the missing photo tile. */ }
 }
 const footer=input.preview?'Test email · Changes won’t affect your assets.':done?'This update is for your maintenance records.':assigned?'You received this email because this '+work+' was assigned to you.':'You received this reminder for a scheduled '+work+'.';
 const links=input.preferenceUrl?[['Manage email preferences',input.preferenceUrl]]:[];
 const text=[heading,greeting,intro+detail,r.assetTitle,subtitle,input.identifier,...fields.map(([k,v])=>k+' — '+v),...planning,input.instructions,!input.reminderOnly&&action+' '+primary,
   ...actions.map(([label,href])=>label+' '+href),pin&&'Temporary PIN '+pin,!done&&notice,footer,...links.map(([k,v])=>k+' '+v)].filter(Boolean).join('\n\n');
 const title=escape(heading),assetTitle=escape(r.assetTitle),url=escape(primary);
 const font="Montserrat,Arial,Helvetica,sans-serif";
 const icon=(file:string,size:number)=>
   `<img alt="" src="${escape(origin)}/brand/${file}.png" width="${size}" height="${size}" style="vertical-align:middle;border:0">`;
 const image=photo
   ? `<img alt="Asset" width="96" src="${escape(photo)}" style="display:block;width:96px;height:96px;object-fit:cover;border-radius:12px">`
   : `<table role="presentation" width="88" cellspacing="0" cellpadding="0"><tr><td align="center" width="86" height="86" bgcolor="#f0f2f3" style="border:1px solid #dee4e3;border-radius:14px">${icon('maintenance/photo',46)}</td></tr></table>`;
 const metric=([label,value]:string[],second=false)=>`
   <td class="metric" width="50%" valign="top" style="padding:${second?'0 0 0 18px;border-left:1px solid '+line:'0 12px 0 0'};font:500 15px/22px ${font};color:#41534d">
     ${escape(label)}<br><strong style="font-size:18px;line-height:28px;font-weight:800;color:${second?accent:'#103b30'}">${escape(value)}</strong>
   </td>`;
 const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
 <style>
 @font-face{font-family:Montserrat;src:url('${escape(origin)}/fonts/montserrat-latin.woff') format('woff');font-weight:100 900;font-display:swap}
 @media only screen and (max-width:680px){
   .edge{padding:8px!important}.pad{padding:18px 14px!important}.title{font-size:27px!important;line-height:33px!important}
   .stack,.metric{display:block!important;width:100%!important;box-sizing:border-box}
   .name{padding:12px 0 0!important;font-size:14px!important;letter-spacing:-.2px}.card{padding:12px!important}.name strong{font-size:21px!important}.metric{border-left:0!important;padding:6px 0!important}
   .logo{width:98px!important}.badge{padding:6px 9px!important;font-size:12px!important}
 }
 </style></head>
 <body style="margin:0;background:#f3f6f6;font-family:${font};color:#103b30">
 <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#f3f6f6"><tr><td align="center" class="edge" style="padding:26px 12px">
 <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="max-width:696px;border:1px solid #d5dfda;border-radius:22px">
 <tr><td class="pad" style="padding:30px;font:500 17px/26px ${font};color:#192c25;overflow-wrap:anywhere">
 <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
 <td><img class="logo" width="148" src="${escape(origin)}/brand/atasset-wordmark.png" alt="atASSET" style="display:block;border:0"></td>
 <td align="right"><span class="badge" style="display:inline-block;white-space:nowrap;padding:8px 14px;font:700 15px/22px ${font};border-radius:24px;background:${tint};color:${accent};border:1px solid ${badgeLine}">${icon('mail-'+stage,20)}&nbsp; ${badge}</span></td></tr></table>
 <h1 class="title" style="color:#093b2e;font:800 38px/45px ${font};letter-spacing:-1px;margin:22px 0 12px">${title}</h1>
 <p style="margin:0 0 22px"><strong style="font-size:19px;font-weight:750">${escape(greeting)}</strong><br>${escape(intro)}<strong style="color:${accent};font-weight:800;display:inline-block">${escape(detail)}</strong></p>
 <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="border:1px solid ${line};border-radius:16px">
 <tr><td class="card" style="padding:18px">
 <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>
 <td class="stack" width="${photo?96:88}" valign="middle">${image}</td>
 <td class="stack name" valign="middle" style="padding-left:18px;font:550 16px/24px ${font};color:#435049">
 <strong style="color:#103b30;font-size:24px;line-height:32px;font-weight:800">${assetTitle}</strong>
 ${subtitle?'<br>'+escape(subtitle):''}${input.identifier?'<br>'+escape(input.identifier):''}</td>
 </tr></table>
 <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:16px;border-top:1px solid ${line}">
 <tr><td colspan="2" height="14"></td></tr><tr>${metric(fields[0])}${metric(fields[1],true)}</tr></table>
 </td></tr></table>
 ${planning.length?`<table role="presentation" cellspacing="0" cellpadding="0" width="100%" style="margin-top:14px;background:#f1f8f5;border:1px solid #bad8ca;border-radius:12px;color:#173e32;font:500 16px/24px ${font}"><tr>
 <td width="38" style="padding:12px">${icon('maintenance/calendar',34)}</td>
 <td style="border-left:1px solid #cddfd7;padding:12px">
 ${planning.map((line,i)=>i===(assigned||date?1:0)?'<strong>'+escape(line)+'</strong>':escape(line)).join('<br>')}</td></tr></table>`:''}
 ${input.instructions?`<p style="overflow-wrap:anywhere"><strong>Workshop instructions</strong><br>${escape(input.instructions)}</p>`:''}
 ${input.reminderOnly?`<p>${escape(notice)}</p>`:`<a href="${url}" style="display:block;white-space:nowrap;text-decoration:none;background:#05623e;border-radius:12px;text-align:center;color:white;font:700 17px/28px ${font};padding:15px 0;margin-top:20px">${icon(view||work==='checkup'?'mail-view':'mail-service',24)} &nbsp;${action}&nbsp; ${icon('mail-arrow',22)}</a>`}
 ${done||input.reminderOnly?'':`<p style="margin:22px 0 8px;text-align:center;font-weight:750">Share this ${work}</p>
 <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>
 ${actions.map(([label,href,file],i)=>`<td class="stack" width="${[39,33,28][i]}%" style="padding:4px"><a href="${escape(href)}" style="display:block;white-space:nowrap;padding:12px 2px;text-decoration:none;text-align:center;font:650 14px/22px ${font};color:#103b30;background:#fff;border:1px solid #b8c7c2;border-radius:12px">${icon(file,20)}&nbsp; ${label}</a></td>`).join('')}
 </tr></table>
 <div style="margin:14px 0 0;padding:14px;background:#f5f7f7;border:1px solid #e4e9e7;border-radius:14px;text-align:center;font-size:15px;line-height:23px;color:#294d40">
 ${icon('mail-lock',20)}&nbsp; ${pin?`<strong style="font-size:17px">Temporary PIN</strong><br><strong style="font-size:30px;line-height:46px;letter-spacing:6px;color:#103b30">${escape(pin)}</strong><br>`:''}${notice}</div>`}
 <p style="margin:14px 0 0;font-size:14px;line-height:21px;color:#42544d;text-align:center">${footer}</p>
 ${links.map(([k,v])=>`<p style="margin:6px 0 0;text-align:center;font:600 14px/21px ${font}"><a style="color:#126246" href="${escape(v)}">${k}</a></p>`).join('')}
 </td></tr></table>
 </td></tr></table></body></html>`;
 return {subject,html,text, preferenceContext:{
   work, asset:r.assetTitle, detail:done?'Completed on '+actual:(date?'Due on ':'Due at ')+due
 }};
}
