import {randomBytes} from 'node:crypto';
import {getDb} from './db';
import {getSiteOrigin} from './email';
export type AssetEmailCategory='maintenance'|'problems'|'all';
let schema:Promise<void>|undefined;
export function ensureMaintenanceEmailPreferences(){
 return schema??=getDb().query(`SELECT pg_advisory_xact_lock(hashtext('maintenance-email-preferences'));
 CREATE TABLE IF NOT EXISTS maintenance_email_preferences(owner_id text NOT NULL,asset_scope text NOT NULL DEFAULT '',enabled boolean NOT NULL DEFAULT true,token text NOT NULL UNIQUE,updated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(owner_id,asset_scope));
 ALTER TABLE maintenance_email_preferences ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'maintenance';
 ALTER TABLE maintenance_email_preferences DROP CONSTRAINT IF EXISTS maintenance_email_preferences_pkey;
 ALTER TABLE maintenance_email_preferences ADD PRIMARY KEY(owner_id,asset_scope,category);`).then(()=>{}).catch(e=>{schema=undefined;throw e;});
}
// owner_id is the recipient's account, including for a dealer tracking someone else's asset.
export async function maintenanceEmailsAllowed(recipientId:string,assetId:string,category:AssetEmailCategory='maintenance',jobId?:string){
 await ensureMaintenanceEmailPreferences();
 const result=await getDb().query(`SELECT 1 FROM maintenance_email_preferences WHERE owner_id=$1 AND asset_scope=ANY($2::text[]) AND category=ANY($3::text[]) AND enabled=false LIMIT 1`,[recipientId,['',assetId,...(jobId?[jobScope(assetId,jobId)]:[])],[category,'all']]);
 return result.rows.length===0;
}
export async function maintenancePreferenceLink(recipientId:string,assetId='',category:AssetEmailCategory='maintenance'){
 await ensureMaintenanceEmailPreferences();
 await getDb().query(`INSERT INTO maintenance_email_preferences(owner_id,asset_scope,category,token) VALUES($1,$2,$3,$4) ON CONFLICT(owner_id,asset_scope,category) DO NOTHING`,[recipientId,assetId,category,randomBytes(32).toString('hex')]);
 const result=await getDb().query('SELECT token FROM maintenance_email_preferences WHERE owner_id=$1 AND asset_scope=$2 AND category=$3',[recipientId,assetId,category]);
 return `${getSiteOrigin()}/maintenance-email-preferences/${result.rows[0].token}`;
}
export async function getMaintenanceEmailPreference(token:string){
 if(!/^[a-f0-9]{64}$/.test(token))return null;
 await ensureMaintenanceEmailPreferences();
 return (await getDb().query('SELECT asset_scope,enabled,category FROM maintenance_email_preferences WHERE token=$1',[token])).rows[0] as {asset_scope:string;enabled:boolean;category:AssetEmailCategory}|undefined;
}
export async function setMaintenanceEmailPreference(token:string,enabled:boolean){
 if(!/^[a-f0-9]{64}$/.test(token))return false;
 await ensureMaintenanceEmailPreferences();
 return (await getDb().query('UPDATE maintenance_email_preferences SET enabled=$2,updated_at=now() WHERE token=$1 RETURNING token',[token,enabled])).rows.length===1;
}

export const jobScope=(asset:string,id:string)=>'job:'+asset+':'+id;

// A job token can manage its parent scopes only for this same recipient.
export async function reminderSettings(token:string){
 if(!/^[a-f0-9]{64}$/.test(token))return [];
 await ensureMaintenanceEmailPreferences();
 const result=await getDb().query(`SELECT p.asset_scope,p.enabled,p.token
   FROM maintenance_email_preferences j JOIN maintenance_email_preferences p
   ON p.owner_id=j.owner_id AND p.category=j.category
   AND p.asset_scope IN (j.asset_scope,split_part(j.asset_scope,':',2),'')
   WHERE j.token=$1 AND j.category='maintenance' AND j.asset_scope LIKE 'job:%'
   ORDER BY length(p.asset_scope) DESC`,[token]);
 return result.rows as {asset_scope:string;enabled:boolean;token:string}[];
}

// Only show details already sent to this recipient, never the live asset or PIN.
export async function reminderContext(token:string) {
 const result=await getDb().query(`SELECT d.payload->'preferenceContext' AS context,d.payload->>'subject' AS subject
   FROM maintenance_email_preferences j JOIN asset_email_deliveries d ON d.recipient_id=j.owner_id
   WHERE j.token=$1 AND j.category='maintenance' AND j.asset_scope LIKE 'job:%'
     AND d.sent_at IS NOT NULL AND (
       (d.payload->>'recordId'=split_part(j.asset_scope,':',3) AND d.payload->>'assetId'=split_part(j.asset_scope,':',2))
       OR d.event_key='maintenance_completed:'||split_part(j.asset_scope,':',3))
   ORDER BY d.sent_at DESC LIMIT 1`,[token]);
 const row=result.rows[0];
 if(row?.context) return row.context as {work:string;asset:string;detail:string};
 // Emails sent before the new template only have the asset name in the subject.
 const match=/^(Service|Checkup) .*? – (.+)$/.exec(row?.subject||'');
 return match?{work:match[1].toLowerCase(),asset:match[2],detail:''}:null;
}

// Lock in a stable order and reject stale forms rather than undoing an opt-out
// made in another tab. Only the job recipient's maintenance scopes can change.
export async function saveReminderSettings(token:string,original:boolean[],enabled:boolean[]){
 if(!/^[a-f0-9]{64}$/.test(token)||original.length!==3||enabled.length!==3)return false;
 await ensureMaintenanceEmailPreferences();
 const result=await getDb().query(`WITH scopes AS (
   SELECT p.token,p.enabled,CASE WHEN p.asset_scope='' THEN 3 WHEN p.asset_scope=j.asset_scope THEN 1 ELSE 2 END AS idx
   FROM maintenance_email_preferences j JOIN maintenance_email_preferences p
     ON p.owner_id=j.owner_id AND p.category=j.category
     AND p.asset_scope IN (j.asset_scope,split_part(j.asset_scope,':',2),'')
   WHERE j.token=$1 AND j.category='maintenance' AND j.asset_scope LIKE 'job:%'
   ORDER BY p.asset_scope FOR UPDATE OF p
 ), valid AS (
   SELECT array_agg(enabled ORDER BY idx)=$2::boolean[] AS ok FROM scopes
 ), changes AS (
   UPDATE maintenance_email_preferences p SET enabled=($3::boolean[])[s.idx],updated_at=now()
   FROM scopes s WHERE p.token=s.token AND (SELECT ok FROM valid)
     AND s.enabled IS DISTINCT FROM ($3::boolean[])[s.idx] RETURNING p.token
 ) SELECT ok FROM valid`,[token,original,enabled]);
 return result.rows[0]?.ok===true;
}
