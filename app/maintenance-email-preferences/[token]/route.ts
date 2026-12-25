import {NextRequest,NextResponse} from 'next/server';
import {reminderContext,saveReminderSettings,reminderSettings,getMaintenanceEmailPreference,setMaintenanceEmailPreference} from '../../../lib/maintenance-email-preferences';
import {AIM4PRICE_EMAIL_FONT_STACK,AIM4PRICE_EMAIL_LOGO_PATH,buildEmailBrandHeader} from '../../../lib/email-brand';
import {getSiteOrigin} from '../../../lib/email';
export const runtime='nodejs';
export const dynamic='force-dynamic';

function page(body:string,status=200,job=false) {
  return new NextResponse(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Maintenance email preferences | atASSET</title><style>*{box-sizing:border-box}body{font-size:16px;line-height:1.6}h1{font-size:28px;line-height:1.25;letter-spacing:-.5px;margin:0 0 12px}p{margin:0 0 18px}.content{padding:30px}.scope{font-size:13px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#486357;margin-bottom:10px}.status{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:16px 18px;background:#f2f7f4;border:1px solid #d7e5dc;border-radius:12px;margin:22px 0}.badge{white-space:nowrap;font-size:14px;font-weight:700;padding:4px 12px;border-radius:20px;background:#e3f2e9;color:#18543e}.badge.off{background:#fff0df;color:#8a4b18}.note{font-size:14px;color:#486357;padding:14px 16px;border-left:3px solid #c68a3f;background:#fff8ef;border-radius:0 8px 8px 0}.saved{color:#18543e;font-weight:600;margin-bottom:18px}.action{width:100%;min-height:48px;border:0;border-radius:10px;padding:14px 20px;background:#1a654d;color:white;font:inherit;font-weight:700;cursor:pointer}.action:hover{background:#134e3b}.action:focus-visible,a:focus-visible{outline:3px solid #c68a3f;outline-offset:4px}.footer{margin:16px 0 0;font-size:14px;color:#486357;text-align:center}.return{display:block;margin-top:12px;color:#1a654d;font-weight:600;text-decoration:underline}@media(max-width:480px){.content{padding:24px 20px}h1{font-size:25px}}</style></head><body style="margin:0;padding:24px 12px;background:#f2f6f3;color:#173c32;font-family:${AIM4PRICE_EMAIL_FONT_STACK}">${job?`<main>${body}</main>`:`<table role="presentation" cellspacing="0" cellpadding="0" style="width:100%;max-width:640px;margin:auto;border:1px solid #d7e5dc;border-radius:16px;overflow:hidden;background:white;box-shadow:0 12px 36px rgba(23,60,50,.06)">${buildEmailBrandHeader(new URL(AIM4PRICE_EMAIL_LOGO_PATH,getSiteOrigin()).toString())}<tr><td class="content">${body}</td></tr></table>`}</body></html>`,{status,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; img-src 'self' https:; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}});
}

const icons=[
 'M14 7l3 3 5-5a6 6 0 0 1-8 8L6 21a2.2 2.2 0 0 1-3-3l8-8a6 6 0 0 1 8-8z',
 'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10',
 'M2 5h20v14H2zM2 5l10 8L22 5',
 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6m0-10v.5'
];
const icon=(i:number)=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${icons[i]}"/></svg>`;
const escape=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

async function jobPage(token:string,saved:boolean){
 const settings=await reminderSettings(token);
 if(settings.length!==3)return page('<h1>Link unavailable</h1><p>Please use your latest maintenance email.</p>',404);
 const context=await reminderContext(token);
 const work=context?.work==='checkup'?'checkup':context?.work==='service'?'service':'job';
 const asset=context?.asset||'this asset';
 const rows=[
   ['This '+work,[context?.asset,context?.detail].filter(Boolean).join(' · ')||'Reminders for this scheduled job only.'],
   ['This asset','All service and checkup reminders for '+asset+'.'],
   ['All maintenance emails','Service and checkup reminders for all your assets.']
 ];
 return page(`<style>
 @font-face{font-family:Montserrat;src:url('/fonts/montserrat-latin.woff') format('woff');font-weight:100 900}
 body{min-height:100svh;display:grid;place-items:center;padding:16px!important;line-height:1.4}
 main{width:min(100%,920px);min-width:0;padding:clamp(16px,3vw,32px);border:1px solid #d5dfda;border-radius:22px;background:white;box-shadow:0 12px 36px #173c3212}
 img{display:block;width:122px;margin-bottom:16px}
 h1{font-size:clamp(24px,3vw,34px);font-weight:800;margin-bottom:6px}
 .choices{border:1px solid #cdd9d4;border-radius:15px;padding:0 16px}
 label,.note,footer,.switch{display:flex;align-items:center;gap:14px}
 label{position:relative;cursor:pointer;padding:16px 0;overflow-wrap:anywhere}
 label+label{border-top:1px solid #dbe4df}
 label svg{background:#e8f4ef;border-radius:12px;width:50px;padding:11px;flex:none}
 strong{display:block;font-size:18px;margin-bottom:3px}
 input{position:absolute;opacity:0;width:1px;height:1px}
 .switch{margin-left:auto;flex:none;gap:9px;font-weight:700}
 .switch:after{content:"Off";width:30px}
 input:checked+.switch:after{content:"On"}
 i{display:block;width:48px;border-radius:20px;padding:4px;background:#647570}
 i:before{content:"";display:block;background:white;width:20px;height:20px;border-radius:50%}
 input:checked+.switch i{background:#105640}
 input:checked+.switch i:before{transform:translateX(20px)}
 input:focus-visible+.switch,button:focus-visible{outline:3px solid #176aac;outline-offset:4px}
 .note{background:#eaf7f1;color:#153d33;border:0;border-radius:10px;font-weight:600;padding:12px 14px;margin:16px 0 10px}
 .note svg{width:21px;flex:none}
 .fine{font-size:14px;margin:0 0 14px}
 footer{justify-content:flex-end;border-top:1px solid #dbe4df;padding-top:16px}
 button{white-space:nowrap;cursor:pointer;border-radius:12px;font:inherit;font-weight:700;padding:12px 20px;min-width:145px;background:#e6eff6;border:1px solid #99b6c9;color:#153d33}
 button[type=submit]{background:#105640;color:white;border-color:#105640}
 @media(max-height:760px){main{padding-block:18px}img{width:100px;margin-bottom:8px}label{padding:10px 0}.note{margin-top:10px}footer{padding-top:10px}}
 @media(max-width:620px){body{padding:8px!important;font-size:14px}.choices{padding:0 10px}label svg{display:none}label{gap:8px}strong{font-size:16px}.switch{flex-direction:column;gap:2px;text-align:center}footer{gap:8px}button{min-width:0;padding:12px 10px;flex:auto}}
 </style><img src="/brand/atasset-wordmark.png" alt="atASSET">
 <h1>Maintenance email preferences</h1><p>Choose which reminders you’d like to receive.</p>
 ${saved?'<p role="status" class="saved">Your email preferences have been saved.</p>':''}
 <form method="post">
 <input type="hidden" name="original" value="${settings.map(s=>Number(s.enabled)).join('')}">
 <div class="choices">${settings.map(({enabled},i)=>`
 <label>${icon(i)}<span><strong>${rows[i][0]}</strong>${escape(rows[i][1])}</span>
 <input type="checkbox" role="switch" name="receive" value="${i}" ${enabled?'checked':''}>
 <span class="switch" aria-hidden="true"><i></i></span></label>`).join('')}</div>
 <p class="note">${icon(3)}Keep all three switches on to receive reminders for this ${work}.</p>
 <p class="fine">Any block on all asset updates still applies. Only your emails change. Schedules and other recipients stay the same.</p>
 <footer><button type="reset">Cancel</button><button type="submit">Save changes</button></footer>
 </form>`,200,true);
}

async function render(token:string,saved=false) {
  const preference=await getMaintenanceEmailPreference(token);
  if(!preference)return page('<h1>Link unavailable</h1><p>Please use the preference link in your latest maintenance email.</p>',404);
  if(preference.asset_scope.startsWith('job:'))return jobPage(token,saved);
  const isAsset=Boolean(preference.asset_scope);
  const scope=isAsset?'this asset':'your account';
  const label=preference.category==='problems'?'Problem updates':preference.category==='all'?'All asset updates':'Maintenance emails';
  const action=preference.enabled?'Stop emails to me':'Turn my emails back on';
  return page(`<p class="scope">${isAsset?'This asset':'All assets in your account'}</p><h1>${label}</h1><p style="color:#486357">Choose whether to receive ${label.toLowerCase()} for ${scope}.</p>${saved?'<p class="saved" role="status">Your preference has been saved.</p>':''}<div class="status"><strong>${isAsset?'Asset email setting':'Account email setting'}</strong><span class="badge${preference.enabled?'':' off'}">${preference.enabled?'On':'Off'}</span></div><p>This changes only your emails. Other people’s email preferences are unaffected.</p><p>Your schedules and problem history stay saved. You can turn these emails back on at any time.</p>${isAsset?'<p class="note">Account opt-outs and “all asset updates” opt-outs take priority. Turning on one category will not override them. Use the matching preference links in your email to turn those back on.</p>':'<p class="note">This applies to this email category across your account. Individual assets you have opted out of will stay off.</p>'}<form method="post"><input type="hidden" name="enabled" value="${preference.enabled?'false':'true'}"><button class="action" type="submit">${action}</button></form><p class="footer">Password resets and other account emails are unaffected.<br>Keep this link to change your preference.<a class="return" href="/maintenance">Open atASSET</a></p>`);

}
// GET never changes preferences: email security scanners can safely inspect these links.
export async function GET(_request:NextRequest,{params}:{params:{token:string}}){return render(params.token);}
export async function POST(request:NextRequest,{params}:{params:{token:string}}){
  const origin=request.headers.get('origin');
  if(!origin||![new URL(request.url).origin,getSiteOrigin()].includes(origin))return page('<h1>Please use the confirmation page</h1>',403);
  const body=await request.formData();const enabled=body.get('enabled');
  if(body.has('original')){
    const original=body.get('original');
    const receive=body.getAll('receive');
    if(typeof original!=='string'||!/^[01]{3}$/.test(original)||receive.some(v=>typeof v!=='string'||!/^[012]$/.test(v)))
      return page('<h1>Invalid preference</h1>',400);
    if(!await saveReminderSettings(params.token,original.split('').map(v=>v==='1'),['0','1','2'].map(v=>receive.includes(v))))
      return page('<h1>Preferences changed</h1><p>Reopen the link in your email to review the latest settings.</p>',409);
    return render(params.token,true);
  }
  if(enabled!=='true'&&enabled!=='false')return page('<h1>Invalid preference</h1>',400);
  const scope=body.get('scope')??params.token;
  if(typeof scope!=='string'||(scope!==params.token&&!(await reminderSettings(params.token)).some(row=>row.token===scope)))
    return page('<h1>Invalid preference</h1>',400);
  if(!await setMaintenanceEmailPreference(scope,enabled==='true'))return page('<h1>Link unavailable</h1>',404);
  return render(params.token,true);
}
