import { parseRegisterKind } from '../../lib/register-choice';
import { isMiddlemanAccountSubtype } from '../../lib/middleman-account';
import { getAccountProfile } from '../../lib/account-profile';
import { redirect } from "next/navigation";
import { requireActivePageAccess } from "../../lib/account-access";
import { countDisposedRegisterEntries, disposedRegisterOptions } from "../../lib/disposed-register";
import AssetRegistersClient from "./asset-registers-client";

export const runtime = "nodejs";

export default async function AssetRegistersPage({ searchParams }: { searchParams?: { kind?: string } }) {
  const initialRegisterKind = parseRegisterKind(searchParams?.kind);
  const { session } = await requireActivePageAccess({allowBusinessWorkspace:true});

  const profile = await getAccountProfile(session.user,{businessToolsFor:session});

  if (profile.accountType !== "owner" && profile.accountType !== "dealer") {
    redirect("/leads");
  }

  const businessRegisters = profile.accountType === "dealer" && !isMiddlemanAccountSubtype(profile.accountSubtype);
  const counts = await (businessRegisters
    ? disposedRegisterOptions(session.user.id).then(rows => {
        const totals = {business: 0, client: 0};
        for (const row of rows) totals[row.kind] += row.count;
        return {disposedByKind: totals};
      })
    : countDisposedRegisterEntries(session.user.id).then(disposedAssetCount => ({disposedAssetCount}))
  ).catch((error) => {
    console.error("Failed to count disposed register entries", error);
    return {disposedAssetCount: null};
  });

  return (
    <AssetRegistersClient
      key={initialRegisterKind}
      initialRegisterKind={initialRegisterKind}
      canChoosePrimary={profile.accountType === "owner"}
      businessRegisters={businessRegisters}
      showCombinedRegister={profile.accountType !== "dealer"}
      {...counts}
    />
  );
}
