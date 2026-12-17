import {NextRequest,NextResponse} from 'next/server';
import {unsharedBusinessDetails} from '../../../../../lib/register-paperwork';
import {readLeadPage} from '../../../../../lib/guest-leads';
import {externalLeadAccess} from '../../../../../lib/external-lead-access';
import {buildAudienceReport} from '../../../../../lib/register-audience-data';
import {audienceExport} from '../../../../../lib/register-audience-export';
import {isTrustedRequestOrigin} from '../../../../../lib/trusted-request-origin';
import {combineAudienceReports,type ReportPart} from '../../../../../lib/combine-audience-reports';
import {sharedAssetAudience} from '../../../../../lib/asset-permissions';
import {isSharedSummaryAudience} from '../../../../../lib/shared-summary-scope';
import {reportDay} from '../../../../../lib/paperwork-date';
import {rowTarget} from '../../../../../lib/summary-target';
import type {AudienceReport,ReportRow} from '../../../../../lib/register-audience-report';

type Source = {token:string;ids:string[]};
const denied=()=>new Response(null,{status:403});

function validSources(token:string,sources:unknown,ids:unknown):sources is Source[] {
  if (!Array.isArray(sources) || sources[0]?.token!==token || !Array.isArray(ids)) return false;
  const remaining=new Set(ids);
  if (remaining.size!==ids.length) return false;
  const links=new Set<string>();
  for (const item of sources) {
    if (typeof item?.token!=='string' || !item.token || links.has(item.token) || !Array.isArray(item.ids) || !item.ids.length) return false;
    links.add(item.token);
    for (const id of item.ids) if (typeof id!=='string' || !remaining.delete(id)) return false;
  }
  return remaining.size===0;
}

// readLeadPage checks the password, revocation and the recipient's latest
// invitation for each asset, including assets removed from an older link.
async function authorisedSource(token:string,selected:string[]|undefined,download:boolean) {
  const lead=await readLeadPage(token);
  const audience=sharedAssetAudience(lead?.details);
  if (!lead || !audience) return new Response(null,{status:404});
  const {access,user,recipientProfile}=await externalLeadAccess(lead);
  const specialist=isSharedSummaryAudience(audience);
  if (specialist && unsharedBusinessDetails(recipientProfile,audience)) return denied();
  if (!['active','owner','read-only'].includes(access)) return denied();
  if (download && (audience==='Financier' || lead.details?.audience!==audience || !lead.details.downloadReports)) return denied();
  const available=[...new Set(lead.share.assets.flatMap(asset=>asset.assetId?[asset.assetId]:[]))];
  const wanted=new Set(selected ?? available);
  const ids=available.filter(id=>wanted.has(id));
  if (ids.length!==wanted.size) return denied();
  const scope={...lead.details,disposed:lead.disposed,token,actorId:user?.id,sharedValues:lead.share.assets};
  return {lead,audience,scope,ids,specialist,snapshot:JSON.stringify(scope)};
}

export async function POST(request:NextRequest,{params}:{params:{token:string}}) {
  if (!isTrustedRequestOrigin(request.headers.get('origin'),request.nextUrl.origin)) return denied();
  const body=await request.json().catch(()=>null);
  if (!body || reportDay(body.date)===null || (body.ids!==undefined && !Array.isArray(body.ids))) return new Response(null,{status:400});
  if (body.format && !['xlsx','pdf'].includes(body.format)) return denied();
  const combined=body.sources!==undefined;
  // Combined downloads are summaries only. Register documents have a distinct
  // URL and access check per token and cannot share a single document base.
  if (combined && (!validSources(params.token,body.sources,body.ids) || (body.format && body.summary!==true))) return denied();
  const requested:Source[]=body.sources ?? [];
  const first=await authorisedSource(params.token,combined ? requested[0].ids : body.ids,Boolean(body.format));
  if (first instanceof Response) return first;
  const {lead,audience}=first;
  if (combined && (!first.specialist || !first.scope.actorId || body.audience!==audience)) return denied();
  const sources=[first];
  for (const item of requested.slice(1)) {
    const source=await authorisedSource(item.token,item.ids,Boolean(body.format));
    if (source instanceof Response || source.lead.ownerId!==lead.ownerId || source.audience!==audience ||
        source.scope.actorId!==first.scope.actorId) return denied();
    sources.push(source);
  }

  // Keep each grant's projection independent. Preserve its asset order for
  // navigation even when the client sorted or filtered identical titles.
  const orderedIds=sources.flatMap(source=>source.ids);
  const parts:ReportPart[]=[];
  for (const {ids,scope} of sources) {
    const extras=new Map<string,ReportRow>();
    const report:AudienceReport=await buildAudienceReport(lead.ownerId,ids,audience,body.date,scope,false,combined ? extras : undefined);
    parts.push({report,ids,selection:scope.permissionSelection,showIndividualFigures:scope.includeFinanceFigures!==false,extras});
  }
  const report=combined ? combineAudienceReports(parts) : parts[0].report;
  if (body.format && body.summary && JSON.stringify(report.summary)!==JSON.stringify(body.expectedSummary))
    return NextResponse.json({error:'The summary changed. Refresh it before downloading.'},{status:409});
  const file=body.format
    ? await audienceExport({...report,businessName:report.businessName || lead.share.senderName || lead.details?.replyName},body.format,body.summary===true,'',
        combined ? undefined : new URL('/api/asset-share-links/'+encodeURIComponent(params.token)+'/assets/',request.headers.get('origin')!).href,body.statusOnly===true)
    : null;

  // A permission or the current invitation can change while generating a PDF.
  if (file || lead.details?.permissionSelection || first.specialist) {
    for (const source of sources) {
      const current=await authorisedSource(source.scope.token,source.ids,Boolean(file));
      if (current instanceof Response || current.lead.ownerId!==lead.ownerId || current.snapshot!==source.snapshot) return denied();
    }
  }
  if (file) return file;
  const targets=first.specialist ? report.summary.map(row=>{
    const t=rowTarget(row);
    return t && orderedIds[t.index] ? {assetId:orderedIds[t.index],field:t.field,metric:t.metric} : null;
  }) : undefined;
  return NextResponse.json({audience,date:report.date,summary:report.summary,targets},{headers:{'Cache-Control':'private, no-store'}});
}
