import { isMiddlemanAccountSubtype } from '../../lib/middleman-account';
import { getAccountProfile } from '../../lib/account-profile';
import { redirect } from "next/navigation";
import { requireActivePageAccess } from "../../lib/account-access";
import { countDisposedRegisterEntries } from "../../lib/disposed-register";
import AssetRegistersClient from "./asset-registers-client";

export const runtime = "nodejs";

export default async function AssetRegistersPage() {
  const { session } = await requireActivePageAccess({allowBusinessWorkspace:true});

  const profile = await getAccountProfile(session.user,{businessToolsFor:session});

  if (profile.accountType !== "owner" && profile.accountType !== "dealer") {
    redirect("/leads");
  }

  const disposedAssetCount = await countDisposedRegisterEntries(session.user.id).catch((error) => {
    console.error("Failed to count disposed register entries", error);
    return null;
  });

  return (
    <AssetRegistersClient
      canChoosePrimary={profile.accountType === "owner"}
      businessRegisters={profile.accountType === "dealer" && !isMiddlemanAccountSubtype(profile.accountSubtype)}
      showCombinedRegister={profile.accountType !== "dealer"}
      disposedAssetCount={disposedAssetCount}
    />
  );
}
