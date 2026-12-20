import AppHeader from '../../components/AppHeader';
import AssetShareView from '../asset-share/[token]/AssetShareView';
import {getDealerTrackedAsset} from '../../lib/dealer-maintenance-tracker';
import {latestGrants,receivedGrants} from '../../lib/received-grants';
import {registerInbox} from '../../lib/received-register';
import ReceivedRegisterView from './ReceivedRegisterView';
import BusinessSharedAssets from '../business/BusinessSharedAssets';
import { notFound, redirect } from "next/navigation";
import { getAccountProfile } from "../../lib/account-profile";
import { requireActivePageAccess } from "../../lib/account-access";
import { isMiddlemanAccountSubtype } from "../../lib/middleman-account";

export const runtime = "nodejs";

const PARTNER_ACCOUNT_TYPES = new Set(["dealer", "business"]);

export default async function LeadsPage({ searchParams }: { searchParams?: { tracked?:string; sender?:string; asset?: string; group?: string; share?: string; welcome?: string } }) {
  const { session } = await requireActivePageAccess({ allowBusiness: true });

  const profile = await getAccountProfile({
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
  });

  if (isMiddlemanAccountSubtype(profile.accountSubtype)) redirect("/my-showroom");

  if (!PARTNER_ACCOUNT_TYPES.has(profile.accountType)) {
    redirect("/account");
  }

  const {asset,group,share,sender,tracked}=searchParams ?? {};
  if([asset,group,share,sender,tracked].filter(Boolean).length>1)notFound();
  if(tracked){
    const item=await getDealerTrackedAsset(session.user.id,tracked);
    if(!item)notFound();
    const ids=[item.assetId];
    const grant=latestGrants(await receivedGrants(session.user,item.ownerUserId,undefined,ids)).get(item.assetId);
    if(grant?.enabled) return <><AppHeader active="leads"/><ReceivedRegisterView viewer={session.user} owner={item.ownerUserId} ids={ids}/></>;
    // A tracking grant alone does not give access to the customer's register.
    return <><AppHeader active="leads"/><main style={{maxWidth:960,margin:'2rem auto',padding:'1.5rem'}}>
      <a href={'/tracking?open='+encodeURIComponent(item.accessId)}>Back to maintenance</a>
      <h1>{item.assetTitle}</h1><p>{item.ownerName} · Maintenance access only</p>
      <p>{[item.registrationNumber,item.serialNumber].filter(Boolean).join(' · ')}</p>
      {item.photoUrls.map((url,i)=><img key={url} src={url} alt={item.assetTitle+' photo '+(i+1)} style={{maxWidth:'100%',borderRadius:16}}/>)}
    </main></>;
  }
  if(sender)return <><AppHeader active="leads"/><ReceivedRegisterView viewer={session.user} owner={sender}/></>;
  if(share){
    if(!/^[A-Za-z0-9_-]{43}$/.test(share))notFound();
    const grants=(await receivedGrants(session.user)).filter(g=>g.source===share && g.enabled);
    if(!grants.length)notFound();
    return <><AppHeader active="leads"/><AssetShareView inline params={{token:share}} visibleIds={grants.map(g=>g.asset_id)}/></>;
  }
  if(asset || group){
    const history=await receivedGrants(session.user);
    const origin=history.find(g=>g.lead && g.source===(asset || group) && g.enabled);
    if(!origin)notFound();
    const ids=history.filter(g=>g.enabled && g.owner_id===origin.owner_id && (g.source===origin.source || (group && origin.batch && g.batch===origin.batch))).map(g=>g.asset_id);
    return <><AppHeader active="leads"/><ReceivedRegisterView viewer={session.user} owner={origin.owner_id} ids={ids}/></>;
  }
  const inbox = await registerInbox(session.user);
  return <><AppHeader active="leads"/><BusinessSharedAssets {...inbox} notice="" base="/leads"/></>;
}
