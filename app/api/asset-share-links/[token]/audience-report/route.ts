import {NextRequest,NextResponse} from 'next/server';
import {unsharedBusinessDetails} from '../../../../../lib/register-paperwork';
import {readLeadPage} from '../../../../../lib/guest-leads';
import {externalLeadAccess} from '../../../../../lib/external-lead-access';
import {buildAudienceReport} from '../../../../../lib/register-audience-data';
import {audienceExport} from '../../../../../lib/register-audience-export';
import {isTrustedRequestOrigin} from '../../../../../lib/trusted-request-origin';

export async function POST(request:NextRequest,{params}:{params:{token:string}}) {
  if (!isTrustedRequestOrigin(request.headers.get('origin'),request.nextUrl.origin)) return new Response(null,{status:403});
  const lead=await readLeadPage(params.token);
  const audience=lead?.details?.audience;
  if (!lead || !audience) return new Response(null,{status:404});
  const {access,user,recipientProfile}=await externalLeadAccess(lead);
  const checkRecipientType=['Insurer','Financier','Accountant','Licence renewal partner'].includes(audience);
  if(checkRecipientType && unsharedBusinessDetails(recipientProfile,audience))return new Response(null,{status:403});
  if (!['active','owner','read-only'].includes(access)) return new Response(null,{status:403});
  const body=await request.json().catch(()=>null);
  if (!body || !/^\d{4}-\d{2}-\d{2}$/.test(body.date) || !Number.isFinite(Date.parse(body.date)) || new Date(body.date).toISOString().slice(0,10)!==body.date) return new Response(null,{status:400});
  if (body.format && (audience==='Financier' || !lead.details?.downloadReports || !['xlsx','pdf'].includes(body.format))) return new Response(null,{status:403});
  const ids=lead.share.assets.flatMap(asset=>asset.assetId?[asset.assetId]:[]);
  const selected=Array.isArray(body.ids)?new Set(body.ids):new Set(ids);
  if([...selected].some(id=>typeof id!=='string'||!ids.includes(id)))return new Response(null,{status:403});
  const report=await buildAudienceReport(lead.ownerId,ids.filter(id=>selected.has(id)),audience,body.date,{...lead.details,disposed:lead.disposed,token:params.token,actorId:user?.id,sharedValues:lead.share.assets});
  if(body.format && body.summary && JSON.stringify(report.summary)!==JSON.stringify(body.expectedSummary))return NextResponse.json({error:'The summary changed. Refresh it before downloading.'},{status:409});
  const file=body.format
    ? await audienceExport({...report, businessName:report.businessName || lead.share.senderName || lead.details?.replyName},body.format,body.summary===true,'', new URL('/api/asset-share-links/'+encodeURIComponent(params.token)+'/assets/',request.headers.get('origin')!).href)
    : null;
  // A narrower permission choice may be saved while the summary or file is built.
  if (file || lead.details?.permissionSelection || checkRecipientType) {
    const current=await readLeadPage(params.token);
    if(!current?.details || (file && !current.details.downloadReports) || current.ownerId!==lead.ownerId ||
       JSON.stringify(current.details)!==JSON.stringify(lead.details) || JSON.stringify(current.share.assets)!==JSON.stringify(lead.share.assets))
      return new Response(null,{status:403});
    const viewer=await externalLeadAccess(current);
    if ((checkRecipientType && unsharedBusinessDetails(viewer.recipientProfile,audience)) || !['active','owner','read-only'].includes(viewer.access))return new Response(null,{status:403});
  }
  return file ?? NextResponse.json({audience,date:report.date,summary:report.summary},{headers:{'Cache-Control':'private, no-store'}});
}
