import AppHeader from '../../components/AppHeader';
import AssetShareView from '../asset-share/[token]/AssetShareView';
import {getDealerTrackedAsset} from '../../lib/dealer-maintenance-tracker';
import SharedAssetUnavailable from '../../components/SharedAssetUnavailable';
import {receivedGrants} from '../../lib/received-grants';
import {registerInbox} from '../../lib/received-register';
import ReceivedRegisterView from './ReceivedRegisterView';
import BusinessSharedAssets from '../business/BusinessSharedAssets';
import { notFound, redirect } from "next/navigation";
import { getAccountProfile } from "../../lib/account-profile";
import { requireActivePageAccess } from "../../lib/account-access";
import { isMiddlemanAccountSubtype } from "../../lib/middleman-account";

export const runtime = "nodejs";

const PARTNER_ACCOUNT_TYPES = new Set(["dealer", "business"]);

export default async function LeadsPage({ searchParams }: { searchParams?: { sharedMaintenance?:string; tracked?:string; sender?:string; asset?: string; group?: string; share?: string; welcome?: string } }) {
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

  const {asset,group,share,sender,tracked,sharedMaintenance}=searchParams ?? {};
  if([asset,group,share,sender,tracked,sharedMaintenance].filter(Boolean).length>1)notFound();
  if(sharedMaintenance){
    if(!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(sharedMaintenance))notFound();
    const [grant]=await receivedGrants(session.user,undefined,undefined,[sharedMaintenance]);
    return <><AppHeader active="leads"/>{grant?.enabled
      ? <ReceivedRegisterView viewer={session.user} owner={grant.owner_id} ids={[sharedMaintenance]} maintenance/>
      : <SharedAssetUnavailable maintenance/>}</>;
  }
  if (tracked !== undefined) {
    const item = typeof tracked === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(tracked)
      ? await getDealerTrackedAsset(session.user.id, tracked) : null;
    // Tracking identifies the asset. The register independently verifies the current share.
    return <><AppHeader active="leads"/>{item
      ? <ReceivedRegisterView viewer={session.user} owner={item.ownerUserId} ids={[item.assetId]} maintenance />
      : <SharedAssetUnavailable maintenance />}</>;
  }
  const missing = <><AppHeader active="leads"/><SharedAssetUnavailable /></>;
  if(sender)return <><AppHeader active="leads"/><ReceivedRegisterView viewer={session.user} owner={sender}/></>;
  if(share){
    if(!/^[A-Za-z0-9_-]{43}$/.test(share))notFound();
    const grants=(await receivedGrants(session.user)).filter(g=>g.source===share && g.enabled);
    if(!grants.length)return missing;
    return <><AppHeader active="leads"/><AssetShareView inline params={{token:share}} visibleIds={grants.map(g=>g.asset_id)}/></>;
  }
  if(asset || group){
    const history=await receivedGrants(session.user);
    const origin=history.find(g=>g.lead && g.source===(asset || group) && g.enabled);
    if(!origin)return missing;
    const ids=history.filter(g=>g.enabled && g.owner_id===origin.owner_id && (g.source===origin.source || (group && origin.batch && g.batch===origin.batch))).map(g=>g.asset_id);
    return <><AppHeader active="leads"/><ReceivedRegisterView viewer={session.user} owner={origin.owner_id} ids={ids}/></>;
  }
  const inbox = await registerInbox(session.user);
  const request = !inbox.shares.length
    ? {requestFor: {email: session.user.email, businessName: profile.businessName}} : {};
  return <><AppHeader active="leads"/><BusinessSharedAssets {...inbox} {...request} notice="" base="/leads"/></>;
}
