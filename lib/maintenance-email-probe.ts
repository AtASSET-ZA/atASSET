import {getDb} from './db';
import {sendAim4priceEmail} from './email';
import {ensureAssetEmailDelivery} from './maintenance-email-delivery';
import {MAINTENANCE_TEST_EMAIL} from './maintenance-reminders';

// One explicit operator-selected run per identifier, including across replicas and restarts.
// Never use customer records or redirect their mail for a delivery check.
export async function verifyMaintenanceDelivery(run:string) {
  if(!/^[a-z0-9-]{8,64}$/.test(run) || !process.env.RESEND_API_KEY?.trim())return;
  await ensureAssetEmailDelivery();
  const key='maintenance-probe-'+run;
  const claim=await getDb().query('INSERT INTO asset_email_rollout(id) VALUES($1) ON CONFLICT DO NOTHING RETURNING id',[key]);
  if(!claim.rows.length){
    // Retry only on explicit request and within Resend's idempotency window.
    if(process.env.MAINTENANCE_DELIVERY_RETRY!==run)return;
    const retry=await getDb().query(`INSERT INTO asset_email_rollout(id)
      SELECT 'retry:'||id FROM asset_email_rollout WHERE id=$1 AND started_at>now()-interval '23 hours'
      ON CONFLICT DO NOTHING RETURNING id`,[key]);
    if(!retry.rows.length)return;
  }
  let receipt='';
  const text='This is a maintenance email delivery test. No service has been scheduled and no action is needed.';
  console.info('Maintenance delivery probe sending');
  try{
    await sendAim4priceEmail({
      to:MAINTENANCE_TEST_EMAIL,subject:'atASSET maintenance email test',text,
      html:'<h2>atASSET maintenance email test</h2><p>'+text+'</p>',
      idempotencyKey:key,onAcceptedId:id=>{receipt=id;}
    });
  }catch(error){
    const message=error instanceof Error ? error.message : '';
    const status=message.match(/^Resend email failed with status (\d{3})/)?.[1];
    const reason=message.match(/"name":"([a-z_]{2,40})"/)?.[1];
    console.warn('Maintenance delivery probe send failed',status||'transport',reason||'unknown');
    return;
  }
  console.info('Maintenance delivery probe accepted');
  if(!/^[a-f0-9-]{36}$/i.test(receipt))return;
  for(let attempt=0;attempt<8;attempt++){
    if(attempt)await new Promise(resolve=>setTimeout(resolve,15000));
    const response=await fetch('https://api.resend.com/emails/'+receipt,{
      headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY.trim()},
      cache:'no-store',signal:AbortSignal.timeout(10000)
    }).catch(()=>null);
    if(response?.status===403||response?.status===401){
      console.warn('Maintenance delivery probe status unavailable',response.status);
      return;
    }
    if(!response?.ok)continue;
    const event=(await response.json().catch(()=>null))?.last_event;
    if(['delivered','opened','clicked','bounced','failed','suppressed','complained'].includes(event)){
      console.info('Maintenance delivery probe result',event);
      return;
    }
  }
  console.warn('Maintenance delivery probe still unconfirmed');
}
