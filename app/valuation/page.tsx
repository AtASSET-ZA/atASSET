import PublicPageSchema from '../../components/PublicPageSchema';
import { publicPageMetadata } from '../../lib/public-page-metadata';
import { getAnyServerSession } from "../../lib/auth-session";
import { canUseEstimateBreakdown } from "../../lib/estimate-breakdown-access";
import { redirectAdminToAdmin } from "../../lib/account-access";
import ValuationClient from "./valuation-client";
import ValuationFlowPolish from "./ValuationFlowPolish";
import badgeStyles from "./advanced-badge-corner.module.css";

export const metadata = publicPageMetadata(
  '/valuation',
  'Tractor, Vehicle & Machinery Valuations South Africa',
  'Use age, usage, condition and replacement price to value your tractor, truck or equipment. Compare estimated selling, trade-in and auction prices.',
);

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function ValuationPage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const session = await getAnyServerSession();
  const breakdownAccess = Boolean(session?.user?.id && canUseEstimateBreakdown(session.user.email));
  if (!breakdownAccess) await redirectAdminToAdmin();
  const hasAssetContext = Boolean(searchParams.registerId || searchParams.conversion || searchParams.convertAssetId || searchParams.conversionAssetId)
    || searchParams.from === 'add-asset'
    || searchParams.marketplace === '1'
    || searchParams.marketplaceListing === '1';

  return (
    <div className={badgeStyles.scope} data-public-photo="estimate">
      <ValuationFlowPolish />
      <ValuationClient breakdownAccess={breakdownAccess} welcomeEnabled={!hasAssetContext} />
      <PublicPageSchema path="/valuation" />
    </div>
  );
}
