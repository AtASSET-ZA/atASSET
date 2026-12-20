import SharedAssetUnavailable from '../../../components/SharedAssetUnavailable';
import {canView,sharedAssetAudience} from '../../../lib/asset-permissions';
import {savedDetail,sharedAssetFilterDetails} from '../../../lib/asset-display-details';
import {unsharedBusinessDetails} from '../../../lib/register-paperwork';
import SharedAudienceRegister from '../../../components/SharedAudienceRegister';
import {buildAudienceReport} from '../../../lib/register-audience-data';
import SharedEnquiryLive from '../../../components/SharedEnquiryLive';
import SharedEnquiryLanding from '../../../components/SharedEnquiryLanding';
import type {SharedRegisterMessage} from '../../../lib/shared-register-messages';
import { Suspense, type ReactElement } from 'react';
import AppHeader from '../../../components/AppHeader';
import { financeExportVersion, readLeadPage, readProtectedShareSenderName } from '../../../lib/guest-leads';
import { externalLeadAccess, leadAllows } from '../../../lib/external-lead-access';
import SharedAssetCards from '../../../components/asset-register/SharedAssetCards';
import { getAssetSharePasswordState } from '../../../lib/asset-share-links';
export async function resolveAssetShare(token:string) {
  const lead=await readLeadPage(token);
  return lead ? {lead,viewer:await externalLeadAccess(lead)} : null;
}
type AssetShareProps = { maintenance?: boolean; resolved?:Awaited<ReturnType<typeof resolveAssetShare>>; visibleIds?:string[]; embedded?:boolean; backHref?:string; inline?: boolean; params: { token: string }; searchParams?: { from?: string | string[]; open?: string | string[]; asset?: string } };

type PreparedShare = {content: ReactElement | null; filters?:Map<string,{year?:string;search:string}>; registrations?: Map<string,string>};

export default async function AssetShareView(props: AssetShareProps) {
  return (await prepareAssetShare(props)).content;
}

export async function prepareAssetShare({maintenance = false, resolved, params, searchParams, inline = false, embedded = false, visibleIds}: AssetShareProps): Promise<PreparedShare> {
  const header = inline ? null : <Suspense fallback={null}><AppHeader active="none" /></Suspense>;
  const missing = {content: embedded ? null : <>{header}<SharedAssetUnavailable maintenance={maintenance}/></>};
  if (!/^[A-Za-z0-9_-]{43}$/.test(params.token)) return missing;
  const selected = typeof searchParams?.asset === 'string' && /^[0-9a-f-]{36}$/i.test(searchParams.asset) ? searchParams.asset : undefined;
  const returnTo=`/asset-share/${params.token}?open=1${selected ? '&asset='+selected : ''}`;
  const entryKey = JSON.stringify([params.token,selected,visibleIds?.slice().sort()]);
  const assetSelection = selected ? (visibleIds ?? [selected]).filter(id => id === selected) : visibleIds;
  const passwordState = await getAssetSharePasswordState(params.token, assetSelection);
  if (passwordState.ownerId && passwordState.protected && !passwordState.unlocked) {
    if (embedded) return {content:null};
    const {access} = await externalLeadAccess({ownerId:passwordState.ownerId,details:null});
    const senderName = await readProtectedShareSenderName(params.token);
    if (access === 'owner-account' || access === 'sign-in') {
      return {content:<>{header}<SharedEnquiryLanding key={entryKey} returnTo={returnTo} access={access}
        summary={{senderName,assetCount:passwordState.assetCount ?? 0}}/></>};
    }
    return {content:<>{header}<SharedEnquiryLanding key={entryKey} returnTo={returnTo} access="locked" direct={maintenance} passwordToken={params.token}
      summary={{senderName,assetCount:passwordState.assetCount ?? 0}}/></>};
  }
  const opened=resolved===undefined ? await resolveAssetShare(params.token) : resolved;
  if (!opened) return missing;
  const {lead,viewer:{access,user,business,recipientProfile}}=opened;
  const {share,details,reports}=lead;
  const canOpen = ['owner','active','read-only'].includes(access);
  const visible = share.assets.filter(asset => !assetSelection || assetSelection.includes(asset.assetId || ''));
  const summary = {senderName:share.senderName || details?.replyName || '',assetCount:visible.length};
  if (!visible.length && !lead.superseded) return missing;
  if (!canOpen) return {content:embedded ? null : <>{header}<SharedEnquiryLanding key={entryKey} returnTo={returnTo} access={access} summary={summary}/></>};
  function entry(content:ReactElement) {
    if (embedded) return {content};
    return {content:<>{header}<SharedEnquiryLanding key={entryKey} returnTo={returnTo} access={access} summary={summary} direct={maintenance}>
      <SharedEnquiryLive token={params.token} recordActivity={access!=='owner'}/>
      {content}
    </SharedEnquiryLanding></>};
  }
  const unavailable = unsharedBusinessDetails(recipientProfile, details?.audience);
  const needsLatest = lead.superseded && (!visibleIds || visibleIds.some(id=>!share.assets.some(a=>a.assetId===id)));
  if (embedded && unavailable) return {content:null};
  if (!embedded && user && access!=='owner' && (needsLatest || (visible.length > 0 && unavailable))) {
    const {default:ReceivedRegisterView}=await import('../../leads/ReceivedRegisterView');
    const ids=lead.originalIds.filter(id=>(!selected || id===selected) && (!visibleIds || visibleIds.includes(id)));
    return {content:<>{header}<ReceivedRegisterView viewer={user} owner={lead.ownerId} ids={ids} presented={params.token} {...(maintenance ? {maintenance} : {})}/></>};
  }
  const audience=details?.audience;
  if (!visible.length) return missing;
  const ids=visible.flatMap(asset=>asset.assetId?[asset.assetId]:[]);
  const canDownload=details?.downloadReports === true;
  const selection=details?.permissionSelection;
  const readOnly=access==='read-only' || details?.assetLinkAccess==='view-only' || selection?.update.length===0;
  const businessName = share.senderName || details?.replyName || '';
  const messages: SharedRegisterMessage[] = [];
  const request = details?.request?.trim();
  if (request && (details?.hasOpeningMessage || !/^please open the shared assets[.!]?$/i.test(request))) {
    messages.push({id:'request',assetTitle:visible.length === 1 ? visible[0].title : '', title:'Sender message', text:request, author:businessName,date:share.createdAt});
  }
  const specialist = audience && audience!=='Owner' && audience!=='Dealer';
  if (!embedded && user && access!=='owner') {
    const {receivedRegisters}=await import('../../../lib/received-register');
    const [register]=await receivedRegisters(user,lead.ownerId,params.token,ids);
    if(register)messages.splice(0,messages.length,...register.messages);
  } else if (!embedded && user && ids.length) {
    const scoped = visible.flatMap(a => a.assetId ? [{id:a.assetId,title:a.title}] : []);
    const problems = !specialist && (selection ? canView(selection,'maintenance') : access === 'owner' || leadAllows(lead,'loggedProblems'));
    const maintenance = !specialist && canView(selection,'maintenance') && (access === 'owner' || leadAllows(lead,'maintenanceReports'));
    if (problems || maintenance || details?.allowReply) {
      const {sharedRegisterActivity,sharedLinkNotes} = await import('../../../lib/shared-register-messages');
      const [activity,notes] = await Promise.all([
        sharedRegisterActivity(scoped.map(a => ({...a,problems,maintenance}))),
        details?.allowReply ? sharedLinkNotes(params.token, lead.ownerId, user.id, scoped) : [],
      ]);
      messages.push(...activity,...notes);
    }
  }
  const groups = ids.length > 1 || share.umbrellaName
    ? await (await import('../../../lib/shared-register-groups')).sharedRegisterGroups(lead.ownerId,ids,Boolean(share.umbrellaName)) : {};
  if (audience && specialist) {
    const scopedIds=visible.map(asset=>asset.assetId!);
    const report=await buildAudienceReport(lead.ownerId,scopedIds,audience,new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Johannesburg'}),{...details,includeCardDetails:true,token:params.token,actorId:user?.id,sharedValues:visible});
    const result = entry(<SharedAudienceRegister permissionSelection={selection} fullFinance={!selection && audience==="Financier" && details?.assetLinkAccess==="allow-updating"} financeExportVersions={audience==="Financier" && details && canDownload
      ? Object.fromEntries(visible.map(asset=>[asset.assetId!,financeExportVersion(details,asset.photoUrls)])) : undefined} groups={groups} report={{...report,summary:[]}}
      fieldRules={visible.map(asset=>asset.fieldRules)} readOnly={readOnly}
      businessName={businessName} umbrellaName={share.umbrellaName} messages={messages} ids={scopedIds} token={params.token} canDownload={canDownload} includesPhotos={share.includesPhotos} photos={visible.map(asset=>asset.photoUrls)} readOwner={!embedded && user && access!=='owner'?lead.ownerId:undefined} actions={details?.roleActions || []} showFiles={canView(selection,'documents') && Boolean(details?.roleActions?.includes('viewDocuments') || details?.documentIds?.length || report.documents?.length)}/>);
    if (embedded && audience === 'Licence renewal partner' && canView(selection,'registration')) {
      const registrations = new Map<string,string>();
      report.rows.forEach((row,index) => {
        const registration = savedDetail(row.Registration);
        if (registration) registrations.set(scopedIds[index], registration);
      });
      return {...result, registrations};
    }
    if (embedded && (audience==='Financier' || audience==='Insurer' || audience==='Accountant')) {
      const filters=new Map(scopedIds.map((id,i)=>[id,sharedAssetFilterDetails(report.rows[i],report.cardDetails?.[id])]));
      return {...result,filters};
    }
    return result;
  }
  const dealerDetails:Record<string,Array<[string,string|number]>>={};
  if(sharedAssetAudience(details)==='Dealer') {
    const {dealerDetailLabels}=await import('../../../lib/dealer-asset-details');
    const report=await buildAudienceReport(lead.ownerId,ids,'Dealer',new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Johannesburg'}),{...details,includeCardDetails:true,token:params.token,actorId:user?.id,sharedValues:visible});
    report.rows.forEach((row,i)=>{
      const category=report.photoCategories?.[ids[i]];
      const facts=dealerDetailLabels.flatMap(key=>row[key]!=null && row[key]!=='' ? [[key,row[key]] as [string,string|number]] : []);
      if(category)facts.push(['Category',category]);
      dealerDetails[ids[i]]=facts;
    });
  }
  return entry(<SharedAssetCards expandOnOpen={maintenance} permissionSelection={selection} dealerDetails={dealerDetails} groups={groups} workspaceMessages={messages} roleAccess={audience?{audience,canDownload,readOnly,actions:details?.roleActions || [],showFiles:Boolean(details?.documentIds?.length)}:undefined} readOwner={!embedded && user && access!=='owner'?lead.ownerId:undefined} initialAssetId={maintenance ? ids[0] : selected} trackViews={Boolean(user && business)} shareToken={params.token} creditToken={business ? params.token : undefined} share={selected || visibleIds ? {...share,assets:visible} : share} senderName={businessName} enquiry={details?{token:params.token,access,reports,reply:details.allowReply?{email:details.replyEmail,phone:details.replyPhone,name:details.replyName}:undefined,permissions:{...details.permissions,reports:leadAllows(lead,'reports'),documents:leadAllows(lead,'documents'),serialNumber:leadAllows(lead,'serialNumber'),replacementPrice:leadAllows(lead,'replacementPrice')}}:undefined}/>);
}
