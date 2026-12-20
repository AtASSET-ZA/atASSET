import {isSharedSummaryAudience,type SharedReportSource} from '../../lib/shared-summary-scope';
import SharedAssetUnavailable from '../../components/SharedAssetUnavailable';
import SharedEnquiryLanding from '../../components/SharedEnquiryLanding';
import SharedEnquiryLive from '../../components/SharedEnquiryLive';
import {receivedRegisterEntry} from '../../lib/received-register';
import type {ShareViewer} from '../../lib/received-grants';
import {listAssetLeadsForUser} from '../../lib/partner-access';
import {getAccountProfile} from '../../lib/account-profile';
import {sharedRegisterGroups} from '../../lib/shared-register-groups';
import {unsharedBusinessDetails} from '../../lib/register-paperwork';
import {canView,sharedAssetAudience} from '../../lib/asset-permissions';
import AssetShareView, {prepareAssetShare, resolveAssetShare} from '../asset-share/[token]/AssetShareView';
import LeadsClient from './leads-client';
import SharedRegisterWorkspace from '../../components/asset-register/SharedRegisterWorkspace';
import SharedPaperworkCard, {savedPaperwork} from './SharedPaperworkCard';
import ReceivedRegisterMember from '../../components/asset-register/ReceivedRegisterMember';
import ownerStyles from '../asset-register/page.module.css';
import sharedStyles from './shared-assets.module.css';
import leadStyles from './page.module.css';

export default async function ReceivedRegisterView({viewer,owner,ids,presented,maintenance=false}:{maintenance?:boolean;viewer:ShareViewer;owner:string;ids?:string[];presented?:string}) {
  const entry=await receivedRegisterEntry(viewer,owner,presented,ids);
  if (!entry) return <SharedAssetUnavailable maintenance={maintenance}/>;
  if (entry.single) return <AssetShareView inline params={{token:entry.single.token}} visibleIds={entry.single.ids} maintenance={maintenance}/>;
  const {register,sender,protectedShares}=entry;
  const summary={senderName:sender,assetCount:entry.assetCount};
  const returnTo=presented ? '/asset-share/'+presented : '/leads?sender='+encodeURIComponent(owner);
  const landing={returnTo,summary,access:'active',protectedShares};
  if (!register) return <SharedEnquiryLanding {...landing}/>;
  const groups=await sharedRegisterGroups(owner,register.assets.map(a=>a.id));
  const sources=new Map<string,React.ReactNode>();
  const linkIds=new Map<string,string[]>();
  const available = register.assets.filter(asset => !asset.unavailable);
  for(const asset of available)if(!asset.lead)linkIds.set(asset.source,[...(linkIds.get(asset.source)||[]),asset.id]);
  const reports:SharedReportSource[]=[];
  const filters=new Map<string,{year?:string;condition?:string;search:string}>();
  const licenceRegistrations = new Map<string,string>();
  const financeValues=new Map<string,number|null>();
  await Promise.all(Array.from(linkIds,async ([token,visibleIds])=>{
    const resolved=await resolveAssetShare(token);
    if (resolved && resolved.lead.ownerId===owner && resolved.viewer.user?.id===viewer.id &&
        ['active','read-only'].includes(resolved.viewer.access) && resolved.lead.details?.audience==='Financier' &&
        !unsharedBusinessDetails(resolved.viewer.recipientProfile,'Financier')) {
      const selected=new Set(visibleIds);
      for (const asset of resolved.lead.share.assets) {
        if (asset.assetId && selected.has(asset.assetId)) {
          financeValues.set(asset.assetId,canView(resolved.lead.details.permissionSelection,'collateral') ? asset.valueExVat : null);
        }
      }
    }
    const prepared = await prepareAssetShare({inline:true, embedded:true, params:{token}, visibleIds, resolved});
    const audience=sharedAssetAudience(resolved?.lead.details);
    if (prepared.content && resolved?.lead.ownerId===owner && resolved.viewer.user?.id===viewer.id &&
        ['active','read-only'].includes(resolved.viewer.access) &&
        isSharedSummaryAudience(audience) &&
        !unsharedBusinessDetails(resolved.viewer.recipientProfile,audience)) {
      const selected=new Set(visibleIds);
      const shared=resolved.lead.share.assets.filter(a=>a.assetId && selected.has(a.assetId));
      if (audience==='Dealer') {
        const viewUsage=canView(resolved.lead.details?.permissionSelection,'usage');
        for (const asset of shared) filters.set(asset.assetId!,{
          year:asset.yearModel?.toString(),condition:viewUsage ? asset.condition : undefined,
          search:[asset.brandName,asset.modelName].join(' '),
        });
      }
      if (shared.length) reports.push({audience,token,ids:shared.map(a=>a.assetId!),canDownload:resolved.lead.details?.audience===audience && resolved.lead.details.downloadReports===true,
        label:shared.map(a=>a.title).join(' · ')});
      prepared.filters?.forEach((value,id)=>filters.set(id,value));
    }
    if (canView(resolved?.lead.details?.permissionSelection,'registration')) {
      prepared.registrations?.forEach((number,id) => licenceRegistrations.set(id,number));
    }
    sources.set(token,prepared.content);
  }));
  const openedLinks=[...linkIds.keys()].filter(token=>Boolean(sources.get(token)));
  const paperworkCards = new Map<string,React.ReactElement>();
  const leadIds = available.filter(asset => asset.lead).map(asset => asset.id);
  if(leadIds.length){
    const [leads,profile]=await Promise.all([listAssetLeadsForUser(viewer.id,{receivedSender:owner,assetIds:leadIds}),getAccountProfile(viewer)]);
    for(const lead of leads.filter(l=>l.ownerUserId===owner && l.partnerUserId===viewer.id)){
      if (lead.leadType !== 'replacement_quote') {
        for (const asset of available.filter(a=>a.source===lead.id)) {
          const details=savedPaperwork(lead,asset.id,asset.serial);
          if (details.licence) {
            const registration = details.licence.facts.find(([key])=>key==='Registration')?.[1];
            if (registration) licenceRegistrations.set(asset.id,String(registration));
          }
          if (details.finance) financeValues.set(asset.id,details.finance.assetValue);
          paperworkCards.set(asset.id,<SharedPaperworkCard id={asset.id} title={asset.title} details={details}/>);
        }
        continue;
      }
      sources.set(lead.id,<LeadsClient standalone="asset" initialLeads={[lead]} initialSessionUserId={viewer.id}
        meterBusinessCredits={profile.accountType==='business'} allowDealerCosts={profile.accountType!=='business'} dealerWorkspaceMode/>);
    }
  }
  const rows=register.assets.filter(a=>a.unavailable || paperworkCards.has(a.id) || sources.get(a.source)).map(a=>({id:a.id,title:a.title,year:filters.get(a.id)?.year,condition:filters.get(a.id)?.condition,search:[a.serial,licenceRegistrations.get(a.id),filters.get(a.id)?.search].filter(Boolean).join(' '),group:groups[a.id],finance:financeValues.has(a.id),value:financeValues.get(a.id),licenceExportToken:a.licenceExportToken,financeExportToken:a.financeExportToken,
    card:a.unavailable ? <SharedPaperworkCard id={a.id} title={a.title} unavailable={a.unavailable}/>
      : paperworkCards.get(a.id) ?? <ReceivedRegisterMember id={a.id}>{sources.get(a.source)}</ReceivedRegisterMember>}));
  if (!rows.length && !protectedShares.length) return <SharedAssetUnavailable maintenance={maintenance}/>;
  return <SharedEnquiryLanding direct={maintenance} key={JSON.stringify([viewer.id,owner,presented,ids])} {...landing}>
    {presented && <SharedEnquiryLive token={presented} recordActivity={openedLinks.includes(presented)}/>}
    <main className={ownerStyles.page+' '+leadStyles.leadsPage+' '+leadStyles.dealerOwnerParity+' '+leadStyles.dealerDesktopLeads}>
    <section className={ownerStyles.shell}><section className={ownerStyles.registerPanel+' '+sharedStyles.openedPanel}>
      <SharedRegisterWorkspace reports={reports.sort((a,b)=>openedLinks.indexOf(a.token)-openedLinks.indexOf(b.token))} businessName={register.sender} licensing={register.licensing} financing={register.financing} assets={rows} messages={register.messages} readOwner={owner} openedLinks={openedLinks} presented={presented} live={!presented}/>
    </section></section></main>
  </SharedEnquiryLanding>;
}
